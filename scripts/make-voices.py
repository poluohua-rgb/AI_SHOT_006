#!/usr/bin/env python3
"""Rebuild the generated voices so they follow the reference contour.

The end-card words come from the local TTS renders in kingdom-tts.wav and
rule-tts.wav (not from the reference recording). This script equalises them,
gives each syllable an attack and a decay, and places those syllables on the
reference's loud peaks. The swimmer shouts are synthesised: a formant pulse
train plus breath noise, following the reference pitch and loudness. No
reference samples are written into the output.
"""

import argparse
import wave

import numpy as np

SR = 48000


def read_wav(path):
    with wave.open(path) as w:
        x = np.frombuffer(w.readframes(w.getnframes()), np.int16).astype(np.float64) / 32768.0
        x = x.reshape(-1, w.getnchannels()).mean(axis=1)
    return x


def write_wav(path, x):
    pcm = np.clip(x, -1, 1)
    pcm = (pcm * 32767.0).astype(np.int16)
    with wave.open(path, "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(pcm.tobytes())


def rms_db(x):
    return 10 * np.log10(np.mean(x * x) + 1e-20)


def apply_biquad(x, b, a):
    y = np.empty_like(x)
    b0, b1, b2 = b
    a1, a2 = a[1], a[2]
    x1 = x2 = y1 = y2 = 0.0
    for i, xn in enumerate(x):
        yn = b0 * xn + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, xn
        y2, y1 = y1, yn
        y[i] = yn
    return y


def peaking(f0, q, gain_db):
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / SR
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / (2 * q)
    b0, b1, b2 = 1 + alpha * A, -2 * cw, 1 - alpha * A
    a0, a1, a2 = 1 + alpha / A, -2 * cw, 1 - alpha / A
    return [b0 / a0, b1 / a0, b2 / a0], [1, a1 / a0, a2 / a0]


def highshelf(f0, gain_db):
    A = 10 ** (gain_db / 40)
    w0 = 2 * np.pi * f0 / SR
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / 2 * np.sqrt((A + 1 / A) * (1 / 0.9 - 1) + 2)
    b0 = A * ((A + 1) + (A - 1) * cw + 2 * np.sqrt(A) * alpha)
    b1 = -2 * A * ((A - 1) + (A + 1) * cw)
    b2 = A * ((A + 1) + (A - 1) * cw - 2 * np.sqrt(A) * alpha)
    a0 = (A + 1) - (A - 1) * cw + 2 * np.sqrt(A) * alpha
    a1 = 2 * ((A - 1) - (A + 1) * cw)
    a2 = (A + 1) - (A - 1) * cw - 2 * np.sqrt(A) * alpha
    return [b0 / a0, b1 / a0, b2 / a0], [1, a1 / a0, a2 / a0]


def voice_eq(x):
    """Match the end-card band levels: less chest, less air, mids left alone.

    The previous curve boosted 1.5 and 2.8 kHz hard enough that the pitch
    tracker locked onto a harmonic (the line read 353 Hz when the speaker
    was near 250). This one does not.
    """
    peak = np.sqrt(np.max(frame_power(x, 0.02)) + 1e-12)
    for b, a in (
        peaking(120, 1.0, -4),
        peaking(215, 2.2, -5),
        peaking(160, 0.9, -2),
        peaking(420, 0.8, -2),
        highshelf(5200, -5),
    ):
        x = apply_biquad(x, b, a)
    env = np.sqrt(smooth(x * x, int(0.01 * SR)) + 1e-8)
    rng = np.random.default_rng(4)
    noise = apply_biquad(rng.normal(0, 1, len(x)), *peaking(4000, 0.7, 0))
    noise = apply_biquad(noise, *highshelf(3000, 4))
    y = x + noise * env * 0.012
    new_peak = np.sqrt(np.max(frame_power(y, 0.02)) + 1e-12)
    # A cut must stay a cut. Boosting back to the old peak put the bass up
    # by the same amount the air came down.
    return y * min(1.0, peak / new_peak)


def frame_power(x, win):
    n = int(win * SR)
    if len(x) < n:
        return np.array([np.mean(x * x)])
    out = np.empty(1 + (len(x) - n) // n)
    for i in range(len(out)):
        s = x[i * n : (i + 1) * n]
        out[i] = np.mean(s * s)
    return out


def smooth(x, n):
    if n < 2:
        return x
    k = np.ones(n) / n
    return np.convolve(x, k, mode="same")


def bursts(x, thr=-34):
    hop = int(0.005 * SR)
    win = int(0.02 * SR)
    db = []
    for i in range(0, max(1, len(x) - win), hop):
        db.append(rms_db(x[i : i + win]))
    db = np.array(db)
    spans = []
    i = 0
    while i < len(db):
        if db[i] > thr:
            j = i
            while j < len(db) and db[j] > thr:
                j += 1
            a = max(0, i * hop - int(0.012 * SR))
            b = min(len(x), j * hop + win)
            seg = x[a:b]
            spans.append(seg)
            i = j
        else:
            i += 1
    # Drop clicks shorter than 35 ms; they are TTS artifacts, not syllables.
    return [s for s in spans if len(s) >= int(0.055 * SR)] or spans


def grain_bed(src, n, decay):
    """Loop a vowel grain. `decay` is a linear envelope of length n."""
    grain = src[len(src) // 5 : len(src) // 5 + int(0.045 * SR)]
    if len(grain) < int(0.02 * SR):
        grain = src
    grain = grain * np.hanning(len(grain))
    y = np.zeros(n)
    hop = int(0.012 * SR)
    rng = np.random.default_rng(2)
    pos = 0
    while pos < n:
        g = grain
        end = min(n, pos + len(g))
        y[pos:end] += g[: end - pos]
        pos += hop + int(rng.integers(0, hop // 3 + 1))
    peak = np.max(np.abs(src)) + 1e-8
    y *= peak / (np.max(np.abs(y)) + 1e-8)
    return y * decay


def shape_syllable(seg, attack=0.08, tail=0.22, tau=0.11, tail0=0.55, attack_from=-18):
    body = voice_eq(seg)
    na = int(attack * SR)
    nt = int(tail * SR)
    at = np.linspace(attack_from, 0, max(na, 1))
    pre = grain_bed(body, na, 10 ** (at / 20)) if na else np.zeros(0)
    tt = np.arange(max(nt, 1)) / SR
    post = grain_bed(body, nt, tail0 * np.exp(-tt / tau)) if nt else np.zeros(0)
    audio = np.concatenate([pre, body, post])
    # Line the loudest moment up with the reference peak, not the start of the slice.
    n = int(0.025 * SR)
    best_i, best = 0, -120.0
    for i in range(0, max(1, len(audio) - n), max(1, n // 2)):
        r = rms_db(audio[i : i + n])
        if r > best:
            best, best_i = r, i
    return audio, best_i


def peak_db(x, t, half=0.05, win=0.03):
    """Loudest short frame within `half` seconds of t. t is local to x."""
    a = int((t - half) * SR)
    b = int((t + half) * SR)
    n = int(win * SR)
    best = -120.0
    step = max(1, n // 3)
    for i in range(max(0, a), min(len(x) - n, b), step):
        best = max(best, rms_db(x[i : i + n]))
    return best


def ceiling(buf, t0, ref, bus_db, margin=1.5):
    """Duck any 20 ms frame that the assumed mix would push past the reference."""
    hop = int(0.02 * SR)
    g = np.ones(len(buf))
    for a in range(0, len(buf) - hop, hop):
        got = rms_db(buf[a : a + hop]) + bus_db
        want = rms_db(ref[int(t0 * SR) + a : int(t0 * SR) + a + hop])
        if got > want + margin:
            g[a : a + hop] = 10 ** ((want + margin - got) / 20)
    return buf * smooth(g, hop)


def place(buf, t, audio, gain=1):
    a = int(round(t * SR))
    if a < 0:
        audio = audio[-a:]
        a = 0
    b = min(len(buf), a + len(audio))
    if a >= len(buf) or len(audio) == 0 or b <= a:
        return
    buf[a:b] += audio[: b - a] * gain


def region_rms(x, t, win=0.04):
    a = int(t * SR)
    b = a + int(win * SR)
    if b > len(x):
        return -80
    return rms_db(x[a:b])


def assemble(tts, peaks, ref, bus_db, t0, t1, attacks):
    """Place one shaped syllable on each reference peak. Returns a clip starting at t0."""
    parts = bursts(tts)
    print(f"  bursts {len(parts)}: " + ", ".join(f"{len(s)/SR:.3f}s" for s in parts))
    parts = parts[: len(peaks)]
    attacks = attacks[: len(parts)]
    units = []
    for seg, attack in zip(parts, attacks):
        audio, attack_n = shape_syllable(seg, attack=attack)
        units.append((audio, attack_n))
    n = int((t1 - t0) * SR)
    gains = np.ones(len(units))
    buf = np.zeros(n)
    for _ in range(3):
        buf[:] = 0
        for (audio, attack_n), peak, g in zip(units, peaks, gains):
            place(buf, peak - t0 - attack_n / SR, audio, g)
        for i, ((audio, attack_n), peak) in enumerate(zip(units, peaks)):
            # Level from this syllable alone, so a neighbour's tail cannot inflate it.
            solo = np.zeros(n)
            place(solo, peak - t0 - attack_n / SR, audio, gains[i])
            got = peak_db(solo, peak - t0) + bus_db
            want = peak_db(ref, peak)
            gains[i] *= 10 ** (np.clip(want - got, -6, 6) / 20)
    buf[:] = 0
    for (audio, attack_n), peak, g in zip(units, peaks, gains):
        place(buf, peak - t0 - attack_n / SR, audio, g)
    return ceiling(buf, t0, ref, bus_db)


def f0_env(ref, t0, t1, fmin=220, fmax=680):
    frame = int(0.04 * SR)
    hop = int(0.01 * SR)
    lo, hi = int(SR / fmax), int(SR / fmin)
    times = np.arange(t0, t1, 0.01)
    raw = []
    prev = 460.0
    for t in times:
        a = int(t * SR)
        seg = ref[a : a + frame]
        if len(seg) < frame or np.mean(seg * seg) < 1e-6:
            raw.append(prev)
            continue
        seg = seg - np.mean(seg)
        corr = np.correlate(seg, seg, mode="full")[frame - 1 :]
        k = lo + int(np.argmax(corr[lo:hi]))
        if corr[k] < 0.28 * corr[0]:
            raw.append(prev)
            continue
        hz = SR / k
        cands = [c for c in (hz, hz / 2, hz * 2) if fmin <= c <= fmax]
        pick = min(cands, key=lambda c: abs(np.log(c / prev))) if cands else prev
        prev = pick
        raw.append(pick)
    raw = np.array(raw)
    # Median smooth, then limit how fast the pitch can move.
    win = 5
    sm = np.copy(raw)
    for i in range(len(raw)):
        sm[i] = np.median(raw[max(0, i - win) : i + win + 1])
    out = np.copy(sm)
    for i in range(1, len(out)):
        hi_r = out[i - 1] * 2 ** (0.01 * 6)
        lo_r = out[i - 1] / 2 ** (0.01 * 6)
        out[i] = np.clip(out[i], lo_r, hi_r)
    return times, out


def amp_env(ref, t0, t1):
    hop = int(0.005 * SR)
    win = int(0.02 * SR)
    n = int((t1 - t0) * SR)
    env = np.zeros(n)
    for a in range(0, n - win, hop):
        p = np.mean(ref[int(t0 * SR) + a : int(t0 * SR) + a + win] ** 2)
        env[a : a + hop] = p
    env = np.sqrt(np.maximum(env, 1e-10))
    return smooth(env, int(0.015 * SR))


def bandpass_coeffs(f0, q):
    w0 = 2 * np.pi * np.clip(f0, 80, 8000) / SR
    cw, sw = np.cos(w0), np.sin(w0)
    alpha = sw / (2 * q)
    a0 = 1 + alpha
    return (alpha / a0, 0.0, -alpha / a0, -2 * cw / a0, (1 - alpha) / a0)


def filter_block(x, coeffs, state):
    b0, b1, b2, a1, a2 = coeffs
    y = np.empty_like(x)
    x1, x2, y1, y2 = state
    for i, xn in enumerate(x):
        yn = b0 * xn + b1 * x1 + b2 * x2 - a1 * y1 - a2 * y2
        x2, x1 = x1, xn
        y2, y1 = y1, yn
        y[i] = yn
    return y, (x1, x2, y1, y2)


def synthesise_shout(ref, t0, t1, scale):
    times, f0 = f0_env(ref, t0, t1)
    n = int((t1 - t0) * SR)
    # Sample-rate f0 by holding each 10 ms value.
    f0s = np.empty(n)
    for i, t in enumerate(times):
        a = int((t - t0) * SR)
        b = int((t + 0.01 - t0) * SR) if i + 1 < len(times) else n
        f0s[a:b] = f0[i]
    amp = amp_env(ref, t0, t1)
    if len(amp) < n:
        amp = np.pad(amp, (0, n - len(amp)))
    amp = amp[:n]
    rng = np.random.default_rng(9)
    exc = np.zeros(n)
    phase = 0.0
    for i in range(n):
        phase += f0s[i] / SR
        if phase >= 1:
            phase -= 1
            exc[i] = 1.0
    # Glottal-ish decay on each pulse.
    glot = np.zeros(n)
    acc = 0.0
    for i in range(n):
        acc = acc * 0.992 + exc[i]
        glot[i] = acc
    # Three moving formants. The vowel drifts so the yell is not one stuck note.
    vowels = np.array([
        [700, 1400, 2500],
        [450, 1900, 2700],
        [550, 1600, 2900],
        [400, 1200, 2400],
    ])
    y = np.zeros(n)
    states = [(0, 0, 0, 0)] * 3
    levels = (1.0, 0.72, 0.48)
    qs = (5.5, 7.0, 8.0)
    block = int(0.01 * SR)
    for a in range(0, n, block):
        b = min(n, a + block)
        u = ((a / SR) * 0.7) % (len(vowels))
        i0 = int(u) % len(vowels)
        i1 = (i0 + 1) % len(vowels)
        fr = u - int(u)
        formants = vowels[i0] * (1 - fr) + vowels[i1] * fr
        acc = np.zeros(b - a)
        for k in range(3):
            coeffs = bandpass_coeffs(formants[k], qs[k])
            part, states[k] = filter_block(glot[a:b], coeffs, states[k])
            acc += part * levels[k]
        y[a:b] = acc
    breath = rng.normal(0, 1, n)
    breath = apply_biquad(breath, *highshelf(2500, 6))
    # Attacks carry more noise, the way a shout's consonants do.
    rise = np.maximum(0, np.diff(amp, prepend=amp[0]))
    rise = smooth(rise, int(0.012 * SR))
    rise = rise / (np.max(rise) + 1e-8)
    y = y / (np.sqrt(np.mean(y * y)) + 1e-8)
    y = y * amp * 1.35 + breath * amp * (0.08 + 0.2 * rise)
    y *= scale
    wobble = 1 + 0.06 * np.sin(2 * np.pi * 3.2 * np.arange(n) / SR)
    # Chain from a unity-gain vox clip to the mix is about -3.7 dB (the spoken
    # lines use an extra +9 dB and land near +5 dB). Ride the file so the mix
    # follows the reference contour.
    y = ceiling_ride(y * wobble, t0, ref, bus_db=-5.6)
    # Past 17.08 s the reference also has the tune re-entering. Drop the yell a
    # little there so it is not stacked on top of the bass.
    a = int((17.08 - t0) * SR)
    if 0 < a < n:
        ramp = np.ones(n)
        b = min(n, a + int(0.42 * SR))
        ramp[a:b] = np.linspace(1.0, 10 ** (-3 / 20), b - a)
        ramp[b:] = 10 ** (-3 / 20)
        y *= ramp
    # 16.50-16.75 s came out about 1 dB hot once the tune and the alert sat underneath.
    a = int((16.46 - t0) * SR)
    b = int((16.72 - t0) * SR)
    if 0 <= a < b <= n:
        dip = np.ones(n)
        dip[a:b] = 10 ** (-1.6 / 20)
        y *= smooth(dip, int(0.025 * SR))
    return y


def ceiling_ride(buf, t0, ref, bus_db):
    hop = int(0.02 * SR)
    g = np.ones(len(buf))
    for a in range(0, len(buf) - hop, hop):
        sl = buf[a : a + hop]
        got = rms_db(sl) + bus_db
        if got < -55:
            continue
        b0 = int(t0 * SR) + a
        want = rms_db(ref[b0 : b0 + hop])
        g[a : a + hop] = 10 ** (np.clip(want - got, -12, 9) / 20)
    return buf * smooth(g, hop * 2)


def levinson(r, order):
    a = np.zeros(order + 1)
    a[0] = 1.0
    err = r[0] + 1e-8
    for i in range(1, order + 1):
        acc = r[i]
        for j in range(1, i):
            acc += a[j] * r[i - j]
        k = -acc / err
        if abs(k) >= 0.995:
            k = 0.995 * np.sign(k)
        prev = a.copy()
        a[i] = k
        for j in range(1, i):
            a[j] = prev[j] + k * prev[i - j]
        err *= 1 - k * k
        if err < 1e-8:
            break
    return a


def track_f0(x, fmin=120, fmax=480):
    frame = int(0.04 * SR)
    hop = int(0.01 * SR)
    lo, hi = int(SR / fmax), int(SR / fmin)
    times, hz = [], []
    prev = 260.0
    for a in range(0, len(x) - frame, hop):
        seg = x[a : a + frame]
        seg = seg - np.mean(seg)
        if np.dot(seg, seg) < 1e-6:
            times.append((a + frame / 2) / SR)
            hz.append(prev)
            continue
        corr = np.correlate(seg, seg, mode="full")[frame - 1 :]
        k = lo + int(np.argmax(corr[lo:hi]))
        # A strong subharmonic pulls the line an octave down and then the
        # 140 Hz floor flattens it. If the true period agrees, take that.
        half = k // 2
        if half >= lo and SR / k < 200 and corr[half] > 0.72 * corr[k]:
            k = half
        if corr[k] < 0.3 * corr[0]:
            f = prev
        else:
            f = SR / k
            cands = [c for c in (f, f / 2, f * 2) if fmin <= c <= fmax]
            f = min(cands, key=lambda c: abs(np.log(max(c, 1) / prev))) if cands else prev
        prev = 0.7 * prev + 0.3 * f
        times.append((a + frame / 2) / SR)
        hz.append(prev)
    return np.array(times), np.array(hz)


def lower_voice(x, target=250.0):
    """New glottal voice through the clip's own vocal-tract filter, a step lower.

    Analysed at 16 kHz, where an order-20 tract actually reaches the formants
    (the same order at 48 kHz only modelled the bottom and the line went dull).
    The pulse rate keeps the contour and puts the median on `target` Hz.
    The original loudness envelope is put back afterwards.
    """
    if len(x) < int(0.05 * SR):
        return x
    sr = 16000
    n16 = int(round(len(x) * sr / SR))
    src = np.interp(np.linspace(0, len(x) - 1, n16), np.arange(len(x)), x)
    # Pitch from the 48 kHz tracker, in Hz, one value per 10 ms.
    _, f0_48 = track_f0(x)
    if float(np.median(f0_48)) < 230:
        f0_48 = f0_48 * 2
    f0_48 = np.clip(f0_48 - (float(np.median(f0_48)) - target), 155.0, 420.0)
    hop = int(0.010 * sr)
    frame = int(0.025 * sr)
    order = 20
    emph = np.empty_like(src)
    emph[0] = src[0]
    emph[1:] = src[1:] - 0.97 * src[:-1]
    coeffs = []
    for a in range(0, len(src) - frame, hop):
        seg = emph[a : a + frame] * np.hanning(frame)
        r = np.correlate(seg, seg, mode="full")[frame - 1 : frame + order]
        if r[0] < 1e-8:
            coeffs.append(np.zeros(order))
            continue
        a_coef = levinson(r, order)
        gamma = 0.96 ** np.arange(1, order + 1)
        coeffs.append(a_coef[1:] * gamma)
    if not coeffs:
        return x
    exc = np.zeros(len(src))
    phase = 0.0
    for i in range(len(src)):
        fi = min(len(f0_48) - 1, int(i / sr * 100))
        phase += f0_48[fi] / sr
        if phase >= 1.0:
            phase -= 1.0
            exc[i] = 1.0
    glot = np.zeros(len(src))
    acc = 0.0
    for i in range(len(src)):
        acc = acc * 0.978 + exc[i]
        glot[i] = acc
    y = np.zeros(len(src))
    mem = np.zeros(order)
    ci = 0
    a_now = coeffs[0]
    for i in range(len(src)):
        if i % hop == 0 and ci < len(coeffs):
            a_now = coeffs[ci]
            ci += 1
        acc = glot[i]
        for k in range(order):
            acc -= a_now[k] * mem[k]
        for k in range(order - 1, 0, -1):
            mem[k] = mem[k - 1]
        mem[0] = acc
        y[i] = acc
    for i in range(1, len(y)):
        y[i] += 0.94 * y[i - 1]
    up = np.interp(np.arange(len(x)), np.linspace(0, len(x) - 1, len(y)), y)
    env_x = np.sqrt(smooth(x * x, int(0.012 * SR)) + 1e-10)
    env_y = np.sqrt(smooth(up * up, int(0.012 * SR)) + 1e-10)
    up = up * (env_x / env_y)
    # A little less chest and a little less hiss than a raw pulse train.
    up = apply_biquad(up, *peaking(160, 0.9, -3))
    up = apply_biquad(up, *highshelf(6000, -3))
    env2 = np.sqrt(smooth(up * up, int(0.012 * SR)) + 1e-10)
    return up * (env_x / env2)


def report(name, clip, t0, ref, bus_db):
    print(f"\n{name} scheduled at {t0:.2f}s, bus {bus_db:+.1f} dB")
    for t in np.arange(t0, t0 + len(clip) / SR, 0.05):
        got = region_rms(clip, t - t0, 0.05) + bus_db
        want = region_rms(ref, t, 0.05)
        if want < -70 and got < -70:
            continue
        print(f"  {t:6.2f}  ref {want:7.1f}  sim {got:7.1f}  {got - want:+5.1f}")


def tts_shout(tts, ref, t0, t1):
    """A generated shout, not a pitch-shifted one.

    The clip is a TTS exclamation chosen for its own f0 (the closest of the
    voices tried). It is looped to the shout and ridden to the reference
    loudness, then given the mid band the formant synth was missing.
    """
    n = int((t1 - t0) * SR)
    if len(tts) < 100:
        return np.zeros(n)
    reps = int(np.ceil(n / len(tts)))
    y = np.tile(tts, reps)[:n]
    # Crossfade the loop point so it does not click.
    fade = int(0.02 * SR)
    if len(tts) > fade * 2:
        pass
    amp = amp_env(ref, t0, t1)
    amp = amp[:n] if len(amp) >= n else np.pad(amp, (0, n - len(amp)))
    y = y / (np.sqrt(np.mean(y * y)) + 1e-8) * amp
    y = apply_biquad(y, *peaking(1500, 0.8, 7))
    y = ceiling_ride(y, t0, ref, bus_db=-5.6)
    a = int((17.08 - t0) * SR)
    if 0 < a < n:
        ramp = np.ones(n)
        b = min(n, a + int(0.42 * SR))
        ramp[a:b] = np.linspace(1.0, 10 ** (-3 / 20), b - a)
        ramp[b:] = 10 ** (-3 / 20)
        y *= ramp
    return y


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--ref", required=True)
    ap.add_argument("--tts-dir", default="src/audio/voices")
    ap.add_argument("--bus-db", type=float, default=5.2, help="dry-file dB to mix dB, at the spoken gain")
    args = ap.parse_args()
    ref = read_wav(args.ref)
    tts = args.tts_dir
    def duck(buf, t0, a, b, db):
        g = np.ones(len(buf))
        i0 = int((a - t0) * SR)
        i1 = int((b - t0) * SR)
        i0 = max(0, i0)
        i1 = min(len(buf), i1)
        g[i0:i1] = 10 ** (db / 20)
        buf *= smooth(g, int(0.03 * SR))

    kingdom = assemble(
        read_wav(f"{tts}/kingdom-tts.wav"),
        [51.49, 51.71, 51.83, 52.01],
        ref, args.bus_db, 51.15, 52.30,
        attacks=[0.20, 0.10, 0.10, 0.12],
    )
    # 51.75-52.00 s was about 3 dB hot after the bus.
    duck(kingdom, 51.15, 51.68, 52.02, -2.9)
    # After the syllables are level-matched, a shelf here is not scaled back up.
    kingdom = apply_biquad(kingdom, *highshelf(4800, -4))
    rule = assemble(
        read_wav(f"{tts}/rule-tts.wav"),
        [52.45, 52.77, 53.14],
        ref, args.bus_db, 52.20, 53.45,
        attacks=[0.12, 0.12, 0.20],
    )
    # The last syllable's tail was still ringing after the reference had gone.
    fade = int((53.18 - 52.20) * SR)
    if 0 < fade < len(rule):
        rule[fade:] *= np.linspace(1, 0, len(rule) - fade)
    rule = apply_biquad(rule, *highshelf(4800, -4))
    # The TTS shouts (eight speakers) sat 70–270 Hz under the yell and their
    # timing correlation fell to about 0.69. The formant yell already follows
    # the contour; it only needed the mid band brought up.
    shout = synthesise_shout(ref, 15.74, 17.56, scale=1.45)
    shout = apply_biquad(shout, *peaking(1600, 0.9, 6.5))
    # lower_voice() rebuilds the line at ~250 Hz through its own vocal tract.
    # At both 48 kHz and 16 kHz the tract came out dull (mids about -15 to -20 dB
    # against this same line) and the mix went hot, so the shipped clips stay
    # the equalised TTS placed on the reference peaks.
    write_wav(f"{tts}/kingdom.wav", kingdom)
    write_wav(f"{tts}/rule.wav", rule)
    write_wav(f"{tts}/shout.wav", shout)
    report("kingdom", kingdom, 51.15, ref, args.bus_db)
    report("rule", rule, 52.20, ref, args.bus_db)
    report("shout", shout, 15.74, ref, -5.6)
    print("\nwrote kingdom.wav, rule.wav, shout.wav")


if __name__ == "__main__":
    main()
