export const FPS = 30;
export const W = 1280;
export const H = 720;
export const DURATION = 53.5;

export const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x);
export const lerp = (a, b, t) => a + (b - a) * t;
export const invLerp = (a, b, x) => (b === a ? (x >= b ? 1 : 0) : clamp((x - a) / (b - a)));
/** Progress of t inside [a, b], clamped to 0..1. */
export const seg = (t, a, b) => invLerp(a, b, t);
export const smooth = (x) => {
  x = clamp(x);
  return x * x * (3 - 2 * x);
};
export const smoother = (x) => {
  x = clamp(x);
  return x * x * x * (x * (x * 6 - 15) + 10);
};
export const easeIn = (x) => clamp(x) ** 2;
export const easeOut = (x) => 1 - (1 - clamp(x)) ** 2;
export const easeOutCubic = (x) => 1 - (1 - clamp(x)) ** 3;
export const easeInCubic = (x) => clamp(x) ** 3;
export const easeInOut = (x) => {
  x = clamp(x);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
};
export const easeOutBack = (x, s = 1.70158) => {
  x = clamp(x);
  return 1 + (s + 1) * (x - 1) ** 3 + s * (x - 1) ** 2;
};
export const easeOutElastic = (x) => {
  x = clamp(x);
  if (x === 0 || x === 1) return x;
  return 2 ** (-10 * x) * Math.sin((x * 10 - 0.75) * ((2 * Math.PI) / 3)) + 1;
};
/** 0 → 1 → 0 bump over [a, b]. */
export const bump = (t, a, b) => {
  const x = seg(t, a, b);
  return Math.sin(x * Math.PI);
};
/** Pop-in scale: overshoots then settles. dur in seconds. */
export const pop = (t, t0, dur = 0.25) => (t < t0 ? 0 : easeOutBack(seg(t, t0, t0 + dur)));

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash noise in 0..1 for an integer (or pair). */
export function hash(n, m = 0) {
  const s = Math.sin(n * 127.1 + m * 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

/**
 * Keyframe interpolation. keys = [[t, value, ease?], ...] sorted by t.
 * value may be a number or an array of numbers. The ease of a key applies
 * to the span that ends at that key.
 */
export function kf(t, keys) {
  const n = keys.length;
  if (t <= keys[0][0]) return keys[0][1];
  if (t >= keys[n - 1][0]) return keys[n - 1][1];
  let i = 1;
  while (keys[i][0] < t) i++;
  const a = keys[i - 1];
  const b = keys[i];
  let x = (t - a[0]) / (b[0] - a[0]);
  const e = b[2];
  if (typeof e === 'function') x = e(x);
  else if (e !== 'linear') x = smooth(x);
  if (Array.isArray(a[1])) return a[1].map((v, k) => v + (b[1][k] - v) * x);
  return a[1] + (b[1] - a[1]) * x;
}

/** Step keyframes: returns the value of the last key with time <= t. */
export function stepKf(t, keys) {
  let v = keys[0][1];
  for (let i = 0; i < keys.length; i++) {
    if (keys[i][0] <= t) v = keys[i][1];
    else break;
  }
  return v;
}

/** Point on a polyline at arc-length fraction u (0..1). pts = [[x,z],...]. */
export function polyAt(pts, u) {
  const n = pts.length;
  if (n === 1) return { x: pts[0][0], z: pts[0][1], ang: 0 };
  let total = 0;
  const lens = [];
  for (let i = 1; i < n; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    lens.push(l);
    total += l;
  }
  let d = clamp(u) * total;
  for (let i = 0; i < lens.length; i++) {
    if (d <= lens[i] || i === lens.length - 1) {
      const f = lens[i] > 0 ? clamp(d / lens[i]) : 0;
      const dx = pts[i + 1][0] - pts[i][0];
      const dz = pts[i + 1][1] - pts[i][1];
      return { x: pts[i][0] + dx * f, z: pts[i][1] + dz * f, ang: Math.atan2(dx, dz) };
    }
    d -= lens[i];
  }
  return { x: pts[n - 1][0], z: pts[n - 1][1], ang: 0 };
}

export const frameOf = (t) => Math.round(t * FPS);
export const timeOf = (f) => f / FPS;
