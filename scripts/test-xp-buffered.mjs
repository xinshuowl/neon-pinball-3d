import assert from 'node:assert/strict';
import { createBufferedWaveMix } from '../src/flight-xp-wave-buffered.js';
import { createWaveMix } from '../src/flight-xp-wave-mix.js';
import { defaultWaveMixProfile } from '../src/flight-xp-wave-profile.js';
import { waveOutLookahead } from '../src/flight-xp-wave-out.js';

class AudioProbe extends EventTarget {
  constructor(state = 'running') {
    super();
    this.state = state;
    this.sampleRate = 48000;
    this.currentTime = 0;
    this.sources = [];
    this.connections = [];
    this.stateListeners = new Set();
  }

  addEventListener(type, listener, options) {
    if (type === 'statechange') this.stateListeners.add(listener);
    super.addEventListener(type, listener, options);
  }

  removeEventListener(type, listener, options) {
    if (type === 'statechange') this.stateListeners.delete(listener);
    super.removeEventListener(type, listener, options);
  }

  createGain() {
    const bus = {
      connect: destination => this.connections.push(destination),
      disconnect: () => this.connections.pop(),
    };
    return bus;
  }

  createBuffer(channels, length, sampleRate) {
    assert.equal(sampleRate, this.sampleRate);
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return {
      numberOfChannels: channels,
      length,
      sampleRate,
      getChannelData: channel => data[channel],
    };
  }

  createBufferSource() {
    const source = {
      buffer: null,
      started: undefined,
      stopped: undefined,
      output: undefined,
      connect: output => { source.output = output; },
      disconnect: () => { source.output = undefined; },
      start: at => { source.started = at; },
      stop: at => { source.stopped = at; },
    };
    this.sources.push(source);
    return source;
  }
}

const timers = new Map();
let timerId = 0;
const realSetTimeout = globalThis.setTimeout;
const realClearTimeout = globalThis.clearTimeout;
globalThis.setTimeout = (callback, delay) => {
  const id = ++timerId;
  timers.set(id, { callback, delay });
  return id;
};
globalThis.clearTimeout = id => timers.delete(id);

function fireTimer() {
  assert(timers.size, 'the live WaveMix buffer should request its next render');
  const [id, timer] = timers.entries().next().value;
  timers.delete(id);
  timer.callback();
  assert.equal(timer.delay, 125, 'refresh buffers in the middle of the scheduled window');
}

const quantum = async () => new Promise(resolve => queueMicrotask(resolve));
function spectralAmplitude(samples, hz, start, length) {
  let real = 0, imag = 0;
  for (let i = 0; i < length; i++) {
    const window = .5 - .5 * Math.cos(2 * Math.PI * i / length);
    const phase = 2 * Math.PI * hz * (start + i) / 48000;
    real += samples[start + i] * window * Math.cos(phase);
    imag += samples[start + i] * window * Math.sin(phase);
  }
  return 4 * Math.hypot(real, imag) / length;
}
const rate = defaultWaveMixProfile.rate;
const profile = Object.freeze({
  ...defaultWaveMixProfile,
  blockFrames: rate >> 4,
  waveBlocks: 3,
  resetRemix: true,
  goodWavePos: true,
});
const sampleClip = hz => Uint8Array.from({ length: rate * 2 }, (_, i) =>
  128 + Math.round(70 * Math.sin(2 * Math.PI * hz * i / rate)));
const pcm = [null, sampleClip(440), sampleClip(880), sampleClip(1320)];
const pitchGain = new Float32Array(12000);
const audio = new AudioProbe();
const effects = createBufferedWaveMix(audio, pcm, profile, true);
const master = { id: 'shared output' };
effects.connect(master);

const lookahead = waveOutLookahead(rate, audio.sampleRate);
const first = 29;
effects.send({ id: 1, frame: 100, tick: 100 });
effects.send({ id: 2, frame: 120, tick: 101 });
await quantum();
assert.equal(audio.sources.length, 1, 'events in one WASM turn share one rendered buffer');
assert.equal(audio.sources[0].started, Math.ceil(.012 * audio.sampleRate) / audio.sampleRate);
assert.equal(audio.connections[0], master);
const initial = audio.sources[0].buffer;
assert.equal(initial.numberOfChannels, 1);
assert(initial.getChannelData(0).some(value => value !== 0), 'the first hit is audible without waiting for a second turn');

// Independent WaveMix output is the oracle. Batched events retain their
// millisecond-domain offset while sharing the previewed device buffer.
const expected = new Float32Array(initial.length);
const reference = createWaveMix(pcm, audio.sampleRate, profile);
reference.play(1, first, 100);
reference.play(2, first + 20, 101);
reference.render(expected, 0);
assert.deepEqual(initial.getChannelData(0), expected, 'initial buffer matches the XP mixer');

// Committing the audible prefix before replacement must preserve the exact
// filter phase and samples at the cut; an audio block must neither jump nor
// repeat when a long hit spans several scheduler callbacks.
const start1 = Math.ceil(.012 * audio.sampleRate);
const start2 = Math.ceil((.137 + .012) * audio.sampleRate);
const heard1 = start2 - start1;
reference.render(new Float32Array(heard1), 0);
audio.currentTime = .137;
fireTimer();
assert.equal(audio.sources.length, 2);
assert.equal(audio.sources[0].stopped, start2 / audio.sampleRate);
assert.equal(audio.sources[1].started, start2 / audio.sampleRate);
assert.equal(audio.sources[0].buffer.getChannelData(0)[heard1], audio.sources[1].buffer.getChannelData(0)[0]);
assert(audio.sources[1].buffer.getChannelData(0).some(value => value !== 0));

// A new impact arriving between two timer renders is mixed into the preserved
// device position, not lost with the discarded future preview.
const start3 = Math.ceil((.2 + .012) * audio.sampleRate);
const heard2 = start3 - start2;
const cursor = heard1 + heard2;
reference.render(new Float32Array(heard2), heard1);
audio.currentTime = .2;
const thirdFrame = Math.ceil(cursor * rate / audio.sampleRate) + lookahead;
effects.send({ id: 3, frame: Math.ceil(audio.currentTime * rate + lookahead), tick: 200 });
await quantum();
assert.equal(audio.sources.length, 3);
assert.equal(audio.sources[1].stopped, start3 / audio.sampleRate);
assert.equal(audio.sources[2].started, start3 / audio.sampleRate);
assert.equal(audio.sources[1].buffer.getChannelData(0)[heard2], audio.sources[2].buffer.getChannelData(0)[0]);
const withoutImpact = reference.fork();
const baselinePcm = new Float32Array(pitchGain.length);
withoutImpact.render(baselinePcm, cursor);
const actualPcm = audio.sources[2].buffer.getChannelData(0);
const impact = spectralAmplitude(actualPcm, 1320, 256, 4096);
const baseline = spectralAmplitude(baselinePcm, 1320, 256, 4096);
assert(impact > baseline + .12, `later impact must survive the buffered remix: ${impact} vs ${baseline}`);
assert(audio.sources[2].buffer.getChannelData(0).some(value => value !== 0), 'the later hit survives an earlier buffer preview');
effects.dispose();
assert.equal(audio.sources[2].stopped, undefined, 'completed renders should not be abruptly interrupted by disposal');
assert.equal(timers.size, 0);
assert.equal(audio.stateListeners.size, 0, 'dispose removes the audio-clock listener');
assert.equal(audio.connections.length, 0);

// Do not start replacement audio while autoplay keeps the audio clock frozen.
// A single resume event must flush a pending first cue exactly once.
const suspended = new AudioProbe('suspended');
const waiting = createBufferedWaveMix(suspended, pcm, profile, true);
waiting.send({ id: 1, frame: first, tick: 1 });
await quantum();
assert.equal(suspended.sources.length, 0);
assert.equal(timers.size, 0);
suspended.state = 'running';
suspended.dispatchEvent(new Event('statechange'));
assert.equal(suspended.sources.length, 1);
assert(suspended.sources[0].buffer.getChannelData(0).some(value => value !== 0));
waiting.dispose();
assert.equal(timers.size, 0);

// Device activation travels through the same scheduler on the compatibility
// route. Deactivation discards queued buffers, and dispose detaches its clock.
const device = new AudioProbe();
const deviceEffects = createBufferedWaveMix(device, pcm, profile, true);
deviceEffects.send({ id: 1, frame: first, tick: 1 });
await quantum();
const audioProbeSamples = device.sources[0].buffer.getChannelData(0);
assert(audioProbeSamples.some(value => value !== 0));
deviceEffects.send({ active: false, frame: 80 });
await quantum();
assert.equal(device.sources.length, 2);
assert(device.sources[1].buffer.getChannelData(0).every(value => value === 0));
deviceEffects.dispose();
assert.equal(timers.size, 0);

globalThis.setTimeout = realSetTimeout;
globalThis.clearTimeout = realClearTimeout;
console.log('Buffered XP WaveMix passed: shared profile, same-turn mixing, precise sample continuity across timed replacements, later-hit delivery, suspended-context resume, device deactivation, and cleanup.');

