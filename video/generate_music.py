import json
from pathlib import Path

import numpy as np
import soundfile as sf
from scipy.signal import butter, sosfilt

AUDIO_DIR = Path(__file__).parent / "audio"
MANIFEST = json.loads((AUDIO_DIR / "vo_manifest.json").read_text())
SR = 48000
TOTAL_DUR = MANIFEST["total_duration"]
N = int(round(TOTAL_DUR * SR))

rng = np.random.default_rng(42)


def lowpass(x, cutoff, order=3):
    sos = butter(order, min(cutoff, SR * 0.45), btype="low", fs=SR, output="sos")
    return sosfilt(sos, x)


def highpass(x, cutoff, order=2):
    sos = butter(order, max(20, cutoff), btype="high", fs=SR, output="sos")
    return sosfilt(sos, x)


def bandpass(x, low, high, order=2):
    sos = butter(order, [low, min(high, SR * 0.45)], btype="band", fs=SR, output="sos")
    return sosfilt(sos, x)


def midi_hz(m):
    return 440.0 * (2.0 ** ((m - 69.0) / 12.0))


def add_stereo(buf, start_s, sig_l, sig_r=None):
    if sig_r is None:
        sig_r = sig_l
    i0 = int(round(start_s * SR))
    if i0 >= buf.shape[0] or i0 + len(sig_l) <= 0:
        return
    src_start = max(0, -i0)
    dst_start = max(0, i0)
    length = min(len(sig_l) - src_start, buf.shape[0] - dst_start)
    if length > 0:
        buf[dst_start : dst_start + length, 0] += sig_l[src_start : src_start + length]
        buf[dst_start : dst_start + length, 1] += sig_r[src_start : src_start + length]


def epiano_note(freq, dur, vel=0.5):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    # Warm Rhodes-ish tone: fundamental + soft 2nd harmonic + gentle bell attack
    bell = np.exp(-t * 14.0) * np.sin(2 * np.pi * freq * 3.0 * t) * 0.14
    body = (
        np.sin(2 * np.pi * freq * t) * 0.72
        + np.sin(2 * np.pi * freq * 2.0 * t) * 0.18 * np.exp(-t * 2.5)
        + np.sin(2 * np.pi * (freq * 1.003) * t) * 0.16
    )
    attack = np.minimum(1.0, t / 0.012)
    env = attack * np.exp(-t * 1.15)
    # Soft tail fade
    tail = np.minimum(1.0, np.maximum(0.0, (dur - t) / 0.08))
    return (body + bell) * env * tail * vel


def pluck_note(freq, dur=0.45, vel=0.25):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    s = np.sin(2 * np.pi * freq * t) + 0.32 * np.sin(2 * np.pi * freq * 2.0 * t) * np.exp(-t * 10.0)
    env = np.minimum(1.0, t / 0.005) * np.exp(-t * 6.5)
    return s * env * vel


def bass_note(freq, dur, vel=0.42):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    s = np.sin(2 * np.pi * freq * t) * 0.85 + np.sin(2 * np.pi * freq * 2.0 * t) * 0.15
    env = np.minimum(1.0, t / 0.025) * np.exp(-t * 1.6) * np.minimum(1.0, (dur - t) / 0.06)
    return lowpass(s * env * vel, 260)


def kick(vel=0.55):
    dur = 0.24
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    freq = 115.0 * np.exp(-t * 26.0) + 46.0
    phase = 2 * np.pi * np.cumsum(freq) / SR
    s = np.sin(phase) * np.exp(-t * 14.0)
    click = rng.normal(0, 1, len(t)) * np.exp(-t * 220.0) * 0.18
    return (s + lowpass(click, 1800)) * vel


def rim_snare(vel=0.26):
    dur = 0.12
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    body = np.sin(2 * np.pi * 190.0 * t) * np.exp(-t * 55.0) * 0.55
    noise = bandpass(rng.normal(0, 1, len(t)), 1400, 5200) * np.exp(-t * 38.0) * 0.55
    return (body + noise) * vel


def hat(vel=0.10, open_hat=False):
    dur = 0.14 if open_hat else 0.055
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    decay = 20.0 if open_hat else 70.0
    noise = highpass(rng.normal(0, 1, len(t)), 6200) * np.exp(-t * decay)
    return noise * vel


def sfx_whoosh(dur=0.36, vel=0.22):
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    noise = rng.normal(0, 1, len(t))
    env = np.sin(np.pi * (t / dur)) ** 1.6
    s = bandpass(noise, 280, 1900) * env * vel
    pan = np.linspace(0.75, 0.25, len(t))
    return s * pan, s * (1.0 - pan)


def sfx_click(vel=0.28):
    dur = 0.045
    t = np.arange(int(dur * SR), dtype=np.float64) / SR
    s = np.sin(2 * np.pi * 1450 * t) * np.exp(-t * 140) * 0.6 + highpass(rng.normal(0, 1, len(t)), 2500) * np.exp(-t * 240) * 0.4
    return s * vel


def sfx_chime(vel=0.20):
    freqs = [midi_hz(77), midi_hz(81), midi_hz(84), midi_hz(88)]  # Fmaj7 sparkle
    dur = 1.2
    out_l = np.zeros(int(dur * SR), dtype=np.float64)
    out_r = np.zeros(int(dur * SR), dtype=np.float64)
    for i, f in enumerate(freqs):
        start = int(i * 0.055 * SR)
        t = np.arange(len(out_l) - start, dtype=np.float64) / SR
        tone = (np.sin(2 * np.pi * f * t) + 0.18 * np.sin(2 * np.pi * f * 2 * t)) * np.minimum(1, t / 0.006) * np.exp(-t * 3.4)
        p = 0.3 + 0.4 * (i / max(1, len(freqs) - 1))
        out_l[start:] += tone * (1 - p) * vel
        out_r[start:] += tone * p * vel
    return out_l, out_r


def build_music():
    music = np.zeros((N, 2), dtype=np.float64)
    bpm = 104.0
    beat = 60.0 / bpm
    bar = beat * 4.0

    # Warm, clever progression: Fmaj7 -> Dm9 -> Bbmaj7 -> C13sus
    chords = [
        {"bass": 41, "notes": [53, 57, 60, 64, 67], "arp": [69, 72, 76, 72]},  # Fmaj9
        {"bass": 38, "notes": [50, 53, 57, 60, 64], "arp": [67, 69, 72, 76]},  # Dm9
        {"bass": 46, "notes": [58, 62, 65, 69, 72], "arp": [69, 72, 74, 77]},  # Bbmaj9
        {"bass": 48, "notes": [55, 60, 62, 65, 69], "arp": [72, 74, 77, 79]},  # C13sus
    ]

    num_bars = int(np.ceil(TOTAL_DUR / bar)) + 1
    for b in range(num_bars):
        t0 = b * bar
        chord = chords[b % len(chords)]

        # Intro bar 0 is gentle (no drums)
        full_groove = b >= 1

        # Electric piano chord hits (beat 1 & gentle re-voice on 2.5)
        for j, m in enumerate(chord["notes"]):
            note_l = epiano_note(midi_hz(m), bar * 0.92, vel=0.068)
            note_r = epiano_note(midi_hz(m) * 1.0018, bar * 0.92, vel=0.068)
            strum = j * 0.016
            add_stereo(music, t0 + strum, note_l, note_r)

        if full_groove:
            # Subtle bass pulse
            b1 = bass_note(midi_hz(chord["bass"]), beat * 1.8, vel=0.22)
            b2 = bass_note(midi_hz(chord["bass"]), beat * 1.3, vel=0.16)
            add_stereo(music, t0, b1)
            add_stereo(music, t0 + beat * 2.5, b2)

            # Kalimba / pluck shimmer
            for step, offset in enumerate([0.5, 1.5, 2.5, 3.25]):
                p_note = pluck_note(midi_hz(chord["arp"][step % 4]), dur=0.42, vel=0.045)
                pan = 0.25 if step % 2 == 0 else 0.75
                add_stereo(music, t0 + beat * offset, p_note * (1 - pan), p_note * pan)

            # Pocket drums
            for k_off in [0.0, 2.5]:
                if k_off == 2.5 and b % 2 == 1:
                    continue
                add_stereo(music, t0 + beat * k_off, kick(0.32))
            if b % 2 == 0:
                add_stereo(music, t0 + beat * 1.75, kick(0.18))

            add_stereo(music, t0 + beat * 1.0, rim_snare(0.14))
            add_stereo(music, t0 + beat * 3.0, rim_snare(0.14))

            for h_idx in range(8):
                swing = 0.022 if h_idx % 2 == 1 else 0.0
                v = 0.048 if h_idx % 2 == 0 else 0.032
                is_open = h_idx == 7 and b % 4 == 3
                h = hat(v, open_hat=is_open)
                pan = 0.42 + 0.16 * (h_idx % 2)
                add_stereo(music, t0 + beat * (h_idx * 0.5) + swing, h * (1 - pan), h * pan)

    # Gentle stereo room smoothing via lowpass
    music[:, 0] = lowpass(music[:, 0], 11500)
    music[:, 1] = lowpass(music[:, 1], 11500)

    # Master fade in/out
    t_all = np.arange(N, dtype=np.float64) / SR
    fade_in = np.minimum(1.0, t_all / 0.8)
    fade_out = np.minimum(1.0, np.maximum(0.0, (TOTAL_DUR - t_all) / 2.2))
    music *= (fade_in * fade_out)[:, None]

    # Simple feedback shimmer delay (very subtle)
    delay_s = int(0.31 * SR)
    wet = np.zeros_like(music)
    wet[delay_s:, 0] = music[:-delay_s, 1] * 0.18
    wet[delay_s:, 1] = music[:-delay_s, 0] * 0.18
    music = music + wet

    # Add subtle transition whooshes at each scene boundary
    sfx = np.zeros((N, 2), dtype=np.float64)
    for sc in MANIFEST["scenes"][1:]:
        wl, wr = sfx_whoosh(dur=0.34, vel=0.14)
        add_stereo(sfx, max(0.0, sc["start"] - 0.16), wl, wr)

    # Subtle UI click accents for cursor actions in scene 3 and scene 5
    s3 = MANIFEST["scenes"][2]
    s5 = MANIFEST["scenes"][4]
    add_stereo(sfx, s3["start"] + 3.4, sfx_click(0.24))
    add_stereo(sfx, s5["start"] + 1.55, sfx_click(0.28))
    cl, cr = sfx_chime(0.11)
    add_stereo(sfx, s5["start"] + 2.35, cl, cr)

    # Final logo arrival sparkle
    s6 = MANIFEST["scenes"][5]
    cl2, cr2 = sfx_chime(0.09)
    add_stereo(sfx, s6["end"] - 2.6, cl2, cr2)

    # Load VO and build smooth sidechain ducking envelope
    vo, vo_sr = sf.read(AUDIO_DIR / "voiceover.wav", dtype="float64")
    assert vo_sr == SR
    if len(vo) < N:
        vo = np.pad(vo, (0, N - len(vo)))
    else:
        vo = vo[:N]

    # Envelope follower on VO for ducking
    vo_abs = np.abs(vo)
    win = int(0.14 * SR)
    kernel = np.hanning(win)
    kernel /= kernel.sum()
    vo_env = np.convolve(vo_abs, kernel, mode="same")
    speaking = np.clip((vo_env - 0.015) / 0.06, 0.0, 1.0)
    # Smooth release so music doesn't pump awkwardly between syllables
    rel_win = int(0.32 * SR)
    rel_k = np.hanning(rel_win)
    rel_k /= rel_k.sum()
    duck_curve = np.convolve(speaking, rel_k, mode="same")
    duck_gain = 0.56 - 0.34 * np.clip(duck_curve * 1.4, 0.0, 1.0)

    mix = music * duck_gain[:, None] + sfx + vo[:, None] * 0.96

    # Soft limiter
    peak = np.max(np.abs(mix))
    if peak > 0.92:
        mix = np.tanh(mix / peak * 1.05) * 0.91

    sf.write(AUDIO_DIR / "music_only.wav", music.astype(np.float32), SR)
    sf.write(AUDIO_DIR / "master_mix.wav", mix.astype(np.float32), SR)
    print(f"Wrote master_mix.wav ({TOTAL_DUR:.2f}s, peak={np.max(np.abs(mix)):.3f})")


if __name__ == "__main__":
    build_music()
