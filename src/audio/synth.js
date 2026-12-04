// Synthesis toolkit: every sound in the soundtrack is built from these primitives on a BaseAudioContext
// (live AudioContext or OfflineAudioContext). Nothing is sampled; noise and plucked-string buffers are
// generated in code from a seeded RNG so that every render is identical.
import { mulberry32 } from '../core/util.js';
import { RIDE } from './ride.js';

export const SAMPLE_RATE = 48000;

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
/** 'A4' -> 440, 'G#1', 'Bb3' ... */
export function hz(note) {
  if (typeof note === 'number') return note;
  const m = /^([A-G])([#b]?)(-?\d)$/.exec(note);
  if (!m) throw new Error(`bad note ${note}`);
  const midi = SEMI[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0) + (parseInt(m[3], 10) + 1) * 12;
  return 440 * 2 ** ((midi - 69) / 12);
}

/** Formant centres (Hz) of the cartoon voices. */
const VOWELS = {
  a: [950, 1500, 2900],
  o: [560, 950, 2700],
  e: [620, 1950, 2750],
  i: [360, 2450, 3200],
  u: [390, 820, 2600],
};

const cache = new Map();
function cached(key, make) {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key);
}

/** Two-pole pairs, 4th order, about 24 dB down an octave above fc. */
function lowpassInPlace(d, sr, fc) {
  for (const q of [0.5412, 1.3066]) {
    const w0 = (2 * Math.PI * fc) / sr;
    const cw = Math.cos(w0);
    const sw = Math.sin(w0);
    const alpha = sw / (2 * q);
    const b0 = (1 - cw) / 2;
    const b1 = 1 - cw;
    const b2 = (1 - cw) / 2;
    const a0 = 1 + alpha;
    const a1 = -2 * cw;
    const a2 = 1 - alpha;
    let x1 = 0;
    let x2 = 0;
    let y1 = 0;
    let y2 = 0;
    for (let i = 0; i < d.length; i++) {
      const x = d[i];
      const y = (b0 / a0) * x + (b1 / a0) * x1 + (b2 / a0) * x2 - (a1 / a0) * y1 - (a2 / a0) * y2;
      x2 = x1;
      x1 = x;
      y2 = y1;
      y1 = y;
      d[i] = y;
    }
  }
}

function noiseBuffer(kind) {
  return cached(`noise:${kind}`, () => {
    const n = SAMPLE_RATE * 3;
    const buf = new AudioBuffer({ length: n, sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
    const d = buf.getChannelData(0);
    const rnd = mulberry32(kind === 'white' ? 1234567 : kind === 'pink' ? 2468135 : 7654321);
    let b = 0;
    // Paul Kellet's pink filter: about 3 dB down per octave, which is the slope of the gaps.
    let p0 = 0;
    let p1 = 0;
    let p2 = 0;
    for (let i = 0; i < n; i++) {
      const w = rnd() * 2 - 1;
      if (kind === 'white') d[i] = w;
      else if (kind === 'pink') {
        p0 = 0.99765 * p0 + w * 0.099046;
        p1 = 0.963 * p1 + w * 0.2965164;
        p2 = 0.57 * p2 + w * 1.0526913;
        d[i] = p0 + p1 + p2 + w * 0.1848;
      } else {
        b = 0.985 * b + 0.15 * w; // brown-ish: energy falls about 6 dB per octave
        d[i] = b;
      }
    }
    if (kind === 'pink') {
      let s = 0;
      for (let i = 0; i < n; i++) s += d[i] * d[i];
      const scale = 0.2 / Math.sqrt(s / n + 1e-12);
      for (let i = 0; i < n; i++) d[i] *= scale;
    }
    // The reference is finished by about 14 kHz. Filtering the buffer
    // (rather than a live cascade) keeps the bursts from ringing back
    // up to full scale after the clipper.
    lowpassInPlace(d, SAMPLE_RATE, 9500);
    return buf;
  });
}

/** Karplus-Strong plucked string, rendered once per pitch. Returns the buffer and the pitch it really has. */
function pluckBuffer(freq, bright) {
  const S = 0.5;
  const N = Math.max(2, Math.round(SAMPLE_RATE / freq - S));
  const key = `ks:${N}:${bright}`;
  return cached(key, () => {
    const dur = Math.min(1.6, 0.35 + 60 / freq);
    const n = Math.floor(dur * SAMPLE_RATE);
    const buf = new AudioBuffer({ length: n, sampleRate: SAMPLE_RATE, numberOfChannels: 1 });
    const out = buf.getChannelData(0);
    const rnd = mulberry32(N * 7919 + 17);
    const line = new Float32Array(N);
    let lp = 0;
    let mean = 0;
    for (let i = 0; i < N; i++) {
      lp += bright * (rnd() * 2 - 1 - lp);
      line[i] = lp;
      mean += lp;
    }
    mean /= N;
    for (let i = 0; i < N; i++) line[i] -= mean;
    const rho = 0.9985;
    let idx = 0;
    let peak = 0;
    for (let i = 0; i < n; i++) {
      const cur = line[idx];
      const nxt = line[idx + 1 === N ? 0 : idx + 1];
      out[i] = cur;
      if (Math.abs(cur) > peak) peak = Math.abs(cur);
      line[idx] = rho * ((1 - S) * cur + S * nxt);
      idx = idx + 1 === N ? 0 : idx + 1;
    }
    for (let i = 0; i < n; i++) out[i] /= peak;
    lowpassInPlace(out, SAMPLE_RATE, 9500);
    return { buffer: buf, freq: SAMPLE_RATE / (N + S) };
  });
}

function impulseResponse() {
  return cached('ir', () => {
    const n = Math.floor(SAMPLE_RATE * 0.42);
    const buf = new AudioBuffer({ length: n, sampleRate: SAMPLE_RATE, numberOfChannels: 2 });
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      const rnd = mulberry32(99 + c * 31);
      let lp = 0;
      for (let i = 0; i < n; i++) {
        const x = i / SAMPLE_RATE;
        // RT60 about 0.30 s. The pre-delay sits in front of this, not in the fade.
        const w = (rnd() * 2 - 1) * Math.exp(-x * 23) * (x < 0.006 ? x / 0.006 : 1);
        lp += (0.75 - 0.5 * Math.min(1, x / 0.6)) * (w - lp); // the tail gets duller as it decays
        d[i] = lp;
      }
    }
    return buf;
  });
}

// Soft-clip transfer curve for input levels up to +-CLIP_RANGE: unity below `knee`, tanh shoulder up to `ceiling`.
const CLIP_RANGE = 4;
let clip = null;
function clipCurve(knee, ceiling) {
  if (clip) return clip;
  const n = 8193;
  clip = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = ((i / (n - 1)) * 2 - 1) * CLIP_RANGE;
    const ax = Math.abs(x);
    const y = ax <= knee ? ax : knee + (ceiling - knee) * Math.tanh((ax - knee) / (ceiling - knee));
    clip[i] = Math.sign(x) * y;
  }
  return clip;
}

// Soft ceiling for the section makeup. Linear through -2.70 dBFS, then a
// tanh knee that holds the loudest sample just under -2.53 dBFS. Samples
// that were already under the knee are not moved.
function ceilingCurve(kneeDb = -3.6, capDb = -2.6) {
  return cached(`ceiling:${kneeDb}:${capDb}`, () => {
    const n = 8193;
    const c = new Float32Array(n);
    // The knee starts below the cap. Oversampling puts the curve on the
    // intersample peak, so a knee right at the ceiling left the samples
    // themselves above -2.53. This one reaches the samples.
    const knee = Math.pow(10, kneeDb / 20);
    const cap = Math.pow(10, capDb / 20);
    for (let i = 0; i < n; i++) {
      const x = (i / (n - 1)) * 2 - 1;
      const a = Math.abs(x);
      const y = a <= knee ? a : knee + (cap - knee) * Math.tanh((a - knee) / (cap - knee));
      c[i] = Math.sign(x || 1) * y;
    }
    return c;
  });
}

function shaperCurve(drive) {
  return cached(`shape:${drive}`, () => {
    const c = new Float32Array(1025);
    for (let i = 0; i < c.length; i++) c[i] = Math.tanh(((i / 512) - 1) * drive);
    return c;
  });
}

/**
 * Builds the bus structure on `ctx` and returns the primitives. `from` is the clip time playback begins at,
 * `startAt` the context time that corresponds to it.
 *
 * Voices are only created for the current scheduling window (see `setWindow`), so that a context never has
 * to carry the thousands of not-yet-sounding nodes of the whole clip. Events that ended before `from` are
 * skipped; events that are under way at `from` are started late (their envelopes are clamped to the start).
 */
export function createKit(ctx, out, from = 0, startAt = 0, dynamics = true) {
  const base = startAt - from;
  const T = (t) => Math.max(startAt, base + t);
  let sources = [];
  let winA = -Infinity;
  let winB = from;
  const live = (t, dur) => t < winB && (t >= winA || (winA <= from && t + dur > from));
  /** Subsequent calls create the voices that start in [a, b). */
  function setWindow(a, b) {
    winA = a;
    winB = b;
    const now = ctx.currentTime;
    sources = sources.filter((s) => s.endTime > now);
  }

  const master = ctx.createGain();
  // The short notes, and the noise with its top rolled off, sit a little
  // under the reference. This puts the level back. The shape stays put.
  master.gain.value = 1.18;
  // gentle tone shaping towards the reference balance (warm lows, soft top end)
  const lowShelf = ctx.createBiquadFilter();
  lowShelf.type = 'lowshelf';
  lowShelf.frequency.value = 220;
  lowShelf.gain.value = 3;
  const highShelf = ctx.createBiquadFilter();
  highShelf.type = 'highshelf';
  highShelf.frequency.value = 3800;
  const body = ctx.createBiquadFilter();
  body.type = 'peaking';
  body.frequency.value = 420;
  body.Q.value = 0.7;
  // The opening is about 10 dB too bright above 6 kHz; dusk is about 6 dB too dark,
  // and 48-51 s is missing its low-mid bed. One static shelf cannot do all three.
  const glide = (param, keys) => {
    let v = keys[0][1];
    for (const [t, val] of keys) if (t <= from) v = val;
    param.setValueAtTime(v, T(Math.max(from, 0)));
    for (const [t, val] of keys) {
      if (t > from) param.linearRampToValueAtTime(val, Math.max(T(t), T(Math.max(from, 0)) + 0.002));
    }
  };
  glide(highShelf.gain, [[0, -9], [3.4, -9], [6.5, -4], [42, -4], [45, 0], [47.5, 1], [53.5, -2]]);
  glide(body.gain, [[0, 0], [44, 0], [45.5, 5], [48, 9], [50.4, 9], [50.9, 2], [51.7, 1], [53.5, 0]]);
  // Soft clipper instead of a compressor: transparent below the knee, rounds peaks off under the ceiling,
  // adds no delay and no pumping.
  const clipIn = ctx.createGain();
  clipIn.gain.value = 1 / CLIP_RANGE;
  const clipper = ctx.createWaveShaper();
  clipper.curve = clipCurve(0.34, 0.63);
  clipper.oversample = '4x';
  clipIn.connect(clipper);
  const makeup = ctx.createGain();
  // After the hit, the timpani bed adds lows. This shelf puts the same
  // stretch's brass, bells and crowd back up so the rolloff stays.
  const fanfareAir = ctx.createBiquadFilter();
  fanfareAir.type = 'highshelf';
  fanfareAir.frequency.value = 2400;
  glide(fanfareAir.gain, [[0, 0], [46.42, 0], [46.55, 4], [46.95, 4], [47.08, 0]]);
  // At 47.0 s the reference's air above 5.5 kHz goes black. The bells
  // keep ringing under that, so this shelf does not reach them.
  const cityAir = ctx.createBiquadFilter();
  cityAir.type = 'highshelf';
  cityAir.frequency.value = 8000;
  // The shelf was taking another 3 dB off the partials above 8 kHz after
  // 47.0 s, past where the reference's air sits. Half of it stays.
  glide(cityAir.gain, [[0, 0], [46.95, 0], [47.08, -1.5], [48.02, -1.5], [48.18, 0]]);
  master.connect(lowShelf).connect(highShelf).connect(body);
  if (dynamics) {
    body.connect(clipIn);
    clipper.connect(makeup);
  } else {
    body.connect(makeup);
  }
  // The ride is a slow tilt after the clipper, a few ramps across the whole
  // piece and never more than 1.5 dB. Loudness comes from the arrangement.
  const post = ctx.createGain();
  const ride = ctx.createGain();
  // Dusk is bright above 6 kHz and thin through the middle. The mid boost
  // lets go around the 48.80 s hit, which is already on the reference.
  // The dusk bed's 100–250 Hz sat about 4 dB over. The dip opens around
  // the 48.80 s hit, which is lower than this and stays where it was.
  const duskBass = ctx.createBiquadFilter();
  duskBass.type = 'peaking';
  duskBass.frequency.value = 170;
  duskBass.Q.value = 1.1;
  const duskMid = ctx.createBiquadFilter();
  duskMid.type = 'peaking';
  duskMid.frequency.value = 950;
  duskMid.Q.value = 0.8;
  const duskAir = ctx.createBiquadFilter();
  duskAir.type = 'highshelf';
  duskAir.frequency.value = 6000;
  glide(duskBass.gain, [[0, 0], [48.05, 0], [48.22, -5.5], [48.70, -5.5], [48.78, 0], [48.92, 0], [49.00, -5.5], [51.05, -5.5], [51.25, 0]]);
  glide(duskMid.gain, [[0, 0], [48.05, 0], [48.22, 7.5], [48.70, 7.5], [48.78, 0], [48.92, 0], [49.00, 7.5], [51.05, 7.5], [51.25, 0]]);
  glide(duskAir.gain, [[0, 0], [48.08, 0], [48.25, -11], [51.05, -11], [51.28, 0]]);
  makeup.connect(fanfareAir).connect(cityAir).connect(duskBass).connect(duskMid).connect(duskAir).connect(post);
  post.connect(ride);
  glide(ride.gain, RIDE);
  // Haas on both sides. The mix measured side/mid 0.186 against the reference 0.274.
  const wide = ctx.createChannelMerger(2);
  const dryL = ctx.createGain();
  dryL.gain.value = 0.76;
  const dryR = ctx.createGain();
  dryR.gain.value = 0.76;
  const delR = ctx.createDelay(0.05);
  delR.delayTime.value = 0.013;
  const delL = ctx.createDelay(0.05);
  delL.delayTime.value = 0.019;
  const sideR = ctx.createGain();
  sideR.gain.value = 0.345;
  const sideL = ctx.createGain();
  sideL.gain.value = 0.26;
  // Bass under 140 Hz skips the delays, so that register is centred.
  const center = ctx.createGain();
  center.gain.value = 0.75;
  ride.connect(dryL).connect(wide, 0, 0);
  ride.connect(dryR).connect(wide, 0, 1);
  ride.connect(delR).connect(sideR).connect(wide, 0, 1);
  ride.connect(delL).connect(sideL).connect(wide, 0, 0);
  // Dusk is the narrow part. Open the delays there, and close them again
  // before the spoken line, which has its own small halo.
  sideR.gain.setValueAtTime(0.345, T(0));
  sideR.gain.setValueAtTime(0.345, T(17.4));
  sideR.gain.linearRampToValueAtTime(0.50, T(17.8));
  sideR.gain.setValueAtTime(0.50, T(31.6));
  sideR.gain.linearRampToValueAtTime(0.38, T(32.3));
  sideR.gain.linearRampToValueAtTime(0.36, T(48.15));
  sideR.gain.linearRampToValueAtTime(0.30, T(48.40));
  sideR.gain.setValueAtTime(0.30, T(50.9));
  sideR.gain.linearRampToValueAtTime(0.345, T(51.2));
  sideL.gain.setValueAtTime(0.26, T(0));
  sideL.gain.setValueAtTime(0.26, T(17.4));
  sideL.gain.linearRampToValueAtTime(0.38, T(17.8));
  sideL.gain.setValueAtTime(0.38, T(31.6));
  sideL.gain.linearRampToValueAtTime(0.29, T(32.3));
  sideL.gain.linearRampToValueAtTime(0.28, T(48.15));
  sideL.gain.linearRampToValueAtTime(0.24, T(48.40));
  sideL.gain.setValueAtTime(0.24, T(50.9));
  sideL.gain.linearRampToValueAtTime(0.26, T(51.2));
  const air = ctx.createBiquadFilter();
  air.type = 'lowpass';
  air.Q.value = 0.7;
  glide(air.frequency, [[0, 6400], [3.4, 6400], [6.5, 11000], [42, 11000], [46.2, 11000], [46.8, 14000], [48.5, 12000], [53.5, 11000]]);
  // 14 kHz on the master, after every bus including the ones that skip the
  // effects shelf. Four overdamped poles rather than a ringing Butterworth:
  // a peaked 8 kHz cascade here pushed the output to full scale.
  wide.connect(air);
  // Hiss pockets the lowpass leaves in place: 10-14 kHz around the coin
  // shower and the build, and 6-10 kHz under the chopping and the city.
  const hissHi = ctx.createBiquadFilter();
  hissHi.type = 'peaking';
  hissHi.frequency.value = 12000;
  hissHi.Q.value = 2.0;
  const hissMid = ctx.createBiquadFilter();
  hissMid.type = 'peaking';
  hissMid.frequency.value = 7800;
  hissMid.Q.value = 1.5;
  // Each pocket sits at a different frequency, so the notch moves there
  // while its gain is still at zero and only then opens.
  // The ten seconds still over the reference from 10 kHz up: 1, 5, 7, 8,
  // 10, 12, 14, 18, 28 and 45. The notch sits on 11 kHz for each of them
  // and is wide enough to cover the band, then closes before the city.
  glide(hissHi.frequency, [
    [0, 11000], [9.7, 11000], [9.85, 10000], [11.1, 10000], [11.25, 11000],
    [44.7, 11000], [44.85, 11200], [46.05, 11200], [46.2, 12000],
  ]);
  glide(hissHi.Q, [[0, 1.2], [53.5, 1.2]]);
  glide(hissHi.gain, [
    [0, 0],
    [0.90, 0], [1.02, -14], [1.80, -14], [1.95, 0],
    [4.90, 0], [5.02, -12], [5.75, -12], [5.90, 0],
    [6.90, 0], [7.02, -12], [8.85, -12], [9.00, 0],
    [9.90, 0], [10.05, -16], [10.95, -16], [11.10, 0],
    [12.00, 0], [12.12, -6], [12.90, -6], [13.05, 0],
    [14.10, 0], [14.22, -6], [14.72, -6], [14.84, -16], [15.16, -16], [15.28, 0],
    [17.90, 0], [18.02, -12], [18.85, -12], [19.00, 0],
    [27.00, 0], [27.15, -8], [28.95, -8], [29.10, 0],
    [44.90, 0], [45.05, -20], [45.95, -20], [46.10, 0],
  ]);
  // 47-48 s is the fanfare's own top. A cut there took the 46.1-48.1 s
  // rolloff from 4160 Hz to 2677 Hz, so that second is left alone.
  glide(hissMid.gain, [[0, 0], [26.95, 0], [27.08, -9], [27.92, -9], [28.08, 0]]);
  // 16-20 kHz still leaks at 1 s and 12 s, above the roof's skirt.
  const hissTop = ctx.createBiquadFilter();
  hissTop.type = 'highshelf';
  hissTop.frequency.value = 15500;
  glide(hissTop.gain, [
    [0, 0], [0.90, 0], [1.05, -12], [1.90, -12], [2.05, 0],
    [12.00, 0], [12.15, -6], [13.05, -6], [13.20, 0],
  ]);
  air.connect(hissHi).connect(hissMid).connect(hissTop);
  // The poles ring a fraction of a decibel on the transients. This gain
  // puts that back, and the master above the clipper makes up the body.
  // The poles themselves sit after the ceiling: a knee after the roof was
  // making its own 15–20 kHz, 14 dB over the reference.
  const roofGain = ctx.createGain();
  roofGain.gain.value = 0.868;
  hissTop.connect(roofGain);
  // The side was carrying bass the middle already has, about 6 dB over
  // the reference under 220 Hz. The middle is left alone.
  const imgSplit = ctx.createChannelSplitter(2);
  const imgMerge = ctx.createChannelMerger(2);
  const imgMid = ctx.createGain();
  imgMid.gain.value = 0.5;
  const imgSide = ctx.createGain();
  imgSide.gain.value = 0.5;
  const imgHp = ctx.createBiquadFilter();
  imgHp.type = 'highpass';
  imgHp.frequency.value = 220;
  imgHp.Q.value = 0.707;
  roofGain.connect(imgSplit);
  imgSplit.connect(imgMid, 0);
  imgSplit.connect(imgMid, 1);
  const imgInv = ctx.createGain();
  imgInv.gain.value = -1;
  imgSplit.connect(imgSide, 0);
  imgSplit.connect(imgInv, 1);
  imgInv.connect(imgSide);
  imgSide.connect(imgHp);
  imgMid.connect(imgMerge, 0, 0);
  imgMid.connect(imgMerge, 0, 1);
  imgHp.connect(imgMerge, 0, 0);
  const imgSideR = ctx.createGain();
  imgSideR.gain.value = -1;
  imgHp.connect(imgSideR).connect(imgMerge, 0, 1);
  // The 220 Hz high-pass stays on the mix, so the main groove under
  // 17.6–32 s stays mono the way the reference is. The side bass the
  // reference does have is four other layers, and it comes back here,
  // high-passed at 35 Hz, after that filter. A short delay against the
  // dry low is the width; the middle is not fed again.
  const cineInto = (source, amount) => {
    const g = ctx.createGain();
    glide(g.gain, amount);
    source.connect(g);
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 35;
    hp.Q.value = 0.707;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 150;
    lp.Q.value = 0.707;
    const del = ctx.createDelay(0.05);
    del.delayTime.value = 0.014;
    const inv = ctx.createGain();
    inv.gain.value = -0.5;
    const dry = ctx.createGain();
    dry.gain.value = 0.5;
    g.connect(hp).connect(lp);
    lp.connect(dry);
    lp.connect(del).connect(inv);
    const side = ctx.createGain();
    dry.connect(side);
    inv.connect(side);
    side.connect(imgMerge, 0, 0);
    const neg = ctx.createGain();
    neg.gain.value = -1;
    side.connect(neg).connect(imgMerge, 0, 1);
  };
  // The whole mix sat 0.95 dB under the reference, and the raid and dusk
  // sat further under than the opening and the city. This gain puts each
  // stretch back. The shouts were already over, so they are left. 46.78 s
  // is eased off while the rest of the city comes up, and a soft ceiling
  // after that only bends samples that would otherwise cross -2.53 dBFS.
  const level = ctx.createGain();
  const db = (d) => Math.pow(10, d / 20);
  glide(level.gain, [
    [0, db(1.78)],
    [2.92, db(1.78)], [3.00, db(-1.7)], [3.20, db(-1.7)], [3.30, db(1.78)],
    [6.90, db(1.78)], [7.00, db(-2.2)], [7.20, db(-2.2)], [7.30, db(1.78)],
    [8.85, db(1.78)], [9.05, db(2.18)],
    [11.62, db(2.18)], [11.72, db(4.3)], [12.02, db(4.3)], [12.12, db(2.18)],
    [15.50, db(2.18)], [15.70, db(1.0)],
    [17.50, db(1.0)], [17.75, db(2.45)],
    [18.40, db(2.45)], [18.48, db(4.7)], [18.78, db(4.7)], [18.88, db(2.45)],
    // The kick lands in these two quarters. Ease them back under 4 dB.
    [28.10, db(2.45)], [28.22, db(1.05)], [29.30, db(1.05)], [29.42, db(2.45)],
    [19.40, db(2.45)], [19.50, db(-2.0)], [19.70, db(-2.0)], [19.80, db(2.45)],
    [31.90, db(2.45)], [32.10, db(2.72)],
    [32.40, db(2.72)], [32.50, db(-1.3)], [32.95, db(-1.3)], [33.05, db(2.72)],
    [34.40, db(2.72)], [34.48, db(5.0)], [34.78, db(5.0)], [34.88, db(2.72)],
    [35.62, db(2.72)], [35.72, db(4.6)], [36.28, db(4.6)], [36.38, db(2.72)],
    [37.70, db(2.72)], [37.74, db(0.95)], [37.90, db(0.95)], [37.98, db(2.72)],
    [38.12, db(2.72)], [38.22, db(1.45)], [38.48, db(1.45)], [38.58, db(2.72)],
    [39.38, db(2.72)], [39.42, db(2.20)], [39.55, db(2.20)], [39.62, db(2.72)],
    [40.15, db(2.72)], [40.23, db(5.1)], [40.52, db(5.1)], [40.62, db(2.72)],
    [41.15, db(2.72)], [41.22, db(4.2)], [41.52, db(4.2)], [41.62, db(2.72)],
    [41.68, db(2.72)], [41.74, db(4.1)], [41.98, db(4.1)], [42.08, db(2.72)],
    [42.40, db(2.72)], [42.50, db(-1.8)], [42.70, db(-1.8)], [42.80, db(2.72)],
    [43.40, db(2.72)], [43.50, db(-0.8)], [43.70, db(-0.8)], [43.80, db(2.72)],
    [44.02, db(2.72)], [44.10, db(4.4)], [44.22, db(4.4)], [44.32, db(2.72)],
    [44.65, db(2.72)], [44.75, db(0.6)], [44.95, db(0.6)], [45.05, db(2.72)],
    [45.95, db(2.72)], [46.15, db(1.72)],
    [46.68, db(1.72)], [46.75, db(1.0)], [46.86, db(1.0)], [46.96, db(1.72)],
    [48.05, db(1.72)], [48.25, db(2.50)],
    [51.10, db(2.50)], [51.32, db(0.50)],
    [53.5, db(0.50)],
  ]);
  // The pocket lifts sit on the whole mix. The bass skips them, so the
  // half-note pulse is not flattened by a boost between the strong beats.
  const bassExempt = ctx.createGain();
  glide(bassExempt.gain, [
    [0, 1],
    [18.42, 1], [18.50, db(-2.25)], [18.76, db(-2.25)], [18.90, 1],
    // Cancel the master ducks on the strong beats, so beat 3 is not
    // 4 dB under beat 1 inside the same bar.
    [19.40, 1], [19.50, db(4.45)], [19.70, db(4.45)], [19.80, 1],
    [32.40, 1], [32.50, db(4.02)], [32.95, db(4.02)], [33.05, 1],
    [34.42, 1], [34.50, db(-2.28)], [34.76, db(-2.28)], [34.90, 1],
    [35.66, 1], [35.74, db(-1.88)], [36.26, db(-1.88)], [36.40, 1],
    [40.18, 1], [40.25, db(-2.38)], [40.50, db(-2.38)], [40.64, 1],
    [41.18, 1], [41.24, db(-1.48)], [41.50, db(-1.48)], [41.64, 1],
    [41.70, 1], [41.76, db(-1.38)], [41.96, db(-1.38)], [42.10, 1],
  ]);
  const ceiling = ctx.createWaveShaper();
  ceiling.curve = ceilingCurve();
  ceiling.oversample = '4x';
  imgMerge.connect(level).connect(ceiling);
  // Four overdamped poles at 14 kHz, last in the chain, so the knee's
  // own top does not reach the output.
  let postRoof = ceiling;
  for (let i = 0; i < 4; i++) {
    const pole = ctx.createBiquadFilter();
    pole.type = 'lowpass';
    pole.frequency.value = 14000;
    pole.Q.value = 0.5;
    postRoof.connect(pole);
    postRoof = pole;
  }
  // The poles' skirt still leaves the knee's 16–20 kHz a few dB hot, and
  // their ring puts the 39.49 s chime over the ceiling. The shelf takes
  // that band down. The trim after it puts the ring back under -2.55;
  // the section gain above the ceiling is what holds the body level.
  const postShelf = ctx.createBiquadFilter();
  postShelf.type = 'highshelf';
  postShelf.frequency.value = 16000;
  glide(postShelf.gain, [
    [0, -14],
    [39.22, -14], [39.30, -34], [39.55, -34], [39.66, -14],
    [53.5, -14],
  ]);
  const postTrim = ctx.createGain();
  postTrim.gain.value = Math.pow(10, -1.10 / 20);
  postRoof.connect(postShelf).connect(postTrim).connect(out);
  // The harmony sines skip the Haas delays. A 13 ms copy combs a steady
  // tone and moves its energy into the wrong pitch class.
  const harmOut = ctx.createGain();
  glide(harmOut.gain, RIDE);
  harmOut.connect(air);

  const reverb = ctx.createConvolver();
  reverb.normalize = true;
  reverb.buffer = impulseResponse();
  // 300 Hz off the send, then 18 ms before the room. The return is summed
  // to the middle and joins after the Haas pair, so the tail stops filling
  // the side channel between the chops.
  const sendHp = ctx.createBiquadFilter();
  sendHp.type = 'highpass';
  sendHp.frequency.value = 300;
  sendHp.Q.value = 0.707;
  const preDelay = ctx.createDelay(0.05);
  preDelay.delayTime.value = 0.018;
  sendHp.connect(preDelay).connect(reverb);
  const retSplit = ctx.createChannelSplitter(2);
  const retSum = ctx.createGain();
  retSum.gain.value = 0.5;
  reverb.connect(retSplit);
  retSplit.connect(retSum, 0);
  retSplit.connect(retSum, 1);
  const wet = ctx.createGain();
  wet.gain.value = 0.48;
  retSum.connect(wet);
  // The steady 2–6 kHz return sits about 4 dB over the reference there.
  const roomHi = ctx.createBiquadFilter();
  roomHi.type = 'peaking';
  roomHi.frequency.value = 3500;
  roomHi.Q.value = 0.6;
  glide(roomHi.gain, [[0, 0], [17.5, 0], [17.7, -4], [41.85, -4], [42.05, 0]]);
  wet.connect(roomHi);
  roomHi.connect(wide, 0, 0);
  roomHi.connect(wide, 0, 1);
  // The bar at 31.5 s is a hole. The reverb tail was the side energy
  // still sitting in it, so the tail ducks out and comes back after.
  // The bar before the shouts has to fall away. The notes already stop
  // at 15.03 s; this is the tail.
  wet.gain.setValueAtTime(0.48, T(15.05));
  wet.gain.linearRampToValueAtTime(0.11, T(15.22));
  wet.gain.setValueAtTime(0.11, T(15.70));
  wet.gain.linearRampToValueAtTime(0.48, T(15.88));
  wet.gain.setValueAtTime(0.48, T(31.50));
  wet.gain.linearRampToValueAtTime(0.09, T(31.56));
  wet.gain.setValueAtTime(0.09, T(31.90));
  wet.gain.linearRampToValueAtTime(0.48, T(31.96));
  // The spoken line is dry. The room closes before it starts.
  wet.gain.setValueAtTime(0.48, T(50.75));
  wet.gain.linearRampToValueAtTime(0.02, T(51.00));

  const buses = {};
  function bus(name, gain, send, dest) {
    const g = ctx.createGain();
    g.gain.value = gain;
    g.connect(dest || master);
    if (send > 0) {
      const s = ctx.createGain();
      s.gain.value = send;
      g.connect(s).connect(sendHp);
    }
    buses[name] = g;
    return g;
  }
  const musicBus = bus('music', 1, 0.43);
  // Gameplay only. The chords are hot through 600–1600 Hz and short of
  // their own upper harmonics, and the bass under them is light.
  musicBus.disconnect(master);
  const musicBass = ctx.createBiquadFilter();
  musicBass.type = 'peaking';
  musicBass.frequency.value = 160;
  musicBass.Q.value = 0.7;
  const musicBody = ctx.createBiquadFilter();
  musicBody.type = 'peaking';
  musicBody.frequency.value = 1000;
  musicBody.Q.value = 0.7;
  const musicHi = ctx.createBiquadFilter();
  musicHi.type = 'peaking';
  musicHi.frequency.value = 3400;
  musicHi.Q.value = 0.55;
  const musicAir = ctx.createBiquadFilter();
  musicAir.type = 'peaking';
  musicAir.frequency.value = 8000;
  musicAir.Q.value = 1.1;
  glide(musicBass.gain, [[0, 0], [17.5, 0], [17.7, 5], [41.85, 5], [42.05, 0]]);
  glide(musicBody.gain, [[0, 0], [17.5, 0], [17.7, -8.5], [41.85, -8.5], [42.05, 0]]);
  glide(musicHi.gain, [[0, 0], [17.5, 0], [17.7, 7], [41.85, 7], [42.05, 0]]);
  glide(musicAir.gain, [[0, 0], [17.5, 0], [17.7, 9], [41.85, 9], [42.05, 0]]);
  musicBus.connect(musicBass).connect(musicBody).connect(musicHi).connect(musicAir).connect(master);
  // The 31.5 s hole. Chords and bass are already out; this kills the dry
  // tail and the send, so the side drops with them. The pickup is on the
  // voice bus and stays.
  musicBus.gain.setValueAtTime(1, T(0));
  musicBus.gain.setValueAtTime(1, T(31.42));
  musicBus.gain.linearRampToValueAtTime(0.05, T(31.52));
  musicBus.gain.setValueAtTime(0.05, T(31.90));
  musicBus.gain.linearRampToValueAtTime(1, T(31.98));
  bus('strings', 1, 0.85);
  bus('sfx', 1, 0.2);
  // Gameplay effects were dull between 2.5 and 11 kHz. The shelf is only on
  // this bus, and the two poles at 14 kHz are what keeps the top from
  // becoming hiss again. Both sit before the clipper.
  const sfxPresence = ctx.createBiquadFilter();
  sfxPresence.type = 'highshelf';
  sfxPresence.frequency.value = 2800;
  sfxPresence.gain.value = 0.4;
  const sfxRoofA = ctx.createBiquadFilter();
  sfxRoofA.type = 'lowpass';
  sfxRoofA.frequency.value = 14000;
  sfxRoofA.Q.value = 0.5412;
  const sfxRoofB = ctx.createBiquadFilter();
  sfxRoofB.type = 'lowpass';
  sfxRoofB.frequency.value = 14000;
  sfxRoofB.Q.value = 1.3066;
  buses.sfx.disconnect(master);
  buses.sfx.channelCount = 2;
  buses.sfx.channelCountMode = 'explicit';
  buses.sfx.channelInterpretation = 'speakers';
  // The 2–6 kHz band of the effects was the hot one. A shelf at 2.4 kHz
  // took 6–12 kHz down with it, about 5 dB past the reference. The dip
  // stays in the middle of that lower band and eases off through the
  // chopping, where a hiss notch is already doing the job.
  const sfxTop = ctx.createBiquadFilter();
  sfxTop.type = 'peaking';
  sfxTop.frequency.value = 3200;
  sfxTop.Q.value = 1.1;
  glide(sfxTop.gain, [[0, 0], [17.5, 0], [17.7, -6], [26.8, -6], [27.0, -2], [28.2, -2], [28.4, -6], [41.85, -6], [42.05, 0]]);
  // Centre the bus while the shelf is down, so the side of those hits
  // falls further than the middle. Outside that window the pan is as written.
  const sfxMid = ctx.createGain();
  const sfxSide = ctx.createGain();
  glide(sfxMid.gain, [[0, 0.5]]);
  glide(sfxSide.gain, [[0, 0.5], [17.5, 0.5], [17.7, 0.22], [41.85, 0.22], [42.05, 0.5]]);
  const sfxSplit = ctx.createChannelSplitter(2);
  const sfxMerge = ctx.createChannelMerger(2);
  buses.sfx.connect(sfxPresence).connect(sfxRoofA).connect(sfxRoofB).connect(sfxTop).connect(sfxSplit);
  sfxSplit.connect(sfxMid, 0);
  sfxSplit.connect(sfxMid, 1);
  const sfxInv = ctx.createGain();
  sfxInv.gain.value = -1;
  sfxSplit.connect(sfxSide, 0);
  sfxSplit.connect(sfxInv, 1);
  sfxInv.connect(sfxSide);
  sfxMid.connect(sfxMerge, 0, 0);
  sfxMid.connect(sfxMerge, 0, 1);
  sfxSide.connect(sfxMerge, 0, 0);
  const sfxSideR = ctx.createGain();
  sfxSideR.gain.value = -1;
  sfxSide.connect(sfxSideR).connect(sfxMerge, 0, 1);
  // 0.45 keeps the delays, so the side of the bus falls about 7 dB.
  // The rest is summed to the middle at the dry-path gain, and the
  // level of the hit stays where the shelf put it.
  const sfxSend = ctx.createGain();
  const sfxNear = ctx.createGain();
  // The chopping already has its own notch. The bypass comes back after it.
  glide(sfxSend.gain, [[0, 1], [17.5, 1], [17.7, 0.45], [26.7, 0.45], [26.9, 1], [28.35, 1], [28.55, 0.45], [41.85, 0.45], [42.05, 1]]);
  glide(sfxNear.gain, [[0, 0], [17.5, 0], [17.7, 0.55], [26.7, 0.55], [26.9, 0], [28.35, 0], [28.55, 0.55], [41.85, 0.55], [42.05, 0]]);
  sfxMerge.connect(sfxSend).connect(master);
  const nearSplit = ctx.createChannelSplitter(2);
  const nearSum = ctx.createGain();
  nearSum.gain.value = 0.5;
  sfxNear.connect(nearSplit);
  nearSplit.connect(nearSum, 0);
  nearSplit.connect(nearSum, 1);
  const nearLow = ctx.createBiquadFilter();
  nearLow.type = 'lowshelf';
  nearLow.frequency.value = 220;
  nearLow.gain.value = 3;
  const nearMatch = ctx.createGain();
  nearMatch.gain.value = 0.56;
  nearSum.connect(nearLow).connect(nearMatch);
  nearMatch.connect(wide, 0, 0);
  nearMatch.connect(wide, 0, 1);
  bus('vox', 1, 0.28);
  bus('wet', 1, 0.45);
  // After the clipper and past the Haas comb, with a send for the tail.
  bus('harm', 1, 0.45, harmOut);
  // The spoken line skips the Haas delays and the reverb. The whole mix
  // stays wide; this one bar of the reference is a dry mono voice (side/mid
  // about 0.11). The delays were what held that window at 0.28.
  const voiceIn = ctx.createGain();
  voiceIn.gain.value = 1 / CLIP_RANGE;
  const voiceClip = ctx.createWaveShaper();
  voiceClip.curve = clipCurve(0.34, 0.63);
  voiceClip.oversample = '4x';
  const voiceBus = ctx.createGain();
  voiceBus.gain.value = 0.85;
  // A small shelf takes the edge off the raised phrase, and a short
  // different delay on each side gives the booth width of the reference
  // (side/mid about 0.11) without putting the line back through the Haas pair.
  const voiceShelf = ctx.createBiquadFilter();
  voiceShelf.type = 'highshelf';
  voiceShelf.frequency.value = 3500;
  voiceShelf.gain.value = -2.5;
  // The spoken line is thin under 350 Hz and a little hard at 2–4 kHz.
  // The shelf only comes up for that line.
  const chest = ctx.createBiquadFilter();
  chest.type = 'lowshelf';
  chest.frequency.value = 380;
  const edge = ctx.createBiquadFilter();
  edge.type = 'peaking';
  edge.frequency.value = 2800;
  edge.Q.value = 0.7;
  chest.gain.setValueAtTime(0, T(0));
  chest.gain.setValueAtTime(0, T(51.05));
  chest.gain.linearRampToValueAtTime(9.5, T(51.22));
  edge.gain.setValueAtTime(0, T(0));
  edge.gain.setValueAtTime(0, T(51.05));
  edge.gain.linearRampToValueAtTime(-3, T(51.22));
  // The line's second formant sits high of the reference. The boost is
  // the warmer band, the cut is the one the voice was leaning on.
  const formLo = ctx.createBiquadFilter();
  formLo.type = 'peaking';
  formLo.frequency.value = 1020;
  formLo.Q.value = 1.1;
  const formHi = ctx.createBiquadFilter();
  formHi.type = 'peaking';
  formHi.frequency.value = 1500;
  formHi.Q.value = 1.3;
  const formAir = ctx.createBiquadFilter();
  formAir.type = 'peaking';
  formAir.frequency.value = 2200;
  formAir.Q.value = 0.8;
  glide(formLo.gain, [[0, 0], [51.10, 0], [51.24, 4], [53.40, 4], [53.50, 0]]);
  glide(formHi.gain, [[0, 0], [51.10, 0], [51.24, 0], [53.40, 0], [53.50, 0]]);
  glide(formAir.gain, [[0, 0], [51.10, 0], [51.24, 0.5], [53.40, 0.5], [53.50, 0]]);
  // Ahead of the clipper, so the extra lows cannot set the sample peak.
  // 13.5 kHz, was 12. The consonants need the air; the second at 51 s stays under +2 dB.
  const voiceLp = ctx.createBiquadFilter();
  voiceLp.type = 'lowpass';
  voiceLp.frequency.value = 13500;
  voiceLp.Q.value = 0.5;
  const voiceLp2 = ctx.createBiquadFilter();
  voiceLp2.type = 'lowpass';
  voiceLp2.frequency.value = 13500;
  voiceLp2.Q.value = 0.5;
  voiceIn.connect(chest).connect(formLo).connect(formHi).connect(formAir).connect(edge).connect(voiceClip).connect(voiceShelf).connect(voiceLp).connect(voiceLp2).connect(voiceBus);
  // The files' own noise floor fills the pause between the two phrases.
  // The room below is tapped before this duck, so the pause is the tail.
  const voiceDuck = ctx.createGain();
  glide(voiceDuck.gain, [[0, 1], [52.14, 1], [52.22, 0.32], [52.40, 0.32], [52.50, 1]]);
  voiceBus.connect(voiceDuck);
  voiceDuck.connect(wide, 0, 0);
  voiceDuck.connect(wide, 0, 1);
  const voiceDL = ctx.createDelay(0.05);
  voiceDL.delayTime.value = 0.011;
  const voiceDR = ctx.createDelay(0.05);
  voiceDR.delayTime.value = 0.017;
  const voiceGL = ctx.createGain();
  voiceGL.gain.value = 0.16;
  const voiceGR = ctx.createGain();
  voiceGR.gain.value = 0.16;
  voiceDuck.connect(voiceDL).connect(voiceGL).connect(wide, 0, 0);
  voiceDuck.connect(voiceDR).connect(voiceGR).connect(wide, 0, 1);
  // The line's room is fed by the voice, not a steady bed. 60 dB down
  // in about 0.35 s, and only between 150 Hz and 3 kHz.
  const voiceSend = ctx.createGain();
  voiceSend.gain.value = 0.45;
  const roomHp = ctx.createBiquadFilter();
  roomHp.type = 'highpass';
  roomHp.frequency.value = 150;
  roomHp.Q.value = 0.7;
  const roomLp = ctx.createBiquadFilter();
  roomLp.type = 'lowpass';
  roomLp.frequency.value = 3000;
  roomLp.Q.value = 0.7;
  voiceBus.connect(voiceSend).connect(roomHp).connect(roomLp);
  const roomRet = ctx.createGain();
  roomRet.gain.value = 0.08;
  for (const dt of [0.017, 0.023, 0.029, 0.037]) {
    const delay = ctx.createDelay(0.05);
    delay.delayTime.value = dt;
    const fb = ctx.createGain();
    fb.gain.value = Math.pow(10, -3 * dt / 0.35);
    const damp = ctx.createBiquadFilter();
    damp.type = 'lowpass';
    damp.frequency.value = 2400;
    damp.Q.value = 0.5;
    roomLp.connect(delay);
    delay.connect(damp).connect(fb).connect(delay);
    delay.connect(roomRet);
  }
  roomRet.connect(wide, 0, 0);
  roomRet.connect(wide, 0, 1);
  buses.voice = voiceIn;
  // Melody that should not fill the side between the chops. It is clipped
  // on its own and joins both channels at the dry level, with no Haas delay.
  const midIn = ctx.createGain();
  midIn.gain.value = 1 / CLIP_RANGE;
  const midClip = ctx.createWaveShaper();
  midClip.curve = clipCurve(0.34, 0.63);
  midClip.oversample = '4x';
  const midBus = ctx.createGain();
  midBus.gain.value = 0.76;
  // The lead, including the low bar at 29.1 s, is on this bus rather than
  // the music bus. Same tilt as the chords: less 600–1600 Hz, more above.
  const leadBody = ctx.createBiquadFilter();
  leadBody.type = 'peaking';
  leadBody.frequency.value = 1000;
  leadBody.Q.value = 0.7;
  const leadHi = ctx.createBiquadFilter();
  leadHi.type = 'peaking';
  leadHi.frequency.value = 3400;
  leadHi.Q.value = 0.55;
  const leadAir = ctx.createBiquadFilter();
  leadAir.type = 'peaking';
  leadAir.frequency.value = 8000;
  leadAir.Q.value = 1.1;
  glide(leadBody.gain, [[0, 0], [17.5, 0], [17.7, -5.5], [41.85, -5.5], [42.05, 0]]);
  glide(leadHi.gain, [[0, 0], [17.5, 0], [17.7, 7], [41.85, 7], [42.05, 0]]);
  glide(leadAir.gain, [[0, 0], [17.5, 0], [17.7, 9], [41.85, 9], [42.05, 0]]);
  midIn.connect(leadBody).connect(leadHi).connect(leadAir).connect(midClip).connect(midBus);
  midBus.connect(wide, 0, 0);
  midBus.connect(wide, 0, 1);
  buses.mid = midIn;
  // Shouts skip the Haas pair too, with a slightly wider halo than the
  // spoken line. The full Haas held that window at side/mid 0.29.
  const shoutIn = ctx.createGain();
  shoutIn.gain.value = 1 / CLIP_RANGE;
  const shoutClip = ctx.createWaveShaper();
  shoutClip.curve = clipCurve(0.34, 0.63);
  shoutClip.oversample = '4x';
  const shoutBus = ctx.createGain();
  shoutBus.gain.value = 0.62;
  // The cries are a pulse, and the pulse's top was the 16-20 kHz rise.
  // Two soft poles leave the formants and stop that band.
  const shoutRoof = ctx.createBiquadFilter();
  shoutRoof.type = 'lowpass';
  shoutRoof.frequency.value = 6000;
  shoutRoof.Q.value = 0.5;
  const shoutRoof2 = ctx.createBiquadFilter();
  shoutRoof2.type = 'lowpass';
  shoutRoof2.frequency.value = 6000;
  shoutRoof2.Q.value = 0.5;
  // The voicing stays at 533 Hz. What slipped is the boom under it and
  // the two formants: a high-pass takes the boom, the peaks put F1 and
  // F2 back, and the trim under them drops the breath between.
  const shoutTrim = ctx.createGain();
  shoutTrim.gain.value = 0.708;
  const shoutHp = ctx.createBiquadFilter();
  shoutHp.type = 'highpass';
  shoutHp.frequency.value = 420;
  shoutHp.Q.value = 0.707;
  const shoutF1 = ctx.createBiquadFilter();
  shoutF1.type = 'peaking';
  shoutF1.frequency.value = 722;
  shoutF1.Q.value = 3.2;
  shoutF1.gain.value = 9;
  // The whole 450–1000 Hz band sat 2.5 dB over the reference.
  const shoutF1wide = ctx.createBiquadFilter();
  shoutF1wide.type = 'peaking';
  shoutF1wide.frequency.value = 700;
  shoutF1wide.Q.value = 0.7;
  shoutF1wide.gain.value = -2.5;
  const shoutF2 = ctx.createBiquadFilter();
  shoutF2.type = 'peaking';
  shoutF2.frequency.value = 1664;
  shoutF2.Q.value = 2.4;
  shoutF2.gain.value = 7;
  shoutIn.connect(shoutClip).connect(shoutTrim).connect(shoutHp).connect(shoutF1).connect(shoutF1wide).connect(shoutF2).connect(shoutRoof).connect(shoutRoof2).connect(shoutBus);
  shoutBus.connect(wide, 0, 0);
  shoutBus.connect(wide, 0, 1);
  const shoutDL = ctx.createDelay(0.05);
  shoutDL.delayTime.value = 0.009;
  const shoutDR = ctx.createDelay(0.05);
  shoutDR.delayTime.value = 0.014;
  const shoutGL = ctx.createGain();
  shoutGL.gain.value = 0.32;
  const shoutGR = ctx.createGain();
  shoutGR.gain.value = 0.32;
  shoutBus.connect(shoutDL).connect(shoutGL).connect(wide, 0, 0);
  shoutBus.connect(shoutDR).connect(shoutGR).connect(wide, 0, 1);
  buses.shout = shoutIn;
  // The centred lows skip the master clipper. Without one of their own
  // a loud bed stacks on a hit and reaches full scale.
  const centerIn = ctx.createGain();
  centerIn.gain.value = 1 / CLIP_RANGE;
  const centerClip = ctx.createWaveShaper();
  centerClip.curve = clipCurve(0.34, 0.63);
  centerClip.oversample = '4x';
  center.connect(centerIn).connect(centerClip);
  // The centred bass is about 4 dB under through the gameplay. Mono, so
  // the side stays out of it.
  const centerLevel = ctx.createGain();
  glide(centerLevel.gain, [[0, 1], [17.5, 1], [17.7, 1.78], [41.85, 1.78], [42.05, 1]]);
  centerClip.connect(centerLevel);
  centerLevel.connect(wide, 0, 0);
  centerLevel.connect(wide, 0, 1);
  buses.center = center;
  bassExempt.connect(center);
  // Build hit, raid impacts and the whoosh. These are on the effects bus,
  // centred, and the 220 Hz high-pass was the whole of their side.
  const sfxLow = ctx.createGain();
  sfxLow.gain.value = 0.5;
  const sfxLowSplit = ctx.createChannelSplitter(2);
  sfxMerge.connect(sfxLowSplit);
  sfxLowSplit.connect(sfxLow, 0);
  sfxLowSplit.connect(sfxLow, 1);
  cineInto(sfxLow, [
    [0, 0], [11.10, 0], [11.18, 0.17], [11.58, 0.17], [11.72, 0],
    [38.80, 0], [38.95, 0.52], [42.25, 0.52], [42.45, 0],
    [42.80, 0], [42.95, 0.46], [46.15, 0.46], [46.35, 0],
  ]);
  // The 11.25 s hit's side is about 7 dB under, and raising the delayed
  // copy of the hit puts the peak on one channel. Noise under 140 Hz is
  // wide on its own and does not line up with that transient.
  const hitSide = noiseSource(11.12, 0.55, 'brown');
  const hitHp = ctx.createBiquadFilter();
  hitHp.type = 'highpass';
  hitHp.frequency.value = 40;
  hitHp.Q.value = 0.707;
  const hitLp = ctx.createBiquadFilter();
  hitLp.type = 'lowpass';
  hitLp.frequency.value = 140;
  hitLp.Q.value = 0.707;
  const hitG = ctx.createGain();
  ramp(hitG.gain, 11.12, [[0, 0], [0.05, 0.16], [0.42, 0.16], [0.55, 0]]);
  hitSide.connect(hitHp).connect(hitLp).connect(hitG);
  hitG.connect(imgMerge, 0, 0);
  const hitNeg = ctx.createGain();
  hitNeg.gain.value = -1;
  hitG.connect(hitNeg).connect(imgMerge, 0, 1);
  // City timpani and the dusk strings are the centred lows. Open only
  // there, so the gameplay bass on the same bus stays in the middle.
  cineInto(centerLevel, [
    [0, 0], [44.75, 0], [44.92, 0.28], [48.05, 0.28],
    [48.22, 0.85], [51.10, 0.85], [51.28, 0],
  ]);
  buses.harm.channelCount = 2;
  buses.harm.channelCountMode = 'explicit';
  harmOut.channelCount = 2;
  harmOut.channelCountMode = 'explicit';

  // Free-reed shape. The chords in the reference carry H3 at -5.6 dB and
  // H5 at -9.7 dB, with the evens only a little quieter (H2 -7.2, H4 -11.1).
  // The lead wants less buzz (its H3 was already hotter than the reference).
  // The chops want the opposite: H2 and H3 up around -7 and -6 dB.
  const leadWave = ctx.createPeriodicWave(
    new Float32Array(8),
    new Float32Array([0, 1, 0.62, 0.4, 0.16, 0.1, 0.05, 0.03])
  );
  const chopWave = ctx.createPeriodicWave(
    new Float32Array(8),
    new Float32Array([0, 1, 1.2, 2.35, 0.38, 0.62, 0.14, 0.08])
  );

  function osc(type, t, dur) {
    const o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type;
    else o.setPeriodicWave(type);
    o.start(T(t));
    o.endTime = T(t + dur) + 0.03;
    o.stop(o.endTime);
    sources.push(o);
    return o;
  }
  function noiseSource(t, dur, kind = 'white', rate = 1) {
    const s = ctx.createBufferSource();
    s.buffer = noiseBuffer(kind);
    s.loop = true;
    s.playbackRate.value = rate;
    s.start(T(t), (Math.abs(t) * 0.731) % 2.5);
    s.endTime = T(t + dur) + 0.03;
    s.stop(s.endTime);
    sources.push(s);
    return s;
  }
  /** points = [[dt, value], ...]; linear segments (or exponential when `exp`). */
  function ramp(param, t, points, exp = false) {
    param.setValueAtTime(points[0][1], T(t + points[0][0]));
    for (let i = 1; i < points.length; i++) {
      const [dt, v] = points[i];
      if (exp) param.exponentialRampToValueAtTime(Math.max(v, 1e-4), T(t + dt));
      else param.linearRampToValueAtTime(v, T(t + dt));
    }
  }
  /** Attack, optional hold, then an exponential decay of `curve` nepers that ends in silence at `dur`. */
  function shape(param, t, dur, peak, a = 0.004, hold = 0, curve = 5.5) {
    a = Math.min(a, dur * 0.5);
    param.setValueAtTime(0, T(t));
    param.linearRampToValueAtTime(peak, T(t + a));
    if (hold > 0) param.setValueAtTime(peak, T(t + a + hold));
    param.exponentialRampToValueAtTime(Math.max(1e-5, peak * Math.exp(-curve)), T(t + dur));
    param.linearRampToValueAtTime(0, T(t + dur) + 0.024);
  }
  /**
   * Play a generated clip. { gain, rate, pan, bus }. Used for the spoken lines;
   * the waveform is synthesised offline, not taken from the reference.
   */
  function sample(t, buffer, o = {}) {
    const rate = o.rate || 1;
    const dur = buffer.duration / rate;
    if (!live(t, dur)) return;
    const src = ctx.createBufferSource();
    src.buffer = buffer;
    src.playbackRate.value = rate;
    const g = ctx.createGain();
    g.gain.value = o.gain ?? 1;
    src.connect(g);
    // The chest under the cries is its own voice, on the centre bus. A
    // high-pass on the cry never put that contour in, because the cry
    // has nothing there.
    output(g, { bus: o.bus || 'vox', pan: o.pan || 0 });
    src.start(T(t));
    src.endTime = T(t + dur) + 0.05;
    src.stop(src.endTime);
    sources.push(src);
  }

  function output(node, o) {
    let last = node;
    if (o.pan) {
      const p = ctx.createStereoPanner();
      p.pan.value = o.pan;
      last.connect(p);
      last = p;
    }
    last.connect(buses[o.bus || 'sfx']);
  }

  /**
   * Filtered noise burst. { dur, gain, a, hold, curve, type, f, f2, q, kind, swell, pan, bus }
   * `swell: x` makes the level rise until x*dur instead of decaying straight away.
   */
  function noise(t, o) {
    if (!live(t, o.dur)) return;
    const src = noiseSource(t, o.dur, o.kind || 'white');
    const flt = ctx.createBiquadFilter();
    flt.type = o.type || 'bandpass';
    flt.Q.value = o.q ?? 0.8;
    if (o.f2) ramp(flt.frequency, t, [[0, o.f], [o.fdur ?? o.dur, o.f2]], true);
    else flt.frequency.value = o.f;
    const g = ctx.createGain();
    if (o.swell) ramp(g.gain, t, [[0, 0], [o.dur * o.swell, o.gain], [o.dur, 0]]);
    else shape(g.gain, t, o.dur, o.gain, o.a ?? 0.016, o.hold ?? 0, o.curve ?? 5.5);
    let node = flt;
    // A high-pass in front of the low-pass, for a bed that must not
    // carry the rumble under it.
    if (o.hp) {
      // Two poles. One at 180 Hz was still 10 dB over the reference
      // under 160 Hz, which is where that bed has to be quiet.
      let prev = src;
      for (let i = 0; i < 2; i++) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = o.hp;
        hp.Q.value = 0.707;
        prev.connect(hp);
        prev = hp;
      }
      prev.connect(flt);
    } else src.connect(flt);
    // Four poles. The 14.15 s cascade was still wide open at 10–14 kHz.
    if (o.roof) {
      for (const q of [0.5412, 1.3066]) {
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = o.roof;
        lp.Q.value = q;
        node.connect(lp);
        node = lp;
      }
      // The Butterworth skirt is still only a few dB down at 10.2 kHz, which is
      // where this cue peaks. The reference is already gone there.
      for (const [f, q, gain] of [[10450, 14, -9], [11400, 8, -8]]) {
        const dip = ctx.createBiquadFilter();
        dip.type = 'peaking';
        dip.frequency.value = f;
        dip.Q.value = q;
        dip.gain.value = gain;
        node.connect(dip);
        node = dip;
      }
    }
    node.connect(g);
    output(g, o);
  }

  /** Oscillator note. { f, f2, fdur, dur, gain, type, a, hold, curve, swell, lp, vib, pan, bus } */
  function tone(t, o) {
    if (!live(t, o.dur)) return;
    const src = osc(o.type || 'sine', t, o.dur);
    if (o.pitch) ramp(src.frequency, t, o.pitch.map(([dt, f]) => [dt, hz(f)]), true);
    else if (o.f2) ramp(src.frequency, t, [[0, hz(o.f)], [o.fdur ?? o.dur, hz(o.f2)]], true);
    else src.frequency.value = hz(o.f);
    if (o.vib) {
      const l = osc('sine', t, o.dur);
      l.frequency.value = o.vib[0];
      const lg = ctx.createGain();
      lg.gain.value = o.vib[1];
      l.connect(lg).connect(src.frequency);
    }
    const g = ctx.createGain();
    if (o.swell) ramp(g.gain, t, [[0, 0], [o.dur * o.swell, o.gain], [o.dur, 0]]);
    else shape(g.gain, t, o.dur, o.gain, o.a ?? 0.016, o.hold ?? 0, o.curve ?? 5.5);
    let last = src;
    if (o.hp) {
      for (let i = 0; i < 2; i++) {
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = o.hp;
        hp.Q.value = 0.707;
        last.connect(hp);
        last = hp;
      }
    }
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = o.lp;
      last.connect(f);
      last = f;
    }
    last.connect(g);
    output(g, o);
  }

  /** Struck metal / glass: inharmonic sine partials. partials = [[freq, level, decaySeconds], ...] */
  function bell(t, o) {
    for (const [f, lvl, dec] of o.partials) {
      const d = dec * (o.len ?? 1);
      tone(t, {
        f, dur: d, gain: lvl * o.gain, a: o.a ?? 0.002,
        curve: o.ring ? 1.4 : 6, hold: o.ring ? d * 0.55 : 0,
        pan: o.pan, bus: o.bus || 'wet',
      });
      if (o.shimmer) tone(t, { f: f * 1.004, dur: d, gain: lvl * o.gain * 0.6, a: 0.002, curve: 6, pan: -(o.pan || 0.3), bus: o.bus || 'wet' });
    }
  }

  /** Plucked string (pizzicato). { f, dur, gain, bright, pan, bus } */
  function pluck(t, o) {
    if (!live(t, o.dur)) return;
    const f = hz(o.f);
    const { buffer, freq } = pluckBuffer(f, o.bright ?? 0.5);
    const s = ctx.createBufferSource();
    s.buffer = buffer;
    s.playbackRate.value = f / freq;
    s.start(T(t));
    s.endTime = T(t + o.dur) + 0.03;
    s.stop(s.endTime);
    sources.push(s);
    const g = ctx.createGain();
    g.gain.setValueAtTime(o.gain, T(t));
    g.gain.setValueAtTime(o.gain, T(t + o.dur * 0.4));
    g.gain.exponentialRampToValueAtTime(o.gain * 0.02, T(t + o.dur));
    g.gain.linearRampToValueAtTime(0, T(t + o.dur) + 0.015);
    s.connect(g);
    output(g, { bus: 'music', ...o });
  }

  /**
   * Legato strings: detuned triangles through a dull low-pass, written for notes that
   * overlap. { f, dur, gain, pan, lp, a }
   */
  function strings(t, o) {
    if (!live(t, o.dur)) return;
    const f0 = hz(o.f);
    const mix = ctx.createGain();
    // Mostly fundamental. A bright triangle's 3rd harmonic was reading as a
    // different pitch class (G# turned into D#) and pulling the chroma off.
    for (const [cents, lvl] of [[-5, 0.35], [0, 1], [6, 0.32]]) {
      const src = osc('sine', t, o.dur);
      src.frequency.value = f0 * 2 ** (cents / 1200);
      if (o.vib && cents === 0) {
        const l = osc('sine', t, o.dur);
        l.frequency.value = o.vib[0];
        const lg = ctx.createGain();
        ramp(lg.gain, t, [[0, 0], [0.12, 0], [0.4, o.vib[1]]]);
        l.connect(lg).connect(src.frequency);
      }
      const gg = ctx.createGain();
      gg.gain.value = lvl;
      src.connect(gg).connect(mix);
    }
    // Octave and two-octave, so the written pitch class is what the chord
    // contributes. A triangle's 3rd harmonic was landing on a different class.
    for (const [mult, lvl] of [[2, 0.4], [4, 0.12]]) {
      const over = osc('sine', t, o.dur);
      over.frequency.value = f0 * mult;
      const og = ctx.createGain();
      og.gain.value = lvl;
      over.connect(og).connect(mix);
    }
    // Wide bow noise, not another sine. A narrow resonance was a second
    // tone; this fills the band the way a bow does, which is what keeps
    // the section from collapsing to a pure-tone flatness.
    const bow = noiseSource(t, o.dur, 'white');
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(1400, Math.max(280, f0 * 3));
    bp.Q.value = 0.28;
    const ng = ctx.createGain();
    ng.gain.value = 0.22;
    bow.connect(bp).connect(ng).connect(mix);
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = o.lp || 1500;
    lp.Q.value = 0.6;
    const g = ctx.createGain();
    const a = Math.min(o.a ?? 0.07, o.dur * 0.4);
    const rel = Math.min(o.rel ?? 0.42, o.dur * 0.5);
    ramp(g.gain, t, [[0, 0], [a, o.gain], [Math.max(a + 0.02, o.dur - rel), o.gain * 0.85], [o.dur, 0]]);
    mix.connect(lp).connect(g);
    output(g, { bus: 'strings', pan: o.pan || 0 });
  }

  /**
   * Tuba / upright bass. The fundamental is the written note (G1–F2 in the
   * score), and the overtones are the ones measured on that bass:
   * H2 -3.9 dB, H3 -11.3 dB, H4 -12.8 dB. { f, dur, gain, pan }
   */
  function warmBass(t, o) {
    if (!live(t, o.dur)) return;
    const f0 = hz(o.f);
    // Gameplay bass is a kick on the strong beats plus a note that blooms,
    // holds across the off-beat, and mutes before the next beat.
    if (o.plateau) {
      const voiceLen = 0.31;
      const partials = [
        // H1 is still quiet through the thump, full by 45 ms, then flat
        // until the mute. H2 arrives under it and outlasts it.
        [1, [[0, 0], [0.030, 0.08], [0.052, 1], [0.24, 1], [0.28, 0.10], [0.305, 0]]],
        [2, [[0, 0], [0.02, 0.18], [0.05, 0.708], [0.12, 0.912], [0.24, 0.912], [0.28, 0.09], [0.305, 0]]],
        [3, [[0, 0], [0.045, 0.40], [0.20, 0.36], [0.26, 0.08], [0.30, 0]]],
        [4, [[0, 0], [0.045, 0.28], [0.18, 0.22], [0.26, 0.05], [0.30, 0]]],
        [5, [[0, 0], [0.045, 0.20], [0.16, 0.14], [0.25, 0.04], [0.30, 0]]],
      ];
      // The plateau holds, so the written velocity would sit far above the
      // reference. The thump, not the note, owns 40–100 Hz on the strong beats.
      // M18 sits on the center-bus drop, and the reference's bass is louder
      // there, so the note comes back up for that bar only.
      const climax = t >= 42.0 && t < 42.45 ? 3.0 : t >= 42.45 && t < 43.55 ? 2.3 : 1;
      const body = o.gain * (o.weak ? 0.75 : 1) * 0.15 * climax;
      for (const [mult, env] of partials) {
        const f = f0 * mult;
        if (f < 28 || f > 520) continue;
        const src = osc('sine', t, voiceLen);
        src.frequency.value = f;
        const gg = ctx.createGain();
        gg.gain.value = 0;
        ramp(gg.gain, t, env.map(([dt, v]) => [dt, v * body]));
        src.connect(gg).connect(bassExempt);
      }
      // C3 and above have no fundamental inside 40–100 Hz, so beat 3 of
      // M16 falls out of the pulse. A sub at the octave fills that band
      // for the length of the note, which is what the reference does.
      if (f0 > 115 && f0 < 220) {
        const sub = osc('sine', t, voiceLen);
        sub.frequency.value = f0 / 2;
        const sg = ctx.createGain();
        sg.gain.value = 0;
        ramp(sg.gain, t, partials[0][1].map(([dt, v]) => [dt, v * body * 0.85]));
        sub.connect(sg).connect(bassExempt);
      }
      // M18 beat 3 has the note and not the thump.
      if (o.kick && !(t >= 42.45 && t < 43.15)) {
        const kick = osc('sine', t, 0.09);
        // Stay above 100 Hz until 40 ms, so 40–100 Hz blooms at 55 ms
        // instead of during the knock.
        ramp(kick.frequency, t, [
          [0, 240], [0.005, 200], [0.015, 168], [0.025, 140],
          [0.042, 112], [0.052, 88], [0.064, 70], [0.084, 60],
        ], true);
        const kg = ctx.createGain();
        const kGain = o.gain * 1.02;
        ramp(kg.gain, t, [
          [0, 0], [0.012, kGain * 0.22], [0.025, kGain],
          [0.042, kGain * 0.70], [0.056, kGain * 0.48],
          [0.072, kGain * 0.06], [0.086, 0],
        ]);
        kick.connect(kg).connect(bassExempt);
        const knock = osc('sine', t, 0.024);
        knock.frequency.value = 320;
        const ng = ctx.createGain();
        ramp(ng.gain, t, [[0, 0], [0.006, kGain * 0.12], [0.015, kGain * 0.07], [0.026, 0]]);
        const nbp = ctx.createBiquadFilter();
        nbp.type = 'bandpass';
        nbp.frequency.value = 330;
        nbp.Q.value = 1.6;
        knock.connect(nbp).connect(ng).connect(bassExempt);
      }
      return;
    }
    const partials = [[1, 1], [2, 1.25], [3, 0.32], [4, 0.23], [5, 0.17]];
    const sum = partials.reduce((s, p) => s + p[1], 0);
    const mix = ctx.createGain();
    for (const [mult, lvl] of partials) {
      const f = f0 * mult;
      if (f < 30) continue;
      const src = osc('sine', t, o.dur);
      src.frequency.value = f;
      const gg = ctx.createGain();
      // The upper partials fall away through the note, so the bass
      // darkens instead of holding one spectrum.
      const top = lvl / sum;
      if (mult >= 3) ramp(gg.gain, t, [[0, top], [0.03, top], [o.dur, top * 0.3]]);
      else gg.gain.value = top;
      src.connect(gg).connect(mix);
    }
    const g = ctx.createGain();
    // A note, then a gap. The old shape was still at half level most of
    // the way through, so the beats did not separate in the bass band.
    const a = Math.min(0.016, o.dur * 0.1);
    // Beats 1 and 3 hold past 80 ms. The off-beats still die there, so the
    // half-note gap stays.
    const hold = Math.min(o.hold || 0, Math.max(0, o.dur - 0.03));
    ramp(g.gain, t, hold > 0.05 ? [
      [0, 0], [a, o.gain * 1.2],
      [Math.min(o.dur, a + 0.045), o.gain * 0.62],
      [hold, o.gain * 0.38],
      [Math.min(o.dur, hold + 0.03), 0],
      [o.dur, 0],
    ] : [
      [0, 0], [a, o.gain * 1.25],
      [Math.min(o.dur, a + 0.035), o.gain * 0.55],
      [Math.min(o.dur, a + 0.08), o.gain * 0.06],
      [o.dur, 0],
    ]);
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    // The octave of D2–F2 sits on a 140 Hz split, which was eating it.
    low.frequency.value = 300;
    low.Q.value = 0.7;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 300;
    high.Q.value = 0.7;
    mix.connect(g);
    g.connect(low);
    const shade = ctx.createBiquadFilter();
    shade.type = 'lowpass';
    shade.Q.value = 0.7;
    const bassCenter = Math.max(220, Math.min(700, f0 * 5));
    shade.frequency.setValueAtTime(bassCenter, T(t));
    const shadeWob = ctx.createOscillator();
    shadeWob.frequency.value = 9;
    const shadeDepth = ctx.createGain();
    shadeDepth.gain.value = bassCenter * 0.35;
    shadeWob.connect(shadeDepth).connect(shade.frequency);
    shadeWob.start(T(t));
    shadeWob.stop(T(t + o.dur) + 0.02);
    sources.push(shadeWob);
    g.connect(high).connect(shade);
    low.connect(bassExempt);
    output(shade, { bus: o.bus || 'music', pan: o.pan || 0 });
    // A little bow noise in the band the body was losing, under the note.
    const bow = noiseSource(t, o.dur, 'white');
    const bowF = ctx.createBiquadFilter();
    bowF.type = 'bandpass';
    bowF.frequency.value = 2400;
    bowF.Q.value = 0.7;
    const bowG = ctx.createGain();
    bowG.gain.value = 0;
    ramp(bowG.gain, t, [[0, 0], [0.03, o.gain * 0.05], [o.dur * 0.7, o.gain * 0.04], [o.dur, 0]]);
    bow.connect(bowF).connect(bowG);
    output(bowG, { bus: 'music', pan: 0.25 });
    // The bass in the raid reads as one held tone in 110–1760 Hz.
    // A little noise in that band, not steady, is the scrape.
    if (t >= 30 && t < 43.2) {
      const scrape = noiseSource(t, o.dur, 'pink');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 420;
      bp.Q.value = 0.7;
      const sg = ctx.createGain();
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 9;
      const dep = ctx.createGain();
      dep.gain.value = o.gain * 0.05;
      sg.gain.setValueAtTime(o.gain * 0.06, T(t));
      lfo.connect(dep).connect(sg.gain);
      lfo.start(T(t));
      lfo.stop(T(t + o.dur) + 0.02);
      sources.push(lfo);
      scrape.connect(bp).connect(sg);
      output(sg, { bus: 'center', pan: 0 });
    }
  }

  /**
   * Soft brass. Fundamental and octave carry the written pitch; a quiet saw,
   * low-passed just above the octave, is only the buzz. { f, dur, gain, pan, a, rel }
   */
  function horn(t, o) {
    if (!live(t, o.dur)) return;
    const f0 = hz(o.f);
    const mix = ctx.createGain();
    // The last city chord (from 47.0 s) was about 15 dB under the reference
    // between 3 and 4.5 kHz, which is what holds the 46.1–48.1 s rolloff
    // down at 3.2 kHz. Only that chord asks for the extra harmonics.
    const partials = o.bright
      ? [[1, 1], [2, 0.55], [3, 0.34], [4, 0.22], [5, 0.14], [6, 0.08],
         ...(o.top ? [[8, 0.30], [9, 0.26], [10, 0.22], [11, 0.16], [12, 0.20], [14, 0.14]] : [])]
      : [[1, 1], [2, 0.36]];
    for (const [mult, lvl] of partials) {
      const src = osc('sine', t, o.dur);
      src.frequency.value = f0 * mult;
      const gg = ctx.createGain();
      gg.gain.value = lvl;
      src.connect(gg).connect(mix);
    }
    // Breath instead of a saw. The saw's 3rd harmonic is a different pitch
    // class (a C becomes a G, a B becomes an F#) and it is a pure tone.
    // The city fanfare asks for the overtones, so those are the sines above.
    const breath = noiseSource(t, o.dur, 'white');
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = Math.min(o.bright ? 4200 : 1800, f0 * (o.bright ? 5 : 3));
    bp.Q.value = 0.5;
    const bg = ctx.createGain();
    bg.gain.value = o.bright ? 0.28 : 0.16;
    breath.connect(bp).connect(bg).connect(mix);
    const g = ctx.createGain();
    const a = Math.min(o.a ?? 0.08, o.dur * 0.4);
    const rel = Math.min(o.rel ?? 0.26, o.dur * 0.45);
    ramp(g.gain, t, [[0, 0], [a, o.gain], [Math.max(a + 0.02, o.dur - rel), o.gain * 0.82], [o.dur, 0]]);
    mix.connect(g);
    output(g, { bus: o.bus || 'music', pan: o.pan || 0 });
  }

  /** Accordion reed: the odd-strong wave above, a short attack, no held pad. { f, dur, gain, pan, lp, a } */
  function reed(t, o) {
    if (!live(t, o.dur)) return;
    const src = osc(o.lead ? leadWave : chopWave, t, o.dur + (o.chop ? 0.08 : o.vib ? 0.05 : 0));
    src.frequency.value = hz(o.f) * (o.detune || 1);
    if (o.vib) {
      const lfo = ctx.createOscillator();
      lfo.frequency.value = 5.5;
      const depth = ctx.createGain();
      depth.gain.value = hz(o.f) * 0.004;
      lfo.connect(depth).connect(src.frequency);
      lfo.start(T(t));
      lfo.stop(T(t + o.dur) + 0.02);
      sources.push(lfo);
    }
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    // A resonant chop rings when the bellows lets go, and that ring is a
    // bright peak at the end of the note.
    f.Q.value = o.chop ? 0.5 : 0.9;
    // The cutoff has to cross the strong harmonics on every hop, or the
    // centroid inside the note stays put. A sweep up above them did that
    // for the first 30 ms and then nothing.
    const f0 = hz(o.f) * (o.detune || 1);
    // Sit the wobble on the second and third harmonics. Above them, the
    // fundamental holds the centroid still no matter how the cutoff moves.
    const leadCap = o.bus === 'harm' ? 2200 : 3400;
    let center = Math.max(500, Math.min(
      o.lead ? leadCap : o.chop ? 3600 : 2200,
      f0 * (o.lead ? (o.bus === 'harm' ? 2.2 : 3.1) : o.chop ? 3.6 : 2.6),
    ));
    // Neighbouring lead notes should not share one brightness. The body
    // under 2 kHz stays put; this only moves which harmonic the note opens.
    const flicker = [0.6, 1.25, 0.9][Math.abs(Math.round(t / 0.179)) % 3];
    if (o.lead && o.bus !== 'harm') center *= flicker;
    // The tremolo is on the harm bus, which skips the clipper, so it must
    // not get the bright attack on top of an already hot line. A chop's
    // third harmonic has to be in the body, not only in a 28 ms spike.
    // The lead's opening used to jump to 2.4 times the body. That was the
    // spike; the body now starts closer to where it stays.
    const open = o.bus === 'harm' || o.chop ? center : Math.min(4800, center * 1.45);
    f.frequency.setValueAtTime(open, T(t));
    if (o.bus !== 'harm' && !o.chop) f.frequency.exponentialRampToValueAtTime(center, T(t + 0.04));
    // The breath holds the bright level to the bellows. This wobble only
    // moves which harmonic is strongest, so the centroid keeps changing
    // after the attack. It fades in, so the cutoff does not jump at the start.
    if (o.bus !== 'harm') {
      const wob = ctx.createOscillator();
      // The lead has to keep moving for the whole note. 9 Hz at 0.7 of the
      // cutoff left the frame-to-frame centroid step at 119 Hz against the
      // reference's 186. Faster and wider, and only on the lead: a chop's
      // cutoff still dies by 70 ms so it does not grow a second peak.
      wob.frequency.value = o.chop ? 11 : 23;
      const depth = ctx.createGain();
      depth.gain.setValueAtTime(0, T(t));
      depth.gain.linearRampToValueAtTime(center * (o.chop ? 0.55 : 0.95), T(t + 0.03));
      // A chop's cutoff swinging back up around 90 ms was a second peak,
      // as loud as the first and late enough to pull the onset reading.
      if (o.chop) depth.gain.linearRampToValueAtTime(0, T(t + 0.07));
      wob.connect(depth).connect(f.frequency);
      wob.start(T(t));
      wob.stop(T(t + (o.chop ? 0.16 : o.dur)) + 0.02);
      sources.push(wob);
    }
    const g = ctx.createGain();
    const a = Math.min(o.a ?? 0.014, o.dur * 0.3);
    // Chops peak in the first 20 ms and are half gone by 50 ms. Melody notes
    // keep a body, or a long line turns into a row of clicks.
    // A bellows: a fifth of the way up at 11 ms, half at 24 ms, the top at
    // 50 ms, and that top held for about 35 ms. The old shape peaked in
    // 4 ms and was gone.
    const shape = o.chop
      ? [[0, 0], [0.005, o.gain * 0.16], [0.011, o.gain * 0.42], [0.024, o.gain * 0.64], [0.046, o.gain], [0.067, o.gain], [0.110, o.gain * 0.16], [0.145, 0]]
      : [[0, 0], [a, o.gain], [Math.max(a + 0.015, o.dur * 0.55), o.gain * 0.6], [o.dur, o.gain * 0.2], [o.dur + 0.03, 0]];
    ramp(g.gain, t, shape);
    src.connect(f).connect(g);
    // Tongue / reed chiff, held to 2–5 kHz so the first 25 ms are the bite
    // and the darkened body after 60 ms is not. Not on the harm bus.
    if (o.bus !== 'harm') {
      const puff = noiseSource(t, o.chop ? 0.15 : Math.min(o.dur, 0.55), 'white');
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 1600;
      const chiffLp = ctx.createBiquadFilter();
      chiffLp.type = 'lowpass';
      chiffLp.frequency.value = 4800;
      const pg = ctx.createGain();
      pg.gain.value = 0;
      const bite = o.gain * (o.chop ? 0.85 : 0.28);
      // The bright band stays up for the body of the note and flutters, so
      // 2–5 kHz does not die after the attack. The lead's attack itself is
      // quieter than it was.
      ramp(pg.gain, t, o.chop
        ? [[0, 0], [0.012, bite * 0.7], [0.05, bite], [0.10, bite * 0.75], [0.14, 0]]
        : [[0, 0], [0.02, bite * 0.45], [0.06, bite], [Math.max(0.12, o.dur * 0.7), bite * 0.7], [o.dur, 0]]);
      const flutter = noiseSource(t, o.chop ? 0.15 : Math.min(o.dur, 0.55), 'white');
      const slow = ctx.createBiquadFilter();
      slow.type = 'lowpass';
      slow.frequency.value = 22;
      slow.Q.value = 0.7;
      const fd = ctx.createGain();
      fd.gain.value = bite * 0.4;
      flutter.connect(slow).connect(fd).connect(pg.gain);
      puff.connect(hp).connect(chiffLp).connect(pg).connect(g);
      // Sustained leads from 30 s to 43 s are the drone windows. Noise in
      // the flatness band, moving, so the body is not one steady spectrum.
      if (o.lead && t >= 30 && t < 43.2) {
        const rosin = noiseSource(t, o.dur, 'pink');
        const bp = ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.value = 720;
        bp.Q.value = 0.5;
        const rg = ctx.createGain();
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 8 + (Math.round(t * 13) % 6);
        const dep = ctx.createGain();
        dep.gain.value = o.gain * 0.07;
        rg.gain.setValueAtTime(o.gain * 0.09, T(t));
        lfo.connect(dep).connect(rg.gain);
        lfo.start(T(t));
        lfo.stop(T(t + o.dur) + 0.02);
        sources.push(lfo);
        rosin.connect(bp).connect(rg);
        output(rg, { bus: o.bus || 'mid', pan: -((o.pan || 0) || 0.2) });
        // Wide and flat, so it lands between the harmonics instead of on one of them.
        const fill = noiseSource(t, o.dur, 'white');
        const fhp = ctx.createBiquadFilter();
        fhp.type = 'highpass';
        fhp.frequency.value = 280;
        fhp.Q.value = 0.5;
        const flp = ctx.createBiquadFilter();
        flp.type = 'lowpass';
        flp.frequency.value = 1650;
        flp.Q.value = 0.5;
        const fg = ctx.createGain();
        // The 31.5 s break has to stay empty above 2 kHz.
        fg.gain.value = t >= 31.4 && t < 32.0 ? 0 : o.gain * 1.0;
        fill.connect(fhp).connect(flp).connect(fg);
        output(fg, { bus: o.bus || 'mid', pan: o.pan || 0 });
      }
      // The chop's own 250-2500 Hz is about 5 dB quiet on the side.
      if (o.chop) {
        const body = ctx.createBiquadFilter();
        body.type = 'bandpass';
        body.frequency.value = 900;
        body.Q.value = 0.45;
        const bg = ctx.createGain();
        // The chords under the tremolo were already on the clip peak.
        bg.gain.value = t >= 42 && t < 46 ? 0.55 : 0.9;
        g.connect(body).connect(bg);
        output(bg, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.85 : -0.85 });
      }
      // The reed tops out near its third harmonic, so a C4 or an E4 has
      // nothing at 3–4 kHz. The 8th to the 20th are that band. The C4
      // that ends at 29.62 s is the one the reference still holds there
      // (its 8th–12th, around 2.1–3.3 kHz) for the following fifth of a
      // second. Every other low note still ends with the written duration.
      // B4 is 494 Hz, so it used to take this series too, and its 8th
      // landed at 4 kHz about 20 dB over the reference. In the bar at
      // 24.8 s that note gets the quieter 6th–9th written below instead.
      // The written partials are a steady share of the note, so the centroid
      // sat still between attacks. They come and go around the same average.
      let wag = g;
      if (o.lead && o.bus !== 'harm') {
        wag = ctx.createGain();
        wag.gain.value = 1;
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 13;
        const dep = ctx.createGain();
        dep.gain.value = 0.9;
        lfo.connect(dep).connect(wag.gain);
        lfo.start(T(t));
        lfo.stop(T(t + o.dur) + 0.02);
        sources.push(lfo);
        wag.connect(g);
      }
      const m6 = t >= 24.75 && t < 26.25;
      if (o.lead && f0 < 500 && o.bus !== 'harm' && !(m6 && f0 >= 450)) {
        const ring = t + o.dur > 29.55 && t + o.dur < 29.85;
        const tail = ring ? 0.18 : 0;
        [8, 10, 12, 16, 20].forEach((h, i) => {
          const p = osc('sine', t, o.dur + tail);
          p.frequency.value = f0 * h;
          const pgain = ctx.createGain();
          pgain.gain.value = 0;
          // M9 and M14 already sit a few dB over the reference up here.
          const hot = t >= 29.1 && t < 30.54 ? 0.67 : t >= 36.27 && t < 37.71 ? 0.4 : 1;
          const lvl = o.gain * [0.7, 0.5, 0.34, 0.22, 0.14][i] * hot * flicker;
          const env = [[0, 0], [0.02, lvl], [Math.max(0.06, o.dur * 0.55), lvl * 0.7]];
          if (ring) env.push([o.dur, lvl * 0.4], [o.dur + tail, 0]);
          else env.push([o.dur, 0]);
          ramp(pgain.gain, t, env);
          p.connect(pgain).connect(wag);
          const wideP = ctx.createGain();
          // M9's partials were the wide hit on its downbeat. The centred
          // copy still carries the brightness.
          wideP.gain.value = t >= 29.1 && t < 30.54 ? 0.2 : 0.8;
          pgain.connect(wideP);
          output(wideP, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.85 : -0.85 });
        });
      }
      // The bar at 24.8 s is D5, C5, B4. The reference's 3.5–5 kHz there
      // is their 6th to 9th (D5's 6th is 3.5 kHz, B4's 9th is 4.4 kHz).
      // The reed's lowpass stops near 1.8 kHz, so those partials are
      // written in after it, and only in that bar.
      // M4, M13 and M17 are the bars still dark in 2–6 kHz. Their lead
      // notes sit above 500 Hz, so the low-note series never reached
      // them and the reed's lowpass stops near 1.6 kHz. The 4th to the
      // 7th are that band, and only in those bars.
      const dark = (t >= 21.93 && t < 23.37) || (t >= 34.84 && t < 36.27) || (t >= 40.57 && t < 42.01);
      if (o.lead && o.bus !== 'harm' && dark && f0 >= 480) {
        // M4 only needs a little. M13 and M17 are buried, so theirs are louder.
        const amt0 = t < 24 ? [0.16, 0.12, 0.09, 0.06] : [0.4, 0.28, 0.18, 0.12];
        [[4, amt0[0]], [5, amt0[1]], [6, amt0[2]], [7, amt0[3]]].forEach(([h, amt]) => {
          const p = osc('sine', t, o.dur);
          p.frequency.value = f0 * h;
          const pgain = ctx.createGain();
          pgain.gain.value = 0;
          const lvl = o.gain * amt * flicker;
          ramp(pgain.gain, t, [[0, 0], [0.02, lvl], [Math.max(0.06, o.dur * 0.55), lvl * 0.7], [o.dur, 0]]);
          p.connect(pgain).connect(wag);
          const wideP = ctx.createGain();
          wideP.gain.value = 0.8;
          pgain.connect(wideP);
          output(wideP, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.85 : -0.85 });
        });
      }
      if (o.lead && o.bus !== 'harm' && m6 && f0 >= 450 && f0 < 720) {
        [[6, 0.1], [7, 0.08], [8, 0.06], [9, 0.045]].forEach(([h, amt]) => {
          const p = osc('sine', t, o.dur);
          p.frequency.value = f0 * h;
          const pgain = ctx.createGain();
          pgain.gain.value = 0;
          const lvl = o.gain * amt * flicker;
          ramp(pgain.gain, t, [[0, 0], [0.02, lvl], [Math.max(0.06, o.dur * 0.55), lvl * 0.7], [o.dur, 0]]);
          p.connect(pgain).connect(wag);
          const wideP = ctx.createGain();
          wideP.gain.value = 0.8;
          pgain.connect(wideP);
          output(wideP, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.85 : -0.85 });
        });
      }
      // Part of the lead goes wide, so the side hears the moving harmonics
      // and not only the centred tone. The centred part is what keeps the
      // downbeat from filling the side the way the whole lead used to.
      if (o.lead && o.bus !== 'harm') {
        // The tremolo is already wide and it skips the clipper, so this
        // extra copy is only the gameplay lead.
        const sideTone = ctx.createGain();
        sideTone.gain.value = 0.9;
        g.connect(sideTone);
        output(sideTone, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.75 : -0.75 });
      } else if (o.lead) {
        const sideTone = ctx.createGain();
        sideTone.gain.value = 0.55;
        g.connect(sideTone);
        output(sideTone, { bus: 'music', pan: (o.pan || 0) >= 0 ? 0.42 : -0.42 });
      }
    }
    // The long E5 at 42 s is on the harm bus, so the scrape above never
    // reached it. Same noise, quieter, because this bus skips the clipper.
    if (o.lead && o.bus === 'harm' && t >= 30 && t < 44.5) {
      const rosin = noiseSource(t, o.dur, 'pink');
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 720;
      bp.Q.value = 0.5;
      const rg = ctx.createGain();
      rg.gain.value = o.gain * 0.05;
      rosin.connect(bp).connect(rg);
      output(rg, { bus: 'mid', pan: 0.3 });
      const fill = noiseSource(t, o.dur, 'white');
      const fhp = ctx.createBiquadFilter();
      fhp.type = 'highpass';
      fhp.frequency.value = 280;
      fhp.Q.value = 0.5;
      const flp = ctx.createBiquadFilter();
      flp.type = 'lowpass';
      flp.frequency.value = 1650;
      flp.Q.value = 0.5;
      const fg = ctx.createGain();
      fg.gain.value = o.gain * 0.4;
      fill.connect(fhp).connect(flp).connect(fg);
      output(fg, { bus: 'mid', pan: 0.3 });
    }
    output(g, { bus: 'music', ...o });
  }

  /**
   * Wordless cartoon voice: sawtooth through three formant band-passes.
   * { dur, f0: [[dt, hz], ...], vowel: 'a' | ['u', 'a'], gain, a, r, breath, pan }
   */
  function voice(t, o) {
    if (!live(t, o.dur)) return;
    const src = osc('sawtooth', t, o.dur);
    ramp(src.frequency, t, o.f0);
    const v = Array.isArray(o.vowel) ? o.vowel : [o.vowel || 'a', o.vowel || 'a'];
    const [va, vb] = o.formants ? [o.formants, o.formants] : [VOWELS[v[0]], VOWELS[v[1]]];
    const sum = ctx.createGain();
    const levels = [1, 0.7, 0.35];
    const qs = [5, 8, 9];
    for (let i = 0; i < 3; i++) {
      const f = ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.Q.value = qs[i];
      ramp(f.frequency, t, [[0, va[i]], [o.dur * 0.25, va[i]], [o.dur * 0.6, vb[i]]]);
      const fg = ctx.createGain();
      fg.gain.value = levels[i];
      src.connect(f).connect(fg).connect(sum);
    }
    const body = ctx.createBiquadFilter();
    body.type = 'lowpass';
    body.frequency.value = 900;
    const bg = ctx.createGain();
    bg.gain.value = o.body ?? 0.42;
    src.connect(body).connect(bg).connect(sum);
    if (o.breath !== 0) {
      const n = noiseSource(t, o.dur);
      const nf = ctx.createBiquadFilter();
      nf.type = 'bandpass';
      nf.frequency.value = vb[1] * 1.3;
      nf.Q.value = 1.2;
      const ng = ctx.createGain();
      ng.gain.value = o.breath ?? 0.16;
      n.connect(nf).connect(ng).connect(sum);
    }
    const g = ctx.createGain();
    const a = o.a ?? 0.025;
    const r = o.r ?? 0.06;
    const pts = o.amp
      ? o.amp.map(([dt, lv]) => [dt, lv * o.gain])
      : [[0, 0], [a, o.gain], [Math.max(a, o.dur - r), o.gain * 0.8], [o.dur, 0]];
    ramp(g.gain, t, pts);
    sum.connect(g);
    output(g, { bus: 'vox', ...o });
  }

  /** Animal growl / roar: jittered low sawtooths, distortion, a moving formant and breath noise. */
  function growl(t, o) {
    if (!live(t, o.dur)) return;
    const jitter = noiseSource(t, o.dur, 'white', 0.0012);
    const jg = ctx.createGain();
    jg.gain.value = o.f * 0.22;
    jitter.connect(jg);
    const pre = ctx.createGain();
    pre.gain.value = 0.6;
    for (const mult of [1, 1.507, 2.02]) {
      const s = osc('sawtooth', t, o.dur);
      ramp(s.frequency, t, [[0, o.f * mult * 0.8], [o.dur * 0.2, o.f * mult * 1.15], [o.dur, o.f * mult * 0.75]]);
      jg.connect(s.frequency);
      s.connect(pre);
    }
    const sh = ctx.createWaveShaper();
    sh.curve = shaperCurve(3);
    const fm = ctx.createBiquadFilter();
    fm.type = 'bandpass';
    fm.Q.value = 1.6;
    ramp(fm.frequency, t, [[0, o.formant[0]], [o.dur * 0.7, o.formant[0]], [o.dur, o.formant[1]]], true);
    const lowBody = ctx.createBiquadFilter();
    lowBody.type = 'lowpass';
    lowBody.frequency.value = 420;
    const mix = ctx.createGain();
    pre.connect(sh);
    sh.connect(fm).connect(mix);
    const lb = ctx.createGain();
    lb.gain.value = 0.7;
    sh.connect(lowBody).connect(lb).connect(mix);
    const n = noiseSource(t, o.dur);
    const nf = ctx.createBiquadFilter();
    nf.type = 'bandpass';
    nf.frequency.value = o.formant[0] * 1.6;
    nf.Q.value = 0.7;
    const ng = ctx.createGain();
    ng.gain.value = o.breath ?? 0.25;
    n.connect(nf).connect(ng).connect(mix);
    const trem = ctx.createGain();
    trem.gain.value = 0.75;
    const l = osc('sawtooth', t, o.dur);
    l.frequency.value = o.rattle ?? 27;
    const lg = ctx.createGain();
    lg.gain.value = 0.25;
    l.connect(lg).connect(trem.gain);
    const g = ctx.createGain();
    ramp(g.gain, t, [[0, 0], [0.06, o.gain], [o.dur * 0.7, o.gain * 0.85], [o.dur, 0]]);
    mix.connect(trem).connect(g);
    output(g, { bus: 'vox', ...o });
  }

  /** Rapid counter ticking: an oscillator pair gated by a pulse-train curve. { dur, rate, f, gain } */
  function pulses(t, o) {
    if (!live(t, o.dur)) return;
    const n = Math.max(2, Math.ceil(o.dur * 2000));
    const curve = new Float32Array(n);
    const period = 1 / o.rate;
    for (let i = 0; i < n; i++) {
      const x = ((i / 2000) % period) / period;
      const fade = Math.min(1, i / 2000 / 0.03, (o.dur - i / 2000) / 0.03);
      curve[i] = x < 0.5 ? Math.exp(-x * 7) * fade * o.gain : 0;
    }
    curve[n - 1] = 0;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0, T(t));
    g.gain.setValueCurveAtTime(curve, T(t) + 0.0001, o.dur);
    const a = osc('square', t, o.dur);
    a.frequency.value = o.f;
    const ag = ctx.createGain();
    ag.gain.value = 0.35;
    a.connect(ag).connect(g);
    const b = osc('sawtooth', t, o.dur);
    b.frequency.value = o.low ?? 150;
    const bf = ctx.createBiquadFilter();
    bf.type = 'lowpass';
    bf.frequency.value = 900;
    b.connect(bf).connect(g);
    output(g, o);
  }

  /**
   * One slice of the transcribed harmony: sines at the twelve pitch classes,
   * gains and energy taken from the reference's own chroma. { dur, gain, frames }
   * frames[i] = { w: number[12], e } for the hop that starts at sample t*SR + i*hop.
   */
  function harmony(t, o) {
    const hop = 2048;
    const nfft = 8192;
    const dur = o.dur;
    if (!live(t, dur)) return;
    const s0 = Math.round(t * SAMPLE_RATE);
    const n = Math.round(dur * SAMPLE_RATE) + nfft;
    const buf = new AudioBuffer({ length: n, sampleRate: SAMPLE_RATE, numberOfChannels: 2 });
    const L = buf.getChannelData(0);
    const R = buf.getChannelData(1);
    const frames = o.frames;
    const env = new Float32Array(nfft);
    for (let i = 0; i < nfft; i++) env[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (nfft - 1)));
    // A, F, C, D#, B are what the reference ranks first. The raw transcription
    // comes out a little short on A and D# and long on G and F#.
    const tilt = [0.9, 0.75, 0.85, 1.5, 0.85, 0.95, 0.62, 0.68, 0.85, 1.6, 0.8, 0.95];
    for (let fi = 0; fi < frames.length; fi++) {
      const { w, e } = frames[fi];
      if (!e) continue;
      let sum = 0;
      for (let k = 0; k < 12; k++) sum += w[k];
      if (sum < 1) continue;
      const base = fi * hop;
      for (let k = 0; k < 12; k++) {
        if (w[k] < 0.02 * sum) continue;
        const amp = o.gain * e * Math.sqrt((w[k] * tilt[k]) / sum);
        const dph = (2 * Math.PI * 261.6256 * 2 ** (k / 12)) / SAMPLE_RATE;
        let ph = dph * (s0 + base);
        // Alternate classes lean left and right. The mono sum is unchanged,
        // so the chroma is unchanged, and the two ears stop matching.
        // The two weights add to 2, so the mono downmix stays at the
        // same level as a centered sine. The difference is the width.
        const l = k % 2 === 0 ? 1.28 : 0.72;
        const r = 2 - l;
        for (let i = 0; i < nfft; i++) {
          const s = amp * Math.sin(ph) * env[i];
          L[base + i] += s * l;
          R[base + i] += s * r;
          ph += dph;
        }
      }
    }
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.connect(buses.harm);
    src.start(T(t));
    src.endTime = T(t) + buf.duration + 0.05;
    src.stop(src.endTime);
    sources.push(src);
  }

  function dispose() {
    for (const s of sources) {
      try {
        s.stop();
      } catch (e) {
        /* already stopped */
      }
    }
    sources = [];
    try {
      makeup.disconnect();
    } catch (e) {
      /* context closed */
    }
  }

  /** A 25 ms stick on the beat. Centred at 6.8 kHz so the 8–12 kHz
   *  bite matches the reference and the 4–8 kHz bite stays. { gain } */
  function pick(t, o) {
    if (!live(t, 0.03)) return;
    const n = noiseSource(t, 0.03, 'white');
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 6800;
    bp.Q.value = 1.3;
    const g = ctx.createGain();
    g.gain.value = 0;
    ramp(g.gain, t, [[0, 0], [0.004, o.gain], [0.012, o.gain * 0.4], [0.024, 0]]);
    n.connect(bp).connect(g);
    output(g, { bus: 'music', pan: 0.2 });
  }

  return { ctx, noise, tone, bell, pluck, reed, strings, warmBass, horn, voice, growl, pulses, sample, harmony, pick, setWindow, dispose, makeup, from, startAt };
}
