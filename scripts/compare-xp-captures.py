"""Measure timing, tail length and levels in two lossless XP/game captures.

This is a diagnostic report, not an automatic sound-parity verdict. Pair the
same actions and use the same recording path, gain, channel count and rate.
"""

import argparse
import math
import sys
import wave
from array import array
from dataclasses import dataclass
from pathlib import Path


@dataclass(frozen=True)
class Burst:
    first: int
    last: int  # exclusive
    peak: int
    energy: int

    def rms(self, channels):
        return math.sqrt(self.energy / ((self.last - self.first) * channels))


def read_capture(path, floor_db, split_ms):
    with wave.open(str(path), 'rb') as wav:
        channels, rate = wav.getnchannels(), wav.getframerate()
        if wav.getsampwidth() != 2 or channels not in (1, 2):
            raise ValueError(f'{path}: expected 16-bit mono or stereo PCM WAV')
        step = max(1, round(rate / 1000))
        split = round(rate * split_ms / 1000)
        threshold = (32768 * 10 ** (floor_db / 20)) ** 2
        bursts = []
        first = last = peak = energy = quiet_peak = quiet_energy = cursor = 0
        for pcm in iter(lambda: wav.readframes(step), b''):
            data = array('h', pcm)
            if sys.byteorder != 'little':
                data.byteswap()
            size = len(data) // channels
            if not size or len(data) % channels:
                raise ValueError(f'{path}: partial PCM frame')
            power = sum(sample * sample for sample in data)
            highest = max(-min(data), max(data))
            if power >= threshold * len(data):
                if first == last or cursor - last >= split:
                    if first != last:
                        bursts.append(Burst(first, last, peak, energy))
                    first, peak, energy = cursor, highest, power
                else:
                    peak = max(peak, quiet_peak, highest)
                    energy += quiet_energy + power
                last = cursor + size
                quiet_peak = quiet_energy = 0
            elif first != last:
                quiet_peak = max(quiet_peak, highest)
                quiet_energy += power
            cursor += size
        if cursor != wav.getnframes():
            raise ValueError(f'{path}: truncated PCM data')
        if first != last:
            bursts.append(Burst(first, last, peak, energy))
        return channels, rate, bursts


def dbfs(sample):
    return 20 * math.log10(sample / 32768)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('xp', type=Path, help='original XP capture')
    parser.add_argument('browser', type=Path, help='3D game capture using local XP sounds')
    parser.add_argument('--floor-db', type=float, default=-50, help='shared 1 ms RMS gate in dBFS (default -50)')
    parser.add_argument('--split-ms', type=float, default=35, help='quiet gap that separates bursts (default 35)')
    parser.add_argument('--xp-trigger-ms', type=float, help='timestamp of an observed common input marker in the XP WAV')
    parser.add_argument('--browser-trigger-ms', type=float, help='timestamp of the same input marker in the browser WAV')
    args = parser.parse_args()
    if not -100 <= args.floor_db < 0 or not 1 <= args.split_ms <= 1000:
        parser.error('expected -100 <= floor-db < 0 and 1 <= split-ms <= 1000')
    markers = (args.xp_trigger_ms, args.browser_trigger_ms)
    if any(m is not None for m in markers) and not all(m is not None and math.isfinite(m) and m >= 0 for m in markers):
        parser.error('supply both trigger timestamps in ms, or neither')
    try:
        channels, rate, xp = read_capture(args.xp, args.floor_db, args.split_ms)
        browser_channels, browser_rate, browser = read_capture(args.browser, args.floor_db, args.split_ms)
    except (OSError, wave.Error, EOFError, ValueError) as error:
        parser.error(str(error))
    if (channels, rate) != (browser_channels, browser_rate):
        parser.error('use the same sample rate and channel count, without resampling or normalizing either capture')
    ms = 1000 / rate
    print(f'{rate} Hz / {channels}ch, gate {args.floor_db:g} dBFS, split {args.split_ms:g} ms')
    print(f'Bursts: XP {len(xp)}, browser {len(browser)}')
    if not xp or len(xp) != len(browser):
        print('Cannot pair bursts. Check the two takes or trim both to the same action; adjust the common gate if necessary.')
        for label, take in (('XP', xp), ('Browser', browser)):
            print(f"{label} onset (ms): " + ', '.join(f'{burst.first * ms:.1f}' for burst in take))
        return 1
    if markers[0] is None:
        markers = xp[0].first * ms, browser[0].first * ms
        print(f'First audible onset within file: XP {markers[0]:.1f} ms, browser {markers[1]:.1f} ms.')
        print('Start-aligned to that sound; absolute input latency is not measured without both trigger markers.')
    else:
        print('Onsets relative to the supplied input markers.')
    print(' #    XP onset  Web onset  Onset diff   XP tail  Web tail  Tail diff    Peak diff  RMS diff')
    print('          (ms)       (ms)        (ms)      (ms)      (ms)       (ms)        (dB)      (dB)')
    for i, (a, b) in enumerate(zip(xp, browser), 1):
        x, y = a.first * ms - markers[0], b.first * ms - markers[1]
        ta, tb = (a.last - a.first) * ms, (b.last - b.first) * ms
        peak, rms = dbfs(b.peak) - dbfs(a.peak), dbfs(b.rms(channels)) - dbfs(a.rms(channels))
        print(f'{i:2d} {x:10.1f} {y:10.1f} {y-x:+11.1f} {ta:9.1f} {tb:9.1f} {tb-ta:+10.1f} {peak:+11.2f} {rms:+9.2f}')
    print('Deltas are browser minus XP. Tail is the duration above the common gate including gaps within the burst.')
    print('These measurements do not establish identical waveform, music timbre or in-burst event order.')
    return 0


if __name__ == '__main__':
    sys.exit(main())
