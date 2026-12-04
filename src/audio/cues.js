// Sound-effect cue sheet: [clip time (s), effect name, options]. Times were measured from the onsets in the
// reference soundtrack, so the picture can be aligned to them. Most voices are wordless yelps whose pitch
// contours ([seconds, Hz] pairs) follow the shouts in the reference. The end-card line is a generated
// reading of the recognised words (see voices.js); the swimmer shouts stayed wordless because recognition
// there did not agree with itself.
import { FX } from './sfx.js';

const range = (n, f) => Array.from({ length: n }, (_, i) => f(i));
const v = (t, dur, f0, vowel, g = 1, extra = {}) => [t, 'voice', { dur, f0, vowel, g, ...extra }];

export const CUES = [
  // The gaps, measured between the hits. The reference holds a slope of
  // about 3 dB an octave from the lows through 1.5 kHz; ours dropped away
  // above 640 Hz. These beds are that floor. They stop for the shout
  // (15.82–17.62 s) and they stay out of the end-card voice.
  [0.0, 'bed', { dur: 4.4, g: 0.25, low: 0.9, f: 1300 }],
  [3.4, 'bed', { dur: 3.4, g: 0.28, low: 0.85, f: 1300 }],
  [6.2, 'bed', { dur: 2.9, g: 0.22, low: 0.7, f: 1400 }],
  // Ends where the music stops (15.03 s), so the shouts are not sitting on a bed.
  [9.0, 'bed', { dur: 6.03, g: 0.20, low: 0.35, f: 1500 }],
  // The reference is nearly silent under 160 Hz until the haul-out at
  // 17.10 s. The old bed was a flat rumble from 15.70 s, 16 to 29 dB
  // over. This one keeps the air above that, and the splash is its own cue.
  [15.70, 'bed', { dur: 1.38, g: 0.11, low: 0, f: 1100, flat: true, hp: 250 }],
  // The two gaps between the cries were a hole in 400–2500 Hz.
  [16.22, 'bed', { dur: 0.10, g: 0.18, low: 0, f: 1400, flat: true, hp: 250 }],
  [16.48, 'bed', { dur: 0.24, g: 0.14, low: 0, f: 1400, flat: true, hp: 280 }],
  // Haul-out thump, 40–100 Hz, into the downbeat. The rumble stays out.
  [17.10, 'noise', { dur: 0.55, gain: 0.18, type: 'lowpass', f: 90, q: 0.7, kind: 'brown', a: 0.02, hold: 0.32, curve: 1.6, bus: 'center' }],
  // The chest follows the cry's own pitch at about half, so it arches with
  // the wail and reaches down near 200 Hz instead of gliding in a straight line.
  [15.88, 'tone', { pitch: [[0, 254], [0.06, 261], [0.12, 268], [0.18, 229], [0.24, 200]], dur: 0.30, gain: 0.11, a: 0.03, hold: 0.1, curve: 2.4, type: 'triangle', lp: 460, hp: 360, bus: 'center' }],
  [16.16, 'tone', { pitch: [[0, 241], [0.06, 297], [0.09, 313], [0.15, 283], [0.21, 254], [0.27, 223], [0.33, 200]], dur: 0.42, gain: 0.12, a: 0.025, hold: 0.12, curve: 2.4, type: 'triangle', lp: 460, hp: 360, bus: 'center' }],
  [16.83, 'tone', { pitch: [[0, 289], [0.06, 330], [0.12, 268], [0.18, 223], [0.24, 217], [0.33, 275], [0.42, 241], [0.54, 235]], dur: 0.66, gain: 0.12, a: 0.03, hold: 0.16, curve: 2.2, type: 'triangle', lp: 480, hp: 360, bus: 'center' }],
  [17.7, 'bed', { dur: 8.5, g: 0.21, low: 0.3, f: 1500 }],
  // The A5–G#5 over M9 is a falling whistle, 29.10–29.45 s, not a lead line.
  [29.10, 'tone', { f: 932, f2: 784, fdur: 0.34, dur: 0.36, gain: 0.042, a: 0.015, hold: 0.06, curve: 3.2, type: 'sine', bus: 'sfx' }],
  // Stops for the break at 31.50 s. The chops and the bass are already
  // out; this bed was the side energy that kept the gap from going quiet.
  [25.4, 'bed', { dur: 6.10, g: 0.20, low: 0.3, f: 1500 }],
  // The reference keeps a low note and some room through the break, and
  // the last tenth of a second is the loud part, not a fade. Centred,
  // and nothing above the room.
  // 250–800 Hz was about 5 dB under through the hole, and the last tenth
  // about 6 dB under, while the centred lows were already level. The room
  // layer is the only thing that comes up, and it holds through the tail.
  [31.50, 'bed', { dur: 0.52, g: 0.16, low: 0.4, f: 600, flat: true, room: 6, band: true }],
  [31.50, 'tone', { f: 120, dur: 0.16, gain: 0.036, a: 0.008, hold: 0.1, curve: 2, bus: 'center' }],
  [31.50, 'tone', { f: 270, dur: 0.14, gain: 0.03, a: 0.008, hold: 0.08, curve: 2, bus: 'center' }],
  [31.66, 'tone', { f: 100, dur: 0.2, gain: 0.032, a: 0.015, hold: 0.12, curve: 1.6, bus: 'center' }],
  [31.86, 'tone', { f: 115, dur: 0.1, gain: 0.05, a: 0.004, hold: 0.06, curve: 2, bus: 'center' }],
  [31.86, 'tone', { f: 470, dur: 0.1, gain: 0.08, a: 0.004, hold: 0.07, curve: 2, bus: 'center' }],
  [31.93, 'bed', { dur: 1.27, g: 0.20, low: 0.3, f: 1500 }],
  // 37.2–38.4 s is already as bright as the reference. A full bed there
  // pulls the centroid down, so this stretch stays lighter.
  [33.2, 'bed', { dur: 8.6, g: 0.12, low: 0.2, f: 1500 }],
  // Stops at the fanfare cut (47.45 s). Past that the reference is quiet
  // until the dark percussion, and this bed was the thing still playing.
  [45.0, 'bed', { dur: 2.45, g: 0.28, low: 0, f: 1600 }],

  // --- 0-2.7 s: villager paddling; "!" ; the crocodile's tail slap; scream ---
  ...[0.07, 0.22, 0.3, 0.42, 0.51, 0.62, 0.72, 0.81, 0.92].map((t, i) => [t, 'paddle', { g: t === 0.22 ? 0.38 : t === 0.51 ? 0.32 : 0.78, f: [520, 390, 440, 520, 390, 440, 590, 520, 440][i] }]),
  [1.0, 'alert', { g: 1.3 }],
  v(1.08, 0.46, [[0, 250], [0.1, 300], [0.2, 520], [0.3, 540], [0.46, 500]], ['o', 'a'], 1.1),
  [1.05, 'splashing', { dur: 0.55, g: 0.8, seed: 7 }],
  [1.6, 'impact', { g: 0.8, len: 1.2 }],
  [1.63, 'splashing', { dur: 0.6, g: 0.8, seed: 2 }],
  v(1.83, 0.84, [[0, 480], [0.06, 512], [0.15, 518], [0.4, 470], [0.6, 444], [0.84, 400]], 'a', 1.75, { amp: [[0, 0], [0.03, 1], [0.2, 0.85], [0.5, 0.45], [0.84, 0]] }),
  [2.44, 'whoosh', { dur: 0.3, g: 1.2 }],
  v(2.44, 0.25, [[0, 388], [0.08, 424], [0.25, 400]], ['u', 'a'], 1.2),
  [3.68, 'click', { g: 0.8 }],
  // 4.00 s: the two of them thrash beside the crocodile. The reference
  // jumps there in the top end (about +14 dB at 1–2 kHz, +22 at 2–4, +38
  // at 4–8) and holds it for a quarter second, until the wail at 4.37.
  [4.0, 'spray', { dur: 0.26, g: 0.7 }],

  // --- 4.37-7.3 s: villager wails, king answers, handshake pop, recruit ---
  // The reference wail's strong partial is the second harmonic, near 820 Hz, not the fundamental.
  v(4.37, 0.53, [[0, 400], [0.1, 430], [0.23, 400], [0.39, 362], [0.53, 380]], ['u', 'u'], 1.35, { body: 0.12, breath: 0.05, amp: [[0, 0], [0.08, 0.6], [0.2, 1], [0.42, 1], [0.53, 0]] }),
  v(5.08, 0.32, [[0, 100], [0.1, 184], [0.15, 184], [0.32, 100]], 'o', 1.9, { a: 0.06 }),
  // 5.50 s: the king is in the water under the crocodile's tail. The
  // reference keeps a bright spray (2–8 kHz, about +12 to +26 dB) for
  // the moment before the handshake pop.
  [5.48, 'spray', { dur: 0.16, g: 0.42 }],
  [5.58, 'pop', { g: 0.7 }],
  [5.59, 'sparkle', { g: 1 }],
  [5.83, 'click', { g: 0.3 }],
  [6.0, 'recruit', { g: 0.5 }],
  v(6.18, 0.28, [[0, 190], [0.12, 236], [0.2, 265], [0.28, 240]], ['u', 'u'], 0.75, { body: 0.14, breath: 0.05 }),
  v(6.72, 0.46, [[0, 390], [0.12, 420], [0.24, 400], [0.36, 370], [0.46, 350]], ['u', 'u'], 0.75, { body: 0.12, breath: 0.05 }),

  // --- 7.57 s: second tail slap, struggle in the water ---
  [7.49, 'click', { g: 0.5, f: 2200 }],
  [7.535, 'impact', { g: 0.55, len: 1.2 }],
  [7.66, 'impact', { g: 0.4, len: 1.3 }],
  [7.62, 'splashing', { dur: 0.45, g: 0.8, seed: 3 }],
  [8.0, 'splashing', { dur: 1.25, g: 1.05, seed: 4 }],
  v(8.45, 0.2, [[0, 220], [0.08, 262], [0.2, 200]], 'o', 0.6),
  v(8.74, 0.22, [[0, 300], [0.08, 340], [0.22, 250]], 'a', 0.6),
  v(9.23, 0.27, [[0, 256], [0.1, 220], [0.27, 195]], 'o', 1.2),
  // 9.00 s: the crocodile has the swimmer (the dizzy face). What we lack
  // is the low end of that grab, 40–250 Hz for under a tenth of a second,
  // not more splash. The highs there are already louder than the reference.
  [9.0, 'thump', { g: 0.08, f: 85 }],
  [9.5, 'splashing', { dur: 0.42, g: 0.7, seed: 11 }],

  // --- 9.9 s: fence ring closes, water turns to sand; 10.76-11.2 s coins paid; 11.32 s tower ---
  [9.9, 'thump', { g: 0.8 }],
  v(9.95, 0.92, [[0, 260], [0.12, 350], [0.3, 424], [0.65, 422], [0.8, 370], [0.92, 330]], 'a', 0.7),
  [10.05, 'sandFill', { dur: 0.78, g: 0.7 }],
  [10.76, 'coinTick', { g: 1.0 }],
  ...range(5, (i) => [10.9 + i * 0.07, 'coinTick', { g: 1.1 }]),
  [11.32, 'thump', { g: 0.85 }],
  [11.33, 'poof', { g: 0.36 }],
  [11.44, 'chime', { g: 1.7 }],

  // --- 12.36-13.4 s: tower shots / bites; 13.73 s final hit; roar; 14.15 s burst into coins ---
  [12.36, 'swish', { g: 1.0 }],
  [12.36, 'tone', { f: 698, dur: 0.11, gain: 0.07, a: 0.004, bus: 'sfx' }],
  [12.77, 'swish', { g: 1.02 }],
  [12.77, 'tone', { f: 1100, dur: 0.1, gain: 0.06, a: 0.004, bus: 'sfx' }],
  [13.15, 'swish', { g: 0.74, air: 0.71 }],
  [13.15, 'tone', { f: 1040, dur: 0.1, gain: 0.06, a: 0.004, bus: 'sfx' }],
  [13.22, 'swish', { g: 0.39, air: 0.71 }],
  [13.22, 'tone', { f: 925, dur: 0.09, gain: 0.03, a: 0.012, bus: 'sfx' }],
  v(13.58, 0.14, [[0, 564], [0.14, 520]], 'e', 0.5),
  [13.73, 'impact', { g: 0.5, spray: 0.4 }],
  [13.82, 'growl', { dur: 0.88, f: 66, formant: [820, 500], g: 0.5 }],
  [14.15, 'impact', { g: 0.2 }],
  [14.15, 'coinShower', { dur: 1.15, g: 0.75, bright: 0.45, roof: 9500, body: 0.71 }],
  // The shower's bright tail used to hold 15.00–15.25 s up; without it the window is a hole.
  [14.96, 'tone', { f: 220, dur: 0.32, gain: 0.045, type: 'triangle', a: 0.02, hold: 0.16, bus: 'sfx' }],
  [15.15, 'collect', { dur: 0.63, g: 1.1, body: 0.28 }],
  ...range(5, (i) => [15.34 + i * 0.08, 'coin', { g: 0.45, f: 2100 + i * 160 }]),

  // --- 15.85-17.5 s: "!!". The two swimmers' shouts are generated clips (voices.js),
  // matched to the reference contour. Recognition did not agree on words, so they stay wordless.
  [15.85, 'alert2', { g: 0.5 }],

  // --- 18.5 / 19.03 s: tree chopped; 19.79 s wood counter spins down; 20.42 s bundle built; fence dragged ---
  [18.5, 'chop', { g: 0.8 }],
  [19.03, 'chop', { g: 0.8 }],
  [19.79, 'ticks', { dur: 0.66, g: 0.85 }],
  [20.42, 'ding', { g: 0.55 }],
  ...[75, 100, 138, 250, 288, 100, 88, 100, 263, 100, 100, 88, 112, 125, 125, 125, 112, 112, 200, 100, 100].map((f, i) => [20.52 + i * 0.1, 'post', { g: 0.24 + 0.08 * ((i * 7) % 5) / 4, f }]),
  v(20.86, 0.12, [[0, 256], [0.12, 294]], 'o', 0.45),
  v(21.2, 0.25, [[0, 506], [0.06, 604], [0.18, 576], [0.25, 552]], 'e', 0.45, { bus: 'voice' }),
  v(21.55, 0.34, [[0, 564], [0.04, 590], [0.25, 574], [0.34, 500]], 'a', 0.45),
  [22.66, 'thump', { g: 0.35 }],
  [22.67, 'sandFill', { dur: 0.8, g: 0.47 }],

  // --- 23.95-25.2 s: villagers revived; 25.83-28.4 s chopping, planks fly to the counter ---
  [23.95, 'pop', { g: 0.3, f: 520 }],
  [24.12, 'poof', { g: 0.14 }],
  [24.47, 'sparkle', { g: 0.6, n: 3, f: 6200 }],
  [24.83, 'sparkle', { g: 0.6, n: 3, f: 7000 }],
  [25.83, 'chop', { g: 0.55 }],
  [26.37, 'chop', { g: 0.55 }],
  [26.97, 'chop', { g: 0.55 }],
  [27.235, 'chop', { g: 0.5 }],
  [27.6, 'chop', { g: 0.55 }],
  [27.81, 'chop', { g: 0.55 }],
  [28.05, 'chop', { g: 0.3 }],
  [28.2, 'chop', { g: 0.3 }],
  ...range(7, (i) => [27.42 + i * 0.13, 'chirp', { g: 0.22, bus: 'voice' }]),
  [28.4, 'chop', { g: 0.48, len: 1.3 }],
  [28.4, 'thump', { g: 0.35 }],
  v(28.6, 0.15, [[0, 446], [0.15, 496]], 'u', 0.35),
  [28.77, 'chop', { g: 0.5 }],
  v(28.8, 0.62, [[0, 500], [0.1, 506], [0.3, 470], [0.4, 450], [0.62, 390]], ['a', 'o'], 0.5, { bus: 'mid' }),

  // --- 29.2 s counter; 29.85 s bundle; 30.38-31.88 s fence dragged (a post every 0.1 s); 31.86 s sand ---
  [29.2, 'ticks', { dur: 0.95, g: 1.15, bus: 'voice' }],
  [29.845, 'ding', { g: 0.5 }],
  // Posts stop at the 31.5 s hole. The later ones were the side energy
  // that kept the break from going quiet.
  ...[100, 75, 150, 88, 250, 100, 88, 100, 100, 100, 100, 112].map((f, i) => [30.38 + i * 0.1, 'post', { g: 0.2 + 0.05 * ((i * 3) % 4) / 3, f }]),
  [31.96, 'sandFill', { dur: 0.6, g: 0.5 }],
  v(32.58, 0.6, [[0, 526], [0.1, 620], [0.2, 670], [0.33, 684], [0.42, 630], [0.5, 540], [0.6, 440]], ['e', 'a'], 1.25),
  // The cry is the event at 32.72 s. The knock sits with it; pushing the
  // knock later left it a quarter second behind the reference.
  [32.72, 'thump', { g: 0.16, f: 170, bright: 1 }],

  // --- 33.06-33.5 s coins land on the pad; 33.72 s whip to the enemy; hissing horde; worker knocked down ---
  [33.06, 'coin', { g: 0.55, f: 2100 }],
  [33.16, 'coin', { g: 0.55, f: 2400 }],
  [33.3, 'coin', { g: 0.5, f: 2250 }],
  [33.42, 'coin', { g: 0.9, f: 2650 }],
  [33.42, 'thump', { g: 0.6 }],
  [33.2, 'collect', { dur: 0.6, g: 0.6, f: 1046 }],
  [33.72, 'whoosh', { dur: 0.3, g: 0.3 }],
  [33.98, 'horde', { dur: 0.75, g: 1.0 }],
  [34.9, 'horde', { dur: 0.65, g: 0.7 }],
  // These two were an F, and that F was the whole of M13's melody band.
  // The reference there peaks at G# and then D.
  v(35.4, 0.2, [[0, 440], [0.2, 440]], 'a', 1.7, { formants: [880, 1320, 1760], bus: 'mid' }),
  v(35.6, 0.25, [[0, 294], [0.25, 294]], 'a', 0.45, { formants: [588, 882, 1176], bus: 'mid' }),
  [36.0, 'horde', { dur: 0.32, g: 0.5 }],
  v(35.97, 0.2, [[0, 247], [0.2, 247]], 'o', 0.22, { formants: [494, 587, 698] }),
  [36.04, 'impact', { g: 0.4, spray: 0 }],
  [36.48, 'whoosh', { dur: 0.26, g: 0.25 }],
  [36.62, 'growl', { dur: 0.75, f: 95, formant: [620, 450], g: 0.2, rattle: 22, breath: 0.1 }],

  // --- 37.45-38.3 s coins picked up; 38.64-39.14 s 50 coins paid; 39.385 s barracks pops up ---
  // The last one, near 38.35 s, was an isolated edge about 10 dB proud of the run.
  ...[37.45, 37.55, 37.65, 37.75, 37.85, 38.05].map((t, i) => [t, 'coin', { g: 1.1, f: 2100 + i * 130, ring: 2.6, body: 0.4, metal: 0.6, shimmer: 8 }]),
  [38.3, 'coin', { g: 0.42, f: 2880, ring: 2.6, body: 0.4, metal: 0.6, shimmer: 8 }],
  // The reference's pickup clinks ring near 2.2, 2.5 and 6.1 kHz at the
  // moments this window is empty. These are those clinks, not a louder band.
  // 37.34 s was the other isolated edge. It sits down with the rest.
  ...[[37.34, 2180, 0.38], [37.58, 2540, 1], [37.74, 3200, 1], [37.98, 2280, 1], [38.08, 2460, 1]].map(([t, f, g]) => [t, 'coin', { g, f, air: 3, ring: 2.6, body: 0.3, metal: 0.6, shimmer: 4 }]),
  // The strikes leave 40–80 ms gaps. A coin about 10 dB down fills each one.
  ...[[37.40, 2360], [37.50, 2520], [37.70, 2280], [37.80, 2640], [37.92, 2400], [38.16, 2580]].map(([t, f]) => [t, 'coin', { g: 0.21, f, ring: 1.6, body: 0.15, shimmer: 6 }]),
  ...['D5', 'G5', 'B5'].map((n, i) => [37.42, 'tone', { f: n, dur: 1.0, gain: 0.045, type: 'triangle', a: 0.05, hold: 0.8, bus: 'wet', pan: i * 0.3 - 0.3 }]),
  [37.42, 'coinShower', { dur: 0.9, g: 0.34, seed: 8, bright: 1.1, move: true, ring: 2.4, metal: 0.6, mid: 0.6 }],
  [37.22, 'bed', { dur: 1.2, g: 0.06, low: 0.3, f: 640, flat: true }],
  [37.42, 'bed', { dur: 0.9, g: 0.17, low: 1, f: 320 }],
  ...range(6, (i) => [38.64 + i * 0.1, 'coinTick', { g: 0.5 }]),
  [39.385, 'thump', { g: 0.62 }],
  [39.385, 'poof', { g: 0.3 }],
  // This chime is the clip peak, on the right, and it sits about 1 dB
  // over the reference's own peak at the same moment.
  [39.47, 'chime', { g: 2.1, len: 1.1 }],

  // --- 40.25 s soldiers charge; 41.27 s barricade smashed; fight; buildings convert at 42.87 and 43.81 s ---
  [40.25, 'fight', { dur: 0.7, g: 0.42, seed: 5 }],
  v(40.5, 0.42, [[0, 349], [0.42, 349]], 'a', 0.55, { formants: [698, 1046, 1397] }),
  v(40.46, 0.44, [[0, 294], [0.44, 294]], 'o', 0.34, { pan: -0.5, formants: [587, 698, 880] }),
  v(40.55, 0.36, [[0, 349], [0.36, 349]], 'a', 0.3, { pan: 0.5, formants: [698, 880, 1046] }),
  [40.97, 'thump', { g: 0.3 }],
  [41.15, 'thump', { g: 0.3 }],
  [41.27, 'smash', { g: 0.36 }],
  [41.42, 'fight', { dur: 0.75, g: 0.27, seed: 12 }],
  [41.71, 'impact', { g: 0.16, spray: 0 }],
  // Each city call is the pitch measured at that onset (C, F, D#, then
  // G# and A, then A# and C). A 370→440 sweep was one F# drone for the
  // whole section, which is why the city spectrum barely moved.
  [42.15, 'whoosh', { dur: 2.3, g: 0.28, f1: 700, f2: 1700 }],
  // Four short brass rises in each half of M18. A single sine read as a hairline;
  // each rise is a saw, so the sweep carries its harmonics from about 380 Hz up.
  ...range(4, (i) => [42.02 + i * 0.07, 'tone', {
    f: 380 * (1 + i * 0.03), f2: 1650 * (1 + (i - 1.5) * 0.04), fdur: 0.09,
    dur: 0.11, gain: 0.18, a: 0.006, hold: 0.04, curve: 2.2,
    type: 'sawtooth', lp: 2200, bus: 'sfx',
  }]),
  ...range(4, (i) => [42.98 + i * 0.07, 'tone', {
    f: 370 * (1 + i * 0.035), f2: 1150 * (1 + (i - 1.5) * 0.04), fdur: 0.09,
    dur: 0.11, gain: 0.14, a: 0.006, hold: 0.04, curve: 2.2,
    type: 'sawtooth', lp: 1500, bus: 'sfx',
  }]),
  ...[[42.17, 533], [42.24, 350], [42.31, 617]].map(([t, f]) => [t, 'chirp', { g: 0.42, f1: f, f2: f, dur: 0.09, saw: false }]),
  [42.45, 'twinkle', { g: 0.35 }],
  [42.865, 'poof', { g: 0.33 }],
  ...[[42.97, 417], [43.04, 450], [43.11, 450], [43.18, 450]].map(([t, f]) => [t, 'chirp', { g: 0.42, f1: f, f2: f, dur: 0.09, saw: false }]),
  [43.81, 'poof', { g: 0.27 }],
  ...[[44.17, 467], [44.24, 467], [44.31, 517], [44.38, 533]].map(([t, f]) => [t, 'chirp', { g: t > 44.35 ? 0.32 : 0.42, f1: f, f2: f, dur: 0.09, saw: false }]),
  ...[44.35, 44.55, 44.75, 44.9].map((t) => [t, 'thump', { g: 0.16 }]),
  // 44.00 s: the soldiers are formed up in the camp. The reference swells
  // over about a quarter second (from 43.90, peaking near 44.13) across
  // the lows and from 500 Hz up, and we were 5–17 dB under it. A crowd
  // swell, not another call.
  [43.75, 'swell', { dur: 0.70, g: 0.62 }],
  // The middle of that swell, 1.5–4 kHz, was still short.
  [44.10, 'bed', { dur: 0.14, g: 0.05, low: 0, f: 3800, flat: true, hp: 1500 }],
  // The pre-whoosh trough at 44.65 and 44.85.
  [44.62, 'bed', { dur: 0.32, g: 0.03, low: 0.4, f: 1200, flat: true, hp: 180 }],
  // The whip whoosh. Its body was peaking at 44.73 s; the reference peaks
  // at 45.10 s. The picture's one-frame nudge is not this offset.
  // 44.45-44.55 s falls about 10 dB before the whoosh. This only fills that
  // gap; the whoosh itself stays where the picture has it.
  [44.41, 'bed', { dur: 0.22, g: 0.39, low: 0.3, f: 2400, flat: true }],
  [44.76, 'whoosh', { dur: 0.70, g: 0.34, f1: 480, f2: 3600 }],

  // --- 44.58 s whip home; 45.05-47.0 s construction rumble (town hall, time-lapse); night falls ---
  [44.90, 'rumble', { dur: 2.40, g: 0.2 }],
  [45.3, 'poof', { g: 0.15 }],
  [46.1, 'whoosh', { dur: 0.6, g: 0.35, f1: 300, f2: 1800 }],
  // 46.25 s: the town hall goes up (the orange glow, wood jumping to 800).
  // The reference is brighter in the 80 ms before the impact, 500 Hz–4 kHz,
  // which the build whoosh was not covering.
  [46.12, 'whoosh', { dur: 0.22, g: 1.2, f1: 600, f2: 3400, crack: 0.33 }],
  [46.25, 'impact', { g: 0.22, spray: 0, crack: 0.33, boom: 0.8 }],
  // The timpani band over the whole fanfare, after the hit so it is not the peak.
  // The overhang past 47.1 s is the same bed, 5 dB down.
  [46.48, 'bed', { dur: 0.62, g: 0.18, low: 1.3, f: 90, flat: true }],
  [47.10, 'bed', { dur: 0.42, g: 0.10, low: 1.3, f: 90, flat: true }],
  // City bells: G5, C6, E5. Inharmonic partials, wide, louder than the sine chime.
  [46.40, 'fanfareBell', { f: 784, g: 1.55 }],
  [46.75, 'fanfareBell', { f: 1046, g: 1.4 }],
  // This one is the line that keeps ringing after 47.0 s, under the air.
  [47.05, 'fanfareBell', { f: 659, g: 1.05, ring: true }],
  // Crowd. The low swell still ends with the brass; the cheer fades through 47.9
  // so 47.7 s is a tail and not a hole.
  [46.15, 'swell', { dur: 1.35, g: 0.22 }],
  // Peaks near 47.0 and is about 12 dB down by 47.4, so the bells are left clean.
  [46.20, 'cheer', { dur: 1.95, g: 1.15, swell: 0.56 }],
  // The bell has died by 47.6 s and the cheer with it, so 47.6 s falls quiet.
  // The carry starts there, an octave lower and quieter, so the slit closes
  // without the 659 Hz line turning into a laser.
  [47.60, 'tone', { f: 659, dur: 0.56, gain: 0.017, a: 0.05, hold: 0.2, curve: 2, type: 'sine', bus: 'center' }],
  [47.60, 'tone', { f: 1318, dur: 0.48, gain: 0.0056, a: 0.05, hold: 0.16, curve: 2, type: 'sine', bus: 'center' }],
  // The lower octave comes in just after the slit. It is off by 48.08 s,
  // so the tail past 47.98 s falls instead of holding.
  [47.78, 'tone', { f: 330, dur: 0.30, gain: 0.14, a: 0.04, hold: 0.20, curve: 1.6, type: 'sine', bus: 'center' }],
  [47.78, 'bed', { dur: 0.4, g: 0.08, low: 0, f: 1100, flat: true, hp: 250 }],
  [47.7, 'crickets', { dur: 0.9, g: 0.45 }],
  [47.44, 'owl', { dur: 0.13, g: 0.11 }],
  [47.8, 'owl', { dur: 0.3, g: 0.09 }],

  // --- 48.51 s end card: hammer blow, castle pieces drop, wordless announcer babble (two 4-syllable phrases) ---
  // Sub under the dusk bed, split so it is not under the 48.80 s hit.
  // The first dusk bed was the early swell. The second ends before 51 s
  // so it is not still playing under the spoken line.
  [48.15, 'bed', { dur: 0.5, g: 0.04, low: 0.7, f: 400, flat: true }],
  [48.98, 'bed', { dur: 1.88, g: 0.082, low: 1.6, f: 400, flat: true }],
  [48.445, 'block', { g: 0.1, f: 180 }],
  [48.51, 'hammer', { g: 0.28 }],
  // The hammer dies and the next blocks leave 48.75 s about 8 dB under.
  [48.58, 'bed', { dur: 0.7, g: 0.12, low: 0.8, f: 900, flat: true }],
  [48.56, 'clatter', { dur: 0.7, g: 0.07, seed: 9 }],
  [49.26, 'clatter', { dur: 0.76, g: 0.15, seed: 10 }],
  [49.94, 'clatter', { dur: 0.92, g: 0.13, seed: 11 }],
  [48.7, 'block', { g: 0.17 }],
  [48.80, 'block', { g: 0.26, f: 72 }],
  [48.88, 'block', { g: 0.04 }],
  [49.27, 'block', { g: 0.24 }],
  [49.37, 'block', { g: 0.22, f: 160 }],
  [49.45, 'block', { g: 0.2, f: 110 }],
  [49.61, 'block', { g: 0.36 }],
  [49.73, 'block', { g: 0.25, f: 150 }],
  [50.02, 'block', { g: 0.3, f: 170 }],
  [50.13, 'clang', { g: 0.4 }],
  [50.48, 'block', { g: 0.14 }],
  [50.79, 'block', { g: 0.11 }],
  // The percussion stops before the line. This is only the room it leaves, so 51.0 s is not a hole and not a tone.
  [50.95, 'bed', { dur: 0.35, g: 0.012, low: 0.15, f: 700 }],
  // A soft room between the dusk and the voice, in place of the static bed.
  [50.92, 'bed', { dur: 0.42, g: 0.016, low: 0, f: 600, flat: true, hp: 150 }],
];

const VOICE_GAIN = 0.5;

export function scheduleCues(k) {
  for (const [t, name, o = {}] of CUES) {
    if (name === 'voice') k.voice(t, { ...o, gain: VOICE_GAIN * o.g });
    else if (name === 'growl') k.growl(t, { ...o, gain: 0.6 * o.g });
    else if (name === 'tone') k.tone(t, o);
    else if (name === 'noise') k.noise(t, o);
    else FX[name](k, t, o);
  }
}
