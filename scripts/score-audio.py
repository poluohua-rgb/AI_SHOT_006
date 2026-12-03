#!/usr/bin/env python3
"""Score a rendered soundtrack against the reference clip.

Compares 48 kHz stereo WAVs over the whole clip:

  - loudness of every 0.25 s window (RMS dBFS)
  - six-band spectrum of those windows and of each 3 s segment
  - onset times (spectral-flux peaks, matched to the reference)
  - stereo width (side RMS / mid RMS)
  - the score itself: tempo (autocorrelation of the onset flux, 0–45 s),
    onset-flux correlation per 3 s segment, frame and per-bar chroma
    (power spectrum, 110–1760 Hz), and envelope crest over 0–9 s
    (95th / 50th percentile of the 30 ms RMS)

With --baseline (a JSON file this script wrote for the previous render), the run
is a gate: a 0.25 s window fails when its absolute loudness error versus the
reference grows by more than --tol dB. Exit code 2 means the gate failed.

Nothing here reads or copies the reference into the project. The reference WAV
is only an analysis input.
"""

import argparse
import json
import sys
import wave

import numpy as np

SR = 48000
WIN = 0.25
BANDS = (
    ("sub", 20, 80),
    ("bass", 80, 250),
    ("low", 250, 800),
    ("mid", 800, 2500),
    ("hi", 2500, 6000),
    ("air", 6000, 16000),
)
SEG = 3.0


def read_wav(path):
    with wave.open(path, "rb") as w:
        ch = w.getnchannels()
        sr = w.getframerate()
        sw = w.getsampwidth()
        n = w.getnframes()
        raw = w.readframes(n)
    if sr != SR or sw != 2:
        raise SystemExit(f"{path}: expected {SR} Hz 16-bit, got {sr} Hz {sw * 8}-bit")
    x = np.frombuffer(raw, dtype=np.int16).astype(np.float64) / 32768.0
    if ch == 1:
        x = np.stack([x, x], axis=1)
    else:
        x = x.reshape(-1, ch)[:, :2]
    return x


def db(power):
    return 10.0 * np.log10(np.maximum(power, 1e-20))


def rms_db(x):
    return float(db(np.mean(x * x)))


def window_count(n, win):
    return int(np.floor((n / SR) / win + 1e-9))


def slice_win(x, i, win):
    a = int(round(i * win * SR))
    b = int(round((i + 1) * win * SR))
    return x[a:b]


def band_db(mono, sr):
    if len(mono) < 16:
        return [None] * len(BANDS)
    spec = np.fft.rfft(mono * np.hanning(len(mono)))
    power = (spec.real ** 2 + spec.imag ** 2) / (len(mono) ** 2)
    freqs = np.fft.rfftfreq(len(mono), 1.0 / sr)
    out = []
    for _, f0, f1 in BANDS:
        m = (freqs >= f0) & (freqs < f1)
        out.append(float(db(np.mean(power[m]) if np.any(m) else 1e-20)))
    return out


def centroid(mono, sr):
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono))))
    freqs = np.fft.rfftfreq(len(mono), 1.0 / sr)
    p = spec ** 2
    s = np.sum(p) + 1e-20
    return float(np.sum(freqs * p) / s)


def stereo_width(x):
    mid = 0.5 * (x[:, 0] + x[:, 1])
    side = 0.5 * (x[:, 0] - x[:, 1])
    return float(np.sqrt(np.mean(side * side) + 1e-20) / np.sqrt(np.mean(mid * mid) + 1e-20))


def frame_rms(mono, hop_s, win_s):
    hop = int(round(hop_s * SR))
    win = int(round(win_s * SR))
    if len(mono) < win:
        return np.array([]), np.array([])
    n = 1 + (len(mono) - win) // hop
    # strided squares
    acc = np.empty(n)
    for i in range(n):
        a = i * hop
        s = mono[a : a + win]
        acc[i] = np.mean(s * s)
    times = (np.arange(n) * hop + win / 2) / SR
    return times, db(acc)


def bandpass(mono, f0, f1):
    spec = np.fft.rfft(mono)
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    spec[(freqs < f0) | (freqs >= f1)] = 0
    return np.fft.irfft(spec, n=len(mono))


def f0_track(mono, fmin=80, fmax=500, frame_s=0.040, hop_s=0.010):
    """Autocorrelation F0. Returns (times, hz) for voiced frames only."""
    frame = int(round(frame_s * SR))
    hop = int(round(hop_s * SR))
    lo = max(1, int(SR / fmax))
    hi = min(frame - 1, int(SR / fmin))
    times = []
    hz = []
    for a in range(0, len(mono) - frame, hop):
        seg = mono[a : a + frame]
        seg = seg - np.mean(seg)
        energy = np.dot(seg, seg)
        if energy < 1e-6:
            continue
        corr = np.correlate(seg, seg, mode="full")[frame - 1 :]
        k = lo + int(np.argmax(corr[lo:hi]))
        if corr[k] < 0.35 * corr[0]:
            continue
        times.append((a + frame / 2) / SR)
        hz.append(SR / k)
    return np.array(times), np.array(hz)


def narrow_peak(mono, f0, f1):
    spec = np.abs(np.fft.rfft(mono * np.hanning(len(mono))))
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    m = (freqs >= f0) & (freqs < f1)
    if not np.any(m):
        return None, None
    idx = np.argmax(spec[m])
    mag = spec[m][idx]
    # Peak amplitude relative to a full-scale sine (Hann coherent gain is 0.5).
    amp = mag / (0.5 * len(mono))
    return float(freqs[m][idx]), float(20 * np.log10(max(amp, 1e-12)))


def onset_times(mono, hop_s=0.005, nfft=2048, min_gap=0.045):
    hop = int(round(hop_s * SR))
    win = np.hanning(nfft)
    prev = None
    flux = []
    for a in range(0, len(mono) - nfft, hop):
        spec = np.abs(np.fft.rfft(mono[a : a + nfft] * win))
        logm = np.log1p(spec)
        if prev is None:
            flux.append(0.0)
        else:
            d = logm - prev
            flux.append(float(np.mean(np.maximum(d, 0.0))))
        prev = logm
    flux = np.array(flux)
    if len(flux) < 5:
        return []
    # Local median threshold keeps both the loud hits and the quieter beats.
    rad = int(round(0.15 / hop_s))
    kernel = 2 * rad + 1
    csum = np.cumsum(np.concatenate([[0.0], flux]))
    # approximate moving mean as a stand-in; threshold is mean + a fraction of the global std
    std = float(np.std(flux)) + 1e-12
    peaks = []
    last = -1e9
    for i in range(1, len(flux) - 1):
        a = max(0, i - rad)
        b = min(len(flux), i + rad + 1)
        base = np.median(flux[a:b])
        if flux[i] >= flux[i - 1] and flux[i] > flux[i + 1] and flux[i] > base + 0.55 * std and flux[i] > np.percentile(flux, 72):
            t = (i * hop + nfft / 2) / SR
            if t - last >= min_gap:
                peaks.append(t)
                last = t
    return peaks


def match_onsets(ref, cand, tol=0.06):
    """Greedy match. Returns median |dt|, matched, missed ref, extra cand."""
    used = np.zeros(len(cand), dtype=bool)
    dts = []
    for t in ref:
        if len(cand) == 0:
            break
        j = int(np.argmin(np.abs(np.array(cand) - t)))
        if used[j]:
            continue
        dt = cand[j] - t
        if abs(dt) <= tol:
            used[j] = True
            dts.append(dt)
    missed = len(ref) - len(dts)
    extra = int(np.sum(~used)) if len(cand) else 0
    med = float(np.median(np.abs(dts))) if dts else None
    bias = float(np.median(dts)) if dts else None
    return {"matched": len(dts), "missed": missed, "extra": extra, "median_abs_s": med, "median_signed_s": bias}


def region(x, t0, t1):
    a = int(round(t0 * SR))
    b = int(round(t1 * SR))
    return x[max(0, a) : min(len(x), b)]


def pearson(a, b):
    n = min(len(a), len(b))
    if n < 8:
        return None
    a = a[:n] - np.mean(a[:n])
    b = b[:n] - np.mean(b[:n])
    d = np.sqrt(np.dot(a, a) * np.dot(b, b)) + 1e-20
    return float(np.dot(a, b) / d)


def analyse(x):
    nwin = window_count(len(x), WIN)
    windows = []
    for i in range(nwin):
        sl = slice_win(x, i, WIN)
        mono = 0.5 * (sl[:, 0] + sl[:, 1])
        windows.append({
            "t": round(i * WIN, 3),
            "rms": rms_db(mono),
            "bands": [round(v, 3) for v in band_db(mono, SR)],
        })
    nseg = window_count(len(x), SEG)
    segments = []
    for i in range(nseg):
        sl = slice_win(x, i, SEG)
        mono = 0.5 * (sl[:, 0] + sl[:, 1])
        times, env = frame_rms(mono, 0.05, 0.05)
        gap = float(np.percentile(env, 90) - np.percentile(env, 10)) if len(env) else None
        segments.append({
            "t": round(i * SEG, 3),
            "rms": rms_db(mono),
            "bands": [round(v, 3) for v in band_db(mono, SR)],
            "centroid": round(centroid(mono, SR), 1),
            "gap": None if gap is None else round(gap, 2),
        })
    mono = 0.5 * (x[:, 0] + x[:, 1])
    onsets = [round(t, 4) for t in onset_times(mono)]
    return {
        "seconds": round(len(x) / SR, 3),
        "rms": rms_db(mono),
        "peak": float(20 * np.log10(max(np.max(np.abs(x)), 1e-12))),
        "stereo": stereo_width(x),
        "windows": windows,
        "segments": segments,
        "onsets": onsets,
    }


def probe_voice(ref, cand, t0, t1, fmin=80, fmax=520):
    rr = region(ref, t0, t1)
    cc = region(cand, t0, t1)
    rm = 0.5 * (rr[:, 0] + rr[:, 1])
    cm = 0.5 * (cc[:, 0] + cc[:, 1])
    # Envelope correlation stays in the speech band. F0 is measured on the
    # full band (highpassed only) so a weak fundamental is not discarded.
    rb = bandpass(rm, 300, 3500)
    cb = bandpass(cm, 300, 3500)
    rf = bandpass(rm, 70, 4000)
    cf = bandpass(cm, 70, 4000)
    rt, re = frame_rms(rb, 0.02, 0.05)
    ct, ce = frame_rms(cb, 0.02, 0.05)
    # onset: first 50 ms speech-band frame above -40 dB, relative to t0
    def first_above(times, env, thr=-40):
        hit = np.where(env > thr)[0]
        return None if len(hit) == 0 else float(t0 + times[hit[0]] - 0.025)

    rhz_t, rhz = f0_track(rf, fmin, fmax)
    chz_t, chz = f0_track(cf, fmin, fmax)
    # floor: quietest 50 ms inside the span, ignoring the outer 80 ms
    def floor(mono):
        times, env = frame_rms(mono, 0.01, 0.05)
        if len(env) < 10:
            return None
        keep = (times > 0.08) & (times < (len(mono) / SR - 0.08))
        if not np.any(keep):
            return None
        return float(np.min(env[keep]))

    bands_r = band_db(rm, SR)
    bands_c = band_db(cm, SR)
    return {
        "rms_ref": rms_db(rm),
        "rms_cand": rms_db(cm),
        "bands_delta": {BANDS[i][0]: round(bands_c[i] - bands_r[i], 2) for i in range(len(BANDS))},
        "f0_ref": None if len(rhz) == 0 else round(float(np.median(rhz)), 1),
        "f0_cand": None if len(chz) == 0 else round(float(np.median(chz)), 1),
        "f0_ref_p10_p90": None if len(rhz) < 5 else [round(float(np.percentile(rhz, 10)), 1), round(float(np.percentile(rhz, 90)), 1)],
        "f0_cand_p10_p90": None if len(chz) < 5 else [round(float(np.percentile(chz, 10)), 1), round(float(np.percentile(chz, 90)), 1)],
        "voiced_ref": int(len(rhz)),
        "voiced_cand": int(len(chz)),
        "env_corr": None if re.size == 0 else round(pearson(re, ce), 3),
        "onset_ref": first_above(rt, re),
        "onset_cand": first_above(ct, ce),
        "floor_ref": floor(rm),
        "floor_cand": floor(cm),
    }


def probe_span(ref, cand, t0, t1):
    rr = region(ref, t0, t1)
    cc = region(cand, t0, t1)
    rm = 0.5 * (rr[:, 0] + rr[:, 1])
    cm = 0.5 * (cc[:, 0] + cc[:, 1])
    br = band_db(rm, SR)
    bc = band_db(cm, SR)
    return {
        "rms_ref": round(rms_db(rm), 2),
        "rms_cand": round(rms_db(cm), 2),
        "rms_delta": round(rms_db(cm) - rms_db(rm), 2),
        "centroid_ref": round(centroid(rm, SR), 1),
        "centroid_cand": round(centroid(cm, SR), 1),
        "bands_delta": {BANDS[i][0]: round(bc[i] - br[i], 2) for i in range(len(BANDS))},
    }


def named_probes(ref, cand):
    buzz_r = region(ref, 15.20, 15.80)
    buzz_c = region(cand, 15.20, 15.80)
    fr, ar = narrow_peak(0.5 * (buzz_r[:, 0] + buzz_r[:, 1]), 580, 720)
    fc, ac = narrow_peak(0.5 * (buzz_c[:, 0] + buzz_c[:, 1]), 580, 720)
    return {
        "global": {
            "rms_ref": round(rms_db(0.5 * (ref[:, 0] + ref[:, 1])), 2),
            "rms_cand": round(rms_db(0.5 * (cand[:, 0] + cand[:, 1])), 2),
            "stereo_ref": round(stereo_width(ref), 4),
            "stereo_cand": round(stereo_width(cand), 4),
        },
        "endcard_voice": probe_voice(ref, cand, 51.30, 53.45),
        "swimmer_shouts": probe_voice(ref, cand, 15.90, 17.50, fmin=120, fmax=700),
        "buzz_15_2_15_8": {
            "peak_hz_ref": None if fr is None else round(fr, 1),
            "peak_db_ref": None if ar is None else round(ar, 2),
            "peak_hz_cand": None if fc is None else round(fc, 1),
            "peak_db_cand": None if ac is None else round(ac, 2),
            "peak_delta_db": None if ar is None or ac is None else round(ac - ar, 2),
        },
        "dip_15_25_15_50": probe_span(ref, cand, 15.25, 15.50),
        "seg1_air": probe_span(ref, cand, 0.0, 3.0),
        "dusk_air": probe_span(ref, cand, 45.0, 48.0),
        "lowmid_48_51": probe_span(ref, cand, 48.0, 51.0),
        "gap_50_9_51_3": probe_span(ref, cand, 50.9, 51.3),
        "hiss_37_2_38_4": probe_span(ref, cand, 37.2, 38.4),
    }


def _flux(mono, nfft=2048, hop=480):
    win = np.hanning(nfft)
    nfr = 1 + max(0, (len(mono) - nfft) // hop)
    if nfr < 4:
        return np.zeros(1)
    spec = np.empty((nfr, nfft // 2 + 1))
    for i in range(nfr):
        a = i * hop
        spec[i] = np.abs(np.fft.rfft(mono[a : a + nfft] * win))
    logm = np.log1p(spec)
    d = np.diff(logm, axis=0, prepend=logm[:1])
    return np.mean(np.maximum(d, 0.0), axis=1)


def _tempo(env, hop=480):
    env = env - np.mean(env)
    n = 1 << int(np.ceil(np.log2(len(env) * 2)))
    ac = np.fft.irfft(np.abs(np.fft.rfft(env, n)) ** 2)[: len(env)]
    ac /= ac[0] + 1e-12
    lag0 = int(60 / 190 * SR / hop)
    lag1 = min(len(ac) - 1, int(60 / 90 * SR / hop))
    i = lag0 + int(np.argmax(ac[lag0 : lag1 + 1]))
    return 60.0 / (i * hop / SR), float(ac[i])


def _chroma_frames(mono, nfft=8192, hop=2048, f0=110.0, f1=1760.0):
    """12-bin power chroma, nearest MIDI pitch class. This is the setting whose
    frame cosine on the previous mix reproduced the audit's 0.690."""
    win = np.hanning(nfft)
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    sel = (freqs >= f0) & (freqs < f1)
    fr = freqs[sel]
    pc = np.mod(np.round(69 + 12 * np.log2(fr / 440.0)).astype(int), 12)
    nfr = 1 + max(0, (len(mono) - nfft) // hop)
    acc = np.zeros((nfr, 12))
    for i in range(nfr):
        a = i * hop
        mag = np.abs(np.fft.rfft(mono[a : a + nfft] * win))
        p = mag[sel] ** 2
        for k in range(12):
            acc[i, k] = np.sum(p[pc == k])
    return acc


def _cos(a, b):
    return float(np.dot(a, b) / (np.linalg.norm(a) * np.linalg.norm(b) + 1e-12))


def _beat_chroma(ref_slice, cand_slice, t0, t1):
    """Cosine of the chroma summed inside each 167 BPM beat, for beats that start in [t0, t1)."""
    cr = _chroma_frames(ref_slice)
    cc = _chroma_frames(cand_slice)
    hop = 2048 / SR
    n = min(len(cr), len(cc))
    vals = []
    bt = 0.432
    while bt < t1 - 1e-6:
        if bt >= t0 - 1e-6:
            acc_r = np.zeros(12)
            acc_c = np.zeros(12)
            for i in range(n):
                ts = t0 + i * hop
                if bt - 0.02 <= ts < bt + 0.3585:
                    acc_r += cr[i]
                    acc_c += cc[i]
            if acc_r.sum() > 0 and acc_c.sum() > 0:
                vals.append(_cos(acc_r, acc_c))
        bt += 0.3585
    return vals


def _xcorr_peak(a, b, hops=12):
    best = (-1.0, 0)
    for lag in range(-hops, hops + 1):
        if lag < 0:
            s = pearson(a[-lag:], b[: len(b) + lag])
        elif lag > 0:
            s = pearson(a[:-lag], b[lag:])
        else:
            s = pearson(a, b)
        if s is not None and s > best[0]:
            best = (s, lag)
    return best


def envelope_crest(mono, t0=0.0, t1=9.0):
    """95th / 50th percentile of the 30 ms RMS. The audit's 3.06 vs 2.44."""
    sl = mono[int(t0 * SR) : int(t1 * SR)]
    w = int(0.03 * SR)
    hop = w // 2
    if len(sl) < w + hop:
        return None
    env = np.array([np.sqrt(np.mean(sl[i : i + w] ** 2)) for i in range(0, len(sl) - w, hop)])
    return float(np.percentile(env, 95) / (np.percentile(env, 50) + 1e-12))


# Pass-8 section bounds. Dusk runs to the voice (45–51 s), not to 48 s.
_AUDIT_SPANS = (
    ("opening", 0.0, 9.0),
    ("gameplay", 9.0, 42.0),
    ("city", 42.0, 45.0),
    ("dusk", 45.0, 51.0),
    ("endcard", 51.0, 53.5),
)


def _power_frames(mono, t0, t1, n_fft=2048, hop=512):
    """Power spectrum frames, 110–1760 Hz. Hop 512 at 48 kHz is 10.67 ms, so 10 hops is 106.7 ms."""
    sl = mono[int(t0 * SR) : int(t1 * SR)]
    window = np.hanning(n_fft)
    freqs = np.fft.rfftfreq(n_fft, 1 / SR)
    band = (freqs >= 110) & (freqs < 1760)
    frames = []
    for i in range(0, len(sl) - n_fft, hop):
        power = np.abs(np.fft.rfft(sl[i : i + n_fft] * window)) ** 2
        frames.append(power[band])
    if not frames:
        return np.zeros((1, int(band.sum())))
    return np.asarray(frames)


def _spectral_flatness(frames):
    """Wiener entropy of each frame, then the mean. A sine bed sits near 0; the reference sits near 0.19."""
    spec = np.maximum(frames, 1e-20)
    geometric = np.exp(np.mean(np.log(spec), axis=1))
    arithmetic = np.mean(spec, axis=1)
    return float(np.mean(geometric / arithmetic))


def _tonal_persistence(frames, hops=10):
    """Mean cosine of power frames one 107 ms step apart. A drone stays near 1."""
    if len(frames) <= hops:
        return None
    a = frames[:-hops]
    b = frames[hops:]
    dots = np.sum(a * b, axis=1)
    na = np.linalg.norm(a, axis=1) + 1e-12
    nb = np.linalg.norm(b, axis=1) + 1e-12
    return float(np.mean(dots / (na * nb)))


def _audit_timbre(mono):
    rows = []
    for name, t0, t1 in _AUDIT_SPANS:
        frames = _power_frames(mono, t0, t1)
        rows.append({
            "name": name,
            "flatness": round(_spectral_flatness(frames), 3),
            "persist_107ms": round(_tonal_persistence(frames), 3),
        })
    return rows


def _boundary_jumps(mono, half=0.02):
    """Level change across the 40 ms straddling each 0.25 s boundary."""
    jumps = []
    t = WIN
    dur = len(mono) / SR
    while t < dur - half - 1e-9:
        pre = mono[int((t - half) * SR) : int(t * SR)]
        post = mono[int(t * SR) : int((t + half) * SR)]
        if len(pre) and len(post):
            before = 20 * np.log10(np.sqrt(np.mean(pre ** 2)) + 1e-12)
            after = 20 * np.log10(np.sqrt(np.mean(post ** 2)) + 1e-12)
            jumps.append((round(t, 2), round(float(after - before), 2)))
        t += WIN
    return jumps


def music_metrics(ref, cand):
    """Tempo, onset correlation, chroma and crest for the score, 0–45 s."""
    n = int(45 * SR)
    rm = 0.5 * (ref[:n, 0] + ref[:n, 1])
    cm = 0.5 * (cand[:n, 0] + cand[:n, 1])
    fr = _flux(rm)
    fc = _flux(cm)
    rbpm, rac = _tempo(fr)
    cbpm, cac = _tempo(fc)
    m = min(len(fr), len(fc))
    fr, fc = fr[:m], fc[:m]
    peak, lag = _xcorr_peak(fr, fc)
    fper = int(3 * SR / 480)
    segs = []
    for s in range(15):
        a, b = s * fper, (s + 1) * fper
        if b > m:
            break
        segs.append(round(pearson(fr[a:b], fc[a:b]) or 0.0, 3))
    cr = _chroma_frames(rm)
    cc = _chroma_frames(cm)
    mf = min(len(cr), len(cc))
    frame = [_cos(cr[i], cc[i]) for i in range(mf)]
    # Bars of 4 beats on the transcribed 167.4 BPM grid (beat 0 at 17.64 s),
    # plus whatever bars fit from 0.5 s so the opening is included.
    bar = []
    period = 0.3585 * 4
    t = 0.5
    hop = 2048
    while t + period < 45 and bar.__len__() < 40:
        i0 = max(0, int(t * SR / hop))
        i1 = min(mf, int((t + period) * SR / hop))
        if i1 > i0 + 1:
            bar.append(_cos(cr[i0:i1].sum(0), cc[i0:i1].sum(0)))
        t += period
    names = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"]
    def top(c):
        return [names[i] for i in np.argsort(c)[::-1][:5]]
    whole_r = 0.5 * (ref[:, 0] + ref[:, 1])
    whole_c = 0.5 * (cand[:, 0] + cand[:, 1])
    return {
        "tempo_ref_bpm": round(rbpm, 2),
        "tempo_ref_ac": round(rac, 3),
        "tempo_cand_bpm": round(cbpm, 2),
        "tempo_cand_ac": round(cac, 3),
        "onset_xcorr": round(peak, 3),
        "onset_lag_ms": int(lag * 10),
        "onset_seg_mean": round(float(np.mean(segs)), 3) if segs else None,
        "onset_segs": segs,
        "chroma_frame": round(float(np.mean(frame)), 3),
        "chroma_bar": round(float(np.mean(bar)), 3) if bar else None,
        "chroma_bars": [round(v, 3) for v in bar],
        "pcs_ref": top(cr.sum(0)),
        "pcs_cand": top(cc.sum(0)),
        "crest_ref": round(envelope_crest(whole_r), 3),
        "crest_cand": round(envelope_crest(whole_c), 3),
        "sections": _sections(ref, cand),
        "fanfare_rolloff": _fanfare_rolloff(ref, cand),
        "audit": _audit_pair(ref, cand),
    }


def _audit_pair(ref, cand):
    """Flatness, 107 ms persistence and 0.25 s boundary jumps, on the pass-8 spans."""
    ref_m = 0.5 * (ref[:, 0] + ref[:, 1])
    cand_m = 0.5 * (cand[:, 0] + cand[:, 1])
    ref_rows = {r["name"]: r for r in _audit_timbre(ref_m)}
    cand_rows = {r["name"]: r for r in _audit_timbre(cand_m)}
    sections = []
    for name, _, _ in _AUDIT_SPANS:
        sections.append({
            "name": name,
            "flatness_ref": ref_rows[name]["flatness"],
            "flatness_cand": cand_rows[name]["flatness"],
            "persist_ref": ref_rows[name]["persist_107ms"],
            "persist_cand": cand_rows[name]["persist_107ms"],
        })
    ref_j = dict(_boundary_jumps(ref_m))
    cand_j = dict(_boundary_jumps(cand_m))
    excess = []
    for t, delta in cand_j.items():
        ref_d = ref_j.get(t, 0.0)
        if abs(delta) > 4 and abs(delta) > abs(ref_d) + 2.5:
            excess.append({"t": t, "cand": delta, "ref": ref_d})
    return {"sections": sections, "boundary_jumps": excess}


def _hz_mel(f):
    return 2595.0 * np.log10(1.0 + f / 700.0)


def _mel_hz(m):
    return 700.0 * (10 ** (m / 2595.0) - 1.0)


def _mel_bank(n_fft=2048, n_mels=32, fmin=80.0, fmax=8000.0):
    n_freq = n_fft // 2 + 1
    edges = _mel_hz(np.linspace(_hz_mel(fmin), _hz_mel(fmax), n_mels + 2))
    bins = np.floor((n_fft + 1) * edges / SR).astype(int)
    fb = np.zeros((n_mels, n_freq))
    for i in range(n_mels):
        left, center, right = int(bins[i]), int(bins[i + 1]), int(bins[i + 2])
        if center <= left:
            center = left + 1
        if right <= center:
            right = center + 1
        for j in range(left, min(center, n_freq)):
            fb[i, j] = (j - left) / (center - left)
        for j in range(center, min(right, n_freq)):
            fb[i, j] = (right - j) / (right - center)
    return fb


_MEL = _mel_bank()
_MEL_WIN = np.hanning(2048)
_MFCC_BASIS = np.cos(np.pi * np.arange(13)[:, None] * (np.arange(32)[None, :] + 0.5) / 32)


def _logmel(mono):
    n_fft = 2048
    hop = 512
    frames = []
    for i in range(0, len(mono) - n_fft, hop):
        spec = np.abs(np.fft.rfft(mono[i : i + n_fft] * _MEL_WIN)) ** 2
        frames.append(np.log(_MEL @ spec + 1e-10))
    return np.asarray(frames) if frames else np.zeros((1, 32))


def _timbre(ref, cand):
    """Log-mel frame cosine (higher is closer) and mean-MFCC distance (lower is closer)."""
    lr = _logmel(ref)
    lc = _logmel(cand)
    n = min(len(lr), len(lc))
    lr, lc = lr[:n], lc[:n]
    dots = np.sum(lr * lc, axis=1)
    nr = np.linalg.norm(lr, axis=1) + 1e-12
    nc = np.linalg.norm(lc, axis=1) + 1e-12
    mel = float(np.mean(dots / (nr * nc)))
    mr = (_MFCC_BASIS @ lr.T).mean(1)
    mc = (_MFCC_BASIS @ lc.T).mean(1)
    return mel, float(np.linalg.norm(mr - mc))


_BANDS = (("sub", 20, 80), ("bass", 80, 250), ("low", 250, 800), ("mid", 800, 2500), ("hi", 2500, 6000), ("air", 6000, 16000))


def _band_env(ref, cand):
    """Pearson correlation of the 30 ms envelope in each band."""
    n = min(len(ref), len(cand))
    ref, cand = ref[:n], cand[:n]
    spec_r = np.fft.rfft(ref)
    spec_c = np.fft.rfft(cand)
    freqs = np.fft.rfftfreq(n, 1 / SR)
    w = int(0.03 * SR)
    hop = w // 2
    out = {}
    for name, lo, hi in _BANDS:
        keep = (freqs >= lo) & (freqs < hi)
        def env(spec):
            y = np.fft.irfft(np.where(keep, spec, 0), n)
            return np.array([np.sqrt(np.mean(y[i : i + w] ** 2)) for i in range(0, n - w, hop)])
        a, b = env(spec_r), env(spec_c)
        m = min(len(a), len(b))
        a, b = a[:m], b[:m]
        if a.std() < 1e-9 or b.std() < 1e-9:
            out[name] = 0.0
        else:
            out[name] = round(float(np.corrcoef(a, b)[0, 1]), 3)
    return out


def _rolloff95(power, freqs, pct=0.95):
    """Frequency under which `pct` of the power sits. `power` is |X|^2."""
    total = float(power.sum())
    if total <= 0:
        return 0.0
    k = int(np.searchsorted(np.cumsum(power) / total, pct))
    return float(freqs[min(k, len(freqs) - 1)])


def rolloff_readings(mono, a, b):
    """Both 95% rolloffs the city argument turned on.

    `whole` is one Hann FFT of the entire span (the reading that said 4255 Hz).
    `frame` is the mean of per-frame 95% rolloffs: 4096-point STFT, hop 960
    (85.3 ms frames), mono mid, power spectrum. That is the reading that said
    4732 Hz against a reference of 2679 Hz.
    """
    sl = np.asarray(mono[int(a * SR) : int(b * SR)], dtype=np.float64)
    if len(sl) < 64:
        return {"whole": None, "frame": None}
    spec = np.abs(np.fft.rfft(sl * np.hanning(len(sl)))) ** 2
    freqs = np.fft.rfftfreq(len(sl), 1.0 / SR)
    whole = _rolloff95(spec, freqs)
    nfft, hop = 4096, 960
    window = np.hanning(nfft)
    ff = np.fft.rfftfreq(nfft, 1.0 / SR)
    rolls = []
    if len(sl) >= nfft:
        for i in range(0, len(sl) - nfft + 1, hop):
            power = np.abs(np.fft.rfft(sl[i : i + nfft] * window)) ** 2
            rolls.append(_rolloff95(power, ff))
    frame = float(np.mean(rolls)) if rolls else whole
    return {"whole": round(whole), "frame": round(frame)}


def _side(x):
    return 0.5 * (x[:, 0] - x[:, 1])


def _mid(x):
    return 0.5 * (x[:, 0] + x[:, 1])


def isolated_clicks(x, win=240, thr=6.0):
    """Clicks the fifth listen counted: second difference over local RMS.

    One number per channel, the worse of the two. A hit is a sample whose
    second difference is more than `thr` times the RMS of the surrounding
    5 ms, and hits within 10 ms are one click. The four clicks on `89d420f`
    (18.35, 19.42, 36.63, 43.27 s, 7–10×) clear this line; `3915b1e` does not.
    """
    found = {}
    for ch in (x[:, 0], x[:, 1]):
        m = np.asarray(ch, dtype=np.float64)
        d2 = np.zeros_like(m)
        d2[1:-1] = np.abs(m[2:] - 2 * m[1:-1] + m[:-2])
        ker = np.ones(win) / win
        rms = np.sqrt(np.convolve(m * m, ker, mode="same") + 1e-18)
        ratio = d2 / (rms + 1e-12)
        idx = np.flatnonzero(ratio > thr)
        i = 0
        while i < len(idx):
            j = i
            while j + 1 < len(idx) and idx[j + 1] - idx[j] < SR // 100:
                j += 1
            sl = idx[i : j + 1]
            k = int(sl[int(np.argmax(ratio[sl]))])
            t = round(k / SR, 2)
            found[t] = max(found.get(t, 0.0), float(ratio[k]))
            i = j + 1
    clicks = [{"t": t, "ratio": round(r, 1)} for t, r in sorted(found.items())]
    return {"count": len(clicks), "thr": thr, "clicks": clicks}


def ultrasonic(ref, cand, f0=16000.0, f1=20000.0):
    """16–20 kHz power of the mid, candidate minus reference, in dB.

    The roof is doing its job when this is near 0 or under. On `89d420f` the
    same band was about +20 dB; on `3915b1e` the listen read +3.4 dB.
    """
    def power(x):
        s = 0.5 * (x[:, 0] + x[:, 1])
        spec = np.abs(np.fft.rfft(s * np.hanning(len(s)))) ** 2
        f = np.fft.rfftfreq(len(s), 1.0 / SR)
        k = (f >= f0) & (f < f1)
        return float(np.mean(spec[k])) + 1e-30

    rc, cc = power(ref), power(cand)
    return {
        "delta_db": round(10.0 * np.log10(cc / rc), 1),
        "cand_db": round(10.0 * np.log10(cc), 1),
        "ref_db": round(10.0 * np.log10(rc), 1),
    }


def _highpass(mono, fc):
    spec = np.fft.rfft(mono)
    freqs = np.fft.rfftfreq(len(mono), 1.0 / SR)
    spec[freqs < fc] = 0
    return np.fft.irfft(spec, n=len(mono))


def brightness_motion(x, a=17.63, b=42.0):
    """The listen's brightness step, pass 15.

    Mid channel, 17.63–42.0 s. Power centroid of a 1024-point Hann spectrum
    every 512 samples, bins from 200 to 6000 Hz. The figure is the median
    |Δcentroid| per hop, with the 90th percentile and the median centroid.
    On the reference this is 186.3 Hz, p90 672, median centroid 1301. On the
    e311019 export it is 105.6 Hz, p90 428, median centroid 1203. The same
    frames weighted by magnitude instead of power, taken out to 8000 Hz,
    are the listen's 112.9 Hz reading.
    """
    sl = np.asarray(_mid(x)[int(a * SR) : int(b * SR)], dtype=np.float64)
    nfft, hop = 1024, 512
    window = np.hanning(nfft)
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    sel = (freqs >= 200.0) & (freqs <= 6000.0)
    fr = freqs[sel]
    cents = []
    for i in range(0, len(sl) - nfft, hop):
        power = np.abs(np.fft.rfft(sl[i : i + nfft] * window))[sel] ** 2
        total = float(power.sum()) + 1e-20
        cents.append(float(np.sum(fr * power) / total))
    d = np.abs(np.diff(cents))
    return {
        "med_step": round(float(np.median(d)), 1),
        "p90": round(float(np.percentile(d, 90)), 1),
        "med_cent": round(float(np.median(cents)), 1),
    }


def bass_pulse(x, a=17.63, b=44.0, beat=0.3585):
    """Bass-band rhythmic autocorrelation, the listen's 0.381 figure.

    One RMS per beat of the mid channel, 40–200 Hz, from 17.63 s. The
    figure is the Pearson correlation of that series with itself two
    beats later, which is the half-note oom-pah (about 84 BPM). On the
    reference this lands near 0.38. On the 9f0e9cc export it was 0.214.
    """
    sl = np.asarray(_mid(x), dtype=np.float64)
    vals = []
    t = a
    while t + beat <= b + 1e-6:
        seg = sl[int(t * SR) : int((t + beat) * SR)]
        spec = np.abs(np.fft.rfft(seg)) ** 2
        freqs = np.fft.rfftfreq(len(seg), 1.0 / SR)
        band = spec[(freqs >= 40.0) & (freqs < 200.0)]
        vals.append(float(np.sqrt(band.mean() + 1e-20)))
        t += beat
    v = np.asarray(vals)
    v = v - v.mean()
    lag = 2
    den = float(np.sqrt(np.dot(v[:-lag], v[:-lag]) * np.dot(v[lag:], v[lag:])) + 1e-12)
    return round(float(np.dot(v[:-lag], v[lag:]) / den), 3)


def note_brightness(x, a=17.6, b=42.0):
    """Within-note brightness, the way the fourth listen measured it.

    Side channel, 17.6–42 s. Centroid of a 2048-point Hann spectrum every
    512 samples (10.7 ms). A note runs from an envelope rise to the next
    rise or 350 ms, and only the frames within 15 dB of that note's loudest
    frame count. The figure is the median |Δcentroid| across those hops,
    with the 90th percentile beside it. On the round-10 mix this reads about
    105 Hz against the reference's about 177 Hz; the listen had 99 and 186.
    """
    sl = np.asarray(_side(x)[int(a * SR) : int(b * SR)], dtype=np.float64)
    nfft, hop = 2048, 512
    window = np.hanning(nfft)
    freqs = np.fft.rfftfreq(nfft, 1.0 / SR)
    cents, envs = [], []
    for i in range(0, len(sl) - nfft, hop):
        power = np.abs(np.fft.rfft(sl[i : i + nfft] * window)) ** 2
        total = float(power.sum()) + 1e-20
        cents.append(float(np.sum(freqs * power) / total))
        envs.append(total)
    cents = np.array(cents)
    envs = np.array(envs)
    db = 10.0 * np.log10(envs + 1e-20)
    med = float(np.median(db))
    onsets = []
    armed = True
    for i in range(1, len(db)):
        if db[i] < med - 3:
            armed = True
        if armed and db[i] > med + 2 and db[i] - db[i - 1] > 1.2:
            onsets.append(i)
            armed = False
    hops = []
    hop_s = hop / SR
    dur = 0.35
    for n, i0 in enumerate(onsets):
        i1 = onsets[n + 1] if n + 1 < len(onsets) else i0 + int(dur / hop_s)
        i1 = min(i1, i0 + int(dur / hop_s))
        seg = envs[i0:i1]
        if len(seg) < 4:
            continue
        keep = np.where(seg > seg.max() * 10 ** (-15 / 10))[0]
        if len(keep) < 3:
            continue
        hops.append(np.abs(np.diff(cents[i0:i1][keep])))
    if not hops:
        return {"median_hz": None, "p90_hz": None, "notes": 0}
    h = np.concatenate(hops)
    return {
        "median_hz": round(float(np.median(h)), 1),
        "p90_hz": round(float(np.percentile(h, 90)), 1),
        "notes": len(onsets),
    }


def attack_bite(x, a=17.6, b=42.0):
    """Attack brightness above 2 kHz against the body of the same note.

    0–30 ms after the note's rise, minus 60–150 ms, on the side channel,
    in dB. A positive number is an attack that is brighter than its body.
    The listen read +2.67 dB on the reference and +0.74 dB on round 10.
    """
    sl = np.asarray(_side(x)[int(a * SR) : int(b * SR)], dtype=np.float64)
    hi = _highpass(sl, 2000.0)
    n = int(0.005 * SR)
    env = np.sqrt(np.convolve(sl * sl, np.ones(n) / n, mode="same") + 1e-18)
    db = 20.0 * np.log10(env + 1e-12)
    med = float(np.median(db))
    onsets = []
    armed = True
    last = -10**9
    for i in range(1, len(db)):
        if db[i] < med - 4:
            armed = True
        if armed and db[i] > med + 1 and i - last > int(0.09 * SR) and db[i] - db[max(0, i - n)] > 4:
            onsets.append(i)
            last = i
            armed = False
    bites = []
    for t in onsets:
        if t + int(0.15 * SR) >= len(hi):
            continue
        body = float(np.sqrt(np.mean(sl[t + int(0.06 * SR) : t + int(0.15 * SR)] ** 2)) + 1e-12)
        atk = float(np.sqrt(np.mean(sl[t : t + int(0.03 * SR)] ** 2)) + 1e-12)
        if 20.0 * np.log10(body / atk) < -15:
            continue
        ha = float(np.sqrt(np.mean(hi[t : t + int(0.03 * SR)] ** 2)) + 1e-12)
        hb = float(np.sqrt(np.mean(hi[t + int(0.06 * SR) : t + int(0.15 * SR)] ** 2)) + 1e-12)
        bites.append(20.0 * np.log10(ha / hb))
    if not bites:
        return {"bite_db": None, "notes": 0}
    return {"bite_db": round(float(np.median(bites)), 2), "notes": len(bites)}


def offbeat_rise(x, a=17.63, b=42.0):
    """Lag of each off-beat chop, timed at the attack's rise, not its peak.

    The grid is the straight eighth: 179, 538, 896 and 1255 ms into each
    bar from 17.63 s. The rise is where the side-channel energy above 2 kHz
    crosses 40% of the peak on the way up. Mean and spread, in ms.
    """
    sig = _highpass(np.asarray(_side(x), dtype=np.float64), 2000.0)
    n = int(0.004 * SR)
    env = np.sqrt(np.convolve(sig * sig, np.ones(n) / n, mode="same") + 1e-18)
    beat = 1.434
    eighths = (0.17925, 0.53775, 0.89625, 1.25475)
    lags = []
    bar = a
    while bar < b:
        for e in eighths:
            g = bar + e
            if g >= b:
                break
            i = int(g * SR)
            w0 = i - int(0.02 * SR)
            seg = env[w0 : i + int(0.12 * SR)]
            if len(seg) < 10:
                continue
            base = int(0.02 * SR)
            ip = base + int(np.argmax(seg[base:]))
            pk = seg[ip]
            j = ip
            while j > 2 and not (seg[j] < pk * 0.4 and seg[j] <= seg[j - 1]):
                j -= 1
            k = j
            while k < ip and seg[k] < pk * 0.4:
                k += 1
            lags.append((k - base) / SR * 1000.0)
        bar += beat
    if not lags:
        return {"mean_ms": None, "std_ms": None, "n": 0}
    v = np.array(lags)
    return {"mean_ms": round(float(v.mean()), 1), "std_ms": round(float(v.std()), 1), "n": len(v)}


def realism(x):
    return {"brightness": note_brightness(x), "bite": attack_bite(x), "offbeat": offbeat_rise(x)}


def _fanfare_rolloff(ref, cand):
    """The 46.1–48.1 s window the city argument is about, both rolloff methods."""
    ref_m = 0.5 * (ref[:, 0] + ref[:, 1])
    cand_m = 0.5 * (cand[:, 0] + cand[:, 1])
    r = rolloff_readings(ref_m, 46.1, 48.1)
    c = rolloff_readings(cand_m, 46.1, 48.1)
    return {
        "ref_whole": r["whole"], "cand_whole": c["whole"],
        "ref_frame": r["frame"], "cand_frame": c["frame"],
    }


def _sections(ref, cand):
    """Per-scene chroma, crest and timbre. Scenes follow the picture: opening, gameplay, city, dusk, end card."""
    spans = [("opening", 0.0, 9.0), ("gameplay", 9.0, 42.0), ("city", 42.0, 45.0), ("dusk", 45.0, 48.0), ("endcard", 48.0, 53.5)]
    whole_r = 0.5 * (ref[:, 0] + ref[:, 1])
    whole_c = 0.5 * (cand[:, 0] + cand[:, 1])
    hop = 2048
    out = []
    for name, a, b in spans:
        rr = whole_r[int(a * SR) : int(b * SR)]
        cc = whole_c[int(a * SR) : int(b * SR)]
        cr = _chroma_frames(rr)
        ck = _chroma_frames(cc)
        mf = min(len(cr), len(ck))
        frame = float(np.mean([_cos(cr[i], ck[i]) for i in range(mf)])) if mf else None
        period = 0.3585 * 4
        t = a
        bars = []
        while t + period <= b + 0.05 and len(bars) < 40:
            i0 = max(0, int((t - a) * SR / hop))
            i1 = min(mf, int((t + period - a) * SR / hop))
            if i1 > i0 + 1:
                bars.append(_cos(cr[i0:i1].sum(0), ck[i0:i1].sum(0)))
            t += period
        mel, mfcc = _timbre(rr, cc)
        beats = _beat_chroma(rr, cc, a, b)
        roll_r = rolloff_readings(whole_r, a, b)
        roll_c = rolloff_readings(whole_c, a, b)
        out.append({
            "name": name,
            "rolloff_whole_ref": roll_r["whole"],
            "rolloff_whole_cand": roll_c["whole"],
            "rolloff_frame_ref": roll_r["frame"],
            "rolloff_frame_cand": roll_c["frame"],
            "chroma_frame": round(frame, 3) if frame is not None else None,
            "chroma_bar_min": round(float(min(bars)), 3) if bars else None,
            "chroma_bar_mean": round(float(np.mean(bars)), 3) if bars else None,
            "chroma_beat": round(float(np.mean(beats)), 3) if beats else None,
            "chroma_beat_min": round(float(min(beats)), 3) if beats else None,
            "crest_ref": round(envelope_crest(whole_r, a, b), 3),
            "crest_cand": round(envelope_crest(whole_c, a, b), 3),
            "mel": round(mel, 3),
            "mfcc": round(mfcc, 2),
            "band_env": _band_env(rr, cc),
        })
    return out


def outliers(ref_w, cand_w, limit=4.0):
    rows = []
    for a, b in zip(ref_w, cand_w):
        d = b["rms"] - a["rms"]
        if abs(d) > limit:
            rows.append({"t": a["t"], "delta": round(d, 2), "ref": round(a["rms"], 2), "cand": round(b["rms"], 2)})
    return rows


def gate(base, cur, tol):
    worse = []
    bw = base["windows"]
    cw = cur["windows"]
    n = min(len(bw), len(cw))
    for i in range(n):
        # baseline JSON stores the candidate of that render; both were scored on the same reference,
        # so the reference loudness is recovered as cand_rms - (we store ref alongside).
        err_b = abs(bw[i]["rms"] - bw[i]["ref"])
        err_c = abs(cw[i]["rms"] - cw[i]["ref"])
        if err_c > err_b + tol:
            worse.append({
                "t": cw[i]["t"],
                "was": round(err_b, 2),
                "now": round(err_c, 2),
                "delta_now": round(cw[i]["rms"] - cw[i]["ref"], 2),
            })
    return worse


def attach_ref(score, ref_score):
    """Store the reference loudness next to the candidate so a later gate can run offline."""
    for w, r in zip(score["windows"], ref_score["windows"]):
        w["ref"] = r["rms"]
        w["ref_bands"] = r["bands"]
    for s, r in zip(score["segments"], ref_score["segments"]):
        s["ref"] = r["rms"]
        s["ref_bands"] = r["bands"]
        s["ref_centroid"] = r["centroid"]
    score["ref_stereo"] = ref_score["stereo"]
    score["ref_rms"] = ref_score["rms"]
    score["ref_onsets"] = ref_score["onsets"]


def fmt_delta(x):
    if x is None:
        return "—"
    return f"{x:+.2f}"


def print_report(score, probes, outs, onset_match, worse):
    g = probes["global"]
    print(f"duration {score['seconds']:.2f}s   RMS {g['rms_cand']:.2f} vs ref {g['rms_ref']:.2f} ({g['rms_cand']-g['rms_ref']:+.2f} dB)")
    print(f"stereo side/mid {g['stereo_cand']:.4f} vs ref {g['stereo_ref']:.4f}")
    print(f"peak {score['peak']:.2f} dBFS")
    print(f"onsets matched {onset_match['matched']}  missed {onset_match['missed']}  extra {onset_match['extra']}  "
          f"median |dt| {onset_match['median_abs_s']}  bias {onset_match['median_signed_s']}")
    print(f"0.25s loudness outliers |Δ|>4 dB: {len(outs)}")
    for row in outs:
        print(f"  {row['t']:6.2f}s  {row['delta']:+.2f} dB   ref {row['ref']:.2f}  cand {row['cand']:.2f}")
    print("\nsegments (cand − ref), bands sub bass low mid hi air, centroid Hz")
    for s in score["segments"]:
        bd = [s["bands"][i] - s["ref_bands"][i] for i in range(6)]
        names = " ".join(f"{d:+5.1f}" for d in bd)
        print(f"  {s['t']:5.1f}s  rms {s['rms']-s['ref']:+5.2f}  {names}   cen {s['centroid']:.0f}/{s['ref_centroid']:.0f}  gap {s['gap']}")
    print("\nprobes")
    for key in ("endcard_voice", "swimmer_shouts"):
        p = probes[key]
        print(f"  {key}: rms {p['rms_cand']:.2f} vs {p['rms_ref']:.2f}  "
              f"f0 {p['f0_cand']} vs {p['f0_ref']} (cand {p['f0_cand_p10_p90']} ref {p['f0_ref_p10_p90']}, "
              f"voiced {p['voiced_cand']}/{p['voiced_ref']})  env {p['env_corr']}  "
              f"onset {p['onset_cand']} vs {p['onset_ref']}  floor {p['floor_cand']} vs {p['floor_ref']}")
        print(f"    bands {p['bands_delta']}")
    for key in ("buzz_15_2_15_8", "dip_15_25_15_50", "seg1_air", "dusk_air", "lowmid_48_51", "gap_50_9_51_3", "hiss_37_2_38_4"):
        p = probes[key]
        if "peak_delta_db" in p:
            print(f"  {key}: peak {p['peak_hz_cand']} Hz {p['peak_db_cand']} dB vs {p['peak_hz_ref']} Hz {p['peak_db_ref']} dB  ({fmt_delta(p['peak_delta_db'])})")
        else:
            print(f"  {key}: rms {fmt_delta(p['rms_delta'])}  cen {p['centroid_cand']:.0f} vs {p['centroid_ref']:.0f}  bands {p['bands_delta']}")
    if "music" in probes:
        msc = probes["music"]
        print("\nscore")
        print(f"  tempo ref {msc['tempo_ref_bpm']:.1f} BPM ac {msc['tempo_ref_ac']:.3f}   "
              f"cand {msc['tempo_cand_bpm']:.1f} BPM ac {msc['tempo_cand_ac']:.3f}")
        print(f"  onset xcorr {msc['onset_xcorr']:+.3f} at {msc['onset_lag_ms']} ms   "
              f"segment mean {msc['onset_seg_mean']:+.3f}")
        print(f"  chroma frame {msc['chroma_frame']:.3f}   per bar {msc['chroma_bar']:.3f}   "
              f"pcs ref {' '.join(msc['pcs_ref'])}   cand {' '.join(msc['pcs_cand'])}")
        print(f"  envelope crest 0-9 s  ref {msc['crest_ref']:.2f}   cand {msc['crest_cand']:.2f}")
        for s in msc.get("sections") or []:
            env = " ".join(f"{k} {v:+.2f}" for k, v in s["band_env"].items())
            print(f"  {s['name']:9} frame {s['chroma_frame']}  beat {s.get('chroma_beat')}  "
                  f"bar-min {s['chroma_bar_min']}  bar-mean {s['chroma_bar_mean']}  "
                  f"crest ref {s['crest_ref']:.2f} cand {s['crest_cand']:.2f}")
            print(f"             mel {s['mel']:.3f}  mfcc {s['mfcc']:.2f}  env {env}")
            print(f"             roll95 whole {s['rolloff_whole_cand']}/{s['rolloff_whole_ref']} Hz"
                  f"   frame {s['rolloff_frame_cand']}/{s['rolloff_frame_ref']} Hz")
        fan = msc.get("fanfare_rolloff")
        if fan:
            print(f"  fanfare 46.1-48.1  whole {fan['cand_whole']}/{fan['ref_whole']} Hz"
                  f"   frame {fan['cand_frame']}/{fan['ref_frame']} Hz")
        audit = msc.get("audit") or {}
        if audit.get("sections"):
            print("  flatness / 107 ms persistence (pass-8 spans)")
            for s in audit["sections"]:
                print(f"    {s['name']:9} flat {s['flatness_cand']:.3f} / {s['flatness_ref']:.3f}"
                      f"   persist {s['persist_cand']:.3f} / {s['persist_ref']:.3f}")
            jumps = audit.get("boundary_jumps") or []
            print(f"  boundary jumps >4 dB and >2.5 dB past the reference: {len(jumps)}")
            for row in jumps[:12]:
                print(f"    {row['t']:6.2f}s  {row['cand']:+.1f} dB  (ref {row['ref']:+.1f})")
    real = probes.get("realism")
    if real:
        br, bb = real["brightness"], real["ref_brightness"]
        bi, rb = real["bite"], real["ref_bite"]
        ob, ro = real["offbeat"], real["ref_offbeat"]
        print("\nnotes 17.6-42 s, side channel")
        print(f"  within-note |d centroid| / 10.7 ms   median {br['median_hz']} vs {bb['median_hz']} Hz"
              f"   p90 {br['p90_hz']} vs {bb['p90_hz']}   ({br['notes']} notes)")
        print(f"  attack bite >2 kHz, 0-30 ms minus 60-150 ms   {bi['bite_db']} vs {rb['bite_db']} dB")
        print(f"  off-beat rise vs the eighth grid   {ob['mean_ms']:+.1f} ms (std {ob['std_ms']}) vs"
              f" {ro['mean_ms']:+.1f} ms (std {ro['std_ms']})")
    clicks = probes.get("clicks")
    if clicks:
        times = "  ".join(f"{c['t']:.2f}s {c['ratio']:.1f}x" for c in clicks["clicks"]) or "none"
        print(f"\nclicks  d2/locRMS > {clicks['thr']:.0f}:  {clicks['count']}   {times}")
    ultra = probes.get("ultrasonic")
    if ultra:
        print(f"16-20 kHz  {ultra['delta_db']:+.1f} dB vs ref")
    if worse is not None:
        print(f"\ngate: {len(worse)} windows worse")
        for row in worse[:40]:
            print(f"  {row['t']:6.2f}s  err {row['was']:.2f} -> {row['now']:.2f}  (Δ {row['delta_now']:+.2f})")
        if len(worse) > 40:
            print(f"  … {len(worse) - 40} more")


def main():
    ap = argparse.ArgumentParser(description=__doc__)
    ap.add_argument("--ref", required=True)
    ap.add_argument("--cand", required=True)
    ap.add_argument("--save", help="write the score JSON")
    ap.add_argument("--baseline", help="previous --save JSON; gate loudness windows against it")
    ap.add_argument("--tol", type=float, default=0.25, help="allowed growth in a window's absolute loudness error, dB")
    args = ap.parse_args()

    ref = read_wav(args.ref)
    cand = read_wav(args.cand)
    n = min(len(ref), len(cand))
    # Drop a trailing partial window so both sides use the same grid.
    nwin = window_count(n, WIN)
    n = int(round(nwin * WIN * SR))
    ref = ref[:n]
    cand = cand[:n]

    ref_score = analyse(ref)
    score = analyse(cand)
    attach_ref(score, ref_score)
    probes = named_probes(ref, cand)
    # round a few probe floats for the JSON
    def tidy(o):
        if isinstance(o, float):
            return round(o, 4)
        if isinstance(o, dict):
            return {k: tidy(v) for k, v in o.items()}
        if isinstance(o, list):
            return [tidy(v) for v in o]
        return o

    probes = tidy(probes)
    probes["music"] = music_metrics(ref, cand)
    probes["realism"] = {
        "brightness": note_brightness(cand), "ref_brightness": note_brightness(ref),
        "bite": attack_bite(cand), "ref_bite": attack_bite(ref),
        "offbeat": offbeat_rise(cand), "ref_offbeat": offbeat_rise(ref),
    }
    probes["clicks"] = isolated_clicks(cand)
    probes["ultrasonic"] = ultrasonic(ref, cand)
    score["probes"] = probes
    outs = outliers(ref_score["windows"], score["windows"])
    score["outliers"] = outs
    onset_match = match_onsets(ref_score["onsets"], score["onsets"])
    score["onset_match"] = onset_match

    worse = None
    if args.baseline:
        with open(args.baseline) as f:
            base = json.load(f)
        worse = gate(base, score, args.tol)
        score["gate"] = {"tol": args.tol, "worse": len(worse), "windows": worse}

    print_report(score, probes, outs, onset_match, worse)
    if args.save:
        # Onsets of the candidate only need to be listed once; ref onsets are stored for the next gate's curiosity.
        with open(args.save, "w") as f:
            json.dump(score, f)
        print(f"\nwrote {args.save}")
    if worse:
        sys.exit(2)


if __name__ == "__main__":
    main()
