"""Composes and renders the background music into src/assets/music/<name>.mp3 (stereo) and checks it.

    blender --background --factory-startup --python scripts/audio/render-music.py -- [name ...]

Uses the instruments of render-sounds.py. Every piece starts and ends in silence: the game leaves a pause between two.
The random seed comes from the name, so a run reproduces the same music.
"""
import importlib.util
import os
import sys
import zlib

import aud
import numpy as np

sys.dont_write_bytecode = True  # no __pycache__ beside the scripts
HERE = os.path.dirname(os.path.abspath(__file__))
spec = importlib.util.spec_from_file_location('sounds', os.path.join(HERE, 'render-sounds.py'))
s = importlib.util.module_from_spec(spec)
spec.loader.exec_module(s)
OUT = os.path.join(s.ROOT, 'src', 'assets', 'music')
SR = s.SR
BITRATE = 80000
LEVEL = -23.0  # mean level after K-weighting, in dB: music lies under the effects


def hz(midi):
    return 440 * 2 ** ((midi - 69) / 12)


class Score:
    def __init__(self, sec):
        self.buf = np.zeros((s.n_of(sec) + s.n_of(4), 2))
        self.cache = {}

    def put(self, make, midi, sec, at, gain, pan=0.0):
        """One note; `make(freq, sec)` is played twice at most, the second time in another take."""
        key = (make, midi, round(sec, 3), s.rng.integers(2))
        if key not in self.cache:
            y = make(hz(midi), sec)
            self.cache[key] = y / (np.max(np.abs(y)) + 1e-9)
        y = self.cache[key] * gain * s.rng.uniform(0.9, 1.05)
        at = max(0.0, at + s.rng.uniform(-0.008, 0.008))
        i = s.n_of(at)
        m = min(len(y), len(self.buf) - i)
        angle = (pan + 1) * np.pi / 4
        self.buf[i:i + m, 0] += y[:m] * np.cos(angle)
        self.buf[i:i + m, 1] += y[:m] * np.sin(angle)

    def line(self, make, notes, at, unit, gain, pan=0.0, legato=1.05):
        """A melody: (midi or None, length in units)."""
        for midi, length in notes:
            if midi is not None:
                self.put(make, midi, length * unit * legato + 0.12, at, gain, pan)
            at += length * unit


def pad(f, sec):
    return s.strings(f, sec, min(0.7, sec / 3), min(0.9, sec / 3))


def violin(f, sec):
    return s.strings(f, sec, 0.11, 0.25)


def short(f, sec):
    return s.strings(f, sec, 0.02, 0.1)


def horn(f, sec):
    return s.brass(f, sec, 0.22, 0.09, 0.22)


def voice(f, sec):
    return s.choir(f, sec, min(1.2, sec / 3), min(1.6, sec / 3))


def harp(f, sec):
    # The string is a whole number of samples long, up to 20 cents off: played back at the speed that puts it in tune.
    y = s.pluck(f, sec, 0.9965, 0.35)
    actual = SR / (max(2, int(SR / f - 0.5)) + 0.5)
    return np.interp(np.arange(0, len(y) - 1, f / actual), np.arange(len(y)), y)


def glass(f, sec):
    return s.bell(f, sec, 1.4)


def kettle(f, sec):
    return s.timpani(f, sec)


def side(f, sec):
    return s.snare(sec, 0.5)


def low(f, sec):
    return s.drum(f, sec)


def chord(score, make, notes, sec, at, gain):
    for i, n in enumerate(notes):
        score.put(make, n, sec, at, gain, (i / max(1, len(notes) - 1) - 0.5) * 1.1)


def departure():
    """Strings and harp in D major, a horn sings in the middle: the map lies open."""
    beat = 60 / 84
    bar = 4 * beat
    D, A, Bm, G, Dd, Em, Aa = [38, 57, 62, 66], [37, 57, 61, 64], [35, 54, 62, 66], [43, 55, 59, 62], [42, 57, 62, 66], [40, 55, 59, 64], [45, 57, 61, 64]
    first, second, last = [D, A, Bm, G, Dd, G, Em, Aa], [Bm, G, D, A, Bm, G, Em, Aa], [D, A, Bm, G, Dd, G, Aa, D]
    sc = Score(27 * bar)
    for i, c in enumerate(first + second + last + [D]):
        chord(sc, pad, c, bar * (1.9 if i == 24 else 1.12), i * bar, 0.17)
        if i < 24:
            for k, n in enumerate((c[0] + 12, c[1], c[2], c[3], c[2] + 12, c[3], c[2], c[1])):
                sc.put(harp, n, 1.6, i * bar + k * beat / 2, 0.13 if i < 8 else 0.1, 0.45)
        if i >= 16 and i % 2 == 0:
            sc.put(kettle, 38 if i != 22 else 45, 1.4, i * bar, 0.16)
    sc.line(horn, [(66, 2), (64, 1), (62, 1), (62, 3), (64, 1), (66, 2), (69, 2), (64, 4), (66, 1.5), (67, 0.5), (69, 2), (71, 2), (69, 1), (67, 1), (67, 2), (66, 1), (64, 1), (64, 3), (None, 1)], 8 * bar, beat, 0.2, -0.3)
    top = [(69, 2), (66, 1), (69, 1), (64, 3), (61, 1), (62, 2), (66, 2), (71, 3), (69, 1), (69, 2), (66, 2), (67, 2), (71, 2), (73, 2), (69, 2), (74, 6)]
    sc.line(violin, top, 16 * bar, beat, 0.17, 0.2)
    sc.line(voice, [(c[2], 4) for c in last], 16 * bar, beat, 0.12, -0.2)
    return sc


def march():
    """A quiet march in G minor: low strings walk, the side drum is far off, horns have the tune."""
    beat = 60 / 100
    bar = 4 * beat
    Gm, Eb, Cm, D, Bb, F = [43, 55, 58, 62], [39, 55, 58, 63], [36, 55, 60, 63], [38, 54, 57, 62], [46, 53, 58, 62], [41, 53, 57, 60]
    plan = [Gm, Gm] + [Gm, Eb, Cm, D] + [Bb, F, Gm, D] + [Gm, Eb, Cm, D] + [Gm, Gm]
    sc = Score(33 * bar)
    for i in range(32):
        c = plan[i // 2]
        root = c[0]
        quiet = 0.7 if i < 4 or i >= 28 else 1.0
        if i < 31:
            for k, step in enumerate((0, 0, 7, 0, 12, 7, 0, 7)):
                sc.put(short, root + step, 0.26, i * bar + k * beat / 2, (0.2 if k % 4 == 0 else 0.13) * quiet, -0.25)
            for at, g in ((0, 1), (1, 0.5), (1.5, 0.35), (1.75, 0.45), (2, 0.8), (3, 0.5), (3.5, 0.4)):
                sc.put(side, 60, 0.2, i * bar + at * beat, 0.05 * g * quiet, 0.35)
        if i % 2 == 0:
            sc.put(kettle, 43 if root in (43, 39, 36) else 38, 1.2, i * bar, 0.17 * quiet)
            if i >= 4:
                chord(sc, pad, c[1:], 2 * bar * 1.05, i * bar, 0.1)
    theme = [(62, 1.5), (67, 0.5), (70, 2), (69, 1), (67, 1), (62, 2), (63, 1.5), (67, 0.5), (70, 2), (67, 4), (72, 1.5), (70, 0.5), (67, 2), (63, 2), (67, 2), (66, 2), (69, 2), (62, 3), (None, 1)]
    sc.line(horn, theme, 4 * bar, beat, 0.2, 0.15)
    sc.line(violin, [(65, 2), (70, 2), (74, 3), (72, 1), (72, 2), (69, 2), (65, 4), (67, 2), (70, 2), (74, 2), (70, 2), (69, 2), (66, 2), (62, 4)], 12 * bar, beat, 0.17, 0.3)
    sc.line(horn, theme, 20 * bar, beat, 0.18, -0.2)
    sc.line(voice, [(n - 12 if n else n, d) for n, d in theme], 20 * bar, beat, 0.12, 0.2)
    sc.put(pad, 43, 5, 30 * bar, 0.2)
    return sc


def sea():
    """Six eighths in E dorian: a harp rocks, a fiddle tells of it, the surf is never quite gone."""
    unit = 0.36
    bar = 6 * unit
    Em, D, G, A, C = [40, 52, 59, 64, 67], [38, 50, 57, 62, 66], [43, 50, 59, 62, 67], [45, 52, 57, 61, 64], [36, 52, 55, 60, 64]
    a, b = [Em, D, Em, D, G, D, A, Em], [C, G, D, Em, C, G, D, Em]
    plan = [Em, D, Em, D] + a + b + a + [Em, D, Em]
    sc = Score(33 * bar)
    for i, c in enumerate(plan):
        for k, n in enumerate((c[0], c[2], c[3], c[4], c[3], c[2])):
            sc.put(harp, n, 1.9, (i * 6 + k) * unit, 0.18 if k == 0 else 0.12, -0.4 + 0.1 * k)
        if i >= 4:
            chord(sc, pad, c[1:4], bar * 1.15, i * bar, 0.08)
        sc.put(pad, c[0], bar * 1.1, i * bar, 0.12)
    tune = [(71, 3), (76, 3), (74, 2), (73, 1), (69, 3), (67, 3), (71, 3), (69, 4), (66, 2), (67, 3), (71, 3), (74, 3), (69, 3), (73, 3), (76, 2), (73, 1), (71, 6)]
    sc.line(violin, tune, 4 * bar, unit, 0.18, 0.15)
    sc.line(violin, [(76, 3), (79, 3), (74, 4), (71, 2), (69, 3), (74, 3), (71, 6), (72, 3), (76, 3), (74, 3), (71, 3), (69, 3), (66, 3), (64, 6)], 12 * bar, unit, 0.18, 0.15)
    sc.line(violin, tune, 20 * bar, unit, 0.15, 0.3)
    sc.line(horn, [(n - 12, d) for n, d in tune], 20 * bar, unit, 0.13, -0.3)
    n = len(sc.buf)
    t = np.arange(n) / SR
    for ch in (0, 1):
        swell = (0.5 + 0.5 * np.sin(2 * np.pi * t / (4 * bar) + ch * 0.9)) ** 2
        sc.buf[:, ch] += s.band(s.rng.standard_normal(n), 200, 1800, 2) * swell * 0.02
    return sc


def night():
    """Hardly a tune: voices and low strings change slowly, a bell now and then, a drum like a heartbeat."""
    step = 6.5
    plan = [[33, 57, 60, 64, 71], [29, 53, 57, 60, 64], [36, 55, 60, 64, 67], [31, 55, 59, 62, 64], [33, 57, 60, 64, 67], [26, 53, 57, 62, 64], [28, 52, 57, 59, 64], [28, 52, 56, 59, 64], [29, 53, 57, 60, 67], [31, 55, 59, 62, 69], [33, 57, 60, 64, 71], [33, 52, 57, 60, 64]]
    sc = Score(len(plan) * step + 2)
    for i, c in enumerate(plan):
        sc.put(pad, c[0] + 12, step * 1.25, i * step, 0.2)
        chord(sc, voice, c[1:4], step * 1.3, i * step, 0.12)
        chord(sc, pad, c[2:], step * 1.25, i * step, 0.07)
        if i < len(plan) - 1:
            for k, at in enumerate((1.3, 3.1, 4.4)):
                if (i + k) % 3 != 1:
                    sc.put(glass, c[1 + (i + k) % 4] + 12, 3.0, i * step + at, 0.06, (-0.6, 0.5, 0.1)[k])
            for at in (0.0, 0.42, step / 2, step / 2 + 0.42):
                sc.put(low, 31, 0.6, i * step + at, 0.09)
    return sc


PIECES = {'departure': departure, 'march': march, 'sea': sea, 'night': night}


def weighted(x):
    """Mean power after the K-weighting of render-sounds.py, in dB."""
    f = np.fft.rfftfreq(len(x), 1 / SR)
    h = (f / 60) ** 2 / np.sqrt(1 + (f / 60) ** 4) * (1 + (10 ** (4 / 20) - 1) * (f / 1700) ** 2 / (1 + (f / 1700) ** 2))
    return 10 * np.log10(np.mean(np.fft.irfft(np.fft.rfft(x, axis=0) * h[:, None], len(x), axis=0) ** 2) + 1e-12)


def main(names):
    os.makedirs(OUT, exist_ok=True)
    ok = True
    for name in names or PIECES:
        s.rng = np.random.default_rng(zlib.crc32(name.encode()))
        dry = PIECES[name]().buf
        x = np.stack([s.band(s.room(dry[:, ch], 0.34, 2.4, 5000), 32, 13000, 2) for ch in (0, 1)], axis=1)
        x = x[:np.nonzero(np.max(np.abs(x), axis=1) > np.max(np.abs(x)) * 0.004)[0][-1]]
        x = s.limit(x * 10 ** ((LEVEL - weighted(x)) / 20))
        for edge, n in ((1, s.n_of(0.05)), (-1, s.n_of(2.5))):
            x[::edge][:n] *= (np.sin(np.linspace(0, np.pi / 2, n)) ** 2)[:, None]
        path = os.path.join(OUT, name + '.mp3')
        aud.Sound.buffer(x.astype(np.float32).copy(), SR).write(path, SR, 2, aud.FORMAT_FLOAT32, aud.CONTAINER_MP3, aud.CODEC_MP3, BITRATE)
        y = np.array(aud.Sound.file(path).data(), dtype=np.float64)
        peak, level, kb = np.max(np.abs(y)), weighted(y), os.path.getsize(path) / 1024
        fine = y.shape[1] == 2 and 50 < len(y) / SR < 110 and peak < 0.97 and abs(level - LEVEL) < 2 and kb < 1000 and abs(np.mean(y)) < 0.003 and np.max(np.abs(y[-200:])) < 0.01
        ok &= fine
        print(f'{name:10} {len(y) / SR:5.1f} s {kb:5.0f} KB peak {peak:.2f} level {level:.1f} {"OK" if fine else "FAIL"}', flush=True)
    return ok


if not main(sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []):
    sys.exit(1)
