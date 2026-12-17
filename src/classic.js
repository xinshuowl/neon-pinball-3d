import {installHD} from './classic-hd.js';
import {fetchCadetManifest, isCadetWav} from './flight-sound-pack.js';
const root = '/vendor/cadet/';
const canvas = document.querySelector('canvas'), status = document.querySelector('#status');
// A new VM is needed to switch data sets; retain user-selected bytes only in memory.
const loader = document.querySelector('#files');
loader.onchange = async () => {
  const selected = Array.from(loader.files);
  if (!selected.some(f=>f.name.toUpperCase()==='PINBALL.DAT')) {status.textContent='请选择 PINBALL.DAT，可同时选中原版音效和 FONT.DAT。';return;}
  const files = new Map(await Promise.all(selected.filter(f=>/^(PINBALL\.DAT|FONT\.DAT|SOUND\w*\.WAV|TABLE\.BMP|PINBALL2?\.MID|WAVEMIX\.INF)$/i.test(f.name)).map(async f=>[f.name.toUpperCase(),new Uint8Array(await f.arrayBuffer())])));
  // Replace the game document in an iframe so the old WASM runtime is discarded.
  if(window.parent===window){status.textContent='请从首页载入本地资源。';return;}
  window.parent.__cadetFiles=files;
  location.reload();
};
const bridge=new URLSearchParams(location.search).has('engine') && window.parent!==window && typeof parent.cadetFrame==='function';
function bootError(text, cause){
  status.textContent=text;
  if(bridge)parent.cadetError?.(cause || new Error(text),window);
}
async function boot(){
  const xpSound=bridge ? parent.cadetSound?.(window) : null;
  const xpWavs=xpSound?.files;
  const recording=xpSound?.recording ?? false;
  let trackStart=false, previousPaused=false;
  // winmain::single_step in the pinned wasm32 build. Paused iterations may
  // not draw, so report this after the SDL iteration, not on a 3D frame.
  function transport() {
    const paused=Module.HEAPU32[3416100 >>> 2]!==0;
    if (paused===previousPaused && !trackStart) return;
    const restart=trackStart;
    previousPaused=paused;
    trackStart=false;
    parent.cadetTransport?.(paused,restart,window);
  }
  const loaded=bridge ? xpWavs : window.parent!==window ? window.parent.__cadetFiles : null;
  const names=await fetchCadetManifest();
  // Preserve the built-in DAT for the 3D coordinates and rules. In direct
  // mode no bundled WAV is even fetched, including the six absent from XP.
  const resources=xpWavs ? names.filter(n=>!isCadetWav(n)) : names;
  const data=new Map(await Promise.all(resources.map(async n=>{const key=n.toUpperCase(); if(loaded?.has(key))return [key,loaded.get(key)];const r=await fetch(key==='PINBALL.DAT'?'/public/cadet-restored.dat':root+'assets/'+n);if(!r.ok)throw Error(n);return [key,new Uint8Array(await r.arrayBuffer())]})));
  for(const [k,v] of loaded||[])data.set(k,v);
  if(loaded?.size && !bridge)document.querySelector('#edition').textContent='本地原版资源';
  if(bridge){
    document.documentElement.classList.add('engine-mode');
    // Only the bundled 3D table replaces these SDL hits: flippers up/down,
    // bumper, drop target, sling, kickback and spinner. Keep the PCM headers
    // and lengths for engine timing; never change a local pack or 2D audio.
    if (!xpWavs) {
      for (const id of [104, 105, 12, 49, 5, 17, 131]) {
        const wav = data.get(`SOUND${id}.WAV`);
        if (wav?.length >= 44 && String.fromCharCode(...wav.subarray(36, 40)) === 'data') wav.fill(0, 44);
      }
    }
    // Only a boundary signal: no sprite sampling. The engine tracks the ball
    // continuously, even under a bridge or in the underground travel lane.
    const {connectFlight}=await import('./flight-bridge.js');
    const original=canvas.getContext.bind(canvas);
    canvas.getContext=(type,...args)=>{
      const gl=original(type,...args);
      if(gl && type.includes('webgl')) {
        canvas.getContext=original;
        const upload=gl.texSubImage2D.bind(gl);
        let read, failed=false;
        gl.texSubImage2D=function(...a){
          if(!failed && a[4]===600 && a[5]===416 && a[8] instanceof Uint8Array){
            try {
              read ??= connectFlight(window.Module);
              parent.cadetFrame(read(),window);
            } catch (error) {
              failed=true;
              parent.cadetError?.(error,window);
            }
          }
          return upload(...a);
        };
      }
      return gl;
    };
  }
  if(!bridge && !loaded?.size) {try {await installHD(canvas,document.querySelector('#quality'));} catch(error){console.warn('HD art unavailable:',error);}}
  let xpEffects, instantiateWasm;
  if (xpWavs) {
    const [{loadXpSoundEngine, instantiateXpSoundEngine}, {createXpEffects}]=await Promise.all([
      import('./flight-xp-mixer.js'), import('./flight-xp-wave-player.js'),
    ]);
    let wasmBinary=await loadXpSoundEngine(root+'SpaceCadetPinball.wasm', recording);
    const wasm=await WebAssembly.compile(wasmBinary);
    if (parent.cadetSound?.(window)!==xpSound) return;
    xpEffects=createXpEffects(data.get('PINBALL.DAT'), xpWavs, xpSound.profile);
    instantiateWasm=instantiateXpSoundEngine(wasm, xpEffects.play, () => { trackStart=true; });
  }
  window.Module={canvas,xpEffects,instantiateWasm,postMainLoop:bridge ? transport : undefined,locateFile:n=>root+n,preRun:[()=>{Module.FS_createPath('/','game_resources',true,true);for(const [name,bytes] of data)Module.FS_createDataFile('/game_resources',name==='TABLE.BMP'?'table.bmp':name,bytes,true,true,true)}],onRuntimeInitialized:()=>{status.textContent='';canvas.focus()},onAbort:()=>bootError('引擎启动失败，请检查游戏资源或刷新重试。')};
  if (xpEffects) {
    const audioContext=await xpEffects.prepare();
    if (parent.cadetSound?.(window)!==xpSound) {
      xpEffects.dispose();
      if (audioContext && audioContext.state!=='closed') void audioContext.close().catch(()=>{});
      return;
    }
    if (audioContext) {
      // This Emscripten build reuses Module.SDL2.audioContext when set.
      // Both recorded/MIDI music and effects keep one output clock.
      Module.SDL2={audioContext};
      parent.cadetAudioReady?.(window);
    }
  }
  const script=document.createElement('script');script.src=root+'SpaceCadetPinball.js';script.onerror=()=>bootError('无法加载弹球引擎。');document.body.append(script);
}

boot().catch(e=>bootError('无法载入球台：'+e.message,e));

