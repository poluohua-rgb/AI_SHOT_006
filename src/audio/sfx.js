// Named sound effects, each built from the synth primitives. Signature: fx(kit, t, options).
// `g` is always a level multiplier; every effect starts exactly at `t` (clip seconds).
import { mulberry32 } from '../core/util.js';

export const FX = {
  /** One swimming stroke: a small splash with a watery "bloop". */
  paddle(k, t, { g = 1, f = 520 } = {}) {
    k.noise(t, { dur: 0.12, gain: 0.5 * g, f: 3100, q: 1.1, a: 0.014 });
    k.noise(t, { dur: 0.1, gain: 0.3 * g, f: 900, q: 0.8, a: 0.012 });
    k.noise(t, { dur: 0.08, gain: 0.22 * g, type: 'highpass', f: 4500, a: 0.01 });
    // The stroke itself is short. The water it throws keeps going, pink and dull, not a second splash.
    k.noise(t, { dur: 0.34, gain: 0.1 * g, type: 'lowpass', f: 900, q: 0.45, kind: 'pink', a: 0.03, hold: 0.08, curve: 2.2 });
    k.tone(t, { f, f2: f * 1.5, dur: 0.07, gain: 0.3 * g, a: 0.006 });
    k.tone(t, { f: f * 0.5, dur: 0.09, gain: 0.3 * g, a: 0.006 });
  },

  /** "!" alert sting: two bright pings and a puff of noise. */
  alert(k, t, { g = 1, f = 3300 } = {}) {
    k.tone(t, { f, dur: 0.3, gain: 0.22 * g, type: 'triangle', bus: 'wet' });
    k.tone(t + 0.02, { f: f * 1.27, dur: 0.28, gain: 0.18 * g, type: 'triangle', bus: 'wet' });
    k.noise(t, { dur: 0.5, gain: 0.5 * g, type: 'highpass', f: 1400, a: 0.01, hold: 0.12 });
    k.noise(t, { dur: 0.45, gain: 0.6 * g, type: 'lowpass', f: 700, a: 0.01, hold: 0.1 });
  },

  /** Short double blip for the red "!!" bubbles. */
  alert2(k, t, { g = 1 } = {}) {
    for (const [dt, f] of [[0, 1900], [0.15, 2500]]) {
      k.tone(t + dt, { f, dur: 0.12, gain: 0.2 * g, type: 'square', lp: 5000 });
      k.noise(t + dt, { dur: 0.04, gain: 0.25 * g, f: 3500, q: 0.7 });
    }
  },

  /** Heavy slap / thud with a low drop and a burst of spray. */
  impact(k, t, { g = 1, low = 150, len = 1, spray = 1, crack = 1, boom = 1 } = {}) {
    k.tone(t, { f: low, f2: 42, dur: 0.3 * len, gain: 1.1 * g * boom, a: 0.003 });
    // `crack` is the 1.5–8 kHz slap. The low tone is the boom and stays.
    k.noise(t, { dur: 0.34 * len, gain: 1.0 * g * crack, type: 'lowpass', f: 3200, f2: 260, a: 0.002 });
    k.noise(t, { dur: 0.03, gain: 0.5 * g * crack, type: 'highpass', f: 2500 });
    if (spray) {
      k.noise(t + 0.01, { dur: 0.5 * len, gain: 0.5 * g * spray, f: 2600, f2: 1300, q: 0.6, a: 0.02, hold: 0.08 });
      k.noise(t + 0.02, { dur: 0.42 * len, gain: 0.25 * g * spray, type: 'highpass', f: 5000, a: 0.02, hold: 0.05 });
    }
  },

  /**
   * Water thrown into the air. High band first, a little body under it,
   * no slap. The holes at 4.0 s and 5.5 s are this shape.
   */
  spray(k, t, { g = 1, dur = 0.25 } = {}) {
    k.noise(t, { dur, gain: 0.5 * g, type: 'highpass', f: 2400, a: 0.004, hold: dur * 0.22, curve: 3.4 });
    k.noise(t, { dur: dur * 0.75, gain: 0.32 * g, f: 1500, q: 0.55, a: 0.006, hold: dur * 0.18, curve: 3 });
    k.noise(t, { dur: dur * 0.45, gain: 0.16 * g, type: 'lowpass', f: 480, kind: 'brown', a: 0.008, curve: 3 });
  },

  /**
   * A crowd or a build arriving: low weight, a pink mid band and some air,
   * rising and falling rather than cracking.
   */
  swell(k, t, { g = 1, dur = 0.5 } = {}) {
    k.noise(t, { dur, gain: 0.5 * g, type: 'lowpass', f: 260, kind: 'brown', swell: 0.42 });
    k.noise(t, { dur, gain: 0.55 * g, f: 900, q: 0.45, kind: 'pink', swell: 0.4 });
    k.noise(t, { dur, gain: 0.28 * g, type: 'highpass', f: 2800, kind: 'pink', swell: 0.5 });
  },

  /** Water being thrashed: a bed of spray with random bubbly accents. { dur } */
  splashing(k, t, { g = 1, dur = 1, seed = 1 } = {}) {
    k.noise(t, { dur, gain: 0.3 * g, f: 1700, q: 0.5, swell: 0.3 });
    k.noise(t, { dur, gain: 0.3 * g, type: 'lowpass', f: 420, swell: 0.4, kind: 'brown' });
    const rnd = mulberry32(seed);
    for (let x = 0.03; x < dur - 0.1; x += 0.07 + rnd() * 0.09) {
      const f = 500 + rnd() * 1800;
      k.noise(t + x, { dur: 0.1 + rnd() * 0.1, gain: (0.25 + rnd() * 0.3) * g, f: 1200 + rnd() * 2600, q: 1.2, pan: rnd() - 0.5 });
      if (rnd() < 0.5) k.tone(t + x, { f, f2: f * 1.7, dur: 0.06, gain: 0.12 * g, pan: rnd() - 0.5 });
    }
  },

  /** Camera whip: band-passed air that sweeps up and back. */
  whoosh(k, t, { g = 1, dur = 0.3, f1 = 500, f2 = 2600, crack = 1 } = {}) {
    k.noise(t, { dur, gain: 0.6 * g * crack, f: f1, f2, fdur: dur * 0.55, q: 1.3, swell: 0.45 });
    k.noise(t, { dur, gain: 0.3 * g, type: 'lowpass', f: 500, swell: 0.4, kind: 'brown' });
    k.noise(t, { dur, gain: 0.04 * g * crack, type: 'highpass', f: 3200, kind: 'pink', swell: 0.45 });
  },

  /** Icon pop: quick rising bloop. */
  pop(k, t, { g = 1, f = 620 } = {}) {
    k.tone(t, { f, f2: f * 2.1, dur: 0.09, gain: 0.4 * g, a: 0.003 });
    k.noise(t, { dur: 0.02, gain: 0.35 * g, type: 'highpass', f: 3000 });
  },

  click(k, t, { g = 1, f = 3400 } = {}) {
    k.noise(t, { dur: 0.035, gain: 0.7 * g, f, q: 0.6, a: 0.001 });
    k.tone(t, { f: 210, f2: 120, dur: 0.05, gain: 0.3 * g, a: 0.001 });
  },

  /** Very high glitter pings. */
  sparkle(k, t, { g = 1, n = 4, f = 8200 } = {}) {
    for (let i = 0; i < n; i++) {
      k.tone(t + i * 0.022, { f: f * (1 + 0.09 * ((i * 5) % 4)), dur: 0.08, gain: 0.1 * g, bus: 'wet', pan: (i % 2) * 0.6 - 0.3 });
    }
  },

  /** Soft two-note recruit jingle (A5 + a fifth-ish partial), as heard under the recruit sparkle. */
  recruit(k, t, { g = 1 } = {}) {
    k.tone(t, { f: 880, dur: 0.38, gain: 0.2 * g, type: 'triangle', a: 0.01, hold: 0.2, bus: 'wet' });
    k.tone(t, { f: 1250, dur: 0.36, gain: 0.12 * g, a: 0.01, hold: 0.2, bus: 'wet' });
    FX.sparkle(k, t, { g: 0.6 * g, n: 5, f: 5200 });
  },

  /** Magic "building appears" chime: inharmonic partials with a slow shimmer. */
  chime(k, t, { g = 1, len = 1 } = {}) {
    k.bell(t, {
      gain: 0.16 * g,
      len,
      shimmer: true,
      pan: 0.35,
      partials: [[1750, 1, 0.75], [2700, 0.8, 0.65], [4300, 0.55, 0.55], [5250, 0.45, 0.5], [7400, 0.2, 0.35]],
    });
  },

  /** Bright "built" ding (resource bundle placed). */
  ding(k, t, { g = 1 } = {}) {
    k.bell(t, { gain: 0.1 * g, pan: -0.2, partials: [[3200, 1, 0.28], [4000, 0.9, 0.26], [4800, 0.8, 0.24], [6500, 0.6, 0.22], [8400, 0.4, 0.2]] });
    k.tone(t + 0.05, { f: 2000, dur: 0.07, gain: 0.14 * g, type: 'triangle' });
  },

  /** City bells: inharmonic chime, wide, gone before the cut. */
  fanfareBell(k, t, { g = 1, f = 784, ring = false } = {}) {
    // The ringing bell keeps its lines under 4 kHz a step under the last
    // pass (they sat 5 dB over the reference) and adds a short, quiet set
    // above 4 kHz — the reference still has that air, and the last pass had
    // cut it by about 20 dB. The decays are short so it does not keep
    // climbing through 47.5 s.
    const ratios = ring
      ? [1, 2, 2.76, 4.07, 5.4, 7.0, 8.6, 11.2, 15.0]
      : [1, 2, 2.76, 4.07, 5.4];
    const levels = ring
      ? [0.10, 0.04, 0.20, 0.22, 0.30, 0.028, 0.022, 0.030, 0.020]
      : [1, 0.62, 0.4, 0.22, 0.1];
    const decays = ring
      ? [1.3, 1.15, 1.0, 0.85, 0.7, 0.62, 0.56, 0.5, 0.44]
      : [0.9, 0.78, 0.66, 0.5, 0.35];
    const partials = ratios.map((r, i) => [f * r, levels[i], decays[i]]);
    k.bell(t, { gain: 0.18 * g, a: 0.003, pan: 0.78, ring, partials });
    k.bell(t, { gain: 0.12 * g, a: 0.003, pan: -0.72, ring, partials: partials.map(([ff, lvl, dec]) => [ff * 1.003, lvl * 0.7, dec]) });
    // The two-second rolloff sits on whatever partial is loudest near 47.0 s.
    // One at 4.4 kHz is where the reference's own 95% point is, and it fades
    // in after the attack that sets the peak.
    if (!ring && f > 900) {
      for (const [r, lvl, pan] of [[4.24, 0.5, -0.4]]) {
        k.tone(t + 0.14, { f: f * r, dur: 0.5, gain: 0.18 * g * lvl, a: 0.04, hold: 0.16, curve: 2.5, pan, bus: 'wet' });
      }
    }
  },

  /** Wide crowd under the fanfare. It rises, then fades out instead of stopping. */
  cheer(k, t, { g = 1, dur = 1.7, swell = 0.4 } = {}) {
    // The wide body is the fanfare's brightness. It stops at 47.0 s:
    // after that the reference is two ringing lines, and the air above
    // 5.5 kHz is gone.
    const body = Math.min(dur, 0.85);
    k.noise(t, { dur: body, gain: 0.4 * g, f: 1600, q: 0.45, kind: 'pink', swell, pan: 0.88 });
    k.noise(t, { dur: body, gain: 0.4 * g, f: 2200, q: 0.5, kind: 'pink', swell, pan: -0.88 });
    k.noise(t, { dur: Math.min(body, 0.75), gain: 0.16 * g, type: 'highpass', f: 3200, kind: 'pink', swell, pan: 0.4 });
  },

  /** Night-fall shimmer: four sustained glassy partials. */
  nightChime(k, t, { g = 1 } = {}) {
    k.bell(t, { gain: 0.085 * g, shimmer: true, pan: 0.4, a: 0.02, partials: [[1900, 0.7, 1.2], [2450, 1, 1.3], [3300, 1, 1.5], [4400, 0.9, 1.6]] });
  },

  /** Arrow / bite: a bright streak that falls in pitch, with a small knock at the end. */
  swish(k, t, { g = 1, hit = 1, air = 1 } = {}) {
    k.noise(t, { dur: 0.17, gain: 0.8 * g * air, f: 7500, f2: 900, q: 2.2, a: 0.01, hold: 0.05 });
    k.noise(t, { dur: 0.15, gain: 0.3 * g * air, type: 'highpass', f: 4000, a: 0.01 });
    if (hit) {
      k.noise(t + 0.1, { dur: 0.12, gain: 0.6 * g * hit, type: 'lowpass', f: 1800, f2: 300 });
      k.tone(t + 0.1, { f: 170, f2: 70, dur: 0.12, gain: 0.5 * g * hit });
    }
  },

  /** Rising "fwip" (resources flying to the counter, buildings converting). */
  chirp(k, t, { g = 1, f1 = 300, f2 = 950, dur = 0.1, saw = true, bus } = {}) {
    // The city calls sit on F#–A. A saw sweeping 260–560 Hz crosses D# on the way.
    if (saw) k.tone(t, { f: f1, f2, dur, gain: 0.5 * g, type: 'sawtooth', lp: 2200, a: 0.012, hold: dur * 0.5, curve: 3, bus });
    k.tone(t, { f: f1, f2, dur, gain: (saw ? 0.35 : 0.4) * g, a: 0.006, hold: dur * 0.35, curve: 3, bus });
    // A fixed sine sits in one bin for the whole call. The reference burst
    // is broadband, so the call carries a noise tick with the pitch.
    if (!saw) k.noise(t, { dur: Math.min(0.09, dur), gain: 0.32 * g, f: 550, f2: 1600, q: 0.45, a: 0.003, bus });
  },

  /** One coin counted off (pay ticks). */
  coinTick(k, t, { g = 1 } = {}) {
    k.tone(t, { f: 2100, dur: 0.075, gain: 0.2 * g, type: 'triangle', a: 0.002, hold: 0.03 });
    k.tone(t, { f: 1050, dur: 0.075, gain: 0.16 * g, a: 0.002, hold: 0.03 });
    k.tone(t, { f: 5700, dur: 0.06, gain: 0.07 * g, a: 0.002, hold: 0.02 });
  },

  /** Coin clink (picked up / dropped on a pad). */
  coin(k, t, { g = 1, f = 2250, roof = 0, air = 1, ring = 1, body = 0, metal = 1, shimmer = 0 } = {}) {
    // `air` is the bright partial the pickup window is missing, near 6 kHz.
    // Left at 1, a coin is the same clink as before. `ring` holds the
    // partials so a run of coins overlaps instead of ticking apart, and
    // `body` is the 250-600 Hz weight under the metal. `metal` turns the
    // 1.5–5 kHz partials down without shortening them or touching the air.
    const partials = [[f, metal, 0.14 * ring], [f * 1.48, 0.7 * metal, 0.12 * ring], [f * 2.7, 0.3 * air, (air > 1 ? 0.21 : 0.07) * ring], ...(body ? [[430, body, 0.5]] : [])].filter(([ff]) => !roof || ff < roof);
    k.bell(t, { gain: 0.15 * g, bus: 'sfx', partials });
    k.noise(t, { dur: air > 1 ? 0.04 : 0.02, gain: 0.12 * g * air, type: 'highpass', f: air > 1 ? 4200 : 6000, roof });
    if (shimmer) k.noise(t, { dur: 0.06, gain: 0.1 * g * shimmer, type: 'highpass', f: 8000, a: 0.002 });
  },

  /** Burst into a shower of coins: bright hiss that rains out, with many random clinks. */
  coinShower(k, t, { g = 1, dur = 1.1, seed = 5, bright = 1, move = false, roof = 0, body = 1, ring = 1, metal = 1, mid = 1 } = {}) {
    // The 5–9 kHz layers were a white hiss over 37.2–38.4 s (centroid ~5600 Hz
    // against the reference ~2800). Keep the body of the shower, lose the hiss.
    // `move` breaks the wall into short gusts so it is not one flat block.
    if (move) {
      const wob = mulberry32(seed + 9);
      for (let x = 0; x < dur - 0.06; x += 0.09 + wob() * 0.11) {
        const len = 0.06 + wob() * 0.08;
        k.noise(t + x, { dur: len, gain: 0.42 * g * mid, f: 1500, q: 0.7, a: 0.008, curve: 3.5 });
        k.noise(t + x, { dur: len * 0.85, gain: 0.28 * g * bright, f: 340, q: 0.7, a: 0.008, curve: 3.5 });
        k.noise(t + x, { dur: len * 0.7, gain: 0.4 * g * bright * mid, type: 'highpass', f: 3200, a: 0.006, curve: 4 });
        k.noise(t + x, { dur: len * 0.55, gain: 0.3 * g * bright, f: 6200, q: 1.1, a: 0.006, curve: 4 });
      }
    } else {
      k.noise(t, { dur, gain: 0.26 * g * bright, type: 'highpass', f: 3600, a: 0.01, hold: dur * 0.45, curve: 3.2, roof });
      k.noise(t, { dur: dur * 0.95, gain: 0.58 * g * body, f: 1900, q: 0.55, a: 0.01, hold: dur * 0.55, curve: 2.8, roof });
      k.noise(t, { dur, gain: 0.16 * g * bright, f: 4400, q: 0.7, a: 0.01, hold: dur * 0.4, curve: 3.2, roof });
    }
    const rnd = mulberry32(seed);
    for (let x = 0.02; x < dur * 0.85; x += 0.035 + rnd() * 0.05) {
      FX.coin(k, t + x, { g: g * (0.35 + rnd() * 0.5) * (1 - x / dur), f: 2000 + rnd() * 2600, roof, ring, metal });
    }
  },

  /** Steady coin-collect whirr: a held tone with glitter on top. */
  collect(k, t, { g = 1, dur = 0.6, f = 622, body = 1 } = {}) {
    // The 622 Hz partial sat about 19 dB over the reference. Other collects (around 1 kHz) keep the old level.
    const tone = f < 800 ? 0.0024 : 0.02;
    k.tone(t, { f, dur, gain: tone * g, type: 'triangle', a: 0.03, hold: dur * 0.75 });
    k.noise(t + dur * 0.3, { dur: dur * 0.7, gain: 0.25 * g, f: 9500, q: 3, a: 0.03, hold: dur * 0.5 });
    if (f < 800) {
      // The 622 Hz partial was about 19 dB hot. These replace its energy off that frequency.
      k.noise(t, { dur: dur * 0.95, gain: 0.11 * g * body, type: 'lowpass', f: 340, a: 0.02, hold: dur * 0.55, curve: 2.2 });
      k.noise(t + 0.05, { dur: dur * 0.85, gain: 0.2 * g, f: 1800, q: 0.5, a: 0.02, hold: dur * 0.5, curve: 2.4 });
    }
  },

  /** Axe into wood: sharp crack, woody knock, falling chips. */
  chop(k, t, { g = 1, len = 1 } = {}) {
    k.noise(t, { dur: 0.36 * len, gain: 0.62 * g, type: 'lowpass', f: 9000, f2: 1300, a: 0.003, hold: 0.1 * len, curve: 4 });
    k.noise(t, { dur: 0.24 * len, gain: 0.4 * g, f: 1250, q: 2.5, a: 0.003, hold: 0.06 * len });
    // The wood keeps ringing as a dull band after the crack, instead of stopping with it.
    k.noise(t + 0.04, { dur: 0.42 * len, gain: 0.14 * g, type: 'lowpass', f: 1200, q: 0.5, kind: 'pink', a: 0.03, hold: 0.08 * len, curve: 2.0 });
    k.tone(t, { f: 200, f2: 105, dur: 0.12, gain: 0.45 * g, a: 0.003 });
    k.tone(t, { f: 880, dur: 0.05, gain: 0.25 * g, type: 'triangle' });
  },

  /** A fence post popping into the ground. `v` (0..1) varies the wood pitch. */
  post(k, t, { g = 1, f = 110 } = {}) {
    // The reference knock is this low wood pitch (mostly G, B, F, A around
    // 75–125 Hz). A triangle at 420–800 Hz had put its 3rd harmonic on D#.
    k.noise(t, { dur: 0.045, gain: 0.5 * g, f: 700 + f * 2, q: 0.7, a: 0.001 });
    k.noise(t, { dur: 0.26, gain: 0.09 * g, type: 'lowpass', f: 1100, q: 0.45, kind: 'pink', a: 0.02, hold: 0.05, curve: 2.2 });
    k.tone(t, { f, f2: Math.max(68, f * 0.72), dur: 0.08, gain: 0.72 * g, a: 0.002 });
    k.noise(t, { dur: 0.025, gain: 0.14 * g, type: 'highpass', f: 4500 });
  },

  /** Resource counter spinning: a fast buzz of ticks. */
  ticks(k, t, { g = 1, dur = 0.65, rate = 21.5, bus } = {}) {
    k.pulses(t, { dur, rate, f: 520, gain: 0.3 * g, bus });
  },

  /** Water turning into sand: airy swell under a shimmering F-major chord. */
  sandFill(k, t, { g = 1, dur = 0.7 } = {}) {
    k.noise(t, { dur, gain: 0.55 * g, f: 900, f2: 3400, q: 0.6, a: 0.05, hold: dur * 0.5, curve: 2.5 });
    k.noise(t, { dur: dur * 0.9, gain: 0.3 * g, type: 'highpass', f: 5000, a: 0.06, hold: dur * 0.4, curve: 2.5 });
    k.tone(t, { f: 110, f2: 70, dur: 0.3, gain: 0.5 * g, a: 0.01 });
    ['F5', 'A5', 'C6', 'F6'].forEach((n, i) => {
      k.tone(t + 0.02, { f: n, dur, gain: [0.1, 0.13, 0.1, 0.06][i] * g, type: 'triangle', a: 0.05, hold: dur * 0.55, curve: 2.5, vib: [11, 6], bus: 'wet', pan: i * 0.3 - 0.45 });
    });
  },

  /** Distant massed shouting, heard as a hissing band (the enemy column). */
  horde(k, t, { g = 1, dur = 0.7 } = {}) {
    k.noise(t, { dur, gain: 0.6 * g, f: 2500, q: 2.6, a: 0.04, hold: dur * 0.75, curve: 3 });
    k.noise(t, { dur, gain: 0.3 * g, f: 2050, q: 4, a: 0.04, hold: dur * 0.75, curve: 3 });
    k.noise(t, { dur, gain: 0.12 * g, f: 600, q: 0.7, a: 0.04, hold: dur * 0.7, curve: 3 });
  },

  /** Wooden barricade smashed: big thud and a spray of cracks. */
  smash(k, t, { g = 1, seed = 3 } = {}) {
    FX.impact(k, t, { g: 1.0 * g, low: 130, len: 1.3, spray: 0.5 });
    const rnd = mulberry32(seed);
    for (let x = 0.03; x < 0.4; x += 0.04 + rnd() * 0.06) FX.chop(k, t + x, { g: g * (0.25 + rnd() * 0.3), len: 0.6 });
  },

  /** Melee: knocks, sword pings and scuffle noise. { dur } */
  fight(k, t, { g = 1, dur = 0.8, seed = 11 } = {}) {
    k.noise(t, { dur, gain: 0.5 * g, f: 1100, q: 0.4, a: 0.03, hold: dur * 0.6, curve: 3 });
    k.noise(t, { dur, gain: 0.4 * g, type: 'lowpass', f: 300, a: 0.03, hold: dur * 0.6, curve: 3, kind: 'brown' });
    const rnd = mulberry32(seed);
    for (let x = 0.05; x < dur - 0.1; x += 0.07 + rnd() * 0.08) {
      if (rnd() < 0.45) k.bell(t + x, { gain: 0.07 * g, bus: 'sfx', pan: rnd() - 0.5, partials: [[2900 + rnd() * 900, 1, 0.12], [4700 + rnd() * 900, 0.7, 0.1]] });
      FX.impact(k, t + x, { g: g * (0.2 + rnd() * 0.25), low: 120 + rnd() * 60, len: 0.5, spray: 0 });
    }
  },

  /** Building changes sides: a dusty "poof". */
  poof(k, t, { g = 1 } = {}) {
    k.noise(t, { dur: 0.5, gain: 1.0 * g, type: 'lowpass', f: 7000, f2: 500, a: 0.004, hold: 0.05, curve: 4 });
    k.noise(t, { dur: 0.4, gain: 0.4 * g, type: 'highpass', f: 3500, a: 0.004, hold: 0.04 });
    k.tone(t, { f: 140, f2: 48, dur: 0.3, gain: 0.9 * g });
  },

  /** Glockenspiel-like twinkle run. */
  twinkle(k, t, { g = 1 } = {}) {
    [2000, 3200, 4800, 2000, 3200, 4800].forEach((f, i) => {
      k.tone(t + i * 0.068, { f, dur: 0.09, gain: 0.09 * g, type: 'triangle', bus: 'wet', pan: (i % 3) * 0.4 - 0.4 });
    });
  },

  thump(k, t, { g = 1, f = 120, bright = 0 } = {}) {
    k.tone(t, { f, f2: 48, dur: 0.18, gain: 0.9 * g, a: 0.012 });
    k.noise(t, { dur: 0.08, gain: 0.5 * g, type: 'lowpass', f: 1500, f2: 300 });
    if (bright) k.noise(t, { dur: 0.07, gain: 0.4 * g * bright, type: 'highpass', f: 2500, a: 0.008 });
  },

  /** Time-lapse construction: low rumble with a patter of knocks. { dur } */
  rumble(k, t, { g = 1, dur = 1.9, seed = 21 } = {}) {
    // The low layer was peaking near 150 Hz and sat about 19 dB over the
    // reference in the 20 ms before 47 s. Keep the weight under 120 Hz.
    k.noise(t, { dur, gain: 2.5 * g, type: 'lowpass', f: 70, a: 0.05, hold: dur * 0.86, curve: 3, kind: 'brown', bus: 'center' });
    k.noise(t, { dur, gain: 0.5 * g, f: 700, q: 0.4, a: 0.05, hold: dur * 0.86, curve: 3 });
    k.noise(t, { dur, gain: 0.07 * g, type: 'highpass', f: 3000, a: 0.05, hold: dur * 0.84, curve: 3 });
    const rnd = mulberry32(seed);
    for (let x = 0.02; x < dur - 0.15; x += 0.05 + rnd() * 0.08) {
      const r = rnd();
      if (r < 0.4) FX.post(k, t + x, { g: g * (0.3 + rnd() * 0.4), v: rnd() });
      else if (r < 0.75) FX.thump(k, t + x, { g: g * (0.35 + rnd() * 0.45), f: 90 + rnd() * 70 });
      else FX.chop(k, t + x, { g: g * (0.15 + rnd() * 0.25), len: 0.5 });
    }
  },

  owl(k, t, { g = 1, dur = 0.25, f = 328 } = {}) {
    k.tone(t, { f: f * 0.96, f2: f, fdur: 0.05, dur, gain: 0.2 * g, a: 0.03, hold: dur * 0.7, curve: 3 });
    k.tone(t, { f: f * 2, dur, gain: 0.02 * g, a: 0.03, hold: dur * 0.7, curve: 3 });
  },

  crickets(k, t, { g = 1, dur = 1.2 } = {}) {
    k.noise(t, { dur, gain: 0.05 * g, f: 2300, q: 6, a: 0.3, hold: dur - 0.6, curve: 2 });
    k.noise(t, { dur, gain: 0.05 * g, type: 'lowpass', f: 700, a: 0.3, hold: dur - 0.6, curve: 2, kind: 'brown' });
  },

  /** End card: hammer blow that starts the castle assembling. */
  hammer(k, t, { g = 1 } = {}) {
    FX.impact(k, t, { g: 0.9 * g, low: 170, len: 1.2, spray: 0 });
    k.noise(t, { dur: 0.25, gain: 0.5 * g, f: 2100, q: 1.2, a: 0.001, bus: 'wet' });
    k.bell(t, { gain: 0.06 * g, partials: [[1320, 1, 0.3], [2090, 0.8, 0.25], [4700, 0.4, 0.15]] });
  },

  /** A stone block dropping into place. */
  block(k, t, { g = 1, f = 130 } = {}) {
    k.tone(t, { f, f2: 50, dur: 0.2, gain: 0.9 * g, a: 0.002 });
    k.noise(t, { dur: 0.16, gain: 0.8 * g, type: 'lowpass', f: 2800, f2: 400, a: 0.002 });
    k.noise(t, { dur: 0.05, gain: 0.3 * g, f: 2400, q: 0.8 });
  },

  /** Metallic clang with a thud (the big castle piece). */
  /** Loose masonry tumbling into place: a patter of small knocks over a dull bed. { dur } */
  clatter(k, t, { g = 1, dur = 0.5, seed = 31 } = {}) {
    k.noise(t, { dur, gain: 0.35 * g, f: 900, q: 0.4, a: 0.02, hold: dur * 0.8, curve: 2.5 });
    k.noise(t, { dur, gain: 0.3 * g, type: 'lowpass', f: 260, a: 0.02, hold: dur * 0.8, curve: 2.5, kind: 'brown' });
    const rnd = mulberry32(seed);
    for (let x = 0.01; x < dur - 0.05; x += 0.035 + rnd() * 0.06) {
      const r = rnd();
      if (r < 0.6) FX.block(k, t + x, { g: g * (0.45 + rnd() * 0.75), f: 95 + rnd() * 110 });
      else FX.post(k, t + x, { g: g * (0.5 + rnd() * 0.7), v: rnd() });
      k.noise(t + x, { dur: 0.05, gain: g * (0.5 + rnd() * 0.9), type: 'highpass', f: 2800, a: 0.001 });
    }
  },

  clang(k, t, { g = 1 } = {}) {
    FX.block(k, t, { g, f: 150 });
    k.bell(t, { gain: 0.07 * g, partials: [[2800, 1, 0.4], [4500, 0.8, 0.35], [5000, 0.7, 0.3]] });
    k.noise(t, { dur: 0.6, gain: 0.3 * g, f: 1800, q: 0.4, a: 0.005, bus: 'wet' });
  },

  /**
   * What stays in the air between hits. Pink noise falls about 3 dB an
   * octave, the slope of those gaps; a lowpass keeps it out of the hiss
   * band, and a brown layer carries the weight under it where the gap
   * was thin down low. The level swells and falls, so it is a bed with a
   * shape rather than a noise floor.
   */
  bed(k, t, { g = 1, dur = 4, low = 0.6, f = 1400, flat = false, room = 1, band = false, hp = 0 } = {}) {
    // Under 140 Hz the bed is centred. That band was the wide bass.
    // `room` lifts the band above that without touching the centred lows.
    // `band` keeps that lift between about 250 and 800 Hz.
    // `hp` is for the shout window, where the reference has no rumble
    // under 160 Hz. The brown layers are that rumble, so they stay out.
    const env = flat ? { a: band ? 0.012 : 0.04, hold: dur * 0.9, curve: 1.4 } : { swell: 0.42 };
    k.noise(t, { dur, gain: g * room, type: band ? 'bandpass' : 'lowpass', f: band ? 480 : f, q: band ? 0.85 : 0.55, kind: 'pink', hp: hp || 0, ...env });
    if (hp) return;
    k.noise(t, { dur, gain: g * 0.35, type: 'lowpass', f: 120, q: 0.7, kind: 'brown', bus: 'center', ...env });
    if (low > 0) {
      const lowEnv = flat ? { a: 0.04, hold: dur * 0.9, curve: 1.4 } : { swell: 0.5 };
      k.noise(t, { dur, gain: g * low, type: 'lowpass', f: 140, q: 0.6, kind: 'brown', bus: 'center', ...lowEnv });
    }
  },
};
