// The tune, played from the score in score.js.
//
// Gameplay is the chart: detached bass notes on the beats, chord chops only
// on the off-beat eighths, a melody on top. The written duration is the
// duration. 15.03–17.63 s is cut, because the reference stops the music
// there for the shouts. The city and the end card still use the older
// held voices; the next pass replaces them.
import { hz } from './synth.js';
import { BASS, CHORDS, MELODY } from './score.js';

export const BEAT0 = 17.64;
export const BEAT = 0.3585;
export const beatTime = (k) => BEAT0 + k * BEAT;

const SHOUT = [15.03, 17.63];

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
  // Through the cadence at 46.1 s the notes are already written short.
  // Stretching them would turn the off-beat chops back into a pad.
  if (t < 46.1) return { kind: 'horn', chord: 0.16, bass: 0.22, mel: 0.11, lp: 2400, a: 0.012, rel: 0.07, stretch: 1 };
  // City fanfare: brass and timpani, and it is over at 47.45 s.
  if (t < 47.45) return { kind: 'brass', chord: 0.16, bass: 0.19, mel: 0, lp: 4500, a: 0.05, rel: 0.16, stretch: 1 };
  // Dark percussion under the castle, and nothing at all once the line starts.
  if (t < 51.2) return { kind: 'drum', chord: 0, bass: 0.18, mel: 0, lp: 400, a: 0.01, rel: 0.08, stretch: 1 };
  return { kind: 'none', chord: 0, bass: 0, mel: 0, lp: 400, a: 0.01, rel: 0.05, stretch: 1 };
}

// How loud this bar's notes are allowed to be. Where the effects already
// sit on the reference, the orchestra stays under them; where the effects
// leave a hole, the notes fill it. This is the mix, not a master ride.
const BAR_GAIN = [
  [0.0, 0.78], [0.432, 0.78], [1.866, 0.78], [3.3, 0.72], [4.734, 0.7], [6.168, 0.78],
  [7.602, 0.95], [9.036, 0.88], [10.47, 0.62], [11.904, 0.85], [13.338, 0.8], [14.772, 0.74],
  [16.206, 0.66], [17.64, 0.85], [19.074, 0.87], [20.508, 0.91], [21.942, 0.74], [23.376, 0.8],
  [24.81, 0.94], [26.244, 0.93], [27.678, 0.83], [29.112, 0.85], [30.546, 0.77], [31.98, 0.93],
  [33.414, 0.8], [34.848, 0.78], [36.282, 0.96], [37.716, 0.95], [39.15, 0.98], [40.584, 0.96],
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
    if (p.chord === 0) continue;
    // The rise wants to sit about 11 ms after the eighth, not 20 ms after it.
    // The bellows itself takes the rest of the way to the peak.
    const pocket = t >= 17.6 && t < 42 ? -0.009 : 0;
    // C4 on the bottom of every triad was a straight line through M1–M8.
    // The same pitch class an octave up breaks that line.
    const voiced = note === 'C4' && t < 46.1 ? 'C5' : note;
    const spread = t >= 17.6 && t < 42 ? 2.4 : 1;
    const pan = Math.max(-0.72, Math.min(0.72, (((voiced.charCodeAt(0) + (voiced.includes('#') ? 1 : 0)) % 5) * 0.14 - 0.28) * spread));
    play(t + pocket, dur * p.stretch, (tt, dd) => {
      if (p.kind === 'brass') {
        const low = hz(note) < 200;
        // Mid brass was about 6 dB hot. The low notes stay, the upper ones sit back.
        k.horn(tt, {
          f: note, dur: dd, gain: p.chord * level * (low ? 0.45 : 0.58),
          a: 0.05, rel: 0.16, pan: low ? 0 : pan * 1.6, bright: !low,
          top: !low && tt >= 46.95,
        });
      } else if (t < 46.1) {
        // Reed body plus a short pizzicato. The pad is what made the chords
        // into a bar-long slab; these two stop when the written note stops.
        // The pluck used to be the whole attack. It is only the tongue now,
        // so the bellows sets the peak.
        k.reed(tt, { f: voiced, dur: dd, gain: p.chord * level * 0.48, lp: 4200, a: 0.05, pan, chop: true });
        k.reed(tt, { f: voiced, dur: dd, gain: p.chord * level * 0.28, lp: 4200, a: 0.05, pan: -pan, detune: 1.001, chop: true });
        k.pluck(tt, { f: voiced, dur: Math.min(0.02, dd), gain: p.chord * level * 0.16, bright: 0.55, pan: -pan });
      }
    });
  }

  for (const [t, dur, note, vel] of BASS) {
    const p = palette(t);
    if (p.bass === 0) continue;
    const level = vel * barGain(t);
    play(t, dur * Math.min(p.stretch, 1.15), (tt, dd) => {
      // Beats 2 and 4 of the oom-pah sit under beats 1 and 3.
      const step = Math.round((tt - 9.65) / 0.3585);
      const phase = ((step % 4) + 4) % 4;
      const gameplay = p.kind === 'horn' && tt >= 17.6 && tt < 44.0;
      // Beats 2 and 4 sit further under 1 and 3. At 0.87 the half-note
      // pulse in 40–200 Hz stayed near 0.21 against the reference 0.38.
      // Through the gameplay the note itself is only 2.5 dB quieter on
      // the weak beats; the kick, which they do not get, makes the rest.
      const accent = gameplay ? 1 : p.kind !== 'horn' ? 1 : phase === 1 ? 0.68 : phase === 3 ? 0.78 : 1;
      const strong = p.kind === 'horn' && (phase === 0 || phase === 2);
      // City timpani stays centred. Its reverb tail is what 47.7 s still has.
      k.warmBass(tt, {
        f: note, dur: dd, gain: p.bass * level * accent,
        pan: p.kind === 'brass' ? 0 : -0.12,
        bus: p.kind === 'brass' ? 'center' : 'music',
        hold: strong && !gameplay ? 0.14 : 0,
        plateau: gameplay,
        kick: gameplay && strong,
        weak: gameplay && !strong,
      });
      // The beat attack is short of the reference above 4 kHz. One stick,
      // 25 ms, on the four beats of the bar.
      if (p.kind === 'horn' && tt >= 17.6 && tt < 42) k.pick(tt, { gain: p.bass * level * 0.071 });
    });
  }

  for (const [t, dur, note, vel] of MELODY) {
    const p = palette(t);
    const stretch = p.kind === 'mallet' ? 0.85 : p.stretch;
    play(t, dur * stretch, (tt, dd) => {
      if (p.mel === 0) return;
      // M18–M19 was 4 to 6 dB under the reference's E7 wall.
      const climax = t >= 42.0 && t < 44.9 ? 2.15 : 1;
      const gain = p.mel * vel * barGain(t) * climax;
      if (t < 46.1) {
        // The two notes inside the 31.5 s hole stay centred and dry.
        const flick = t >= 31.55 && t < 31.95;
        const trem = t >= 42.0 && t < 44.9;
        // Gameplay lead skips the Haas pair. On the wide bus it was the side
        // energy sitting on the downbeat between the chops.
        const bus = flick ? 'voice' : trem ? 'music' : 'mid';
        // One line now, not the E/G#/B stack, so every note speaks at the
        // level the E5 used to. The harm bus skips the clipper.
        const root = trem ? (note === 'G#5' ? 0.24 : note === 'B5' ? 0.19 : 0.5) : 1;
        // Centred on the downbeat. A panned lead was the side energy between
        // the chops, and that is what kept the side from dropping.
        const side = trem ? ((Math.round(t * 20) % 2) ? 0.6 : -0.6) : 0.14;
        // The tremolo skips the Haas pair, which was folding it back to the middle.
        const lineBus = trem ? 'harm' : bus;
        k.reed(tt, { f: note, dur: dd, gain: gain * 1.05 * root, lp: 6400, a: 0.02, pan: flick ? 0 : side, bus: lineBus, vib: !flick && dd >= 0.3, lead: true });
        if (!flick) k.reed(tt, { f: note, dur: dd, gain: gain * (trem ? 0.45 : 0.18) * root, lp: 6400, a: 0.02, pan: side, bus: lineBus, detune: 1.004, lead: true });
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
