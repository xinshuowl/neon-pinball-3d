import * as THREE from 'three';

// Raised visual hardware. Physics remains on the underlying X/Z playfield.
export function addPlayfieldDetails({ scene, table }) {
  const root = new THREE.Group();
  root.name = 'layered playfield mechanisms';
  (table || scene).add(root);
  const mat = {
    ink: new THREE.MeshStandardMaterial({ color: 0x080c18, metalness: .78, roughness: .3 }),
    gunmetal: new THREE.MeshStandardMaterial({ color: 0x202b42, metalness: .94, roughness: .27 }),
    titanium: new THREE.MeshStandardMaterial({ color: 0x708dab, metalness: 1, roughness: .18 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xb8d6ef, metalness: 1, roughness: .11 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x4976a8, metalness: .28, roughness: .12, transparent: true, opacity: .42, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1 }),
    guard: new THREE.MeshPhysicalMaterial({ color: 0x4594e7, metalness: .26, roughness: .1, transparent: true, opacity: .28, depthWrite: false, side: THREE.DoubleSide, clearcoat: 1 }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x5ce9ff, toneMapped: false }),
    blue: new THREE.MeshBasicMaterial({ color: 0x2877ff, toneMapped: false }),
    pink: new THREE.MeshBasicMaterial({ color: 0xff4bda, toneMapped: false }),
    red: new THREE.MeshBasicMaterial({ color: 0xff315f, toneMapped: false }),
    dimBlue: new THREE.MeshBasicMaterial({ color: 0x2877ff, transparent: true, opacity: .42, depthWrite: false, toneMapped: false }),
    dimPink: new THREE.MeshBasicMaterial({ color: 0xff4bda, transparent: true, opacity: .42, depthWrite: false, toneMapped: false }),
  };
  const pulse = [];
  const targetLightObjects = [];
  const v = (x, y, z) => new THREE.Vector3(x, y, z);
  function mesh(geometry, material, x = 0, y = 0, z = 0) {
    const obj = new THREE.Mesh(geometry, material);
    obj.position.set(x, y, z); root.add(obj); return obj;
  }
  const box = (w, h, d, x, y, z, material) => mesh(new THREE.BoxGeometry(w, h, d), material, x, y, z);
  const cyl = (r, h, x, y, z, material, sides = 16) => mesh(new THREE.CylinderGeometry(r, r, h, sides), material, x, y, z);
  function ring(r, tube, x, y, z, material) {
    const obj = mesh(new THREE.TorusGeometry(r, tube, 6, 40), material, x, y, z);
    obj.rotation.x = Math.PI / 2; return obj;
  }
  function line(points, radius, material) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => v(...p)), false, 'catmullrom', .25);
    return mesh(new THREE.TubeGeometry(curve, Math.max(28, points.length * 13), radius, 7, false), material);
  }
  function bar(x1, z1, x2, z2, y, width, material) {
    const m = box(Math.hypot(x2 - x1, z2 - z1), width, width, (x1 + x2) / 2, y, (z1 + z2) / 2, material);
    m.rotation.y = -Math.atan2(z2 - z1, x2 - x1); return m;
  }
  function plate(points, y, depth, material) {
    const shape = new THREE.Shape();
    points.forEach(([x, z], i) => i ? shape.lineTo(x, -z) : shape.moveTo(x, -z));
    shape.closePath();
    const m = mesh(new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 }), material, 0, y, 0);
    m.rotation.x = -Math.PI / 2; return m;
  }
  function ribbon(samples, width, yOffset, material) {
    const positions = [], indices = [];
    samples.forEach((p, i) => {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
      const ox = -dz / n * width / 2, oz = dx / n * width / 2;
      positions.push(p.x - ox, p.y + yOffset, p.z - oz, p.x + ox, p.y + yOffset, p.z + oz);
      if (i) { const j = i * 2; indices.push(j - 2, j - 1, j, j - 1, j + 1, j); }
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices); g.computeVertexNormals();
    return mesh(g, material);
  }
  function ramp(points, width, accent) {
    const curve = new THREE.CatmullRomCurve3(points.map(p => v(...p)), false, 'catmullrom', .25);
    const samples = curve.getPoints(64);
    ribbon(samples, width, -.045, mat.gunmetal);
    ribbon(samples, width - .08, -.017, mat.glass);
    const edges = [-1, 1].map(side => samples.map((p, i) => {
      const a = samples[Math.max(0, i - 1)], b = samples[Math.min(samples.length - 1, i + 1)];
      const dx = b.x - a.x, dz = b.z - a.z, n = Math.hypot(dx, dz) || 1;
      return [p.x - side * dz / n * width / 2, p.y, p.z + side * dx / n * width / 2];
    }));
    edges.forEach(edge => {
      line(edge, .034, mat.chrome);
      line(edge.map(([x, y, z]) => [x, y + .15, z]), .018, accent);
      const positions = [], indices = [];
      edge.forEach(([x, y, z], i) => {
        positions.push(x, y, z, x, y + .15, z);
        if (i) { const j = i * 2; indices.push(j - 2, j - 1, j, j - 1, j + 1, j); }
      });
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
      g.setIndex(indices); g.computeVertexNormals(); mesh(g, mat.guard);
    });
    for (const t of [.12, .48, .83]) {
      const p = curve.getPoint(t), h = p.y - .13;
      cyl(.073, .08, p.x, .1, p.z, mat.titanium, 12);
      cyl(.032, h, p.x, .12 + h / 2, p.z, mat.gunmetal, 10);
      cyl(.056, .06, p.x, p.y - .07, p.z, mat.chrome, 12);
      ring(.09, .012, p.x, .15, p.z, accent);
    }
    for (let i = 4; i < 61; i += 6) {
      const a = edges[0][i], b = edges[1][i];
      line([[a[0], a[1] - .055, a[2]], [b[0], b[1] - .055, b[2]]], .012, mat.titanium);
    }
  }

  // Mirrored rising orbit ramps remain outside the three physical bumpers.
  for (const side of [-1, 1]) {
    const rampPoints = Array.from({ length: 13 }, (_, index) => {
      const t = index / 12, u = 1 - t;
      const x = side * (u ** 3 * 2.7 + 3 * u * u * t * 3.1 + 3 * u * t * t * 3.15 + t ** 3 * 1.36);
      const z = u ** 3 * 1.4 + 3 * u * u * t * -2.1 + 3 * u * t * t * -7.25 + t ** 3 * -6.15;
      return [x, .09 + 1.43 * Math.sin(Math.PI * t) ** 2, z];
    });
    ramp(rampPoints, .39, side < 0 ? mat.pink : mat.cyan);
    plate([[side * 3.16, -5.95], [side * 3.47, -5.55], [side * 3.47, -2.85], [side * 3.18, -3.26]], .1, .12, mat.ink);
    for (let i = 0; i < 6; i++) {
      const z = -5.45 + i * .43;
      bar(side * 3.17, z, side * 3.4, z - .18, .28, .035, i % 2 ? mat.titanium : side < 0 ? mat.pink : mat.blue);
    }
    line([[side * 2.37, .37, .22], [side * 2.54, .49, -1.48], [side * 2.44, .78, -3.1], [side * 2.09, 1.05, -4.83]], .021, mat.chrome);
    line([[side * 2.47, .37, .22], [side * 2.64, .49, -1.48], [side * 2.54, .78, -3.1], [side * 2.19, 1.05, -4.83]], .012, side < 0 ? mat.blue : mat.pink);
  }

  // Suspended wireforms cross the central playfield without hiding the ball.
  const crossings = [
    [[-2.5, 1.43, -5.6], [-1.5, 1.34, -4.94], [-.26, 1.22, -4.42], [1.07, 1.08, -3.55], [2.47, .7, -1.65]],
  ];
  crossings.forEach((points, i) => {
    const accent = i ? mat.pink : mat.cyan;
    for (const offset of [-.075, .075]) {
      line(points.map(([x, y, z]) => [x + offset, y, z]), .017, mat.chrome);
      line(points.map(([x, y, z]) => [x + offset, y - .055, z]), .008, accent);
    }
    const curve = new THREE.CatmullRomCurve3(points.map(p => v(...p)));
    for (let j = 1; j <= 10; j++) {
      const p = curve.getPoint(j / 11);
      bar(p.x - .075, p.z, p.x + .075, p.z, p.y, .017, mat.titanium);
    }
  });

  // Four tall, tilted memory-blade structures frame the rear bumper array.
  // Separate bevels, inset faces, fine stripes and edge lighting are visible
  // from both the normal camera and the overhead inspection view.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const fin = new THREE.Group();
      fin.name = 'armored memory fin';
      fin.position.set(side * (1.03 + i * .53), .16, -3.27 - i * .23);
      fin.rotation.set(-.61, side * -.13, side * .09);
      root.add(fin);
      const outline = new THREE.Shape();
      outline.moveTo(-.16, 0); outline.lineTo(.16, 0);
      outline.lineTo(.18, 1.49); outline.lineTo(.08, 1.75);
      outline.lineTo(-.13, 1.7); outline.lineTo(-.19, 1.55); outline.closePath();
      const armor = new THREE.Mesh(new THREE.ExtrudeGeometry(outline, {
        depth: .17, bevelEnabled: true, bevelSegments: 1,
        bevelSize: .035, bevelThickness: .028, steps: 1,
      }), mat.gunmetal);
      armor.castShadow = true;
      fin.add(armor);
      const face = new THREE.Shape();
      face.moveTo(-.102, .25); face.lineTo(.105, .25);
      face.lineTo(.105, 1.48); face.lineTo(.04, 1.59);
      face.lineTo(-.102, 1.55); face.closePath();
      const inset = new THREE.Mesh(new THREE.ShapeGeometry(face), mat.ink);
      inset.position.z = .203;
      fin.add(inset);
      const edge = line([[-.16, .14, .204], [-.16, 1.52, .204], [-.1, 1.66, .204]], .016, i ? mat.blue : mat.pink);
      fin.add(edge);
      const edge2 = line([[.16, .13, .204], [.16, 1.48, .204], [.08, 1.69, .204]], .01, mat.titanium);
      fin.add(edge2);
      for (let j = 0; j < 9; j++) {
        const y = .35 + j * .126;
        fin.add(line([[-.085, y + .065, .207], [.085, y, .207]], .011, j % 3 ? mat.pink : mat.dimPink));
      }
      const cap = new THREE.Mesh(new THREE.BoxGeometry(.22, .065, .245), mat.ink);
      cap.position.set(0, .15, .08);
      fin.add(cap);
      for (let j = 0; j < 4; j++) {
        const contact = new THREE.Mesh(new THREE.BoxGeometry(.028, .065, .012), mat.titanium);
        contact.position.set(-.067 + j * .045, .1, .215);
        fin.add(contact);
      }
    }
  }

  // A thick braided coolant loop is a signature silhouette of the reference.
  // Frenet frames keep both diagonal weave directions wrapped around the tube.
  const coolantCurve = new THREE.CatmullRomCurve3([
    v(3.05, .57, -4.45), v(2.71, 1.35, -4.26), v(2.14, 1.7, -3.64),
    v(1.56, 1.51, -2.57), v(1.11, .91, -1.55), v(.93, .43, -.82),
  ], false, 'catmullrom', .3);
  mesh(new THREE.TubeGeometry(coolantCurve, 100, .123, 12, false), mat.ink);
  const braid = new THREE.MeshStandardMaterial({ color: 0x52708e, metalness: .7, roughness: .51 });
  const braidDark = new THREE.MeshStandardMaterial({ color: 0x192c47, metalness: .76, roughness: .43 });
  const frames = coolantCurve.computeFrenetFrames(300, false);
  for (const direction of [-1, 1]) {
    for (let strand = 0; strand < 5; strand++) {
      const points = [];
      for (let j = 0; j <= 300; j++) {
        const t = j / 300, angle = t * Math.PI * 2 * 29 * direction + strand * Math.PI * 2 / 5;
        const p = coolantCurve.getPointAt(t);
        p.addScaledVector(frames.normals[j], Math.cos(angle) * .128);
        p.addScaledVector(frames.binormals[j], Math.sin(angle) * .128);
        points.push(p);
      }
      const spiral = new THREE.CatmullRomCurve3(points);
      mesh(new THREE.TubeGeometry(spiral, 300, .006, 4, false), strand % 2 ? braid : braidDark);
    }
  }
  for (const t of [0, 1]) {
    const p = coolantCurve.getPoint(t);
    const collar = mesh(new THREE.CylinderGeometry(.169, .169, .18, 12), mat.gunmetal, p.x, p.y, p.z);
    collar.quaternion.setFromUnitVectors(v(0, 1, 0), coolantCurve.getTangent(t).normalize());
    const rim = mesh(new THREE.TorusGeometry(.17, .013, 6, 28), t ? mat.pink : mat.blue, p.x, p.y, p.z);
    rim.quaternion.setFromUnitVectors(v(0, 0, 1), coolantCurve.getTangent(t).normalize());
  }

  // Machined six-sided power core behind the pop bumpers.
  const core = [[-.77, -5.18], [-.42, -5.75], [.42, -5.75], [.77, -5.18], [.42, -4.62], [-.42, -4.62]];
  const inset = core.map(([x, z]) => [x * .83, -5.18 + (z + 5.18) * .83]);
  plate(core, .065, .13, mat.ink);
  plate(inset, .204, .036, mat.gunmetal);
  for (let i = 0; i < core.length; i++) {
    const a = core[i], b = core[(i + 1) % core.length];
    bar(a[0], a[1], b[0], b[1], .255, .029, i % 2 ? mat.red : mat.titanium);
  }
  cyl(.43, .08, 0, .3, -5.18, mat.titanium, 32);
  cyl(.36, .08, 0, .35, -5.18, mat.ink, 32);
  const coreRing = ring(.315, .027, 0, .4, -5.18, mat.red);
  ring(.19, .012, 0, .41, -5.18, mat.pink);
  cyl(.1, .055, 0, .42, -5.18, mat.chrome);
  pulse.push({ object: coreRing, phase: 0, rate: 2.6, amount: .065 });
  for (const side of [-1, 1]) {
    bar(side * .65, -5.08, side * 1.1, -4.45, .16, .095, mat.gunmetal);
    bar(side * .69, -5.14, side * 1.15, -4.5, .22, .022, side < 0 ? mat.pink : mat.blue);
    plate([[side * .85, -5.65], [side * 1.42, -5.42], [side * 1.79, -5.55], [side * 1.16, -5.86]], .055, .08, mat.gunmetal);
    for (let j = 0; j < 3; j++) box(.15, .025, .035, side * (1.13 + j * .16), .15, -5.62, j === 1 ? mat.red : mat.titanium);
  }

  // Faceted slingshot casings follow the actual simulated contact lines.
  for (const side of [-1, 1]) {
    plate([[side * 2.9, 2.49], [side * 2.93, 3.54], [side * 1.73, 4.46], [side * 1.48, 4.08], [side * 2.59, 2.62]], .045, .18, mat.gunmetal);
    plate([[side * 2.74, 2.73], [side * 2.76, 3.45], [side * 1.79, 4.18], [side * 1.72, 4.04]], .226, .028, mat.ink);
    line([[side * 2.72, .29, 2.73], [side * 2.66, .29, 3.35], [side * 1.73, .29, 4.13]], .022, side < 0 ? mat.pink : mat.cyan);
    line([[side * 2.72, .3, 2.73], [side * 2.66, .3, 3.35], [side * 1.73, .3, 4.13]], .06, side < 0 ? mat.dimPink : mat.dimBlue);
    for (let i = 0; i < 5; i++) {
      const fin = box(.18, .045, .055, side * (2.35 - i * .12), .27, 3.57 + i * .12, i % 2 ? mat.titanium : side < 0 ? mat.pink : mat.blue);
      fin.rotation.y = side * -.6;
    }
    cyl(.14, .17, side * 1.72, .17, 4.11, mat.titanium, 12);
    ring(.12, .016, side * 1.72, .27, 4.11, side < 0 ? mat.pink : mat.cyan);
  }

  // Raised mid-field switches, angular corner vanes and PCB-style etching.
  for (const side of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = side * (.9 + i * .55), z = -.62 - i * .18;
      plate([[x - .17, z - .12], [x + .12, z - .12], [x + .2, z], [x + .12, z + .15], [x - .17, z + .15]], .05, .075, mat.ink);
      const targetLight = box(.26, .035, .055, x, .15, z - .075, (i === 1 ? mat.red : side < 0 ? mat.pink : mat.blue).clone());
      targetLight.userData = { x, z, side, index: targetLightObjects.length, baseColor: targetLight.material.color.getHex() };
      targetLightObjects.push(targetLight);
      box(.27, .02, .015, x, .13, z + .09, mat.chrome);
    }
    plate([[side * 2.92, -6.4], [side * 3.25, -6.18], [side * 3.3, -5.2], [side * 2.86, -5.63]], .17, .08, mat.gunmetal);
    bar(side * 2.93, -6.25, side * 3.11, -5.6, .27, .03, side < 0 ? mat.pink : mat.cyan);
    for (let j = 0; j < 5; j++) box(.045, .015, .1, side * 3.2, .27, -6.05 + j * .16, j % 2 ? mat.blue : mat.pink);
    line([[side * .68, .055, .42], [side * 1.14, .055, .92], [side * 1.16, .055, 1.52], [side * 1.76, .055, 2.02]], .011, mat.dimBlue);
    line([[side * .43, .055, 1.08], [side * .7, .055, 1.6], [side * .7, .055, 2.05]], .012, mat.dimPink);
    for (let j = 0; j < 5; j++) {
      const dot = cyl(.027, .012, side * (.72 + j * .28), .075, 1.25 + j * .14, j % 3 ? mat.blue : mat.cyan, 8);
      if (j === 0) pulse.push({ object: dot, phase: side, rate: 3.7, amount: .2 });
    }
  }

  // Dense but inexpensive instanced fasteners along the metal perimeter.
  const bolts = [];
  for (const side of [-1, 1]) {
    for (let i = 0; i < 27; i++) bolts.push([side * 3.57, .14, -6.8 + i * .51]);
    for (const z of [-6.55, -5.08, -2.56, -.52, 1.22, 3.52, 5.1, 6.9]) bolts.push([side * 2.79, .17, z]);
    for (const z of [2.55, 3.1, 3.65, 4.08]) bolts.push([side * 2.91, .26, z]);
  }
  for (let i = 0; i < 10; i++) bolts.push([-2.7 + i * .6, .14, -7.35]);
  const screws = new THREE.InstancedMesh(new THREE.CylinderGeometry(.034, .034, .015, 8), mat.chrome, bolts.length);
  const dummy = new THREE.Object3D();
  bolts.forEach(([x, y, z], i) => {
    dummy.position.set(x, y, z); dummy.rotation.y = i * 2.399;
    dummy.updateMatrix(); screws.setMatrixAt(i, dummy.matrix);
  });
  screws.instanceMatrix.needsUpdate = true;
  root.add(screws);

  return {
    root,
    targetLightObjects,
    update(t = 0) {
      for (const item of pulse) {
        const scale = 1 + item.amount * Math.sin(t * item.rate + item.phase);
        item.object.scale.set(scale, 1, scale);
      }
    },
  };
}
