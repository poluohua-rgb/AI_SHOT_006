#!/usr/bin/env python3
"""Hybrid end-card voice.

The harmonic resynthesis keeps the pitch contour, but only below 3 kHz,
tapered to nothing by 6 kHz, with about 0.6% pitch jitter. Unvoiced frames
of the pre-resynthesis take (HNR under +1 dB) pass through whole, and that
take's residual above 3 kHz passes through on the voiced frames.
"""

import wave
from pathlib import Path

import numpy as np

SR = 48000


def read_wav(path):
    with wave.open(str(path)) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768.0
        if w.getnchannels() > 1:
            x = x.reshape(-1, w.getnchannels()).mean(axis=1)
    return x


def write_wav(path, x):
    pcm = np.clip(x, -1, 1)
    pcm = (pcm * 32767.0).astype(np.int16)
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def hnr_at(x, a, frame):
    seg = x[a : a + frame]
    if len(seg) < frame:
        return -20.0
    seg = seg - np.mean(seg)
    energy = float(np.dot(seg, seg))
    if energy < 1e-8:
        return -20.0
    corr = np.correlate(seg, seg, mode="full")[frame - 1 :]
    lo, hi = int(SR / 520), int(SR / 140)
    k = lo + int(np.argmax(corr[lo:hi]))
    r = float(corr[k] / (corr[0] + 1e-12))
    r = min(max(r, 1e-4), 0.985)
    return 10.0 * np.log10(r / (1.0 - r))


def track_f0(x, frame=int(0.04 * SR), hop=int(0.005 * SR)):
    """Clean contour from the harmonic take. Held through gaps, clamped at 185 Hz."""
    times, hz, voiced = [], [], []
    prev = 280.0
    for a in range(0, len(x) - frame, hop):
        seg = x[a : a + frame]
        seg = seg - np.mean(seg)
        energy = float(np.dot(seg, seg))
        times.append((a + frame / 2) / SR)
        if energy < 1e-7:
            hz.append(prev)
            voiced.append(False)
            continue
        corr = np.correlate(seg, seg, mode="full")[frame - 1 :]
        lo, hi = int(SR / 520), int(SR / 150)
        k = lo + int(np.argmax(corr[lo:hi]))
        r = float(corr[k] / (corr[0] + 1e-12))
        if r < 0.35:
            hz.append(prev)
            voiced.append(False)
            continue
        f = SR / k
        cands = [c for c in (f, f / 2, f * 2) if 160 <= c <= 520]
        f = min(cands, key=lambda c: abs(np.log(c / prev))) if cands else prev
        prev = 0.65 * prev + 0.35 * f
        hz.append(max(185.0, prev))
        voiced.append(True)
    return np.array(times), np.array(hz), np.array(voiced)


def per_sample_f0(n, times, hz):
    if len(times) < 2:
        return np.full(n, 280.0)
    t = np.arange(n) / SR
    return np.interp(t, times, hz)


def jitter(f0, amount=0.006, seed=11):
    """Band-limited pitch jitter, rms `amount` as a fraction of f0."""
    rng = np.random.default_rng(seed)
    white = rng.normal(0, 1, len(f0))
    # Two poles near 18 Hz: cycle-to-cycle flutter, not a 25–110 Hz warble.
    a = np.exp(-2 * np.pi * 18 / SR)
    acc = 0.0
    slow = np.empty_like(white)
    for i, w in enumerate(white):
        acc = a * acc + (1 - a) * w
        slow[i] = acc
    acc = 0.0
    out = np.empty_like(white)
    for i, w in enumerate(slow):
        acc = a * acc + (1 - a) * w
        out[i] = acc
    out = out / (np.std(out) + 1e-12) * amount
    return f0 * (1.0 + out)


def harmonic_amps(x, times, hz, nfft=4096, hop=256):
    """Magnitude at each harmonic of the clean contour, up to 6.2 kHz."""
    window = np.hanning(nfft)
    cg = np.sum(window)
    n_h = 36
    amps = np.zeros((len(times), n_h))
    for i, (t, f0) in enumerate(zip(times, hz)):
        a = int(t * SR) - nfft // 2
        seg = np.zeros(nfft)
        src_a = max(0, a)
        src_b = min(len(x), a + nfft)
        dst_a = src_a - a
        dst_b = dst_a + (src_b - src_a)
        if src_b <= src_a:
            continue
        seg[dst_a:dst_b] = x[src_a:src_b]
        spec = np.abs(np.fft.rfft(seg * window))
        freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
        for h in range(1, n_h + 1):
            f = h * f0
            if f >= 6200:
                break
            k = int(np.argmin(np.abs(freqs - f)))
            k0, k1 = max(0, k - 1), min(len(spec), k + 2)
            mag = float(np.max(spec[k0:k1]))
            # Peak magnitude of a Hann-windowed sine is about A * cg / 2.
            amps[i, h - 1] = 2.0 * mag / cg
    return amps


def synth_harmonics(f0, times, amps, n):
    """Oscillator bank. Harmonics taper from full at 2.5 kHz to nothing at 6 kHz."""
    hop = int(0.005 * SR)
    y = np.zeros(n)
    n_h = amps.shape[1]
    phase = np.zeros(n_h)
    for i in range(len(times)):
        a = i * hop
        b = min(n, a + hop)
        if a >= n:
            break
        f = float(f0[a])
        for h in range(n_h):
            freq = (h + 1) * f
            if freq >= 6000:
                break
            if freq <= 2500:
                w = 1.0
            else:
                w = max(0.0, 1.0 - (freq - 2500) / (6000 - 2500))
            amp = amps[i, h] * w
            if amp < 1e-6:
                phase[h] += 2 * np.pi * freq * (b - a) / SR
                continue
            step = 2 * np.pi * freq / SR
            ph = phase[h] + step * np.arange(b - a)
            y[a:b] += amp * np.cos(ph)
            phase[h] = ph[-1] + step
    return y


def band_limit(x, f0, f1):
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    spec[(freqs < f0) | (freqs >= f1)] = 0
    return np.fft.irfft(spec, n=len(x))


def match_band(y, ref, f0, f1):
    """Frame gain so `y` follows `ref` inside one band. The contour stays put."""
    hop = int(0.01 * SR)
    yb, rb = band_limit(y, f0, f1), band_limit(ref, f0, f1)
    g = np.ones(len(y))
    for a in range(0, len(y) - hop, hop):
        ry = np.sqrt(np.mean(yb[a : a + hop] ** 2) + 1e-12)
        rr = np.sqrt(np.mean(rb[a : a + hop] ** 2) + 1e-12)
        if rr < 2e-4:
            continue
        g[a : a + hop] = np.clip(rr / ry, 0.5, 2.2)
    k = int(0.025 * SR)
    return y * np.convolve(g, np.ones(k) / k, mode="same")


def hnr_track(x, frame=int(0.04 * SR), hop=int(0.005 * SR)):
    hs = np.full(len(x), 12.0)
    for a in range(0, len(x) - frame, hop):
        hs[a : a + hop] = hnr_at(x, a, frame)
    return hs


def smooth_mask(mask):
    k = int(0.012 * SR)
    return np.clip(np.convolve(mask, np.ones(k) / k, mode="same"), 0, 1)


def shelf_high(x, gain_db, fc=3000):
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    g = 10 ** (gain_db / 20)
    knee = np.clip((freqs - (fc - 800)) / 1600, 0, 1)
    return np.fft.irfft(spec * (1 + (g - 1) * knee), n=len(x))


def breath(pre, n, seed):
    """Stochastic residual of the original take above 3 kHz.

    Cepstral envelope, not the harmonic rungs. It follows the take's own air.
    """
    rng = np.random.default_rng(seed)
    noise = rng.normal(0, 1, n)
    nfft, hop = 2048, 256
    window = np.hanning(nfft)
    y = np.zeros(n)
    norm = np.zeros(n)
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    for a in range(0, n - nfft, hop):
        mag = np.abs(np.fft.rfft(pre[a : a + nfft] * window)) + 1e-8
        cep = np.fft.irfft(np.log(mag))
        cep[24:-24] = 0
        env = np.exp(np.fft.rfft(cep).real)
        env = env / (np.mean(env[(freqs >= 3000) & (freqs < 8000)]) + 1e-8)
        env[freqs < 3000] = 0
        env[freqs > 13500] *= 0.2
        frame = np.fft.irfft(np.fft.rfft(noise[a : a + nfft] * window) * env)
        y[a : a + nfft] += frame * window
        norm[a : a + nfft] += window ** 2
    y /= np.maximum(norm, 1e-6)
    air = band_limit(pre, 3000, 12000)
    win = int(0.02 * SR)
    env_a = np.sqrt(np.convolve(air ** 2, np.ones(win) / win, mode="same") + 1e-12)
    env_n = np.sqrt(np.convolve(y ** 2, np.ones(win) / win, mode="same") + 1e-12)
    return y * env_a / (env_n + 1e-8)


def lowpass(x):
    spec = np.fft.rfft(x)
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    w = np.ones_like(freqs)
    knee = (freqs - 12000) / (16000 - 12000)
    w[freqs > 12000] = np.clip(1 - knee[freqs > 12000], 0.08, 1)
    w[freqs > 15000] = 0.04
    return np.fft.irfft(spec * w, n=len(x))


def micro_jitter(x, amount=0.006, seed=1):
    """0.6% rate flutter, duration unchanged. Not a phase-vocoder warp."""
    rng = np.random.default_rng(seed)
    spec = np.fft.rfft(rng.normal(0, 1, len(x)))
    freqs = np.fft.rfftfreq(len(x), 1.0 / SR)
    spec[(freqs < 6) | (freqs > 22)] = 0
    nse = np.fft.irfft(spec, n=len(x))
    nse = nse / (np.std(nse) + 1e-12) * amount
    pos = np.cumsum(1.0 + nse)
    pos = (pos - pos[0]) * (len(x) - 1) / (pos[-1] - pos[0] + 1e-12)
    return np.interp(pos, np.arange(len(x)), x)


def taper_rungs(x):
    """Harmonic rungs full through 2.5 kHz, down to the spectral floor by 6 kHz."""
    times, hz, _ = track_f0(x)
    f0 = per_sample_f0(len(x), times, hz)
    nfft, hop = 2048, 256
    window = np.hanning(nfft)
    y = np.zeros(len(x))
    norm = np.zeros(len(x))
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    for a in range(0, len(x) - nfft, hop):
        spec = np.fft.rfft(x[a : a + nfft] * window)
        mag = np.abs(spec) + 1e-12
        f = float(np.median(f0[a : a + nfft]))
        half = max(2, int(0.38 * f / (SR / nfft)))
        floor = mag.copy()
        for k in range(len(mag)):
            if freqs[k] < 2400:
                continue
            lo, hi = max(0, k - half), min(len(mag), k + half + 1)
            floor[k] = np.min(mag[lo:hi])
        w = np.ones(len(mag))
        above = (freqs > 2800) & (freqs < 7500)
        w[above] = np.clip(1.0 - (freqs[above] - 2800) / (6000 - 2800), 0, 1)
        # The floor of a pure stack is a hole. Keep at least -7 dB of the rung
        # so 3–6 kHz does not fall out, and the stripe still softens.
        floor = np.maximum(floor, mag * 0.45)
        new_mag = mag * w + floor * (1.0 - w)
        frame = np.fft.irfft(spec * (new_mag / mag), n=nfft)
        y[a : a + nfft] += frame * window
        norm[a : a + nfft] += window ** 2
    y /= np.maximum(norm, 1e-6)
    # The tail past the last hop stays, so the ending does not get cut.
    tail = (len(x) // hop) * hop
    if tail < len(x):
        y[tail:] = x[tail:]
    return y


def add_bursts(x, t0, events, seed):
    """Noise in 3.2–8 kHz on the unvoiced consonants. `duck` replaces the buzz."""
    rng = np.random.default_rng(seed)
    noise = band_limit(rng.normal(0, 1, len(x)), 3200, 8000)
    y = x.copy()
    for t_abs, dur, add_db, duck in events:
        a = int(round((t_abs - t0) * SR)) - int(0.01 * SR)
        b = a + int(dur * SR) + int(0.02 * SR)
        a, b = max(0, a), min(len(y), b)
        if b - a < 16:
            continue
        sl = y[a:b]
        band = band_limit(sl, 3200, 8000)
        base = np.sqrt(np.mean(band ** 2) + 1e-12)
        if base < 1e-5:
            base = np.sqrt(np.mean(sl ** 2) + 1e-12) * 0.08
        target = base * 10 ** (add_db / 20)
        ns = noise[a:b]
        ns = ns / (np.sqrt(np.mean(ns ** 2) + 1e-12)) * target
        env = np.hanning(b - a)
        if duck:
            keep = band_limit(sl, 0, 2000)
            y[a:b] = keep * (1 - 0.85 * env) + (ns + band_limit(sl, 2000, 3200) * 0.25) * env
        else:
            y[a:b] = sl + ns * env
    return y


def hybrid(harm, events, t0, seed):
    """Keep the resynthesis. Taper the rungs, flutter the pitch, lift consonants."""
    y = micro_jitter(harm, 0.006, seed)
    y = taper_rungs(y)
    # A little noise under the vowels, in the band that does not move 100–250 Hz,
    # so the tone is not a pure stack. Consonants are handled on their own.
    rng = np.random.default_rng(seed + 9)
    grain = band_limit(rng.normal(0, 1, len(y)), 500, 1100)
    env = np.sqrt(np.convolve(y ** 2, np.ones(int(0.03 * SR)) / int(0.03 * SR), mode="same") + 1e-12)
    genv = np.sqrt(np.convolve(grain ** 2, np.ones(int(0.03 * SR)) / int(0.03 * SR), mode="same") + 1e-12)
    y = y + grain * env / (genv + 1e-8) * 0.18
    y = add_bursts(y, t0, events, seed + 4)
    peak = np.max(np.abs(harm)) + 1e-8
    if np.max(np.abs(y)) > peak * 1.08:
        y *= peak * 1.08 / np.max(np.abs(y))
    return y


def main():
    root = Path("src/audio/voices")
    kingdom_events = [
        (51.43, 0.07, 7, False),
        (51.84, 0.11, 16, False),
        (52.08, 0.08, 6, False),
    ]
    rule_events = [
        (52.44, 0.07, 3, False),
        (52.66, 0.10, 10, False),
        (52.92, 0.08, 18, True),
    ]
    for name, t0, events, seed in (
        ("kingdom", 51.15, kingdom_events, 11),
        ("rule", 52.20, rule_events, 17),
    ):
        harm = read_wav(root / f"{name}.wav")
        y = hybrid(harm, events, t0, seed)
        write_wav(f"/tmp/{name}-hybrid.wav", y)
        print(name, "rms", round(10 * np.log10(np.mean(y * y) + 1e-12), 2),
              "was", round(10 * np.log10(np.mean(harm * harm) + 1e-12), 2))


if __name__ == "__main__":
    main()
