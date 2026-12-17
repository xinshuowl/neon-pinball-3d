import * as T from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { addCabinetDetails } from './cabinet-details.js';
import { batch, brushed, kit, paint, steel, texture, v } from './rog-hardware.js';

function canvas(width, height) {
  const c = document.createElement('canvas');
  c.width = width;
  c.height = height;
  return c;
}

function badge(g, x, y, scale) {
  g.save();
  g.translate(x, y);
  g.scale(scale, scale);
  g.strokeStyle = '#eba256';
  g.lineWidth = 4;
  g.beginPath();
  g.ellipse(0, 3, 43, 17, -0.46, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#ffe1a0';
  g.beginPath();
  g.moveTo(-26, 25);
  g.lineTo(0, -31);
  g.lineTo(27, 25);
  g.lineTo(0, 12);
  g.closePath();
  g.fill();
  g.fillStyle = '#7e422f';
  g.beginPath();
  g.moveTo(0, -16);
  g.lineTo(20, 19);
  g.lineTo(0, 10);
  g.closePath();
  g.fill();
  g.restore();
}

// Powder-coated side panel with the same original artwork as the playfield.
// Cabinet lettering lives on a long physical decal, not a floating overlay.
function sidePanel(deck) {
  const c = canvas(2048, 196),
    g = c.getContext('2d');
  g.fillStyle = '#162942';
  g.fillRect(0, 0, c.width, c.height);
  const art = deck.image;
  g.save();
  g.beginPath();
  g.moveTo(30, 190);
  g.lineTo(220, 0);
  g.lineTo(1595, 0);
  g.lineTo(1500, 196);
  g.closePath();
  g.clip();
  g.drawImage(
    art,
    art.width * 0.075,
    art.height * 0.23,
    art.width * 0.84,
    art.height * 0.405,
    115,
    -86,
    1412,
    340,
  );
  const faded = g.createLinearGradient(115, 0, 1510, 0);
  faded.addColorStop(0, '#15263cd9');
  faded.addColorStop(0.42, '#15263c59');
  faded.addColorStop(1, '#141f3794');
  g.fillStyle = faded;
  g.fillRect(0, 0, 2048, 196);
  g.restore();
  const stripe = (a, b, h, col) => {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(a, 0);
    g.lineTo(a + h, 0);
    g.lineTo(b + h, 196);
    g.lineTo(b, 196);
    g.closePath();
    g.fill();
  };
  stripe(220, 30, 14, '#d88b65');
  stripe(236, 46, 5, '#ffbd72');
  stripe(1595, 1500, 21, '#e4894d');
  stripe(1621, 1526, 9, '#7e9bad');
  for (let i = 0; i < 7; i++) stripe(1832 + i * 27, 1737 + i * 27, 11, i % 3 ? '#536882' : '#e4854a');
  g.fillStyle = '#101c31';
  g.beginPath();
  g.moveTo(398, 42);
  g.lineTo(1089, 42);
  g.lineTo(1002, 161);
  g.lineTo(309, 161);
  g.closePath();
  g.fill();
  badge(g, 448, 98, 0.93);
  g.fillStyle = '#f1dfbb';
  g.font = 'italic 900 89px Arial';
  g.fillText('ORBITAL', 518, 114);
  g.fillStyle = '#85adbd';
  g.font = 'bold 24px Consolas,monospace';
  g.fillText('F L I G H T   T R A I N E R', 526, 145);
  g.fillStyle = '#e9b06a';
  g.font = 'italic bold 60px Consolas,monospace';
  g.fillText('03', 1219, 117);
  for (const [y, h, c] of [
    [2, 5, '#8899a8'],
    [13, 2, '#7997b2'],
    [187, 3, '#b98d6a'],
  ]) {
    g.fillStyle = c;
    g.fillRect(0, y, 2048, h);
  }
  return texture(c);
}

const digits = [
  ['01110', '11011', '11011', '11011', '11011', '11011', '01110'],
  ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  ['01110', '11011', '00011', '00110', '01100', '11000', '11111'],
  ['11110', '00011', '00011', '01110', '00011', '00011', '11110'],
  ['00011', '00111', '01111', '11011', '11111', '00011', '00011'],
  ['11111', '11000', '11000', '11110', '00011', '00011', '11110'],
  ['01110', '11000', '11000', '11110', '11011', '11011', '01110'],
  ['11111', '00011', '00011', '00110', '01100', '01100', '01100'],
  ['01110', '11011', '11011', '01110', '11011', '11011', '01110'],
  ['01110', '11011', '11011', '01111', '00011', '00011', '01110'],
];

function statusPanel() {
  const c = canvas(896, 208),
    g = c.getContext('2d'),
    map = texture(c);
  const shell = canvas(c.width, c.height),
    q = shell.getContext('2d');
  const bg = q.createLinearGradient(0, 0, 0, c.height);
  bg.addColorStop(0, '#283b52');
  bg.addColorStop(0.21, '#15253a');
  bg.addColorStop(0.57, '#121e31');
  bg.addColorStop(1, '#201c26');
  q.fillStyle = bg;
  q.fillRect(0, 0, c.width, c.height);
  q.strokeStyle = '#906144';
  q.lineWidth = 2;
  q.strokeRect(22, 12, 852, 184);
  q.fillStyle = '#110e15';
  q.fillRect(221, 79, 654, 109);
  q.fillStyle = '#7187a0';
  q.fillRect(222, 77, 653, 2);
  q.fillStyle = '#dab081';
  q.font = 'italic 900 55px Arial';
  q.fillText('SPACE CADET', 137, 60);
  badge(q, 78, 105, 1.04);
  q.font = 'bold 15px Consolas,monospace';
  q.fillStyle = '#7f96ab';
  q.fillText('O R B I T / 0 3', 24, 173);
  q.fillStyle = '#244868';
  q.fillRect(118, 94, 77, 2);
  q.fillRect(118, 102, 61, 2);
  q.fillRect(118, 110, 41, 2);
  let prior = '';
  return {
    map,
    write(s) {
      const score = s?.score ?? 0,
        ball = s?.ballNo ?? 1,
        over = s?.status === 'over';
      const text = String(Math.max(0, Math.floor(score)))
        .slice(-10)
        .padStart(8, '0');
      const signature = [text, ball, s?.total ?? 3, over].join('/');
      if (signature === prior) return false;
      prior = signature;
      g.drawImage(shell, 0, 0);
      g.fillStyle = over ? '#ff8f6b' : '#9acacd';
      g.font = 'bold 15px Consolas,monospace';
      g.fillText(over ? 'GAME OVER' : `BALL ${ball} / ${s?.total ?? 3}`, 700, 52);
      const step = text.length > 8 ? 9 : 11,
        origin = 532 - step * 3 * text.length;
      for (let i = 0; i < text.length; i++) {
        const glyph = digits[Number(text[i])];
        glyph.forEach((row, y) => {
          for (let x = 0; x < 5; x++) {
            const on = row[x] === '1',
              px = origin + step * (i * 6 + x),
              py = 96 + y * step;
            g.fillStyle = on ? '#ffac4c' : '#2d201d';
            g.fillRect(px, py, step * 0.73, step * 0.71);
            if (on) {
              g.fillStyle = '#ffe6a7';
              g.fillRect(px + 1, py + 1, step * 0.56, step * 0.35);
            }
          }
        });
      }
      // A fixed grazing reflection across the smoked score window.
      g.fillStyle = '#adc8e615';
      g.beginPath();
      g.moveTo(628, 80);
      g.lineTo(714, 80);
      g.lineTo(566, 187);
      g.lineTo(490, 187);
      g.closePath();
      g.fill();
      map.needsUpdate = true;
      return true;
    },
  };
}

export function buildShowcase(scene, deck) {
  const cabinet = new T.Group();
  cabinet.name = 'orbit-showcase';
  scene.add(cabinet);
  const animateFans = addCabinetDetails({ scene, table: cabinet });
  const { box, mesh, cyl, rod } = kit(cabinet);
  const shell = brushed(0x213249, 0.38, 0.43),
    grain = brushed(0x7390a5, 0.81, 0.3),
    edge = steel(0xb7a8a0, 0.85, 0.24);
  const dark = steel(0x080e1c, 0.21, 0.65),
    amber = paint(0xffad62),
    red = steel(0x7c1723, 0.31, 0.31);
  box(0, 0.14, -0.509, 9.46, 16.67, 0.937, shell);
  box(0, -8.25, 1.465, 6.31, 0.42, 1.61, grain);
  for (const x of [-2.77, 2.77]) box(x, -7.925, 0.635, 0.22, 0.48, 1.33, grain);
  const sideMap = sidePanel(deck);
  const printed = new T.MeshStandardMaterial({
    map: sideMap,
    roughness: 0.58,
    metalness: 0.13,
    emissive: 0x35445a,
    emissiveIntensity: 0.55,
    emissiveMap: sideMap,
  });
  for (const side of [-1, 1]) {
    box(side * 4.715, 0.13, -0.526, 0.184, 16.26, 0.81, shell);
    box(side * 4.808, 0.14, -0.16, 0.124, 16.27, 0.115, grain);
    box(side * 4.796, 0.14, -0.971, 0.169, 16.08, 0.103, edge);
    const sticker = mesh(
      new T.PlaneGeometry(15.75, 0.689),
      printed,
      new T.Vector3(side * 4.813, -0.562, 0.11),
    );
    sticker.rotation.y = (side * Math.PI) / 2;
    for (const z of [-7.69, -3.85, 2.6, 7.89]) {
      cyl(-side * 4.821, z, -0.798, 0.06, 0.024, edge, 0.052, 10).rotation.z = (side * Math.PI) / 2;
      box(-side * 4.837, z, -0.798, 0.012, 0.07, 0.017, dark).rotation.x = 0.63;
    }
    for (const z of [-6.67, 7.1]) {
      box(side * 3.8, z, -0.962, 0.81, 0.72, 0.205, grain);
      cyl(side * 3.8, z, -1.098, 0.229, 0.217, edge, 0.197, 16);
      cyl(side * 3.8, z, -1.246, 0.302, 0.127, dark, 0.274, 22);
    }
    // Angle stiffeners visibly tie each fan shelf and control pod to the case.
    box(side * 4.718, -4.18, -0.015, 0.56, 4.49, 0.2, grain);
    const horn = rod(v(side * 4.42, -4.18, -0.72), v(side * 5.39, -4.18, 0.034), 0.103, grain);
    horn.name = 'fan-shelf-brace';
    box(side * 4.58, 8.81, -0.393, 1.57, 1.44, 0.36, shell);
    box(side * 4.07, 9.12, -0.184, 0.82, 0.97, 0.11, grain);
  }
  // A stepped lock bar, service plates and ticket chute, tucked beneath the apron.
  mesh(new RoundedBoxGeometry(10.82, 0.48, 1.65, 2, 0.113), shell, v(0, 8.701, -0.516));
  mesh(new RoundedBoxGeometry(7.58, 0.133, 1.43, 2, 0.054), grain, v(0, 8.67, -0.226));
  box(0, 9.427, -0.508, 6.66, 0.193, 0.24, dark);
  box(0, 9.534, -0.574, 6.11, 0.041, 0.047, edge);
  box(0, 9.551, -0.48, 1.28, 0.091, 0.349, grain);
  box(0, 9.604, -0.48, 1.09, 0.031, 0.21, dark);
  cyl(0, 9.615, -0.465, 0.084, 0.023, edge, 0.08, 12).rotation.x = Math.PI / 2;
  box(0, 9.629, -0.465, 0.078, 0.007, 0.014, dark).rotation.z = 0.37;
  for (const side of [-1, 1]) {
    const x = side * 1.84;
    box(x, 9.565, -0.481, 1.72, 0.041, 0.318, shell);
    for (let i = 0; i < 13; i++)
      box(x + (i - 6) * 0.112, 9.592, -0.482, 0.048, 0.014, 0.165, dark).rotation.z = side * 0.315;
    box(side * 3.125, 9.475, -0.515, 0.339, 0.091, 0.255, edge);
    box(side * 3.125, 9.526, -0.51, 0.226, 0.025, 0.178, red);
    box(side * 3.125, 9.542, -0.498, 0.119, 0.014, 0.028, amber);
  }

  const panel = statusPanel();
  const frame = mesh(
    new RoundedBoxGeometry(6.29, 1.36, 0.16, 2, 0.067),
    dark,
    new T.Vector3(0, 1.48, -8.007),
  );
  frame.name = 'score-backbox-frame';
  const glass = paint(0xffffff);
  glass.map = panel.map;
  const screen = mesh(new T.PlaneGeometry(5.99, 1.197), glass, new T.Vector3(0, 1.48, -7.921));
  screen.name = 'cabinet-dot-matrix';
  for (const sign of [-1, 1]) {
    box(0, -7.925, 1.48 + sign * 0.642, 6.12, 0.018, 0.036, edge);
    box(-sign * 3.09, -7.924, 1.48, 0.032, 0.02, 1.232, edge);
  }
  for (const sign of [-1, 1])
    for (const y of [0.874, 2.084]) {
      cyl(sign * 3.066, -7.91, y, 0.032, 0.021, edge, 0.03, 10).rotation.x = Math.PI / 2;
    }
  batch(cabinet);
  panel.write();
  return {
    cabinet,
    animateFans,
    show(s) {
      if (s) {
        panel.write(s);
        screen.userData.score = s.score;
      }
    },
  };
}
