export const xpThemeName = 'PINBALL.WAV';
export const xpThemeMaxBytes = 32 * 1024 * 1024;
const maxSeconds = 180;

// A local music-only capture, not an XP effect slot. Read plain little-endian
// PCM with any bounded metadata chunks; do not normalize, downmix or EQ it.
export function readXpTheme(bytes) {
  const invalid = () => new Error('PINBALL.WAV 须为 16 位 PCM WAV（单声道或立体声，最长 3 分钟，最大 32 MB）。');
  if (bytes.byteLength < 44 || bytes.byteLength > xpThemeMaxBytes) throw invalid();
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (d.getUint32(0) !== 0x52494646 || d.getUint32(8) !== 0x57415645 || d.getUint32(4, true) !== bytes.length - 8) throw invalid();
  let fmt, fmtSize, offset, size;
  for (let i = 12; i < d.byteLength;) {
    if (i + 8 > d.byteLength) throw invalid();
    const tag = d.getUint32(i), n = d.getUint32(i + 4, true), start = i + 8;
    i = start + n + (n % 2);
    if (i > d.byteLength) throw invalid();
    if (tag === 0x666d7420) {
      if (fmt !== undefined || n < 16) throw invalid();
      fmt = start;
      fmtSize = n;
    } else if (tag === 0x64617461) {
      if (offset !== undefined || !n) throw invalid();
      offset = start;
      size = n;
    }
  }
  if (fmt === undefined || offset === undefined) throw invalid();
  const channels = d.getUint16(fmt + 2, true), sampleRate = d.getUint32(fmt + 4, true);
  const block = channels * 2;
  const format = d.getUint16(fmt, true);
  // WAVE_FORMAT_EXTENSIBLE with KSDATAFORMAT_SUBTYPE_PCM (not IEEE float).
  const pcm = format === 1 || (format === 0xfffe && fmtSize >= 40 &&
    d.getUint16(fmt + 16, true) >= 22 && d.getUint16(fmt + 16, true) <= fmtSize - 18 &&
    d.getUint16(fmt + 18, true) === 16 && d.getUint32(fmt + 24, true) === 1 &&
    d.getUint32(fmt + 28) === 0x00001000 && d.getUint32(fmt + 32) === 0x800000aa &&
    d.getUint32(fmt + 36) === 0x00389b71);
  if (!pcm || d.getUint16(fmt + 14, true) !== 16 || channels < 1 || channels > 2 ||
      sampleRate < 11025 || sampleRate > 96000 || d.getUint16(fmt + 12, true) !== block ||
      d.getUint32(fmt + 8, true) !== sampleRate * block || size % block || size / block > sampleRate * maxSeconds) throw invalid();
  return { d, offset, channels, sampleRate, frames: size / block };
}

export function createXpTheme(audio, master, bytes) {
  const { d, offset, channels, sampleRate, frames } = readXpTheme(bytes);
  const buffer = audio.createBuffer(channels, frames, sampleRate);
  for (let channel = 0; channel < channels; channel++) {
    const samples = buffer.getChannelData(channel);
    for (let i = 0, p = offset + channel * 2; i < frames; i++, p += channels * 2) {
      samples[i] = d.getInt16(p, true) / 32768;
    }
  }
  let source;
  function stop() {
    if (!source) return;
    source.stop();
    source.disconnect();
    source = undefined;
  }
  function play() {
    if (source) return;
    source = audio.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.connect(master);
    source.start();
  }
  return { play, stop };
}
