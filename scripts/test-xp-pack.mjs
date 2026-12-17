import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { isCadetWav, readXpWavs, xpWaveNames } from '../src/flight-sound-pack.js';

const manifest = JSON.parse(await readFile(new URL('../vendor/cadet/assets/manifest.json', import.meta.url), 'utf8'));
function soundRefs(bytes) {
  const names = [];
  let offset = 183;
  while (offset < bytes.length) {
    const count = bytes[offset++];
    let wavResource = false;
    const strings = [];
    for (let i = 0; i < count; i++) {
      const type = bytes[offset++];
      const size = [0, 2].includes(type) ? 2 : type === 13 ? 0 : bytes.readUInt32LE(offset);
      if (![0, 2, 13].includes(type)) offset += 4;
      assert(offset + size <= bytes.length, 'DAT record range');
      const payload = bytes.subarray(offset, offset + size);
      if (type === 0 && size === 2 && payload[0] === 0xca && payload[1] === 0) wavResource = true;
      if (type === 9) strings.push(payload.toString('latin1').replace(/\0+$/, ''));
      offset += size;
    }
    if (wavResource) {
      assert.equal(strings.length, 1, 'WAV resource filename');
      if (strings[0].toUpperCase().endsWith('.WAV')) names.push(strings[0].toUpperCase());
    }
  }
  assert.equal(offset, bytes.length, 'DAT terminus');
  return names;
}
const dat = await readFile(new URL('../public/cadet-restored.dat', import.meta.url));
const datWavs = soundRefs(dat);
assert.equal(datWavs.length, 47);
assert.deepEqual([...datWavs].sort(), manifest.filter(isCadetWav).map((n) => n.toUpperCase()).sort(), 'all DAT WAV slots have same-named engine files');
const names = xpWaveNames(manifest);
const omit = ['SOUND2.WAV', 'SOUND37.WAV', 'SOUND44.WAV', 'SOUND52.WAV', 'SOUND59.WAV', 'SOUND62.WAV'];
assert.equal(names.length, 41);
assert(names.includes('SOUND49D.WAV'));
assert.deepEqual(manifest.filter(isCadetWav).map((n) => n.toUpperCase()).filter((n) => !names.includes(n)), omit);
assert.deepEqual([...datWavs].filter((n) => names.includes(n)).sort(), names.slice().sort());

// PCM with odd payload length, pad byte and a trailing optional metadata chunk.
function wav() {
  const b = Buffer.alloc(62);
  b.write('RIFF');
  b.writeUInt32LE(b.length - 8, 4);
  b.write('WAVEfmt ', 8);
  b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20);
  b.writeUInt16LE(1, 22);
  b.writeUInt32LE(11025, 24);
  b.writeUInt32LE(11025, 28);
  b.writeUInt16LE(1, 32);
  b.writeUInt16LE(8, 34);
  b.write('data', 36);
  b.writeUInt32LE(5, 40);
  b.set([126, 101, 133, 155, 130], 44);
  b.write('JUNK', 50);
  b.writeUInt32LE(3, 54);
  b.write('abc', 58);
  return b;
}
function midi() {
  const track = Buffer.from([0, 0xff, 0x51, 3, 7, 0xa1, 0x20, 0, 0xc0, 0, 0, 0x90, 60, 100, 0x85, 0x00, 0x80, 60, 0, 0, 0xff, 0x2f, 0]);
  const header = Buffer.alloc(14);
  header.write('MThd'); header.writeUInt32BE(6, 4); header.writeUInt16BE(0, 8);
  header.writeUInt16BE(1, 10); header.writeUInt16BE(96, 12);
  const chunk = Buffer.alloc(8);
  chunk.write('MTrk'); chunk.writeUInt32BE(track.length, 4);
  return Buffer.concat([header, chunk, track]);
}
const file = (name, bytes = wav()) => ({ name, size: bytes.length, arrayBuffer: async () => Uint8Array.from(bytes).buffer });
const song = midi();
const files = [...names.map((name, i) => file(i % 2 ? name.toLowerCase() : name)), file('pinball.mid', song)];
const pack = await readXpWavs([...files, file('Pinball.dat', Buffer.alloc(1)), ...omit.map((n) => file(n))], manifest);
assert.deepEqual([...pack.keys()], [...names, 'PINBALL.MID']);
assert.deepEqual(Buffer.from(pack.get('PINBALL.MID')), song);
for (const name of names) assert.deepEqual(Buffer.from(pack.get(name)), wav());
await assert.rejects(readXpWavs(files.slice(1), manifest), /缺少音效：SOUND1.WAV/);
await assert.rejects(readXpWavs([...files, file(names[0].toLowerCase())], manifest), /文件重复：SOUND1.WAV/);
await assert.rejects(readXpWavs([...files, file('PINBALL.MID', song)], manifest), /文件重复：PINBALL.MID/);
await assert.rejects(readXpWavs([...files.slice(0,-1), file('PINBALL.MID', song.subarray(0,20))], manifest), /有效的标准 MIDI/);
await assert.rejects(readXpWavs(files, []), /球台音效清单不完整/);
for (const change of [
  (b) => b.subarray(0, 43),
  (b) => { b.writeUInt32LE(0xfffffff0, 40); return b; },
  (b) => { b.writeUInt32LE(22050, 24); return b; },
  (b) => { b.writeUInt32LE(0, 40); return b; },
  (b) => { b.write('JUNK', 36); return b; },
  (b) => { b.writeUInt32LE(90, 54); return b; },
]) {
  await assert.rejects(readXpWavs([file(names[0], change(wav())), ...files.slice(1)], manifest), /XP 格式 WAV：SOUND1.WAV/);
}
console.log('XP media pack passed: DAT-to-WAV slots, 41 original audio files, optional unchanged MIDI and invalid/duplicate/missing rejection.');

