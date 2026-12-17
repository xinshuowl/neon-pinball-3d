import * as T from 'three';
import { lampPoints, center, UPPER } from '../flight-space.js';
import { kit, v } from './rog-hardware.js';
import { objectiveLamp } from '../flight-focus.js';

const amber = 0xffb639,
  blue = 0x43daff,
  warm = 0xff5635,
  purple = 0xc88aff,
  green = 0x52ff99;
const contains = (n, a, b) => n >= a && n <= b;
const angles = {
  300: 3,
  301: 0,
  302: 0.18,
  303: -0.58,
  304: -0.42,
  305: -0.4,
  306: 0,
  307: 0,
  308: 0.25,
  309: 0.8,
  310: 0,
  311: -0.6,
  312: 0,
  313: 1.4,
  314: -0.94,
  315: 0.35,
  316: 0,
  317: 0.48,
  318: 0.6,
  319: 1.55,
  320: Math.PI,
  321: 0.5,
  322: 2.8,
};
export const arrowDirection = (id) => angles[id] ?? (id >= 54 ? 0.45 : -0.5);
function tint(id) {
  if (contains(id, 300, 322) || contains(id, 101, 103)) return amber;
  if (contains(id, 44, 52) || contains(id, 144, 152)) return amber;
  if (contains(id, 54, 56) || contains(id, 169, 171) || id === 198) return purple;
  if (contains(id, 21, 26) || contains(id, 58, 61) || contains(id, 67, 69) || contains(id, 131, 133))
    return warm;
  if (contains(id, 104, 106) || contains(id, 16, 18) || id === 1) return green;
  return blue;
}
function arrowGeometry() {
  const shape = new T.Shape(
    [
      [-0.74, -0.6],
      [0, -0.14],
      [0.74, -0.6],
      [0.72, -0.06],
      [0, 0.84],
      [-0.72, -0.06],
    ].map(([a, b]) => new T.Vector2(a, b)),
  );
  shape.closePath();
  return new T.ShapeGeometry(shape);
}
// Pressed insert lenses stay readable without an emissive glow in standby.
// One instanced geometry and one shader for every flush round insert.
function insertGlass() {
  const glass = new T.MeshBasicMaterial({ toneMapped: false });
  glass.onBeforeCompile = (shader) => {
    shader.vertexShader =
      'varying vec3 vLens;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vLens=position;`,
      );
    shader.fragmentShader =
      'varying vec3 vLens;\n' +
      shader.fragmentShader.replace(
        '#include <opaque_fragment>',
        `
      vec3 lens=normalize(vLens);
      float edge=smoothstep(.62,1.,length(lens.xz));
      float tint=.61+.47*lens.y+.17*lens.x;
      float sheen=pow(max(0.,dot(lens,normalize(vec3(-.40,.94,-.31)))),22.);
      float stipple=sin(vLens.x*52.)*sin(vLens.z*52.);
      float ring=smoothstep(.83,.88,length(lens.xz))*(1.-smoothstep(.90,.95,length(lens.xz)));
      outgoingLight=outgoingLight*(tint*(1.-edge*.58)+.05*stipple) + vec3(.53,.73,.87)*(.28*sheen+.065*ring);
      #include <opaque_fragment>`,
      );
  };
  return glass;
}

// Two non-shadowing lamps in a fixed pool. Rising edges choose the contact;
// a latched engine switch can't leave it continuously lit or spawn objects.
export function installContactLight(parent, data, reduced) {
  const pool = Array.from({ length: 2 }, (_, i) => {
    const light = new T.PointLight(0xff803f, 0, 1.71, 2);
    light.name = 'contact-light-' + i;
    parent.add(light);
    return { light, energy: 0 };
  });
  const signals = [
    ['bumpers', 'a_bump', 0xff9559, 1.05, 'bumper'],
    ['slings', 'v_rebo', 0xff5d33, 0.88, 'sling'],
    ['targets', 'a_targ', 0xffb53c, 0.69, 'target'],
    ['kickers', 'a_kick', 0x7fefff, 0.75, 'kick'],
  ].map(([key, prefix, color, power, event]) => ({
    key,
    event,
    contacts: data.models
      .filter((o) => o.name.startsWith(prefix))
      .map((o) => {
        const [x, y] = o.circle ?? center(o.points),
          index = Number(o.name.slice(prefix.length)) - 1;
        const incidentColor =
          key === 'bumpers' && o.field === 4
            ? 0x8499ff
            : key === 'targets' && index >= 15 && index < 18
              ? 0x58fbbb
              : color;
        return {
          index,
          x,
          y,
          h: (o.field === 4 ? UPPER : 0) + (o.circle ? 0.54 : 0.328),
          power,
          color: incidentColor,
          latched: false,
        };
      }),
  }));
  return (s, dt, competition) => {
    const enabled = s.status === 'live' && !s.tilt && !reduced.matches;
    for (const p of pool) p.energy = enabled ? Math.max(0, p.energy - dt * 4.9) : 0;
    for (const { key, event, contacts } of signals) {
      for (const c of contacts) {
        const hit = key === 'targets' ? !s.targets[c.index] : !!s[key]?.[c.index];
        if (hit && !c.latched && enabled && s.events.includes(event)) {
          const p = pool[0].energy <= pool[1].energy ? pool[0] : pool[1];
          p.light.position.set(-c.x, c.h, c.y);
          p.light.color.setHex(c.color);
          p.energy = c.power;
        }
        c.latched = hit;
      }
    }
    for (const { light, energy } of pool) light.intensity = energy * energy * (competition ? 0.38 : 1);
  };
}

export function installInserts(parent, base, data, m, glow) {
  const { ring, box, cyl } = kit(base);
  const bulbs = lampPoints(data);
  const batch = (geometry, n, mat) => {
    const o = new T.InstancedMesh(geometry, mat, n);
    o.frustumCulled = false;
    o.instanceMatrix.setUsage(T.StaticDrawUsage);
    parent.add(o);
    return o;
  };
  const color = new T.Color(),
    dummy = new T.Object3D();
  const lens = insertGlass();
  const nodes = batch(new T.SphereGeometry(1, 14, 5, 0, Math.PI * 2, 0, Math.PI / 2), bulbs.length, lens);
  // Direction arrows are projected light, not opaque black decals when off.
  const arrows = batch(
    arrowGeometry(),
    bulbs.length,
    new T.MeshBasicMaterial({
      side: T.DoubleSide,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  );
  nodes.name = 'lamp-lenses';
  arrows.name = 'mission-arrows';
  const haze = batch(
    new T.PlaneGeometry(1, 1),
    bulbs.length + 32,
    new T.MeshBasicMaterial({
      map: glow,
      transparent: true,
      depthWrite: false,
      blending: T.AdditiveBlending,
      toneMapped: false,
    }),
  );
  const matrix = (x, y, h, w, d, z, a = 0, flat = false) => {
    dummy.position.copy(v(x, y, h));
    dummy.rotation.set(flat ? -Math.PI / 2 : 0, 0, a);
    dummy.scale.set(w, d, z);
    dummy.updateMatrix();
    return dummy.matrix;
  };
  let a = 0,
    b = 0,
    g = 0;
  for (const p of bulbs) {
    const { id } = p;
    const arrow = id >= 300 || contains(id, 54, 56) || contains(id, 25, 26);
    // The outer chase LEDs are inlaid in the back rail, not behind the case.
    if (contains(id, 185, 194)) {
      p.y = Math.max(-13.72, p.y);
      p.x = Math.min(7.78, p.x);
      p.h = 0.495;
    }
    const { x, y, h } = p;
    p.color = new T.Color(tint(id));
    p.slot = arrow ? a++ : b++;
    p.target = arrow ? arrows : nodes;
    const size = arrow ? 0.34 : contains(id, 44, 52) || contains(id, 144, 162) ? 0.143 : 0.129;
    if (arrow) {
      const angle = arrowDirection(id);
      arrows.setMatrixAt(p.slot, matrix(x, y, h + 0.068, size, size, 1, angle, true));
    } else {
      ring(x, y, h + 0.032, size + 0.02, 0.032, m.steel, 16);
      cyl(x, y, h + 0.026, size + 0.028, 0.033, m.grommet, size + 0.018, 14);
      nodes.setMatrixAt(p.slot, matrix(x, y, h + 0.034, size + 0.001, 0.045, size + 0.001));
    }
    haze.setMatrixAt(g++, matrix(x, y, h + 0.138, size * 8, size * 8, 1, 0, true));
  }
  nodes.count = b;
  arrows.count = a;
  const strips = [];
  function bar(x, y, h, w, d, angle, col, drive, kind) {
    const mat = new T.MeshBasicMaterial({ toneMapped: false });
    const o = new T.Mesh(new T.BoxGeometry(w, 0.05, d), mat);
    o.position.copy(v(x, y, h));
    o.rotation.y = angle;
    parent.add(o);
    const slot = g++;
    haze.setMatrixAt(slot, matrix(x, y, h + 0.044, w * 2.38, 1.31, 1, angle, true));
    strips.push({ col: new T.Color(col), mat, slot, drive, kind });
  }
  for (let i = 0; i < 6; i++) {
    const obj = data.models.find((o) => o.name === 'a_roll' + (179 + i));
    const [x, y] = center(obj.points);
    box(x, y, 0.032, 0.94, 0.27, 0.053, m.navy).rotation.y = 0.32;
    bar(x, y, 0.078, 0.81, 0.143, 0.32, green, (s) => (s.fuelLights[i] ? 1 : 0.07), 'fuel');
  }
  for (let i = 0; i < 9; i++)
    bar(
      -7.07,
      10.97 - i * 0.65,
      0.041,
      0.56,
      0.117,
      0,
      amber,
      (s, t) =>
        s.status === 'ready'
          ? s.pull > 0
            ? i / 9 < s.pull
              ? 1
              : 0.09
            : (((t * 6) % 9) - i + 9) % 9 < 1.85
              ? 1
              : 0.2
          : 0.13,
      'launch',
    );
  for (let i = 0; i < 4; i++)
    bar(5.48 + i * 0.28, 0.97 - i * 0.171, UPPER + 0.041, 0.096, 0.53, 0.44, purple, (s, t) =>
      s.selected || s.on[317] || s.ball.field === 4 ? ((t * 6 - i + 4) % 4 < 2.5 ? 1 : 0.32) : 0.46,
    );
  for (const o of data.models.filter((o) => o.kind === 1005)) {
    const [x, y] = o.circle;
    haze.setMatrixAt(g++, matrix(x, y, (o.field === 4 ? UPPER : 0) + 0.92, 3.55, 3.55, 1, 0, true));
  }
  haze.count = g;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  let waveStart = -10,
    wave = '';
  return (s, seconds, competition, objective, observeEvents) => {
    const events = observeEvents ? s.events : [];
    if (events.includes('promotion') || events.includes('complete')) {
      waveStart = seconds;
      wave = events.includes('promotion') ? 'promotion' : 'complete';
    }
    if (s.status === 'intro' || reduced.matches) waveStart = -10;
    const elapsed = seconds - waveStart,
      t = reduced.matches ? 0 : seconds;
    const effects = !competition && !reduced.matches;
    const danger = s.ball.visible && s.ball.y > 10.65 && Math.abs(s.ball.x) < 4 && s.ball.speed > 3;
    bulbs.forEach(({ id, slot, target, color: col, y }, i) => {
      const advance = contains(id, 44, 52) || contains(id, 144, 162);
      // In competition only objectiveLamp may add guidance to an engine lamp.
      const goal = !competition && contains(id, 101, 103) && s.mode === 1 && s.fuel && !s.selected;
      const standby = contains(id, 67, 69) || contains(id, 131, 133);
      const warning = danger && [1, 199, 200].includes(id);
      const chase =
        effects && wave === 'promotion' && elapsed < 1.8 && Math.abs((y + 14) / 29 - (elapsed % 1.05)) < 0.18;
      const orbit = effects && advance && elapsed < 1.4 && (i % 9) / 9 < elapsed;
      const active =
        s.on[id] ||
        (!competition && s.selected && s.fuel && contains(id, 54, 56)) ||
        (s.status === 'ready' && standby && id % 3 === Math.floor(t * 5) % 3);
      const idle = target === arrows ? 0 : 0.135;
      let strength =
        warning || chase || orbit
          ? 1
          : goal
            ? 0.8 + 0.2 * Math.cos(6 * t)
            : active
              ? 1
              : s.flashing[id]
                ? reduced.matches
                  ? 0.85
                  : 0.32
                : idle;
      if (competition) {
        const priority = objectiveLamp(s, objective, id);
        const skill = s.mode === 0 && (s.status === 'live' || s.status === 'ready') && standby;
        if (priority) strength = target === arrows ? 0 : 0.95;
        else if (warning || skill) strength *= 0.84;
        else strength *= active || s.flashing[id] ? 0.57 : 0.53;
      }
      if (warning) color.setHex(0xff3436);
      else if (orbit || chase) color.setHex(0xffe599);
      else color.copy(col);
      target.setColorAt(slot, color.multiplyScalar(strength));
      haze.setColorAt(i, color.multiplyScalar(strength > 0.4 ? (competition ? 0.104 : 0.63) : 0));
    });
    for (const { col, drive, mat, slot, kind } of strips) {
      let intensity = drive(s, competition && kind !== 'launch' ? 0 : t);
      if (competition) {
        if (kind === 'launch' && s.status === 'ready' && !s.pull) intensity = 0.32;
        else if (kind === 'fuel' && objective === 'fuel') intensity = Math.max(intensity, 0.53);
        else if (kind !== 'launch' || s.status !== 'ready') intensity *= 0.59;
      }
      mat.color.copy(col).multiplyScalar(intensity);
      haze.setColorAt(slot, color.copy(mat.color).multiplyScalar(intensity * (competition ? 0.078 : 0.46)));
    }
    s.bumpers.forEach((hit, i) =>
      haze.setColorAt(
        g - 7 + i,
        color
          .setHex(i < 4 ? 0xff805a : 0x9677ff)
          .multiplyScalar(hit && !reduced.matches ? (competition ? 0.14 : 0.57) : 0),
      ),
    );
    for (const o of [nodes, arrows, haze]) o.instanceColor.needsUpdate = true;
  };
}
