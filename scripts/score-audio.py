#!/usr/bin/env python3
"""Score a rendered soundtrack against the reference clip.

Compares 48 kHz stereo WAVs over the whole clip:

  - loudness of every 0.25 s window (RMS dBFS)
  - six-band spectrum of those windows and of each 3 s segment
  - onset times (spectral-flux peaks, matched to the reference)
  - stereo width (side RMS / mid RMS)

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
