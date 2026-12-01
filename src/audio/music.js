// The background tune, played from the transcribed bass line. A 167 BPM grid (one beat = 0.3585 s)
// is the one the reference bass onsets actually sit on: the F–C / D–A figures at 23.4–26.1 s and the
// A–E figures at 17.5–19.5 s land within about 40 ms, while a rigid 150 BPM grid misses them (median
// error about 96 ms). The autocorrelation also peaks at 167, with a weaker lobe at 150 — that lobe is
// the loose bounce, not a second tempo. The grid is therefore 167, nudged 20 ms early (the mix lagged
// the reference by that much) and swayed by a slow rubato so it is not a metronome.
//
// The notes are the same transcription as before (the bass line checked out). What changed is the
// orchestra: sustained bass with a real fundamental and a sub octave, legato strings on the chords
// and the melody, and a quiet string bed from the downbeat. No plucked noise transient.
//   0.02 s   quiet Am bed under the opening, until the pick-up
//   2.76 s   pick-up (E F# G#) into section A, which ends near 14.8 s
//   17.10 s  same pick-up into section B
//   31.98 s  section C, ending as the night falls (~46.9 s)
import { hz } from './synth.js';

export const BEAT0 = 17.64; // clip time of beat 0, 20 ms earlier than the old grid
export const BEAT = 0.3585;
export const beatTime = (k) => BEAT0 + k * BEAT;
// Slow rubato, a couple of cents of a beat, so the pulse is not a click track.
const sway = (k) => 0.008 * Math.sin(k * 0.47);
const at = (k) => beatTime(k) + sway(k);

const CHORDS = {
  Am: ['A4', 'C5', 'E5'],
  Dm: ['A4', 'D5', 'F5'],
  G: ['B4', 'D5', 'G5'],
  G7: ['B4', 'F5', 'G5'],
  C: ['C5', 'E5', 'G5'],
  F: ['A4', 'C5', 'F5'],
  E7: ['G#4', 'D5', 'E5'],
  E: ['G#4', 'B4', 'E5'],
  Bdim: ['B4', 'D5', 'F5'],
};

// One token per beat. "X+Y" = two eighth notes. "-" = rest.
const SECTIONS = [
  {
    start: -40,
    level: 1.25,
    pickup: ['E1', 'F#1', 'G#1'],
    bass: `A1 E1 A1 E1   A1 E1 G#1+A1 G1   F1 C2 F1 C2   E1 B1 E1 G#1
           A1 E1 A1 E1   A1 E1 A1 B1+C2    D2 A1 D2 A1   E1 B1 E1 B1   A1`,
    chords: `Am Am Am Am   Am Am E7 Am   F F F F   E7 E7 E7 E7
             Am Am Am Am   Am Am Am Am   Dm Dm Dm Dm   E7 E7 E7 E7   -`,
  },
  {
    start: 0,
    pickup: ['E1', 'F#1', 'G#1'],
    bass: `A1 E1 A1 E1   D2 A1 D2 A1   G1 D2 G1 D2   C2 G1 B1 G1
           F2 C2 F2 C2+F2   D2 A1 D2 A1+D2   E2 B1 E2 B1   E2 D2 C2 B1
           A1 E1 A1 E1   A1 E1 A1 E1`,
    chords: `Am Am Am Am   Dm Dm Dm Dm   G G G G   C C C C
             F F - F   Dm Dm Dm Dm   E E E7 E7   E7 E7 E E
             Am Am Am Am   Am Am Dm E7`,
  },
  {
    start: 40,
    bass: `A1 E1 D2 A1   G1 D2 C2 G1   F2 C2 B1 F2   E2 B1 A1 E2
           A1 E2 D2 A1   G1 D2 C2 G1   F2 C2 B1 F2   E2 B1 E2 B1
           A1 E1 A1 E1   D2 A1 G1 D2   G1 G1 C2`,
    chords: `Am Am Dm Dm   G G C C   F F Bdim Bdim   E7 E7 Am Am
             Am Am Dm Dm   G G C C   F F Bdim Bdim   E7 E7 E7 E7
             Am Am Am Am   Dm Dm G G   G7 G7 -`,
  },
];

// Clarinet: [beat, length in beats, note]
const MELODY = [
  // section A
  [-16, 1, 'D5'], [-15, 1, 'C5'], [-14, 1, 'B4'], [-13, 1, 'A4'], [-12, 2, 'G#4'], [-10, 1, 'B4'], [-9, 1, 'E5'],
  // section B: the D C B A descent over D minor, answered on E
  [20, 1, 'D5'], [21, 1, 'C5'], [22, 1, 'B4'], [23, 1, 'A4'], [24, 2, 'G#4'], [26, 1, 'B4'], [27, 1, 'E5'],
  // section C
  [42, 0.5, 'D5'], [42.5, 0.5, 'F5'], [43, 1, 'C6'], [44, 0.5, 'B5'], [44.5, 0.5, 'G5'], [45, 1, 'D5'],
  [46, 0.5, 'E5'], [46.5, 0.5, 'C5'], [47, 0.5, 'E5'], [47.5, 0.5, 'G5'], [48, 0.5, 'F5'], [48.5, 0.5, 'D5'], [49, 1, 'A5'],
  [50, 0.5, 'B4'], [50.5, 0.5, 'F5'], [51, 1, 'D5'], [52, 0.5, 'E5'], [52.5, 0.5, 'D#5'], [53, 0.5, 'E5'], [53.5, 0.5, 'G#5'],
  [54, 1, 'E5'], [55, 0.5, 'E5'], [55.5, 0.5, 'D5'], [56, 1, 'D5'], [57, 0.5, 'D5'], [57.5, 0.5, 'G5'],
  [58, 0.5, 'A5'], [58.5, 0.5, 'C6'], [59, 1, 'C6'], [60, 0.5, 'E6'], [60.5, 0.5, 'D6'], [61, 1, 'B5'],
  [62, 1, 'G5'], [63, 0.5, 'E5'], [63.5, 0.5, 'G5'], [64, 1, 'A5'], [65, 0.5, 'C6'], [65.5, 0.5, 'A5'],
  [66, 0.5, 'F5'], [66.5, 0.5, 'D5'], [67, 1, 'B4'], [68, 0.5, 'E5'], [68.5, 0.5, 'G#5'], [69, 1, 'B5'],
  [72, 1, 'A5'], [73, 0.5, 'C6'], [73.5, 0.5, 'E5'], [74, 1, 'A5'], [75, 1, 'E5'],
  [76, 0.5, 'F5'], [76.5, 0.5, 'A5'], [77, 1, 'D6'], [78, 0.5, 'B5'], [78.5, 0.5, 'D6'], [79, 1, 'G5'],
  [80, 0.5, 'G5'], [80.5, 0.5, 'C6'], [81, 0.5, 'D6'], [81.5, 0.5, 'B5'], [82, 1, 'C6'],
];

export const MUSIC_LEVEL = 0.5;

export function scheduleMusic(k) {
  const L = MUSIC_LEVEL;
  // Sustained fundamental under a dull pluck. The pluck keeps the beat (and the
  // chroma the bright arrangement had); the sine is the sub-bass the pluck lacked.
  const bassNote = (t, note, g = 1, beats = 1) => {
    const dur = Math.min(beats * BEAT * 0.98, 0.64);
    k.warmBass(t, { f: note, dur, gain: 0.13 * g * L, pan: -0.12 });
    k.pluck(t, { f: note, dur: Math.min(0.26, dur), gain: 0.42 * g * L, bright: 0.22 });
  };
  const pad = (t, chord, g = 1, beats = 1) => {
    const notes = CHORDS[chord];
    if (!notes) return;
    const dur = Math.min(beats * BEAT * 1.05, 0.78);
    notes.forEach((n, i) => {
      k.strings(t, { f: n, dur, gain: 0.05 * g * L, pan: (i - 1) * 0.36, a: 0.04 });
      k.pluck(t + BEAT * 0.48, { f: n, dur: 0.15, gain: 0.11 * g * L, bright: 0.28, pan: (i - 1) * 0.3 });
    });
  };

  // Opening: the reference is already musical at 0 s. A quiet Am bed fills the
  // troughs until the transcribed pick-up, without a new melody.
  k.warmBass(0.04, { f: 'A1', dur: 2.55, gain: 0.16 * L, pan: -0.1 });
  ['A3', 'C4', 'E4'].forEach((n, i) => {
    k.strings(0.04, { f: n, dur: 2.6, gain: 0.07 * L, pan: (i - 1) * 0.4, a: 0.12, lp: 1200 });
  });

  for (const s of SECTIONS) {
    const bass = s.bass.trim().split(/\s+/);
    const chords = s.chords.trim().split(/\s+/);
    const lv = s.level || 1;
    if (s.pickup) s.pickup.forEach((n, i) => bassNote(at(s.start - 1.5 + i * 0.5), n, 1.05 * lv, 0.5));
    bass.forEach((tok, i) => {
      const beat = s.start + i;
      const t = at(beat);
      const [a, b] = tok.split('+');
      const last = i === bass.length - 1;
      if (a !== '-') bassNote(t, a, lv * (last ? 0.7 : 1), b ? 0.5 : 1);
      if (b) bassNote(at(beat + 0.5), b, 0.8 * lv, 0.5);
      const ch = chords[i];
      if (ch && ch !== '-' && !last) pad(t, ch, lv * 0.9, 1);
    });
  }
  for (const [b, len, note] of MELODY) {
    const dur = len * BEAT * (len >= 1 ? 1.02 : 0.95);
    k.strings(at(b), { f: note, dur, gain: 0.04 * L, pan: -0.08, lp: 1800, a: 0.02, vib: [5.2, hz(note) * 0.003] });
    k.reed(at(b), { f: note, dur: dur * 0.96, gain: 0.055 * L, pan: 0.1 });
  }
  // The tune is over before the night birds. A bed that started at 47.35 made
  // 47.5-48.3 s hot, so this one waits, stays quiet, and leaves before the title.
  for (const [f, g] of [[110, 0.01], [165, 0.004], [220, 0.0032]]) {
    k.warmBass(48.7, { f, dur: 1.55, gain: g, pan: f < 150 ? -0.2 : 0.15 });
  }
  k.strings(48.7, { f: 'E3', dur: 1.45, gain: 0.012, pan: 0.25, a: 0.2, lp: 900 });
  k.strings(48.7, { f: 'A3', dur: 1.45, gain: 0.01, pan: -0.25, a: 0.2, lp: 900 });
  // 51.00–51.25 is a hole: the reference is quiet there, not empty.
  k.noise(51.0, { dur: 0.28, gain: 0.03, type: 'lowpass', f: 800, a: 0.03, hold: 0.12, curve: 4.0, bus: 'music' });
}
