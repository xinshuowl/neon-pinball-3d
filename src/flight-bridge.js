// Read-only adapter for the bundled MIT SpaceCadetPinball wasm32 build (see
// vendor/cadet/REVISION). Field offsets below are 32-bit *word* offsets into
// the Emscripten Module's exported game data, not native pointers. Resolve by
// DAT group + owner + component list, never assume an allocator address.
// Structs: TPinballComponent, TPinballTable, objlist_class, TBall, TLight,
// TLightBargraph, TTextBox and its linked TTextBoxMessage. No physics writes.
const C = { flags: 1, message: 2, name: 3, group: 6, table: 8 };
const T = {
  left: 11,
  right: 12,
  draining: 20,
  score: 21,
  billions: 22,
  intro: 23,
  end: 24,
  player: 55,
  plunger: 56,
  list: 63,
  balls: 64,
  radius: 69,
  multiplier: 72,
  remaining: 80,
  max: 81,
  extra: 82,
  tilt: 91,
};
const L = { blink: 19, steady: 20, flashing: 21, forceDark: 22, forceOn: 23 };
// TFlipperEdge in the same build. A ball in a sink has no collision clock;
// then use the engine's own animation index until normal contacts resume.
const EDGE = { motion: 6, max: 18, from: 19, to: 20, start: 51, duration: 53 };
export function flipperFraction(motion, max, from, to, elapsed, duration) {
  if (!motion) return to / max;
  const interval = Math.abs(((to - from) / max) * duration);
  const fraction = interval < 1e-7 ? 1 : Math.min(1, Math.max(0, elapsed / interval));
  return motion === 2 ? 1 - fraction : fraction;
}
const multipliers = [1, 2, 3, 5, 10];
const decoder = new TextDecoder();
function text(bytes, start, max = 192) {
  if (!start || start >= bytes.length) return '';
  let end = start;
  while (end < Math.min(bytes.length, start + max) && bytes[end]) end++;
  return decoder.decode(bytes.subarray(start, end));
}

function resolveGame({ HEAPU32: u, HEAPU8: bytes, HEAPF32: f }) {
  // Check both flipper handles, their table's scalar invariants and the
  // first ball's owner. Reject a different engine instead of feeding stale data.
  const ptr = (i) => u[i] >>> 2;
  const name = (i) => text(bytes, u[i + C.name], 40);
  for (let j = u.indexOf(355); j >= 0; j = u.indexOf(355, j + 1)) {
    const left = j - C.group;
    const table = ptr(left + C.table);
    if (
      !table ||
      ptr(table + T.left) !== left ||
      name(left) !== 'a_flip1' ||
      name(ptr(table + T.right)) !== 'a_flip2' ||
      u[table + T.max] !== 3 ||
      Math.abs(f[table + T.radius] - 0.3) > 1e-5
    )
      continue;
    const list = ptr(table + T.list),
      array = ptr(list),
      count = u[list + 3];
    const ball = ptr(ptr(ptr(table + T.balls)));
    if (!(count > 300 && count < 500) || ptr(ball + C.table) !== table) continue;
    const components = new Map();
    for (let i = 0; i < count; i++) {
      const p = ptr(array + i);
      if (p && ptr(p + C.table) === table) components.set(name(p) || 'wall' + u[p + C.group], p);
    }
    const component = (n) => {
      if (!components.has(n)) throw new Error('Missing table component: ' + n);
      return components.get(n);
    };
    if (component('plunger') !== ptr(table + T.plunger) || u[component('mission_text_box') + C.group] !== 539)
      continue;
    return { table, ball, component, components };
  }
  throw new Error('Incompatible SpaceCadetPinball module (see vendor/cadet/REVISION)');
}

export function connectFlight(module) {
  const { table: t, ball: b, component: get, components } = resolveGame(module);
  const group = (name, n) => Array.from({ length: n }, (_, i) => get(name + (i + 1)));
  const targets = group('a_targ', 22),
    bumpers = group('a_bump', 7),
    gates = group('v_gate', 2);
  const slings = group('v_rebo', 4),
    flags = group('a_flag', 2),
    flippers = group('a_flip', 2);
  const kickers = group('a_kick', 2),
    well = get('a_kout1');
  const block = get('v_bloc1'),
    plunger = get('plunger'),
    fuel = get('fuel_bargraph');
  const info = get('info_text_box'),
    mission = get('mission_text_box');
  const lamps = [...components].filter(([name]) => /^lite\d+$/.test(name)).map(([n, p]) => [+n.slice(4), p]);
  const fuelLamps = Array.from({ length: 6 }, (_, i) => get('literoll' + (179 + i)));
  const phase = get('lite198'),
    objective = get('lite56');
  const u = module.HEAPU32;
  const edges = flippers.map((p) => u[p + 19] >>> 2);
  for (const [j, edge] of edges.entries()) {
    const angle = Math.abs(module.HEAPF32[edge + EDGE.max]);
    if (u[edge + 1] >>> 2 !== flippers[j] || !(angle > 0.2 && angle < 1.6))
      throw new Error('Unexpected flipper geometry');
  }
  function members(name) {
    const list = u[get(name) + 11] >>> 2,
      start = u[list] >>> 2;
    return Array.from(u.subarray(start, start + u[list + 3]), (v) => v >>> 2);
  }
  const rank = members('middle_circle'),
    progress = members('outer_circle');
  if (rank.length !== 9 || progress.length !== 18 || lamps.length < 130)
    throw new Error('Unexpected lamp circuits');
  const on = new Uint8Array(323),
    flashing = new Uint8Array(323);
  return () => {
    const { HEAP32: i, HEAPF32: f, HEAPU8: bytes } = module;
    const active = (p) => !!(i[p + C.flags] & 0xff00);
    const count = (a) => a.reduce((sum, p) => sum + Number(!!i[p + L.steady]), 0);
    const lit = (p) =>
      i[p + L.flashing] ? i[p + L.blink] : i[p + L.forceOn] || (!i[p + L.forceDark] && i[p + L.steady]);
    const message = (p) => {
      const msg = i[p + 18] >>> 2; // TTextBox::Message1 -> Text
      return msg
        ? text(bytes, i[msg + 1])
            .replace(/\s+/g, ' ')
            .trim()
        : '';
    };
    for (const [n, p] of lamps) {
      on[n] = +!!lit(p);
      flashing[n] = +!!i[p + L.flashing];
    }
    const mode = i[phase + C.message],
      selected = i[objective + C.message];
    const visible = active(b),
      x = f[b + 11],
      y = f[b + 12],
      height = f[b + 13];
    const clock = f[b + 20] + f[b + 19]; // collision time + last substep
    const flip = (p, j) => {
      const edge = edges[j];
      if (!visible || i[b + 27] || clock < f[edge + EDGE.start]) return i[p + 18] / 7;
      return flipperFraction(
        i[edge + EDGE.motion],
        f[edge + EDGE.max],
        f[edge + EDGE.from],
        f[edge + EDGE.to],
        clock - f[edge + EDGE.start],
        f[edge + EDGE.duration],
      );
    };
    const gameOver = mode === 32 || !!i[t + T.end];
    const inChute = visible && x < -6.36 && y > 9.7 && f[b + 17] < 12;
    const status = gameOver
      ? 'over'
      : i[t + T.intro]
        ? 'intro'
        : i[t + T.draining]
          ? 'drain'
          : !visible
            ? mode === 0
              ? 'loading'
              : 'transfer'
            : inChute
              ? 'ready'
              : 'live';
    return {
      ball: { x, y, height, visible, speed: f[b + 17], field: i[b + 28], clock: f[b + 20] },
      score: i[t + T.score] + i[t + T.billions] * 1e9,
      player: i[t + T.player] + 1,
      ballNo: Math.min(i[t + T.max], i[t + T.max] - i[t + T.remaining] + 1),
      total: i[t + T.max],
      extra: i[t + T.extra],
      tilt: !!i[t + T.tilt],
      multiplier: multipliers[i[t + T.multiplier]],
      status,
      mode,
      selected:
        mode === 1 && (i[objective + L.steady] || i[objective + L.forceOn] || i[objective + L.flashing])
          ? selected
          : 0,
      rank: count(rank),
      progress: count(progress),
      fuel: i[fuel + 36],
      fuelRunning: !!i[fuel + 35],
      fuelLights: fuelLamps.map(lit),
      info: message(info),
      mission: message(mission),
      on,
      flashing,
      pull: Math.min(1, Math.max(0, f[plunger + 14] / i[plunger + 20])),
      targets: targets.map(active),
      gates: gates.map(active),
      blocker: active(block),
      bumpers: bumpers.map((p) => i[p + 19]),
      levels: bumpers.map((p) => i[p + 18]),
      slings: slings.map((p) => i[p + 18]),
      flags: flags.map((p) => i[p + 23]),
      // TKickback first waits, then sets its contact threshold to zero for
      // the actual strike. Proximity alone does not mean it has fired.
      kickers: kickers.map((p) => !!i[p + 20] && f[p + 15] === 0),
      gravityWell: active(well),
      flippers: flippers.map(flip),
    };
  };
}
