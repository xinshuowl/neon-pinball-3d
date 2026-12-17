import { createBufferedWaveMix } from './flight-xp-wave-buffered.js';
import { waveOutLookahead } from './flight-xp-wave-out.js';
import { defaultWaveMixProfile } from './flight-xp-wave-profile.js';

// loader::loadfrom assigns sound IDs in DAT group order, from 1, to groups
// marked 202. Do not infer IDs from a WAV's filename or a 3D frame cue.
export function xpSoundNames(dat) {
  const d = new DataView(dat.buffer, dat.byteOffset, dat.byteLength);
  const decoder = new TextDecoder();
  const bad = () => new Error('无法读取球台原声音效编号。');
  if (dat.length < 183) throw bad();
  const names = [null];
  for (let at = 183; at < dat.length;) {
    const records = dat[at++];
    let type, filename;
    for (let i = 0; i < records; i++) {
      if (at >= dat.length) throw bad();
      const kind = dat[at++];
      let size = 0;
      if (kind === 0 || kind === 2) size = 2;
      else if (kind !== 13) {
        if (at + 4 > dat.length) throw bad();
        size = d.getUint32(at, true);
        at += 4;
      }
      if (at + size > dat.length) throw bad();
      if (kind === 0 && type === undefined) type = d.getUint16(at, true);
      if (kind === 9 && filename === undefined) filename = decoder.decode(dat.subarray(at, at + size)).split('\0', 1)[0];
      at += size;
    }
    if (type === 202 && names.length < 65) {
      if (!filename) throw bad();
      names.push(filename.toUpperCase());
    }
  }
  return names;
}

export function createXpEffects(dat, files, profile = defaultWaveMixProfile) {
  const { rate, channels } = profile;
  // The pack already validates the fixed PCM header. Use only the data
  // chunk (not its padding or trailing metadata) and keep FS bytes intact.
  const pcm = xpSoundNames(dat).map((name) => {
    const wav = files.get(name);
    if (!wav) return null;
    const size = new DataView(wav.buffer, wav.byteOffset, wav.byteLength).getUint32(40, true);
    return wav.subarray(44, 44 + size);
  });
  let output, context, preparing, master, disposed = false, active = true;
  function closePreparing() {
    const audio = preparing;
    preparing = undefined;
    if (audio && audio.state !== 'closed') void audio.close().catch(() => {});
  }
  function buffered(audio) {
    return createBufferedWaveMix(audio, pcm, profile, active);
  }
  async function worklet(audio) {
    if (typeof AudioWorkletNode !== 'function' || !audio.audioWorklet) return;
    let timeout;
    try {
      await Promise.race([
        audio.audioWorklet.addModule(new URL('./flight-xp-wave-worklet.js', import.meta.url)),
        new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('AudioWorklet startup timed out')), 5000); }),
      ]);
      if (disposed || audio.state === 'closed') return;
      const node = new AudioWorkletNode(audio, 'cadet-xp-wave-mix', {
        numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [channels], processorOptions: { pcm, profile, active },
      });
      const route = {
        kind: 'worklet',
        connect(destination) { node.connect(destination); },
        send(event) { node.port.postMessage(event); },
        dispose() { node.disconnect(); node.port.close(); },
      };
      node.addEventListener('processorerror', () => {
        if (disposed || output !== route) return;
        route.dispose();
        output = undefined;
        // The processor is no longer usable. Start subsequent hits on the
        // same master without replaying any already dispatched sounds.
        try {
          output = buffered(audio);
          if (master) output.connect(master);
        } catch (error) {
          output?.dispose();
          output = undefined;
          console.warn('XP WaveMix unavailable; using SDL effects.', error);
        }
      });
      return route;
    } catch (error) {
      if (!disposed) console.warn('XP audio worklet unavailable; using buffered WaveMix.', error);
    } finally {
      clearTimeout(timeout);
    }
  }
  async function prepare() {
    // Install one definitive route before the first new-game event, even
    // if the worklet is missing, blocked, or fails during initialization.
    const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
    if (disposed || !Audio) return;
    try {
      const audio = preparing = new Audio();
      const route = await worklet(audio);
      if (disposed || audio.state === 'closed') {
        route?.dispose();
        return;
      }
      output = route ?? buffered(audio);
      context = audio;
      preparing = undefined; // the caller transfers ownership to SDL
      return audio;
    } catch (error) {
      if (!disposed) console.warn('XP WaveMix unavailable; using SDL effects.', error);
    } finally {
      closePreparing();
    }
  }
  function connect(destination) {
    master = destination;
    output?.connect(master);
  }
  // The centered output filter reads ahead. Allow at least one render
  // quantum for delivery even on high-rate devices; don't add filter delay
  // on top of the two-quantum scheduling margin at 44.1/48 kHz.
  function nextFrame() {
    const quantum = 128 * rate / context.sampleRate;
    const ahead = waveOutLookahead(rate, context.sampleRate);
    return Math.ceil(context.currentTime * rate + Math.max(quantum * 2, quantum + ahead));
  }
  function setActive(value) {
    if (active === value || disposed) return;
    active = value;
    if (output && context.state !== 'closed') output.send({ active, frame: nextFrame() });
  }
  function play(id) {
    if (disposed || !pcm[id]?.length) return false;
    // Never send a new background hit to SDL as a fallback. The WASM still
    // returns the original sound duration when we handle this call.
    if (!active) return true;
    if (!output || context.state === 'closed') return false;
    output.send({ id, frame: nextFrame(), tick: Math.floor(performance.now()) });
    return true;
  }
  function dispose() {
    disposed = true;
    closePreparing();
    output?.dispose();
    output = master = context = undefined;
  }
  return {
    prepare, connect, play, setActive, dispose,
    get active() { return !!output; },
    get backend() { return output?.kind ?? 'sdl'; },
  };
}
