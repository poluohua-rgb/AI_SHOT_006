// The background tune: a sneaky comedy "oom-pah" in A minor at 167.4 BPM (one beat = 0.3585 s).
// Pizzicato bass on every beat, pizzicato chord stabs on every off-beat, a light tick of percussion and
// an occasional clarinet line, following the bass line / harmony heard in the reference:
//   2.78 s   pick-up (E F# G#) into section A (Am ... F ... E7 ... Am Dm E7), which stops dead at 14.8 s
//   17.12 s  same pick-up into section B (Am Dm G C F Dm E7, four beats per chord, walking E D C B back to Am)
//   32.0 s   section C, the circle of fifths two beats per chord (Am Dm G C F Bdim E7 Am), ending on C at 47.1 s
import { hz } from './synth.js';

export const BEAT0 = 17.66; // clip time of beat 0 (first downbeat of section B)
export const BEAT = 0.3585;
export const beatTime = (k) => BEAT0 + k * BEAT;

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

export const MUSIC_LEVEL = 0.375;

export function scheduleMusic(k) {
  const L = MUSIC_LEVEL;
  const bassNote = (t, note, g = 1) => {
    k.pluck(t, { f: note, dur: 0.3, gain: 0.62 * g * L, bright: 0.35 });
    k.pluck(t, { f: hz(note) * 2, dur: 0.22, gain: 0.3 * g * L, bright: 0.55 });
    k.tone(t, { f: hz(note) * 2, dur: 0.2, gain: 0.3 * g * L, type: 'triangle', bus: 'music', a: 0.006 });
    k.noise(t, { dur: 0.03, gain: 0.16 * g * L, f: 3300, q: 0.6, a: 0.001, bus: 'music' });
  };
  const stab = (t, chord, g = 1) => {
    CHORDS[chord].forEach((n, i) => {
      k.pluck(t + i * 0.004, { f: n, dur: 0.16, gain: 0.2 * g * L, bright: 0.7, pan: i * 0.35 - 0.35 });
    });
    k.pluck(t, { f: hz(CHORDS[chord][2]) * 2, dur: 0.12, gain: 0.07 * g * L, bright: 0.8, pan: 0.2 });
    k.noise(t, { dur: 0.035, gain: 0.05 * g * L, type: 'highpass', f: 7000, bus: 'music' });
  };

  for (const s of SECTIONS) {
    const bass = s.bass.trim().split(/\s+/);
    const chords = s.chords.trim().split(/\s+/);
    const lv = s.level || 1;
    if (s.pickup) s.pickup.forEach((n, i) => bassNote(beatTime(s.start - 1.5 + i * 0.5), n, 0.7 * lv));
    bass.forEach((tok, i) => {
      const t = beatTime(s.start + i);
      const [a, b] = tok.split('+');
      if (a !== '-') {
        bassNote(t, a, lv);
        k.tone(t, { f: hz(a) * 2, dur: BEAT * 0.92, gain: 0.11 * lv * L, type: 'triangle', bus: 'wet', a: 0.03, hold: BEAT * 0.7, pan: i % 2 ? 0.55 : -0.55 });
      }
      if (b) bassNote(t + BEAT / 2, b, 0.85 * lv);
      const ch = chords[i];
      if (ch && ch !== '-') stab(t + BEAT / 2, ch, lv);
    });
  }
  // final chord: one last plucked C major under the held clarinet note
  stab(beatTime(82), 'C', 1.2);
  for (const [b, len, note] of MELODY) {
    k.reed(beatTime(b), { f: note, dur: len * BEAT * (len >= 1 ? 0.96 : 0.9), gain: 0.085 * L, pan: -0.15 });
  }
  k.reed(beatTime(82), { f: 'E5', dur: BEAT, gain: 0.05 * L, pan: 0.2 });
  // The tune stops near 47.1 s. A bed that started at 47.35 made 47.5-48.3 s about
  // 7-10 dB hot, so this one waits until the night air has settled. It underpins the
  // blocks (48-51 s low-mid) and then gets out of the way before the title.
  for (const [f, g] of [[165, 0.0055], [247, 0.004], [330, 0.0028]]) {
    k.tone(48.55, { f, dur: 1.85, gain: g, type: 'sine', bus: 'music', a: 0.18, hold: 1.15, curve: 2.6, pan: f < 200 ? -0.25 : 0.3 });
  }
  k.noise(48.6, { dur: 1.7, gain: 0.0032, type: 'bandpass', f: 640, q: 0.55, a: 0.15, hold: 1.0, curve: 2.4, bus: 'music' });
  // 50.75-50.95 was a few dB hot and 51.00-51.25 was a hole (the reference is already
  // near -48 dB there, just not empty). A short quiet hiss bridges into the voice.
  k.noise(49.02, { dur: 0.18, gain: 0.2, type: 'bandpass', f: 520, q: 0.7, a: 0.015, hold: 0.1, curve: 2.8, bus: 'music' });
  k.noise(51.02, { dur: 0.22, gain: 0.013, type: 'lowpass', f: 900, a: 0.03, hold: 0.08, curve: 4.5, bus: 'music' });
}
