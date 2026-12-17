import { guidance, stateText, ranks, translate } from './flight-text.js';
const $ = (id) => document.getElementById(id);
function write(id, value) {
  const el = $(id);
  if (el.textContent !== String(value)) el.textContent = value;
}
const bits = [0x3f, 6, 0x5b, 0x4f, 0x66, 0x6d, 0x7d, 7, 0x7f, 0x6f];
// Original seven-segment numerals. Paths are fixed; only segment colours change.
const strokes = [
  'M4 1H21L23 3 20 6H5L2 3Z',
  'M24 4 26 6V19L23 22 21 20V7Z',
  'M23 23 26 26V39L24 41 21 38V25Z',
  'M5 39H20L23 42 21 44H4L2 42Z',
  'M3 23 5 25V38L2 41 0 39V26Z',
  'M2 4 5 7V20L3 22 0 19V6Z',
  'M6 20H20L22 22.5 20 25H6L3.5 22.5Z',
];
function scoreDisplay() {
  const root = $('score');
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('aria-hidden', true);
  svg.style.stroke = 'none';
  root.replaceChildren(svg);
  let previous = '';
  return (n) => {
    const text = String(n).padStart(8, '0');
    if (previous.length !== text.length) {
      svg.replaceChildren();
      previous = '';
      svg.setAttribute('viewBox', `0 0 ${32 * text.length + 2} 46`);
      for (let j = 0; j < text.length; j++)
        for (const d of strokes) {
          const path = document.createElementNS(svg.namespaceURI, 'path');
          path.setAttribute('d', d);
          path.setAttribute('transform', `translate(${32 * j + 5} 0) skewX(-6)`);
          svg.append(path);
        }
    }
    for (let j = 0; j < text.length; j++) {
      if (previous[j] === text[j]) continue;
      for (let k = 0; k < 7; k++)
        svg.children[j * 7 + k].setAttribute('fill', bits[text[j]] & (1 << k) ? '#ffb15d' : '#291e20');
    }
    root.setAttribute('aria-label', `得分 ${n}`);
    root.dataset.score = n;
    previous = text;
  };
}
function gauge(id, length) {
  const root = $(id);
  root.setAttribute('role', 'meter');
  root.setAttribute('aria-valuemin', 0);
  root.setAttribute('aria-valuemax', length);
  const cells = Array.from({ length }, () => root.appendChild(document.createElement('i')));
  let previous = -1;
  return (count) => {
    if (count === previous) return;
    cells.forEach((c, i) => c.classList.toggle('lit', i < count));
    root.setAttribute('aria-valuenow', count);
    previous = count;
  };
}
export function makeHud() {
  const setScore = scoreDisplay();
  const rankMeter = gauge('progress', 18),
    fuelMeter = gauge('fuel', 12),
    balls = document.querySelectorAll('.orbs i');
  let paused = false;
  const writeState = (s) => write('state', paused ? '已暂停 · 按 F3 继续' : stateText(s));
  let before,
    announce = '',
    until = 0;
  const size = () => {
    const bottom = Math.ceil($('telemetry').getBoundingClientRect().bottom + 4);
    document.documentElement.style.setProperty('--hud-bottom', bottom + 'px');
  };
  new ResizeObserver(size).observe($('telemetry'));
  window.addEventListener('resize', size);
  size();
  const render = (s, now) => {
    if (!before || before.score !== s.score) setScore(s.score);
    if (!before || before.status !== s.status) $('game').dataset.state = s.status;
    if (!before || before.ballNo !== s.ballNo) {
      write('ballNo', `${s.ballNo} / ${s.total}`);
      balls.forEach((o, j) => o.classList.toggle('used', j + 1 < s.ballNo));
    }
    write('launch', s.status === 'ready' && s.pull ? `${Math.round(s.pull * 100)}%` : '发射');
    write('player', 'PLAYER ' + String(s.player).padStart(2, '0'));
    write('extra', s.extra ? `+${s.extra}` : '');
    write('multiplier', '×' + s.multiplier);
    write('rank', ranks[s.rank] || '待命');
    write('rankValue', `${s.progress} / 18`);
    rankMeter(s.progress);
    // At index 0 the timer still runs for one last interval. The blinking
    // lens is a visual state, not the amount of fuel left in that interval.
    const fuel = s.fuelRunning || s.fuel > 0 ? s.fuel + 1 : 2 * s.fuelLights.filter(Boolean).length;
    fuelMeter(fuel);
    write('fuelValue', Math.round((100 * fuel) / 12) + '%');
    const [name, action] = guidance(s);
    write('missionName', name);
    write('instruction', action);
    writeState(s);
    const e = s.events;
    if (['intro', 'drain', 'over', 'ready'].includes(s.status) || s.score < before?.score) until = 0;
    const event = e.includes('promotion')
      ? `晋升 · ${ranks[s.rank]}`
      : e.includes('complete')
        ? '任务完成'
        : e.includes('accept')
          ? '任务已接受'
          : e.includes('select')
            ? '已锁定任务'
            : null;
    if (event) {
      announce = event;
      until = now + 2000;
    }
    const info =
      /^Player \d$/.test(s.info) || s.info === s.mission || action === translate(s.info)
        ? ''
        : translate(s.info);
    write('reward', now < until ? announce : info);
    before = s;
  };
  render.setPaused = (value) => {
    if (paused === value) return;
    paused = value;
    if (before) writeState(before);
  };
  return render;
}
