import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { PinballPhysics } from './physics.js';
import { addPlayfieldDetails } from './scene/playfield-details.js';
import { addCabinetDetails } from './scene/cabinet-details.js';

const canvas = document.getElementById('game');
const ui = Object.fromEntries([
  'score', 'best', 'balls', 'multiplier', 'charge-fill', 'start-screen',
  'game-over', 'start-button', 'restart-button', 'launch-button',
  'left-button', 'right-button', 'sound-button', 'camera-button',
  'game-status', 'final-score', 'final-best'
].map(id => [id, document.getElementById(id)]));

const C = {
  cyan: 0x58dfff, blue: 0x2d77ff, deepBlue: 0x112b7a,
  magenta: 0xff46cf, violet: 0x7d43ff, red: 0xff315c,
  ice: 0xdaf6ff, metal: 0x25334d, dark: 0x080c1a
};
const TAU = Math.PI * 2;
const clamp = THREE.MathUtils.clamp;
const scene = new THREE.Scene();
const backdrop = new THREE.TextureLoader().load('/public/arcade-backdrop.jpg');
backdrop.colorSpace = THREE.SRGBColorSpace;
scene.background = backdrop;
scene.fog = new THREE.FogExp2(0x03040a, 0.015);

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.7));
renderer.setSize(window.innerWidth, window.innerHeight, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.22;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const camera = new THREE.PerspectiveCamera(43, window.innerWidth / window.innerHeight, 0.1, 100);
const cinematicPosition = new THREE.Vector3(0, 12.6, 16.9);
const overheadPosition = new THREE.Vector3(0, 29, 6.5);
const cameraTarget = new THREE.Vector3(0, 0, 0.55);
camera.position.copy(cinematicPosition);
camera.lookAt(cameraTarget);

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(window.innerWidth, window.innerHeight), 0.59, 0.5, 0.76);
composer.addPass(bloom);
composer.addPass(new SMAAPass());
composer.addPass(new OutputPass());

const pmrem = new THREE.PMREMGenerator(renderer);
const studioEnvironment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environment = studioEnvironment;
scene.environmentIntensity = 0.48;

scene.add(new THREE.HemisphereLight(0x79a5ff, 0x08050d, 1.2));
const keyLight = new THREE.DirectionalLight(0xd0e9ff, 2.2);
keyLight.position.set(-4, 14, 8);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.left = -9;
keyLight.shadow.camera.right = 9;
keyLight.shadow.camera.top = 12;
keyLight.shadow.camera.bottom = -12;
keyLight.shadow.camera.near = 1;
keyLight.shadow.camera.far = 35;
keyLight.shadow.bias = -0.0002;
scene.add(keyLight);
const magentaFill = new THREE.PointLight(C.magenta, 32, 14, 2);
magentaFill.position.set(-4, 3, 2);
scene.add(magentaFill);
const blueFill = new THREE.PointLight(C.blue, 36, 17, 2);
blueFill.position.set(4, 5, -5);
scene.add(blueFill);
const backFill = new THREE.PointLight(C.cyan, 36, 10, 2);
backFill.position.set(0, 3.5, -8);
scene.add(backFill);

const table = new THREE.Group();
table.scale.x = 1.3;
scene.add(table);
const steel = new THREE.MeshStandardMaterial({ color: 0x293650, metalness: 0.88, roughness: 0.27 });
const blackSteel = new THREE.MeshStandardMaterial({ color: 0x0b1020, metalness: 0.76, roughness: 0.36 });
const darkSteel = new THREE.MeshStandardMaterial({ color: 0x141d31, metalness: 0.91, roughness: 0.24 });
const chrome = new THREE.MeshStandardMaterial({ color: 0x9ac5ee, metalness: 1, roughness: 0.13 });
const glass = new THREE.MeshPhysicalMaterial({ color: 0x74b6f7, metalness: 0.26, roughness: 0.14, transmission: 0.45, transparent: true, opacity: 0.42, depthWrite: false });
const neonMaterial = color => new THREE.MeshBasicMaterial({ color, toneMapped: false });
const faintMaterial = (color, opacity) => new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, toneMapped: false });
const cyan = neonMaterial(C.cyan);
const magenta = neonMaterial(C.magenta);
const blue = neonMaterial(C.blue);
const red = neonMaterial(C.red);

function addMesh(geometry, material, x = 0, y = 0, z = 0, parent = table) {
  const mesh = new THREE.Mesh(geometry, material);
  mesh.position.set(x, y, z);
  parent.add(mesh);
  return mesh;
}
function box(w, h, d, x, y, z, material, parent = table) {
  return addMesh(new THREE.BoxGeometry(w, h, d), material, x, y, z, parent);
}
function cylinder(radiusTop, radiusBottom, height, x, y, z, material, sides = 32, parent = table) {
  return addMesh(new THREE.CylinderGeometry(radiusTop, radiusBottom, height, sides), material, x, y, z, parent);
}
function ring(radius, tubeRadius, x, y, z, material, parent = table) {
  const mesh = addMesh(new THREE.TorusGeometry(radius, tubeRadius, 8, 64), material, x, y, z, parent);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}
function path(points, radius, material, parent = table) {
  const curve = new THREE.CatmullRomCurve3(points.map(p => new THREE.Vector3(...p)), false, 'catmullrom', 0.3);
  return addMesh(new THREE.TubeGeometry(curve, Math.max(24, points.length * 12), radius, 7, false), material, 0, 0, 0, parent);
}
function rail(points, color = C.cyan, height = 0.34) {
  const raised = points.map(p => [p[0], height + (p[2] || 0), p[1]]);
  path(raised, 0.055, faintMaterial(color, 0.14));
  path(raised, 0.014, neonMaterial(color));
}
function segment(x1, z1, x2, z2, y, width, material, parent = table) {
  const len = Math.hypot(x2 - x1, z2 - z1);
  const mesh = box(len, width, width, (x1 + x2) / 2, y, (z1 + z2) / 2, material, parent);
  mesh.rotation.y = -Math.atan2(z2 - z1, x2 - x1);
  return mesh;
}
function glowTexture(inner, outer) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d');
  const g = ctx.createRadialGradient(64, 64, 1, 64, 64, 63);
  g.addColorStop(0, inner);
  g.addColorStop(0.28, outer);
  g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}
const glowCyan = glowTexture('rgba(108,237,255,.85)', 'rgba(31,115,255,.28)');
const glowPink = glowTexture('rgba(255,125,224,.9)', 'rgba(255,29,147,.28)');
function halo(x, y, z, size, map, opacity = 1, parent = table) {
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, color: 0xffffff }));
  sprite.position.set(x, y, z);
  sprite.scale.set(size, size, 1);
  parent.add(sprite);
  return sprite;
}

// A simple stage keeps the silhouette readable even around the bloom and HUD.
const stage = addMesh(new THREE.PlaneGeometry(34, 32), new THREE.MeshBasicMaterial({ color: 0x01020a, transparent: true, opacity: 0.5, depthWrite: false }), 0, -1.38, 0, scene);
stage.rotation.x = -Math.PI / 2;
stage.receiveShadow = true;
const floorGlow = addMesh(new THREE.PlaneGeometry(16, 28), new THREE.MeshBasicMaterial({ map: glowTexture('rgba(83,47,211,.52)', 'rgba(23,56,174,.1)'), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), 0, -1.365, 0, scene);
floorGlow.rotation.x = -Math.PI / 2;
box(8.95, 0.95, 17.7, 0, -0.78, 0.12, blackSteel).castShadow = true;
box(8.6, 0.24, 17.25, 0, -0.22, -0.02, steel);
box(7.72, 0.11, 16.0, 0, -0.09, -0.1, blackSteel);
for (const side of [-1, 1]) {
  box(0.32, 0.76, 17.3, side * 4.3, -0.13, 0, darkSteel);
  box(0.15, 0.16, 16.65, side * 4.07, 0.34, -0.06, chrome);
  box(0.095, 0.035, 16.15, side * 4.02, 0.45, -0.06, side < 0 ? magenta : cyan);
  box(0.52, 0.14, 16.7, side * 3.78, 0.12, -0.06, blackSteel);
  for (let z = -6.5; z < 6.5; z += 0.42) {
    box(0.045, 0.035, 0.15, side * 3.78, 0.21, z, z < 0 ? blue : magenta);
  }
}
box(8.8, 0.54, 0.66, 0, -0.36, 8.43, darkSteel);
box(7.9, 0.16, 0.18, 0, 0.03, 8.23, chrome);
box(7.3, 0.055, 0.065, 0, 0.13, 8.31, magenta);
for (const side of [-1, 1]) {
  const wing = box(3.9, 0.36, 2.05, side * 4.42, -0.54, 8.8, darkSteel);
  wing.rotation.y = side * 0.13;
  const inset = box(2.65, 0.03, 1.25, side * 4.94, -0.34, 8.72, blackSteel);
  inset.rotation.y = side * 0.13;
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 11; col++) {
      box(0.055, 0.014, 0.055, side * (3.95 + col * 0.16), -0.31, 8.27 + row * 0.17, (row + col) % 3 === 0 ? magenta : blue);
    }
  }
  box(1.15, 0.045, 0.5, side * 3.52, -0.32, 9.36, side < 0 ? magenta : cyan);
  box(1.0, 0.03, 0.36, side * 3.52, -0.28, 9.37, blackSteel);
  rail([[side * 6.12, 8.05], [side * 6.0, 9.4], [side * 5.62, 9.75]], side < 0 ? C.magenta : C.blue, -0.3);
}
box(8.7, 0.75, 0.75, 0, 0.42, -8.6, blackSteel);
box(8.35, 0.12, 0.25, 0, 0.79, -8.32, chrome);
for (const side of [-1, 1]) {
  for (const z of [-7.2, 7.5]) {
    cylinder(0.12, 0.12, 0.09, side * 4.25, 0.54, z, chrome, 8);
    cylinder(0.055, 0.055, 0.10, side * 4.25, 0.61, z, blackSteel, 8);
  }
}

function makePlayfieldTexture() {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 2048;
  const q = c.getContext('2d');
  const bg = q.createLinearGradient(0, 0, 1024, 2048);
  bg.addColorStop(0, '#101a38');
  bg.addColorStop(0.46, '#0a1632');
  bg.addColorStop(1, '#10112d');
  q.fillStyle = bg;
  q.fillRect(0, 0, 1024, 2048);
  const vignette = q.createRadialGradient(512, 1020, 120, 512, 1020, 1200);
  vignette.addColorStop(0, 'rgba(22,57,118,.18)');
  vignette.addColorStop(1, 'rgba(0,0,0,.63)');
  q.fillStyle = vignette;
  q.fillRect(0, 0, 1024, 2048);
  q.strokeStyle = 'rgba(83,159,245,.09)';
  q.lineWidth = 2;
  for (let x = 48; x < 1024; x += 64) {
    q.beginPath(); q.moveTo(x, 0); q.lineTo(x, 2048); q.stroke();
  }
  for (let y = 60; y < 2048; y += 64) {
    q.beginPath(); q.moveTo(0, y); q.lineTo(1024, y); q.stroke();
  }
  q.save();
  q.translate(512, 1250);
  q.rotate(-0.19);
  for (let i = -8; i <= 8; i++) {
    q.strokeStyle = i % 3 === 0 ? 'rgba(118,204,255,.72)' : 'rgba(66,134,242,.32)';
    q.lineWidth = i % 3 === 0 ? 5 : 2;
    q.beginPath(); q.moveTo(i * 35 - 25, -170); q.lineTo(i * 35 + 65, 160); q.stroke();
  }
  q.restore();
  q.save();
  q.translate(192, 1050);
  q.rotate(0.22);
  q.textAlign = 'left';
  q.fillStyle = '#b7e8ff';
  q.shadowColor = '#358eff'; q.shadowBlur = 24;
  q.font = '900 69px Arial';
  q.fillText('REPUBLIC OF PLAYERS', 0, 0);
  q.shadowBlur = 0;
  q.fillStyle = '#739ed3';
  q.font = '700 25px Arial';
  q.fillText('NEON CIRCUIT // ARCADE DIVISION', 5, 38);
  q.restore();
  q.save();
  q.translate(530, 1280);
  q.rotate(-0.18);
  for (let i = 0; i < 55; i++) {
    q.strokeStyle = i % 5 === 0 ? 'rgba(195,230,255,.88)' : 'rgba(152,204,255,.56)';
    q.lineWidth = i % 5 === 0 ? 7 : 3;
    q.beginPath();
    q.moveTo(i * 10 - 280, -80);
    q.lineTo(i * 10 - 200, 148);
    q.stroke();
  }
  q.restore();
  q.textAlign = 'left';
  q.fillStyle = 'rgba(183,220,255,.55)';
  q.font = '700 21px monospace';
  q.fillText('CORE / 01', 62, 384);
  q.fillText('LEVEL // EXTREME', 65, 1520);
  q.fillText('HIGH VOLTAGE', 724, 1760);
  q.strokeStyle = 'rgba(43,137,255,.72)';
  q.lineWidth = 8;
  q.beginPath();
  q.moveTo(140, 1770); q.lineTo(422, 1870); q.lineTo(512, 1828);
  q.lineTo(602, 1870); q.lineTo(880, 1770);
  q.stroke();
  q.strokeStyle = 'rgba(255,42,105,.95)';
  q.shadowColor = '#ff165f'; q.shadowBlur = 26;
  q.lineWidth = 22;
  q.beginPath();
  q.moveTo(276, 1490); q.lineTo(481, 1570); q.lineTo(734, 1450);
  q.moveTo(314, 1535); q.lineTo(491, 1607); q.lineTo(690, 1511);
  q.moveTo(353, 1583); q.lineTo(502, 1644); q.lineTo(643, 1576);
  q.stroke();
  q.shadowBlur = 0;
  for (const [x, y, r] of [[319, 560, 118], [705, 560, 118], [512, 778, 94]]) {
    q.strokeStyle = 'rgba(244,70,179,.28)'; q.lineWidth = 10;
    q.beginPath(); q.arc(x, y, r, 0, TAU); q.stroke();
    q.strokeStyle = 'rgba(96,178,255,.26)'; q.lineWidth = 4;
    q.beginPath(); q.arc(x, y, r + 33, 0.2, Math.PI * 1.77); q.stroke();
  }
  for (let row = 0; row < 5; row++) {
    for (let col = 0; col < 6; col++) {
      const x = 675 + col * 53 + row * 8;
      const y = 912 + row * 43;
      q.fillStyle = 'rgba(162,226,255,' + (0.3 + (col + row) % 3 * 0.17) + ')';
      q.beginPath(); q.arc(x, y, 5 + (row % 2), 0, TAU); q.fill();
    }
  }
  q.strokeStyle = 'rgba(109,206,255,.28)';
  q.lineWidth = 3;
  q.strokeRect(38, 32, 948, 1978);
  for (let i = 0; i < 70; i++) {
    const x = 64 + ((i * 137) % 890);
    const y = 160 + ((i * 379) % 1740);
    q.fillStyle = i % 3 === 0 ? 'rgba(255,54,171,.27)' : 'rgba(82,185,255,.20)';
    q.fillRect(x, y, 3 + i % 7, 3);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
  return tex;
}
function makeBrushedBump() {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const q = c.getContext('2d');
  const image = q.createImageData(256, 256);
  for (let y = 0; y < 256; y++) {
    for (let x = 0; x < 256; x++) {
      const i = (y * 256 + x) * 4;
      const grain = 139 + Math.sin(y * 1.47 + x * 0.07) * 12 + Math.random() * 13;
      image.data[i] = image.data[i + 1] = image.data[i + 2] = grain;
      image.data[i + 3] = 255;
    }
  }
  q.putImageData(image, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 8);
  return tex;
}
const brushedBump = makeBrushedBump();
steel.bumpMap = brushedBump;
steel.bumpScale = 0.009;
const playfield = addMesh(new THREE.PlaneGeometry(7.55, 16.0), new THREE.MeshPhysicalMaterial({ map: makePlayfieldTexture(), metalness: 0.52, roughness: 0.26, clearcoat: 0.85, clearcoatRoughness: 0.22, bumpMap: brushedBump, bumpScale: 0.012 }), 0, 0.021, -0.1);
playfield.rotation.x = -Math.PI / 2;
playfield.receiveShadow = true;
const photoDecal = new THREE.TextureLoader().load('/public/playfield-photo.png');
photoDecal.colorSpace = THREE.SRGBColorSpace;
photoDecal.anisotropy = Math.min(renderer.capabilities.getMaxAnisotropy(), 8);
const photoLayer = addMesh(new THREE.PlaneGeometry(6.75, 6.45), new THREE.MeshBasicMaterial({ map: photoDecal, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }), 0, 0.031, 2.2);
photoLayer.rotation.x = -Math.PI / 2;

// Inset lighting, transparent guards and the mechanical plunger lane.
for (const side of [-1, 1]) {
  rail([[side * 3.42, 7.5], [side * 3.47, 3.3], [side * 3.47, -3.7], [side * 3.28, -7.42]], side < 0 ? C.magenta : C.blue, 0.22);
  rail([[side * 3.13, 5.85], [side * 3.15, 2.2], [side * 3.02, -1.4], [side * 2.6, -5.9]], C.cyan, 0.49);
  for (let z = -6.8; z <= 5.4; z += 0.78) {
    const led = box(0.11, 0.018, 0.37, side * 3.27, 0.15, z, z < 0 ? blue : magenta);
    led.rotation.y = side * 0.2;
  }
}
segment(2.87, 7.5, 2.87, -5.8, 0.18, 0.14, steel);
rail([[2.91, 7.57], [2.91, 3.5], [2.91, -2], [2.94, -5.8]], C.blue, 0.3);
for (let i = 0; i < 23; i++) {
  box(0.36, 0.02, 0.1, 3.24, 0.11, 6.7 - i * 0.45, i % 3 === 0 ? magenta : blue);
}
box(0.54, 0.15, 1.3, 3.26, 0.13, 6.9, darkSteel);
box(0.45, 0.035, 0.46, 3.26, 0.22, 7.32, magenta);
halo(3.28, 0.4, 7.2, 1.2, glowPink, 0.5);

// Bumper modules line up with the physical colliders.
const bumperLights = [];
function bumper(x, z, radius, color, label) {
  cylinder(radius * 1.27, radius * 1.35, 0.09, x, 0.15, z, blackSteel, 48);
  ring(radius * 1.08, 0.027, x, 0.23, z, neonMaterial(color));
  cylinder(radius, radius * 1.05, 0.43, x, 0.42, z, darkSteel, 48).castShadow = true;
  cylinder(radius * 0.87, radius * 0.95, 0.08, x, 0.68, z, chrome, 48);
  cylinder(radius * 0.78, radius * 0.84, 0.035, x, 0.73, z, blackSteel, 48);
  const top = ring(radius * 0.66, 0.031, x, 0.755, z, neonMaterial(color));
  const inner = ring(radius * 0.4, 0.018, x, 0.764, z, faintMaterial(color, 0.8));
  halo(x, 0.86, z, radius * 3.5, color === C.cyan ? glowCyan : glowPink, 0.53);
  bumperLights.push({ top, inner, phase: x + z });
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    box(0.12, 0.035, 0.08, x + Math.cos(a) * radius * 0.72, 0.76, z + Math.sin(a) * radius * 0.72, neonMaterial(color)).rotation.y = -a;
  }
  return { x, z, label };
}
bumper(-1.4, -3.8, 0.68, C.red, '01');
bumper(1.4, -3.8, 0.68, C.red, '02');
bumper(0, -2.1, 0.5, C.magenta, '03');

// Curved metal orbit guides give the table its pinball-machine silhouette.
for (const side of [-1, 1]) {
  const orbit = [[side * 2.72, 2.65], [side * 3.06, 0.6], [side * 3.08, -3.2], [side * 2.76, -5.7], [side * 2.15, -6.9], [side * 1.28, -7.15]];
  rail(orbit, side < 0 ? C.magenta : C.cyan, 0.47);
  path(orbit.map(p => [p[0], 0.67, p[1]]), 0.035, chrome);
  rail([[side * 2.3, 1.6], [side * 2.47, -0.65], [side * 1.95, -2.25], [side * 0.73, -2.9]], side < 0 ? C.blue : C.magenta, 0.2);
  for (let i = 0; i < 3; i++) {
    const z = -0.2 + i * 0.49;
    box(0.55, 0.1, 0.25, side * 2.45, 0.18, z, blackSteel).rotation.y = side * -0.22;
    box(0.42, 0.02, 0.08, side * 2.45, 0.25, z, i === 1 ? magenta : blue);
  }
}

// Side-mounted RGB fans echo the desktop hardware in the reference image.
const spinningFans = [];
function fan(x, z, palette) {
  const g = new THREE.Group();
  g.position.set(x, 0.78, z);
  table.add(g);
  const cage = cylinder(0.46, 0.46, 0.22, 0, 0, 0, blackSteel, 48, g);
  cage.rotation.z = Math.PI / 2;
  for (const sx of [-0.12, 0.13]) {
    const rim = addMesh(new THREE.TorusGeometry(0.42, 0.045, 9, 48), neonMaterial(palette), sx, 0, 0, g);
    rim.rotation.y = Math.PI / 2;
  }
  const rotor = new THREE.Group();
  rotor.position.x = x > 0 ? -0.17 : 0.17;
  g.add(rotor);
  for (let i = 0; i < 6; i++) {
    const a = i * TAU / 6;
    const blade = box(0.025, 0.29, 0.15, 0, Math.cos(a) * 0.19, Math.sin(a) * 0.19, new THREE.MeshStandardMaterial({ color: i % 2 ? 0xa4ceff : 0xb676f7, metalness: 0.53, roughness: 0.36, emissive: palette, emissiveIntensity: 0.17 }), rotor);
    blade.rotation.x = a + 0.35;
  }
  const hub = cylinder(0.1, 0.1, 0.1, rotor.position.x, 0, 0, chrome, 32, g);
  hub.rotation.z = Math.PI / 2;
  halo(x > 0 ? -0.15 : 0.15, 0, 0, 1.45, palette === C.magenta ? glowPink : glowCyan, 0.5, g);
  spinningFans.push({ rotor, speed: x > 0 ? 2.5 : -2.2 });
}
for (const side of [-1, 1]) {
  for (let i = 0; i < 3; i++) fan(side * 4.05, -4.75 + i * 1.27, (side < 0 && i === 1) || (side > 0 && i === 2) ? C.magenta : C.blue);
}

// Target banks, slingshots, and small light panels.
for (let i = 0; i < 7; i++) {
  const x = (i - 3) * 0.63;
  cylinder(0.105, 0.14, 0.19, x, 0.18, -6.3, blackSteel, 8);
  cylinder(0.065, 0.08, 0.07, x, 0.32, -6.3, i % 2 ? blue : magenta, 8);
}
for (const side of [-1, 1]) {
  const slingBase = new THREE.Shape();
  slingBase.moveTo(0, 0); slingBase.lineTo(1.12, 0.2); slingBase.lineTo(0.27, 1.55); slingBase.closePath();
  const sling = addMesh(new THREE.ShapeGeometry(slingBase), new THREE.MeshBasicMaterial({ color: side < 0 ? C.magenta : C.blue, transparent: true, opacity: 0.31, side: THREE.DoubleSide, depthWrite: false }), side < 0 ? -2.6 : 1.5, 0.08, 2.45);
  sling.rotation.x = -Math.PI / 2;
  if (side > 0) sling.scale.x = -1;
  rail([[side * 2.6, 2.55], [side * 2.0, 3.65], [side * 1.55, 4.05]], side < 0 ? C.magenta : C.blue, 0.17);
  const panel = box(0.77, 0.24, 1.65, side * 3.25, 0.19, 1.75, darkSteel);
  panel.rotation.y = side * 0.13;
  for (let j = 0; j < 8; j++) {
    box(0.055, 0.026, 0.1, side * 3.25 + (j % 2 ? 0.13 : -0.13), 0.33, 1.15 + j * 0.17, j % 3 === 0 ? magenta : blue);
  }
  halo(side * 3.2, 0.5, 1.75, 1.6, side < 0 ? glowPink : glowCyan, 0.4);
}

// Upright score display built into the backbox.
box(6.05, 1.56, 0.34, 0, 1.43, -8.35, darkSteel);
box(5.5, 1.18, 0.07, 0, 1.43, -8.13, blackSteel);
for (const sx of [-1, 1]) {
  box(0.46, 1.32, 0.1, sx * 3.03, 1.43, -8.11, steel);
  box(0.11, 1.32, 0.12, sx * 2.75, 1.43, -8.03, blue);
}
box(5.12, 0.055, 0.09, 0, 2.11, -8.07, cyan);
box(5.12, 0.055, 0.09, 0, 0.78, -8.07, blue);
const scoreCanvas = document.createElement('canvas');
scoreCanvas.width = 1024;
scoreCanvas.height = 256;
const scoreTexture = new THREE.CanvasTexture(scoreCanvas);
scoreTexture.colorSpace = THREE.SRGBColorSpace;
const scorePanel = addMesh(new THREE.PlaneGeometry(4.93, 1.12), new THREE.MeshBasicMaterial({ map: scoreTexture, toneMapped: false }), 0, 1.45, -8.067);
function drawScorePanel(score, balls) {
  const q = scoreCanvas.getContext('2d');
  q.fillStyle = '#071327'; q.fillRect(0, 0, 1024, 256);
  q.strokeStyle = '#2778de'; q.lineWidth = 5; q.strokeRect(10, 10, 1004, 236);
  q.textAlign = 'center';
  q.fillStyle = '#84c9ff'; q.font = '700 31px Arial'; q.letterSpacing = '7px';
  q.fillText('NEON CIRCUIT / SCORE', 512, 56);
  q.shadowColor = '#2498ff'; q.shadowBlur = 22;
  q.fillStyle = '#d8f4ff'; q.font = '900 128px monospace';
  q.fillText(String(score).padStart(6, '0'), 512, 180);
  q.shadowBlur = 0;
  q.fillStyle = '#ff75d7'; q.font = '700 20px monospace';
  q.fillText('BALL ' + String(Math.max(0, balls)).padStart(2, '0') + '   //   HI VOLTAGE', 512, 224);
  scoreTexture.needsUpdate = true;
}

// Visible flipper meshes are driven by the same pivots and angles as physics.
const flipperVisuals = {};
function createFlipper(side) {
  const g = new THREE.Group();
  table.add(g);
  const sign = side === 'left' ? 1 : -1;
  const body = box(1.66, 0.2, 0.38, sign * 0.82, 0, 0, steel, g);
  body.castShadow = true;
  box(1.4, 0.035, 0.18, sign * 0.78, 0.12, 0, darkSteel, g);
  box(1.31, 0.018, 0.035, sign * 0.78, 0.145, -0.055, side === 'left' ? magenta : cyan, g);
  box(1.44, 0.055, 0.075, sign * 0.78, -0.025, 0.205, side === 'left' ? magenta : cyan, g);
  box(1.4, 0.055, 0.055, sign * 0.78, -0.025, -0.205, side === 'left' ? blue : magenta, g);
  cylinder(0.29, 0.32, 0.18, 0, 0.035, 0, blackSteel, 32, g);
  ring(0.28, 0.035, 0, 0.14, 0, side === 'left' ? magenta : cyan, g);
  halo(sign * 0.8, 0.07, 0, 1.15, side === 'left' ? glowPink : glowCyan, 0.43, g);
  flipperVisuals[side] = g;
}
createFlipper('left');
createFlipper('right');
rail([[-3.18, 4.6], [-2.78, 5.78], [-1.68, 6.98], [-0.45, 7.34]], C.blue, 0.26);
rail([[3.18, 4.6], [2.78, 5.78], [1.68, 6.98], [0.45, 7.34]], C.magenta, 0.26);
box(1.25, 0.19, 0.5, -1.72, 0.1, 6.75, darkSteel).rotation.y = -0.31;
box(1.25, 0.19, 0.5, 1.72, 0.1, 6.75, darkSteel).rotation.y = 0.31;

const ballMesh = addMesh(new THREE.SphereGeometry(0.18, 32, 24), new THREE.MeshPhysicalMaterial({ color: 0xe7f7ff, metalness: 1, roughness: 0.055, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 2.5 }), 3.24, 0.27, 6.25);
ballMesh.castShadow = true;
halo(0, 0, 0, 0.75, glowCyan, 0.7, ballMesh);
const ballShadow = addMesh(new THREE.CircleGeometry(0.26, 24), new THREE.MeshBasicMaterial({ color: 0x01040b, transparent: true, opacity: 0.55, depthWrite: false }), 3.24, 0.07, 6.25);
ballShadow.rotation.x = -Math.PI / 2;
const ballTrail = Array.from({ length: 7 }, (_, i) => {
  const m = addMesh(new THREE.SphereGeometry(0.09 - i * 0.008, 9, 8), faintMaterial(i % 2 ? C.blue : C.cyan, 0.22 - i * 0.025), 0, 0.23, 0);
  m.visible = false;
  return m;
});
const playfieldDetails = addPlayfieldDetails({ scene, table });
const updateCabinetDetails = addCabinetDetails({ scene, table });
let trailSamples = [];
const sparks = [];
const sparkGeometry = new THREE.SphereGeometry(0.035, 6, 5);
function emitSparks(x, z, color = C.magenta, count = 10) {
  for (let i = 0; i < count; i++) {
    const m = addMesh(sparkGeometry, neonMaterial(color), x, 0.35, z);
    sparks.push({ mesh: m, vx: (Math.random() - 0.5) * 6, vy: 1.1 + Math.random() * 2.2, vz: (Math.random() - 0.5) * 6, life: 0.25 + Math.random() * 0.35 });
  }
}

let audioContext = null;
let soundEnabled = true;
let impactShake = 0;
function tone(freq = 440, duration = 0.1, type = 'sine', gainValue = 0.03, endFreq = null) {
  if (!soundEnabled) return;
  try {
    audioContext ||= new (window.AudioContext || window.webkitAudioContext)();
    if (audioContext.state === 'suspended') audioContext.resume();
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    const now = audioContext.currentTime;
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (endFreq) osc.frequency.exponentialRampToValueAtTime(Math.max(endFreq, 20), now + duration);
    gain.gain.setValueAtTime(gainValue, now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(gain).connect(audioContext.destination);
    osc.start(now); osc.stop(now + duration);
  } catch (_) { /* Browser audio can be unavailable in restricted contexts. */ }
}

const fmt = n => String(Math.max(0, Math.floor(n || 0))).padStart(6, '0');
let best = Number(localStorage.getItem('neon-circuit-best') || 0);
let score = 0;
let balls = 3;
let multiplier = 1;
let started = false;
let charging = false;
let charge = 0;
let overhead = false;
let gameOver = false;
let stateTimeout = null;
function status(message) { ui['game-status'].textContent = message; }
function updateHUD() {
  ui.score.textContent = fmt(score);
  ui.best.textContent = fmt(best);
  ui.balls.textContent = String(Math.max(0, balls)).padStart(2, '0');
  ui.multiplier.textContent = '×' + multiplier;
  drawScorePanel(score, balls);
}
function saveBest() {
  if (score > best) {
    best = score;
    localStorage.setItem('neon-circuit-best', String(best));
  }
}
const physics = new PinballPhysics({
  onScore(event) {
    const awarded = Number(event.points || 0) * multiplier;
    score += awarded;
    if (score >= 2000) multiplier = Math.min(5, 1 + Math.floor(score / 2000));
    saveBest(); updateHUD();
    if (event.x != null && event.z != null) emitSparks(event.x, event.z, event.points >= 100 ? C.magenta : C.cyan, event.points >= 100 ? 12 : 5);
    tone(620 + Math.min(800, Number(event.points) * 2), 0.14, 'sine', 0.038, 1050);
    status(event.reason === 'target bank' ? 'BANK COMPLETE // 目标组完成 +' + awarded : event.reason === 'ramp' ? 'RAMP SHOT // 坡道命中 +' + awarded : 'HIT CONFIRMED // +' + awarded);
  },
  onHit(event) {
    if (event.x != null && event.z != null) emitSparks(event.x, event.z, event.type === 'bumper' ? C.magenta : C.blue, 4);
    if (event.type === 'bumper' || event.type === 'sling' || event.type === 'flipper') impactShake = Math.min(0.13, impactShake + (event.type === 'bumper' ? 0.035 : 0.018));
    if (event.type === 'ramp') {
      tone(260, 0.5, 'sine', 0.05, 1300);
      status('RAMP COMBO ×' + (event.combo || 1) + ' // 高架轨道');
    }
    tone(event.type === 'bumper' ? 350 : 230, 0.07, 'triangle', 0.022, 135);
  },
  onDrain() {
    if (gameOver || !started) return;
    balls -= 1;
    updateHUD();
    tone(310, 0.5, 'sawtooth', 0.025, 78);
    status('BALL LOST // 弹球掉落');
    if (balls > 0) {
      clearTimeout(stateTimeout);
      stateTimeout = setTimeout(() => { if (physics.state === 'ready') status('BALL READY // 按住空格蓄力发射'); }, 1200);
    } else {
      gameOver = true;
      clearTimeout(stateTimeout);
      stateTimeout = setTimeout(() => {
        saveBest(); updateHUD();
        ui['final-score'].textContent = fmt(score);
        ui['final-best'].textContent = fmt(best);
        ui['game-over'].hidden = false;
        status('GAME OVER // 本局结束');
      }, 1100);
    }
  },
  onState(state) {
    if (!started || gameOver) return;
    if (state === 'playing') status('BALL IN PLAY // 击中目标累积分数');
  }
});

function beginGame() {
  clearTimeout(stateTimeout);
  started = true; gameOver = false; charging = false; charge = 0;
  score = 0; balls = 3; multiplier = 1;
  if (typeof physics.newGame === 'function') physics.newGame();
  else physics.ready();
  ui['start-screen'].hidden = true;
  ui['game-over'].hidden = true;
  updateHUD();
  status('BALL READY // 按住空格蓄力发射');
  tone(350, 0.19, 'sine', 0.035, 620);
  setTimeout(() => tone(660, 0.25, 'sine', 0.032, 1050), 140);
}
function startCharge() {
  if (!started || gameOver || physics.state !== 'ready') return;
  charging = true;
  charge = 0.08;
  ui['launch-button'].classList.add('active');
  status('CHARGING // 松开发射');
}
function releaseCharge() {
  if (!charging) return;
  charging = false;
  ui['launch-button'].classList.remove('active');
  ui['charge-fill'].style.height = '0%';
  if (physics.state === 'ready') {
    physics.launch(0.42 + charge * 0.58);
    tone(170, 0.28, 'sawtooth', 0.035, 690);
    emitSparks(3.23, 6.4, C.blue, 18);
  }
  charge = 0;
}
function setFlipper(side, down) {
  physics.setFlipper(side, down);
  ui[side + '-button'].classList.toggle('active', down);
  if (down && started) tone(170, 0.065, 'triangle', 0.02, 80);
}
const keyState = { left: false, right: false, launch: false };
window.addEventListener('keydown', event => {
  const key = event.key.toLowerCase();
  if (['arrowleft', 'arrowright', ' ', 'a', 'd'].includes(key)) event.preventDefault();
  if ((key === 'a' || key === 'arrowleft') && !keyState.left) { keyState.left = true; setFlipper('left', true); }
  if ((key === 'd' || key === 'arrowright') && !keyState.right) { keyState.right = true; setFlipper('right', true); }
  if (key === ' ' && !keyState.launch) { keyState.launch = true; if (!started || gameOver) beginGame(); else startCharge(); }
  if (key === 'c') toggleCamera();
  if (key === 'm') toggleSound();
});
window.addEventListener('keyup', event => {
  const key = event.key.toLowerCase();
  if (key === 'a' || key === 'arrowleft') { keyState.left = false; setFlipper('left', false); }
  if (key === 'd' || key === 'arrowright') { keyState.right = false; setFlipper('right', false); }
  if (key === ' ') { keyState.launch = false; releaseCharge(); }
});
window.addEventListener('blur', () => {
  keyState.left = keyState.right = keyState.launch = false;
  setFlipper('left', false); setFlipper('right', false); releaseCharge();
});
function bindHold(element, down, up) {
  element.addEventListener('pointerdown', event => {
    event.preventDefault();
    element.setPointerCapture(event.pointerId);
    down();
  });
  element.addEventListener('pointerup', event => { event.preventDefault(); up(); });
  element.addEventListener('pointercancel', up);
  element.addEventListener('lostpointercapture', up);
}
bindHold(ui['left-button'], () => setFlipper('left', true), () => setFlipper('left', false));
bindHold(ui['right-button'], () => setFlipper('right', true), () => setFlipper('right', false));
bindHold(ui['launch-button'], startCharge, releaseCharge);
ui['start-button'].addEventListener('click', beginGame);
ui['restart-button'].addEventListener('click', beginGame);
function toggleSound() {
  soundEnabled = !soundEnabled;
  ui['sound-button'].textContent = soundEnabled ? '♪' : '×';
  ui['sound-button'].setAttribute('aria-label', soundEnabled ? '关闭声音' : '开启声音');
}
function toggleCamera() {
  overhead = !overhead;
  ui['camera-button'].classList.toggle('active', overhead);
  status(overhead ? 'TOP VIEW // 俯视视角' : 'PERSPECTIVE // 透视视角');
}
ui['sound-button'].addEventListener('click', toggleSound);
ui['camera-button'].addEventListener('click', toggleCamera);
let pointerX = 0;
window.addEventListener('pointermove', event => { pointerX = (event.clientX / window.innerWidth - 0.5) * 2; });

function resize() {
  const width = window.innerWidth, height = window.innerHeight;
  camera.aspect = width / height;
  camera.fov = width < 650 ? 47 : 43;
  camera.updateProjectionMatrix();
  table.scale.x = width < 650 ? 1.0 : 1.3;
  renderer.setSize(width, height, false);
  composer.setSize(width, height);
}
window.addEventListener('resize', resize);
resize();
updateHUD();

let previous = performance.now();
let accumulator = 0;
let elapsed = 0;
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(0.05, (now - previous) / 1000);
  previous = now; elapsed += dt;
  accumulator += dt;
  while (accumulator >= 1 / 120) {
    if (started && !gameOver) physics.step(1 / 120);
    accumulator -= 1 / 120;
  }
  if (charging) {
    charge = Math.min(1, charge + dt * 0.72);
    ui['charge-fill'].style.height = Math.round(charge * 100) + '%';
  }
  const ball = physics.ball;
  ballMesh.visible = ball.active || physics.state === 'ready';
  ballShadow.visible = ballMesh.visible;
  if (ballMesh.visible) {
  ballMesh.position.set(ball.x, ball.height || 0.27, ball.z);
    ballShadow.position.set(ball.x, 0.073, ball.z);
    const shadowScale = 1 + Math.max(0, (ball.height || 0.27) - 0.27) * 0.4;
    ballShadow.scale.setScalar(shadowScale);
    ballMesh.rotation.x += ball.vz * dt * 3.2;
    ballMesh.rotation.z -= ball.vx * dt * 3.2;
    if (ball.active && Math.hypot(ball.vx, ball.vz) > 3) {
      trailSamples.unshift([ball.x, ball.z, ball.height || 0.25]);
      trailSamples.length = Math.min(trailSamples.length, ballTrail.length * 2);
    } else trailSamples.length = 0;
  } else trailSamples.length = 0;
  ballTrail.forEach((m, i) => {
    const sample = trailSamples[i * 2];
    m.visible = !!sample;
    if (sample) m.position.set(sample[0], sample[2] || 0.25, sample[1]);
  });
  for (const side of ['left', 'right']) {
    const p = physics.flippers[side];
    const f = flipperVisuals[side];
    f.position.set(p.pivot.x, 0.23, p.pivot.z);
    f.rotation.y = -p.angle + (side === 'right' ? Math.PI : 0);
  }
  for (const item of spinningFans) item.rotor.rotation.x += item.speed * dt;
  playfieldDetails.update(elapsed);
  for (const lamp of playfieldDetails.targetLightObjects || []) {
    const target = physics.targets?.find(item => Math.abs(item.x - lamp.userData.x) < 0.03 && Math.abs(item.z - lamp.userData.z) < 0.03);
    lamp.material.color.set(target?.hit ? 0xb5ff80 : lamp.userData.baseColor);
    lamp.scale.y = target?.hit ? 1.55 : 1;
  }
  updateCabinetDetails(elapsed, dt);
  for (const item of bumperLights) {
    const scale = 1 + 0.08 * Math.sin(elapsed * 3 + item.phase);
    item.top.scale.setScalar(scale);
    item.inner.scale.setScalar(1.06 - (scale - 1));
  }
  for (let i = sparks.length - 1; i >= 0; i--) {
    const p = sparks[i];
    p.life -= dt;
    p.mesh.position.x += p.vx * dt;
    p.mesh.position.y += p.vy * dt;
    p.mesh.position.z += p.vz * dt;
    p.vy -= 8 * dt;
    p.mesh.scale.setScalar(Math.max(0.01, p.life * 2));
    if (p.life <= 0) { table.remove(p.mesh); p.mesh.material.dispose(); sparks.splice(i, 1); }
  }
  const targetCamera = overhead ? overheadPosition : cinematicPosition;
  const mobile = window.innerWidth < 650;
  const desired = targetCamera.clone();
  if (mobile && !overhead) desired.set(0, 21.6, 25.8);
  else if (mobile) { desired.y += 4; desired.z += 6; }
  if (!overhead && !mobile) desired.x += pointerX * 0.42;
  camera.position.lerp(desired, 1 - Math.exp(-dt * 2.6));
  impactShake *= Math.exp(-dt * 14);
  if (impactShake > 0.002) {
    camera.position.x += (Math.random() - 0.5) * impactShake;
    camera.position.y += (Math.random() - 0.5) * impactShake;
  }
  magentaFill.intensity = 31 + Math.sin(elapsed * 1.8) * 4;
  blueFill.intensity = 35 + Math.sin(elapsed * 2.1 + 1.5) * 3;
  camera.lookAt(cameraTarget);
  composer.render();
}
requestAnimationFrame(frame);
