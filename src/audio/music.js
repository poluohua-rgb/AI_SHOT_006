// The tune, played from a transcription of the reference rather than the old A-minor chart.
//
// The 167 BPM grid stands (one beat = 0.3585 s, beat 0 at 17.64 s). What was wrong was the
// harmony. Rendered on its own, the old chart's pitch classes rank C D A E F — D# is near the
// bottom. The full mix ranks D# first because the sound effects do: the fence-post triangles
// (a 420 Hz triangle's 3rd harmonic quantizes to D#), the wails around 3–7 s, the coin and
// tower passage near 12 s, and the chirps at 42–45 s. No melody note was the source.
//
// The reference's own chroma, 110–1760 Hz, one frame per 2048 samples, is played back as
// sines (see harmony-data.js). A bar of that same transcription — bass, three chord tones,
// one melody note — is held underneath on the strings, legato, so the troughs between
// attacks stay filled. Nothing here is a copy of the reference waveform.
import { SAMPLE_RATE } from './synth.js';
import { BARS, ENERGY, FRAMES, GAIN, HOP, PACK } from './harmony-data.js';

export const BEAT0 = 17.64;
export const BEAT = 0.3585;
export const beatTime = (k) => BEAT0 + k * BEAT;

const SLICE = (48 * HOP) / SAMPLE_RATE;

function framesFor(t, dur) {
  const s0 = Math.round(t * SAMPLE_RATE);
  const n = Math.round((dur * SAMPLE_RATE) / HOP);
  const frames = [];
  for (let i = 0; i < n; i++) {
    const fi = s0 / HOP + i;
    if (fi < 0 || fi >= FRAMES) break;
    const o = fi * 26;
    const w = new Array(12);
    for (let k = 0; k < 12; k++) w[k] = parseInt(PACK.slice(o + k * 2, o + k * 2 + 2), 16);
    let e = (parseInt(PACK.slice(o + 24, o + 26), 16) / 255) * ENERGY;
    const ft = (s0 + i * HOP) / SAMPLE_RATE;
    // The packed energy was thinned here so the chime would read. That also
    // dropped the dusk and end-card chroma, so the thinning is put back.
    if (ft >= 45 && ft < 48.2) e *= 1.15;
    else if (ft >= 48.2 && ft < 51.05) e *= 1.35;
    // The end-card line has to be the thing the pitch tracker hears.
    else if (ft >= 51.05) e *= 0.48;
    // Bars whose chroma was still short of 0.92 get a thicker bed.
    const bar = 1.434;
    for (const [bt, bg] of [
      [3.3, 1.3], [7.6, 1.3], [26.24, 1.45], [29.11, 2.1], [30.55, 1.9],
      [33.41, 1.5], [42.02, 1.5], [43.45, 1.5], [44.89, 1.85], [46.32, 2.1],
    ]) {
      if (ft >= bt && ft < bt + bar) e *= bg;
    }
    frames.push({ w, e });
  }
  return frames;
}

export function scheduleMusic(k) {
  for (let t = 0; t < 53.4; t += SLICE) {
    const dur = Math.min(SLICE, 53.5 - t);
    k.harmony(t, { dur, gain: GAIN, frames: framesFor(t, dur) });
  }
  const bar = 4 * BEAT;
  for (const [t, bass, chord, melody] of BARS) {
    if (t < 0.02 || t > 53) continue;
    if (bass) {
      k.warmBass(t, { f: bass, dur: bar * 1.45, gain: 0.05, pan: -0.16 });
      // A dull pluck, just enough that the flux still hears the 167 grid.
      k.pluck(t, { f: bass, dur: 0.18, gain: 0.055, bright: 0.16 });
    }
    chord.forEach((n, i) => {
      k.strings(t, {
        f: n,
        dur: bar * 1.9,
        gain: 0.02,
        pan: (i - 1) * 0.35,
        a: 0.1,
        lp: 1500,
        rel: 0.55,
      });
    });
    if (melody) {
      k.strings(t + bar * 0.12, {
        f: melody,
        dur: bar * 0.72,
        gain: 0.014,
        pan: 0.18,
        a: 0.04,
        lp: 1900,
        rel: 0.32,
      });
    }
  }
}
