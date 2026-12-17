// Original mono one-shots. Bake once at table startup, not on a collision.
// Durations and offsets are in ms; contours and rhythm also work in mono.
const tone = (at, ms, from, to, level, attack = 1) => ({ at, ms, from, to, level, attack });
const noise = (at, ms, band, level, attack = 0.5) => ({ at, ms, band, level, attack });

// Damped modes: Hz, decay in ms, signed pickup weight. One contact excites
// the entire part, including the less tonal body of the machine.
const deck = [
  [127, 107, 0.56],
  [184, 82, 0.84],
  [267, 56, -0.49],
  [396, 46, 0.51],
  [603, 32, -0.35],
  [877, 27, 0.32],
  [1380, 14, 0.2],
];
const stop = [
  [334, 38, 0.47],
  [642, 31, -0.67],
  [947, 26, 0.55],
  [1263, 18, 0.47],
  [1872, 22, -0.66],
  [2490, 15, 0.37],
  [3611, 12, 0.43],
  [5260, 8, -0.29],
];
const plate = [
  [724, 41, 0.35],
  [1623, 126, 0.79],
  [1696, 80, -0.37],
  [2570, 75, 0.4],
  [3229, 43, -0.39],
  [4571, 31, 0.22],
  [5730, 19, -0.27],
];
const spring = [
  [359, 111, 0.69],
  [571, 74, -0.37],
  [819, 79, 0.5],
  [878, 56, -0.24],
  [1433, 38, 0.35],
  [2239, 35, -0.28],
  [3793, 17, 0.23],
];
const knock = (at, modes, level, pitch = 1) => ({
  at,
  ms: Math.max(...modes.map((mode) => mode[1])),
  modes,
  level,
  pitch,
});

function addContact(data, rate, start, { modes, level, pitch }, seed) {
  // A rough impulse, then free vibration. Each resonator is driven by the
  // same contact, instead of starting unrelated oscillators with a sweep.
  const contact = new Float32Array(Math.ceil(rate * 0.006));
  contact[0] = 1;
  for (let i = 1; i < contact.length; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    contact[i] = (seed / 2147483648 - 1) * 0.088 * Math.exp((-5 * i) / contact.length);
  }
  for (const [hz, ms, weight] of modes) {
    const length = Math.round((ms * rate) / 1000);
    const loss = Math.exp(-5 / length);
    const angle = (2 * Math.PI * hz * pitch) / rate;
    const a = 2 * loss * Math.cos(angle),
      b = loss * loss;
    const drive = level * weight * Math.sin(angle);
    let y1 = 0,
      y2 = 0;
    for (let i = 0; i < length; i++) {
      const y = a * y1 - b * y2 + (i < contact.length ? drive * contact[i] : 0);
      data[start + i] += y * Math.min(1, (length - i - 1) / (rate * 0.002));
      y2 = y1;
      y1 = y;
    }
  }
}

// Keep the mission melody electronic, with a reed-like attack and a quieter
// octave below. Shorter upper partials leave space for hits.
const key = (at, hz, ms, level = 1) => [
  tone(at, ms, hz, hz, level, 5),
  tone(at + 3, ms * 0.89, hz * 0.5, hz * 0.5, level * 0.48, 11),
  tone(at, ms * 0.61, hz * 2.009, hz * 1.998, level * 0.31, 3),
  tone(at, ms * 0.32, hz * 3.04, hz * 3, level * 0.24, 2),
  noise(at, 31, hz * 2, level * 0.28, 2),
];

function addLayer(data, rate, layer, seed) {
  const { at, ms, from, to, band, level, attack } = layer;
  const samples = (t) => Math.round((t * rate) / 1000);
  const start = samples(at);
  seed += Math.round(at * 48); // Keep the contact texture independent of output rate.
  if (layer.modes) return addContact(data, rate, start, layer, seed);
  const length = samples(ms),
    rise = samples(attack);
  const release = Math.exp(-5 / (length - rise));
  let envelope = 1,
    phase = 0,
    low = 0,
    high = 0;
  const radians = (2 * Math.PI) / rate;
  let step = band ? 0 : from * radians;
  const glide = band ? 1 : Math.pow(to / from, 1 / length);
  const slow = band ? 1 - Math.exp(-radians * band * 0.55) : 0;
  const fast = band ? 1 - Math.exp(-radians * band * 1.85) : 0;
  for (let i = 0; i < length; i++) {
    let sample;
    if (band) {
      // Difference of two low-passes: a repeatable, band-limited burst.
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const white = seed / 2147483648 - 1;
      low += slow * (white - low);
      high += fast * (white - high);
      sample = high - low;
    } else {
      sample = Math.sin(phase);
      phase += step;
      step *= glide;
    }
    if (i > rise) envelope *= release;
    const edge = Math.min(1, i / rise, (length - i - 1) / (rate * 0.003));
    data[start + i] += level * sample * envelope * edge;
  }
}

// Short reflections off the same cabinet. Bake the colour and gentle
// saturation into the one-shot, with no compressor lookahead at play time.
function finish(data, rate, peak) {
  const near = Math.round(rate * 0.0027),
    far = Math.round(rate * 0.0073);
  const lowPass = 1 - Math.exp((-2 * Math.PI * 7200) / rate);
  let filtered = 0,
    max = 0;
  for (let i = 0; i < data.length; i++) {
    const sample = data[i] + (i >= near ? 0.17 * data[i - near] : 0) - (i >= far ? 0.12 * data[i - far] : 0);
    filtered += lowPass * (sample - filtered);
    data[i] = Math.tanh(filtered * 0.91) * Math.min(1, (data.length - 1 - i) / (rate * 0.003));
    max = Math.max(max, Math.abs(data[i]));
  }
  const gain = peak / max;
  for (let i = 0; i < data.length; i++) data[i] *= gain;
}

export function createVoiceBank(audio) {
  const bank = new Map();
  const rate = Math.min(audio.sampleRate, 48000);
  function bake(name, peak, ...parts) {
    const takes = bank.get(name) ?? [];
    const layers = parts.flat();
    const ms = Math.max(...layers.map((p) => p.at + p.ms));
    const buffer = audio.createBuffer(1, Math.ceil((ms * rate) / 1000) + 1, rate);
    const data = buffer.getChannelData(0);
    for (const layer of layers) addLayer(data, rate, layer, 7957 + takes.length * 12347);
    finish(data, rate, peak);
    takes.push(buffer);
    bank.set(name, takes);
  }

  // Different contact points and travel times, but stable material and rhythm.
  for (const [pitch, travel] of [
    [1, 11],
    [0.97, 12.6],
    [1.025, 10.2],
  ]) {
    // Solenoid and end stop. This is the flipper moving, not a guessed ball hit.
    bake(
      'flip',
      0.52,
      knock(0, stop, 0.91, pitch),
      noise(0, 12, 2750, 1.8, 0.18),
      knock(1.3, deck, 0.52),
      knock(travel, stop, 0.81, 0.74 * pitch),
      knock(travel, deck, 0.77),
      noise(travel, 23, 1480, 1.28),
      knock(travel + 3.4, stop, 0.24, 1.16),
    );
    bake(
      'return',
      0.235,
      knock(0, stop, 0.7, 0.63 * pitch),
      knock(1, deck, 0.87),
      noise(0, 20, 1110, 1.1),
      knock(travel * 0.6, stop, 0.25, pitch),
    );
    // Rubber compresses first; the coil and metal skirt answer a beat later.
    bake(
      'bumper',
      0.51,
      knock(0, stop, 0.62, 0.8 * pitch),
      noise(0, 24, 1840, 1.48),
      tone(0, 74, 445 * pitch, 233 * pitch, 1.05, 0.8),
      knock(2, deck, 0.54),
      knock(travel, spring, 1.08, pitch),
      knock(travel + 2, deck, 0.55),
      knock(travel + 19, spring, 0.32, pitch * 1.026),
    );
    // Only a drop target has a second latch; fixed targets just flex back.
    const face = [knock(0, plate, 0.86, pitch), knock(0, stop, 0.48, pitch), noise(0, 18, 3300, 1.35)];
    bake('spot', 0.39, face, knock(3, deck, 0.29));
    const latch = 25 + travel;
    bake(
      'target',
      0.44,
      face,
      noise(9, 43, 2300, 0.65, 11),
      knock(latch, stop, 0.87, 0.78 * pitch),
      knock(latch, deck, 0.65),
      noise(latch, 19, 1840, 1.35),
      knock(latch + 5, stop, 0.33, 0.91),
    );
  }
  // The ball passes the rim before dropping into the resonating cup.
  bake(
    'portal',
    0.38,
    knock(0, plate, 0.4, 0.71),
    knock(3, deck, 0.39),
    noise(0, 211, 1060, 1.76, 52),
    tone(0, 216, 1020, 148, 0.55, 54),
    tone(9, 237, 673, 92, 0.42, 60),
    knock(100, deck, 0.95, 0.94),
    tone(100, 246, 235, 183, 0.72, 4),
    knock(158, stop, 0.21, 0.51),
    knock(162, deck, 0.43),
    knock(205, deck, 0.23),
    tone(205, 190, 241, 216, 0.19, 5),
  );
  bake(
    'ramp',
    0.25,
    knock(0, stop, 0.28),
    noise(0, 276, 1700, 1.17, 64),
    tone(0, 325, 305, 1320, 0.56, 90),
    knock(132, plate, 0.13, 0.75),
  );
  bake(
    'launch',
    0.45,
    knock(0, stop, 0.96),
    knock(1, deck, 1.23),
    knock(7, spring, 0.74, 0.64),
    knock(27, spring, 0.41, 0.86),
    noise(0, 111, 1280, 1.86),
    tone(13, 282, 169, 675, 0.38, 35),
  );
  bake('kick', 0.4, knock(0, deck, 1.2), knock(2, stop, 0.84), noise(0, 37, 930, 1.5));
  bake(
    'sling',
    0.36,
    knock(0, spring, 0.61, 0.64),
    knock(2, stop, 0.58),
    noise(0, 48, 1690, 1.4),
    tone(1, 86, 208, 330, 0.72),
  );
  bake('flag', 0.19, noise(0, 14, 3200, 1.1), knock(0, stop, 0.65, 1.27));
  bake(
    'drain',
    0.33,
    knock(0, deck, 0.72),
    knock(77, stop, 0.4, 0.56),
    knock(126, deck, 0.58),
    tone(0, 390, 276, 65, 0.72, 5),
    noise(14, 289, 745, 0.96, 41),
  );

  // Selection, confirmation, and resolution have different rhythms. Promotion
  // extends the same resolution rather than stacking two tunes on one frame.
  bake('select', 0.21, key(0, 740, 138));
  bake('accept', 0.25, key(0, 587, 128), key(97, 880, 190));
  const resolution = [
    ...key(0, 440, 176),
    ...key(87, 587, 180),
    ...key(174, 740, 184),
    ...key(325, 1175, 474, 0.81),
    ...key(325, 880, 426, 0.51),
    ...key(325, 587, 485, 0.5),
  ];
  bake('complete', 0.235, resolution);
  bake('promotion', 0.235, resolution, key(630, 1480, 160, 0.87), key(730, 1760, 354, 0.85));
  bake('over', 0.235, key(0, 440, 230), key(157, 349, 230), key(332, 294, 506));
  return bank;
}
