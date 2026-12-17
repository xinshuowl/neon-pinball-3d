// Test-only: expose loader::play_sound in the pinned WASM. Production does
// not export it. Both the stock and XP-patched module share these offsets.
function leb(value) {
  const bytes = [];
  do {
    const part = value & 127;
    value >>>= 7;
    bytes.push(part | (value ? 128 : 0));
  } while (value);
  return bytes;
}

export function exposeSoundLoader(bytes) {
  const sizeAt = 0x109d, countAt = 0x109e, end = 0x10f7;
  if (bytes[sizeAt - 1] !== 7 || bytes[sizeAt] !== end - countAt || bytes[countAt] !== 15) {
    throw new Error('Unexpected WASM export table');
  }
  const name = new TextEncoder().encode('testPlay');
  const entry = [...leb(name.length), ...name, 0, ...leb(291)];
  const header = [...leb(end - countAt + entry.length), 16];
  const result = new Uint8Array(bytes.length + entry.length + header.length - 2);
  result.set(bytes.subarray(0, sizeAt));
  result.set(header, sizeAt);
  const existing = bytes.subarray(countAt + 1, end);
  result.set(existing, sizeAt + header.length);
  const at = sizeAt + header.length + existing.length;
  result.set(entry, at);
  result.set(bytes.subarray(end), at + entry.length);
  return result;
}
