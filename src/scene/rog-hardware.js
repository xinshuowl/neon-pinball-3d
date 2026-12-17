import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const TAU = Math.PI * 2;
export const v = (x, z, h = 0) => new THREE.Vector3(-x, h, z);
export const steel = (color, metalness = 0.62, roughness = 0.31) =>
  new THREE.MeshStandardMaterial({ color, metalness, roughness });
export const paint = (color) => new THREE.MeshBasicMaterial({ color, toneMapped: false });
export function texture(canvas) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
export function glowMap() {
  const c = document.createElement('canvas');
  c.width = c.height = 96;
  const g = c.getContext('2d'),
    r = g.createRadialGradient(48, 48, 0, 48, 48, 48);
  for (const [offset, a] of [
    [0, 0.98],
    [0.15, 0.64],
    [0.33, 0.27],
    [0.6, 0.08],
    [1, 0],
  ])
    r.addColorStop(offset, `rgba(255,255,255,${a})`);
  g.fillStyle = r;
  g.fillRect(0, 0, 96, 96);
  return texture(c);
}
// Merge objects belonging to a rigid assembly without baking any moving part.
export function batch(root, skip = (o) => o.userData.rotor, shadows = true) {
  root.updateWorldMatrix(true, true);
  const inv = root.matrixWorld.clone().invert(),
    groups = new Map();
  function walk(o) {
    if (skip(o)) return;
    if (o.isMesh && !o.isInstancedMesh && !Array.isArray(o.material)) {
      if (!groups.has(o.material)) groups.set(o.material, []);
      groups.get(o.material).push(o);
    }
    o.children.forEach(walk);
  }
  walk(root);
  for (const [mat, list] of groups) {
    if (list.length < 2) continue;
    const parts = list.map((o) => {
      const a = o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone();
      if (!a.attributes.normal) a.computeVertexNormals();
      if (!a.attributes.uv)
        a.setAttribute(
          'uv',
          new THREE.Float32BufferAttribute(new Float32Array(a.attributes.position.count * 2), 2),
        );
      return a.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    });
    const merged = mergeGeometries(parts);
    if (merged) {
      list.forEach((o) => o.removeFromParent());
      const mesh = new THREE.Mesh(merged, mat);
      mesh.castShadow = mesh.receiveShadow = shadows && !mat.transparent;
      root.add(mesh);
    }
    parts.forEach((g) => g.dispose());
  }
}
export function kit(parent) {
  const mesh = (geo, mat, pt = new THREE.Vector3()) => {
    const o = new THREE.Mesh(geo, mat);
    o.position.copy(pt);
    parent.add(o);
    return o;
  };
  const box = (x, y, h, w, d, z, m) => mesh(new THREE.BoxGeometry(w, z, d), m, v(x, y, h));
  const cyl = (x, y, h, r, d, m, rt = r, n = 24) =>
    mesh(new THREE.CylinderGeometry(rt, r, d, n), m, v(x, y, h));
  function ring(x, y, h, r, t, m, n = 40) {
    const o = mesh(new THREE.TorusGeometry(r, t, 6, n), m, v(x, y, h));
    o.rotation.x = -Math.PI / 2;
    return o;
  }
  function rod(a, b, r, m, n = 8) {
    const axis = b.clone().sub(a);
    if (axis.length() < 0.0001) return;
    const o = mesh(new THREE.CylinderGeometry(r, r, axis.length(), n), m, a.clone().lerp(b, 0.5));
    o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), axis.normalize());
    return o;
  }
  function rail(pts, r, m, closed = false) {
    const path = pts
      .map((p) => v(...p))
      .filter((p, i, list) => !i || p.distanceToSquared(list[i - 1]) > 1e-8);
    if (path.length < 2) return;
    if (path.length === 2) return rod(path[0], path[1], r, m);
    // One continuous sweep instead of capped rods. Its spine still passes
    // through every DAT corner, so neither the join nor the bevel cuts a lane.
    const n = path.length,
      steps = 8,
      positions = [],
      index = [],
      normals = [];
    for (let j = 0; j < n; j++) {
      const pt = path[j],
        next = path[(j + 1) % n],
        prev = path[(j - 1 + n) % n];
      const a = pt.clone().sub(prev).normalize(),
        b = next.clone().sub(pt).normalize();
      const axis = !closed && j === 0 ? b : !closed && j === n - 1 ? a : a.clone().add(b).normalize();
      if (axis.lengthSq() < 0.1) axis.copy(b);
      const u = new THREE.Vector3(-axis.z, 0, axis.x).normalize();
      if (u.lengthSq() < 0.1) u.set(1, 0, 0);
      const t = axis.clone().cross(u).normalize();
      const bend = !closed && (j === 0 || j === n - 1) ? 1 : Math.min(1.62, 1 / Math.max(0.25, axis.dot(a)));
      for (let k = 0; k < steps; k++) {
        const phase = (k * TAU) / steps,
          cs = Math.cos(phase),
          sn = Math.sin(phase);
        const vtx = pt
          .clone()
          .addScaledVector(u, r * bend * cs)
          .addScaledVector(t, r * sn);
        positions.push(...vtx.toArray());
        normals.push(...u.clone().multiplyScalar(cs).addScaledVector(t, sn).toArray());
        if (j === n - 1 && !closed) continue;
        const start = j * steps,
          other = ((j + 1) % n) * steps,
          after = (k + 1) % steps;
        index.push(start + k, start + after, other + k, other + k, start + after, other + after);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setIndex(index);
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    return mesh(g, m);
  }
  function slab(points, h, depth, m, bevel = 0.015) {
    const shape = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(-x, -y)));
    shape.closePath();
    const o = mesh(
      new THREE.ExtrudeGeometry(shape, {
        depth,
        bevelEnabled: bevel > 0,
        bevelSize: bevel,
        bevelThickness: bevel,
        bevelSegments: 1,
      }),
      m,
      v(0, 0, h),
    );
    o.rotation.x = -Math.PI / 2;
    return o;
  }
  return { mesh, box, cyl, ring, rod, rail, slab };
}
// A repeating anodized grain map at physical scale, not UVs stretched to fit
// each screw or each face. Reuse the same texture across the whole cabinet.
let mill;
export function brushed(color, metalness = 0.83, roughness = 0.26) {
  if (!mill) {
    const n = 256,
      values = new Uint8Array(n * n * 4);
    let seed = 104;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let j = 0; j < n; j++) {
      const grain = rand() - 0.5,
        a = rand() * 6.28;
      for (let i = 0; i < n; i++) {
        const val = 0.6 + grain * 0.39 + 0.13 * Math.sin((i * TAU) / n + a) + (rand() - 0.5) * 0.18;
        const k = (j * n + i) * 4;
        values[k] = Math.round(val * 228);
        values[k + 1] = Math.round(188 + grain * 96 + rand() * 14);
        values[k + 2] = Math.round(rand() * 255);
        values[k + 3] = 255;
      }
    }
    mill = new THREE.DataTexture(values, n, n, THREE.RGBAFormat);
    mill.wrapS = mill.wrapT = THREE.RepeatWrapping;
    mill.generateMipmaps = true;
    mill.minFilter = THREE.LinearMipmapLinearFilter;
    mill.magFilter = THREE.LinearFilter;
    mill.needsUpdate = true;
  }
  const m = steel(color, metalness, roughness);
  m.name = 'brushed-alloy';
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uFinish = { value: mill };
    shader.vertexShader =
      'varying vec3 vMill;\n' +
      shader.vertexShader.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
      vMill=position;`,
      );
    shader.fragmentShader =
      'uniform sampler2D uFinish; varying vec3 vMill;\n' +
      shader.fragmentShader.replace(
        '#include <roughnessmap_fragment>',
        `#include <roughnessmap_fragment>
      vec3 detail=texture2D(uFinish,vec2(vMill.x+vMill.z, vMill.z+.76*vMill.y+vMill.x*.062)*vec2(.32,.193)).rgb;
      roughnessFactor=clamp(roughnessFactor*(.48+.83*detail.g),.08,.82);
      diffuseColor.rgb*=.71+.51*detail.r;`,
      );
  };
  return m;
}

export function buildFrame(parent, logo) {
  const frame = new THREE.Group();
  parent.add(frame);
  const { box, cyl, mesh, slab } = kit(frame);
  const casing = brushed(0x132334, 0.59, 0.38),
    edges = brushed(0x7f91a7, 0.86, 0.265),
    core = steel(0x020610, 0.3),
    nickel = steel(0xe2ebee, 0.94, 0.16);
  const amber = paint(0xff9d44),
    ice = paint(0x87e4ff),
    pink = paint(0xff436a),
    red = steel(0x9e161c, 0.3);
  box(0, 0.5, -0.81, 16.9, 29.55, 1.54, casing);
  box(0, -14.15, 0.06, 16.75, 0.44, 0.65, edges);
  box(0, -14.12, 0.42, 15.45, 0.33, 0.12, core);
  for (let i = -22; i <= 22; i++)
    box(i * 0.322, -14.1, 0.495, 0.21, 0.14, 0.03, Math.abs(i) % 5 ? edges : ice);
  for (const side of [-1, 1]) {
    const x = 8.18 * side,
      neon = side === 1 ? pink : ice;
    box(x, 0.47, 0.06, 0.66, 29.4, 0.79, core);
    box(x, 0.48, 0.39, 0.61, 29.52, 0.13, edges);
    box(side * 7.933, 0.48, 0.486, 0.074, 29.5, 0.041, nickel);
    box(side * 8.41, 0.48, 0.51, 0.07, 29.5, 0.1, casing);
    box(x, 0.49, 0.47, 0.31, 29.55, 0.085, casing);
    box(x, 0.49, 0.52, 0.096, 28.8, 0.018, neon);
    for (let j = 0; j < 10; j++) {
      const z = -13.15 + 3 * j;
      box(x, z, 0.57, 0.67, 0.77, 0.11, edges);
      box(x, z, 0.632, 0.58, 0.71, 0.035, casing);
      cyl(x, z, 0.68, 0.127, 0.066, nickel, 0.105, 8);
      box(x, z, 0.721, 0.155, 0.045, 0.014, core).rotation.y = 0.8;
      for (const s of [-1, 1]) box(x, z + s * 0.32, 0.668, 0.33, 0.045, 0.06, neon);
    }
    for (let j = 0; j < 9; j++)
      box(x + side * 0.07, 9.22 + j * 0.22, 0.56, 0.36, 0.1, 0.078, j % 3 === 1 ? amber : core).rotation.y =
        side * 0.59;
    // Real apron and drain opening. The playfield extends to y=14.4, not
    // the last visible scanline of the 2D window.
    const edge = [
      [0.82, 14.98],
      [0.82, 14.32],
      [3.65, 12.51],
      [6.24, 12.5],
      [6.52, 13.05],
      ...(side < 0
        ? [
            [6.52, 14.62],
            [7.85, 14.62],
          ]
        : [[7.85, 13.05]]),
      [7.85, 14.98],
    ].map(([u, z]) => [u * side, z]);
    slab(edge, 0.03, 0.49, edges, 0.048);
    slab(edge, 0.53, 0.027, casing);
    for (let j = 0; j < 5; j++)
      box(side * (2.56 + j * 0.31), 14.1, 0.582, 0.18, 0.64, 0.028, j === 0 ? amber : edges).rotation.y =
        -side * 0.52;
    box(side * (side < 0 ? 5.37 : 6.3), 14.14, 0.59, side < 0 ? 1.98 : 2.61, 0.51, 0.065, core);
    for (let j = 0; j < (side < 0 ? 8 : 10); j++)
      box(side * ((side < 0 ? 4.55 : 5.2) + j * 0.24), 14.13, 0.635, 0.077, 0.43, 0.04, edges).rotation.y =
        -side * 0.23;
  }
  box(0, 14.03, 0.018, 2.1, 1.8, 0.026, core);
  mesh(new RoundedBoxGeometry(16.83, 0.441, 0.367, 2, 0.09), edges, v(0, 15.14, 0.192));
  box(0, 15.316, 0.047, 16.23, 0.067, 0.131, casing);
  box(0, 15.362, -0.146, 16.2, 0.087, 0.109, core);
  box(0, 15.298, -0.33, 15.35, 0.111, 0.19, edges);
  // The narrow face has a brushed keeper plate with captive bolts and vents.
  box(0, 15.351, -0.612, 3.08, 0.154, 0.381, casing);
  box(0, 15.431, -0.618, 2.66, 0.04, 0.23, core);
  box(0, 15.454, -0.617, 1.61, 0.025, 0.031, amber);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 8; j++) {
      const x = side * (5.29 + j * 0.27);
      box(x, 15.324, -0.635, 0.172, 0.073, 0.214, edges).rotation.z = side * 0.39;
      box(x, 15.367, -0.633, 0.095, 0.017, 0.147, core).rotation.z = side * 0.39;
    }
    for (const x of [1.325, 7.99]) {
      cyl(side * x, 15.385, -0.613, 0.106, 0.061, nickel, 0.087, 10).rotation.x = Math.PI / 2;
      box(side * x, 15.422, -0.613, 0.123, 0.013, 0.025, core).rotation.z = side * 0.57;
    }
  }
  box(0, 14.912, 0.216, 16.65, 0.319, 0.443, edges);
  box(0, 14.9, 0.454, 14.35, 0.21, 0.05, core);
  box(0, 14.9, 0.486, 5.8, 0.04, 0.026, amber);
  const m = paint(0xffffff);
  m.map = logo;
  m.transparent = true;
  mesh(new THREE.PlaneGeometry(2.6, 0.89), m, v(-4.46, 13.37, 0.61)).rotation.x = -Math.PI / 2;
  const plate = document.createElement('canvas');
  plate.width = 576;
  plate.height = 148;
  const ctx = plate.getContext('2d');
  ctx.textAlign = 'center';
  ctx.fillStyle = '#dce7ee';
  ctx.font = 'italic 900 92px Arial';
  ctx.fillText('ORBIT / 03', 288, 111);
  const emblem = paint(0xffffff);
  emblem.map = texture(plate);
  emblem.transparent = true;
  mesh(new THREE.PlaneGeometry(2.8, 0.69), emblem, v(4.47, 13.36, 0.61)).rotation.x = -Math.PI / 2;
  box(-7.05, 14.74, 0.36, 1.06, 0.134, 0.22, red);
  batch(frame);
  return (competition) => {
    pink.color.setHex(0xff436a).multiplyScalar(competition ? 0.36 : 1);
    ice.color.setHex(0x87e4ff).multiplyScalar(competition ? 0.38 : 1);
    amber.color.setHex(0xff9d44).multiplyScalar(competition ? 0.62 : 1);
    nickel.roughness = competition ? 0.255 : 0.16;
  };
}
