// Only for the bundled alula WASM listed in vendor/cadet/REVISION.
// loader::play_sound (WASM function 291) inlines Mix_PlayChannelTimed.
// Leave SDL's idle-channel pass intact. Replace only its full-pool error
// branch, between Mix_LockAudio and SDL's existing explicit-channel play.
// Last resort when neither WaveMix backend is available. XP Sound.cpp chooses
// the oldest start on a full pool, lower index on equal ticks; loader.cpp
// asks WaveMix to clear that channel before play.
// SDL already replaces a playing chunk when given an explicit channel.

const integrity = 'sha256-hC5zE79k8ivxsCFM7T0UOhPlsPBhE5lqO0oZ5vfByFc=';
const sectionSize = 0x1ab1;
const bodySize = 0xa8c0;
const tryWaveMixAt = 0xa8f4;
// Optional recording transport: the pinned table message handler, not an
// input key or a rendered snapshot. XP plays Track 1 for message 1014,
// including when the start-of-game light show is already running.
const tableBodySize = 0xea35c;
const tableHookAt = 0xea361;
const tableCheck = [0x01, 0x05, 0x7f, 0x02, 0x40, 0x02, 0x40];
const loaderCheck = [0x41, 0xd4, 0xc7, 0x0b, 0x28, 0x02, 0x00, 0x45, 0x0d, 0x00, 0x02, 0x40];
const noFreeChannel = 0xa9b4;
// A negative selector cannot collide with the pinned glue's positive
// ASM_CONSTS keys. Reuse its (i32, i32, i32) -> i32 import without shifting
// any function indices. If JS handles the sound ID, skip SDL playback only;
// the original loader still returns the WAV duration to the rules engine.
const playSelector = -1, gameStartSelector = -2;
const reportGameStart = [
  0x20, 0x01, 0x41, 0xf6, 0x07, 0x46, // local.get message; i32.const 1014; i32.eq
  0x04, 0x40, 0x41, 0x7e, 0x41, 0x00, 0x41, 0x00, 0x10, 0x00, 0x1a, 0x0b,
];
const tryWaveMix = [0x41, 0x7f, 0x41, 0x00, 0x20, 0x00, 0x10, 0x00, 0x0d, 0x00];
const failureBranch = [0x41, 0xdd, 0xfa, 0x00, 0x41, 0x00, 0x10, 0xf8, 0x01, 0x1a, 0x0c, 0x01];

// In-place operands in function 291: local 0 is SDL's channel count (8),
// local 1 is the chosen channel. Locals 2, 5, 6, 7 are scratch here. SDL's
// channel record is 60 bytes and its start_time (SDL_GetTicks) is at +32.
const useOldest = Uint8Array.of(
  0x20, 0x00,                         // local.get 0
  0x41, 0x01, 0x48, 0x0d, 0x01,       // if count < 1, branch to audio unlock
  0x41, 0xcc, 0xf1, 0xd0, 0x01,       // i32.const 3422412: address of mix_channel
  0x28, 0x02, 0x00, 0x22, 0x02,       // local 2 = channel zero pointer
  0x28, 0x02, 0x20, 0x21, 0x06,       // local 6 = first start_time
  0x41, 0x00, 0x21, 0x01,             // local 1 = best channel (0)
  0x41, 0x00, 0x21, 0x07,             // local 7 = current index (0)
  0x03, 0x40,                         // loop
    0x20, 0x07, 0x41, 0x01, 0x6a,
    0x22, 0x07, 0x20, 0x00, 0x49,     // if (++index < count)
    0x04, 0x40,
      0x20, 0x02, 0x41, 0x3c, 0x6a,   // next record
      0x22, 0x02, 0x28, 0x02, 0x20,
      0x22, 0x05, 0x20, 0x06, 0x48,   // if (start_time < oldest) [signed, strict]
      0x04, 0x40,
        0x20, 0x05, 0x21, 0x06,       // update oldest
        0x20, 0x07, 0x21, 0x01,       // update best channel
      0x0b,
      0x0c, 0x01,                     // next loop iteration
    0x0b,
  0x0b,
);

function readSize(bytes, at) {
  let value = 0;
  for (let i = 0; i < 5; i++) {
    const b = bytes[at + i];
    value += (b & 127) * 2 ** (i * 7);
    if (b < 128) return { value, end: at + i + 1 };
  }
  throw new Error('XP 声道补丁：引擎长度字段无效。');
}

function resized(bytes, at, delta) {
  const { value, end } = readSize(bytes, at);
  const output = [];
  let size = value + delta;
  do {
    const digit = size & 127;
    size >>>= 7;
    output.push(digit | (size ? 128 : 0));
  } while (size);
  return [at, end, output];
}

// Caller must use the pinned asset (loadXpSoundEngine verifies SRI).
// Exported separately so the tests can inspect the exact modified module.
export function patchXpChannels(bytes, hook = false, recording = false) {
  if (bytes.byteLength !== 0x45443c || bytes[sectionSize - 1] !== 10 ||
      (hook && !loaderCheck.every((b, i) => bytes[tryWaveMixAt - 10 + i] === b)) ||
      !failureBranch.every((b, i) => bytes[noFreeChannel + i] === b) ||
      (recording && !tableCheck.every((b, i) => bytes[tableHookAt - 3 + i] === b))) {
    throw new Error('XP 声道补丁与球台引擎版本不匹配。');
  }
  const delta = useOldest.length - failureBranch.length + (hook ? tryWaveMix.length : 0);
  const body = resized(bytes, bodySize, delta);
  const sizeDelta = ([start, end, data]) => data.length - (end - start);
  const edits = [body];
  if (hook) edits.push([tryWaveMixAt, tryWaveMixAt, tryWaveMix]);
  edits.push([noFreeChannel, noFreeChannel + failureBranch.length, useOldest]);
  if (recording) edits.push(resized(bytes, tableBodySize, reportGameStart.length), [tableHookAt, tableHookAt, reportGameStart]);
  edits.unshift(resized(bytes, sectionSize, edits.reduce((n, edit) => n + sizeDelta(edit), 0)));
  const result = new Uint8Array(bytes.length + edits.reduce((n, edit) => n + sizeDelta(edit), 0));
  let src = 0, dst = 0;
  for (const [start, end, data] of edits) {
    result.set(bytes.subarray(src, start), dst);
    dst += start - src;
    result.set(data, dst);
    dst += data.length;
    src = end;
  }
  result.set(bytes.subarray(src), dst);
  return result;
}

export async function loadXpSoundEngine(url, recording = false) {
  const response = await fetch(url, { integrity });
  if (!response.ok) throw new Error('无法读取本地 XP 音效所用的球台引擎。');
  return patchXpChannels(new Uint8Array(await response.arrayBuffer()), true, recording);
}

export function instantiateXpSoundEngine(wasm, play, gameStart) {
  return (imports, receive) => {
    const emscripten = imports.a.a;
    imports.a.a = (selector, signature, id) => {
      if (signature === 0) {
        if (selector === playSelector) return Number(play(id));
        if (selector === gameStartSelector) { gameStart?.(); return 0; }
      }
      return emscripten(selector, signature, id);
    };
    const instance = new WebAssembly.Instance(wasm, imports);
    receive(instance, wasm);
    return instance.exports;
  };
}
