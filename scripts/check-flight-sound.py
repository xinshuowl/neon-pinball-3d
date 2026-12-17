"""Render the shipping 3D mixer in Chromium, without a mic, speakers or a game.

Requires a local dev server, Python Playwright and NumPy. The first section is
also exported for listening: five isolated cues and a short collision sequence.
"""

import base64
import os
import wave
from pathlib import Path

import numpy as np
from playwright.sync_api import sync_playwright

base = os.environ.get("FLIGHT_URL", "http://127.0.0.1:5173")
out = Path(__file__).resolve().parents[1] / "artifacts" / "flight-sound-preview.wav"

RENDER = """async rate => {
  const {createTableMix}=await import('/src/flight-sound.js');
  const audio=new OfflineAudioContext(1, rate*20, rate);
  const master=audio.createGain();
  master.gain.value=.68;
  master.connect(audio.destination);
  const native=audio.createConstantSource();
  native.offset.value=.5;
  native.start(14); native.stop(14.95);
  const mix=createTableMix(audio, master, native);
  const frame=(t,events,speed=0,targets)=>mix.cue({events,status:'live',pull:0,ball:{field:1,speed},targets},t);
  const cue=(t,...events)=>frame(t,events);
  cue(.20,'flip'); cue(.90,'bumper'); cue(1.60,'target'); cue(2.30,'portal'); cue(3.10,'complete');
  cue(4.40,'flip'); cue(4.61,'bumper'); cue(4.72,'bumper'); cue(4.80,'target','select');
  cue(5.11,'flip'); cue(5.28,'bumper'); cue(5.34,'target'); cue(5.42,'portal');
  cue(5.81,'complete'); mix.quiet(6.74);
  // The rest is test-only: former duplicate cues, simultaneous events, a burst
  // faster than a normal rally, a cut-off tune and a known background signal.
  cue(7.2,'ramp'); cue(7.8,'accept'); cue(8.4,'promotion','complete');
  cue(9.6,'promotion'); cue(10.85,'target','select');
  for(let i=0;i<12;i++)cue(11.2+i*.032,'bumper');
  cue(11.9,'flip','target','bumper','sling','kick','flag','complete','promotion');
  mix.quiet(12.15);
  cue(12.6,'complete'); cue(12.85,'select');
  cue(14.2,'flip');
  // Start each subtraction with the same take as the solo reference.
  mix.quiet(15.00); cue(15.10,'bumper'); cue(15.13,'flip');
  mix.quiet(15.42); cue(15.60,'target'); cue(15.62,'flip');
  mix.quiet(15.9);
  cue(16.0,'flip'); cue(16.2,'return');
  cue(16.4,'bumper'); cue(16.6,'bumper'); cue(16.8,'bumper');
  // Same post-impact telemetry, two different approach speeds, same take.
  for(const [t,speed] of [[17.2,3],[17.6,32]]){
    mix.quiet(t-.15);
    frame(t-.02,[],speed); cue(t,'bumper');
  }
  // Check the boundary between drop and fixed targets. Another drop target
  // is already down in both cases and must not re-trigger the latch.
  for(const [t,index] of [[18.0,8],[18.4,9]]){
    mix.quiet(t-.15);
    const targets=Array(22).fill(true); targets[0]=false;
    frame(t-.02,[],12,targets);
    frame(t,['target'],0,targets.map((v,i)=>v && i!==index));
  }
  cue(18.8,'target'); cue(18.82,'return');
  cue(19.3,'flip','return','bumper','select');
  const pcm=(await audio.startRendering()).getChannelData(0);
  const bytes=new Uint8Array(pcm.buffer);
  let encoded='';
  for(let i=0;i<bytes.length;i+=16384)encoded+=String.fromCharCode(...bytes.subarray(i,i+16384));
  return btoa(encoded);
}"""


def check(pcm, rate):
    def segment(t, length):
        start = round(t * rate)
        return pcm[start : start + round(length * rate)]

    def rms(t, length):
        x = segment(t, length)
        return np.sqrt(np.mean(x**2))

    def pitch(t, length):
        x = segment(t, length)
        spectrum = abs(np.fft.rfft(x * np.hanning(len(x))))
        return spectrum.argmax() * rate / len(x)

    def treble(t):
        x = segment(t, 0.012)
        power = abs(np.fft.rfft(x * np.hanning(len(x)))) ** 2
        return power[np.fft.rfftfreq(len(x), 1 / rate) > 3500].sum() / power.sum()

    assert np.isfinite(pcm).all() and np.max(abs(pcm)) < 0.96, "clipping or invalid PCM"
    assert rms(0.20, 0.018) > 10 * rms(0.26, 0.018), "dry flipper stop"
    assert 260 < pitch(0.90, 0.034) < 540, "spring body"
    assert pitch(1.60, 0.025) > 1400 and rms(1.637, 0.01) > 0.046, "ping + latch"
    assert pitch(2.345, 0.03) > pitch(2.414, 0.04) + 150, "descending cup"
    assert pitch(7.23, 0.035) < pitch(7.34, 0.035), "ramp travels upwards"
    assert rms(3.43, 0.12) > 7 * rms(8.13, 0.12), (
        "completion resolves after accept ends"
    )
    assert rms(7.899, 0.04) > 0.025, "accept confirmation"
    assert abs(rms(8.40, 0.63) - rms(9.60, 0.63)) < 0.002, "no doubled rank tune"
    assert rms(10.923, 0.024) > 0.03, "selection after latch"
    for i in range(12):
        assert rms(11.2 + i * 0.032, 0.01) > 0.09, f"missing strike {i}"
    assert rms(12.20, 0.25) < 0.0004, "quiet must cancel scheduled notes"
    assert rms(12.93, 0.12) > 0.026, "selection must not erase completion"
    assert np.mean(segment(14.29, 0.05)) < 0.3 * np.mean(segment(14.1, 0.05)), "duck"
    assert np.mean(segment(14.7, 0.1)) > 0.069, "background must recover"
    # Subtract the isolated flipper to measure precisely what survived of the
    # previous collision. Trim the old spring, but preserve the latch's click.
    remaining = segment(15.15, 0.02) - segment(0.22, 0.02)
    assert np.linalg.norm(remaining) < 0.20 * np.linalg.norm(segment(0.95, 0.02)), (
        "old bumper tail masked the new flipper"
    )
    latch = segment(15.636, 0.007) - segment(0.216, 0.007)
    assert np.corrcoef(latch, segment(1.636, 0.007))[0, 1] > 0.95, "lost the latch"
    assert 0.2 < rms(16.2, 0.02) / rms(16.0, 0.02) < 0.7, "lighter flipper return"
    takes = [segment(t, 0.03) for t in (16.4, 16.6, 16.8)]
    assert np.max(abs(np.corrcoef(takes) - np.eye(3))) < 0.9, "repeated identical pop"
    assert rms(17.6, 0.02) > rms(17.2, 0.02) * 1.2, "missing speed response"
    assert treble(17.6) > treble(17.2) * 1.5, (
        "force should change tone, not only volume"
    )
    assert rms(18.4, 0.013) > 0.05, "silent fixed target"
    assert rms(18.036, 0.012) > 3 * rms(18.436, 0.012), "fixed target has a latch"
    assert rms(18.837, 0.009) > 0.046, "return swallowed the drop target"
    print(
        f"{rate} Hz: peak {np.max(abs(pcm)):.3f}, contacts, force, routes, messages and ducking passed."
    )


with sync_playwright() as pw:
    browser = pw.chromium.launch()
    page = browser.new_page()
    page.route(
        "**/sound-test-host",
        lambda r: r.fulfill(content_type="text/html", body="<main></main>"),
    )
    page.goto(base + "/sound-test-host")
    for rate in (44100, 48000):
        pcm = np.frombuffer(base64.b64decode(page.evaluate(RENDER, rate)), dtype="<f4")
        check(pcm, rate)
    browser.close()

out.parent.mkdir(exist_ok=True)
with wave.open(str(out), "wb") as wav:
    wav.setparams((1, 2, rate, 0, "NONE", "not compressed"))
    wav.writeframes((pcm[: rate * 7] * 32767).round().astype("<i2").tobytes())
print("Preview:", out)
