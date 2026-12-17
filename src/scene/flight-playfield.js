import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { kit, batch, steel, paint, v, TAU, glowMap, brushed } from './rog-hardware.js';
import { screenPrint, pinball, popFoil, acrylic } from './flight-finishes.js';
import { center, UPPER, ballPose, flipperPose, coversBall, rampHeight } from '../flight-space.js';
import { installInserts, installContactLight } from './flight-lights.js';
import { installObjectiveCues } from './flight-focus.js';
import { objectiveFor } from '../flight-focus.js';

const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const group = (parent, point = new T.Vector3()) => {
  const g = new T.Group();
  g.position.copy(point);
  parent.add(g);
  return g;
};
function finishes() {
  return {
    navy: brushed(0x172a43, 0.54, 0.365),
    redFoil: popFoil(true),
    blueFoil: popFoil(false),
    grommet: steel(0x130f16, 0.06, 0.74),
    scarlet: steel(0xce2016, 0.025, 0.57),
    rubber: steel(0x101327, 0.07, 0.55),
    steel: brushed(0x90a5b4, 0.84, 0.23),
    chrome: steel(0xebf3fb, 0.96, 0.145),
    dark: steel(0x050b1b, 0.18),
    ivory: new T.MeshPhysicalMaterial({
      color: 0xe7d6b5,
      metalness: 0.045,
      roughness: 0.35,
      clearcoat: 0.68,
      clearcoatRoughness: 0.18,
    }),
    red: steel(0xf33527, 0.27, 0.24),
    brass: steel(0xec9436, 0.55, 0.22),
    blue: steel(0x313ca6, 0.43, 0.24),

    amber: paint(0xffb14a),
    ice: paint(0x6becff),
    mint: paint(0x41f0aa),
    purple: paint(0xcc83ff),
    hot: paint(0xff4535),
  };
}
function slingCover(base, points, side, m) {
  const { slab, rail, cyl, box } = kit(base);
  const inset = (f) => points.map(([x, y]) => [side * 3.64 + (x - side * 3.64) * f, 8.68 + (y - 8.68) * f]);
  // The dark sandwich under the red cover leaves room for the moving rubber.
  slab(points, 0.015, 0.19, m.grommet, 0.011);
  slab(inset(0.992), 0.21, 0.123, m.steel, 0.017);
  slab(inset(0.977), 0.337, 0.093, m.red, 0.024);
  rail(
    inset(0.951).map(([x, y]) => [x, y, 0.451]),
    0.019,
    m.brass,
    true,
  );
  const panel = [
    [4.099, 7.68],
    [4.136, 9.149],
    [3.17, 9.869],
    [3.432, 9.142],
    [3.969, 7.75],
  ].map(([x, y]) => [x * side, y]);
  slab(panel, 0.447, 0.021, m.navy, 0.011);
  for (let i = 0; i < 5; i++) {
    const x = side * (3.648 + i * 0.085),
      y = 9.29 - 0.273 * i,
      w = 0.491 - 0.085 * i;
    box(x, y, 0.481, w, 0.139, 0.025, m.grommet).rotation.y = side * 0.44;
    box(x, y - 0.027, 0.497, w * 0.955, 0.052, 0.024, i === 0 ? m.amber : m.steel).rotation.y = side * 0.44;
  }
  for (const [x, y, r] of [
    [4.085, 7.181, 0.108],
    [4.104, 9.322, 0.122],
    [2.923, 10.118, 0.109],
  ]) {
    cyl(x * side, y, 0.446, r + 0.038, 0.043, m.grommet, r + 0.028, 16);
    cyl(x * side, y, 0.481, r, 0.051, m.chrome, r * 0.816, 12);
    box(x * side, y, 0.51, r * 1.14, 0.034, 0.009, m.grommet).rotation.y = side * 0.635;
  }
}

function installWalls(base, list, m) {
  const { slab, ring, rail, box, cyl } = kit(base);
  for (const o of list) {
    if (![1000, 1010].includes(o.kind) || o.name.startsWith('v_rebo') || [103, 106].includes(o.id)) continue;
    const h = o.field === 4 ? UPPER : 0;
    if (o.circle) {
      const [x, z, r] = o.circle;
      cyl(x, z, h + 0.21, r, 0.42, m.steel, r, 14);
      cyl(x, z, h + 0.454, r * 0.92, 0.069, m.chrome, r * 0.69, 10);
      ring(x, z, h + 0.26, r * 0.94, 0.037, m.rubber, 14);
      box(x, z, h + 0.49, r * 1.2, 0.043, 0.01, m.navy).rotation.y = 0.8;
      continue;
    }
    const p = o.points,
      id = o.id;
    const top = [280, 281, 297, 300, 305].includes(id);
    const reds = [288, 301].includes(id),
      ramp = id === 102,
      outer = [285, 291].includes(id);
    if (reds) {
      slingCover(base, p, id === 288 ? 1 : -1, m);
      continue;
    }
    const small = [289, 290, 292, 293, 294, 295, 299, 329, 330, 331, 332, 333, 334, 335, 336].includes(id);
    const depth = top ? 0.43 : ramp ? 0.09 : small ? 0.3 : 0.35;
    const tint = top ? m.navy : small ? m.steel : outer ? m.navy : m.rubber;
    slab(p, h + 0.004, depth, tint, small ? 0.015 : 0.009);
    const rim = ramp ? m.navy : small ? m.chrome : m.steel;
    rail(
      p.map(([x, z]) => [x, z, h + depth + 0.025]),
      ramp ? 0.023 : small ? 0.032 : 0.048,
      rim,
      true,
    );
    if ([282, 283, 302, 304, 329, 330, 298, 296, 284].includes(id)) {
      const accent = id === 302 ? m.mint : id === 304 || id === 282 ? m.hot : m.ice;
      const c = center(p);
      const f = small ? 0.98 : 0.87;
      const edge = p.map(([x, y]) => [c[0] + f * (x - c[0]), c[1] + f * (y - c[1]), h + depth + 0.032]);
      rail(edge, 0.022, accent, true);
    }
    if ([296, 298, 284].includes(id)) {
      for (const [i, [x, y]] of p.entries()) {
        if (i % 4) continue;
        const [cx, cy] = center(p),
          u = x * 0.78 + cx * 0.22,
          q = y * 0.78 + cy * 0.22;
        cyl(u, q, h + depth + 0.037, 0.069, 0.061, m.chrome, 0.058, 8);
        box(u, q, h + depth + 0.07, 0.08, 0.018, 0.011, m.grommet).rotation.y = 0.73;
      }
    }
    if (id === 280) {
      // Recessed vents on the solid shoulder above the hyperspace route.
      for (let j = 0; j < 7; j++) {
        const x = -4.77 - j * 0.39,
          z = -12.22 + j * 0.087,
          d = 0.51 + j * 0.193;
        box(x, z, 0.455, 0.21, d, 0.023, m.rubber).rotation.y = -0.31;
        box(x, z, 0.472, 0.071, d * 0.81, 0.016, j < 2 ? m.amber : m.steel).rotation.y = -0.31;
      }
      rail(
        [
          [-6.3, -9.57, 0.461],
          [-7.52, -10.66, 0.461],
          [-7.52, -13.32, 0.461],
        ],
        0.028,
        m.steel,
      );
    }
    if (top || outer) {
      const [x, z] = center(p);
      cyl(x, z, depth + 0.063, 0.134, 0.079, m.chrome, 0.109, 8);
      box(x, z, depth + 0.107, 0.127, 0.044, 0.014, m.dark).rotation.y = id * 0.54;
    }
  }
  // Mechanical one-way wires, rollover contacts and the skill-shot sensors.
  for (const { kind, points, field, name } of list) {
    if (!points) continue;
    const [x, y] = center(points),
      h = field === 4 ? UPPER : 0;
    if (kind === 1016) {
      rail(
        points.map(([a, b]) => [a, b, h + 0.092]),
        0.029,
        m.steel,
      );
      cyl(...points[0], h + 0.143, 0.072, 0.286, m.chrome, 0.071, 10);
    } else if (kind === 1015 || kind === 1020) {
      if (/^a_roll(179|18\d)/.test(name)) continue;
      box(x, y, h + 0.025, 0.178, 0.5, 0.056, m.rubber);
      box(x, y, h + 0.068, 0.058, 0.345, 0.065, m.chrome);
    } else if (kind === 1024) {
      rail(
        points.map(([a, b]) => [a, b, 0.025]),
        0.024,
        m.brass,
      );
    }
  }
}

function installRamp(parent, lookup, data, m) {
  // Keep each triangle's own height equation; the left plateau is not a
  // symmetric right-hand ramp. The right shortcut is five units BELOW deck.
  const rigid = group(parent),
    parts = kit(rigid);
  const { mesh, rail, rod, cyl, ring } = parts;
  const rise = data.ramps.find((o) => o.name === 'ramp').triangles;
  const tunnel = data.ramps.find((o) => o.name === 's_ramp9').triangles;
  const rampM = acrylic('ramp-surface', 0x7436db, 0.62);
  const panel = acrylic('bridge-floor', 0x472393, 0.69);
  const guard = acrylic('raceway-guard', 0x8856ea, 0.43);
  function triangles(list, mat) {
    const g = new T.BufferGeometry();
    // Average normals only across genuinely shared vertices. Never spline
    // the triangle heights: that would change where the ball makes contact.
    const vertices = [],
      indices = [],
      seen = new Map();
    for (const p of list.flat()) {
      const key = p.slice(0, 2).join(':');
      if (!seen.has(key)) {
        seen.set(key, vertices.length / 3);
        vertices.push(...v(...p).toArray());
      }
      indices.push(seen.get(key));
    }
    g.setAttribute('position', new T.Float32BufferAttribute(vertices, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    const surface = mesh(g, mat);
    surface.receiveShadow = true;
    surface.renderOrder = 1;
    surface.name = mat.name;
  }
  triangles(rise, rampM);
  triangles(tunnel, m.navy);
  const border = lookup.wall103.points;
  const [tip, inside] = [rise[0][2], rise[1][2]];
  const platform = [tip, inside, ...border.slice(18), ...border.slice(0, 2)];
  // A single skin avoids overlapping transparent top/bottom faces. Bonded
  // edge thickness is supplied by separate die-cut guard walls below.
  const cut = new T.Shape(platform.map(([x, y]) => new T.Vector2(-x, -y)));
  cut.closePath();
  const skin = mesh(new T.ShapeGeometry(cut), panel, v(0, 0, UPPER));
  skin.rotation.x = -Math.PI / 2;
  skin.renderOrder = 1;
  skin.name = panel.name;
  skin.receiveShadow = true;
  // Follow the outside boundaries of the engine's inclined mesh (single-use
  // triangle edges). Leave the entry and the seam to the platform open.
  const edges = new Map();
  for (const tri of rise)
    tri.forEach((a, j) => {
      const b = tri[(j + 1) % 3],
        key = [a, b]
          .map((p) => p.slice(0, 2).join(':'))
          .sort()
          .join('/');
      if (edges.has(key)) edges.delete(key);
      else edges.set(key, [a, b]);
    });
  // Join the inclines to the raised return as one continuous rail. Extract
  // the two free side chains from the real shared-edge graph.
  const key = (p) => p.slice(0, 2).join(':');
  function climb(from) {
    const path = [from];
    while (path.length < 40) {
      const last = key(path.at(-1));
      const edge = [...edges].find(([, pair]) => pair.some((p) => key(p) === last));
      if (!edge) break;
      const [id, pair] = edge;
      edges.delete(id);
      path.push(pair.find((p) => key(p) !== last));
    }
    return path;
  }
  for (const [k, [a, b]] of edges) {
    if ((a[2] < 0.02 && b[2] < 0.02) || [a, b].every((p) => [key(tip), key(inside)].includes(key(p))))
      edges.delete(k);
  }
  const pathA = climb(inside).reverse(),
    pathB = climb(tip);
  const rim = [
    ...pathA,
    ...border.slice(18).map(([x, z]) => [x, z, UPPER]),
    ...border.slice(0, 2).map(([x, z]) => [x, z, UPPER]),
    ...pathB,
  ];
  const wall = [];
  for (let j = 0; j < rim.length; j++) {
    const [x, z, h] = rim[j];
    const height = 0.11 + 0.23 * Math.min(1, h * 3);
    wall.push([x, z, h - 0.074, height + h]);
    if (j % 3 === 0 || j === rim.length - 1) {
      cyl(x, z, h + height * 0.46, 0.039, height + 0.116, m.chrome, 0.041, 10);
      cyl(x, z, h + height + 0.022, 0.063, 0.037, m.brass, 0.047, 8);
    }
  }
  const skirt = [],
    faces = [];
  wall.forEach(([x, y, lo, hi], j) => {
    skirt.push(-x, lo, y, -x, hi, y);
    if (j) {
      const a = 2 * j;
      faces.push(a - 2, a - 1, a, a, a - 1, a + 1);
    }
  });
  const strip = new T.BufferGeometry();
  strip.setAttribute('position', new T.Float32BufferAttribute(skirt, 3));
  strip.setIndex(faces);
  strip.computeVertexNormals();
  const side = mesh(strip, guard);
  side.name = 'raceway-guard';
  side.renderOrder = 2;
  rail(
    wall.map(([x, y, lo]) => [x, y, lo + 0.037]),
    0.051,
    m.steel,
  );
  rail(
    wall.map(([x, y, , hi]) => [x, y, hi - 0.073]),
    0.022,
    m.purple,
  );
  rail(
    wall.map(([x, y, , hi]) => [x, y, hi]),
    0.035,
    m.chrome,
  );
  // Foil arrows and two fine raised runners are projected to each actual
  // triangle. No planar decal suspended over the twisting plastic.
  const middle = [
    [2.435, 0.919],
    [2.605, 0.602],
    [2.814, 0.272],
    [3.066, -0.078],
    [3.327, -0.427],
    [3.606, -0.71],
    [3.91, -0.978],
    [4.145, -1.115],
  ];
  for (const side of [-1, 1]) {
    const runner = [];
    for (let i = 0; i < middle.length; i++) {
      const [x, z] = middle[i],
        a = middle[Math.max(0, i - 1)],
        b = middle[Math.min(i + 1, middle.length - 1)];
      const d = Math.atan2(b[1] - a[1], b[0] - a[0]);
      const pos = (u, r) => {
        const px = x + Math.cos(d) * u - Math.sin(d) * r * side,
          pz = z + Math.sin(d) * u + Math.cos(d) * r * side;
        const h = rampHeight(rise, px, pz);
        return h == null ? null : [px, pz, h + 0.02];
      };
      const rimPoint = pos(0, 0.334);
      if (rimPoint) runner.push(rimPoint);
      if ([1, 3, 5].includes(i)) {
        const front = pos(0.109, 0),
          tail = pos(-0.071, 0.223);
        if (front && tail) rod(v(...front), v(...tail), 0.031, m.purple);
      }
    }
    rail(runner, 0.016, m.chrome);
  }
  for (const idx of [0, 19, 23, 28, 33, 39, 46, 52, 55, 58]) {
    const [x, y] = border[idx];
    cyl(x, y, UPPER * 0.5, 0.075, UPPER, m.steel, 0.087, 10);
    cyl(x, y, 0.08, 0.155, 0.16, m.navy);
    ring(x, y, UPPER - 0.15, 0.096, 0.026, m.chrome, 14);
  }
  // Flush metallic stripes and brass ties on the elevated raceway.
  for (let i = 0; i < 4; i++) {
    const a = border[18 + i],
      b = border[(1 - i + border.length) % border.length];
    const mix = (k) => v(a[0] * (1 - k) + b[0] * k, a[1] * (1 - k) + b[1] * k, UPPER + 0.018);
    rod(mix(0.1), mix(0.31), 0.022, m.brass);
    rod(mix(0.72), mix(0.91), 0.022, m.brass);
  }
  rail(
    [
      [4.87, -1.44, 1.08],
      [5.8, -1.53, 1.08],
      [6.47, -1.15, 1.08],
      [6.97, -0.61, 1.08],
      [7.02, 0.15, 1.08],
      [6.68, 0.85, 1.08],
      [6.04, 1.27, 1.08],
    ],
    0.026,
    m.purple,
  );
  // Upper bumper arena, with an open throat to the return well.
  for (const number of [5, 6, 7]) {
    const [x, y] = lookup['a_bump' + number].circle;
    ring(x, y, UPPER + 0.025, 0.55, 0.032, m.purple, 28);
    ring(x, y, UPPER + 0.017, 0.63, 0.016, m.brass, 28);
  }
  batch(rigid);
  // Make the shallow tint even clearer only for a lower-level ball.
  const underground = group(parent),
    tunnelKit = kit(underground);
  const path = lookup.wall106.points;
  const inlet = center(tunnel[0].slice(0, 2)),
    outlet = center([tunnel[1][0], tunnel[1][2]]);
  for (const [a, b] of [
    [0, 3],
    [1, 2],
  ])
    tunnelKit.rail(
      [path[a], path[b]].map(([x, y]) => [x, y, 0.024]),
      0.027,
      m.brass,
    );
  const nodes = [];
  for (let i = 0; i < 12; i++) {
    const f = (i + 0.2) / 11.2,
      x = inlet[0] + (outlet[0] - inlet[0]) * f,
      y = inlet[1] + (outlet[1] - inlet[1]) * f;
    const bulb = paint(0xff6622);
    tunnelKit.box(x, y, 0.045, 0.48, 0.101, 0.049, bulb).rotation.y = 0.26;
    nodes.push(bulb);
  }
  const end = tunnelKit.cyl(...inlet, 0.056, 0.53, 0.112, m.dark);
  end.scale.z = 0.53;
  tunnelKit.ring(...inlet, 0.128, 0.53, 0.057, m.amber).scale.y = 0.53;
  return (ball, competition) => {
    const lower = ball.visible && ball.field === 1 && ball.height < UPPER - data.radius && ball.height >= 0;
    const opening = lower && coversBall(platform, ball, data.radius);
    const underRise = lower && rise.some((tri) => coversBall(tri, ball, data.radius));
    panel.opacity = opening ? (competition ? 0.085 : 0.14) : competition ? 0.535 : panel.userData.restOpacity;
    rampM.opacity = underRise
      ? competition
        ? 0.09
        : 0.145
      : competition
        ? 0.47
        : rampM.userData.restOpacity;
    const t = (ball.y - inlet[1]) / (outlet[1] - inlet[1]);
    nodes.forEach((mat, i) =>
      mat.color.setHex(
        ball.visible && ball.height < -0.3 && Math.abs(t - i / 11) < 0.145 ? 0xfff4c1 : 0xc35423,
      ),
    );
  };
}

function installPorts(base, lookup, m) {
  const { cyl, ring, box, rod, rail } = kit(base);
  for (const [name, color] of [
    ['ramp_hole', m.purple],
    ['a_kout3', m.ice],
    ['a_kout2', m.hot],
    ['a_kout1', m.ice],
  ]) {
    const [x, z, rad] = lookup[name].circle;
    const h = name === 'ramp_hole' ? UPPER : 0;
    if (name === 'a_kout1') {
      for (const [r, finish] of [
        [3.018, m.chrome],
        [1.471, m.brass],
        [1.303, m.chrome],
      ])
        ring(x, z, 0.032, r, 0.036, finish, 72);
      continue;
    }
    cyl(x, z, h + 0.025, rad + 0.085, 0.036, m.dark);
    ring(x, z, h + 0.075, rad + 0.12, 0.061, m.chrome);
    ring(x, z, h + 0.069, rad, 0.025, color);
    for (let i = 0; i < 10; i++) {
      const a = (i * TAU) / 10;
      box(
        x + Math.sin(a) * (rad + 0.117),
        z + Math.cos(a) * (rad + 0.117),
        h + 0.141,
        0.05,
        0.084,
        0.025,
        i % 2 ? m.dark : color,
      ).rotation.y = -a;
    }
  }
  for (const n of [1, 2, 3, 7]) {
    const {
        points: [a, b],
      } = lookup['v_sink' + n],
      tint = { 1: m.amber, 2: m.hot, 3: m.mint, 7: m.ice }[n];
    const [x, y] = center([a, b]);
    const well = cyl(x, y, 0.026, 0.51, 0.046, m.dark);
    well.scale.z = 0.52;
    well.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (const end of [a, b]) {
      cyl(...end, 0.335, 0.091, 0.64, m.chrome, 0.09, 12);
      cyl(...end, 0.674, 0.12, 0.117, tint, 0.095, 10);
    }
    rod(v(...a, 0.768), v(...b, 0.768), 0.089, m.steel);
    rod(v(...a, 0.836), v(...b, 0.836), 0.037, tint);
    rail(
      [a, b].map(([u, q]) => [u, q, 0.063]),
      0.043,
      tint,
    );
  }
}

// Low pressed dome with planar registration: spherical pole UVs would pinch
// the printed starburst into a seam at the centre of every cap.
function popLens(radius, foil) {
  const geometry = new T.SphereGeometry(1, 32, 7, 0, TAU, 0, Math.PI / 2);
  const { position, uv } = geometry.attributes;
  for (let i = 0; i < position.count; i++)
    uv.setXY(i, 0.5 + position.getX(i) * 0.5, 0.5 - position.getZ(i) * 0.5);
  geometry.scale(radius, 0.139, radius);
  const material = new T.MeshPhysicalMaterial({
    map: foil,
    emissiveMap: foil,
    emissive: 0xffeddb,
    emissiveIntensity: 0.095,
    metalness: 0.22,
    roughness: 0.32,
    clearcoat: 0.91,
    clearcoatRoughness: 0.22,
  });
  material.name = 'pop-lacquer';
  return new T.Mesh(geometry, material);
}

function installBumper(base, parent, o, index, m) {
  const [x, z, r] = o.circle,
    h = o.field === 4 ? UPPER : 0;
  const { cyl, ring } = kit(base),
    red = index < 4,
    band = red ? m.scarlet : m.blue;
  const radius = r + 0.245;
  // Rubber skirt, kick ring, turned collar and the three guide pins. Only the
  // moving section travels; the collar stays anchored to the correct floor.
  cyl(x, z, h + 0.055, r + 0.108, 0.101, m.grommet, r + 0.092, 28);
  cyl(x, z, h + 0.139, r + 0.08, 0.094, band, r - 0.02, 28);
  ring(x, z, h + 0.099, r + 0.09, 0.02, m.chrome, 28);
  cyl(x, z, h + 0.309, r * 0.705, 0.273, m.steel, r * 0.56, 20);
  for (let j = 0; j < 3; j++) {
    const a = (j * TAU) / 3 + 0.05,
      dx = x + Math.sin(a) * r * 0.78,
      dz = z + Math.cos(a) * r * 0.78;
    cyl(dx, dz, h + 0.376, 0.042, 0.422, m.chrome, 0.042, 10);
    cyl(dx, dz, h + 0.196, 0.058, 0.09, m.brass, 0.057, 10);
    ring(x, z, h + 0.235 + j * 0.083, r * 0.58, 0.021, m.brass, 20);
  }
  const cap = group(parent, v(x, z, h)),
    k = kit(cap);
  cap.name = o.name;
  const flash = paint(red ? 0xff4829 : 0x639cff);
  k.cyl(0, 0, 0.499, r + 0.1, 0.095, m.steel, r + 0.11, 28);
  k.ring(0, 0, 0.478, r + 0.09, 0.039, m.chrome, 32);
  k.cyl(0, 0, 0.582, r + 0.08, 0.104, m.grommet, radius - 0.043, 32);
  k.cyl(0, 0, 0.682, radius - 0.05, 0.153, band, radius - 0.008, 32);
  k.ring(0, 0, 0.632, radius - 0.023, 0.023, flash, 32);
  k.ring(0, 0, 0.745, radius - 0.019, 0.035, m.chrome, 36);
  k.cyl(0, 0, 0.764, radius - 0.035, 0.042, m.navy, radius - 0.055, 32);
  const lens = popLens(radius - 0.053, red ? m.redFoil : m.blueFoil);
  lens.name = o.name + '-lens';
  lens.position.y = 0.786;
  cap.add(lens);
  k.ring(0, 0, 0.794, radius - 0.056, 0.018, m.brass, 36);
  k.cyl(0, 0, 0.916, radius * 0.27, 0.047, m.steel, radius * 0.235, 24);
  k.cyl(0, 0, 0.943, radius * 0.202, 0.031, flash, radius * 0.18, 24);
  // Two opposed slotted fasteners sit on the shoulder, not above the dome.
  for (const sign of [-1, 1]) {
    const dx = sign * (radius - 0.053) * 0.788;
    k.cyl(dx, 0, 0.873, 0.047, 0.029, m.chrome, 0.039, 12);
    k.box(dx, 0, 0.889, 0.061, 0.014, 0.006, m.grommet).rotation.y = 0.63 * sign;
  }
  batch(cap, () => false, false);
  let stroke = 0,
    light = 0;
  return (s, dt, _time, competition) => {
    const engaged = !!s.bumpers[index];
    stroke = T.MathUtils.damp(stroke, engaged ? 1 : 0, engaged ? 115 : 29, dt);
    if (stroke < 0.001) stroke = 0;
    cap.position.y = h - 0.121 * stroke;
    light =
      reduced.matches || s.tilt ? 0 : engaged && s.status === 'live' ? 1 : Math.max(0, light - dt * 6.5);
    lens.material.emissiveIntensity = 0.095 + light * (competition ? 0.74 : 2.3);
    const level = [0, 0x49efbe, 0xff9933, 0xff3c99][s.levels[index]];
    flash.color.setHex(light > 0.22 ? 0xfff4af : level || (red ? 0xff7038 : 0x67baff));
  };
}

// All 22 targets share the same pressed part, but their actual widths, axes
// and drop heights come from the engine. Update only the changed transforms.
function installTargets(base, parent, by, m) {
  const targets = Object.values(by).filter((o) => o.name.startsWith('a_targ'));
  const template = new T.Group(),
    k = kit(template),
    fixed = kit(base);
  const enamel = steel(0xffffff, 0.11, 0.255);
  enamel.name = 'target-enamel';
  k.mesh(new RoundedBoxGeometry(1, 0.49, 0.088, 1, 0.039), m.steel, v(0, 0, 0.245));
  k.box(0, 0, 0.262, 0.86, 0.102, 0.359, m.navy);
  k.box(0, 0, 0.325, 0.7, 0.119, 0.142, enamel);
  k.box(0, 0, 0.178, 0.54, 0.116, 0.028, m.steel);
  k.mesh(new RoundedBoxGeometry(0.958, 0.106, 0.183, 1, 0.031), enamel, v(0, 0, 0.489));
  for (const sign of [-1, 1]) k.box(sign * 0.334, 0, 0.542, 0.051, 0.127, 0.009, m.ivory);
  k.box(0, 0, 0.543, 0.196, 0.087, 0.015, m.ivory);
  batch(template, () => false, false);
  const parts = template.children.map((o) => {
    o.updateMatrix();
    const mesh = new T.InstancedMesh(o.geometry.applyMatrix4(o.matrix), o.material, targets.length);
    mesh.name = 'targets-' + (o.material.name || o.material.type);
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.frustumCulled = false;
    parent.add(mesh);
    return mesh;
  });
  const face = parts.find((part) => part.material === enamel),
    color = new T.Color();
  const poses = targets.map((o) => {
    const [x, y] = center(o.points),
      [a, b] = o.points.slice(1, 3);
    const w = Math.hypot(b[0] - a[0], b[1] - a[1]),
      index = Number(o.name.slice(6)) - 1;
    const mission = index >= 12 && index < 15;
    const tint = mission ? 0xffb018 : index < 9 ? 0xee3518 : index < 18 ? 0x46dc92 : 0xfa7324;
    const g = group(parent, v(x, y));
    g.name = o.name;
    g.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
    g.scale.set(w, 1, mission ? 1.24 : 1);
    fixed.box(x, y, 0.018, w + 0.074, 0.225, 0.034, m.grommet).rotation.y = g.rotation.y;
    return { g, index, mission, tint, previous: -1 };
  });
  let first = true;
  return (s, dt, t, competition) => {
    let moved = first,
      changed = first;
    poses.forEach((pose, i) => {
      const { g, index, tint, mission } = pose,
        active = s.targets[index];
      const destination = active ? 0 : index < 9 ? -0.59 : -0.18;
      if (first || g.position.y !== destination) {
        const y = T.MathUtils.damp(g.position.y, destination, 48, dt);
        g.position.y = Math.abs(y - destination) < 0.0001 ? destination : y;
        g.updateMatrix();
        parts.forEach((part) => part.setMatrixAt(i, g.matrix));
        moved = true;
      }
      const ink = !active
        ? 0xfff9d3
        : mission &&
            s.mode === 1 &&
            s.fuel &&
            !s.selected &&
            !reduced.matches &&
            (competition || t % 1 < 0.38)
          ? 0xffef77
          : tint;
      if (ink !== pose.previous) {
        face.setColorAt(i, color.setHex(ink));
        pose.previous = ink;
        changed = true;
      }
    });
    if (moved)
      parts.forEach((part) => {
        part.instanceMatrix.needsUpdate = true;
      });
    if (changed) face.instanceColor.needsUpdate = true;
    first = false;
  };
}

function installFlipper(parent, o, index, m) {
  const [[x, z, r], [, , tip]] = o.flip;
  const { length } = flipperPose(o.flip, 0);
  const g = group(parent, v(x, z)),
    k = kit(g);
  g.name = o.name;
  function outline(f) {
    const arr = [];
    for (const [offset, rad, initial] of [
      [0, r, Math.PI * 0.5],
      [length, tip, -Math.PI * 0.5],
    ]) {
      for (let i = 0; i <= 12; i++) {
        const a = initial + (i * Math.PI) / 12;
        arr.push([-offset - Math.cos(a) * rad * f, Math.sin(a) * rad * f]);
      }
    }
    return arr;
  }
  // A shallow contact shadow follows the pivot even with cached static shadows.
  const contact = new T.MeshBasicMaterial({
    color: 0x000617,
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
  });
  const shade = k.slab(outline(1.105), 0.013, 0.005, contact, 0);
  shade.position.x += 0.039;
  shade.position.z += 0.062;
  k.cyl(0, 0, 0.079, r * 1.09, 0.136, m.grommet, r * 1.045, 28);
  k.slab(outline(0.938), 0.081, 0.127, m.steel, 0.018);
  k.slab(outline(1), 0.195, 0.212, m.scarlet, 0.018);
  k.rail(
    outline(1.009).map(([a, b]) => [a, b, 0.268]),
    0.016,
    m.red,
    true,
  );
  k.rail(
    outline(0.941).map(([a, b]) => [a, b, 0.412]),
    0.017,
    m.red,
    true,
  );
  k.slab(outline(0.846), 0.423, 0.098, m.ivory, 0.021);
  k.ring(0, 0, 0.538, 0.149, 0.018, m.brass, 22);
  k.cyl(0, 0, 0.55, 0.148, 0.041, m.chrome, 0.117, 12);
  k.cyl(0, 0, 0.574, 0.077, 0.018, m.navy, 0.07, 8);
  k.box(0, 0, 0.585, 0.117, 0.023, 0.009, m.grommet).rotation.y = index ? 0.52 : -0.52;
  k.box(-1.09, 0, 0.547, 1.0, 0.047, 0.014, m.brass);
  for (let i = 0; i < 3; i++)
    k.box(-0.36 - i * 0.11, 0, 0.554, 0.048, 0.22, 0.012, m.red).rotation.y = index ? 0.33 : -0.33;
  batch(g, () => false, false);
  return (s) => {
    g.rotation.y = -flipperPose(o.flip, s.flippers[index]).angle;
  };
}

function installMechanics(base, parent, by, m) {
  const updates = [installTargets(base, parent, by, m)];
  for (const o of Object.values(by)) {
    const idx = parseInt(o.name.match(/\d+$/)?.[0], 10) - 1;
    if (o.name.startsWith('a_bump')) updates.push(installBumper(base, parent, o, idx, m));
    if (o.flip) updates.push(installFlipper(parent, o, idx, m));
    if (o.name.startsWith('v_rebo')) {
      const g = group(parent),
        k = kit(g);
      g.name = o.name;
      k.slab(o.points, 0.04, 0.269, idx < 2 ? m.scarlet : m.rubber);
      k.rail(
        o.points.map(([x, y]) => [x, y, 0.332]),
        0.037,
        idx < 2 ? m.ivory : m.ice,
        true,
      );
      const edge = paint(0xffab47);
      k.rail(
        (idx < 2 ? [o.points.at(-1), o.points[0]] : o.points.slice(0, 2)).map(([x, y]) => [x, y, 0.383]),
        0.044,
        edge,
      );
      batch(g, () => false, false);
      updates.push((s, dt) => {
        const hit = !!s.slings[idx];
        edge.color.setHex(hit ? 0xfffee2 : 0xff8731);
        g.position.x = T.MathUtils.damp(g.position.x, hit ? (idx % 2 ? -0.11 : 0.11) : 0, 45, dt);
        g.position.y = T.MathUtils.damp(g.position.y, hit ? 0.081 : 0, 49, dt);
      });
    }
    if (o.kind === 1013 || o.kind === 1014 || o.kind === 1018) {
      const [a, b] = o.points,
        [x, y] = center(o.points),
        w = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const g = group(parent, v(x, y)),
        k = kit(g);
      g.name = o.name;
      g.rotation.y = Math.atan2(b[1] - a[1], b[0] - a[0]);
      if (o.kind === 1018) {
        const post = kit(base);
        for (const p of [a, b]) post.cyl(...p, 0.442, 0.063, 0.88, m.chrome);
        post.rod(v(...a, 0.84), v(...b, 0.84), 0.049, m.chrome);
        const flag = group(g, new T.Vector3(0, 0.8, 0));
        const paddle = kit(flag);
        paddle.mesh(new RoundedBoxGeometry(w * 0.84, 0.68, 0.117, 1, 0.049), m.red);
        paddle.box(0, 0, 0, w * 0.57, 0.124, 0.103, m.ivory);
        for (const sign of [-1, 1]) {
          paddle.box(0, 0, sign * 0.23, w * 0.69, 0.122, 0.029, m.brass);
          post.cyl(...(sign < 0 ? a : b), 0.233, 0.091, 0.285, m.steel, 0.089, 12);
        }
        batch(flag, () => false, false);
        updates.push((s) => {
          flag.rotation.x = (s.flags[idx] * TAU) / 8;
        });
      } else {
        k.box(0, 0, 0.208, w, 0.111, 0.338, m.steel);
        k.box(0, 0, 0.395, w * 0.91, 0.128, 0.058, o.kind === 1014 ? m.hot : m.mint);
        updates.push((s) => {
          if (o.kind === 1013) g.visible = s.gates[idx];
          else g.position.z = y - (s.kickers[idx] ? 0.16 : 0);
        });
      }
    }
  }
  const [cx, cy] = by.a_kout1.circle;
  const well = group(parent, v(cx, cy, 0.075));
  well.name = 'gravity-well';
  for (let j = 0; j < 3; j++) {
    const r = 0.81 + j * 0.84;
    const arc = kit(well).mesh(new T.RingGeometry(r, r + 0.074, 72, 1, j * 2, 4.2), m.ice);
    arc.rotation.x = -Math.PI / 2;
  }
  updates.push((s, dt) => {
    well.visible = s.gravityWell;
    if (well.visible && !reduced.matches) well.rotation.y += dt * 1.86;
  });
  const [x, y, r] = by.v_bloc1.circle,
    blocker = group(parent, v(x, y)),
    bk = kit(blocker);
  bk.cyl(0, 0, 0.21, r, 0.44, m.steel);
  bk.cyl(0, 0, 0.45, r, 0.07, m.mint);
  updates.push((s) => {
    blocker.visible = s.blocker;
  });
  const p = by.plunger.spawn[0],
    rest = by.plunger.points[0][1],
    end = 14.68;
  const launch = group(parent, v(p, rest)),
    lak = kit(launch);
  launch.name = 'plunger';
  const fixed = kit(base);
  // The striking plate keeps the ball in the lane while the rod is pulled.
  fixed.box(p, rest, 0.302, 0.82, 0.093, 0.422, m.steel);
  fixed.box(p, rest - 0.041, 0.27, 0.76, 0.071, 0.32, m.rubber);
  fixed.box(p, end, 0.148, 0.85, 0.19, 0.46, m.navy);
  for (const d of [-1, 1])
    fixed.rod(v(p + 0.38 * d, rest, 0.208), v(p + 0.38 * d, end, 0.208), 0.047, m.chrome);
  lak.mesh(new RoundedBoxGeometry(0.694, 0.44, 0.168, 1, 0.052), m.scarlet, v(0, 0.113, 0.355));
  for (const sign of [-1, 1]) {
    fixed.cyl(p + sign * 0.383, rest, 0.337, 0.066, 0.504, m.chrome, 0.06, 10);
    fixed.cyl(p + sign * 0.383, end, 0.339, 0.086, 0.492, m.steel, 0.053, 10);
  }
  for (const [offset, width, radius, finish] of [
    [0.255, 0.121, 0.261, m.brass],
    [0.332, 0.066, 0.253, m.chrome],
  ]) {
    lak.cyl(0, offset, 0.286, radius, width, finish, radius, 24).rotation.x = Math.PI / 2;
  }
  lak.box(0, 0.111, 0.589, 0.487, 0.133, 0.059, m.amber);
  lak.cyl(0, 0.633, 0.287, 0.109, 0.983, m.steel, 0.102, 16).rotation.x = Math.PI / 2;
  const spring = group(parent, v(p, end, 0.287));
  spring.name = 'spring';
  const pts = Array.from(
    { length: 148 },
    (_, i) =>
      new T.Vector3(Math.cos((i / 147) * TAU * 11) * 0.228, Math.sin((i / 147) * TAU * 11) * 0.228, -i / 147),
  );
  kit(spring).mesh(new T.TubeGeometry(new T.CatmullRomCurve3(pts), 150, 0.045, 6), m.chrome);
  updates.push((s) => {
    launch.position.z = rest + s.pull * 1.03;
    spring.scale.z = end - launch.position.z - 0.2;
  });
  return updates;
}

export function buildPlayfield(parent, data, deck, relief) {
  const polishedPosition = new T.Vector3(0, -20, 0);
  const competition = { value: 1 };
  const m = finishes(),
    base = group(parent),
    by = Object.fromEntries(data.models.map((o) => [o.name, o]));
  const ground = new T.Mesh(
    new T.PlaneGeometry(16, 29),
    screenPrint(deck, relief, polishedPosition, competition),
  );
  ground.position.z = 0.5;
  ground.rotation.x = -Math.PI / 2;
  ground.receiveShadow = true;
  parent.add(ground);
  installWalls(base, data.models, m);
  installPorts(base, by, m);
  const ramp = installRamp(parent, by, data, m),
    moves = installMechanics(base, parent, by, m);
  const glow = glowMap(),
    lights = installInserts(parent, base, data, m, glow),
    contacts = installContactLight(parent, data, reduced),
    cues = installObjectiveCues(parent, data);
  batch(base);
  const ball = new T.Mesh(
    new T.SphereGeometry(data.radius, 40, 26),
    pinball(deck, polishedPosition, competition),
  );
  ball.name = 'flight-ball';
  // A tiny inverted hull gives steel a dark keyline without changing the
  // striking surface. It is still depth-tested against the real cabinet.
  const edge = new T.Mesh(
    ball.geometry,
    new T.MeshBasicMaterial({
      color: 0x071021,
      side: T.BackSide,
      depthWrite: false,
      toneMapped: false,
    }),
  );
  edge.name = 'competition-ball-edge';
  edge.scale.setScalar(1.175);
  edge.renderOrder = 2;
  edge.visible = false;
  ball.add(edge);
  const shadow = new T.Mesh(
    new T.PlaneGeometry(1.16, 1.16),
    new T.MeshBasicMaterial({ map: glow, color: 0x01040d, transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.renderOrder = 4;
  ball.visible = shadow.visible = false;
  parent.add(ball, shadow);
  let frame,
    lastTime = 0;
  function present(s, dt, time, fresh = true) {
    frame = s;
    lastTime = time;
    const focused = competition.value === 1;
    const point = ballPose(s.ball, data.radius);
    polishedPosition.set(point.x, point.visible ? point.y : -20, point.z);
    ball.position.set(point.x, point.y, point.z);
    ball.visible = point.visible;
    shadow.position.set(point.x + 0.081, point.shadow, point.z + 0.103);
    shadow.visible = point.visible && !point.underground;
    edge.visible = focused && point.visible && !point.underground;
    const objective = focused && !point.underground ? objectiveFor(s) : '';
    ramp(s.ball, focused);
    for (const update of moves) update(s, dt, time, focused);
    lights(s, time, focused, objective, fresh);
    contacts(s, dt, focused);
    cues(s, objective);
  }
  present.setCompetition = (enabled) => {
    competition.value = Number(enabled);
    m.chrome.roughness = enabled ? 0.248 : 0.145;
    m.steel.roughness = enabled ? 0.322 : 0.23;
    if (frame) present(frame, 0, lastTime, false);
  };
  present.setCompetition(true);
  return present;
}
