import { readXpTheme, xpThemeMaxBytes, xpThemeName } from './flight-xp-theme.js';
import { readXpWaveMixProfiles, xpWaveMixMaxBytes, xpWaveMixName } from './flight-xp-wave-profile.js';

// The XP set provides 41 of the 47 WAVs named in the bundled table. Don't
// fill the missing XP sounds with Open Cadet substitutes in direct mode.
const absentInXp = new Set(['SOUND2.WAV', 'SOUND37.WAV', 'SOUND44.WAV', 'SOUND52.WAV', 'SOUND59.WAV', 'SOUND62.WAV']);
export const isCadetWav = (name) => /^SOUND\d+[A-Z]*\.WAV$/i.test(name);

export async function fetchCadetManifest() {
  const response = await fetch('/vendor/cadet/assets/manifest.json');
  if (!response.ok) throw new Error('无法读取球台资源清单。');
  return response.json();
}

export function xpWaveNames(manifest) {
  return manifest.filter(isCadetWav).map((name) => name.toUpperCase()).filter((name) => !absentInXp.has(name));
}

function isXpPcm(bytes) {
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (i) => d.getUint32(i);
  const u16 = (i) => d.getUint16(i, true);
  const u32 = (i) => d.getUint32(i, true);
  // The bundled SDL port reads the 44-byte header directly for timings.
  // XP WAVs have fmt and data at those fixed offsets, with metadata after PCM.
  if (d.byteLength < 44 || tag(0) !== 0x52494646 || tag(8) !== 0x57415645 || u32(4) !== d.byteLength - 8 ||
      tag(12) !== 0x666d7420 || u32(16) !== 16 || u16(20) !== 1 || u16(22) !== 1 || u32(24) !== 11025 ||
      u32(28) !== 11025 || u16(32) !== 1 || u16(34) !== 8 || tag(36) !== 0x64617461 || !u32(40)) return false;
  let i = 44 + u32(40) + (u32(40) % 2);
  while (i + 8 <= d.byteLength) {
    if (tag(i) === 0x666d7420 || tag(i) === 0x64617461) return false;
    const size = u32(i + 4);
    i += 8 + size + (size % 2);
  }
  return i === d.byteLength;
}

function isStandardMidi(bytes) {
  if (bytes.length < 26 || bytes.length > 2 * 1024 * 1024) return false;
  const d = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (d.getUint32(0) !== 0x4d546864 || d.getUint32(4) !== 6 || d.getUint16(8) > 2) return false;
  const tracks = d.getUint16(10);
  if (!tracks || d.getUint16(12) & 0x8000) return false;
  let offset = 14;
  for (let i = 0; i < tracks; i++) {
    if (offset + 8 > d.byteLength || d.getUint32(offset) !== 0x4d54726b) return false;
    const length = d.getUint32(offset + 4);
    if (!length || offset + 8 + length > d.byteLength) return false;
    offset += 8 + length;
  }
  return offset === d.byteLength;
}

function describe(names) {
  return names.slice(0, 4).join('、') + (names.length > 4 ? ` 等 ${names.length} 个` : '');
}

export async function readXpWavs(files, manifest) {
  const needed = new Set(xpWaveNames(manifest));
  if (needed.size !== 41) throw new Error('球台音效清单不完整，无法导入。');
  const selected = new Map(), duplicates = new Set();
  let music, theme, waveMix;
  for (const file of files) {
    const name = file.name.toUpperCase();
    if (name === 'PINBALL.MID') {
      if (music) duplicates.add(name);
      else music = file;
    } else if (name === xpThemeName) {
      if (theme) duplicates.add(name);
      else theme = file;
    } else if (name === xpWaveMixName) {
      if (waveMix) duplicates.add(name);
      else waveMix = file;
    } else if (needed.has(name)) {
      if (selected.has(name)) duplicates.add(name);
      else selected.set(name, file);
    }
  }
  if (duplicates.size) throw new Error(`文件重复：${describe([...duplicates])}。`);
  const missing = [...needed].filter((name) => !selected.has(name));
  if (missing.length) throw new Error(`缺少音效：${describe(missing)}。请一次选齐。`);

  const entries = await Promise.all([...selected].map(async ([name, file]) => {
    if (file.size < 44 || file.size > 1024 * 1024) return [name, null];
    const bytes = new Uint8Array(await file.arrayBuffer());
    return [name, isXpPcm(bytes) ? bytes : null];
  }));
  const invalid = entries.filter(([, bytes]) => !bytes).map(([name]) => name);
  if (invalid.length) throw new Error(`不是有效的 XP 格式 WAV：${describe(invalid)}（11,025 Hz、8 位、单声道 PCM）。`);
  if (music) {
    const bytes = music.size <= 2 * 1024 * 1024 ? new Uint8Array(await music.arrayBuffer()) : new Uint8Array();
    if (!isStandardMidi(bytes)) throw new Error('PINBALL.MID 不是有效的标准 MIDI 文件。');
    entries.push(['PINBALL.MID', bytes]);
  }
  if (theme) {
    const bytes = theme.size <= xpThemeMaxBytes ? new Uint8Array(await theme.arrayBuffer()) : new Uint8Array();
    readXpTheme(bytes);
    entries.push([xpThemeName, bytes]);
  }
  if (waveMix) {
    const bytes = waveMix.size <= xpWaveMixMaxBytes ? new Uint8Array(await waveMix.arrayBuffer()) : new Uint8Array();
    readXpWaveMixProfiles(bytes);
    entries.push([xpWaveMixName, bytes]);
  }
  // Nothing in the pack is rewritten; a local music recording takes playback
  // precedence over re-synthesizing the MIDI if both were selected.
  return new Map(entries);
}
