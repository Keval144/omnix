#!/usr/bin/env python3
"""Original synthesized score for the Omnix launch film (21.0s, 120 BPM, A minor).
Usage: /usr/bin/python3 work/make_audio.py  ->  work/audio/music.wav
"""
import numpy as np, wave, os, math

SR = 48000
DUR = 21.0
N = int(SR * DUR)
rng = np.random.default_rng(707)

L = np.zeros(N)
R = np.zeros(N)


def add(sig, start, gain=1.0, pan=0.0):
    i0 = int(round(start * SR))
    if i0 >= N:
        return
    seg = sig[: max(0, N - i0)] * gain
    a = math.sqrt((1 - pan) * 0.5) * math.sqrt(2)
    b = math.sqrt((1 + pan) * 0.5) * math.sqrt(2)
    L[i0:i0 + len(seg)] += seg * a * 0.7071
    R[i0:i0 + len(seg)] += seg * b * 0.7071


def tt(n):
    return np.arange(n) / SR


def midi(m):
    return 440.0 * 2 ** ((m - 69) / 12)


def env_ad(n, a=0.005, d=0.3):
    t = tt(n)
    return np.minimum(1, t / max(a, 1e-4)) * np.exp(-t / d)


def fade_tail(sig, ms=8):
    k = min(len(sig), int(SR * ms / 1000))
    if k > 1:
        sig[-k:] *= np.linspace(1, 0, k)
    return sig


def fftfilt(x, kind, fc, q=0.7, order=2):
    X = np.fft.rfft(x)
    f = np.fft.rfftfreq(len(x), 1 / SR)
    f = np.maximum(f, 1e-3)
    if kind == 'lp':
        H = 1 / np.sqrt(1 + (f / fc) ** (2 * order))
    elif kind == 'hp':
        H = np.sqrt((f / fc) ** (2 * order) / (1 + (f / fc) ** (2 * order)))
    else:  # bandpass
        H = 1 / np.sqrt((1 - (f / fc) ** 2) ** 2 + (f / (fc * q)) ** 2)
    return np.fft.irfft(X * H, n=len(x))


def noise(n):
    return rng.standard_normal(n)


# ------------------------------------------------------------------ drums
def kick(punch=1.0, length=0.42):
    n = int(length * SR)
    t = tt(n)
    f = 46 + 118 * np.exp(-t * 30) * punch
    ph = 2 * np.pi * np.cumsum(f) / SR
    body = np.sin(ph) * np.exp(-t / 0.15)
    click = fftfilt(noise(n), 'hp', 2500) * np.exp(-t / 0.004) * 0.22
    return fade_tail(body + click, 12)


def snare(length=0.26):
    n = int(length * SR)
    t = tt(n)
    nz = fftfilt(noise(n), 'bp', 1900, 0.9) * np.exp(-t / 0.085) * 0.9
    tone = np.sin(2 * np.pi * 185 * t) * np.exp(-t / 0.05) * 0.45
    return fade_tail(nz + tone, 10)


def clap(length=0.3):
    n = int(length * SR)
    t = tt(n)
    out = np.zeros(n)
    for d in (0.0, 0.011, 0.024):
        k = int(d * SR)
        e = np.exp(-tt(n - k) / 0.075) * (tt(n - k) < 0.24)
        out[k:] += fftfilt(noise(n - k), 'bp', 1300, 0.8) * e
    return fade_tail(out * 0.36, 10)


def hat(open_=False, bright=1.0):
    length = 0.22 if open_ else 0.07
    n = int(length * SR)
    t = tt(n)
    nz = fftfilt(noise(n), 'hp', 7200, order=3)
    return fade_tail(nz * np.exp(-t / (0.09 if open_ else 0.018)) * 0.5 * bright, 4)


def rim(length=0.07):
    n = int(length * SR)
    t = tt(n)
    return fade_tail((np.sin(2 * np.pi * 940 * t) + 0.5 * np.sin(2 * np.pi * 1410 * t)) * np.exp(-t / 0.012) * 0.35, 4)


# ------------------------------------------------------------------ tonal
def saw(ph):
    return 2 * (ph / (2 * np.pi) % 1.0) - 1


def bass_note(freq, length=0.42, bright=1.0):
    n = int(length * SR)
    t = tt(n)
    ph = 2 * np.pi * freq * t
    s = 0.65 * np.sin(ph) + 0.42 * saw(ph) + 0.18 * saw(ph * 2.003)
    s = fftfilt(s, 'lp', 180 + 520 * bright, order=2)
    e = np.minimum(1, t / 0.004) * np.exp(-t / 0.17)
    return fade_tail(s * e, 8) * 0.62


def pad_chord(notes, length, attack=0.25, release=0.8, bright=1500, detune=0.006):
    n = int(length * SR)
    t = tt(n)
    out = np.zeros(n)
    for m in notes:
        f = midi(m)
        for k, d in enumerate((-detune, 0.0, detune)):
            ph = 2 * np.pi * f * (1 + d) * t + k * 1.7
            out += saw(ph) * (0.9 if k == 1 else 0.55)
    out = fftfilt(out / (len(notes) * 2.1), 'lp', bright, order=2)
    a = np.minimum(1, t / attack)
    rel = np.clip((length - t) / release, 0, 1)
    return out * a * rel


def pluck(freq, length=0.45, bright=0.55, decay=0.16):
    n = int(length * SR)
    t = tt(n)
    ph = 2 * np.pi * freq * t
    s = np.sin(ph) * 0.7 + np.sin(2 * ph) * 0.25 * bright + np.sin(3 * ph) * 0.14 * bright + saw(ph) * 0.18 * bright
    s = fftfilt(s, 'lp', 900 + 4200 * bright, order=2)
    return fade_tail(s * np.minimum(1, t / 0.003) * np.exp(-t / decay), 10) * 0.5


def bell(freq, length=1.2, ratio=3.51, index=2.6, decay=0.34):
    n = int(length * SR)
    t = tt(n)
    mod = np.sin(2 * np.pi * freq * ratio * t) * index * np.exp(-t / 0.09)
    car = np.sin(2 * np.pi * freq * t + mod) + 0.35 * np.sin(2 * np.pi * freq * 2.003 * t) * np.exp(-t / 0.16)
    return fade_tail(car * np.minimum(1, t / 0.002) * np.exp(-t / decay), 20) * 0.42


def blip(freq, length=0.09, decay=0.025):
    n = int(length * SR)
    t = tt(n)
    return fade_tail(np.sin(2 * np.pi * freq * t) * np.exp(-t / decay) * 0.5, 4)


# ------------------------------------------------------------------ fx
def whoosh(length=0.7, rise=0.5, f0=300, f1=4200, shape='up'):
    n = int(length * SR)
    t = tt(n)
    p = t / length
    nz = noise(n)
    # sweep by crossfading several bandpasses
    bands = [300, 600, 1100, 1900, 3200, 5200, 8200]
    fpos = f0 + (f1 - f0) * (p if shape == 'up' else 1 - p)
    out = np.zeros(n)
    for fc in bands:
        w = np.exp(-((np.log2(fpos) - math.log2(fc)) ** 2) / 0.28)
        out += fftfilt(nz, 'bp', fc, 1.1) * w
    env = np.sin(np.pi * np.clip(p, 0, 1)) ** 1.6
    if shape == 'up':
        env = (p ** 2.2) * np.clip((1 - p) / 0.12, 0, 1) ** 0.9
    else:
        env = ((1 - p) ** 2.0) * np.clip(p / 0.06, 0, 1) ** 0.8
    return fade_tail(out * env, 10) * 0.75


def click(level=1.0):
    n = int(0.09 * SR)
    t = tt(n)
    c = fftfilt(noise(n), 'hp', 3000) * np.exp(-t / 0.0025) * 0.55
    c += np.sin(2 * np.pi * 1750 * t) * np.exp(-t / 0.011) * 0.45
    c += np.sin(2 * np.pi * 320 * t) * np.exp(-t / 0.022) * 0.35
    return fade_tail(c, 6) * 0.85 * level


def impact(length=2.2, sub=42, big=1.0):
    n = int(length * SR)
    t = tt(n)
    f = sub + 70 * np.exp(-t * 16)
    ph = 2 * np.pi * np.cumsum(f) / SR
    low = np.sin(ph) * np.exp(-t / 0.45) * 1.05
    crack = fftfilt(noise(n), 'bp', 2400, 0.6) * np.exp(-t / 0.05) * 0.5
    wash = fftfilt(noise(n), 'lp', 420, order=2) * np.exp(-t / 0.75) * 0.35
    return fade_tail((low + crack + wash) * big, 30)


def riser(length=1.2, f0=400, f1=3600):
    n = int(length * SR)
    t = tt(n)
    p = t / length
    nz = noise(n)
    out = np.zeros(n)
    for fc in (500, 900, 1600, 2800, 4600, 7400):
        w = np.exp(-((np.log2(f0 + (f1 - f0) * p ** 1.6) - math.log2(fc)) ** 2) / 0.4)
        out += fftfilt(nz, 'bp', fc, 1.0) * w
    ph = 2 * np.pi * np.cumsum(f0 + (f1 - f0) * p ** 2) / SR
    tone = np.sin(ph) * 0.16
    return fade_tail((out * 0.7 + tone) * (p ** 2.4), 8) * 0.7


# ================================================================== ARRANGEMENT
A1, A2, C3, D3, E3, F2, F3, G2, G3, A3, B3, C4, D4, E4, F4, G4, A4, B4, C5, D5, E5, F5, G5, A5, B5, C6, D6, E6, F6, G6, A6 = (
    33, 45, 48, 50, 52, 41, 53, 43, 55, 57, 59, 60, 62, 64, 65, 67, 69, 71, 72, 74, 76, 77, 79, 81, 83, 84, 86, 88, 89, 91, 93)

# ---------- pads ----------
add(pad_chord([A2, E3, A3, C4, E4], 3.25, attack=0.35, release=1.0, bright=1300), 0.0, 0.70)
add(pad_chord([F2, A3, C4, E4], 2.1, attack=0.15, release=0.7, bright=1700), 2.0, 0.55)
add(pad_chord([C3, G3, C4, E4], 2.05, attack=0.08, release=0.5, bright=2100), 4.0, 0.44)
add(pad_chord([G2, D3, G3, B3], 2.05, attack=0.08, release=0.5, bright=2100), 6.0, 0.44)
add(pad_chord([A2, E3, B3, C4, E4], 2.0, attack=0.08, release=0.45, bright=2300), 8.0, 0.48)

# 10.0-10.4 stillness: low drone swell
dn = int(0.5 * SR)
td = tt(dn)
drone = np.sin(2 * np.pi * 55 * td) * 0.5 + np.sin(2 * np.pi * 82.4 * td) * 0.2
drone *= np.sin(np.pi * np.clip(td / 0.5, 0, 1)) ** 0.7 * np.clip(td / 0.25, 0, 1)
add(drone, 9.95, 0.55)

# 10.4 payoff bloom
add(pad_chord([F2, C4, F4, A4, C5], 1.9, attack=0.04, release=0.75, bright=3200), 10.4, 0.80)
add(pad_chord([C3, G3, C4, E4, G4], 2.25, attack=0.10, release=0.55, bright=2500), 12.25, 0.56)
add(pad_chord([F2, C3, F3, A3, C4], 0.75, attack=0.06, release=0.45, bright=2400), 14.25, 0.50)
add(pad_chord([G2, D3, G3, B3, D4], 1.25, attack=0.05, release=0.5, bright=2800), 15.3, 0.58)
add(pad_chord([A2, E3, B3, C4, E4, G4], 4.4, attack=0.06, release=1.3, bright=2900), 16.5, 0.86)

# ---------- kicks ----------
for kt, g in [(0.0, 1.0), (1.0, 0.75), (1.5, 0.7), (2.0, 0.8), (2.5, 0.8)]:
    add(kick(1.0), kt, 0.85 * g)
for b in np.arange(3.0, 9.99, 0.5):
    g = 0.92 if abs((b * 2) % 2) < 1e-6 else 0.78
    add(kick(1.0), b, 0.86 * g)
for kt in [10.5, 11.0, 11.5]:
    add(kick(1.08), kt, 0.95)
for b in np.arange(12.0, 14.49, 0.5):
    add(kick(1.0), b, 0.88)
for b in [14.5, 15.5, 16.0, 16.25]:
    add(kick(1.0), b, 0.85)
for b, g in [(16.5, 1.05), (17.5, 0.55), (18.5, 0.6), (19.5, 0.66), (20.5, 0.45)]:
    add(kick(0.95), b, 0.82 * g)

# ---------- snares / claps ----------
for b in np.arange(0.5, 9.6, 1.0):
    add(snare(), b, 0.5)
    add(clap(), b, 0.55)
for b in [10.5, 11.0, 11.5]:
    add(snare(), b, 0.62)
    add(clap(), b, 0.62)
for b in np.arange(12.5, 14.49, 1.0):
    add(snare(), b, 0.46)
    add(clap(), b, 0.5)
# 15.5-16.5 snare build
roll_t = 15.5
step = 0.125
while roll_t < 16.48:
    g = 0.28 + 0.55 * ((roll_t - 15.5) / 1.0)
    add(snare(0.16), roll_t, g * 0.72)
    roll_t += step
    if roll_t > 16.0:
        step = 0.0625

# ---------- hats ----------
for b in np.arange(0.25, 10.0, 0.25):
    accent = 0.55 if abs((b * 4) % 2 - 1) < 0.01 else 0.32
    if b < 1.0:
        accent *= 0.55
    add(hat(False, 1.0), b, accent * 0.55, pan=0.22)
for b in np.arange(3.0, 9.99, 0.5):
    add(hat(True), b + 0.25, 0.34, pan=-0.2)
for b in np.arange(12.25, 14.5, 0.25):
    add(hat(False, 1.1), b, 0.36, pan=0.25)
    if b + 0.125 < 14.5:
        add(hat(False, 0.9), b + 0.125, 0.18, pan=-0.2)
for b in np.arange(15.5, 16.5, 0.125):
    add(hat(False, 1.1), b, 0.24 + 0.22 * (b - 15.5), pan=0.2)
for b in np.arange(16.75, 20.5, 0.5):
    add(hat(False, 0.9), b, 0.22, pan=0.18)
    add(hat(True, 0.8), b + 0.25, 0.14, pan=-0.22)

# ---------- bass ----------
def bass_run(t0, t1, root, step=0.25, gain=0.9, bright=0.8, octave_jump=False):
    t = t0
    i = 0
    while t < t1 - 1e-6:
        f = midi(root + (12 if (octave_jump and i % 4 == 3) else 0))
        add(bass_note(f, 0.4, bright), t, gain * (1.0 if i % 4 == 0 else 0.74))
        t += step
        i += 1


bass_run(3.0, 4.0, A1, 0.25, 0.86, 0.75)
bass_run(4.0, 6.0, F2, 0.25, 0.86, 0.8)
bass_run(6.0, 8.0, C3, 0.25, 0.86, 0.8, True)
bass_run(8.0, 10.0, A1, 0.25, 0.9, 0.85, True)
bass_run(10.5, 12.0, F2, 0.25, 0.95, 0.95)
bass_run(12.5, 14.25, C3, 0.25, 0.86, 0.8, True)
bass_run(14.25, 14.5, F2, 0.25, 0.82, 0.85)
bass_run(15.5, 16.5, G2, 0.25, 0.9, 0.95, True)
# finale sub pulse
for b in np.arange(16.5, 20.6, 0.5):
    add(bass_note(midi(A1), 0.9, 0.35), b, 0.56 * (1.0 if b < 19.6 else 0.65))

# ---------- arps / plucks ----------
def arp_seq(t0, t1, notes, step, gain, bright=0.6, decay=0.14, pan_w=0.35):
    t = t0
    i = 0
    while t < t1 - 1e-6:
        m = notes[i % len(notes)]
        add(pluck(midi(m), 0.42, bright, decay), t, gain * (1.0 if i % 4 == 0 else 0.78), pan=pan_w * (1 if i % 2 else -1))
        t += step
        i += 1


arp_seq(0.75, 3.0, [69, 76, 81, 84, 81, 76, 72, 76], 0.125, 0.34, 0.42, 0.13)
arp_seq(3.0, 4.0, [57, 64, 69, 72, 69, 64, 60, 64], 0.125, 0.22, 0.35, 0.1)
arp_seq(4.0, 6.0, [53, 60, 65, 69, 72, 69, 65, 60], 0.125, 0.20, 0.38, 0.1)
arp_seq(6.0, 8.0, [55, 60, 64, 67, 72, 67, 64, 60], 0.125, 0.20, 0.38, 0.1)
arp_seq(8.0, 10.0, [57, 64, 69, 72, 76, 72, 69, 64], 0.125, 0.22, 0.42, 0.1)
arp_seq(10.42, 11.75, [65, 72, 77, 81, 84, 81, 77, 72, 77, 84, 89, 84], 0.0833, 0.30, 0.62, 0.16)
arp_seq(12.25, 14.25, [60, 67, 72, 76, 79, 76, 72, 67], 0.125, 0.24, 0.5, 0.12)
arp_seq(14.25, 14.55, [65, 69, 72, 77, 72, 69], 0.05, 0.26, 0.58, 0.1)
arp_seq(15.35, 16.5, [67, 71, 74, 79, 74, 71, 74, 79, 83, 79, 74, 79], 0.0625, 0.24, 0.55, 0.1)
arp_seq(16.55, 20.4, [69, 76, 81, 83, 88, 84, 76, 81, 88, 83, 79, 84, 88, 91, 84, 88], 0.125, 0.25, 0.5, 0.18)
arp_seq(17.05, 20.0, [81, 88, 93, 88, 84, 91, 96, 91], 0.25, 0.20, 0.55, 0.22)

# ---------- impacts / transitions ----------
add(impact(2.4, 40, 1.0), 0.0, 0.85)
add(impact(1.4, 46, 0.55), 3.0, 0.55)
add(whoosh(0.55, 0.5, 300, 5400, 'up'), 2.52, 0.5)
add(whoosh(0.9, 0.5, 3200, 260, 'down'), 3.0, 0.36)
add(whoosh(0.44, 0.5, 5200, 240, 'down'), 10.0, 0.5)
# silence gap (drop): clear 10.05-10.38 mostly via arrangement; add reverse riser into payoff
add(riser(0.42, 220, 4200), 10.0, 0.62)
add(impact(2.0, 44, 1.0), 10.4, 0.95)
add(impact(1.3, 48, 0.6), 11.86, 0.6)
add(whoosh(0.6, 0.5, 500, 7000, 'up'), 11.7, 0.62)
add(whoosh(0.7, 0.5, 6200, 500, 'down'), 14.56, 0.58)
add(impact(1.4, 46, 0.66), 15.35, 0.5)
add(whoosh(0.45, 0.5, 500, 6500, 'up'), 16.38, 0.6)
add(impact(2.8, 38, 1.05), 16.5, 0.98)

# ---------- UI clicks (cursor) ----------
for ct, g in [(3.0, 1.0), (5.75, 0.9), (8.75, 0.9), (10.0, 1.0), (16.5, 1.0)]:
    add(click(), ct, 0.78 * g, pan=0.12)

# ---------- tile plucks (guide cascade) ----------
tile_notes = [69, 72, 74, 76, 79, 81, 84]
for i, m in enumerate(tile_notes):
    add(bell(midi(m), 0.75, 2.01, 1.4, 0.26), 12.25 + 0.125 * i, 0.42, pan=-0.35 + 0.12 * i)
add(bell(midi(81), 0.9, 2.01, 1.6, 0.3), 14.0, 0.34, pan=0.2)

# ---------- scan sweep ----------
sn = int(0.72 * SR)
ts = tt(sn)
ps = ts / 0.72
sweep_f = 480 * (3.4 ** ps)
sweep = np.sin(2 * np.pi * np.cumsum(sweep_f) / SR + 0.6 * np.sin(2 * np.pi * 11 * ts)) * 0.12
shim = np.zeros(sn)
for fc in (900, 1600, 2600, 4200, 6800):
    w = np.exp(-((np.log2(480 * 3.4 ** ps) - math.log2(fc)) ** 2) / 0.35)
    shim += fftfilt(noise(sn), 'bp', fc, 1.2) * w
scan = (sweep + shim * 0.55) * np.sin(np.pi * np.clip(ps, 0, 1)) ** 0.8
add(fade_tail(scan, 12), 13.3, 0.66, pan=0.25)

# ---------- lock chime + sparkle ----------
add(bell(midi(88), 1.3, 3.5, 2.2, 0.38), 10.94, 0.78, pan=0.08)
add(bell(midi(93), 1.0, 2.0, 1.5, 0.3), 10.96, 0.42, pan=-0.15)
add(bell(midi(100), 0.7, 1.0, 0.8, 0.2), 11.08, 0.26, pan=0.2)

# ---------- logo chime / pill / chips / shine ----------
add(bell(midi(81), 1.6, 3.01, 2.0, 0.5), 16.62, 0.62, pan=-0.1)
add(bell(midi(88), 1.5, 2.01, 1.7, 0.45), 16.72, 0.52, pan=0.14)
add(bell(midi(93), 1.4, 2.0, 1.4, 0.4), 16.84, 0.42, pan=0.0)
add(bell(midi(88), 0.9, 3.0, 1.8, 0.32), 17.72, 0.5, pan=0.0)
add(click(0.5), 17.72, 0.3, pan=0.0)
for i, f in enumerate([1760, 2093, 2349, 2637]):
    add(blip(f, 0.12, 0.035), 18.22 + 0.075 * i, 0.36, pan=-0.3 + 0.2 * i)
for i, m in enumerate([93, 96, 98, 100, 103, 105, 108]):
    add(bell(midi(m), 0.5, 1.0, 0.6, 0.15), 19.16 + 0.075 * i, 0.30, pan=-0.4 + 0.13 * i)

# ---------- global sidechain-ish pump helper applied to pads/arps? (skip; envelopes already shaped) ----------

# ================================================================== MASTER
dryL, dryR = L.copy(), R.copy()

# reverb send: high-passed copy convolved with stereo exponential noise IR
def reverb(x, seed, decay=1.15, length=1.9):
    r = np.random.default_rng(seed)
    n = int(length * SR)
    t = tt(n)
    ir = r.standard_normal(n) * np.exp(-t / decay)
    ir = fftfilt(ir, 'lp', 5200, order=2)
    ir[: int(0.012 * SR)] *= np.linspace(0, 1, int(0.012 * SR))
    ir /= np.sqrt(np.sum(ir ** 2))
    M = len(x) + n
    Y = np.fft.irfft(np.fft.rfft(x, M) * np.fft.rfft(ir, M), M)[: len(x)]
    return Y

sendL = fftfilt(dryL, 'hp', 320, order=1)
sendR = fftfilt(dryR, 'hp', 320, order=1)
wetL = reverb(sendL, 11)
wetR = reverb(sendR, 29)

# stereo widening of wet signal
mid = (wetL + wetR) * 0.5
outL = dryL + 0.19 * (0.7 * wetL + 0.3 * wetR)
outR = dryR + 0.19 * (0.7 * wetR + 0.3 * wetL)

# master highpass at 28 Hz
outL = fftfilt(outL, 'hp', 28, order=2)
outR = fftfilt(outR, 'hp', 28, order=2)

# gentle bus glue (tanh) + peak normalize
peak0 = max(np.max(np.abs(outL)), np.max(np.abs(outR)))
drive = 1.15
outL = np.tanh(outL / peak0 * drive)
outR = np.tanh(outR / peak0 * drive)

# fade in/out
fade_in = int(0.012 * SR)
outL[:fade_in] *= np.linspace(0, 1, fade_in)
outR[:fade_in] *= np.linspace(0, 1, fade_in)
fade_out = int(0.9 * SR)
outL[-fade_out:] *= np.linspace(1, 0, fade_out) ** 0.85
outR[-fade_out:] *= np.linspace(1, 0, fade_out) ** 0.85

# duration guard
outL = outL[:N]
outR = outR[:N]

# normalize peak to -1 dBFS
peak = max(np.max(np.abs(outL)), np.max(np.abs(outR)))
target = 10 ** (-1 / 20)
outL *= target / peak
outR *= target / peak

stereo = np.stack([outL, outR], axis=1)
pcm = (np.clip(stereo, -1, 1) * 32767).astype('<i2')
os.makedirs(os.path.join(os.path.dirname(__file__), 'audio'), exist_ok=True)
out_path = os.path.join(os.path.dirname(__file__), 'audio', 'music.wav')
with wave.open(out_path, 'wb') as w:
    w.setnchannels(2)
    w.setsampwidth(2)
    w.setframerate(SR)
    w.writeframes(pcm.tobytes())
rms = np.sqrt(np.mean(stereo ** 2))
print(f'wrote {out_path} {len(pcm)/SR:.3f}s peak={20*np.log10(peak):.2f}dB rms={20*np.log10(rms):.2f}dB')
