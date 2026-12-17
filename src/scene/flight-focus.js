import * as T from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { center, lampPoints } from '../flight-space.js';
import { objectiveLamp } from '../flight-focus.js';
import { arrowDirection } from './flight-lights.js';

// Two-tone inlays, not billboards: a bright shape and a dark keyline are both
// subject to normal scene depth. The open brackets leave the lamp itself visible.
function glyph(polygons, ink, grow) {
  const parts = [];
  for (const points of polygons) {
    const [x, y] = center(points);
    const shape = new T.Shape(points.map(([u, w]) => new T.Vector2(u, w)));
    shape.closePath();
    const face = new T.ShapeGeometry(shape);
    const edge = face.clone().translate(-x, -y, 0).scale(grow, grow, 1).translate(x, y, 0);
    face.translate(0, 0, 0.003);
    for (const [geometry, color] of [
      [edge, 0x100f20],
      [face, ink],
    ]) {
      const count = geometry.attributes.position.count;
      const rgb = new T.Color(color).toArray();
      geometry.setAttribute(
        'color',
        new T.Float32BufferAttribute(Array.from({ length: count }, () => rgb).flat(), 3),
      );
      parts.push(geometry);
    }
  }
  const geometry = mergeGeometries(parts);
  for (const part of parts) part.dispose();
  return geometry;
}

export function installObjectiveCues(parent, data) {
  const layer = new T.Group();
  layer.name = 'competition-cues';
  layer.visible = false;
  parent.add(layer);
  const matte = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  const bracket = [
    [0.09, 0.255],
    [0.307, 0.104],
    [0.307, -0.104],
    [0.09, -0.255],
    [0.09, -0.161],
    [0.223, -0.051],
    [0.223, 0.051],
    [0.09, 0.161],
  ];
  const chevron = [
    [-0.288, -0.158],
    [0, 0.023],
    [0.288, -0.158],
    [0.288, -0.021],
    [0, 0.201],
    [-0.288, -0.021],
  ];
  const instanced = (geometry, capacity, name) => {
    const batch = new T.InstancedMesh(geometry, matte, capacity);
    batch.name = name;
    batch.count = 0;
    batch.frustumCulled = false;
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
    layer.add(batch);
    return batch;
  };
  const pins = instanced(
    glyph([bracket, bracket.map(([x, y]) => [-x, y])], 0xffdc94, 1.29),
    3,
    'objective-pins',
  );
  const arrows = instanced(glyph([chevron], 0xffebc0, 1.21), 23, 'objective-chevrons');
  const bulbs = lampPoints(data).filter(
    (o) => o.id >= 300 || (o.id >= 54 && o.id <= 56) || (o.id >= 101 && o.id <= 103),
  );
  const [fx, fy] = center(data.models.find((o) => o.name === 'a_roll179').points),
    [nx, ny] = center(data.models.find((o) => o.name === 'a_roll180').points);
  const refuel = { x: fx - (nx - fx) * 0.49, y: fy - (ny - fy) * 0.49, h: 0 };
  const fuelAngle = Math.atan2(nx - fx, fy - ny);
  const stamp = new T.Object3D();
  const warm = new T.Color(0xffffff),
    fuel = new T.Color(0xa2ffd6);

  function mark(batch, i, { x, y, h }, angle, color) {
    // Pins straddle the physical inserts. Chevrons replace (rather than stack
    // with) the corresponding additive guide arrow on the same track.
    stamp.position.set(-x, h + (batch === pins ? 0.102 : 0.082), y);
    stamp.rotation.set(-Math.PI / 2, 0, angle);
    stamp.updateMatrix();
    batch.setMatrixAt(i, stamp.matrix);
    if (batch === arrows) batch.setColorAt(i, color);
  }

  let previous = '';
  const lit = [];
  return (s, objective) => {
    lit.length = 0;
    if (objective && objective !== 'fuel') {
      for (const p of bulbs) if (objectiveLamp(s, objective, p.id)) lit.push(p);
    }
    const key = objective + lit.map((p) => p.id).join(',');
    if (key === previous) return;
    previous = key;
    pins.count = arrows.count = 0;
    if (objective === 'fuel') mark(arrows, arrows.count++, refuel, fuelAngle, fuel);
    for (const p of lit) {
      if (objective === 'select') mark(pins, pins.count++, p, 0, warm);
      else mark(arrows, arrows.count++, p, arrowDirection(p.id), warm);
    }
    layer.visible = pins.count + arrows.count > 0;
    if (pins.count) pins.instanceMatrix.needsUpdate = true;
    if (arrows.count) {
      arrows.instanceMatrix.needsUpdate = true;
      arrows.instanceColor.needsUpdate = true;
    }
  };
}
