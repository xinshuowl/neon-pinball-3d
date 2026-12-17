import assert from 'node:assert/strict';
import { PinballPhysics } from '../src/physics.js';

const scores = [];
const drains = [];
const game = new PinballPhysics({
  onScore: event => scores.push(event),
  onDrain: event => drains.push(event)
});

assert.equal(game.state, 'ready');
assert.equal(game.ballsRemaining, 3);
game.setFlipper('left', true);
game.step(0.1);
assert.ok(game.flippers.left.angle < -0.18);
game.setFlipper('left', false);

for (let ball = 0; ball < 3; ball++) {
  assert.equal(game.state, 'ready');
  assert.equal(game.launch(0.5), true);
  assert.equal(game.state, 'playing');
  for (let tick = 0; tick < 120 * 120 && game.state === 'playing'; tick++) game.step(1 / 120);
  assert.equal(drains.length, ball + 1, 'ball should eventually drain');
  assert.equal(game.ballsRemaining, 2 - ball);
}
assert.equal(game.state, 'gameover');
assert.ok(scores.length > 0, 'launches should award points');
assert.ok(game.score > 0);
game.newGame();
assert.equal(game.state, 'ready');
assert.equal(game.score, 0);
assert.equal(game.ballsRemaining, 3);
console.log('Physics passed: 3 balls, ' + scores.length + ' scoring events, restart reset.');

function placeBall(simulation, x, z, vx = 0, vz = 0) {
  Object.assign(simulation.ball, { x, z, vx, vz, active: true, inLaunchLane: false });
}

// Target switches stay lit and cannot repeatedly score while the ball overlaps.
const targetScores = [];
const targetGame = new PinballPhysics({ onScore: event => targetScores.push(event) });
targetGame.launch();
assert.equal(targetGame.targets.length, 6);
const leftBank = targetGame.targets.filter(target => target.side === 'left');
for (const target of leftBank) {
  placeBall(targetGame, target.x, target.z);
  targetGame.step(1 / 180);
}
assert.equal(targetGame.score, 1600, 'three switches award 600 plus a 1000 bank bonus');
assert.equal(targetScores.filter(event => event.reason === 'target bank').length, 1);
assert.ok(leftBank.every(target => target.hit));
assert.ok(targetGame.targets.filter(target => target.side === 'right').every(target => !target.hit));
for (let tick = 0; tick < 252; tick++) {
  placeBall(targetGame, leftBank[2].x, leftBank[2].z);
  targetGame.step(1 / 180);
}
assert.ok(leftBank.every(target => !target.hit), 'bank resets after its visible completion period');
assert.equal(targetGame.score, 1600, 'a ball left on the switch cannot repeatedly score after reset');
placeBall(targetGame, 0, 2);
targetGame.step(1 / 180);
placeBall(targetGame, leftBank[2].x, leftBank[2].z);
targetGame.step(1 / 180);
assert.equal(targetGame.score, 1800, 'leaving and returning activates the reset switch again');
targetGame.ready();
assert.equal(targetGame.score, 1800);
assert.ok(leftBank[2].hit, 'bank progress is retained between balls');
targetGame.newGame();
assert.equal(targetGame.score, 0);
assert.ok(targetGame.targets.every(target => !target.hit));

// A real ramp carries the ball above the playfield and safely returns it to play.
for (const side of [-1, 1]) {
  const rampScores = [], rampHits = [], rampDrains = [];
  const rampGame = new PinballPhysics({
    onScore: event => rampScores.push(event),
    onHit: event => rampHits.push(event),
    onDrain: event => rampDrains.push(event),
  });
  rampGame.launch();
  placeBall(rampGame, side * 2.7, 1.5, 0, -10);
  rampGame.step(1 / 180);
  assert.equal(rampGame.ball.onRamp, true);
  assert.equal(rampGame.score, 750);
  assert.equal(rampGame.rampCombo, 1);
  let maximumHeight = 0;
  for (let tick = 0; tick < 190 && rampGame.ball.onRamp; tick++) {
    rampGame.step(1 / 180);
    maximumHeight = Math.max(maximumHeight, rampGame.ball.height);
  }
  assert.ok(maximumHeight > 1.69 && maximumHeight <= 1.701);
  assert.equal(rampGame.ball.onRamp, false);
  assert.equal(rampGame.ball.height, 0.27);
  assert.ok(Math.abs(rampGame.ball.x - side * 1.36) < 0.001);
  assert.ok(Math.abs(rampGame.ball.z + 6.15) < 0.001);
  assert.ok(rampGame.ball.vx * side < 0, 'ramp exit directs the ball toward the table center');
  assert.equal(rampGame.ball.vz, 4);
  assert.equal(rampDrains.length, 0);
  assert.equal(rampHits.filter(event => event.type === 'ramp').length, 1);
  assert.equal(rampScores.length, 1);

  // Remaining within the trigger and slow downward drips must not re-trigger.
  placeBall(rampGame, side * 2.7, 1.5, 0, -10);
  rampGame.step(1 / 180);
  assert.equal(rampGame.ball.onRamp, false, 'ramp entry has a cooldown');
  rampGame.rampCooldownUntil = 0;
  placeBall(rampGame, side * 2.7, 1.4, 0, 2);
  rampGame.step(1 / 180);
  assert.equal(rampGame.ball.onRamp, false, 'the ramp only captures upward shots');

  placeBall(rampGame, -side * 2.7, 1.5, 0, -10);
  rampGame.step(1 / 180);
  assert.equal(rampGame.ball.onRamp, true);
  assert.equal(rampGame.rampCombo, 2);
  assert.equal(rampScores.at(-1).combo, 2);
  assert.equal(rampScores.at(-1).points, 750);
  rampGame.ready();
  assert.equal(rampGame.ball.onRamp, false);
  assert.equal(rampGame.ball.height, 0.27);
}

const guardedDrains = [];
const drainGame = new PinballPhysics({ onDrain: event => guardedDrains.push(event) });
drainGame.launch();
drainGame.drain();
drainGame.drain();
assert.equal(guardedDrains.length, 1, 'a drained ball cannot consume a second life');
assert.equal(drainGame.ballsRemaining, 2);
console.log('Features passed: target banks, sensor lockout, raised ramps, combos, and drain guard.');
