// The table is simulated in the X/Z plane: negative Z is the rear, positive Z the drain.
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

export const PLAYFIELD = Object.freeze({
  left: -3.45, right: 3.45, back: -7.15, drain: 7.35, ballRadius: 0.18,
  bumpers: [
    { x: -1.4, z: -3.8, radius: 0.48, points: 100 },
    { x: 1.4, z: -3.8, radius: 0.48, points: 100 },
    { x: 0, z: -2.15, radius: 0.43, points: 150 },
  ],
  posts: [
    { x: -2.65, z: 5.52, radius: 0.2 }, { x: 2.65, z: 5.52, radius: 0.2 },
    { x: -2.5, z: -5.15, radius: 0.18 }, { x: 2.5, z: -5.15, radius: 0.18 },
  ],
  slings: [
    { side: 'left', ax: -2.7, az: 2.85, bx: -1.7, bz: 4.25 },
    { side: 'right', ax: 2.7, az: 2.85, bx: 1.7, bz: 4.25 },
  ],
  targets: [-1, 1].flatMap(side => Array.from({ length: 3 }, (_, index) => ({
    id: (side < 0 ? 'left' : 'right') + '-' + index,
    side: side < 0 ? 'left' : 'right', index,
    x: side * (0.9 + index * 0.55), z: -0.62 - index * 0.18, radius: 0.17,
  }))),
  ramps: [
    { side: 'left', x: -2.7, z: 1.4, exitX: -1.36, exitZ: -6.15 },
    { side: 'right', x: 2.7, z: 1.4, exitX: 1.36, exitZ: -6.15 },
  ],
});

function nearestPoint(x, z, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az;
  const len2 = dx * dx + dz * dz;
  const t = len2 ? clamp(((x - ax) * dx + (z - az) * dz) / len2, 0, 1) : 0;
  const px = ax + dx * t, pz = az + dz * t;
  return { t, px, pz, dx: x - px, dz: z - pz };
}

export class PinballPhysics {
  constructor({ onScore, onDrain, onHit, onState } = {}) {
    this.onScore = onScore || (() => {});
    this.onDrain = onDrain || (() => {});
    this.onHit = onHit || (() => {});
    this.onState = onState || (() => {});
    this.gravity = 6.2;
    this.score = 0;
    this.ballsRemaining = 3;
    this.state = 'ready';
    this.time = 0;
    this.ball = { x: 3.12, z: 6.3, vx: 0, vz: 0, height: 0.27, radius: PLAYFIELD.ballRadius, active: true, inLaunchLane: true, onRamp: false, rampProgress: 0 };
    this.flippers = {
      left: { side: 'left', pivot: { x: -1.55, z: 6.05 }, length: 1.48, radius: 0.2, angle: -0.18, angularVelocity: 0, pressed: false },
      right: { side: 'right', pivot: { x: 1.55, z: 6.05 }, length: 1.48, radius: 0.2, angle: Math.PI + 0.18, angularVelocity: 0, pressed: false },
    };
    this.targets = PLAYFIELD.targets.map(target => ({ ...target, hit: false, hitTime: -Infinity, inside: false }));
    this.targetBanks = { left: { resetAt: null }, right: { resetAt: null } };
    this.ramp = null;
    this.rampCooldownUntil = 0;
    this.rampCombo = 0;
    this.lastRampTime = -Infinity;
    this.lastHit = new Map();
  }

  get bumpers() { return PLAYFIELD.bumpers; }
  get posts() { return PLAYFIELD.posts; }
  get slings() { return PLAYFIELD.slings; }

  setFlipper(side, pressed) {
    if (this.flippers[side]) this.flippers[side].pressed = Boolean(pressed);
  }

  ready() {
    Object.assign(this.ball, { x: 3.12, z: 6.3, vx: 0, vz: 0, height: 0.27, active: true, inLaunchLane: true, onRamp: false, rampProgress: 0 });
    this.ramp = null;
    this.rampCombo = 0;
    this.lastRampTime = -Infinity;
    for (const target of this.targets) target.inside = false;
    this.lastHit.clear();
    this.state = 'ready';
    this.onState(this.state);
  }

  newGame() {
    this.score = 0;
    this.ballsRemaining = 3;
    for (const target of this.targets) Object.assign(target, { hit: false, hitTime: -Infinity, inside: false });
    for (const bank of Object.values(this.targetBanks)) bank.resetAt = null;
    this.rampCooldownUntil = 0;
    this.ready();
  }

  reset() { this.newGame(); }

  launch(power = 1) {
    if (this.state === 'gameover') this.newGame();
    if (this.state !== 'ready') return false;
    this.launchPower = clamp(Number(power) || 0, 0, 1);
    Object.assign(this.ball, { x: 3.12, z: 6.3, vx: 0, vz: -15.5 - 7 * this.launchPower });
    this.state = 'playing';
    this.onState(this.state);
    this.onHit({ type: 'launch', x: this.ball.x, z: this.ball.z, points: 0 });
    return true;
  }

  step(seconds) {
    const dt = clamp(Number(seconds) || 0, 0, 0.05);
    if (!dt) return;
    const count = Math.ceil(dt * 180), h = dt / count;
    for (let i = 0; i < count; i++) {
      this.time += h;
      this.moveFlippers(h);
      this.refreshTargetBanks();
      if (this.time - this.lastRampTime > 8) this.rampCombo = 0;
      if (this.state !== 'playing') continue;
      this.moveBall(h);
      if (this.state !== 'playing') break;
    }
  }

  moveFlippers(dt) {
    for (const f of Object.values(this.flippers)) {
      const target = f.side === 'left' ? -(f.pressed ? 0.94 : 0.18) : Math.PI + (f.pressed ? 0.94 : 0.18);
      const before = f.angle;
      const rate = f.pressed ? 19 : 13;
      f.angle += clamp(target - before, -rate * dt, rate * dt);
      f.angularVelocity = (f.angle - before) / dt;
    }
  }

  moveBall(dt) {
    const b = this.ball;
    if (this.ramp) {
      this.moveRamp(dt);
      return;
    }
    b.height = 0.27;
    b.vz += this.gravity * dt;
    const drag = Math.exp(-0.07 * dt);
    b.vx *= drag; b.vz *= drag;
    const speed = Math.hypot(b.vx, b.vz);
    if (speed > 26) { b.vx *= 26 / speed; b.vz *= 26 / speed; }
    b.x += b.vx * dt; b.z += b.vz * dt;
    if (b.inLaunchLane) {
      if (b.z < -5.65) {
        b.inLaunchLane = false;
        b.vx = -4.1 - this.launchPower * 1.5;
        this.onHit({ type: 'laneExit', x: b.x, z: b.z, points: 0 });
      } else {
        if (b.z > PLAYFIELD.drain) this.drain();
        return;
      }
    }
    if (this.tryRamp()) return;
    this.collideWalls();
    PLAYFIELD.bumpers.forEach((v, i) => this.collideCircle(v, 'bumper', i));
    PLAYFIELD.posts.forEach((v, i) => this.collideCircle(v, 'post', i));
    this.checkTargets();
    PLAYFIELD.slings.forEach((v, i) => this.collideSling(v, i));
    this.collideFlipper(this.flippers.left);
    this.collideFlipper(this.flippers.right);
    const outgoingSpeed = Math.hypot(b.vx, b.vz);
    if (outgoingSpeed > 26) { b.vx *= 26 / outgoingSpeed; b.vz *= 26 / outgoingSpeed; }
    if (b.z > PLAYFIELD.drain) this.drain();
  }

  refreshTargetBanks() {
    for (const [side, bank] of Object.entries(this.targetBanks)) {
      if (bank.resetAt === null || this.time < bank.resetAt) continue;
      for (const target of this.targets) {
        if (target.side === side) target.hit = false;
      }
      bank.resetAt = null;
    }
  }

  checkTargets() {
    const b = this.ball;
    for (const target of this.targets) {
      const distance = Math.hypot(b.x - target.x, b.z - target.z);
      const radius = b.radius + target.radius;
      if (distance > radius + 0.04) { target.inside = false; continue; }
      if (distance >= radius || target.inside) continue;
      target.inside = true;
      if (target.hit || this.targetBanks[target.side].resetAt !== null) continue;
      target.hit = true;
      target.hitTime = this.time;
      this.scoreHit(200, 'target', target.x, target.z, 'target', target.id, {
        targetId: target.id, index: target.index, side: target.side,
      });
      const bank = this.targets.filter(item => item.side === target.side);
      if (bank.every(item => item.hit)) {
        this.targetBanks[target.side].resetAt = this.time + 1.1;
        this.scoreHit(1000, 'target bank', target.x, target.z, 'bank', target.side, { side: target.side });
      }
    }
  }

  tryRamp() {
    const b = this.ball;
    if (b.vz >= -5 || this.time < this.rampCooldownUntil || b.inLaunchLane) return false;
    const entrance = PLAYFIELD.ramps.find(item => Math.abs(b.x - item.x) < 0.43 && Math.abs(b.z - item.z) < 0.4);
    if (!entrance) return false;
    const sign = entrance.side === 'left' ? -1 : 1;
    this.ramp = {
      side: entrance.side, sign, progress: 0, duration: 0.9,
      startX: b.x, startZ: b.z,
      control1X: sign * 3.1, control1Z: -2.1,
      control2X: sign * 3.15, control2Z: -7.25,
      endX: entrance.exitX, endZ: entrance.exitZ,
    };
    b.onRamp = true;
    b.rampProgress = 0;
    this.rampCooldownUntil = this.time + 2;
    this.rampCombo = this.time - this.lastRampTime <= 8 ? this.rampCombo + 1 : 1;
    this.lastRampTime = this.time;
    this.scoreHit(750, this.rampCombo > 1 ? 'ramp combo' : 'ramp', b.x, b.z, 'ramp', entrance.side, {
      side: entrance.side, combo: this.rampCombo,
    });
    return true;
  }

  moveRamp(dt) {
    const ramp = this.ramp, b = this.ball;
    ramp.progress = clamp(ramp.progress + dt / ramp.duration, 0, 1);
    const t = ramp.progress, u = 1 - t;
    b.x = u * u * u * ramp.startX + 3 * u * u * t * ramp.control1X
      + 3 * u * t * t * ramp.control2X + t * t * t * ramp.endX;
    b.z = u * u * u * ramp.startZ + 3 * u * u * t * ramp.control1Z
      + 3 * u * t * t * ramp.control2Z + t * t * t * ramp.endZ;
    b.vx = (3 * u * u * (ramp.control1X - ramp.startX)
      + 6 * u * t * (ramp.control2X - ramp.control1X)
      + 3 * t * t * (ramp.endX - ramp.control2X)) / ramp.duration;
    b.vz = (3 * u * u * (ramp.control1Z - ramp.startZ)
      + 6 * u * t * (ramp.control2Z - ramp.control1Z)
      + 3 * t * t * (ramp.endZ - ramp.control2Z)) / ramp.duration;
    b.height = 0.27 + 1.43 * Math.sin(Math.PI * t) ** 2;
    b.rampProgress = t;
    if (t < 1) return;
    b.height = 0.27;
    b.vx = -ramp.sign * 3.4;
    b.vz = 4;
    b.onRamp = false;
    this.ramp = null;
    this.onHit({ type: 'rampExit', side: ramp.side, x: b.x, z: b.z, points: 0, combo: this.rampCombo });
  }

  collideWalls() {
    const b = this.ball, r = b.radius;
    if (b.x < PLAYFIELD.left + r) { b.x = PLAYFIELD.left + r; b.vx = Math.abs(b.vx) * 0.82; }
    if (b.x > PLAYFIELD.right - r) { b.x = PLAYFIELD.right - r; b.vx = -Math.abs(b.vx) * 0.82; }
    if (b.z < PLAYFIELD.back + r) {
      b.z = PLAYFIELD.back + r; b.vz = Math.abs(b.vz) * 0.86;
      this.scoreHit(50, 'back rail', b.x, b.z, 'rail', 0);
    }
    // Angled lower guides redirect out-lane balls toward the flippers.
    if (b.z > 4.7) {
      const edge = 3.45 - (b.z - 4.7) * 0.27;
      if (b.x > edge - r) { b.x = edge - r; if (b.vx > 0) { b.vx = -b.vx * 0.75 - 0.7; b.vz *= 0.9; } }
      if (b.x < -edge + r) { b.x = -edge + r; if (b.vx < 0) { b.vx = -b.vx * 0.75 + 0.7; b.vz *= 0.9; } }
    }
  }

  collideCircle(target, type, index) {
    const b = this.ball, dx = b.x - target.x, dz = b.z - target.z;
    const minimum = b.radius + target.radius, distance = Math.hypot(dx, dz);
    if (distance >= minimum) return;
    const nx = distance > 1e-7 ? dx / distance : 0, nz = distance > 1e-7 ? dz / distance : -1;
    b.x = target.x + nx * minimum; b.z = target.z + nz * minimum;
    const into = b.vx * nx + b.vz * nz;
    if (into >= 0) return;
    const bounce = type === 'bumper' ? 0.96 : 0.85;
    b.vx -= (1 + bounce) * into * nx; b.vz -= (1 + bounce) * into * nz;
    if (type === 'bumper') {
      b.vx += nx * 6.3; b.vz += nz * 6.3;
      this.scoreHit(target.points, 'bumper', target.x, target.z, type, index);
    } else this.emitHit(type, target.x, target.z, 0, type + '-' + index, 0.08);
  }

  collideSling(sling, index) {
    const b = this.ball, hit = nearestPoint(b.x, b.z, sling.ax, sling.az, sling.bx, sling.bz);
    const distance = Math.hypot(hit.dx, hit.dz), radius = b.radius + 0.13;
    if (distance >= radius) return;
    const nx = distance > 1e-7 ? hit.dx / distance : (sling.side === 'left' ? 1 : -1);
    const nz = distance > 1e-7 ? hit.dz / distance : -1;
    b.x = hit.px + nx * radius; b.z = hit.pz + nz * radius;
    const into = b.vx * nx + b.vz * nz;
    if (into >= 0) return;
    b.vx -= 1.8 * into * nx; b.vz -= 1.8 * into * nz;
    b.vx += sling.side === 'left' ? 2.8 : -2.8;
    b.vz = Math.min(b.vz, -5.2);
    this.scoreHit(75, 'slingshot', hit.px, hit.pz, 'sling', index);
  }

  collideFlipper(f) {
    const b = this.ball, p = f.pivot;
    const tx = p.x + Math.cos(f.angle) * f.length, tz = p.z + Math.sin(f.angle) * f.length;
    const hit = nearestPoint(b.x, b.z, p.x, p.z, tx, tz);
    const distance = Math.hypot(hit.dx, hit.dz), radius = b.radius + f.radius;
    if (distance >= radius) return;
    const nx = distance > 1e-7 ? hit.dx / distance : 0;
    const nz = distance > 1e-7 ? hit.dz / distance : -1;
    b.x = hit.px + nx * radius; b.z = hit.pz + nz * radius;
    const arm = hit.t * f.length;
    const surfaceVx = -Math.sin(f.angle) * arm * f.angularVelocity;
    const surfaceVz = Math.cos(f.angle) * arm * f.angularVelocity;
    const into = (b.vx - surfaceVx) * nx + (b.vz - surfaceVz) * nz;
    if (into >= 0) return;
    b.vx -= 1.73 * into * nx; b.vz -= 1.73 * into * nz;
    const key = 'flipper-' + f.side;
    const kick = f.pressed && b.z < p.z + 0.35 && this.time - (this.lastHit.get(key) ?? -Infinity) > 0.11;
    if (kick) {
      b.vz = Math.min(b.vz, -10.5 - hit.t * 4.2);
      b.vx += (f.side === 'left' ? 1 : -1) * (2 + hit.t * 1.9);
      this.lastHit.set(key, this.time);
      this.onHit({ type: 'flipper', side: f.side, x: hit.px, z: hit.pz, points: 0 });
    } else this.emitHit('flipper', hit.px, hit.pz, 0, key, 0.11, f.side);
  }

  scoreHit(points, reason, x, z, type, index, details = {}) {
    const key = type + '-' + index;
    if (this.time - (this.lastHit.get(key) ?? -Infinity) < 0.1) return;
    this.lastHit.set(key, this.time);
    this.score += points;
    this.onScore({ points, total: this.score, reason, x, z, ...details });
    this.onHit({ type, x, z, points, reason, ...details });
  }

  emitHit(type, x, z, points, key, cooldown, side) {
    if (this.time - (this.lastHit.get(key) ?? -Infinity) < cooldown) return;
    this.lastHit.set(key, this.time);
    this.onHit({ type, x, z, points, side });
  }

  drain() {
    if (this.state !== 'playing' || !this.ball.active) return;
    this.ballsRemaining = Math.max(0, this.ballsRemaining - 1);
    const gameOver = this.ballsRemaining === 0;
    this.ball.active = false;
    this.onDrain({ score: this.score, ballsRemaining: this.ballsRemaining, gameOver });
    if (gameOver) {
      this.state = 'gameover';
      this.onState(this.state);
    } else this.ready();
  }
}
