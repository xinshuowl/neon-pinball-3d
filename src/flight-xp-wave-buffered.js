import { createWaveMix } from './flight-xp-wave-mix.js';
import { waveOutLookahead } from './flight-xp-wave-out.js';

// No AudioWorklet (e.g. a non-secure LAN page): schedule finished audio
// buffers instead of sending separate voices to SDL. Rendering a preview
// must not move the XP play cursor past a hit that arrives a moment later.
export function createBufferedWaveMix(audio, pcm, profile, active) {
  const { sampleRate } = audio;
  const { rate, channels } = profile;
  const ahead = waveOutLookahead(rate, sampleRate);
  const bus = audio.createGain();
  const span = Math.ceil(sampleRate / 4);
  const scratch = new Float32Array(span);
  const mixer = createWaveMix(pcm, sampleRate, profile, active);
  const pending = [];
  let source, timer, start, cursor = 0, disposed = false, waiting = false;

  function resume() {
    if (waiting && audio.state === 'running') refresh();
  }
  audio.addEventListener('statechange', resume);

  function refresh() {
    clearTimeout(timer);
    if (disposed || audio.state === 'closed') return;
    // The audio clock does not move while the page is waiting for a user
    // gesture. Don't repeatedly render the same sound until it resumes.
    waiting = audio.state !== 'running';
    if (waiting) return;
    // Give the main thread a small rendering margin. Every replacement
    // stops the old source and starts the new one on the same output frame.
    const cut = Math.ceil((audio.currentTime + .012) * sampleRate);
    if (start !== undefined) {
      // Never commit unplayed preview samples. If the tab stalled past the
      // buffer end, resume there rather than silently skipping a whole cue.
      const heard = Math.min(span, cut - start);
      if (heard > 0) {
        mixer.render(scratch.subarray(0, heard), cursor);
        cursor += heard;
      }
    }
    const first = Math.ceil(cursor * rate / sampleRate) + ahead;
    for (const event of pending) {
      // A single game turn can span multiple audio quanta. Preserve their
      // relative timestamps even though the requests are rendered together.
      const frame = first + (event.frame - pending[0].frame);
      if (event.active !== undefined) mixer.setActive(event.active, frame);
      else mixer.play(event.id, frame, event.tick);
    }
    pending.length = 0;
    const preview = mixer.fork();
    const buffer = audio.createBuffer(channels, span, sampleRate);
    const samples = buffer.getChannelData(0);
    preview.render(samples, cursor);
    if (channels === 2) buffer.getChannelData(1).set(samples);
    const next = audio.createBufferSource();
    next.buffer = buffer;
    next.connect(bus);
    next.onended = () => next.disconnect();
    start = Math.max(cut, Math.ceil(audio.currentTime * sampleRate));
    source?.stop(start / sampleRate);
    next.start(start / sampleRate);
    source = next;
    if (preview.hasMore()) timer = setTimeout(refresh, 125);
  }

  return {
    kind: 'buffered',
    connect(destination) { bus.connect(destination); },
    send(event) {
      if (disposed) return;
      // Batch the whole engine turn into one replacement buffer.
      if (!pending.length) queueMicrotask(refresh);
      pending.push(event);
    },
    dispose() {
      disposed = true;
      audio.removeEventListener('statechange', resume);
      clearTimeout(timer);
      pending.length = 0;
      source?.stop();
      bus.disconnect();
    },
  };
}
