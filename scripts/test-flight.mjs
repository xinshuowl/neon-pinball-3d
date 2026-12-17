import { objectiveFor, objectiveLamp } from '../src/flight-focus.js';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import {
  unproject,
  coversBall,
  flipperPose,
  rampHeight,
  ballPose,
  center,
  lampPoints,
  UPPER,
} from '../src/flight-space.js';
import { eventsBetween } from '../src/flight-events.js';
import { guidance, stateText, translate } from '../src/flight-text.js';
import { connectFlight, flipperFraction } from '../src/flight-bridge.js';

const file = (name) => readFileSync(new URL('../' + name, import.meta.url));
const layout = JSON.parse(file('public/flight-table.json'));
const hash = (name) => createHash('sha256').update(file(name)).digest('hex');
assert.equal(
  hash('vendor/cadet/SpaceCadetPinball.wasm'),
  '842e7313bf64f22bf1b0214ced3d143a13e5b0f06113996a3b4a19e6f7c1c857',
  'Review wasm32 layout before upgrading the engine',
);
assert.throws(() => connectFlight({ HEAPU32: new Uint32Array(4) }), /Incompatible/);
const { models, ramps, circuits, radius } = layout;
const by = Object.fromEntries(models.map((m) => [m.name, m]));
assert.equal(new Set(models.map((m) => m.id)).size, 144);
assert.equal(models.filter((m) => m.kind === 1005).length, 7);
assert.equal(models.filter((m) => m.kind === 1006).length, 9);
assert.equal(models.filter((m) => m.kind === 1019).length, 13);
assert.equal(models.filter((m) => m.name.startsWith('wall')).length, 60);
assert.equal(circuits.middle_circle.length, 9);
assert.equal(circuits.outer_circle.length, 18);
assert.equal(circuits.fuel_bargraph.length, 6);
assert.deepEqual(circuits.ramp_tgt_lights, ['lite101', 'lite102', 'lite103']);
for (const o of models) {
  const geo = o.points || o.circle || o.flip;
  assert(geo.flat().every(Number.isFinite));
  if (o.circle) assert(o.circle[2] > 0);
}
for (const n of [1, 2]) {
  const { flip } = by['a_flip' + n];
  for (const t of [0, 0.25, 0.5, 0.75, 1]) {
    const { x, y, angle, length } = flipperPose(flip, t);
    const end = [x - Math.cos(angle) * length, y + Math.sin(angle) * length];
    if (t === 0 || t === 1) assert(Math.hypot(end[0] - flip[t + 1][0], end[1] - flip[t + 1][1]) < 0.01);
  }
}
// Both flippers, intermediate collision times, reversed/finished strokes.
for (const a of [1.21, -1.21]) {
  assert.equal(flipperFraction(0, a, 0, a, 0.122, 0.08), 1);
  assert.equal(flipperFraction(1, a, 0, a, 0.02, 0.08), 0.25);
  assert.equal(flipperFraction(2, a, a, 0, 0.02, 0.08), 0.75);
  assert.equal(flipperFraction(1, a, 0, a, 0.11, 0.08), 1);
  assert.equal(flipperFraction(2, a, a, 0, 0.11, 0.08), 0);
}
assert.equal(models.filter((m) => m.kind === 1010 && m.circle).length, 19);
const testBridge = [
  [4, 1],
  [5, 1],
  [5, 2],
  [4, 2],
];
assert(coversBall(testBridge, { x: 4.5, y: 1.5 }, radius));
assert(coversBall(testBridge, { x: 5.2, y: 1.7 }, radius));
assert(!coversBall(testBridge, { x: 5.4, y: 1.7 }, radius));
assert(!coversBall(testBridge, { x: 5.25, y: 2.25 }, radius));
const lamps = lampPoints(layout);
assert.equal(lamps.length, 133);
assert.equal(new Set(lamps.map((l) => l.id)).size, 133);
for (const i of [13, 14, 15]) {
  const [x, y] = center(by['a_targ' + i].points),
    socket = lamps.find((l) => l.id === i + 88);
  assert(Math.abs(x - 4.6) < 0.02 && Math.abs(x - socket.x - 0.4) < 1e-6 && y === socket.y);
}
for (const p of lamps) assert([p.x, p.y, p.h].every(Number.isFinite) && Math.abs(p.x) <= 8 && p.y < 15);
assert.deepEqual(
  unproject(layout, 183, 238, 0).map((x) => Math.round(x * 1000) / 1000 + 0),
  [0, 4.15, 0],
);
for (const [n, ramp] of ramps.entries()) {
  assert.equal(ramp.triangles.length, n ? 2 : 18);
  for (const tri of ramp.triangles) {
    const [x, y] = center(tri),
      z = tri.reduce((a, v) => a + v[2] / 3, 0);
    assert(Math.abs(rampHeight(ramp.triangles, x, y) - z) < 1e-5);
    const surface = ballPose({ x, y, height: z + radius, visible: true }, radius);
    assert.equal(surface.underground, n === 1);
    assert.equal(surface.y, z + radius);
    assert.equal(surface.x, -x);
    assert.equal(surface.z, y);
    const under = ballPose({ x, y, height: radius, visible: true }, radius);
    assert.equal(under.y, radius, 'same X/Y under the bridge must stay on the ground');
  }
}
assert(Math.abs(UPPER - ramps[0].triangles[0][0][2]) < 0.02);
assert.equal(rampHeight(ramps[0].triangles, 0, 12), null);
assert.equal(by.a_bump5.field, 4);
assert.equal(by.a_bump1.field, 1);
const state = {
  rank: 1,
  mode: 1,
  selected: 0,
  status: 'live',
  score: 0,
  player: 1,
  progress: 0,
  ball: { field: 1, height: 0.3 },
  flippers: [0, 0],
  bumpers: [0],
  slings: [0],
  targets: [true],
  flags: [0],
  mission: 'Hit Mission Targets To Select Mission',
};
assert.equal(guidance(state)[1], '击中左侧金色任务靶，选择任务');
const selected = { ...state, selected: 3, mission: 'Launch Ramp To Accept Launch Training Mission' };
assert.deepEqual(guidance(selected), ['发射训练', '进入左侧紫色坡道，接受任务']);
assert.deepEqual(eventsBetween(state, selected), ['select']);
assert.deepEqual(eventsBetween(selected, { ...state, mode: 3 }), ['accept']);
assert.deepEqual(eventsBetween({ ...state, mode: 3 }, { ...state, rank: 2 }), ['promotion', 'complete']);
assert.deepEqual(eventsBetween({ ...state, mode: 3 }, state), []);
assert.deepEqual(
  eventsBetween(state, {
    ...state,
    flippers: [0, 1],
    bumpers: [3],
    slings: [6],
    targets: [false],
    flags: [2],
  }),
  ['flip', 'bumper', 'sling', 'target', 'flag'],
);
assert.equal(eventsBetween(state, state).length, 0);
const raised = { ...state, flippers: [1, 0] };
const lowering = { ...state, flippers: [0.3, 0] };
assert.deepEqual(eventsBetween(raised, lowering), [], 'still in travel');
assert.deepEqual(eventsBetween(lowering, state), ['return'], 'only when the stop is reached');
assert.deepEqual(eventsBetween(raised, { ...state, bumpers: [1] }), ['return', 'bumper']);
assert.deepEqual(eventsBetween(raised, { ...state, status: 'ready' }), [], 'reset is not a mechanical return');
assert.deepEqual(eventsBetween(raised, { ...state, status: 'drain' }), ['drain']);
for (let i = 1; i <= 22; i++) {
  assert.equal(by[`a_targ${i}`].kind, i <= 9 ? 1006 : 1019, 'drop vs fixed target audio mapping');
}
const onSlope = { ...state, ball: { field: 2, height: 0.74 } };
const onBridge = { ...state, ball: { field: 4, height: 1.37 } };
const inSink = { ...state, status: 'transfer', ball: { field: 1, visible: false } };
assert.deepEqual(eventsBetween(state, onSlope), ['ramp']);
assert.deepEqual(eventsBetween(onSlope, onBridge), [], 'one ascent, not a second ramp');
assert.deepEqual(eventsBetween(onBridge, state), ['portal'], 'upper return hole');
assert.deepEqual(eventsBetween(onSlope, state), [], 'rolling back down is not a hole');
assert.deepEqual(eventsBetween(state, inSink), ['portal']);
assert.deepEqual(eventsBetween(inSink, inSink), [], 'held in sink');
assert.deepEqual(eventsBetween(inSink, state), [], 'no second cue on exit');
assert.deepEqual(eventsBetween(onBridge, { ...state, status: 'drain' }), ['drain']);
assert.deepEqual(eventsBetween(state, { ...selected, fuel: 0 }), []);
assert.deepEqual(
  eventsBetween({ ...state, mode: 3 }, { ...state, score: 1000, mission: 'Mission Aborted' }),
  [],
);
assert.deepEqual(eventsBetween({ ...state, mode: 3 }, { ...state, score: 1000, progress: 6 }), ['complete']);
assert.deepEqual(eventsBetween(state, { ...state, status: 'over', rank: 9 }), ['over']);
assert.deepEqual(eventsBetween({ ...state, status: 'over' }, { ...state, status: 'over', rank: 9 }), []);
assert.deepEqual(eventsBetween(state, { ...state, kickers: [false, true] }), ['kick']);
assert.deepEqual(guidance({ ...state, fuel: 0, mission: 'Re-Fuel Ship' }), [
  '补充燃料',
  '穿过左侧燃料通道加油',
]);
assert.equal(translate('Mission Accepted 10000'), '已接受任务 +10000');
assert.equal(translate('Promotion to Ensign'), '晋升 · 少尉');
assert.equal(translate('Hyperspace Bonus 45000'), '超空间奖励 +45000');
assert.equal(translate('Field Multiplier 5x'), '得分倍率 ×5');
assert.equal(translate('Target Practice Mission Selected'), '已选择 · 靶场训练');
assert.equal(translate('Spot Target Hits Left: 2'), '命中固定靶，还需 2 次');
assert.equal(stateText({ ...state, status: 'ready', pull: 0.75 }), '蓄力 75% · 松开发射');
assert.match(stateText(state), /飞行/);
assert.equal(translate('Attack Bumpers Hits Left: 6'), '命中攻击碰撞柱，还需 6 次');
assert.equal(
  translate('Unknown objective that must not be truncated'),
  'Unknown objective that must not be truncated',
);
assert.notEqual(guidance({ ...state, status: 'over' })[0], guidance({ ...state, status: 'ready' })[0]);
const focus = {
  ...state,
  ball: { ...state.ball, visible: true },
  fuel: 8,
  targets: Array(22).fill(true),
  flashing: new Uint8Array(323),
};
assert.equal(objectiveFor(focus), 'select');
assert(objectiveLamp(focus, 'select', 101));
assert(!objectiveLamp(focus, 'select', 100));
focus.targets[12] = false;
assert(!objectiveLamp(focus, 'select', 101));
assert(objectiveLamp(focus, 'select', 102));
assert.equal(objectiveFor({ ...focus, ...selected, ball: focus.ball, fuel: 8 }), 'accept');
assert.equal(objectiveFor({ ...focus, fuel: 0, mission: 'Re-Fuel Ship' }), 'fuel');
assert.equal(objectiveFor({ ...focus, fuel: 0 }), '');
assert.equal(objectiveFor({ ...focus, selected: 3, mission: 'Awaiting Deployment' }), '');
const active = { ...focus, mode: 4, mission: 'Re-Entries Left: 2' };
active.flashing[307] = active.flashing[145] = 1;
assert.equal(objectiveFor(active), 'circuit');
assert(objectiveLamp(active, 'circuit', 307));
assert(!objectiveLamp(active, 'circuit', 145));
assert(!objectiveLamp(active, 'circuit', 308));
assert.equal(objectiveFor({ ...active, status: 'transfer' }), '');
assert.equal(objectiveFor({ ...active, tilt: true }), '');
assert.equal(objectiveFor({ ...active, ball: { visible: false } }), '');
console.log(
  'Flight passed: 144 colliders, 22 targets, 133 inserts, 20 inclined/subsurface triangles, HUD and event transitions.',
);
