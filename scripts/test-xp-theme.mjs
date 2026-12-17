import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { readXpWavs, xpWaveNames } from '../src/flight-sound-pack.js';
import { createXpTheme, readXpTheme, xpThemeName } from '../src/flight-xp-theme.js';

function chunk(tag, bytes) {
  const header = Buffer.alloc(8);
  header.write(tag);
  header.writeUInt32LE(bytes.length, 4);
  return Buffer.concat([header, bytes, Buffer.alloc(bytes.length % 2)]);
}
function wav(channels, rate, bits, pcm, { metadata = false, extensible = false } = {}) {
  const fmt = Buffer.alloc(extensible ? 40 : 16), block = channels * (bits / 8);
  fmt.writeUInt16LE(extensible ? 0xfffe : 1, 0);
  fmt.writeUInt16LE(channels, 2);
  fmt.writeUInt32LE(rate, 4);
  fmt.writeUInt32LE(rate * block, 8);
  fmt.writeUInt16LE(block, 12);
  fmt.writeUInt16LE(bits, 14);
  if (extensible) {
    fmt.writeUInt16LE(22, 16);
    fmt.writeUInt16LE(bits, 18);
    fmt.writeUInt32LE(3, 20);
    Buffer.from('0100000000001000800000aa00389b71', 'hex').copy(fmt, 24);
  }
  return chunk('RIFF', Buffer.concat([
    Buffer.from('WAVE'), chunk('fmt ', fmt),
    ...metadata ? [chunk('JUNK', Buffer.from([12, 24, 36]))] : [],
    chunk('data', pcm),
  ]));
}
const pcm = Buffer.from('0080ff7f002000f000000001', 'hex');
const stereo = wav(2, 48000, 16, pcm, { metadata: true });
const mono = wav(1, 44100, 16, pcm);
const ext = wav(2, 48000, 16, pcm, { extensible: true });
for (const [bytes, channels, sampleRate, frames] of [[stereo, 2, 48000, 3], [mono, 1, 44100, 6], [ext, 2, 48000, 3]]) {
  const p = readXpTheme(bytes);
  assert.deepEqual([p.channels, p.sampleRate, p.frames], [channels, sampleRate, frames]);
  assert.deepEqual(Buffer.from(bytes.subarray(p.offset, p.offset + pcm.length)), pcm);
}
const invalid = [];
invalid.push(stereo.subarray(0, -1), wav(1, 11025, 8, Buffer.from([128, 128])), wav(2, 48000, 16, Buffer.alloc(5)));
const badLength = Buffer.from(stereo); badLength.writeUInt32LE(0xffffffff, 40); invalid.push(badLength);
const badGuid = Buffer.from(ext); badGuid.writeUInt32LE(3, 44); invalid.push(badGuid);
const badValidBits = Buffer.from(ext); badValidBits.writeUInt16LE(12, 38); invalid.push(badValidBits);
const tooLong = wav(1, 11025, 16, Buffer.alloc((11025 * 180 + 1) * 2)); invalid.push(tooLong);
for (const bytes of invalid) assert.throws(() => readXpTheme(bytes), /PINBALL\.WAV.*16 位 PCM/);

const master = {}, sources = [];
const output = [new Float32Array(3), new Float32Array(3)];
const audio = {
  createBuffer(channels, frames, rate) {
    assert.deepEqual([channels, frames, rate], [2, 3, 48000]);
    return { getChannelData: (channel) => output[channel] };
  },
  createBufferSource() {
    const states = [];
    const node = {
      states,
      connect(source) { assert.equal(source, master); states.push('connected'); },
      start() { states.push('started'); },
      stop() { states.push('stopped'); },
      disconnect() { states.push('disconnected'); },
    };
    sources.push(node);
    return node;
  },
};
const theme = createXpTheme(audio, master, stereo);
assert.deepEqual(output.map(x => [...x]), [[-1, 0.25, 0], [32767 / 32768, -0.125, 1 / 128]]);
theme.play(); theme.play();
assert.equal(sources.length, 1);
assert.equal(sources[0].loop, true);
theme.stop(); theme.stop();
assert.deepEqual(sources[0].states, ['connected', 'started', 'stopped', 'disconnected']);
theme.play();
assert.equal(sources[1].buffer, sources[0].buffer);
theme.stop();

const manifest = JSON.parse(await readFile(new URL('../vendor/cadet/assets/manifest.json', import.meta.url), 'utf8'));
const file = (name, bytes) => ({ name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer });
const files = xpWaveNames(manifest).map((name) => file(name, wav(1, 11025, 8, Buffer.from([128, 128]))));
const pack = await readXpWavs([...files, file('PinBall.WaV', stereo)], manifest);
assert.deepEqual(Buffer.from(pack.get(xpThemeName)), stereo);
assert.equal(pack.size, 42);
await assert.rejects(readXpWavs([...files, file('PinBall.WaV', mono), file('pinball.wav', stereo)], manifest), /文件重复：PINBALL\.WAV/);
await assert.rejects(readXpWavs([...files, file('pinball.wav', badGuid)], manifest), /PINBALL\.WAV.*16 位 PCM/);
console.log('XP recording passed: PCM16 metadata and extensible headers, byte-identical import, original stereo samples, loop and cleanup.');
