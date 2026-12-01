// World layout of the gameplay segment. Units are world units (one fence post is 0.52 wide),
// +X is screen right, +Z is toward the camera. All times are reference frames (30 fps).

export const SPACING = 0.56;
export const NEVER = 1e9;

export const RING = { cx: -0.85, cz: -1.45, rx: 9.05, rz: 9.55 };
export const CAMP = { cx: 32.2, cz: -22.6, r: 9.9 };

export const ringPoint = (deg, k = 1) => {
  const a = (deg * Math.PI) / 180;
  return [RING.cx + RING.rx * k * Math.cos(a), RING.cz + RING.rz * k * Math.sin(a)];
};
export const ringAngle = (x, z) =>
  (Math.atan2((z - RING.cz) / RING.rz, (x - RING.cx) / RING.rx) * 180) / Math.PI;

/** Polyline helper: cumulative length, point at arc length, arc length of the closest point. */
export function makePath(pts) {
  const len = [0];
  for (let i = 1; i < pts.length; i++) {
    len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = len[len.length - 1];
  function at(s) {
    s = Math.max(0, Math.min(total, s));
    let i = 1;
    while (i < pts.length - 1 && len[i] < s) i++;
    const u = (s - len[i - 1]) / Math.max(1e-6, len[i] - len[i - 1]);
    return [pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * u, pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * u];
  }
  function dir(s) {
    const a = at(s - 0.3);
    const b = at(s + 0.3);
    const d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return [(b[0] - a[0]) / d, (b[1] - a[1]) / d];
  }
  function sOf(x, z) {
    let best = 0;
    let bd = Infinity;
    for (let i = 1; i < pts.length; i++) {
      const ax = pts[i - 1][0];
      const az = pts[i - 1][1];
      const bx = pts[i][0] - ax;
      const bz = pts[i][1] - az;
      const l2 = bx * bx + bz * bz || 1e-9;
      const u = Math.max(0, Math.min(1, ((x - ax) * bx + (z - az) * bz) / l2));
      const d = Math.hypot(x - ax - bx * u, z - az - bz * u);
      if (d < bd) {
        bd = d;
        best = len[i - 1] + Math.sqrt(l2) * u;
      }
    }
    return best;
  }
  return { pts, total, at, dir, sOf };
}

/** Catmull-Rom smoothing so hand-picked corner points become a round fence line. */
export function smoothPath(pts, sub = 6) {
  const out = [];
  const P = (i) => pts[Math.max(0, Math.min(pts.length - 1, i))];
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = P(i - 1);
    const p1 = P(i);
    const p2 = P(i + 1);
    const p3 = P(i + 2);
    for (let k = 0; k < sub; k++) {
      const u = k / sub;
      const u2 = u * u;
      const u3 = u2 * u;
      out.push([0, 1].map((c) =>
        0.5 * (2 * p1[c] + (-p0[c] + p2[c]) * u + (2 * p0[c] - 5 * p1[c] + 4 * p2[c] - p3[c]) * u2 + (-p0[c] + 3 * p1[c] - 3 * p2[c] + p3[c]) * u3)
      ));
    }
  }
  out.push(pts[pts.length - 1].slice());
  return out;
}

/** Arc length along a path as a function of frame, from [frame, x, z] keys (snapped onto the path). */
function hubTrack(path, keys) {
  const k = keys.map(([f, x, z]) => [f, path.sOf(x, z)]);
  for (let i = 1; i < k.length; i++) k[i][1] = Math.max(k[i][1], k[i - 1][1]);
  k[k.length - 1][1] = path.total;
  function sAt(f) {
    if (f <= k[0][0]) return k[0][1];
    for (let i = 1; i < k.length; i++) {
      if (f <= k[i][0]) return k[i - 1][1] + ((k[i][1] - k[i - 1][1]) * (f - k[i - 1][0])) / (k[i][0] - k[i - 1][0]);
    }
    return path.total;
  }
  function frameAt(s) {
    for (let i = 1; i < k.length; i++) {
      if (s <= k[i][1]) {
        const d = k[i][1] - k[i - 1][1];
        return d < 1e-6 ? k[i][0] : k[i - 1][0] + ((s - k[i - 1][1]) / d) * (k[i][0] - k[i - 1][0]);
      }
    }
    return k[k.length - 1][0];
  }
  return { sAt, frameAt, f0: k[0][0], f1: k[k.length - 1][0], s0: k[0][1] };
}

// ---------------------------------------------------------------------------------------------
// Fence lines

// Ring A, as a path that starts where the first shot's fence ends on the right (top right of the
// ring) and runs clockwise on screen: right side, bottom, left side, and finally the top arc that
// the first log bundle lays down.
const RING_A0 = -71.6;
const ringPts = [];
for (let d = 0; d <= 360; d += 1.5) ringPts.push(ringPoint(RING_A0 + d));
export const ringPath = makePath(ringPts);
export const ringS = (x, z) => {
  let d = ringAngle(x, z) - RING_A0;
  while (d < 0) d += 360;
  return ringPath.sOf(...ringPoint(RING_A0 + d));
};

export const lobeBPath = makePath(smoothPath([
  [1.35, -10.95], [2.0, -11.5], [2.8, -12.15], [4.0, -13.3], [5.0, -14.3], [6.0, -15.0], [7.0, -15.5], [8.0, -15.75],
  [9.0, -15.65], [10.0, -15.4], [11.0, -14.9], [12.0, -14.3], [13.0, -13.3], [13.8, -12.3], [14.4, -11.2],
  [14.9, -10.0], [15.2, -8.8], [15.3, -7.5], [15.25, -6.5], [15.0, -5.5], [14.6, -4.6], [14.1, -3.8],
  [13.5, -3.0], [12.8, -2.35], [12.0, -1.8], [11.2, -1.3], [10.3, -0.85], [9.5, -0.6], [8.75, -0.4],
]));

export const lobeCPath = makePath(smoothPath([
  [12.75, -1.75], [12.9, -0.9], [13.1, 0.0], [13.45, 1.2], [13.8, 2.5], [14.05, 3.7], [14.25, 5.0], [14.3, 6.2],
  [14.15, 7.4], [13.85, 8.5], [13.3, 9.5], [12.5, 10.35], [11.5, 10.95], [10.4, 11.4], [9.2, 11.7],
  [8.0, 11.75], [6.8, 11.55], [5.7, 11.1], [4.7, 10.5], [3.95, 9.7], [3.45, 8.7], [3.2, 7.9],
]));

// The raiders' corridor, pushed out from their camp toward lobe B.
export const corrUpPath = makePath([[22.5, -20.0], [22.6, -19.4], [13.75, -13.45]]);
export const corrLowPath = makePath(smoothPath([[25.4, -14.95], [24.2, -14.3], [22.5, -13.2], [20.0, -11.4], [17.5, -9.6], [16.1, -8.55]]));

export const hub1 = {
  // angle along the ring (degrees) and radius factor, keyed by frame
  keys: [[0, 238, 0.9], [46, 242, 0.9], [47, 242, 0.9], [59, 222, 0.9], [214, 222, 0.9], [226, 224, 0.91], [240, 228, 0.93], [282, 236, 0.96], [290, 262, 1], [297, 289, 1]],
  on: 0,
  off: 297,
};
export function hub1At(f) {
  const k = hub1.keys;
  let i = 1;
  while (i < k.length - 1 && k[i][0] < f) i++;
  const u = Math.max(0, Math.min(1, (f - k[i - 1][0]) / (k[i][0] - k[i - 1][0])));
  const deg = k[i - 1][1] + (k[i][1] - k[i - 1][1]) * u;
  const r = k[i - 1][2] + (k[i][2] - k[i - 1][2]) * u;
  return { deg, pos: ringPoint(deg, r) };
}

export const hub2 = hubTrack(lobeBPath, [
  [612, 3.3, -12.4], [617, 4.6, -13.9], [622, 6.6, -15.3], [636, 9.6, -15.5], [646, 13.0, -13.3], [656, 15.1, -9.0], [666, 14.3, -4.1],
  [676, 12.2, -1.95], [683, 8.75, -0.4],
]);
export const hub3 = hubTrack(lobeCPath, [
  [898, 12.75, -1.75], [904, 12.8, -1.5], [910, 13.9, 2.9], [922, 14.25, 6.4], [934, 11.3, 11.05], [946, 8.0, 11.75], [958, 4.3, 10.1],
  [963, 3.2, 7.9],
]);
export const hubUp = hubTrack(corrUpPath, [[1012, 22.6, -19.4], [1022, 19.5, -17.3], [1030, 16.3, -15.15], [1038, 13.75, -13.45]]);
export const hubLow = hubTrack(corrLowPath, [[1012, 25.4, -14.95], [1022, 20.8, -12.0], [1030, 17.9, -9.9], [1040, 16.5, -8.8], [1045, 16.1, -8.55]]);

// Key moments
export const F = {
  ringClosed: 297,
  sandA: 301,
  gapB: 586,
  sandB: 685,
  gapC: 878,
  sandC: 964,
  corridorOpen: 1044,
  sandD: 1046,
};

function resample(path, from = 0, to = path.total) {
  const n = Math.max(1, Math.round((to - from) / SPACING));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    const p = path.at(s);
    out.push({ x: p[0], z: p[1], s });
  }
  return out;
}

function buildPosts() {
  const posts = [];
  const add = (p, o) => posts.push({ x: p.x, z: p.z, on: -1, off: NEVER, band: 0, broken: NEVER, hl: null, ...o });

  // --- ring A
  const sGapB0 = ringS(1.55, -10.9);
  const sGapB1 = ringS(2.95, -10.35);
  const sJoinB = ringS(8.1, -0.4);
  const sJoinC = ringS(3.0, 7.6);
  const hubDeg0 = 216;
  const ring = resample(ringPath, 0, ringPath.total - SPACING);
  for (const p of ring) {
    const deg = RING_A0 + (p.s / ringPath.total) * 360;
    const o = {};
    if (deg > hubDeg0) {
      // laid by the first log bundle: appears once the bundle has passed
      let f = hub1.keys[0][0];
      for (let ff = 214; ff <= hub1.off; ff += 0.5) {
        if (hub1At(ff).deg >= deg + 5.5) break;
        f = ff;
      }
      o.on = deg > 283 ? hub1.off - 1 : f;
      // the villager's first attempt got further before the crocodile knocked the bundle back
      let early = null;
      for (let ff = 0; ff <= 46; ff += 0.5) {
        if (hub1At(ff).deg >= deg + 5.5) {
          early = ff;
          break;
        }
      }
      if (early !== null) {
        let gone = 59;
        for (let ff = 47; ff <= 59; ff += 0.5) {
          if (hub1At(ff).deg < deg + 5.5) {
            gone = ff;
            break;
          }
        }
        add(p, { on: early <= 0 ? -1 : early, off: gone });
      }
    }
    const wrapS = p.s; // 0 .. total, 0 is the top right start
    if (wrapS < 0.2 || wrapS > ringPath.total - 0.2) {
      // seam post stays
    }
    // gap opened for lobe B (these posts sit between x = 1.5 and 2.9 on the top arc)
    const inGapB = p.x > 1.5 && p.x < 3.2 && p.z < -9;
    if (inGapB) o.off = F.gapB;
    else if (p.z < -0.35 && p.x >= 3.2 && p.s < sJoinB + 0.1) o.off = F.sandB;
    else if (p.s >= sJoinB + 0.1 && p.s < sJoinC - 0.2) o.off = F.sandC;
    // bitten posts on the top-left arc
    if (p.z < -9 && deg > 216) {
      if (p.x > -6.6 && p.x <= -4.25) Object.assign(o, { broken: p.x < -5.5 ? 322 : 335, hl: p.x < -5.5 ? [313, 337] : [328, 337] });
      else if (p.x > -4.25 && p.x <= -2.4) Object.assign(o, { broken: 362, hl: [351, 366] });
      else if (p.x > -2.4 && p.x <= -1.15) Object.assign(o, { broken: 402, hl: [391, 404] });
    }
    add(p, o);
  }
  void sGapB0;
  void sGapB1;

  // posts pushed aside when the gap opens: a little hook on the right edge of the gap
  for (const [x, z] of [[3.3, -10.95], [3.6, -11.45], [3.95, -11.9]]) add({ x, z }, { on: 587, off: F.sandB });

  // --- lobe B
  const sNotch0 = lobeBPath.sOf(13.45, -12.8);
  const sNotch1 = lobeBPath.sOf(15.28, -8.2);
  const sGapC0 = lobeBPath.sOf(12.55, -2.15);
  const sGapC1 = lobeBPath.sOf(11.1, -1.25);
  for (const p of resample(lobeBPath, 0.35, lobeBPath.total)) {
    const o = { on: p.s < hub2.s0 - 0.6 ? 611 : hub2.frameAt(Math.min(lobeBPath.total, p.s + 1.25)) };
    if (p.s > sNotch0 && p.s < sNotch1) o.off = F.corridorOpen;
    else if (p.s > sGapC0 && p.s <= sGapC1) o.off = F.gapC;
    else if (p.s > sGapC1) o.off = F.sandC;
    add(p, o);
  }

  // --- lobe C
  for (const p of resample(lobeCPath, 0, lobeCPath.total)) {
    add(p, { on: p.s < hub3.s0 - 0.6 ? 897 : hub3.frameAt(Math.min(lobeCPath.total, p.s + 1.25)) });
  }

  // --- raiders' camp ring (red band), open toward the corridor
  const n = Math.round((2 * Math.PI * CAMP.r) / SPACING);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    const x = CAMP.cx + CAMP.r * Math.cos(a);
    const z = CAMP.cz + CAMP.r * Math.sin(a);
    const deg = (a * 180) / Math.PI;
    const mouth = deg > 132.5 && deg < 164.5;
    add({ x, z }, { band: 1, off: mouth ? 1011 : NEVER });
  }
  // --- corridor walls
  for (const p of resample(corrUpPath, 0, corrUpPath.total)) {
    add(p, { on: p.s < hubUp.s0 + 0.1 ? 1011 : hubUp.frameAt(Math.min(corrUpPath.total, p.s + 1.0)) });
  }
  for (const p of resample(corrLowPath, 0, corrLowPath.total)) {
    add(p, { on: p.s < 0.1 ? 1011 : hubLow.frameAt(Math.min(corrLowPath.total, p.s + 1.0)), band: p.s < 1.2 ? 1 : 0 });
  }
  return posts;
}

export const POSTS = buildPosts();

// Hex-packed bundle of logs ("hub") that the king pushes; logs are consumed as fence is laid.
const HUB_SLOTS = (() => {
  const out = [[0, 0]];
  const d = 0.5;
  for (let ring = 1; ring <= 2; ring++) {
    for (let side = 0; side < 6; side++) {
      for (let k = 0; k < ring; k++) {
        const a0 = (side * Math.PI) / 3;
        const a1 = ((side + 1) * Math.PI) / 3;
        const u = k / ring;
        out.push([
          d * ring * (Math.cos(a0) * (1 - u) + Math.cos(a1) * u),
          d * ring * (Math.sin(a0) * (1 - u) + Math.sin(a1) * u),
        ]);
      }
    }
  }
  return out; // 19 slots, centre first
})();

/** Hubs present at frame f: [{ x, z, count (0..19), grow (0..1), glow (0..1) }] */
export function hubsAt(f) {
  const hubs = [];
  if (f < hub1.off) {
    const h = hub1At(f);
    const left = Math.max(0, Math.min(1, (hub1.off - f) / (hub1.off - 284)));
    hubs.push({ x: h.pos[0], z: h.pos[1], count: f < 284 ? 19 : Math.max(3, Math.round(19 * left)), grow: 1, glow: 0 });
  }
  const moving = [
    [hub2, lobeBPath, 603, 0.9],
    [hub3, lobeCPath, 884, 0.9],
    [hubUp, corrUpPath, 1000, 0.0],
    [hubLow, corrLowPath, 1000, 0.0],
  ];
  for (const [h, path, born, lead] of moving) {
    if (f < born || f >= h.f1) continue;
    const s = h.sAt(f);
    const p = path.at(s + lead * Math.max(0, Math.min(1, (f - h.f0 - 4) / 6)));
    const done = (s - h.s0) / Math.max(1e-6, path.total - h.s0);
    const grow = Math.max(0, Math.min(1, (f - born) / 9));
    hubs.push({
      x: p[0],
      z: p[1],
      count: Math.max(4, Math.round(19 * (1 - 0.55 * done) * grow)),
      grow,
      glow: Math.max(0, 1 - Math.abs(f - (born + 6)) / 7),
    });
  }
  return hubs;
}
export { HUB_SLOTS };

// ---------------------------------------------------------------------------------------------
// Sand regions: outline polygons, shown from a frame on.
function ellipsePoly(cx, cz, rx, rz, n = 96) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2;
    out.push([cx + rx * Math.cos(a), cz + rz * Math.sin(a)]);
  }
  return out;
}
const inset = 0.05;
// The corridor floor follows the two log bundles as the raiders push them toward lobe B.
function corridorSand() {
  const out = [];
  const N = 14;
  const up = (u) => corrUpPath.at(0.6 + (corrUpPath.total - 0.6) * u);
  const low = (u) => corrLowPath.at(corrLowPath.total * u);
  for (let k = 0; k < N; k++) {
    const u0 = k / N;
    const u1 = (k + 1) / N + 0.004;
    const sU = 0.6 + (corrUpPath.total - 0.6) * u1;
    const sL = corrLowPath.total * u1;
    const on = Math.max(hubUp.frameAt(Math.min(corrUpPath.total, sU + 0.8)), hubLow.frameAt(Math.min(corrLowPath.total, sL + 0.8)));
    out.push({ id: `D${k}`, on: k === 0 ? 1011 : on, poly: [up(u0), up(u1), low(u1), low(u0)] });
  }
  out.push({ id: 'D', on: F.sandD, poly: [[13.75, -13.45], [13.2, -13.3], [14.0, -10.5], [15.4, -8.1], [16.1, -8.55]] });
  return out;
}
export const SAND = [
  { id: 'A', on: F.sandA, poly: ellipsePoly(RING.cx, RING.cz, RING.rx - inset, RING.rz - inset) },
  { id: 'B', on: F.sandB, poly: [...lobeBPath.pts, [8.0, -0.6], [6.5, -5.5], [3.5, -9.5], [1.6, -10.6]] },
  { id: 'C', on: F.sandC, poly: [...lobeCPath.pts, [2.6, 7.2], [6.2, 3.5], [7.6, -0.5], [9.5, -0.9], [12.0, -2.0]] },
  ...corridorSand(),
  { id: 'E', on: -1, poly: ellipsePoly(CAMP.cx, CAMP.cz, CAMP.r - inset, CAMP.r - inset) },
];
