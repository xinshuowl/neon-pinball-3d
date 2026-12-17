import { studio } from './scene/flight-finishes.js';
import * as T from 'three';
import { buildShowcase } from './scene/flight-cabinet.js';
import { buildFrame } from './scene/rog-hardware.js';
import { buildPlayfield } from './scene/flight-playfield.js';
import { SCALE, clamp } from './flight-space.js';
import { eventsBetween } from './flight-events.js';
import { makeHud } from './flight-hud.js';
import { createAudio } from './flight-sound.js';
import { xpThemeName } from './flight-xp-theme.js';
import { xpWaveMixName } from './flight-xp-wave-profile.js';
import { bindAudioOptions } from './flight-audio-options.js';

const el = (id) => document.getElementById(id),
  game = el('game'),
  stage = el('stage');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const audio = createAudio(el('sound'));
let engine, xpSound, engineTimeout;
const keys = { KeyZ: ['z', 90], Slash: ['/', 191], Space: [' ', 32], F2: ['F2', 113], F3: ['F3', 114] };
const held = new Set();
let current,
  hasFrame = false,
  failed = false;
function error(e) {
  if (failed) return;
  failed = true;
  console.error(e);
  clearTimeout(engineTimeout);
  audio.setFrame(null);
  game.dataset.failed = 'true';
  el('state').textContent = '球台连接失败，请刷新或切换至经典 2D';
}
window.cadetSound = (source) => (!failed && source === engine?.contentWindow ? xpSound : null);
window.cadetAudioReady = (source) => {
  if (!failed && source === engine?.contentWindow) audio.attach();
};
window.cadetError = (e, source) => {
  if (!source || source === engine?.contentWindow) error(e);
};
function press(code, down) {
  const win = engine?.contentWindow,
    target = engine?.contentDocument?.getElementById('canvas');
  if (!target || !keys[code] || !hasFrame || down === held.has(code)) return;
  if (down) held.add(code);
  else held.delete(code);
  const [key, keyCode] = keys[code];
  target.dispatchEvent(
    new win.KeyboardEvent(down ? 'keydown' : 'keyup', {
      key,
      code,
      keyCode,
      which: keyCode,
      bubbles: true,
      cancelable: true,
    }),
  );
  const n = { KeyZ: 0, Slash: 1, Space: 2, F2: 3 }[code];
  document.querySelectorAll('kbd')[n]?.classList.toggle('active', down);
  document.querySelector(`[data-code="${code}"]`)?.classList.toggle('active', down);
}
function bindControls(camera) {
  const focus = () => engine?.contentDocument?.getElementById('canvas')?.focus({ preventScroll: true });
  // Each finger and each keyboard key owns its press independently. Lifting
  // one touch must not release a flipper still held by a different input.
  const sources = new Map();
  function hold(source, code) {
    if (!hasFrame || sources.has(source)) return;
    sources.set(source, code);
    audio.unlock();
    focus();
    press(code, true);
  }
  function lift(source) {
    const code = sources.get(source);
    if (!code) return;
    sources.delete(source);
    if (![...sources.values()].includes(code)) press(code, false);
  }
  function keyboard(e) {
    if (!e.isTrusted || el('audioOptions').open) return;
    const down = e.type === 'keydown';
    if (!down && sources.has(e.code)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      lift(e.code);
      return;
    }
    if (e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.code === 'KeyC' || e.code === 'KeyM') {
      e.preventDefault();
      e.stopImmediatePropagation();
      if (down && !e.repeat) (e.code === 'KeyC' ? camera.cycle : audio.toggle)();
      return;
    }
    const button = e.target.closest?.('a,button');
    const isActivation = e.code === 'Space' || e.code === 'Enter';
    if (isActivation && button && !button.dataset.code) return;
    const code = isActivation && button ? button.dataset.code : e.code;
    if (!keys[code]) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (down && !e.repeat) hold(e.code, code);
  }
  for (const type of ['keydown', 'keyup']) addEventListener(type, keyboard, true);
  const listen = (frame) => frame.addEventListener('load', () => {
    if (frame !== engine) return;
    for (const type of ['keydown', 'keyup']) frame.contentWindow.addEventListener(type, keyboard, true);
  });
  const release = () => {
    sources.clear();
    for (const code of [...held]) press(code, false);
    audio.quiet();
  };
  window.addEventListener('blur', () => {
    if (!document.hasFocus()) release();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) release();
  });
  stage.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    audio.unlock();
    focus();
  });
  stage.addEventListener('click', focus);
  el('restart').onclick = () => {
    if (!hasFrame) return;
    audio.unlock();
    focus();
    release();
    press('F2', true);
    requestAnimationFrame(() => press('F2', false));
  };
  el('view').onclick = () => {
    camera.cycle();
    focus();
  };
  el('sound').addEventListener('click', focus);
  for (const btn of document.querySelectorAll('[data-code]')) {
    const code = btn.dataset.code;
    btn.onpointerdown = (e) => {
      e.preventDefault();
      btn.setPointerCapture(e.pointerId);
      hold(e.pointerId, code);
    };
    btn.onpointerup = btn.onlostpointercapture = btn.onpointercancel = (e) => lift(e.pointerId);
    btn.oncontextmenu = (e) => e.preventDefault();
  }
  return { release, listen };
}
function makeCamera(renderer, scene, cam, deck, setCompetition) {
  let mode = 0,
    expo,
    drag = null,
    azimuth = -0.35;
  const views = ['竞技视角', '沉浸视角', '展示视角'];
  let redraw = 0;
  function draw() {
    if (redraw) cancelAnimationFrame(redraw);
    redraw = 0;
    if (hasFrame && !failed) renderer.render(scene, cam);
  }
  function fit() {
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (!w || !h) return;
    if (
      stage.width !== Math.floor(w * renderer.getPixelRatio()) ||
      stage.height !== Math.floor(h * renderer.getPixelRatio())
    )
      renderer.setSize(w, h, false);
    cam.aspect = w / h;
    cam.fov = [24, 38, 36][mode];
    cam.updateProjectionMatrix();
    const phone = getComputedStyle(el('telemetry')).display === 'grid';
    const topAngle = phone ? 53 + clamp((h / w - 1.15) / 0.42) * 16 : 53;
    const angle = ([topAngle, 36, 39][mode] * Math.PI) / 180;
    const a = mode === 2 ? azimuth : 0;
    const dir = new T.Vector3(Math.sin(a) * Math.cos(angle), Math.sin(angle), Math.cos(a) * Math.cos(angle));
    const points = [];
    for (const x of [-1, 1])
      for (const z of [-1, 1]) for (const y of [0, 0.31]) points.push(new T.Vector3(4.61 * x, y, 8.06 * z));
    if (mode === 2)
      for (const sign of [-1, 1]) {
        for (const z of [-7.9, 8.26]) points.push(new T.Vector3(4.86 * sign, -1.31, z));
        for (const z of [8.07, 9.81])
          for (const y of [-0.77, 0.12]) points.push(new T.Vector3(6.46 * sign, y, z));
        for (const z of [-8.26, -1.85])
          for (const y of [-0.53, 1.53]) points.push(new T.Vector3(5.98 * sign, y, z));
        points.push(new T.Vector3(sign * 4.1, 2.55, -8.7), new T.Vector3(sign * 5.66, 3.57, -7.75));
      }
    // Match actual perspective bounds, rather than multiplying the camera
    // distance by the screen aspect. The HUD never overlaps the playable area.
    const side = phone
      ? 0
      : innerWidth - el('telemetry').getBoundingClientRect().left + Math.min(20, innerWidth * 0.015);
    const usable = Math.min(w, innerWidth - 2 * side);
    const limitX = (usable / w) * (phone ? 0.986 : 0.96),
      limitY = phone ? 0.984 : 0.95;
    let low = 10,
      high = 120,
      dy = 0;
    for (let i = 0; i < 16; i++) {
      const dst = (low + high) / 2;
      cam.position.copy(dir).multiplyScalar(dst);
      cam.lookAt(0, 0, 0);
      cam.updateMatrixWorld();
      let lo = 2,
        hi = -2,
        xmax = 0;
      for (const pt of points) {
        const q = pt.clone().project(cam);
        lo = Math.min(lo, q.y);
        hi = Math.max(hi, q.y);
        xmax = Math.max(xmax, Math.abs(q.x));
      }
      if (xmax > limitX || hi - lo > limitY * 2) low = dst;
      else {
        high = dst;
        dy = (lo + hi) / 2;
      }
    }
    cam.position.copy(dir).multiplyScalar(high);
    cam.updateMatrixWorld();
    cam.projectionMatrix.elements[9] = dy;
    cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert();
    // SDL can be paused while a toolbar button has keyboard focus.
    if (!redraw) redraw = requestAnimationFrame(draw);
  }
  function cycle() {
    mode = (mode + 1) % 3;
    setCompetition(mode === 0);
    if (mode === 2 && !expo) expo = buildShowcase(scene, deck);
    if (expo) {
      expo.cabinet.visible = mode === 2;
      if (mode === 2) expo.show(current);
    }
    renderer.shadowMap.needsUpdate = true;
    el('view').querySelector('span').textContent = views[mode];
    el('view').setAttribute('aria-label', views[mode] + '，切换视角');
    el('view').title = views[mode] + ' · 切换视角 (C)' + (mode === 2 ? ' · 拖动旋转' : '');
    el('view').setAttribute('aria-description', mode === 2 ? '在球台上左右拖动旋转' : '按 C 切换视角');
    game.dataset.view = mode;
    stage.style.cursor = mode === 2 ? 'grab' : 'default';
    fit();
  }
  stage.addEventListener('pointerdown', (e) => {
    if (mode === 2) {
      drag = { x: e.clientX, start: azimuth };
      stage.setPointerCapture(e.pointerId);
    }
  });
  stage.addEventListener('pointermove', (e) => {
    if (drag) {
      azimuth = clamp(drag.start + (e.clientX - drag.x) * 0.006, -1.2, 1.2);
      fit();
    }
  });
  stage.addEventListener('lostpointercapture', () => {
    drag = null;
  });
  new ResizeObserver(fit).observe(stage);
  addEventListener('resize', fit);
  fit();
  return {
    cycle,
    draw,
    animate: (t, dt, s) => {
      if (mode !== 2) return;
      expo.show(s);
      if (!reduced.matches) expo.animateFans(t, dt);
    },
  };
}
async function start() {
  const renderer = new T.WebGLRenderer({
    canvas: stage,
    alpha: true,
    antialias: true,
    powerPreference: 'high-performance',
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 1.65));
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.02;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = T.PCFShadowMap;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.needsUpdate = true;
  const scene = new T.Scene(),
    table = new T.Group(),
    cam = new T.PerspectiveCamera(24, 1, 0.1, 145);
  scene.add(table);
  table.position.z = -0.5 * SCALE;
  table.scale.setScalar(SCALE);
  const loader = new T.TextureLoader();
  const [data, deck, logo, relief] = await Promise.all([
    fetch('/public/flight-table.json').then((r) => r.json()),
    loader.loadAsync('/public/flight-deck.webp'),
    loader.loadAsync('/public/rog-led.png'),
    loader.loadAsync('/public/flight-relief.webp'),
  ]);
  for (const tex of [deck, logo]) {
    tex.colorSpace = T.SRGBColorSpace;
    tex.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  }
  studio(scene);
  const setFrameMode = buildFrame(table, logo);
  setFrameMode(true);
  const update = buildPlayfield(table, data, deck, relief),
    hud = makeHud(),
    camera = makeCamera(renderer, scene, cam, deck, (competition) => {
      setFrameMode(competition);
      update.setCompetition(competition);
    });
  const controls = bindControls(camera);
  let last = 0;
  window.cadetTransport = (paused, restart, source) => {
    if (failed || source !== engine?.contentWindow) return;
    hud.setPaused(paused);
    audio.setTransport(paused, restart);
  };
  window.cadetFrame = (s, source) => {
    if (failed || (source && source !== engine?.contentWindow)) return;
    if (!hasFrame) clearTimeout(engineTimeout);
    s.events = eventsBetween(current, s);
    current = s;
    hasFrame = true;
    const now = performance.now();
    hud(s, now);
    audio.cue(s);
    const dt = clamp((now - last) / 1000, 0.001, 0.1);
    last = now;
    const time = now / 1000;
    update(s, dt, time);
    camera.animate(time, dt, s);
    camera.draw();
  };
  function bootEngine(pack = null, profile) {
    controls.release();
    clearTimeout(engineTimeout);
    const old = engine;
    const frame = document.createElement('iframe');
    frame.className = 'engine';
    frame.tabIndex = -1;
    frame.title = '太空弹球规则引擎';
    const theme = pack?.get(xpThemeName);
    audio.setFrame(frame, !!pack, theme);
    old?.remove();
    engine = frame;
    xpSound = null;
    if (pack) {
      const files = new Map(pack);
      files.delete(xpWaveMixName); // consumed by the browser mixer, not SDL
      if (theme) {
        // Recording replaces synthesized music, not any of the native effects.
        files.delete(xpThemeName);
        files.delete('PINBALL.MID');
      }
      xpSound = { files, profile, recording: !!theme };
    }
    current = undefined;
    hasFrame = failed = false;
    last = 0;
    delete game.dataset.failed;
    hud.setPaused(false);
    el('state').textContent = '正在连接球台…';
    controls.listen(frame);
    frame.src = 'classic.html?engine';
    document.body.append(frame);
    engineTimeout = setTimeout(() => {
      if (engine === frame && !hasFrame) error(new Error('Engine startup timeout'));
    }, 30000);
  }
  bindAudioOptions(controls.release, bootEngine);
  bootEngine();
  stage.addEventListener('webglcontextlost', () => error(new Error('WebGL context lost')));
}
start().catch(error);
