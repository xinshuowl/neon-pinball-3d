// Gameplay code, HUD and Three scene share the engine's table coordinates. No
// hand-fitted screen transforms. v grows towards the player; h is elevation.
export const SCALE = 0.54;
export const UPPER = 1.065;
export const FLOOR = -14;
export const LENGTH = 29;
export const WIDTH = 16;
export const clamp = (v, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v));
export function center(points) {
  return [0, 1].map((i) => points.reduce((n, p) => n + p[i], 0) / points.length);
}
export function unproject({ camera: m, center: [cx, cy] }, u, v, h = 0) {
  const a = (v - cy) / m[12],
    b = (u - cx) / m[12];
  const y = (a * (m[10] * h + m[11]) - m[6] * h - m[7]) / (m[5] - a * m[9]);
  const x = (m[9] * y + m[10] * h + m[11]) * b;
  return [x, y, h];
}
export function rampHeight(triangles, x, y) {
  for (const [[x0, y0, z0], [x1, y1, z1], [x2, y2, z2]] of triangles) {
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2);
    const a = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d;
    const b = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d;
    if (a >= -1e-5 && b >= -1e-5 && a + b <= 1.00001) return a * z0 + b * z1 + (1 - a - b) * z2;
  }
  return null;
}
// A sphere can be obscured before its centre reaches a bridge. Include a
// radius along the polygon boundary, but keep nearby open lanes opaque.
export function coversBall(polygon, { x, y }, radius) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [ax, ay] = polygon[j],
      [bx, by] = polygon[i];
    const dx = bx - ax,
      dy = by - ay;
    if (ay > y !== by > y && x < ax + (dx * (y - ay)) / dy) inside = !inside;
    const lengthSq = dx * dx + dy * dy;
    if (!lengthSq) continue;
    const t = clamp(((x - ax) * dx + (y - ay) * dy) / lengthSq);
    if ((x - ax - t * dx) ** 2 + (y - ay - t * dy) ** 2 <= radius * radius) return true;
  }
  return inside;
}
export function flipperPose([[x, y], [dx, dy], [ux, uy]], t) {
  const rest = Math.atan2(dy - y, x - dx),
    up = Math.atan2(uy - y, x - ux);
  const delta = Math.atan2(Math.sin(up - rest), Math.cos(up - rest));
  return { x, y, angle: rest + delta * t, length: Math.hypot(x - dx, y - dy) };
}
export function ballPose(ball, radius) {
  // Real Z also handles capture by the gravity well, the upper return hole
  // and the underground passage. Never lift a lower ball just because X/Y
  // overlap a ramp; the engine selects the active collision surface.
  return {
    x: -ball.x,
    y: ball.height,
    z: ball.y,
    visible: ball.visible,
    shadow: Math.max(0, ball.height - radius) + 0.012,
    underground: ball.visible && ball.height < -radius,
  };
}
export function lampPoints(data) {
  const { models } = data;
  return data.lamps.map(([u, v, id]) => {
    let h = (id >= 169 && id <= 171) || id === 198 ? UPPER : 0;
    let [x, y] = unproject(data, u, v, h);
    if (id >= 101 && id <= 103) {
      const pt = center(models.find((o) => o.name === 'a_targ' + (id - 88)).points);
      x = pt[0] - 0.4;
      y = pt[1];
    }
    // Attach mission indicators to the same part they describe, clear of the bridge.
    if (id === 319) {
      x = 3.58;
      y = 4.02;
    }
    if (id === 317) {
      x = 2.46;
      y = 0.71;
    }
    if (id === 318) {
      x = 4.29;
      y = 1.32;
    }
    return { x, y, h, id };
  });
}
