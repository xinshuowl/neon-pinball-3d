"""Exercise the local XP WAV path through a real WASM game and Web Audio.

No XP files are included in the test or exported. To repeat the same playback check
with your own XP clips, set FLIGHT_XP_WAVS to their directory before running.
"""

import hashlib
import json
import math
import os
import struct
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.stdout.reconfigure(encoding="utf8")
root = Path(__file__).resolve().parents[1]
base = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
manifest = json.loads((root / "vendor/cadet/assets/manifest.json").read_text())
excluded = {f"SOUND{i}.WAV" for i in (2, 37, 44, 52, 59, 62)}
names = sorted(n.upper() for n in manifest if n.lower().endswith(".wav") and n.upper() not in excluded)
assert len(names) == 41


def fixture(name, *, overload=False, profile=False, device=False, startup=False):
    rate = 11025
    if overload:
        # Long, quiet, separable signals: one oldest, seven sustained, one new.
        pitch, amplitude = {"SOUND12.WAV": (419, 12), "SOUND104.WAV": (602, 3),
                            "SOUND105.WAV": (911, 22)}.get(name, (0, 0))
        frames = 3 * rate if pitch else 1671
    else:
        pitch = {"SOUND104.WAV": 602, "SOUND105.WAV": 911}.get(name, 0)
        amplitude, frames = 77, 1671
    # Matched positive and negative plateaus expose the difference between
    # clipping the sum once and clipping after every addition.
    dc = {"SOUND5.WAV": 228, "SOUND17.WAV": 228, "SOUND49.WAV": 28}.get(name) if overload else None
    if startup:
        # The opening cue is easy to observe without depending on its DAT ID.
        samples = bytes([176]) * (rate * 2)
    elif device and name == 'SOUND12.WAV':
        # A slowly increasing level encodes position in the sound itself.
        # It detects both restart and hidden advance without a wall-clock alignment.
        samples = bytes(153 + i * 28 // rate for i in range(3 * rate))
    elif overload and name == 'SOUND12.WAV':
        # The high partial exposes an unwanted 6615 Hz image if the final
        # output stage reverts to a two-point linear interpolator.
        samples = bytes(128 + round(amplitude * math.sin(i * 2 * math.pi * pitch / rate))
                        + round(64 * math.sin(i * 4 * math.pi / 5)) for i in range(frames))
    elif profile and dc is not None:
        # The output's DC is distinct at each internal format, even if the
        # alternating voice starts a few frames before/after the constant.
        pattern = {"SOUND5.WAV": bytes([218, 218]), "SOUND17.WAV": bytes([226, 26]),
                   "SOUND49.WAV": bytes([128, 128])}[name]
        samples = pattern * (rate // 4)
    else:
        samples = (bytes([dc]) * (rate // 2) if dc is not None else
                   bytes(128 + round(amplitude * math.sin(i * 2 * math.pi * pitch / rate)) for i in range(frames)))
    fmt = struct.pack("<4sIHHIIHH", b"fmt ", 16, 1, 1, rate, rate, 1, 8)
    audio = struct.pack("<4sI", b"data", len(samples)) + samples + bytes(len(samples) % 2)
    riff = b"WAVE" + fmt + audio + b"JUNK\x04\x00\x00\x00test"
    return struct.pack("<4sI", b"RIFF", len(riff)) + riff


def midi_fixture():
    # One sustained GM note; the XP table starts its music during attract mode.
    track = bytes([
        0, 0xFF, 0x51, 3, 7, 0xA1, 0x20,
        0, 0xC0, 0,
        0, 0x90, 60, 100,
        0x83, 0x60, 0x80, 60, 0,
        0, 0xFF, 0x2F, 0,
    ])
    return b"MThd" + struct.pack(">IHHH", 6, 0, 1, 96) + b"MTrk" + struct.pack(">I", len(track)) + track


def observe(page, recording=False, priority=None, startup=None):
    errors = []
    page.on("pageerror", lambda error: errors.append(str(error)))
    page.on("console", lambda message: errors.append(message.text) if message.type == "error" else None)
    page.add_init_script("""if (window === top) {
      window.testFiles = new WeakMap();
      window.testAudio = null;
      window.testMixCount = 0;
      window.testThemeStarts = 0;
    }""")

    if priority in ('stock', 'fallback', 'buffered', 'buffered-profile', 'buffered-queue'):
        page.add_init_script("if(window!==top)Object.defineProperty(window,'AudioWorkletNode',{value:undefined});")

    def patch(route, replacements):
        response = route.fetch()
        text = response.text()
        for anchor, suffix in replacements:
            assert text.count(anchor) == 1, anchor
            text = text.replace(anchor, anchor + suffix)
        route.fulfill(response=response, body=text)

    classic_hooks = [(
        "Module.FS_createDataFile('/game_resources',name==='TABLE.BMP'?'table.bmp':name,bytes,true,true,true)",
        ";if(bridge)parent.testFiles?.set(window,data)",
    )]
    if priority is not None:
        # To isolate channel routing, run both with identical imported assets.
        # Only the control swaps the production patch for the stock binary.
        control = "wasmBinary=new Uint8Array(await (await fetch(root+'SpaceCadetPinball.wasm')).arrayBuffer());" if priority == 'stock' else ''
        classic_hooks.append(("wasmBinary=await loadXpSoundEngine(root+'SpaceCadetPinball.wasm', recording);", control + """
          const {exposeSoundLoader}=await import('/scripts/xp-mixer-test-utils.mjs');
          wasmBinary=exposeSoundLoader(wasmBinary);
        """))
    if priority == 'recovery':
        # Simulate processorerror after a successful first cue and connection.
        page.add_init_script("""if (window!==top) {
          window.AudioWorkletNode=class extends AudioWorkletNode {
            constructor(audio,name,options) {
              super(audio,name,options);
              if(name==='cadet-xp-wave-mix') parent.testWorklet=this;
            }
          };
        }""")
    if priority in ('stock', 'fallback') or startup == 'sdl':
        # Retain coverage of last-resort SDL, independent of worklet support.
        page.route("**/src/flight-xp-wave-buffered.js", lambda route: patch(route, [(
            "export function createBufferedWaveMix(audio, pcm, profile, active) {",
            "throw new Error('synthetic buffer initialization failure');",
        )]))
    if startup is not None:
        page.add_init_script("""if(window===top){
          window.testOpeningCues=[];
          window.testWaveGate=new Promise(resolve=>{window.testReleaseWorklet=resolve;});
        }""")
        page.route("**/src/flight-xp-wave-player.js", lambda route: patch(route, [(
            "if (typeof AudioWorkletNode !== 'function' || !audio.audioWorklet) return;", """
              parent.testPreparingAudio=audio;
              await parent.testWaveGate;
            """ + ("audio.audioWorklet.addModule=()=>Promise.reject(new Error('synthetic module failure'));" if startup in ('failure', 'sdl') else ''),
        )]))
        classic_hooks.append((
            "xpEffects=createXpEffects(data.get('PINBALL.DAT'), xpWavs, xpSound.profile);", """
            const play=xpEffects.play;
            xpEffects.play=id=>{
              const ready=xpEffects.active;
              const handled=play(id);
              parent.testOpeningCues.push({id, ready, handled, backend:xpEffects.backend});
              return handled;
            };
        """))
    page.route("**/src/classic.js", lambda route: patch(route, classic_hooks))
    if recording:
        page.route("**/src/flight-xp-theme.js", lambda route: patch(route, [(
            "source.start();", "window.testThemeStarts++;",
        )]))
    page.route("**/src/flight-sound.js", lambda route: patch(route, [
        ("export function createTableMix(audio, master, native) {", "window.testMixCount++;"),
        ("native.disconnect();", """
         const blocks=[];
         native.addEventListener('audioprocess', ({outputBuffer})=>{
           const x=outputBuffer.getChannelData(0), rate=outputBuffer.sampleRate;
           let crossings=0, peak=0;
           for(let i=1;i<x.length;i++){
             peak=Math.max(peak,Math.abs(x[i]));
             if(x[i]>=0 && x[i-1]<0)crossings++;
           }
           blocks.push([peak,rate*crossings/x.length]);
           if(blocks.length>160)blocks.shift();
         });
         window.testAudio={audio, master, blocks};
        """ + ("""
         // Read the actual master output, not the source or raw SDL node.
         const split=audio.createChannelSplitter(2);
         master.connect(split);
         const analyzers=[0,1].map(c=>{
           const node=audio.createAnalyser(); node.fftSize=2048; split.connect(node,c); return node;
         });
         const samples=new Float32Array(analyzers[0].fftSize);
         function band(hz) {
           let real=0, imag=0;
           const phase=2*Math.PI*hz/audio.sampleRate;
           for(let i=0;i<samples.length;i++) {
             const w=samples[i]*(.5-.5*Math.cos(2*Math.PI*i/samples.length));
             real+=w*Math.cos(phase*i); imag+=w*Math.sin(phase*i);
           }
           return Math.hypot(real,imag)*4/samples.length;
         }
         window.testAudio.tones=(frequencies=[733,1169,602,911])=>analyzers.map(a=>{
           a.getFloatTimeDomainData(samples);
           return frequencies.map(band);
         });
         window.testAudio.peaks=()=>analyzers.map(a=>{
           a.getFloatTimeDomainData(samples);
           return samples.reduce((peak,x)=>Math.max(peak,Math.abs(x)),0);
         });
         window.testAudio.mean=()=>{
           analyzers[0].getFloatTimeDomainData(samples);
           return samples.reduce((sum,x)=>sum+x,0)/samples.length;
         };
        """)),
    ]))
    page.route("**/src/rog-table.js", lambda route: patch(route, [(
        "s.events = eventsBetween(current, s);", "window.testState=s;",
    )]))
    page.goto(base)
    page.wait_for_function("window.testAudio && document.querySelector('#game').dataset.state === 'ready'", timeout=45000)
    assert not errors, errors
    return errors


def wait_ready(page, audio):
    page.wait_for_function(
        f"testAudio?.audio !== {audio} && document.querySelector('#game').dataset.state==='ready'",
        timeout=45000,
    )
    page.wait_for_function(f"{audio}.state==='closed'", timeout=15000)
    assert page.locator("iframe.engine").count() == 1


def watch_flippers(page, music=()):
    # Keep a render-thread tap for both strikes. The existing analyser reads
    # a sliding window on RAF and may miss this 151 ms WAV under WebGL load.
    page.evaluate("""async ()=>{
      const {audio, master}=testAudio;
      await audio.audioWorklet.addModule('/scripts/xp-output-probe.js');
      const probe=new AudioWorkletNode(audio,'xp-output-probe',{
        numberOfInputs:1, numberOfOutputs:1, outputChannelCount:[1],
        channelCount:2, channelCountMode:'explicit',
      });
      let expected=[];
      const observed={windows:0, frame:null, matched:null, strongest:[]};
      testAudio.flipper=observed;
      testAudio.expectFlipper=targets=>{
        observed.frame=Math.ceil(audio.currentTime*audio.sampleRate);
        observed.matched=null;
        observed.strongest=targets.map(()=>0);
        expected=targets.map(([channel,hz,min])=>[channel,hz,min]);
      };
      const kernels=new Map();
      function magnitude(samples, hz) {
        if (!kernels.has(hz)) {
          const real=new Float32Array(samples.length), imag=new Float32Array(samples.length);
          const step=2*Math.PI*hz/audio.sampleRate;
          for(let i=0;i<samples.length;i++){
            const w=(.5-.5*Math.cos(2*Math.PI*i/samples.length))*4/samples.length;
            real[i]=w*Math.cos(step*i); imag[i]=w*Math.sin(step*i);
          }
          kernels.set(hz,[real,imag]);
        }
        const [real,imag]=kernels.get(hz);
        let re=0,im=0;
        for(let i=0;i<samples.length;i++){
          re+=samples[i]*real[i]; im+=samples[i]*imag[i];
        }
        return Math.hypot(re,im);
      }
      probe.port.onmessage=({data:{first,pcm}})=>{
        observed.windows++;
        if (!expected.length || observed.matched || first<observed.frame) return;
        const levels=expected.map(([channel,hz])=>magnitude(pcm[channel],hz));
        observed.strongest=levels.map((v,i)=>Math.max(v,observed.strongest[i]));
        if (levels.every((v,i)=>v>expected[i][2])) observed.matched={first, levels};
      };
      master.connect(probe);
      probe.connect(audio.destination);
      testAudio.stopFlipperProbe=()=>{
        master.disconnect(probe); probe.disconnect(); probe.port.close();
      };
    }""")
    page.wait_for_function("testAudio.flipper.windows>1", timeout=10000)
    try:
        for action, pitch in ((page.keyboard.down, 602), (page.keyboard.up, 911)):
            targets = [[0, pitch, .12], [1, pitch, .12], *music]
            page.evaluate("targets=>testAudio.expectFlipper(targets)", targets)
            action("z")
            try:
                heard = page.wait_for_function("testAudio.flipper.matched", timeout=10000).json_value()
            except Exception as error:
                raise AssertionError(f"Master missed {pitch} Hz: {page.evaluate('testAudio.flipper')}") from error
            print(f"XP {pitch} Hz at master frame {heard['first']}: "
                  + ', '.join(f"{level:.3f}" for level in heard['levels']), flush=True)
    finally:
        page.evaluate("testAudio.stopFlipperProbe()")


def theme_fixture():
    # A short clean loop. Separate frequencies in each channel prove stereo
    # survives, and leave room to detect a flipper cue in the same mix.
    rate = 24000
    fmt = struct.pack("<4sIHHIIHH", b"fmt ", 16, 1, 2, rate, rate * 4, 4, 16)
    pcm = b"".join(struct.pack("<hh",
        round(4600 * math.sin(i * 2 * math.pi * 733 / rate)),
        round(3200 * math.sin(i * 2 * math.pi * 1169 / rate)),
    ) for i in range(rate // 2))
    riff = b"WAVE" + fmt + struct.pack("<4sI", b"data", len(pcm)) + pcm
    return struct.pack("<4sI", b"RIFF", len(riff)) + riff


def launch_ball(page, mobile=False):
    page.wait_for_function("testState.status==='ready' && testState.ball.y>11.6", timeout=20000)
    # A short shot makes the test independent of flippers-in-serve rules.
    if mobile:
        box = page.locator("#launch").bounding_box()
        page.mouse.move(box["x"] + box["width"] / 2, box["y"] + box["height"] / 2)
        page.mouse.down()
    else:
        page.keyboard.down("Space")
    page.wait_for_function("testState.pull>=.48", timeout=10000)
    if mobile:
        page.mouse.up()
    else:
        page.keyboard.up("Space")
    page.wait_for_function("testState.status==='live'", timeout=20000)


def dat_sound_ids():
    data = (root / 'public/cadet-restored.dat').read_bytes()
    start, index, ids = 183, 0, {}
    while start < len(data):
        count = data[start]
        start += 1
        is_sound, label = False, None
        for _ in range(count):
            kind = data[start]
            start += 1
            if kind in (0, 2, 13):
                size = 0 if kind == 13 else 2
            else:
                size, = struct.unpack_from('<I', data, start)
                start += 4
            payload = data[start:start + size]
            if kind == 0:
                is_sound = payload == b'\xca\x00'
            elif kind == 9:
                label = payload.rstrip(b'\x00').decode('latin-1').upper()
            start += size
        if is_sound:
            index += 1
            ids[label] = index
    assert start == len(data)
    return ids


def wave_mix_active(page):
    return page.evaluate("!!document.querySelector('iframe.engine')?.contentWindow?.Module?.xpEffects?.active")


def wait_for_wave_mix(page):
    page.wait_for_function("document.querySelector('iframe.engine')?.contentWindow?.Module?.xpEffects?.active===true")


def exercise_priority(page, mode):
    errors = observe(page, priority=mode)
    page.locator('#stage').click()
    page.wait_for_function("testAudio.audio.state==='running'")
    page.evaluate('window.previousAudio=testAudio.audio')
    profile = mode in ('profile', 'buffered-profile')
    use_wave_mix = mode not in ('stock', 'fallback')
    backend = 'worklet' if mode in ('xp', 'profile') else 'buffered' if use_wave_mix else 'sdl'
    files = [{'name': n, 'mimeType': 'audio/wav', 'buffer': fixture(n, overload=True, profile=profile)} for n in names]
    if profile:
        files.append({'name': 'wavemix.inf', 'mimeType': 'text/plain', 'buffer':
                      b'[default]\r\nSamplesPerSec=22\r\n[WinNT:XP Reference]\r\nChannels=2\r\nSamplesPerSec=44\r\nGoodWavePos=0\r\n'})
    page.locator('#soundMode').click()
    page.locator('#xpWavs').set_input_files(files)
    if profile:
        picker = page.get_by_label('XP 音频设备配置')
        picker.wait_for(state='visible')
        assert '22.05 kHz' in picker.locator('option').first.text_content()
        picker.select_option(label='WinNT:XP Reference · 44.1 kHz / 双声道 · 毫秒时钟估算')
        page.get_by_role('button', name='应用配置并开新局').click()
    wait_ready(page, 'previousAudio')
    if profile:
        assert '配置 44.1 kHz / 双声道 · 毫秒时钟估算' in page.locator('#soundMode').get_attribute('aria-label')
        assert not page.evaluate("testFiles.get(document.querySelector('iframe.engine').contentWindow).has('WAVEMIX.INF')")
    page.locator('#stage').click()
    page.wait_for_function("testAudio.audio.state==='running' && testAudio.master.gain.value>.98")
    if use_wave_mix:
        wait_for_wave_mix(page)
    else:
        assert not wave_mix_active(page)
    if mode == 'recovery':
        assert page.evaluate("document.querySelector('iframe.engine').contentWindow.Module.xpEffects.backend") == 'worklet'
        page.evaluate("testWorklet.dispatchEvent(new Event('processorerror'))")
        page.wait_for_function("document.querySelector('iframe.engine').contentWindow.Module.xpEffects.backend==='buffered'")
    assert page.evaluate("document.querySelector('iframe.engine').contentWindow.Module.xpEffects.backend") == backend
    ids = dat_sound_ids()
    page.evaluate("""ids=>{
      const mod=document.querySelector('iframe.engine').contentWindow.Module;
      if(mod.HEAPU32[3422408>>>2]!==8) throw new Error('Expected exactly eight SDL channels');
      for(const id of ids) {
        if(!mod.HEAPU32[(3411664+16*id)>>>2]) throw new Error(`Fixture sound #${id} is not loaded`);
      }
      window.testVoices=()=>{
        const heap=mod.HEAPU32, base=heap[3422412>>>2]>>>2;
        return Array.from({length:8},(_,i)=>heap[base+i*15+1]).filter(Boolean).length;
      };
      window.testBurst=()=>{
        mod.asm.testPlay(ids[0]);
        for(let i=0;i<7;i++) mod.asm.testPlay(ids[1]);
      };
      window.testNinth=()=>mod.asm.testPlay(ids[2]);
      window.testClip=()=>{for(const id of ids.slice(3)) mod.asm.testPlay(id);};
    }""", [ids[n] for n in ('SOUND12.WAV', 'SOUND104.WAV', 'SOUND105.WAV', 'SOUND5.WAV', 'SOUND17.WAV', 'SOUND49.WAV')])
    page.wait_for_function('testVoices()===0 && testAudio.blocks.length>8')
    page.evaluate('window.clipAt=testAudio.audio.currentTime;testClip()')
    # Per-voice interpolation of the two profile inputs yields the eight
    # signed post-clip values [127,127,88,38,-12,38,88,127] at 44.1 kHz.
    expected_mean = 621 / (8 * 128) if profile else 100 / 128 if use_wave_mix else 28 / 128
    tolerance = .015 if profile else .035
    mean = page.wait_for_function(f"()=>{{const m=testAudio.mean();return Math.abs(m-{expected_mean})<{tolerance}&&m;}}", timeout=2500).json_value()
    print(f'{mode} clipped overlap: {mean:.5f} (expected {expected_mean:.5f})', flush=True)
    page.wait_for_function('testVoices()===0 && testAudio.audio.currentTime>clipAt+.62')
    page.evaluate('testBurst()')
    assert page.evaluate('testVoices()') == (0 if use_wave_mix else 8)
    measure = 'const [[old,kept,latest]]=testAudio.tones([419,602,911]);'
    before = 'return old>.06 && kept>.09 && latest<.01;'
    page.wait_for_function('()=>{' + measure + before + '}')
    if use_wave_mix and not profile:
        # Read both bands in the same, fully populated output window.
        high, image = page.wait_for_function("""()=>{
          const [[main,image]]=testAudio.tones([4410,6615]);
          return Math.abs(main-.5)<.01 && image<.002 && [main,image];
        }""", timeout=2500).json_value()
        print(f'XP {backend} at master: 4410 Hz {high:.5f}, 6615 Hz image {image:.6f}', flush=True)
    page.evaluate('window.ninthAt=testAudio.audio.currentTime;testNinth()')
    assert page.evaluate('testVoices()') == (0 if use_wave_mix else 8)
    expected = 'return old<.018 && kept>.07 && latest>.11;' if mode not in ('stock', 'fallback') else before
    page.wait_for_function('()=>{if(testAudio.audio.currentTime<ninthAt+.23)return false;' + measure + expected + '}', timeout=2500)
    print(f'{mode} full-pool output [old, retained, ninth]: ' + str(page.evaluate(
        'testAudio.tones([419,602,911])[0].map(n=>Number(n.toFixed(4)))')), flush=True)
    if use_wave_mix:
        assert page.evaluate("testAudio.blocks.slice(-8).every(([p])=>p<.001)"), 'WaveMix effects leaked to SDL'
    assert not errors, errors


def exercise_startup(page, mode):
    errors = observe(page, startup=mode)
    page.locator('#stage').click()
    page.wait_for_function("testAudio.audio.state==='running'")
    page.evaluate('window.previousAudio=testAudio.audio')
    files = [{'name': n, 'mimeType': 'audio/wav', 'buffer': fixture(n, startup=True)} for n in names]
    page.locator('#soundMode').click()
    page.locator('#xpWavs').set_input_files(files)
    page.wait_for_function('window.testPreparingAudio!==undefined')
    assert page.evaluate("""() => {
      const frame=document.querySelector('iframe.engine').contentWindow;
      return frame.Module && !frame.Module.asm && !frame.document.querySelector('script[src$="SpaceCadetPinball.js"]') && testOpeningCues.length===0;
    }"""), 'the engine started while the WaveMix worklet was still loading'
    page.evaluate('testReleaseWorklet()')
    page.wait_for_function('testOpeningCues.length>0')
    first = page.evaluate('testOpeningCues[0]')
    backend = {'delayed': 'worklet', 'failure': 'buffered', 'sdl': 'sdl'}[mode]
    route = backend != 'sdl'
    assert first == {'id': first['id'], 'ready': route, 'handled': route, 'backend': backend}, first
    assert first['id'] > 0, first
    page.wait_for_function("testAudio.audio!==previousAudio && testAudio.audio.state==='running'")
    page.wait_for_function('testAudio.peaks().some(x=>x>.25)')
    wait_ready(page, 'previousAudio')
    if route:
        assert page.evaluate('testAudio.audio===testPreparingAudio && testAudio.blocks.every(([p])=>p<.001)')
    else:
        assert page.evaluate("testAudio.audio!==testPreparingAudio && testPreparingAudio.state==='closed' && testAudio.blocks.some(([p])=>p>.25)")
    assert not errors, errors
    print(f'XP opening cue {first["id"]}: {backend} only ({mode}).', flush=True)


def exercise_buffer(page, buffered=False):
    errors = observe(page, priority='buffered-queue' if buffered else 'buffer')
    page.locator('#stage').click()
    page.wait_for_function("testAudio.audio.state==='running'")
    page.evaluate('window.previousAudio=testAudio.audio')
    files = [{'name': n, 'mimeType': 'audio/wav', 'buffer': fixture(n, overload=True, device=True)} for n in names]
    files.append({'name': 'wavemix.inf', 'mimeType': 'text/plain', 'buffer':
                  b'[default]\r\nRemix=2\r\nWaveBlocks=2\r\nWaveBlockLen=882\r\n'})
    page.locator('#soundMode').click()
    page.locator('#xpWavs').set_input_files(files)
    wait_ready(page, 'previousAudio')
    assert '保留已排队的声音' in page.locator('#soundMode').get_attribute('aria-label')
    page.locator('#stage').click()
    page.wait_for_function("testAudio.audio.state==='running' && testAudio.master.gain.value>.98")
    wait_for_wave_mix(page)
    backend = 'buffered' if buffered else 'worklet'
    assert page.evaluate("document.querySelector('iframe.engine').contentWindow.Module.xpEffects.backend") == backend
    # Sample positions come from the audio render thread. ScriptProcessor
    # callbacks run on the main thread and can skip blocks under WebGL load.
    page.evaluate("""async ()=>{
      const {audio, master}=testAudio;
      const source=`class QueueProbe extends AudioWorkletProcessor {
        constructor() {
          super();
          // Use steady PCM on both sides of the cut. An abrupt step has
          // pre/post-ringing in the band-limited device output, not a
          // change in its saved cursor. Four ms is beyond either wing.
          this.margin=Math.ceil(sampleRate*.004);
          this.past=new Float32Array(this.margin);
          this.port.onmessage=()=>{ this.stage=0; };
        }
        process(inputs) {
          const samples=inputs[0]?.[0];
          if(!samples) return true;
          if(this.stage!==undefined) return this.focus(samples);
          if(this.done) return true;
          for(let i=0;i<samples.length;i++) {
            if(this.first===undefined && samples[i]>.7 && samples[i]<.9) this.first=currentFrame+i;
            if(this.first!==undefined && samples[i]>.96) {
              this.port.postMessage([this.first, currentFrame+i]);
              this.done=true;
              break;
            }
          }
          return true;
        }
        focus(samples) {
          for(let i=0;i<samples.length;i++) {
            const x=samples[i], frame=currentFrame+i;
            const at=frame%this.margin, before=this.past[at];
            this.past[at]=x;
            if(this.stage===0 && x>=.33) {
              this.stage=1;
              this.port.postMessage({ramp:true});
            } else if(this.stage===1) {
              if(x<.12) {
                this.last=before;
                this.cut=frame;
                this.stage=2;
                this.port.postMessage({cut:frame});
              }
            } else if(this.stage===2 && x>.12) {
              this.resume=frame;
              this.stage=3;
            } else if(this.stage===3 && frame>=this.resume+this.margin) {
              this.port.postMessage({resumed:x, last:this.last, silence:this.resume-this.cut});
              this.stage=4;
            }
          }
          return true;
        }
      }
      registerProcessor('test-queue-probe', QueueProbe);`;
      const url=URL.createObjectURL(new Blob([source], {type:'text/javascript'}));
      try { await audio.audioWorklet.addModule(url); }
      finally { URL.revokeObjectURL(url); }
      const tap=new AudioWorkletNode(audio, 'test-queue-probe', {outputChannelCount:[1]});
      const result=window.testQueue={hits:null, rate:audio.sampleRate, observeFocus:()=>tap.port.postMessage('focus')};
      tap.port.onmessage=({data})=>{
        if(Array.isArray(data)) result.hits=data;
        else Object.assign(result,data);
      };
      master.connect(tap);
      tap.connect(audio.destination); // the probe emits silence
    }""")
    ids = dat_sound_ids()
    page.evaluate("""ids=>{
      const {testPlay}=document.querySelector('iframe.engine').contentWindow.Module.asm;
      for(const id of ids) testPlay(id);
    }""", [ids[n] for n in ('SOUND5.WAV', 'SOUND17.WAV')])
    page.wait_for_function('testQueue.hits!==null', timeout=3500)
    result = page.evaluate('testQueue')
    # Both effects began as game calls in the same JS task. The two
    # immutable 882-frame blocks delay their audible overlap by 160 ms.
    first, second = result['hits']
    measured = (second - first) / result['rate']
    assert abs(measured - .16) <= 16 / result['rate'], result
    assert page.evaluate("testAudio.blocks.slice(-8).every(([p])=>p<.001)")
    assert not errors, errors
    print(f'No-reset WAVEMIX profile ({backend}): queued overlap after {measured * 1000:.3f} ms (expected 160 ms).', flush=True)

    page.wait_for_function('testAudio.peaks().every(p=>p<.001)')
    page.evaluate("""([sound, background])=>{
      const {testPlay}=document.querySelector('iframe.engine').contentWindow.Module.asm;
      window.testCueInBackground=()=>testPlay(background);
      testQueue.observeFocus();
      testPlay(sound);
    }""", [ids[n] for n in ('SOUND12.WAV', 'SOUND17.WAV')])
    page.wait_for_function('testQueue.ramp===true', timeout=4000)
    # Simulate app focus changes, not a click between controls. The audio
    # context keeps ticking during the gap so a mute-only fix cannot pass.
    page.evaluate("document.hasFocus=()=>false; window.dispatchEvent(new Event('blur'))")
    page.wait_for_function('testQueue.cut!==undefined')
    page.evaluate('testCueInBackground()')
    page.wait_for_function('testAudio.audio.currentTime > testQueue.cut/testQueue.rate + .50')
    assert page.evaluate('testQueue.resumed===undefined && testAudio.peaks().every(p=>p<.001)')
    page.evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))")
    page.wait_for_function('testQueue.resumed!==undefined', timeout=3000)
    result = page.evaluate('({resumed:testQueue.resumed, last:testQueue.last, silence:testQueue.silence, rate:testQueue.rate})')
    assert result['silence'] / result['rate'] >= .48, result
    assert abs(result['resumed'] - result['last']) <= 2 / 128, result
    assert page.evaluate("testAudio.blocks.slice(-8).every(([p])=>p<.001)")
    assert not errors, errors
    print('XP device reopened after %.1f ms silence; saved PCM position %+.4f → %+.4f, no SDL replay.' % (
        1000 * result['silence'] / result['rate'], result['last'], result['resumed']), flush=True)


def exercise_recording(page):
    errors = observe(page, recording=True)
    page.locator("#stage").click()
    page.wait_for_function("testAudio.audio.state==='running'")
    page.evaluate("window.remixAudio = testAudio.audio")
    effects = {name: fixture(name) for name in names}
    files = [{"name": n, "mimeType": "audio/wav", "buffer": b} for n, b in effects.items()]
    files.extend([
        {"name": "Pinball.wav", "mimeType": "audio/wav", "buffer": theme_fixture()},
        {"name": "Pinball.mid", "mimeType": "audio/midi", "buffer": midi_fixture()},
    ])
    page.locator("#soundMode").click()
    page.locator("#xpWavs").set_input_files(files)
    wait_ready(page, "remixAudio")
    assert "配乐录音" in page.locator("#soundMode").get_attribute("aria-label")
    wait_for_wave_mix(page)
    resources = page.evaluate("""() => [...testFiles.get(document.querySelector('iframe.engine').contentWindow).keys()]""")
    assert set(resources) == set(names) | {"PINBALL.DAT"}, resources
    assert page.evaluate("testMixCount===1")
    stereo = "const [l,r]=testAudio.tones();return l[0]>.1 && r[1]>.07 && l[1]<.01 && r[0]<.01;"
    page.wait_for_function("()=>{" + stereo + "}")
    # Verify audio is still present after at least one complete loop.
    page.evaluate("window.firstThemeTime=testAudio.audio.currentTime")
    page.wait_for_function("()=>{if(testAudio.audio.currentTime<firstThemeTime+.62)return false;" + stereo + "}")
    assert page.evaluate("testThemeStarts===1")
    page.wait_for_function("testAudio.blocks.length>15 && testAudio.blocks.slice(-10).every(([p])=>p<.001)")
    launch_ball(page)
    watch_flippers(page, music=((0, 733, .08), (1, 1169, .06)))
    page.keyboard.press("m")
    page.wait_for_function("testAudio.peaks().every(p=>p<.001)")
    page.keyboard.press("m")
    page.wait_for_function("()=>{" + stereo + "}")
    # Moving keyboard focus inside the top-level game must not rewind music.
    page.locator('#soundMode').focus()
    page.locator('#stage').click()
    assert page.evaluate('testThemeStarts===1')
    page.keyboard.press('F3')
    page.wait_for_function("document.querySelector('#state').textContent.includes('\u5df2\u6682\u505c')")
    page.wait_for_function("testAudio.peaks().every(p=>p<.001)")
    page.evaluate("window.dispatchEvent(new Event('pagehide')); window.dispatchEvent(new Event('pageshow'))")
    assert page.evaluate('testThemeStarts===1'), 'reactivating an explicitly paused game must not start music'
    page.keyboard.press('F3')
    page.wait_for_function('testThemeStarts===2')
    page.wait_for_function("()=>{" + stereo + "}")
    # Regain focus without changing the visibility flag, as when returning
    # from a different application (simulated for headless Chromium).
    page.evaluate("document.hasFocus=()=>false; window.dispatchEvent(new Event('blur'))")
    page.wait_for_function("testAudio.peaks().every(p=>p<.001)")
    page.evaluate("delete document.hasFocus; window.dispatchEvent(new Event('focus'))")
    page.wait_for_function('testThemeStarts===3')
    page.wait_for_function("()=>{" + stereo + "}")
    page.keyboard.press('F3')
    page.wait_for_function("testAudio.peaks().every(p=>p<.001)")
    page.keyboard.press('F2')  # resumes and dispatches start-game; only one music restart
    page.wait_for_function('testThemeStarts===4')
    page.wait_for_function("()=>{" + stereo + "}")
    page.evaluate("window.dispatchEvent(new Event('pagehide'))")
    page.wait_for_function("testAudio.peaks().every(p=>p<.001)")
    page.evaluate("window.dispatchEvent(new Event('pageshow'))")
    page.wait_for_function('testThemeStarts===5')
    page.wait_for_function("()=>{" + stereo + "}")
    page.evaluate("window.recordingAudio=testAudio.audio")
    page.locator("#soundMode").click()
    page.locator("#useRemix").click()
    wait_ready(page, "recordingAudio")
    assert page.evaluate("testMixCount===2")
    assert not errors, errors
    print('XP recording transport: stereo loop, F3 stop/resume, focus vs. app deactivation, F2 while paused and page lifecycle.', flush=True)


def exercise(page, local=None, mobile=False):
    errors = observe(page)
    button = page.locator("#soundMode")
    page.locator("#stage").click()
    page.wait_for_function("testAudio.audio.state==='running' && testAudio.master.gain.value>.65")
    page.evaluate("window.remixV1 = testAudio.audio")
    samples = {name: (local[name].read_bytes() if local else fixture(name)) for name in names}
    song = local.get('PINBALL.MID').read_bytes() if local and local.get('PINBALL.MID') else midi_fixture()
    files = [
        {"name": name.lower() if i % 2 else name, "mimeType": "audio/wav", "buffer": data}
        for i, (name, data) in enumerate(samples.items())
    ]
    files.append({"name": "pinball.mid", "mimeType": "audio/midi", "buffer": song})
    button.click()
    assert page.get_by_role("dialog").is_visible()
    page.locator("#xpWavs").set_input_files(files[1:])
    page.get_by_role("status").filter(has_text="缺少音效").wait_for(state="visible")
    assert page.evaluate("testAudio.audio===remixV1")
    page.locator("#xpWavs").set_input_files(files)
    wait_ready(page, "remixV1")
    assert "原 WAV" in button.get_attribute("aria-label")
    wait_for_wave_mix(page)
    assert page.locator("#score").get_attribute("data-score") == "0"
    assert page.evaluate("testMixCount === 1") # no Web Audio synthesizer in the new engine

    hashes = page.evaluate("""async ()=>{
      const frame=document.querySelector('iframe.engine').contentWindow;
      const files=testFiles.get(frame);
      return Object.fromEntries(await Promise.all([...files].map(async ([name,bytes])=>[
        name,[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))]
          .map(x=>x.toString(16).padStart(2,'0')).join('')
      ])));
    }""")
    assert set(hashes) == set(names) | {"PINBALL.MID", "PINBALL.DAT"}, hashes.keys()
    assert hashes.pop("PINBALL.DAT") == hashlib.sha256((root / "public/cadet-restored.dat").read_bytes()).hexdigest()
    assert hashes == {**{n: hashlib.sha256(b).hexdigest() for n, b in samples.items()}, "PINBALL.MID": hashlib.sha256(song).hexdigest()}

    page.locator("#stage").click()
    page.wait_for_function("testAudio.audio.state==='running' && testAudio.master.gain.value>.98")
    # Imported MIDI still plays through SDL_mixer, independently from the
    # mechanical bus. Check the raw SDL signal only for synthesized music.
    page.wait_for_function("testAudio.blocks.filter(([peak])=>peak>.012).length>24", timeout=10000)
    launch_ball(page, mobile)
    if local:
        page.keyboard.press("z")
        # An arbitrary XP pack has no fixture tones; this is only a basic
        # playback smoke test, not a comparison with native XP.
        page.wait_for_function("testAudio.peaks().some(p=>p>.02)", timeout=10000)
    else:
        watch_flippers(page)

    page.keyboard.press("m")
    page.wait_for_function("testAudio.master.gain.value<.001")
    assert page.locator("#sound").get_attribute("aria-pressed") == "true"
    page.evaluate("window.xpAudio = testAudio.audio")
    button.click()
    assert page.locator("#useRemix").is_visible()
    bounds = page.get_by_role("dialog").bounding_box()
    assert 0 <= bounds["x"] and bounds["x"] + bounds["width"] <= page.viewport_size["width"] + 1
    page.locator("#useRemix").click()
    wait_ready(page,"xpAudio")
    assert page.evaluate("testMixCount===2 && testAudio.master.gain.value===0")
    page.locator("#sound").click()
    page.wait_for_function("testAudio.master.gain.value>.65 && testAudio.audio.state==='running'")
    assert not errors, errors


with sync_playwright() as playwright:
    browser = playwright.chromium.launch()
    desktop = browser.new_page(viewport={"width": 1200, "height": 760})
    exercise(desktop)
    desktop.close()
    for mode in ('stock', 'fallback', 'xp', 'profile', 'buffered', 'buffered-profile', 'recovery'):
        priority = browser.new_page(viewport={"width": 1050, "height": 700})
        exercise_priority(priority, mode)
        priority.close()
    for mode in ('delayed', 'failure', 'sdl'):
        startup = browser.new_page(viewport={"width": 1050, "height": 700})
        exercise_startup(startup, mode)
        startup.close()
    for buffered in (False, True):
        buffers = browser.new_page(viewport={"width": 1050, "height": 700})
        exercise_buffer(buffers, buffered)
        buffers.close()
    recording = browser.new_page(viewport={"width": 1200, "height": 760})
    exercise_recording(recording)
    recording.close()
    mobile = browser.new_page(viewport={"width": 390, "height": 844}, has_touch=True)
    exercise(mobile, mobile=True)
    mobile.close()
    if path := os.environ.get("FLIGHT_XP_WAVS"):
        local = {p.name.upper():p for p in Path(path).iterdir() if p.is_file()}
        real = browser.new_page(viewport={"width": 1200, "height": 760})
        exercise(real, local=local)
        real.close()
        print("User-provided XP pack: identical WAV/MIDI files in engine, non-silent music/effects playback and remix restore.")
    browser.close()
    print("XP sound passed with synthetic files: native WAV/MIDI, WaveMix opening cue, sum, device format, millisecond cursor, no-reset buffers and device reactivation, stock/SDL/AudioWorklet/buffered XP full pool, stereo recording loop and overlap with native hits, mute, page lifecycle, restart, restore, desktop and mobile.")
