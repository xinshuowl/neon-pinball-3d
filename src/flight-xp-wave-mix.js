import { createWaveOutRenderer } from './flight-xp-wave-out.js';
import { defaultWaveMixProfile } from './flight-xp-wave-profile.js';

// WaveMix mixes unsigned 8-bit PCM. Contributions are summed as signed
// samples and clamped once, before resampling to the browser output rate.
export const waveMixRate = defaultWaveMixProfile.rate;

export function createWaveMix(pcm, outputRate, profile = defaultWaveMixProfile, active = true, saved) {
  const { rate, channels, blockFrames, waveBlocks, resetRemix, goodWavePos } = profile;
  const byteRate = rate * channels;
  const repeat = rate / waveMixRate;
  if (repeat !== 1 && repeat !== 2 && repeat !== 4) throw new RangeError('Unsupported XP WaveMix rate');
  // Sound.cpp owns channel identities/timestamps. WaveMix.cpp owns mixing
  // nodes and in-flight waveOut buffers. They do not become idle together.
  // A preview needs independent queues but their entries and WAV bytes
  // are immutable. Copy just the slots, not the samples, on the legacy path.
  const tickets = saved ? saved.tickets.slice() : Array(8).fill(null);
  const clips = saved ? saved.clips.slice() : Array(8).fill(null);
  const blocks = saved ? saved.blocks.slice() : [];
  const pending = saved ? saved.pending.slice(saved.head) : [];
  let head = 0;
  let { deviceFrame = 0, writeFrame = 0, baseMs, retryAt = Infinity } = saved ?? {};

  function position(nowMs) {
    if (goodWavePos) return deviceFrame;
    // MyWaveOutGetPosition falls back to timeGetTime when the driver cannot
    // report its pointer. It uses unsigned arithmetic and aligns BYTES to
    // eight, so an 8-bit stereo position is rounded to four PCM frames.
    const elapsedBytes = (Math.imul(nowMs - baseMs, byteRate) >>> 0) / 1000;
    return ((elapsedBytes & ~7) >>> 0) / channels;
  }

  function setPosition(frame, nowMs) {
    // SetWaveOutPosition anchors the timer again when resetting or opening
    // waveOut. Converting the byte position back to ms truncates too.
    deviceFrame = writeFrame = frame;
    if (!goodWavePos) baseMs = nowMs - Math.trunc((Math.imul(frame * channels, 1000) >>> 0) / byteRate);
  }

  function enqueue(event, frame) {
    event.frame = Math.max(frame, pending.at(-1)?.frame ?? 0);
    pending.push(event);
  }

  function play(id, frame, tick) {
    const bytes = pcm[id];
    if (bytes?.length) enqueue({ id, bytes, tick }, frame);
  }

  function setActive(value, frame) {
    enqueue({ active: value }, frame);
  }

  function submitBlocks() {
    if (blocks.length === waveBlocks) return;
    // The immutable clip list describes bytes already submitted to waveOut.
    // Mix those bytes lazily rather than re-rendering up to 10 full blocks
    // per collision on the audio thread whenever ResetRemix rebuilds them.
    const submitted = clips.filter(clip => clip && clip.end > writeFrame);
    while (blocks.length < waveBlocks && submitted.some(clip => clip.end > writeFrame)) {
      writeFrame += blockFrames;
      blocks.push({ end: writeFrame, submitted });
    }
  }

  function pumpCompletions(nowMs) {
    const frame = position(nowMs);
    for (let i = 0; i < clips.length; i++) {
      const clip = clips[i];
      if (!clip || clip.end > frame) continue;
      clips[i] = null;
      // FreePlayedBlocks posts a wave identity. SoundCallBackWndProc looks
      // up its oldest matching ticket (not the physical channel in wParam).
      let oldest = -1;
      for (let n = 0; n < tickets.length; n++) {
        const ticket = tickets[n];
        if (ticket?.id === clip.id && (oldest < 0 || ticket.tick < tickets[oldest].tick)) oldest = n;
      }
      if (oldest >= 0) tickets[oldest] = null;
    }
    // With an unreliable cursor, the last hardware buffer can complete
    // before the software clock reaches a clip's end. FreePlayedBlocks
    // posts WM_USER to retry; one check per virtual ms is enough here.
    retryAt = !goodWavePos && !blocks.length && clips.some(Boolean) ? nowMs + 1 : Infinity;
  }

  function start({ id, bytes, tick }, nowMs) {
    const hadBlocks = blocks.length !== 0;
    if (!hadBlocks && clips.every(clip => !clip)) setPosition(0, nowMs);
    // loader::play_sound always uses HIPRIORITY | CLEARQUEUE. ResetRemix
    // uses the reported position (which may jump with the timer estimate).
    // NoResetRemix writes at dwCurrentSample without changing queued PCM.
    const onset = resetRemix ? position(nowMs) : writeFrame;
    if (resetRemix && hadBlocks) {
      blocks.length = 0;
      setPosition(onset, nowMs);
    }
    const slot = tickets.indexOf(null);
    let chosen = slot;
    if (chosen < 0) {
      chosen = 0;
      for (let i = 1; i < tickets.length; i++) if (tickets[i].tick < tickets[chosen].tick) chosen = i;
    }
    tickets[chosen] = { id, tick };
    // Play sets dwEndPos to start + bytes - blockAlign; MixerPlay treats
    // that position as exclusive, leaving the last converted frame unheard.
    clips[chosen] = { id, bytes, start: onset, end: onset + bytes.length * repeat - 1 };
    submitBlocks();
    return hadBlocks;
  }

  function next(audioFrame) {
    // Use the render clock for the XP millisecond timer. Worker/driver
    // callback latency and the original machine's timer jitter are not modeled.
    const nowMs = goodWavePos ? 0 : Math.floor(audioFrame * 1000 / rate);
    baseMs ??= nowMs;
    if (blocks.length && blocks[0].end <= deviceFrame) {
      blocks.shift();
      pumpCompletions(nowMs);
      submitBlocks();
    } else if (active && !blocks.length && nowMs >= retryAt) pumpCompletions(nowMs);
    let remixPump = false;
    while (head < pending.length && pending[head].frame <= audioFrame) {
      const event = pending[head++];
      if (event.active !== undefined) {
        if (active === event.active) continue;
        // WaveMix::Activate closes waveOut, discarding submitted blocks,
        // but retains its clips and rebuilds the blocks at the saved cursor.
        const saved = active ? position(nowMs) : deviceFrame;
        active = event.active;
        blocks.length = 0;
        setPosition(saved, nowMs);
        retryAt = Infinity;
        remixPump = false;
        if (active) {
          submitBlocks();
          if (!goodWavePos && !blocks.length && clips.some(Boolean)) retryAt = nowMs + 1;
        }
      } else if (active && start(event, nowMs)) remixPump = true;
    }
    // Reset returns old buffers; NoResetRemix calls Pump directly. Apply
    // resulting Sound notifications after the current batch of play requests,
    // instead of freeing tickets mid-batch when their waveform runs out.
    if (remixPump) pumpCompletions(nowMs);
    if (head === pending.length) head = pending.length = 0;
    else if (head >= 64) {
      pending.splice(0, head);
      head = 0;
    }
    const block = blocks[0];
    if (!active || !block) return 0;
    const frame = deviceFrame++;
    let sum = 0;
    for (const { bytes, start, end } of block.submitted) {
      const offset = frame - start;
      if (offset < 0 || frame >= end) continue;
      const index = Math.floor(offset / repeat);
      const sample = bytes[index];
      const subframe = offset - index * repeat;
      // RepSample truncates the slope toward zero and repeats the last
      // input sample. This is done per voice before summing and clipping.
      const extra = subframe ? subframe * Math.trunc(((bytes[index + 1] ?? sample) - sample) / repeat) : 0;
      sum += sample - 128 + extra;
    }
    return Math.max(-128, Math.min(127, sum));
  }

  const render = saved ? saved.render.fork(next) : createWaveOutRenderer(rate, outputRate, next);
  function fork() {
    return createWaveMix(pcm, outputRate, profile, active, {
      tickets, clips, blocks, pending, head, deviceFrame, writeFrame, baseMs, retryAt, render,
    });
  }
  function hasMore() {
    return head < pending.length || (active && (blocks.length > 0 || retryAt < Infinity)) || !!render.hasTail?.();
  }
  return { play, setActive, render, fork, hasMore };
}
