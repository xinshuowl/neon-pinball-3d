import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createWaveMix, waveMixRate } from '../src/flight-xp-wave-mix.js';
import { xpSoundNames } from '../src/flight-xp-wave-player.js';
import { readXpWavs, xpWaveNames } from '../src/flight-sound-pack.js';
import { defaultWaveMixProfile, readXpWaveMixProfiles, xpWaveMixName } from '../src/flight-xp-wave-profile.js';

const dat = await readFile(new URL('../public/cadet-restored.dat', import.meta.url));
const manifest = JSON.parse(await readFile(new URL('../vendor/cadet/assets/manifest.json', import.meta.url), 'utf8'));
const names = xpSoundNames(dat);
assert.equal(names.length, 49);
assert.equal(names[1], '...', 'the non-WAV group still occupies loader ID 1');
assert.equal(names[10], 'SOUND12.WAV');
assert.equal(names[44], 'SOUND104.WAV');
assert.equal(names[45], 'SOUND105.WAV');
assert.equal(names[0], null);
assert.equal(new Set(names).size, names.length);
assert.deepEqual(names.slice(2).sort(), manifest.filter(name => /\.wav$/i.test(name)).map(name => name.toUpperCase()).sort());
assert(xpWaveNames(manifest).every(name => names.includes(name)));
assert.throws(() => xpSoundNames(dat.subarray(0, -1)), /音效编号/);

const mixProfile = (rate, extra) => ({ ...defaultWaveMixProfile, rate, blockFrames: rate >> 4, ...extra });
const bytes = (v) => Uint8Array.from(v);
const sample = (mixer, length, firstFrame) => {
  const f32 = new Float32Array(length);
  mixer.render(f32, firstFrame);
  return [...f32].map(v => v * 128);
};
let mixer = createWaveMix([null, bytes([0, 1, 127, 128, 129, 255])], waveMixRate);
mixer.play(1, 2, 1);
assert.deepEqual(sample(mixer, 10), [0, 0, -128, -127, -1, 0, 1, 0, 0, 0]);

// Preview rendering must not consume device time or mutate the live queue.
// Seven mixed requests plus a repeated sound exercise LRU/channel ownership.
const clones = [null, bytes(Array(64).fill(148)), bytes(Array(64).fill(132)), bytes(Array(64).fill(160))];
const live = createWaveMix(clones, waveMixRate, mixProfile(waveMixRate, { blockFrames: 8, waveBlocks: 2 }));
live.play(1, 2, 1);
const state = live.fork();
const preview = state.fork();
const previewPcm = sample(preview, 20);
assert.deepEqual(sample(state.fork(), 8), sample(live.fork(), 8), 'a preview must not advance the audible device');
assert(previewPcm.some(Boolean));
live.play(2, 12, 2);
assert.equal(live.fork().hasMore(), true, 'an arrival after a preview still has room in the device queue');



// Clipping each add would have produced 27/-28; clip only the complete sum.
for (const [a, b, expected] of [[100, -100, 100], [-100, 100, -100]]) {
  mixer = createWaveMix([null, bytes([128 + a, 128 + a, 255]), bytes([128 + b, 255])], waveMixRate);
  mixer.play(1, 0, 5); mixer.play(1, 0, 5); mixer.play(2, 0, 5);
  assert.deepEqual(sample(mixer, 3), [expected, a > 0 ? 127 : -128, 0]);
}

const held = Array.from({length: 10}, (_, i) => bytes(Array(8).fill(i === 9 ? 146 : 128 + i)));
mixer = createWaveMix(held, waveMixRate);
const timestamps = [100, 80, 30, 45, 40, 30, 77, 120];
for (let i = 1; i <= 8; i++) mixer.play(i, 0, timestamps[i - 1]);
mixer.play(9, 1, 121);
assert.deepEqual(sample(mixer, 3), [36, 36 - 3 + 18, 36 - 3 + 18]);

// The device receives the clipped 8-bit mix, not individually converted
// voices. Check its native samples independently of the output filter.
mixer = createWaveMix([null, bytes([136, 136]), bytes([130, 132, 136, 136])], waveMixRate);
mixer.play(1, 0, 0); mixer.play(2, 2, 0);
assert.deepEqual(sample(mixer, 6), [8, 0, 2, 4, 8, 0]);

// An impulse has a known time and a symmetric response. Filtering a pair
// of simultaneous loud impulses must match filtering the pre-clipped one.
for (const outputRate of [22050, 44100, 48000, 96000, 192000]) {
  function impulse(copies, value) {
    const m = createWaveMix([null, bytes([value, 128])], outputRate);
    for (let i = 0; i < copies; i++) m.play(1, waveMixRate / 25, i);
    return sample(m, outputRate / 10);
  }
  const centered = impulse(1, 255);
  assert.deepEqual(impulse(2, 228), centered);
  const peak = outputRate / 25;
  assert.equal(centered.indexOf(Math.max(...centered)), peak, 'centered filter must not delay impacts');
  assert(Math.abs(centered[peak] / 127 - .98) < .001);
  for (let i = 1; i <= Math.floor(outputRate * .003); i++) {
    assert(Math.abs(centered[peak - i] - centered[peak + i]) < 1e-5, 'symmetric response');
  }
  assert.equal(centered.at(-1), 0);
}

// An exact five-sample period isolates a high partial and its first image.
// Measure one second away from the start/end, using the quantized source
// as the level reference rather than the unquantized sine amplitude.
function amplitude(pcm, rate, hz, offset = 0) {
  let re = 0, im = 0;
  const step = 2 * Math.PI * hz / rate;
  for (let i = 0; i < rate; i++) {
    re += pcm[offset + i] * Math.cos(i * step);
    im += pcm[offset + i] * Math.sin(i * step);
  }
  return 2 * Math.hypot(re, im) / rate;
}
const tone = Uint8Array.from({ length: waveMixRate * 2 }, (_, i) => 128 + Math.round(80 * Math.sin(4 * Math.PI * i / 5)));
const reference = amplitude(tone, waveMixRate, 4410);
for (const outputRate of [44100, 48000, 96000]) {
  const m = createWaveMix([null, tone], outputRate);
  m.play(1, 0, 1);
  const out = sample(m, outputRate * 1.5);
  const main = amplitude(out, outputRate, 4410, outputRate / 2);
  const image = amplitude(out, outputRate, 6615, outputRate / 2);
  assert(Math.abs(main / reference - 1) < .001, `loss of high frequencies at ${outputRate} Hz`);
  assert(image / main < .00032, `insufficient image rejection at ${outputRate} Hz`);
}

// Rendering in separate worklet blocks must not reset the sample-rate phase.
function start() {
  const m = createWaveMix(held, 48000);
  m.play(2, 2941, 1);
  m.play(9, 2945, 2);
  return m;
}
mixer = start();
assert.deepEqual([...sample(mixer, 17, 12800), ...sample(mixer, 29, 12817), ...sample(mixer, 97, 12846)], sample(start(), 143, 12800));
// Integer interpolation is done per voice; a fractional delta must truncate
// toward zero, and the very last input has no next value to interpolate to.
for (const [rate, expected] of [
  [22050, [0, 3, 7, 3, -1, -1, -2, -2]],
  [44100, [0, 1, 2, 3, 7, 5, 3, 1, -1, -1, -1, -1, -2, -2, -2, -2]],
]) {
  const render = createWaveMix([null, bytes([128, 135, 127, 126])], rate, mixProfile(rate));
  render.play(1, 0, 1);
  assert.deepEqual(sample(render, expected.length + 1), [...expected.slice(0, -1), 0, 0]);
}
const two = createWaveMix([null, bytes([228, 28])], 22050, mixProfile(22050));
two.play(1, 0, 1); two.play(1, 0, 1);
assert.deepEqual(sample(two, 5), [127, 0, -128, 0, 0], 'upsample before summing and clipping');
assert.throws(() => createWaveMix([], 48000, mixProfile(48000)), /Unsupported/);

// A virtual waveOut device. A 4-frame block makes the queue boundary
// observable in a short, deterministic PCM trace (not a wall-clock test).
const level = (amplitude, length = 24) => bytes(Array(length).fill(128 + amplitude));
for (const [resetRemix, waveBlocks, onset] of [[true, 2, 2], [false, 2, 8], [false, 3, 12]]) {
  const m = createWaveMix([null, level(20), level(6, 5)], waveMixRate,
    mixProfile(waveMixRate, { resetRemix, blockFrames: 4, waveBlocks }));
  m.play(1, 0, 1);
  m.play(2, 2, 2);
  assert.deepEqual(sample(m, 20), Array.from({length: 20}, (_, i) => 20 + (i >= onset && i < onset + 4 ? 6 : 0)),
    'remix changes only audio that has not reached the device; no-reset starts at the write cursor');
}

// Full-pool replacement must also leave a replaced voice's already queued
// samples alone on a NoResetRemix device, even if the event arrives early.
const backlog = createWaveMix([null, level(2), level(1), level(16)], waveMixRate,
  mixProfile(waveMixRate, { resetRemix: false, blockFrames: 4, waveBlocks: 2 }));
backlog.play(1, 0, 1);
for (let i = 2; i <= 8; i++) backlog.play(2, 0, i);
backlog.play(3, 2, 9);
assert.deepEqual(sample(backlog, 12), [2, 2, 2, 2, 2, 2, 2, 2, 23, 23, 23, 23]);

// The short waveform has ended by frame 1, but the Sound channel is not
// free before the first device completion. At frame 2 the oldest long
// voice loses its tail; at frame 4 the completed short voice is available.
for (const [hit, after] of [[2, 22], [4, 24]]) {
  const m = createWaveMix([null, level(2), level(7, 2), level(1), level(16)], waveMixRate,
    mixProfile(waveMixRate, { blockFrames: 4, waveBlocks: 2 }));
  m.play(1, 0, 1);
  m.play(2, 0, 2);
  for (let i = 3; i <= 8; i++) m.play(3, 0, i);
  m.play(4, hit, 9);
  assert.deepEqual(sample(m, hit + 2), [15, ...Array(hit - 1).fill(8), after, after]);
}

// Two plays of the same WAV, same timer tick. The first instance ends in
// channel 1, but SoundCallBackWndProc releases the matching lower index
// (0) on the tie. Channel 0's still-audible instance is then replaced.
const tied = createWaveMix([null, level(7, 5), level(21, 4), level(3, 2)], waveMixRate,
  mixProfile(waveMixRate, { blockFrames: 2, waveBlocks: 2 }));
tied.play(3, 0, 1);
tied.play(1, 0, 1);
tied.play(1, 2, 1);
tied.play(2, 4, 1);
assert.deepEqual(sample(tied, 7), [10, 7, 14, 14, 21, 21, 21]);

// The device clock stops while waveOut is closed, while render time and
// command order keep advancing. No background cue is queued for later.
for (const resetRemix of [true, false]) {
  const m = createWaveMix([null, bytes([132, 136, 140, 144, 148, 152, 156, 160, 255]), level(42)], waveMixRate,
    mixProfile(waveMixRate, { resetRemix, blockFrames: 4, waveBlocks: 2 }));
  m.play(1, 0, 1);
  m.setActive(false, 3);
  m.play(2, 5, 2);
  m.setActive(true, 10);
  assert.deepEqual(sample(m, 5), [4, 8, 12, 0, 0]);
  assert.deepEqual(sample(m, 12, 5), [0, 0, 0, 0, 0, 16, 20, 24, 28, 32, 0, 0]);
}

// A hit submitted before deactivation but not yet audible is still a
// logical clip. No-reset had scheduled it at device frame 8. Resume at
// device frame 3, so the hit arrives 5 active frames after coming back.
const reopened = createWaveMix([null, level(2), level(7, 5)], waveMixRate,
  mixProfile(waveMixRate, { resetRemix: false, blockFrames: 4, waveBlocks: 2 }));
reopened.play(1, 0, 1);
reopened.play(2, 1, 2);
reopened.setActive(false, 3);
reopened.setActive(true, 10);
assert.deepEqual(sample(reopened, 21), [2, 2, 2, ...Array(7).fill(0), ...Array(5).fill(2), 9, 9, 9, 9, 2, 2]);

// An asynchronously created worklet may already start inactive.
const initiallyClosed = createWaveMix([null, level(3, 4)], waveMixRate, defaultWaveMixProfile, false);
initiallyClosed.play(1, 0, 1);
initiallyClosed.setActive(true, 4);
initiallyClosed.play(1, 4, 2);
assert.deepEqual(sample(initiallyClosed, 8), [0, 0, 0, 0, 3, 3, 3, 0]);

// The fallback position is in bytes, not frames. At 1 ms the reported
// cursors are 8 mono frames, 20 stereo frames or 44 stereo frames. A
// high-priority hit rewinds to that point before mixing the new sound in.
for (const [rate, channels, hit, estimated] of [[11025, 1, 22, 8], [22050, 2, 44, 20], [44100, 2, 88, 44]]) {
  const ramp = bytes(Array.from({ length: 28 + (rate === waveMixRate ? 16 : 0) }, (_, i) => 129 + i * rate / waveMixRate));
  for (const goodWavePos of [true, false]) {
    const m = createWaveMix([null, ramp, level(17, 10)], rate, mixProfile(rate, { channels, goodWavePos, blockFrames: 16 }));
    m.play(1, 0, 1);
    m.play(2, hit, 2);
    const cursor = goodWavePos ? hit : estimated;
    const result = sample(m, hit + 3);
    assert.deepEqual(result.slice(hit - 2), [hit - 1, hit, cursor + 18, cursor + 19, cursor + 20],
      `reset position, rate=${rate}, channels=${channels}, driver=${goodWavePos}`);
  }
}

// WaveOut can notify us that the final buffer played before the software
// estimate reaches the end of the clip. Retry after the clock advances;
// otherwise the next hit inherits an obsolete cursor and starts late.
const clockBehind = createWaveMix([null, level(4, 4), level(35, 5)], waveMixRate,
  mixProfile(waveMixRate, { goodWavePos: false, blockFrames: 4 }));
clockBehind.play(1, 0, 1);
clockBehind.play(2, 12, 2);
assert.deepEqual(sample(clockBehind, 19), [4, 4, 4, ...Array(9).fill(0), 35, 35, 35, 35, 0, 0, 0]);

// On focus loss XP saves the estimated (not the last actually rendered)
// position. Reopening anchors the millisecond clock to that byte offset.
const clockReopened = createWaveMix([null, bytes(Array.from({ length: 60 }, (_, i) => 129 + i)), level(30)], waveMixRate,
  mixProfile(waveMixRate, { goodWavePos: false, blockFrames: 16 }));
clockReopened.play(1, 0, 1);
clockReopened.setActive(false, 22);
clockReopened.play(2, 30, 2);
clockReopened.setActive(true, 80);
clockReopened.play(2, 102, 3);
const reopenedPcm = sample(clockReopened, 106);
assert.deepEqual(reopenedPcm.slice(20, 82), [21, 22, ...Array(58).fill(0), 9, 10]);
assert.deepEqual(reopenedPcm.slice(100), [29, 30, 47, 48, 49, 50]);

const inf = '[General]\r\nWaveOutDevice=0\r\n[DeFaUlT]\r\nSamplesPerSec="22" ; baseline\r\nChannels=2\r\n' +
  '[WinNT:XP test device]\r\nChannels=2\r\nSamplesPerSec=44\r\n[WinNT:Inherit]\r\nChannels=2\r\n' +
  '[WinNT:Buffer only]\r\nRemix=2\r\n[Win95:Ignored]\r\nSamplesPerSec=11\r\n';
const profiles = [
  { ...mixProfile(22050), section: null },
  { ...mixProfile(44100), section: 'WinNT:XP test device', channels: 2 },
  { ...mixProfile(22050), section: 'WinNT:Inherit', channels: 2 },
  { ...mixProfile(22050), section: 'WinNT:Buffer only', resetRemix: false },
];
const encoded = Buffer.from(inf);
assert.deepEqual(readXpWaveMixProfiles(), [defaultWaveMixProfile]);
assert.deepEqual(readXpWaveMixProfiles(encoded), profiles);
assert.deepEqual(readXpWaveMixProfiles(Buffer.concat([Buffer.from([255, 254]), Buffer.from(inf, 'utf16le')])), profiles);
assert.deepEqual(readXpWaveMixProfiles(Buffer.from('[WinNT:Caf\xe9]\nChannels=2', 'latin1'))[1],
  { ...defaultWaveMixProfile, section: 'WinNT:Café', channels: 2 });
for (const b of [Buffer.of(), Buffer.from([0xff, 0xfe, 0]), Buffer.alloc(65537), Buffer.from('[Unrelated]')])
  assert.throws(() => readXpWaveMixProfiles(b), /WAVEMIX\.INF/);
assert.deepEqual(readXpWaveMixProfiles(Buffer.from('[Default]\nSamplesPerSec=23\n'))[0], defaultWaveMixProfile);

assert.deepEqual(readXpWaveMixProfiles(Buffer.from(
  '[default]\nRemix=2\nWaveBlocks=11\nWaveBlockLen=99999\n[WinNT:Queue device]\nRemix=0\nWaveBlocks=-1\nChannels=2\nWaveBlockLen=400')),
  [
    { ...defaultWaveMixProfile, resetRemix: false, waveBlocks: 10, blockFrames: 11025 },
    { ...defaultWaveMixProfile, section: 'WinNT:Queue device', channels: 2, waveBlocks: 2, blockFrames: 5512 },
  ]);
assert.equal(readXpWaveMixProfiles(Buffer.from('[default]\nWaveBlockLen=80'))[0].blockFrames, 344);
assert.deepEqual(readXpWaveMixProfiles(Buffer.from(
  '[default]\nGoodWavePos=0\n[WinNT:Driver]\ngoodwavepos=1\n[WinNT:Inherit Clock]\nRemix=2')),
  [
    { ...defaultWaveMixProfile, goodWavePos: false },
    { ...defaultWaveMixProfile, section: 'WinNT:Driver' },
    { ...defaultWaveMixProfile, section: 'WinNT:Inherit Clock', goodWavePos: false, resetRemix: false },
  ]);
assert.deepEqual(readXpWaveMixProfiles(Buffer.from('[WinNT:Clock Only]\nGoodWavePos="0" ; cursor'))[1],
  { ...defaultWaveMixProfile, section: 'WinNT:Clock Only', goodWavePos: false });

// Check the actual file pack path without copying a Windows file into the repo.
const wave = Buffer.alloc(46);
wave.write('RIFF'); wave.writeUInt32LE(38, 4); wave.write('WAVEfmt ', 8); wave.writeUInt32LE(16, 16);
wave.writeUInt16LE(1, 20); wave.writeUInt16LE(1, 22); wave.writeUInt32LE(11025, 24); wave.writeUInt32LE(11025, 28);
wave.writeUInt16LE(1, 32); wave.writeUInt16LE(8, 34); wave.write('data', 36); wave.writeUInt32LE(2, 40);
wave.fill(128, 44);
const file = (name, data) => ({ name, size: data.length, arrayBuffer: async () => Uint8Array.from(data).buffer });
const sounds = xpWaveNames(manifest).map(name => file(name, wave));
const pack = await readXpWavs([...sounds, file('WaveMix.inf', encoded)], manifest);
assert.deepEqual(pack.get(xpWaveMixName), new Uint8Array(encoded));
await assert.rejects(readXpWavs([...sounds, file('WaveMix.inf', encoded), file('WAVEMIX.INF', encoded)], manifest), /文件重复/);
await assert.rejects(readXpWavs([...sounds, file('WAVEMIX.INF', Buffer.alloc(65537))], manifest), /最大 64 KiB/);
console.log('XP WaveMix PCM passed: independent preview queues, channel routing, clip-after-sum, XP INI format and buffer settings, integer interpolation, waveOut response and impulse alignment, reset/no-reset queues, device reactivation, millisecond cursor and wave-completion routing.');
