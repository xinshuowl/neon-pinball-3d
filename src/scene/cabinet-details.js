import * as THREE from 'three';

export function addCabinetDetails({ scene, table }) {
  const TAU = Math.PI * 2;
  const M = {
    shell: new THREE.MeshPhysicalMaterial({ color: 0x090d1b, metalness: 0.79, roughness: 0.27, clearcoat: 0.55 }),
    graphite: new THREE.MeshPhysicalMaterial({ color: 0x182337, metalness: 0.86, roughness: 0.29, clearcoat: 0.38 }),
    steel: new THREE.MeshStandardMaterial({ color: 0x34435b, metalness: 0.92, roughness: 0.23 }),
    bevel: new THREE.MeshStandardMaterial({ color: 0x7191b5, metalness: 0.98, roughness: 0.18 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xb6d4e9, metalness: 1, roughness: 0.14 }),
    rubber: new THREE.MeshStandardMaterial({ color: 0x050812, roughness: 0.76 }),
    red: new THREE.MeshPhysicalMaterial({ color: 0x9d153a, metalness: 0.27, roughness: 0.32, clearcoat: 0.8 }),
    glass: new THREE.MeshPhysicalMaterial({ color: 0x152b48, metalness: 0.39, roughness: 0.14, clearcoat: 1 }),
    blue: new THREE.MeshBasicMaterial({ color: 0x257cff, toneMapped: false }),
    cyan: new THREE.MeshBasicMaterial({ color: 0x8ae9ff, toneMapped: false }),
    pink: new THREE.MeshBasicMaterial({ color: 0xff41cc, toneMapped: false }),
  };
  function mesh(geo, material, x, y, z, parent = table) {
    const o = new THREE.Mesh(geo, material);
    o.position.set(x, y, z); parent.add(o); return o;
  }
  const box = (w, h, d, x, y, z, m, p = table) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, p);
  const cyl = (r, r2, h, x, y, z, m, n = 24, p = table) => mesh(new THREE.CylinderGeometry(r, r2, h, n), m, x, y, z, p);
  const ring = (r, t, x, y, z, m, p = table) => mesh(new THREE.TorusGeometry(r, t, 8, 48), m, x, y, z, p);
  function wire(points, radius, material, parent = table) {
    const curve = new THREE.CatmullRomCurve3(points.map(v => new THREE.Vector3(...v)));
    return mesh(new THREE.TubeGeometry(curve, Math.max(18, points.length * 9), radius, 6), material, 0, 0, 0, parent);
  }
  function screw(x, y, z, parent = table) {
    cyl(0.06, 0.06, 0.022, x, y, z, M.chrome, 10, parent);
    box(0.065, 0.004, 0.012, x, y + 0.014, z, M.shell, parent).rotation.y = 0.35;
  }

  // Raised, beveled cabinet rails and their retaining brackets.
  for (const side of [-1, 1]) {
    box(0.25, 0.41, 15.7, side * 4.55, 0.07, -0.26, M.shell);
    box(0.11, 0.09, 15.2, side * 4.51, 0.31, -0.25, M.bevel);
    box(0.035, 0.033, 14.6, side * 4.49, 0.38, -0.34, side < 0 ? M.pink : M.blue);
    box(0.08, 0.22, 15.1, side * 4.73, -0.17, -0.3, M.graphite);
    for (let i = 0; i < 10; i++) {
      const z = -7.15 + i * 1.48;
      box(0.37, 0.22, 0.16, side * 4.54, 0.25, z, M.steel).rotation.y = side * 0.2;
      box(0.27, 0.026, 0.042, side * 4.54, 0.38, z, i % 3 ? M.cyan : M.pink);
      screw(side * 4.54, 0.39, z + 0.14);
    }
    for (let i = 0; i < 7; i++) {
      box(0.37, 0.07, 0.1, side * 4.55, 0.21, 2.3 + i * 0.42, M.bevel).rotation.y = side * -0.32;
    }
  }

  // Angular backbox shoulders, trim, bolts and LED cornice.
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape();
    shape.moveTo(side * 2.97, 0.76);
    shape.lineTo(side * 4.22, 0.77);
    shape.lineTo(side * 4.53, 1.08);
    shape.lineTo(side * 4.22, 1.56);
    shape.lineTo(side * 3.64, 2.24);
    shape.lineTo(side * 3.05, 2.25);
    shape.closePath();
    const plate = mesh(new THREE.ExtrudeGeometry(shape, {
      depth: 0.34, bevelEnabled: true, bevelThickness: 0.055,
      bevelSize: 0.055, bevelSegments: 2,
    }), M.shell, 0, 0, -8.52);
    plate.castShadow = true;
    wire([[side * 3.19, 2.24, -8.11], [side * 3.64, 2.18, -8.11],
      [side * 4.02, 1.53, -8.11], [side * 4.36, 1.11, -8.11]], 0.032, M.bevel);
    wire([[side * 3.27, 2.11, -8.08], [side * 3.61, 2.05, -8.08],
      [side * 3.86, 1.66, -8.08]], 0.015, side < 0 ? M.pink : M.cyan);
    for (let i = 0; i < 5; i++) {
      box(0.31, 0.028, 0.035, side * (3.26 + i * 0.15), 1.13 + i * 0.11,
        -8.08, i === 2 ? M.pink : M.blue).rotation.z = side * -0.48;
    }
    for (const y of [0.93, 1.83]) {
      cyl(0.069, 0.069, 0.035, side * 3.53, y, -8.05, M.chrome, 10).rotation.x = Math.PI / 2;
    }
  }
  box(7.62, 0.27, 0.48, 0, 2.36, -8.38, M.shell).castShadow = true;
  box(6.82, 0.046, 0.08, 0, 2.30, -8.08, M.cyan);
  box(7.47, 0.052, 0.07, 0, 2.50, -8.18, M.bevel);
  for (let i = -8; i <= 8; i++) {
    box(0.2, 0.035, 0.045, i * 0.38, 2.49, -8.125, Math.abs(i) % 4 ? M.blue : M.pink);
  }

  // Cantilevered side shelves visibly carry the two rear props.
  for (const side of [-1, 1]) {
    box(1.48, 1.1, 1.62, side * 5.24, 0.05, -7.65, M.shell).castShadow = true;
    box(1.52, 0.075, 1.65, side * 5.24, 0.60, -7.65, M.bevel);
    box(1.34, 0.025, 1.45, side * 5.24, 0.65, -7.65, M.graphite);
    box(0.07, 0.42, 1.32, side * 5.98, 0.03, -7.65, side < 0 ? M.pink : M.blue);
    box(0.62, 0.17, 1.39, side * 4.4, 0.11, -7.65, M.steel);
  }

  // Outside speaker banks with actual seven-blade fan rotors.
  const fanRotors = [];
  const bladeShape = new THREE.Shape();
  bladeShape.moveTo(0.04, 0.06);
  bladeShape.bezierCurveTo(0.27, 0.09, 0.31, 0.27, 0.15, 0.39);
  bladeShape.bezierCurveTo(0.04, 0.31, -0.02, 0.20, 0.04, 0.06);
  const bladeGeo = new THREE.ShapeGeometry(bladeShape, 8);
  const bladeMat = new THREE.MeshPhysicalMaterial({ color: 0x829cc1, metalness: 0.65,
    roughness: 0.31, side: THREE.DoubleSide, transparent: true, opacity: 0.9, clearcoat: 0.65 });
  for (const side of [-1, 1]) {
    const bank = new THREE.Group();
    bank.position.set(side * 4.85, 0.78, -4.12);
    bank.rotation.y = -side * 0.05;
    table.add(bank);
    for (const x of [-0.68, 0.68]) {
      box(0.12, 1.44, 4.55, x, 0, 0, M.shell, bank);
      box(0.032, 1.24, 4.30, x * 1.045, 0, 0, M.bevel, bank);
    }
    for (const y of [-0.68, 0.68]) {
      for (const z of [-2.18, -0.72, 0.72, 2.18]) {
        box(1.44, 0.12, 0.11, 0, y, z, M.shell, bank);
      }
    }
    for (let i = 0; i < 3; i++) {
      const fan = new THREE.Group();
      fan.position.set(0, 0, -1.43 + i * 1.43);
      fan.rotation.y=-side*1.05;fan.rotation.x=-.18;
      bank.add(fan);
      box(1.21, 1.18, 0.11, 0, 0, 0, M.shell, fan);
      box(1.08, 1.08, 0.014, 0, 0, 0.067, M.rubber, fan);
      for(const offset of [-.24,0,.24]) { const guard=box(.025,.84,.022,offset,0,.23,M.graphite,fan);guard.rotation.z=-.52; }
      ring(0.49, 0.032, 0, 0, 0.09, M.bevel, fan);
      ring(0.44, 0.045, 0, 0, 0.11, i === 1 ? M.pink : M.blue, fan);
      ring(0.345, 0.009, 0, 0, 0.125, M.cyan, fan);
      const rotor = new THREE.Group();
      rotor.userData.rotor=true; rotor.position.z = 0.145; fan.add(rotor);
      for (let j = 0; j < 7; j++) {
        mesh(bladeGeo, bladeMat, 0, 0, 0, rotor).rotation.z = j * TAU / 7;
      }
      cyl(0.13, 0.13, 0.05, 0, 0, 0.165, M.shell, 32, fan).rotation.x = Math.PI / 2;
      ring(0.11, 0.016, 0, 0, 0.194, i === 1 ? M.pink : M.cyan, fan);
      for (const x of [-0.51, 0.51]) for (const y of [-0.49, 0.49]) {
        cyl(0.029, 0.029, 0.022, x, y, 0.086, M.chrome, 8, fan).rotation.x = Math.PI / 2;
      }
      fanRotors.push({ rotor, dir: side * (i % 2 ? -1 : 1) });
    }
    for (let j = 0; j < 5; j++) {
      box(0.045, 0.07, 0.27, side * 0.65, 0.49, -1.8 + j * 0.9,
        j % 2 ? M.pink : M.cyan, bank);
    }
  }

  // Physical control keys, wing edging and exposed fixings.
  for (const side of [-1, 1]) {
    box(2.68, 0.1, 0.81, side * 5.02, -0.23, 9.08, M.shell).rotation.y = side * 0.13;
    box(2.54, 0.023, 0.69, side * 5.02, -0.16, 9.08, M.steel).rotation.y = side * 0.13;
    for (let i = 0; i < 9; i++) {
      box(0.1, 0.018, 0.24, side * (4.06 + i * 0.23), -0.13, 8.73,
        i % 3 ? M.blue : M.pink);
    }
    const x = side * 5.6;
    cyl(0.57, 0.61, 0.12, x, -0.09, 9.11, M.shell, 8);
    ring(0.49, 0.037, x, -0.01, 9.11, side < 0 ? M.pink : M.cyan).rotation.x = Math.PI / 2;
    cyl(0.42, 0.47, 0.11, x, 0.02, 9.11, M.glass, 8);
    box(0.32, 0.028, 0.10, x, 0.092, 9.11, M.cyan).rotation.y = side * -0.18;
    for (const sx of [-1, 1]) screw(x + sx * 0.9, -0.12, 9.29);
    wire([[side * 6.31, -0.2, 8.1], [side * 6.35, -0.2, 8.74],
      [side * 6.14, -0.2, 9.67], [side * 4.25, -0.2, 9.79]],
    0.032, side < 0 ? M.pink : M.blue);
  }

  // Toy robot / spectator perched beside the left backbox.
  const bot = new THREE.Group();
  bot.position.set(-5.24, 0.68, -7.75);
  bot.rotation.y = 0.16; table.add(bot);
  cyl(0.58, 0.68, 0.13, 0, 0.04, 0, M.shell, 12, bot);
  ring(0.51, 0.019, 0, 0.14, 0, M.blue, bot).rotation.x = Math.PI / 2;
  for (const side of [-1, 1]) {
    cyl(0.16, 0.18, 0.50, side * 0.24, 0.42, 0.03,
      M.graphite, 10, bot).rotation.z = side * 0.13;
    box(0.31, 0.13, 0.39, side * 0.25, 0.18, 0.16, M.rubber, bot);
  }
  cyl(0.37, 0.47, 0.77, 0, 1.03, 0, M.red, 12, bot).castShadow = true;
  box(0.68, 0.13, 0.12, 0, 1.32, 0.18, M.graphite, bot);
  box(0.21, 0.23, 0.025, 0, 1.05, 0.39, M.shell, bot);
  box(0.13, 0.05, 0.026, 0, 1.1, 0.409, M.cyan, bot);
  for (const side of [-1, 1]) {
    cyl(0.17, 0.13, 0.66, side * 0.46, 1.0, 0.04,
      M.red, 10, bot).rotation.z = side * 0.29;
    mesh(new THREE.SphereGeometry(0.15, 12, 8), M.graphite,
      side * 0.54, 0.66, 0.08, bot);
  }
  cyl(0.22, 0.24, 0.18, 0, 1.48, 0, M.graphite, 12, bot);
  mesh(new THREE.SphereGeometry(0.57, 24, 16), M.graphite,
    0, 2.03, 0.02, bot).castShadow = true;
  mesh(new THREE.SphereGeometry(0.41, 24, 16), M.glass, 0, 2.03, 0.45, bot);
  ring(0.42, 0.052, 0, 2.03, 0.83, M.bevel, bot);
  for (const side of [-1, 1]) {
    mesh(new THREE.SphereGeometry(0.065, 12, 8), M.cyan,
      side * 0.18, 2.08, 0.84, bot);
    cyl(0.11, 0.12, 0.15, side * 0.58, 2.04, 0.02,
      M.shell, 12, bot).rotation.z = Math.PI / 2;
    ring(0.09, 0.017, side * 0.67, 2.04, 0.02,
      M.pink, bot).rotation.y = Math.PI / 2;
  }
  wire([[-0.10, 1.89, 0.82], [0, 1.84, 0.85], [0.1, 1.89, 0.82]],
    0.015, M.cyan, bot);
  cyl(0.025, 0.025, 0.28, 0.31, 2.68, -0.05,
    M.chrome, 8, bot).rotation.z = -0.22;
  mesh(new THREE.SphereGeometry(0.085, 10, 8), M.pink,
    0.35, 2.82, -0.05, bot);

  // Generic energy-drink prop on the opposite rear perch.
  function canWrap() {
    const canvas = document.createElement('canvas');
    canvas.width = 1024; canvas.height = 512;
    const q = canvas.getContext('2d');
    const grad = q.createLinearGradient(0, 0, 1024, 0);
    grad.addColorStop(0, '#070b14'); grad.addColorStop(0.45, '#15263d');
    grad.addColorStop(0.7, '#080b16'); grad.addColorStop(1, '#17132b');
    q.fillStyle = grad; q.fillRect(0, 0, 1024, 512);
    for (let i = 0; i < 4; i++) {
      const x = i * 256;
      q.fillStyle = '#1d76d9'; q.fillRect(x + 21, 0, 6, 512);
      q.fillStyle = '#e934a9'; q.fillRect(x + 225, 0, 5, 512);
      q.fillStyle = '#a9dcfa'; q.font = '900 45px Arial';
      q.fillText('NOVA', x + 40, 185);
      q.font = '700 19px Arial'; q.fillText('ENERGY / 01', x + 42, 215);
      q.strokeStyle = '#388cf6'; q.lineWidth = 11;
      q.beginPath(); q.moveTo(x + 47, 320); q.lineTo(x + 115, 275);
      q.lineTo(x + 94, 345); q.lineTo(x + 185, 299); q.stroke();
      q.font = '700 13px Arial'; q.fillStyle = '#7489aa';
      q.fillText('HIGH VOLTAGE // 330ML', x + 39, 455);
    }
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }
  box(1.34, 0.21, 1.34, 5.25, 0.4, -7.62, M.shell);
  box(1.21, 0.07, 1.21, 5.25, 0.55, -7.62, M.bevel);
  const can = new THREE.Group();
  can.position.set(5.25, 0.58, -7.62);
  can.rotation.y = 0.17; table.add(can);
  cyl(0.42, 0.43, 2.14, 0, 1.18, 0,
    new THREE.MeshStandardMaterial({ map: canWrap(), metalness: 0.58,
      roughness: 0.25 }), 48, can).castShadow = true;
  cyl(0.41, 0.42, 0.09, 0, 2.28, 0, M.chrome, 48, can);
  cyl(0.37, 0.38, 0.024, 0, 2.34, 0, M.graphite, 48, can);
  ring(0.39, 0.028, 0, 2.35, 0, M.chrome, can).rotation.x = Math.PI / 2;
  ring(0.41, 0.018, 0, 0.10, 0, M.chrome, can).rotation.x = Math.PI / 2;
  cyl(0.13, 0.13, 0.013, 0.06, 2.365, 0.02, M.shell, 12, can);
  box(0.31, 0.014, 0.13, -0.08, 2.378, 0.035, M.bevel, can).rotation.y = -0.22;

  return (time, dt = 1 / 60) => {
    for (const fan of fanRotors) fan.rotor.rotation.z += fan.dir * dt * 5.8;
    bot.rotation.z = Math.sin(time * 1.4) * 0.012;
  };
}
