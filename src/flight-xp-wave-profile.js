export const xpWaveMixName = 'WAVEMIX.INF';
export const xpWaveMixMaxBytes = 64 * 1024;
const clamp = (n, min, max) => Math.max(min, Math.min(max, n));
const hz = (value) => value === 22 ? 22050 : value === 44 ? 44100 : 11025;

function makeProfile(section, defaults, overrides = new Map()) {
  const get = (key) => overrides.get(key) ?? defaults.get(key);
  const rate = hz(get('samplespersec'));
  const channels = ((overrides.get('channels') ?? 1) >>> 0) > 1 ? 2 : 1;
  // FigureOutDMABufferSize starts at 1/16 second in bytes. The XP
  // default section (not the device section) supplies its length hint.
  const blockBytes = clamp((defaults.get('waveblocklen') >>> 0) || (rate * channels >> 4), 344, 11025);
  return {
    section, rate, channels,
    blockFrames: Math.floor(blockBytes / channels),
    waveBlocks: clamp((get('waveblocks') ?? 3) | 0, 2, 10),
    resetRemix: get('remix') !== 2,
    // The original default comes from the XP sound driver's capabilities.
    // Without an explicit setting use the browser's virtual device cursor.
    goodWavePos: ((get('goodwavepos') ?? 1) | 0) !== 0,
  };
}

export const defaultWaveMixProfile = Object.freeze(makeProfile(null, new Map()));

function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le', { fatal: true }).decode(bytes);
  try {
    return new TextDecoder('utf8', { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder('windows-1252').decode(bytes);
  }
}

// WaveMix's WinNT section overrides rate, buffer count, remix and cursor mode.
// Channels comes from the device section only. Names/keys ignore case.
// The user selects the original machine's section, not the browser's device.
export function readXpWaveMixProfiles(bytes) {
  if (bytes === undefined) return [defaultWaveMixProfile];
  const bad = () => new Error('WAVEMIX.INF 须为有效的 XP WaveMix 文本配置（最大 64 KiB）。');
  if (!bytes.length || bytes.length > xpWaveMixMaxBytes) throw bad();
  let text;
  try { text = decode(bytes); } catch { throw bad(); }
  if (text.includes('\0')) throw bad();

  const sections = new Map();
  let section;
  for (const raw of text.split(/\r\n?|\n/)) {
    const line = raw.trim();
    const header = /^\[([^\]]{1,128})\]\s*(?:;.*)?$/.exec(line);
    if (header) {
      const title = header[1].trim(), key = title.toLowerCase();
      if (!sections.has(key)) sections.set(key, { title, values: new Map() });
      section = sections.get(key);
      continue;
    }
    if (!section) continue;
    const property = /^(SamplesPerSec|Channels|Remix|WaveBlocks|WaveBlockLen|GoodWavePos)\s*=\s*(?:"([+-]?\d+)"|([+-]?\d+))\s*(?:;.*)?$/i.exec(line);
    if (property) {
      const [, name, quoted, bare] = property, key = name.toLowerCase();
      const value = Number(quoted ?? bare);
      if (Number.isSafeInteger(value) && !section.values.has(key)) section.values.set(key, value);
    }
  }

  const devices = [...sections].filter(([key]) => key.startsWith('winnt:') && key.length > 6);
  if (!sections.has('default') && !sections.has('general') && !devices.length) throw bad();
  const defaults = sections.get('default')?.values ?? new Map();
  const profiles = [makeProfile(null, defaults)];
  for (const [, { title, values }] of devices) {
    if ([...values.keys()].some(key => key !== 'waveblocklen')) profiles.push(makeProfile(title, defaults, values));
  }
  return profiles;
}
