import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { instantiateXpSoundEngine, patchXpChannels } from '../src/flight-xp-mixer.js';
import { exposeSoundLoader } from './xp-mixer-test-utils.mjs';

const base = new Uint8Array(await readFile(new URL('../vendor/cadet/SpaceCadetPinball.wasm', import.meta.url)));
const xp = patchXpChannels(base);
const hooked = patchXpChannels(base, true);
assert(WebAssembly.validate(xp));
const stockModule = new WebAssembly.Module(base), xpModule = new WebAssembly.Module(xp);
assert.deepEqual(WebAssembly.Module.imports(xpModule), WebAssembly.Module.imports(stockModule));
assert.deepEqual(WebAssembly.Module.exports(xpModule), WebAssembly.Module.exports(stockModule));
const hookedModule = new WebAssembly.Module(hooked);
assert.deepEqual(WebAssembly.Module.imports(hookedModule), WebAssembly.Module.imports(stockModule));
assert.deepEqual(WebAssembly.Module.exports(hookedModule), WebAssembly.Module.exports(stockModule));
const withRecording = patchXpChannels(base, true, true);
const recordingModule = new WebAssembly.Module(withRecording);
assert.deepEqual(WebAssembly.Module.imports(recordingModule), WebAssembly.Module.imports(stockModule));
assert.deepEqual(WebAssembly.Module.exports(recordingModule), WebAssembly.Module.exports(stockModule));
const wrongTable = base.slice(); wrongTable[0xea361] = 0;
assert.throws(() => patchXpChannels(wrongTable, true, true), /引擎版本不匹配/);
const bad = base.slice(); bad[0xa9b4] = 0;
assert.throws(() => patchXpChannels(bad), /引擎版本不匹配/);

function setup(bytes, play) {
  const module = new WebAssembly.Module(exposeSoundLoader(bytes));
  const imports = {};
  for (const { module: namespace, name, kind } of WebAssembly.Module.imports(module)) {
    assert.equal(kind, 'function');
    (imports[namespace] ??= {})[name] = () => 0;
  }
  const exports = play ? instantiateXpSoundEngine(module, play)(imports, () => {}) : new WebAssembly.Instance(module, imports).exports;
  const { Gd: memory, testPlay } = exports;
  const view = new DataView(memory.buffer);
  const set = (at, value) => view.setUint32(at, value, true);
  const get = (at) => view.getUint32(at, true);
  const pool = 0x500000, old = pool + 1024, next = old + 32, samples = next + 32;
  const slot = (i) => pool + 60 * i;
  set(189396, 1); // sound enabled
  set(3422408, 8); // SDL num_channels
  set(3422412, pool);
  view.setUint8(3422384, 16); view.setUint8(3422386, 2); // stereo S16 frame size
  set(3411664 + 16, next); // loader sound index 1
  view.setFloat32(3411676 + 16, .125, true);
  set(next + 4, samples); set(next + 8, 96);
  const times = [175, 800, 42, 32, 950, 100, 32, 999];
  for (const [i, time] of times.entries()) {
    set(slot(i), old);
    set(slot(i) + 4, 100);
    set(slot(i) + 32, time);
  }
  function check(expected) {
    const before = new Uint8Array(memory.buffer, pool, 60 * 8).slice();
    assert.equal(testPlay(1), .125, 'unchanged rule-engine sample duration');
    for (let i = 0; i < 8; i++) {
      const at = slot(i);
      if (i === expected) {
        assert.equal(get(at), next, `channel ${i} replaced the chunk`);
        assert.equal(get(at + 4), 96, 'full new sample, no old tail queued');
        assert.equal(get(at + 12), samples, 'read cursor starts at the new sound');
      } else {
        assert.deepEqual(new Uint8Array(memory.buffer, at, 60).slice(), before.slice(i * 60, (i + 1) * 60));
      }
    }
  }
  return { check, setIdle: (i) => set(slot(i) + 4, 0), set, testPlay };
}

setup(base).check(-1); // stock SDL drops the ninth sound
setup(xp).check(3);    // oldest start, lower index if tied, only one cut
const idle = setup(xp); idle.setIdle(5); idle.setIdle(7); idle.check(5);
const noChannels = setup(xp); noChannels.set(3422408, 0); noChannels.check(-1);
const disabled = setup(xp); disabled.set(189396, 0); disabled.check(-1);
assert.equal(disabled.testPlay(0), 0);
const delivered = [];
const routed = setup(hooked, (id) => { delivered.push(id); return true; });
routed.check(-1); // A handled call bypasses SDL, but must return its original duration.
routed.set(189396, 0); routed.check(-1);
routed.set(189396, 1); routed.set(3411664 + 16, 0); routed.check(-1);
assert.equal(routed.testPlay(0), 0);
assert.deepEqual(delivered, [1], 'disabled, missing and invalid sounds are not sent');
setup(hooked, () => false).check(3); // A rejected call uses the previous SDL patch.
console.log('XP WASM routing passed: original ID and duration, only one output path, disabled/missing cues, fallback and full-pool replacement.');
