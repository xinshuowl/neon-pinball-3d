import { createVoiceBank } from './flight-voices.js';
import { createXpTheme } from './flight-xp-theme.js';

const impacts = new Set(['flip', 'bumper', 'target', 'kick', 'sling', 'flag']);
const dynamic = new Set(['bumper', 'target', 'spot', 'sling']);
const routes = ['drain', 'portal', 'launch', 'ramp'];
const messages = ['over', 'promotion', 'complete', 'accept', 'select'];

// One context, with separate beds for SDL/rolling, travel/music and dry impacts.
// Each group can move out of the way without adding latency to the flippers.
export function createTableMix(audio, master, native) {
  const bank = createVoiceBank(audio);
  const nextTake = new Map();
  const background = audio.createGain();
  const accents = audio.createGain();
  background.connect(master);
  accents.connect(master);
  const samples = audio.createGain();
  samples.gain.value = 0.22;
  native.connect(samples).connect(background);

  const buffer = audio.createBuffer(1, audio.sampleRate, audio.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = audio.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const grit = audio.createBiquadFilter();
  grit.type = 'bandpass';
  grit.frequency.value = 260;
  grit.Q.value = 0.9;
  const rolling = audio.createGain();
  rolling.gain.value = 0;
  source.connect(grit).connect(rolling).connect(background);
  source.start();
  const hum = audio.createOscillator();
  hum.frequency.value = 73;
  const bed = audio.createGain();
  bed.gain.value = 0;
  hum.connect(bed).connect(background);
  hum.start();

  function play(name, bus, at, level = 1, force = 1) {
    const voice = audio.createBufferSource();
    const takes = bank.get(name);
    const index = nextTake.get(name) ?? 0;
    voice.buffer = takes[index];
    nextTake.set(name, (index + 1) % takes.length);
    const output = audio.createGain();
    if (dynamic.has(name)) {
      // A glancing hit excites less treble, not just a quieter copy.
      const contact = audio.createBiquadFilter();
      contact.type = 'lowpass';
      contact.frequency.value = 3000 + 7300 * force;
      contact.Q.value = -3;
      voice.connect(contact).connect(output);
      level *= 0.78 + 0.3 * force;
    } else voice.connect(output);
    output.gain.value = level;
    output.connect(bus);
    voice.start(at);
    return { name, voice, gain: output.gain, start: at, end: at + voice.buffer.duration };
  }
  function fade(sound, at) {
    if (!sound || at >= sound.end) return;
    sound.gain.setTargetAtTime(0, at, 0.004);
    sound.voice.stop(at + 0.024);
  }
  function duck(bus, at, level, until) {
    bus.gain.cancelScheduledValues(at);
    bus.gain.setTargetAtTime(level, at, 0.004);
    bus.gain.setTargetAtTime(1, until, 0.057);
  }

  let hits = [],
    returning,
    previous,
    route,
    message,
    recover = 0,
    lastHit = -1;
  function quiet(at = audio.currentTime) {
    for (const sound of [...hits, returning, route, message]) fade(sound, at);
    hits = [];
    nextTake.clear();
    returning = previous = route = message = undefined;
    lastHit = -1;
    recover = 0;
    for (const node of [rolling, bed]) node.gain.setTargetAtTime(0, at, 0.02);
    for (const bus of [background, accents]) {
      bus.gain.cancelScheduledValues(at);
      bus.gain.setTargetAtTime(1, at, 0.025);
    }
  }

  function cue(s, at = audio.currentTime) {
    const { status } = s;
    if (status !== previous?.status && (status === 'intro' || status === 'ready')) quiet(at);
    const prev = previous;
    previous = s;
    const speed = Math.min(1, s.ball.speed / 45);
    rolling.gain.setTargetAtTime(status === 'live' ? 0.052 * speed : 0, at, 0.047);
    grit.frequency.setTargetAtTime(190 + speed * 510 + (s.ball.field > 1 ? 220 : 0), at, 0.04);
    bed.gain.setTargetAtTime(status === 'ready' ? s.pull * 0.03 : 0, at, 0.08);
    hum.frequency.setTargetAtTime(65 + 110 * s.pull, at, 0.055);
    if (!s.events.length) return;

    // Reaching the rest stop must not cut off a ball hit or delay an award.
    if (s.events.includes('return')) {
      fade(returning, at);
      returning = play('return', master, at);
      if (s.events.length === 1) return;
    }
    const strikes = s.events.filter((event) => impacts.has(event));
    const travel = routes.find((event) => s.events.includes(event));
    const announcement = messages.find((event) => s.events.includes(event));
    if (strikes.length) {
      // No cooldown: every new strike speaks. Trim old tails, but keep the
      // first few ms of each attack and the target's second, mechanical click.
      for (const hit of hits) fade(hit, Math.max(at, hit.start + (hit.name === 'target' ? 0.043 : 0.012)));
      const gain = 1 / Math.sqrt(strikes.length);
      // Current speed already includes the rebound. Use the incoming frame
      // as a proxy for strength, never to infer a collision on its own.
      const force = Math.min(1, Math.max(0, (prev?.ball.speed ?? s.ball.speed) / 28));
      hits = strikes.map((name, i) => {
        // a_targ1..9 drop, a_targ10..22 flex. Both still light up as targets.
        if (name === 'target' && s.targets?.findIndex((up, j) => !up && prev?.targets?.[j]) >= 9)
          name = 'spot';
        return play(name, master, at + i * 0.009, gain, force);
      });
      lastHit = hits[hits.length - 1].start;
      duck(accents, at, 0.5, lastHit + 0.036);
    }
    if (travel) {
      fade(route, at);
      route = play(travel, accents, at);
    }
    // A rank-up is a completion with a coda, not two melodies in unison.
    // Don't let a new selection interrupt the cadence of a completed mission.
    if (
      announcement &&
      !(message && at < message.end && messages.indexOf(announcement) > messages.indexOf(message.name))
    ) {
      fade(message, at);
      const start = Math.max(at + (travel ? 0.085 : 0), lastHit + 0.069);
      message = play(announcement, accents, start);
    }
    // Leave room for the attack before bringing the lanes and roll back.
    // Repeated hits extend, rather than restart, this recovery.
    recover = Math.max(recover, at + 0.155, message?.end ?? 0, route?.end ?? 0);
    duck(background, at, 0.19, recover);
  }
  return { cue, quiet };
}

// Reuse SDL's context. Only a user gesture can unlock the game audio.
export function createAudio(button) {
  let iframe,
    direct = false,
    audio,
    master,
    mix,
    unlocked = false,
    nativeAttached = false;
  let muted = false, theme, themeBytes, pageHidden = false;
  let themeRequested = false, paused = false, xpEffects;
  try {
    muted = localStorage.getItem('orbit-sound') === 'off';
  } catch {}
  const volume = () => (muted || !unlocked ? 0 : direct ? 1 : 0.68);
  const update = () => {
    button.setAttribute('aria-pressed', String(muted));
    button.setAttribute('aria-label', muted ? '开启声音' : '静音');
    button.title = (muted ? '开启声音' : '静音') + ' (M)';
    if (master) master.gain.setTargetAtTime(volume(), audio.currentTime, 0.012);
  };
  function syncPlayback() {
    const active = !document.hidden && !pageHidden && document.hasFocus();
    // F3 stops music, but is not a WaveMix device deactivation. Leaving
    // the top-level game (not moving focus between its controls) is.
    xpEffects?.setActive(active);
    if (themeRequested && unlocked && !paused && active) theme?.play();
    else theme?.stop();
  }
  document.addEventListener('visibilitychange', syncPlayback);
  window.addEventListener('focus', syncPlayback);
  window.addEventListener('blur', syncPlayback);
  window.addEventListener('pagehide', () => { pageHidden = true; syncPlayback(); });
  window.addEventListener('pageshow', () => { pageHidden = false; syncPlayback(); });
  function attach() {
    if (nativeAttached) return;
    const module = iframe?.contentWindow?.Module;
    const sdl = module?.SDL2;
    const native = sdl?.audio?.scriptProcessorNode;
    if (!sdl?.audioContext || (!direct && !native)) return;
    if (!audio) {
      audio = sdl.audioContext;
      master = audio.createGain();
      master.gain.value = volume();
      master.connect(audio.destination);
      if (direct) {
        xpEffects = module.xpEffects;
        syncPlayback();
        xpEffects?.connect(master);
      }
      if (themeBytes) {
        theme = createXpTheme(audio, master, themeBytes);
        themeBytes = undefined;
        syncPlayback();
      }
      if (unlocked && !muted) audio.resume().catch(() => {});
    }
    // The prepared XP bus is live even if SDL hasn't started yet. Move
    // the SDL node (MIDI or fallback effects) onto that bus when it exists.
    if (!native) return;
    nativeAttached = true;
    native.disconnect();
    if (direct) native.connect(master);
    else mix = createTableMix(audio, master, native);
  }
  function setFrame(frame, nativeOnly = false, recording) {
    iframe?.contentWindow?.Module?.xpEffects?.dispose();
    theme?.stop();
    theme = undefined;
    themeBytes = recording;
    themeRequested = paused = false;
    const old = audio ?? iframe?.contentWindow?.Module?.SDL2?.audioContext;
    master?.disconnect();
    if (old && old.state !== 'closed') old.close().catch(() => {});
    audio = master = mix = xpEffects = undefined;
    nativeAttached = false;
    iframe = frame;
    direct = nativeOnly;
  }
  function setTransport(isPaused, restart) {
    paused = isPaused;
    if (restart) {
      themeRequested = true;
      theme?.stop();
    }
    syncPlayback();
  }
  function unlock() {
    if (!unlocked) {
      unlocked = true;
      update();
    }
    attach();
    syncPlayback();
    if (!muted && audio?.state === 'suspended') audio.resume().catch(() => {});
  }
  function toggle() {
    muted = !muted;
    if (muted) mix?.quiet();
    update();
    unlock();
    try {
      localStorage.setItem('orbit-sound', muted ? 'off' : 'on');
    } catch {}
  }
  button.addEventListener('click', toggle);
  update();
  function cue(s) {
    attach();
    if (!muted && unlocked) mix?.cue(s);
  }
  return { setFrame, setTransport, attach, unlock, toggle, cue, quiet: () => mix?.quiet() };
}
