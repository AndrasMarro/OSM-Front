"""Synthesises every sound effect of the game into src/assets/sounds/ (mono MP3, 44.1 kHz) and checks them.

    blender --background --factory-startup --python scripts/audio/render-sounds.py -- [--check]

Uses only Blender's Python (numpy, and aud for encoding). `--check` only analyses the files on disk.
The random seed comes from the file name, so a run reproduces the same sounds.
Files are `<name>.mp3`, or `<name>-<n>.mp3` for effects with variations; src/ui/sound.ts picks them up by name.
"""
import os
import sys
import zlib

import aud
import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT = os.path.join(ROOT, 'src', 'assets', 'sounds')
SR = 44100
BITRATE = 96000
MAX_TOTAL = 600 * 1024
# Loudest 100 ms of the K-weighted signal, in dB, per class.
LEVELS = {'ui': -23.0, 'piece': -19.0, 'battle': -17.0, 'big': -15.0, 'nuke': -11.0}
CEILING = 0.89

rng = np.random.default_rng(0)


# --- building blocks ---------------------------------------------------------------------------------------------

def n_of(sec):
    return int(sec * SR)


def times(sec):
    return np.arange(n_of(sec)) / SR


def add(buf, sig, at=0.0, gain=1.0):
    i = n_of(at)
    m = min(len(sig), len(buf) - i)
    if m > 0:
        buf[i:i + m] += sig[:m] * gain


def env(sec, attack, tau):
    """Raised-cosine attack, then exponential decay with time constant `tau`."""
    t = times(sec)
    a = np.clip(t / max(attack, 1 / SR), 0, 1)
    return (0.5 - 0.5 * np.cos(np.pi * a)) * np.exp(-np.maximum(t - attack, 0) / tau)


def hold(sec, attack, release):
    """A sustained note: smooth rise, level, smooth fall."""
    t = times(sec)
    a = np.clip(t / attack, 0, 1) * np.clip((sec - t) / release, 0, 1)
    return a * a * (3 - 2 * a)


def band(x, lo=0.0, hi=SR / 2, order=4):
    """Zero-phase Butterworth-like band filter in the frequency domain."""
    size = 1 << int(np.ceil(np.log2(len(x) * 2)))
    f = np.fft.rfftfreq(size, 1 / SR)
    h = np.ones_like(f)
    if lo > 0:
        h *= 1 / np.sqrt(1 + (lo / np.maximum(f, 1e-3)) ** (2 * order))
    if hi < SR / 2:
        h *= 1 / np.sqrt(1 + (f / hi) ** (2 * order))
    return np.fft.irfft(np.fft.rfft(x, size) * h, size)[:len(x)]


def noise(sec, lo=0.0, hi=SR / 2, order=3):
    x = band(rng.standard_normal(n_of(sec)), lo, hi, order)
    return x / (np.std(x) * 3 + 1e-9)


def sweep(x, f_from, f_to, q=2.0, curve=1.0):
    """Band-pass (state variable filter) whose resonance moves from f_from to f_to."""
    n = len(x)
    f = f_from * (f_to / f_from) ** (np.linspace(0, 1, n) ** curve)
    g = np.tan(np.pi * f / SR).tolist()
    k = 1 / q
    y = [0.0] * n
    s1 = s2 = 0.0
    for i, (v, gi) in enumerate(zip(x.tolist(), g)):
        a1 = 1 / (1 + gi * (gi + k))
        v3 = v - s2
        v1 = a1 * s1 + gi * a1 * v3
        v2 = s2 + gi * v1
        s1 = 2 * v1 - s1
        s2 = 2 * v2 - s2
        y[i] = v1 * k
    return np.array(y)


def glide(sec, f_from, f_to, tau):
    """A sine whose pitch falls (or rises) exponentially: thumps, drops, whistles."""
    t = times(sec)
    f = f_to + (f_from - f_to) * np.exp(-t / tau)
    return np.sin(2 * np.pi * np.cumsum(f) / SR)


def modal(sec, f0, partials, attack=0.0008):
    """Modal synthesis: a struck body as decaying partials (ratio, amplitude, decay seconds)."""
    t = times(sec)
    y = np.zeros_like(t)
    for ratio, amp, tau in partials:
        f = f0 * ratio * (1 + rng.uniform(-0.004, 0.004))
        if f < SR * 0.45:
            y += amp * np.sin(2 * np.pi * f * t) * np.exp(-t / tau)
    return y * np.clip(t / attack, 0, 1)


def wood(f0, sec=0.3, hard=0.5):
    """A knock on wood: the modes of a free bar plus the contact noise."""
    y = modal(sec, f0, [(1, 1, 0.055), (2.76, 0.55, 0.028), (5.4, 0.3, 0.014), (8.9, 0.16, 0.008), (1.58, 0.35, 0.04)])
    add(y, noise(0.02, 1500, 7000) * env(0.02, 0.0005, 0.003), 0, hard)
    return y


def metal(f0, sec=0.5, ring=0.18):
    """Small struck metal: brass, coins, steel."""
    y = modal(sec, f0, [(1, 1, ring), (1.47, 0.7, ring * 0.8), (2.09, 0.6, ring * 0.6), (2.56, 0.45, ring * 0.45),
                        (3.66, 0.3, ring * 0.3), (4.98, 0.2, ring * 0.2)])
    add(y, noise(0.01, 3000, 12000) * env(0.01, 0.0003, 0.0015), 0, 0.5)
    return y


def bell(f0, sec, ring=0.8):
    return modal(sec, f0, [(0.5, 0.25, ring * 1.3), (1, 1, ring), (1.19, 0.25, ring * 0.6), (1.5, 0.15, ring * 0.45),
                           (2.0, 0.45, ring * 0.5), (2.74, 0.25, ring * 0.3), (4.07, 0.12, ring * 0.18)], 0.003)


def pluck(freq, sec, damp=0.996, bright=0.5):
    """Karplus-Strong string."""
    size = max(2, int(SR / freq - 0.5))
    burst = band(rng.uniform(-1, 1, size * 4), 0, 1000 + 7000 * bright, 2)[:size]
    y = (burst - burst.mean()).tolist()
    for i in range(size, n_of(sec)):
        y.append(damp * 0.5 * (y[i - size] + y[i - size + 1 if i - size + 1 < i else i - size]))
    return np.array(y[:n_of(sec)])


def voices(sec, freq, count, harmonics, spectrum, vib=0.004, detune=0.004):
    """Additive ensemble: several detuned players, each with its own vibrato; spectrum(h, f, t) weighs harmonic h."""
    t = times(sec)
    y = np.zeros_like(t)
    for _ in range(count):
        rate = rng.uniform(4.6, 5.8)
        depth = vib * np.clip((t - 0.15) / 0.4, 0, 1)
        f = freq * (1 + rng.uniform(-detune, detune)) * (1 + depth * np.sin(2 * np.pi * rate * t + rng.uniform(0, 6.3)))
        phase = 2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 6.3)
        for h in range(1, harmonics + 1):
            if freq * h > 9000:
                break
            y += spectrum(h, freq * h, t) * np.sin(h * phase)
    return y / count


def brass(freq, sec, blare=1.0, attack=0.045, release=0.12, count=3):
    """Horns and trumpets: the tone gets brighter as it gets louder."""
    t = times(sec)
    open_ = np.clip(t / (attack * 1.8), 0, 1) ** 1.5 * (0.75 + 0.25 * np.exp(-t / 0.4))
    cutoff = freq * 1.5 + 2600 * blare * open_

    def spectrum(h, f, _):
        formant = 1 + 0.8 * np.exp(-((f - 1200) / 500) ** 2)
        return formant / h ** 0.7 / (1 + (f / cutoff) ** 4)

    y = voices(sec, freq, count, 30, spectrum)
    y *= hold(sec, attack, release)
    add(y, noise(0.08, freq * 2, 4000) * env(0.08, 0.01, 0.02), 0, 0.06)
    return y


def strings(freq, sec, attack=0.12, release=0.3):
    return voices(sec, freq, 4, 24, lambda h, f, t: 1 / h / (1 + (f / 2200) ** 2), 0.006, 0.007) * hold(sec, attack, release)


def choir(freq, sec, attack=0.25, release=0.5):
    """Voices singing "ah": harmonics shaped by three vowel formants."""
    def spectrum(h, f, _):
        a = sum(g * np.exp(-((f - c) / w) ** 2) for c, w, g in ((700, 180, 1.0), (1150, 220, 0.6), (2700, 350, 0.25)))
        return (a + 0.04) / h ** 0.4

    return voices(sec, freq, 6, 24, spectrum, 0.009, 0.008) * hold(sec, attack, release)


def timpani(freq, sec=1.0):
    y = modal(sec, freq, [(1, 1, 0.45), (1.5, 0.6, 0.3), (1.98, 0.4, 0.22), (2.44, 0.25, 0.16), (2.9, 0.15, 0.12)], 0.003)
    add(y, noise(0.06, 80, 1200) * env(0.06, 0.001, 0.012), 0, 0.5)
    return y


def snare(sec=0.22, snap=1.0):
    y = modal(sec, 185, [(1, 0.6, 0.05), (1.62, 0.4, 0.04), (2.4, 0.2, 0.03)])
    y += noise(sec, 1400, 9000, 2) * env(sec, 0.001, 0.045) * 0.9 * snap
    return y


def drum(freq=65, sec=0.6):
    y = glide(sec, freq * 2.2, freq, 0.03) * env(sec, 0.002, 0.16)
    add(y, noise(0.08, 100, 2500) * env(0.08, 0.001, 0.014), 0, 0.5)
    return y


def saturate(x, drive):
    x = x / (np.max(np.abs(x)) + 1e-9)
    return np.tanh(x * drive) / np.tanh(drive)


def debris(sec, rate, lo, hi, tau):
    """Falling stones and splinters: random short grains, thinning out."""
    y = np.zeros(n_of(sec))
    for at in rng.uniform(0.03, sec * 0.8, int(rate * sec)):
        g = noise(0.012, lo, hi) * env(0.012, 0.0005, rng.uniform(0.001, 0.004))
        add(y, g, at, rng.uniform(0.2, 1) * np.exp(-at / tau))
    return y


def blast(sec, size=1.0, crack=1.0, far=0.0):
    """An explosion: sharp front, a sub thump, a body whose resonance sinks, debris. Saturated."""
    y = np.zeros(n_of(sec))
    add(y, noise(0.05, 900, 9000 - 6000 * far) * env(0.05, 0.0006, 0.01), 0, 0.9 * crack)
    add(y, glide(sec, 130 / size, 38 / size ** 0.5, 0.11 * size) * env(sec, 0.004, 0.2 * size), 0, 1.0)
    body = sweep(rng.standard_normal(len(y)), 1900 - 1100 * far, 160, 0.8, 0.45)
    add(y, body * env(sec, 0.006, 0.19 * size), 0, 0.9)
    add(y, noise(sec, 40, 500) * env(sec, 0.015, 0.27 * size), 0, 0.5)
    add(y, noise(sec, 500, 3000) * env(sec, 0.004, 0.14 * size), 0, 0.5 * (1 - far))
    y = saturate(y, 2.2)
    add(y, debris(sec, 45, 900, 5000, 0.35 * size), 0, 0.18 * (1 - far))
    return y


def room(x, wet=0.18, rt=0.7, tone=4500):
    """Puts a dry sound in a room: a few early reflections and a decaying diffuse tail."""
    n = n_of(rt)
    t = np.arange(n) / SR
    ir = band(rng.standard_normal(n), 120, tone, 2) * np.exp(-6.9 * t / rt) * np.clip((t - 0.012) / 0.02, 0, 1)
    ir /= np.sqrt(np.sum(ir ** 2)) + 1e-9
    for d, g in ((0.0071, 0.5), (0.0113, -0.4), (0.0179, 0.33), (0.0263, -0.26), (0.0347, 0.2)):
        ir[n_of(d)] += g
    size = 1 << int(np.ceil(np.log2(len(x) + n)))
    tail = np.fft.irfft(np.fft.rfft(x, size) * np.fft.rfft(ir, size), size)[:len(x) + n]
    out = tail * wet
    out[:len(x)] += x
    return out


# --- the effects -------------------------------------------------------------------------------------------------
# Each returns (dry signal, room arguments, longest length in seconds).

def click(_):
    y = np.zeros(n_of(0.09))
    add(y, wood(1150, 0.07, 0.35))
    return y, (0.08, 0.15), 0.1


def order(_):
    y = np.zeros(n_of(0.4))
    add(y, wood(780, 0.15), 0, 0.5)
    add(y, pluck(392, 0.3, 0.995, 0.7), 0.0, 0.7)
    add(y, pluck(587, 0.3, 0.995, 0.7), 0.085, 0.8)
    return y, (0.14, 0.4), 0.42


def refuse(_):
    y = np.zeros(n_of(0.35))
    for at, f in ((0.0, 196), (0.11, 165)):
        add(y, wood(f, 0.2, 0.2), at, 0.8)
        add(y, brass(f, 0.12, 0.35, 0.012, 0.05, 2), at, 0.55)
    return y, (0.1, 0.3), 0.36


def build(v):
    y = np.zeros(n_of(0.6))
    for i, at in enumerate((0.0, 0.14 + 0.02 * v, 0.29)):
        add(y, wood(300 + 70 * ((i + v) % 3), 0.2, 0.8), at, 0.8 + 0.1 * i)
        add(y, drum(95, 0.18), at, 0.35)
    add(y, metal(1250 + 170 * v, 0.3, 0.09), 0.29, 0.28)
    return y, (0.18, 0.6), 0.75


def sell(_):
    y = np.zeros(n_of(0.9))
    for i, at in enumerate((0.0, 0.11, 0.19)):
        add(y, wood(420 - 80 * i, 0.2), at, 0.6)
    add(y, debris(0.45, 60, 700, 3500, 0.3), 0.0, 0.35)
    for at in (0.27, 0.33, 0.37, 0.46, 0.52, 0.63):
        add(y, metal(rng.uniform(2300, 3600), 0.25, 0.07), at + rng.uniform(-0.012, 0.012), rng.uniform(0.2, 0.42))
    return y, (0.14, 0.5), 0.95


def upgrade(_):
    y = np.zeros(n_of(1.0))
    add(y, wood(330, 0.2), 0.0, 0.6)
    add(y, metal(900, 0.3, 0.1), 0.08, 0.3)
    for i, f in enumerate((392, 494, 587)):
        add(y, pluck(f, 0.45, 0.996, 0.8), 0.08 + 0.09 * i, 0.55)
    add(y, brass(784, 0.42, 0.55, 0.05, 0.22), 0.34, 0.3)
    add(y, bell(1568, 0.5, 0.18), 0.34, 0.2)
    return y, (0.18, 0.7), 1.0


def place(v):
    y = np.zeros(n_of(0.3))
    f = (240, 275)[v]
    add(y, wood(f, 0.28, 0.9))
    add(y, wood(f * 2.3, 0.1, 0.5), 0.028 + 0.006 * v, 0.3)
    add(y, drum(120, 0.14), 0, 0.3)
    return y, (0.12, 0.35), 0.34


def dice(v):
    y = np.zeros(n_of(0.65))
    for die in range(2):
        at, gap, g = 0.01 + 0.035 * die, rng.uniform(0.1, 0.14), 1.0
        while at < 0.55 and gap > 0.012:
            add(y, modal(0.05, rng.uniform(2100, 3300), [(1, 1, 0.006), (1.63, 0.6, 0.004), (2.41, 0.4, 0.003)]), at, 0.6 * g)
            add(y, wood(rng.uniform(260, 430), 0.14, 0.35), at, 0.75 * g)
            at += gap
            gap *= rng.uniform(0.62, 0.8)
            g *= 0.82
    return y, (0.13, 0.35), 0.68


def hit(v):
    y = np.zeros(n_of(0.35))
    add(y, noise(0.04, 1200, 6000) * env(0.04, 0.0006, 0.008), 0, 0.7)
    add(y, drum(85 + 14 * v, 0.3), 0, 0.55)
    add(y, sweep(rng.standard_normal(n_of(0.3)), 1800 - 200 * v, 500, 1.0, 0.6) * env(0.3, 0.003, 0.07), 0, 1.8)
    add(y, debris(0.3, 60, 900, 4000, 0.12), 0, 0.5)
    return saturate(y, 1.8), (0.2, 0.55), 0.48


def explosion(v):
    return blast(1.3, (1.0, 1.2, 0.85)[v], (1.0, 0.7, 0.5)[v], (0, 0, 0.35)[v]), (0.2, 1.0, 3500), 1.5


def salvo(v):
    y = np.zeros(n_of(0.7))
    for at, g in ((0.0, 1.0), (0.11 + 0.03 * v, 0.75)):
        add(y, blast(0.4, 0.75 + 0.08 * v, 1.3), at, g)
        add(y, noise(0.18, 500, 2500) * env(0.18, 0.001, 0.035), at, g * 0.8)
    whistle = sweep(rng.standard_normal(n_of(0.4)), 2400 - 200 * v, 900, 14) * hold(0.4, 0.1, 0.2)
    add(y, whistle, 0.2, 0.22)
    return y, (0.18, 0.8, 3500), 0.8


def battle(v):
    y = np.zeros(n_of(0.6))
    add(y, metal(720 + 130 * v, 0.35, 0.09), 0.0, 0.45)
    add(y, drum(100, 0.25), 0.0, 0.8)
    for i, at in enumerate((0.09, 0.14, 0.2 + 0.03 * v)):
        add(y, snare(0.18), at, 0.35 + 0.12 * i)
    add(y, metal(930 - 90 * v, 0.3, 0.07), 0.23 + 0.03 * v, 0.3)
    add(y, blast(0.35, 1.0, 0.5, 0.8), 0.18, 0.4)
    return y, (0.2, 0.6), 0.7


def landing(v):
    y = np.zeros(n_of(1.0))
    # Surf, a keel grinding onto the beach, then boots and the ramp.
    add(y, sweep(rng.standard_normal(n_of(0.8)), 500, 2200, 0.9) * hold(0.8, 0.3, 0.4), 0.0, 0.8)
    add(y, noise(0.3, 150, 900) * hold(0.3, 0.05, 0.15) * (0.7 + 0.3 * np.sin(2 * np.pi * 38 * times(0.3))), 0.25, 0.5)
    add(y, drum(70, 0.4), 0.45, 1.0)
    add(y, wood(190, 0.3, 0.8), 0.45, 0.8)
    for at in ((0.62, 0.72, 0.84), (0.58, 0.75, 0.81, 0.93))[v]:
        add(y, drum(110 - 18 * v, 0.15), at, 0.45)
        add(y, noise(0.07, 700, 4000) * env(0.07, 0.002, 0.018), at, 0.3)
    return y, (0.16, 0.7), 1.15


def intercept(v):
    y = np.zeros(n_of(0.8))
    add(y, sweep(rng.standard_normal(n_of(0.3)), 500, 4200, 5) * hold(0.3, 0.12, 0.05), 0.0, 1.0)
    add(y, blast(0.5, 0.65 + 0.15 * v, 1.4 - 0.5 * v), 0.27, 1.0)
    add(y, metal(1650 - 420 * v, 0.4, 0.1), 0.27, 0.25)
    return y, (0.18, 0.8), 0.95


def attack(v):
    # Heard with every order to attack, so it is short and low: a field drum, boots, a gun far away. No fanfare.
    y = np.zeros(n_of(0.75))
    taps = (((0, 1), (0.13, 0.4), (0.2, 0.7)), ((0, 0.8), (0.1, 0.5), (0.3, 1)), ((0, 1), (0.24, 0.8)), ((0, 0.5), (0.07, 0.6), (0.14, 1)))[v]
    for at, g in taps:
        add(y, drum(78 + 9 * v, 0.35), at, g)
        add(y, snare(0.16, 0.6), at, g * 0.22)
    add(y, noise(0.3, 200, 1400) * hold(0.3, 0.1, 0.18), 0.12, 0.18)
    add(y, blast(0.45, 1.3, 0.0, 1.0), taps[-1][0] + 0.06, 0.3)
    return y, (0.2, 0.8, 3000), 0.85


def alarm(_):
    y = np.zeros(n_of(1.2))
    for at, f, g in ((0.0, 932.0, 1.0), (0.42, 698.0, 0.9)):
        ping = modal(0.6, f, [(1, 1, 0.16), (2.0, 0.18, 0.09), (3.01, 0.06, 0.05), (1.006, 0.5, 0.2)], 0.006)
        add(y, ping, at, g)
        add(y, ping, at + 0.17, g * 0.22)
        add(y, drum(58, 0.35), at, 0.5)
    return y, (0.26, 1.2), 1.35


def offer(_):
    y = np.zeros(n_of(1.1))
    add(y, bell(587.3, 0.9, 0.35), 0.0, 0.8)
    add(y, bell(880.0, 0.9, 0.4), 0.17, 0.7)
    add(y, strings(293.7, 0.8, 0.15, 0.4), 0.05, 0.12)
    return y, (0.2, 1.0), 1.25


def reward(_):
    # Gold bars set down one on the other, and a bright chord over them.
    y = np.zeros(n_of(1.3))
    for i, f in enumerate((2093.0, 2637.0, 3136.0)):
        add(y, metal(f, 0.5, 0.12), 0.07 * i, 0.5)
        add(y, wood(330 + 40 * i, 0.12, 0.4), 0.07 * i, 0.25)
    for i, f in enumerate((523.3, 659.3, 784.0, 1046.5)):
        add(y, bell(f, 1.0, 0.5), 0.2 + 0.05 * i, 0.5)
    return y, (0.2, 0.9), 1.35


def invite(_):
    # Somebody asks: two knocks and a rising call, twice, unlike anything of the battle.
    y = np.zeros(n_of(1.6))
    for at in (0.0, 0.62):
        for i, f in enumerate((659.3, 987.8)):
            add(y, bell(f, 0.8, 0.35), at + 0.14 + 0.13 * i, 0.7)
            add(y, pluck(f / 2, 0.5), at + 0.14 + 0.13 * i, 0.5)
        for i in range(2):
            add(y, wood(240, 0.14, 0.6), at + 0.07 * i, 0.6)
    return y, (0.2, 0.9), 1.6


def capital(_):
    y = np.zeros(n_of(2.0))
    # A horn falls, then the captor's trumpets answer.
    add(y, brass(349.2, 0.3, 0.6), 0.0, 0.7)
    add(y, brass(233.1, 0.55, 0.45, 0.05, 0.25), 0.26, 0.7)
    add(y, timpani(87.3, 0.9), 0.26, 0.8)
    for at in (0.64, 0.70, 0.76):
        add(y, snare(0.14), at, 0.3)
    for at, f, dur in ((0.82, 392.0, 0.14), (0.95, 493.9, 0.14), (1.08, 587.3, 0.6)):
        add(y, brass(f, dur + 0.03, 1.0, 0.03, 0.1 if dur < 0.3 else 0.3), at, 0.75)
    add(y, brass(196.0, 0.6, 0.7, 0.04, 0.3), 1.08, 0.5)
    add(y, timpani(98, 0.9), 1.08, 0.7)
    return y, (0.24, 1.3), 2.15


def conquer(v):
    y = np.zeros(n_of(1.0))
    for i, f in enumerate(((523.3, 659.3, 784.0), (587.3, 523.3, 784.0))[v]):
        add(y, brass(f, 0.13 if i < 2 else 0.45, 0.8, 0.025, 0.07 if i < 2 else 0.25), 0.09 * i, 0.55)
        add(y, pluck(f * 2, 0.35, 0.995, 0.9), 0.09 * i, 0.25)
    add(y, timpani(130.8, 0.6), 0.18, 0.5)
    for at in (0.2, 0.25, 0.33, 0.38, 0.47):
        add(y, metal(rng.uniform(2500, 3900), 0.25, 0.06), at, rng.uniform(0.12, 0.25))
    return y, (0.2, 0.8), 1.1


def victory(_):
    y = np.zeros(n_of(3.5))
    for at, f, dur in ((0.0, 392.0, 0.16), (0.18, 392.0, 0.12), (0.32, 392.0, 0.12), (0.46, 523.3, 0.55),
                       (1.05, 466.2, 0.22), (1.27, 523.3, 0.22)):
        add(y, brass(f, dur + 0.04, 1.0, 0.03, 0.09), at, 0.7)
        add(y, brass(f / 2, dur + 0.04, 0.7, count=2), at, 0.4)
    # The final chord: C major with brass, choir and a timpani roll.
    for f, g in ((130.8, 0.5), (261.6, 0.45), (329.6, 0.4), (392.0, 0.4), (523.3, 0.4), (659.3, 0.35)):
        add(y, brass(f, 1.95, 0.85, 0.07, 0.7), 1.5, g * 0.7)
    for f in (261.6, 329.6, 392.0, 523.3):
        add(y, choir(f, 2.0, 0.25, 0.7), 1.47, 0.25)
    add(y, timpani(98, 0.8), 0.0, 0.6)
    add(y, timpani(130.8, 0.8), 0.46, 0.8)
    for i, at in enumerate(np.arange(1.1, 1.5, 0.065)):
        add(y, timpani(98, 0.4), at, 0.2 + 0.06 * i)
    add(y, timpani(65.4, 1.6), 1.5, 1.1)
    add(y, noise(1.8, 3500, 11000, 2) * env(1.8, 0.005, 0.5), 1.5, 0.12)
    for at in (0.0, 0.18, 0.32, 0.39, 0.46):
        add(y, snare(0.18), at, 0.22)
    return y, (0.26, 1.8), 3.9


def defeat(_):
    y = np.zeros(n_of(3.2))
    for at, f, dur in ((0.0, 293.7, 0.65), (0.6, 277.2, 0.65), (1.2, 261.6, 0.65), (1.8, 220.0, 1.35)):
        release = 0.2 if dur < 1 else 0.9
        add(y, brass(f, dur, 0.3, 0.12, release), at, 0.5)
        add(y, strings(f * 1.5 if dur > 1 else f * 1.189, dur, 0.15, release), at, 0.3)
        add(y, strings(f / 2, dur, 0.15, release), at, 0.55)
    add(y, strings(73.4, 1.4, 0.2, 0.9), 1.8, 0.45)
    add(y, pluck(73.4, 1.2, 0.998, 0.3), 1.8, 0.5)
    add(y, timpani(73.4, 1.2), 0.0, 0.55)
    add(y, timpani(55, 1.4), 1.8, 0.8)
    return y, (0.28, 1.8, 2800), 3.6


def nuke(_):
    y = np.zeros(n_of(3.8))
    add(y, noise(0.08, 600, 11000) * env(0.08, 0.0008, 0.018), 0, 1.0)
    add(y, blast(1.6, 2.0, 1.0), 0.02, 1.0)
    add(y, glide(3.6, 90, 27, 0.6) * env(3.6, 0.02, 1.0), 0.02, 0.9)
    # The roar rolls on: low noise that swells and breathes, a middle band that sinks.
    t = times(3.6)
    swell = 1 + 0.45 * np.sin(2 * np.pi * 2.3 * t) * np.sin(2 * np.pi * 0.7 * t + 1)
    add(y, noise(3.6, 30, 260) * env(3.6, 0.25, 1.1) * swell, 0.1, 1.0)
    add(y, sweep(rng.standard_normal(len(t)), 1500, 220, 1.0, 0.6) * env(3.6, 0.15, 0.9) * swell, 0.12, 1.0)
    add(y, blast(1.2, 1.5, 0.4, 0.6), 0.75, 0.45)
    add(y, debris(3.0, 25, 700, 4000, 1.2), 0.3, 0.2)
    return saturate(y, 1.7), (0.24, 1.6, 3000), 4.0


def mirv(_):
    y = np.zeros(n_of(2.2))
    # Launch roar climbing, then the warheads separate with a high crack and fan out.
    t = times(1.45)
    flutter = 1 + 0.3 * np.sin(2 * np.pi * 27 * t + 3 * np.sin(2 * np.pi * 5 * t))
    add(y, sweep(rng.standard_normal(len(t)), 220, 1700, 1.1, 1.4) * hold(1.45, 0.25, 0.3) * flutter, 0, 1.0)
    add(y, noise(1.45, 35, 220) * hold(1.45, 0.15, 0.6), 0, 0.8)
    add(y, glide(1.45, 45, 110, 0.8) * hold(1.45, 0.1, 0.5), 0, 0.35)
    add(y, noise(0.06, 1800, 12000) * env(0.06, 0.0005, 0.012), 1.42, 1.4)
    add(y, blast(0.6, 0.6, 1.3), 1.43, 0.75)
    for i, at in enumerate((1.47, 1.52, 1.58, 1.63, 1.7)):
        add(y, glide(0.45, 3300 - 180 * i, 900, 0.3) * env(0.45, 0.01, 0.14), at, 0.09)
        add(y, noise(0.03, 2500, 9000) * env(0.03, 0.0005, 0.006), at, 0.45)
    return saturate(y, 1.6), (0.2, 1.1), 2.35


# name: (builder, level class, variations)
EFFECTS = {
    'click': (click, 'ui', 1), 'order': (order, 'ui', 1), 'refuse': (refuse, 'ui', 1),
    'build': (build, 'piece', 2), 'sell': (sell, 'piece', 1), 'upgrade': (upgrade, 'piece', 1),
    'place': (place, 'piece', 2), 'dice': (dice, 'piece', 2),
    'hit': (hit, 'battle', 3), 'battle': (battle, 'battle', 3), 'salvo': (salvo, 'battle', 3),
    'landing': (landing, 'battle', 2), 'intercept': (intercept, 'battle', 2),
    'reward': (reward, 'piece', 1), 'invite': (invite, 'battle', 1),
    'alarm': (alarm, 'battle', 1), 'offer': (offer, 'piece', 1), 'conquer': (conquer, 'battle', 2),
    'explosion': (explosion, 'big', 3), 'attack': (attack, 'piece', 4), 'capital': (capital, 'big', 1),
    'mirv': (mirv, 'big', 1), 'victory': (victory, 'big', 1), 'defeat': (defeat, 'battle', 1),
    'nuke': (nuke, 'nuke', 1),
}


def files():
    for name, (make, cls, count) in EFFECTS.items():
        for v in range(count):
            yield (name if count == 1 else f'{name}-{v + 1}'), make, cls, v


# --- mastering and analysis --------------------------------------------------------------------------------------

def loudness(x):
    """LUFS-like: the loudest 100 ms after K-weighting (high-pass near 60 Hz, +4 dB shelf above 1.7 kHz)."""
    size = 1 << int(np.ceil(np.log2(len(x) * 2)))
    f = np.fft.rfftfreq(size, 1 / SR)
    h = (f / 60) ** 2 / np.sqrt(1 + (f / 60) ** 4)
    h *= 1 + (10 ** (4 / 20) - 1) * (f / 1700) ** 2 / (1 + (f / 1700) ** 2)
    k = np.fft.irfft(np.fft.rfft(x, size) * h, size)[:len(x)]
    w = min(n_of(0.1), len(k))
    c = np.concatenate(([0.0], np.cumsum(k ** 2)))
    return 10 * np.log10(np.max(c[w:] - c[:-w]) / w + 1e-12)


def limit(x):
    """Leaves everything below the knee alone and bends peaks softly under the ceiling."""
    knee = 0.6
    a = np.abs(x)
    return np.where(a > knee, np.sign(x) * (knee + (CEILING - knee) * np.tanh((a - knee) / (CEILING - knee))), x)


def master(x, cls, longest):
    x = band(x, 28, 15000, 2)
    loud = np.nonzero(np.abs(x) > np.max(np.abs(x)) * 0.006)[0]
    x = x[:min(loud[-1] + 1, n_of(longest))].copy()
    gain = 1.0
    x /= np.max(np.abs(x)) + 1e-9
    for _ in range(8):
        gain *= 10 ** ((LEVELS[cls] - loudness(limit(x * gain))) / 20)
    x = limit(x * gain)
    head, tail = n_of(0.001), min(n_of(0.25), len(x) // 4)
    x[:head] *= np.linspace(0, 1, head)
    x[-tail:] *= np.cos(np.linspace(0, np.pi / 2, tail)) ** 2
    return x


def render():
    global rng
    os.makedirs(OUT, exist_ok=True)
    for f in os.listdir(OUT):
        if f.endswith('.mp3'):
            os.remove(os.path.join(OUT, f))
    for stem, make, cls, v in files():
        rng = np.random.default_rng(zlib.crc32(stem.encode()))
        dry, space, longest = make(v)
        x = master(room(dry, *space), cls, longest)
        aud.Sound.buffer(x.astype(np.float32).reshape(-1, 1), SR).write(
            os.path.join(OUT, stem + '.mp3'), SR, 1, aud.FORMAT_FLOAT32, aud.CONTAINER_MP3, aud.CODEC_MP3, BITRATE)
        print('rendered', stem, flush=True)


def check():
    problems, total = [], 0
    print(f"{'file':14}{'class':7}{'sec':>6}{'KB':>7}{'peak':>6}{'level':>7}{'rms':>7}{'centr':>7}{'<120':>6}{'.5-3k':>6}"
          f"{'dc':>9}{'first':>7}{'last':>7}")
    for stem, _, cls, _v in files():
        path = os.path.join(OUT, stem + '.mp3')
        if not os.path.exists(path):
            problems.append(f'{stem}: missing')
            continue
        x = np.array(aud.Sound.file(path).data(), dtype=np.float64)[:, 0]
        size = os.path.getsize(path)
        total += size
        power = np.abs(np.fft.rfft(x)) ** 2
        f = np.fft.rfftfreq(len(x), 1 / SR)
        share = lambda lo, hi: power[(f >= lo) & (f < hi)].sum() / power.sum()
        peak, level, dc = np.max(np.abs(x)), loudness(x), np.mean(x)
        rms = 10 * np.log10(np.mean(x ** 2) + 1e-12)
        centroid = (f * np.sqrt(power)).sum() / np.sqrt(power).sum()
        low, mid = share(0, 120), share(500, 3000)
        print(f'{stem:14}{cls:7}{len(x) / SR:6.2f}{size / 1024:7.1f}{peak:6.2f}{level:7.1f}{rms:7.1f}{centroid:7.0f}'
              f'{low * 100:5.0f}%{mid * 100:5.0f}%{dc:9.5f}{abs(x[0]):7.4f}{abs(x[-1]):7.4f}')
        for bad, why in ((peak >= 0.99, 'clipping'), (rms < -45, 'silent'), (abs(x[0]) > 0.02, 'click at start'),
                         (abs(x[-1]) > 0.005, 'click at end'), (abs(dc) > 0.003, 'DC offset'),
                         (abs(level - LEVELS[cls]) > 2, f'level {level:.1f}, class {cls} wants {LEVELS[cls]}'),
                         # Blasts must thump on speakers and still be heard on a laptop.
                         (stem.startswith(('explosion', 'nuke')) and (low < 0.05 or mid < 0.02), 'weak low or mid band')):
            if bad:
                problems.append(f'{stem}: {why}')
    print(f'total {total / 1024:.0f} KB (limit {MAX_TOTAL // 1024})')
    if total > MAX_TOTAL:
        problems.append('total size over the limit')
    for p in problems:
        print('FAIL', p)
    print('check', 'FAILED' if problems else 'OK', flush=True)
    return not problems


# render-music.py borrows the instruments.
if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else []
    if '--check' not in args:
        render()
    if not check():
        sys.exit(1)
