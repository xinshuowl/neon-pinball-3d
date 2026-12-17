// WaveMix supplies a single, already clipped stream to waveOut. XP waveOut
// uses the high-quality converter, independently of the DirectSound slider:
// https://learn.microsoft.com/windows-hardware/drivers/audio/directsound-hardware-acceleration-and-src-sliders
// Approximate its response with a Gaussian-windowed sinc. The 0.98 bandwidth,
// 28 lobes and width 41 come from A. Patrakov's XP output measurements, not
// Wine's narrower production filter: https://github.com/wine-mirror/wine/blob/wine-10.0/dlls/dsound/make_fir
const phases = 120;
const bandwidth = (rate, outputRate) => 0.98 * Math.min(1, outputRate / rate);

export function waveOutLookahead(rate, outputRate) {
  return rate === outputRate ? 0 : Math.ceil(28 / bandwidth(rate, outputRate));
}

function makeKernels(radius, cutoff) {
  // Precompute both ends of each phase interval. No trig, allocations or
  // coefficient changes on a hit. Each row preserves the level of a DC input.
  const taps = radius * 2;
  const table = new Float32Array((phases + 1) * taps);
  for (let p = 0; p <= phases; p++) {
    const row = p * taps;
    let sum = 0;
    for (let j = 0; j < taps; j++) {
      const x = (j + 1 - radius - p / phases) * cutoff;
      if (Math.abs(x) >= 28) continue;
      const a = Math.PI * x;
      const weight = a ? Math.sin(a) / a * Math.exp(-((a / 41) ** 2)) : 1;
      table[row + j] = weight;
      sum += weight;
    }
    for (let j = 0; j < taps; j++) table[row + j] /= sum * 128;
  }
  return table;
}

export function createWaveOutRenderer(rate, outputRate, next, saved) {
  const radius = waveOutLookahead(rate, outputRate);
  let cursor = saved?.cursor;
  if (!radius) {
    // A rate-matched device gets the exact 8-bit mix without filtering.
    function direct(out, firstOutputFrame = 0) {
      cursor ??= firstOutputFrame;
      for (let i = 0; i < out.length; i++) out[i] = next(cursor++) / 128;
    }
    direct.fork = read => createWaveOutRenderer(rate, outputRate, read, { cursor });
    return direct;
  }
  const taps = radius * 2;
  const table = saved?.table ?? makeKernels(radius, bandwidth(rate, outputRate));
  // Mirroring the ring gives one contiguous FIR window, even across callbacks.
  const history = saved ? saved.history.slice() : new Int8Array(taps * 2);
  let { center, phase, head = 0, left = 0 } = saved ?? {};
  function render(out, firstOutputFrame = 0) {
    if (cursor === undefined) {
      const start = firstOutputFrame * rate;
      center = cursor = Math.floor(start / outputRate);
      phase = start % outputRate;
    }
    for (let i = 0; i < out.length; i++) {
      // Center the kernel on the requested device time, not one wing later.
      // Each virtual waveOut sample, including silence, is consumed once.
      while (cursor <= center + radius) {
        const value = next(cursor++);
        history[head] = history[head + taps] = value;
        if (++head === taps) head = 0;
        if (value) left = taps;
        else if (left) left--;
      }
      if (left) {
        const p = phase * phases / outputRate;
        const row = Math.floor(p), index = row * taps;
        let a = 0, b = 0;
        for (let j = 0; j < taps; j++) {
          const v = history[head + j];
          a += v * table[index + j];
          b += v * table[index + taps + j];
        }
        out[i] = a + (b - a) * (p - row);
      } else out[i] = 0;
      // Stay on the same rational phase across render blocks and long games.
      phase += rate;
      while (phase >= outputRate) {
        center++;
        phase -= outputRate;
      }
    }
  }
  // Buffered output can preview a future span without committing its FIR
  // tail or phase. The immutable coefficient table is shared by all previews.
  render.fork = read => createWaveOutRenderer(rate, outputRate, read, { cursor, center, phase, head, left, table, history });
  render.hasTail = () => left > 0;
  return render;
}
