import { fetchCadetManifest, readXpWavs } from './flight-sound-pack.js';
import { xpThemeName } from './flight-xp-theme.js';
import { readXpWaveMixProfiles, xpWaveMixName } from './flight-xp-wave-profile.js';

export function bindAudioOptions(release, restart) {
  const get = (id) => document.getElementById(id);
  const opener = get('soundMode'), dialog = get('audioOptions'), input = get('xpWavs');
  const choose = get('chooseXpWavs'), restore = get('useRemix'), status = get('audioStatus');
  const panel = get('xpWaveProfile'), picker = get('waveProfileDevice'), confirm = get('applyWaveProfile');
  let pending, selection;
  function clearProfiles() {
    selection = undefined;
    panel.hidden = true;
    picker.replaceChildren();
  }
  opener.disabled = false;
  opener.onclick = () => {
    release();
    clearProfiles();
    pending = null;
    choose.disabled = restore.disabled = false;
    status.textContent = '';
    dialog.showModal();
  };
  dialog.addEventListener('close', () => {
    // A queued close from a previous session must not clear a reopened dialog.
    if (dialog.open) return;
    clearProfiles();
    pending = null;
    choose.disabled = restore.disabled = false;
    status.textContent = '';
  });
  choose.onclick = () => input.click();
  const format = (profile) => `${profile.rate / 1000} kHz / ${profile.channels === 2 ? '双声道' : '单声道'}` +
    (profile.resetRemix ? '' : ' · 保留已排队的声音') +
    (profile.goodWavePos ? '' : ' · 毫秒时钟估算');
  function apply(pack, profile) {
    dialog.close();
    const local = !!pack;
    const music = pack?.has(xpThemeName) ? ' · 配乐录音' : pack?.has('PINBALL.MID') ? ' · 浏览器 MIDI 合成' : '';
    const configured = pack?.has(xpWaveMixName) ? ` · 配置 ${format(profile)}` : '';
    const label = local ? `本地 XP 音效（原 WAV）${music}${configured}` : '重制音效';
    get('audioModeLabel').textContent = `当前：${label}`;
    opener.textContent = local ? '本地' : '音效';
    opener.toggleAttribute('data-local', local);
    opener.setAttribute('aria-label', `音效来源：${label}`);
    opener.title = `音效来源：${label}`;
    restore.hidden = !local;
    restart(pack, profile);
  }
  restore.onclick = () => apply(null);
  confirm.onclick = () => {
    if (!dialog.open || !selection) return;
    const { pack, profiles } = selection;
    apply(pack, profiles[Number(picker.value)]);
  };
  input.onchange = async () => {
    const files = Array.from(input.files);
    input.value = '';
    if (!dialog.open || !files.length) return;
    clearProfiles();
    const check = (pending = {});
    choose.disabled = restore.disabled = true;
    status.textContent = '正在检查 XP 音效文件…';
    try {
      const pack = await readXpWavs(files, await fetchCadetManifest());
      if (!dialog.open || pending !== check) return;
      const profiles = readXpWaveMixProfiles(pack.get(xpWaveMixName));
      if (profiles.length === 1) apply(pack, profiles[0]);
      else {
        selection = { pack, profiles };
        for (const [i, profile] of profiles.entries()) {
          const option = document.createElement('option');
          option.value = String(i);
          option.textContent = `${profile.section ?? '默认（未匹配设备）'} · ${format(profile)}`;
          picker.append(option);
        }
        status.textContent = '';
        panel.hidden = false;
        picker.focus();
      }
    } catch (error) {
      if (dialog.open && pending === check) status.textContent = error.message;
    } finally {
      if (pending === check) choose.disabled = restore.disabled = false;
    }
  };
}
