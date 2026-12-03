// The tune, played from the score in score.js.
//
// The 167 BPM grid stands (one beat = 0.3585 s, beat 0 at 17.64 s). The notes
// are the transcription consolidated to a bass note, a chord and a melody per
// bar — onsets, durations, pitches and velocities — not a frame of spectrum
// played back as sines.
//
// What the reference's harmonic part actually is, section by section: a
// sustained layer with its centroid around 1400–1600 Hz and a slow envelope,
// which is the string pad. Opening (0–9 s) and the city conversions (42–45 s)
// put short mallet notes on the melody. Through the gameplay the melody is a
// soft horn over the strings, with a dull pizzicato on the downbeat so the
// grid stays in the onset flux. Dusk darkens the pad and drops the horn.
// The end card is a thin string chord under the spoken line. Percussion is
// the effects, not a part in this score.
//
// 15.82–17.62 s is left empty. The reference ducks the bed there so the
// swimmer's shout is the only thing in the midrange.
import { hz } from './synth.js';
import { BASS, CHORDS, MELODY } from './score.js';

export const BEAT0 = 17.64;
export const BEAT = 0.3585;
export const beatTime = (k) => BEAT0 + k * BEAT;

const SHOUT = [15.82, 17.62];

/** Split a note so it does not play across the shout. */
function cut(t, dur) {
  const [a, b] = SHOUT;
  const end = t + dur;
  if (end <= a || t >= b) return [[t, dur]];
  const parts = [];
  if (t < a) parts.push([t, a - t]);
  if (end > b) parts.push([b, end - b]);
  return parts.filter((p) => p[1] > 0.05);
}

/**
 * Instrument and level for the scene the note falls in.
 * stretch scales the written duration: longer where the reference crest is
 * low (a pad), shorter on the end card where the voice has to be the peak.
 */
function palette(t) {
  // The opening chord used to be held across the bar, and the spectrum
  // barely moved in 107 ms (persistence 0.67 against the reference 0.41).
  // The water bed now carries the floor, so the chord can be a short
  // voice that gets out of the way before the next one.
  if (t < 9) return { kind: 'string', chord: 0.1, bass: 0.05, mel: 0.014, lp: 1200, a: 0.03, rel: 0.16, stretch: 0.42 };
  if (t < 42) return { kind: 'horn', chord: 0.105, bass: 0.085, mel: 0.05, lp: 1600, a: 0.08, rel: 0.5, stretch: 1.15 };
  // A little shorter than the old pad, so the city calls can move the spectrum,
  // without leaving the hits bare.
  if (t < 45) return { kind: 'mallet', chord: 0.07, bass: 0.04, mel: 0.04, lp: 1900, a: 0.03, rel: 0.16, stretch: 0.6 };
  if (t < 48.15) return { kind: 'string', chord: 0.1, bass: 0.06, mel: 0.03, lp: 980, a: 0.06, rel: 0.28, stretch: 0.8 };
  return { kind: 'string', chord: 0.05, bass: 0.014, mel: 0.012, lp: 1400, a: 0.08, rel: 0.45, stretch: 1.05 };
}

// How loud this bar's notes are allowed to be. Where the effects already
// sit on the reference, the orchestra stays under them; where the effects
// leave a hole, the notes fill it. This is the mix, not a master ride.
const BAR_GAIN = [
  [0.0, 0.78], [0.432, 0.78], [1.866, 0.78], [3.3, 0.72], [4.734, 0.7], [6.168, 0.78],
  [7.602, 0.95], [9.036, 0.88], [10.47, 0.62], [11.904, 0.85], [13.338, 0.8], [14.772, 0.74],
  [16.206, 0.66], [17.64, 0.85], [19.074, 0.87], [20.508, 0.91], [21.942, 0.74], [23.376, 0.8],
  [24.81, 0.94], [26.244, 0.93], [27.678, 0.83], [29.112, 0.85], [30.546, 0.77], [31.98, 0.93],
  [33.414, 0.8], [34.848, 0.54], [36.282, 1.08], [37.716, 0.81], [39.15, 0.83], [40.584, 0.82],
  [42.018, 1.33], [43.452, 1.52], [44.886, 0.94], [46.32, 0.72], [47.754, 0.54], [49.188, 0.66],
  [50.622, 0.61], [52.056, 0.72],
];

function barGain(t) {
  let g = BAR_GAIN[0][1];
  for (const [bt, bg] of BAR_GAIN) {
    if (bt <= t + 0.02) g = bg;
    else break;
  }
  return g;
}

export function scheduleMusic(k) {
  const play = (t, dur, fn) => {
    for (const [tt, dd] of cut(t, dur)) fn(tt, dd);
  };

  for (const [t, dur, note, vel] of CHORDS) {
    const p = palette(t);
    const level = vel * barGain(t);
    play(t, dur * p.stretch, (tt, dd) => {
      k.strings(tt, {
        f: note,
        dur: dd,
        gain: p.chord * level,
        a: p.a,
        rel: p.rel,
        lp: p.lp,
        pan: ((note.charCodeAt(0) + (note.includes('#') ? 1 : 0)) % 5) * 0.14 - 0.28,
      });
    });
  }

  for (const [t, dur, note, vel] of BASS) {
    const p = palette(t);
    const level = vel * barGain(t);
    play(t, dur * Math.min(p.stretch, 1.15), (tt, dd) => {
      k.warmBass(tt, { f: note, dur: dd, gain: p.bass * level, pan: -0.18 });
    });
    if (t >= 9 && t < 45) {
      play(t, 0.2, (tt) => {
        k.pluck(tt, { f: note, dur: 0.2, gain: 0.03 * level, bright: 0.1, pan: -0.08 });
      });
    }
  }

  for (const [t, dur, note, vel] of MELODY) {
    const p = palette(t);
    const stretch = p.kind === 'mallet' ? 0.85 : p.stretch;
    play(t, dur * stretch, (tt, dd) => {
      const gain = p.mel * vel * barGain(t);
      if (p.kind === 'horn') {
        k.horn(tt, { f: note, dur: dd, gain, pan: 0.16, a: 0.06, rel: 0.25 });
      } else if (p.kind === 'mallet') {
        const f = hz(note);
        k.bell(tt, {
          gain,
          bus: 'music',
          pan: 0.28,
          partials: [[f, 1, Math.min(dd, 0.55)], [f * 2, 0.4, Math.min(dd, 0.32)]],
        });
      } else {
        k.strings(tt, { f: note, dur: dd, gain, a: p.a, rel: p.rel, lp: p.lp + 400, pan: 0.2 });
      }
    });
  }
}
