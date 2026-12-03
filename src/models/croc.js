// The giant crocodile. Head toward +Z, origin on the water surface under the middle of the body;
// roughly 10 long (tail 4.5), 3.3 wide across the legs, back about 1.5 above the water.
import * as THREE from 'three';
import { mat, mesh } from '../core/mat.js';
import { clamp, lerp, mulberry32 } from '../core/util.js';
import { addOutlines } from '../core/outline.js';
import { characterShading } from '../core/charshade.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;
const INK = new THREE.Color(0x2a2014);
const FLASH_GLOW = new THREE.Color('#e8f6ff');
const FLASH_EDGE = new THREE.Color('#8fd6f2');

const COL = {
  crevice: '#6a6646',
  scaleLight: '#c6bd98',
  side: '#8a835f',
  band: '#979075',
  belly: '#b2a294',
  spike: '#8e8370',
  leg: '#857a69',
  eye: '#beb978',
  tooth: '#efdfc6',
  claw: '#e3cfb2',
  mouth: '#ac8a76',
  tongue: '#a34c62',
  throat: '#45141f',
  dark: '#1c1812',
};

const UV_LEN = 2.6;
const BUMP = 4;

function skinTexture(band = true, seed = 77, cells = true) {
  // u runs around the body (~6.3 units), v along it (UV_LEN units): scales are drawn tall so
  // they come out roughly round on the model.
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const rnd = mulberry32(seed);
  x.fillStyle = COL.crevice;
  x.fillRect(0, 0, S, S);
  // height field for the bump map: every scute a dome, the spine plates the tallest (ref f=15-60)
  const hc = document.createElement('canvas');
  hc.width = hc.height = S;
  const hx = hc.getContext('2d');
  hx.fillStyle = '#000';
  hx.fillRect(0, 0, S, S);
  const dome = (X, Y, w, h, peak) => {
    const g = hx.createRadialGradient(X + w / 2, Y + h * 0.45, 0, X + w / 2, Y + h / 2, Math.max(w, h) * 0.55);
    const v = Math.round(255 * peak);
    g.addColorStop(0, `rgb(${v},${v},${v})`);
    g.addColorStop(0.55, `rgb(${Math.round(v * 0.75)},${Math.round(v * 0.75)},${Math.round(v * 0.75)})`);
    g.addColorStop(1, '#000');
    hx.fillStyle = g;
    hx.beginPath();
    hx.roundRect(X, Y, w, h, Math.min(w, h) * 0.4);
    hx.fill();
  };
  const cols = 10;
  const rows = 6;
  const cw = S / cols;
  const ch = S / rows;
  const base = new THREE.Color(COL.side);
  const belly = new THREE.Color(COL.belly);
  const tip = new THREE.Color(COL.scaleLight);
  const moss = new THREE.Color('#798558');
  if (!cells) {
    x.fillStyle = COL.leg;
    x.fillRect(0, 0, S, S);
  }
  // flat rectangular scutes in an aligned grid; flank rows (near the belly) get smaller and
  // staggered like the reference's side scales
  for (let r = 0; cells && r < rows * 2; r++) {
    for (let k = 0; k < cols; k++) {
      const u = (k + 0.5) / cols;
      const fromSpine = Math.abs(u - 0.5) * 2;
      if (band && fromSpine < 0.16) continue;
      const flank = fromSpine > 0.62;
      if (!flank && r % 2) continue;
      const col = base.clone().lerp(belly, clamp((fromSpine - 0.55) / 0.4) * 0.9);
      col.multiplyScalar(0.9 + rnd() * 0.16);
      if (rnd() < 0.25) col.lerp(tip, 0.25);
      const hh = flank ? ch / 2 : ch;
      // cobbled, not gridded: every other row staggered, each scute jittered in place and size
      const stag = flank ? r % 2 : (r / 2) % 2;
      const jit = rnd();
      const px = u * S + (stag ? cw * 0.5 : 0) + (jit - 0.5) * cw * 0.2;
      const py = (flank ? (r + 0.5) * hh : (r / 2 + 0.5) * ch) + (rnd() - 0.5) * hh * 0.16;
      const sz = 0.86 + jit * 0.24;
      const w = cw * 0.84 * sz;
      const h = hh * 0.82 * sz;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          const X = px + ox - w / 2;
          const Y = py + oy - h / 2;
          x.fillStyle = `#${col.clone().multiplyScalar(0.84).lerp(moss, 0.25).getHexString()}`;
          x.beginPath();
          x.roundRect(X, Y, w, h, Math.min(w, h) * 0.38);
          x.fill();
          // soft domed scute (ref f=30-60): lit crown fading into the crevice, no hard rim
          const g = x.createRadialGradient(X + w * 0.42, Y + h * 0.36, 1, X + w / 2, Y + h / 2, Math.max(w, h) * 0.62);
          g.addColorStop(0, `#${col.clone().lerp(tip, 0.3).getHexString()}`);
          g.addColorStop(0.6, `#${col.getHexString()}`);
          g.addColorStop(1, `#${col.clone().multiplyScalar(0.86).lerp(moss, 0.2).getHexString()}`);
          x.fillStyle = g;
          x.beginPath();
          x.roundRect(X + 1, Y + 1, w - 2.5, h - 3.5, Math.min(w, h) * 0.34);
          x.fill();
          dome(X, Y, w, h, flank ? 0.6 : 0.8);
        }
      }
    }
  }
  if (band) {
    // spine: two rows of large oblong plates with a lighter green cast
    const b0 = S * 0.42;
    const b1 = S * 0.58;
    const pr = 6;
    const pc = 4;
    const pw = (b1 - b0) / pc;
    const ph = S / pr;
    for (let r = 0; r < pr; r++) {
      for (let k = 0; k < pc; k++) {
        const col = new THREE.Color(COL.band).multiplyScalar(0.88 + rnd() * 0.2);
        if (rnd() < 0.35) col.lerp(new THREE.Color('#a8b284'), 0.4);
        const px = b0 + (k + 0.5) * pw;
        const py = (r + 0.5 + (k % 2) * 0.25) * ph;
        for (const oy of [-S, 0, S]) {
          const g = x.createLinearGradient(px - pw / 2, py + oy - ph / 2, px + pw / 2, py + oy + ph / 2);
          g.addColorStop(0, `#${col.clone().lerp(new THREE.Color(COL.scaleLight), 0.4).getHexString()}`);
          g.addColorStop(1, `#${col.clone().multiplyScalar(0.75).getHexString()}`);
          x.fillStyle = g;
          x.beginPath();
          x.roundRect(px - pw * 0.44, py + oy - ph * 0.42, pw * 0.88, ph * 0.84, 6);
          x.fill();
          dome(px - pw * 0.44, py + oy - ph * 0.42, pw * 0.88, ph * 0.84, 1);
        }
      }
    }
  }
  // ref sheet 03: the cells melt into one hide; soften every edge so no tile grid reads at f=25-60
  x.filter = 'blur(2.5px)';
  x.drawImage(c, 0, 0);
  x.filter = 'none';
  // soft mottling on top
  for (let i = 0; i < 90; i++) {
    x.fillStyle = rnd() < 0.5 ? 'rgba(60,52,30,0.14)' : 'rgba(190,180,130,0.1)';
    x.beginPath();
    x.ellipse(rnd() * S, rnd() * S, 10 + rnd() * 30, 20 + rnd() * 60, 0, 0, TAU);
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  if (cells) {
    const bump = new THREE.CanvasTexture(hc);
    bump.wrapS = bump.wrapT = THREE.RepeatWrapping;
    tex.userData.bump = bump;
  }
  return tex;
}

/**
 * Tube through elliptical cross-sections, ordered by increasing z.
 * Section: { z, y, rx, top, bot } (half width, height above and below the centre line).
 * u runs around the body with 0.5 on the spine; v follows world length (zOff + z) / UV_LEN.
 */
function loft(sections, { n = 16, zOff = 0, sq = 0.82 } = {}) {
  const pos = [];
  const uv = [];
  const idx = [];
  const m = sections.length;
  for (let i = 0; i < m; i++) {
    const s = sections[i];
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * TAU;
      const sx = Math.sin(a);
      const cy = -Math.cos(a);
      const px = Math.sign(sx) * Math.abs(sx) ** sq * s.rx;
      const py = s.y + Math.sign(cy) * Math.abs(cy) ** sq * (cy > 0 ? s.top : s.bot);
      pos.push(px, py, s.z);
      uv.push(k / n, (zOff + s.z) / UV_LEN);
    }
  }
  for (let i = 0; i < m - 1; i++) {
    for (let k = 0; k < n; k++) {
      const a = i * (n + 1) + k;
      const b = a + 1;
      const c = a + n + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const cap = (i, flip) => {
    const s = sections[i];
    const ci = pos.length / 3;
    pos.push(0, s.y + (s.top - s.bot) / 2, s.z);
    uv.push(0.5, (zOff + s.z) / UV_LEN);
    for (let k = 0; k < n; k++) {
      const a = i * (n + 1) + k;
      if (flip) idx.push(ci, a + 1, a);
      else idx.push(ci, a, a + 1);
    }
  };
  cap(0, true);
  cap(m - 1, false);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function sampleSection(sections, z) {
  if (z <= sections[0].z) return sections[0];
  for (let i = 1; i < sections.length; i++) {
    if (z <= sections[i].z) {
      const a = sections[i - 1];
      const b = sections[i];
      const f = (z - a.z) / (b.z - a.z);
      return { z, y: lerp(a.y, b.y, f), rx: lerp(a.rx, b.rx, f), top: lerp(a.top, b.top, f), bot: lerp(a.bot, b.bot, f) };
    }
  }
  return sections[sections.length - 1];
}

/** Point on the upper surface of a section at angle `ang` from the spine (+ = toward +X). */
function surfacePoint(s, ang, sq = 0.82) {
  const sx = Math.sin(ang);
  const cy = Math.cos(ang);
  return [Math.sign(sx) * Math.abs(sx) ** sq * s.rx, s.y + cy ** sq * s.top];
}

const sec = (z, y, rx, top, bot) => ({ z, y, rx, top, bot });

const TORSO = [
  sec(-2.1, 0.08, 0.475, 0.62, 0.45),
  sec(-1.8, 0.1, 0.704, 0.9, 0.62),
  sec(-1.15, 0.1, 0.88, 1.2, 0.82),
  sec(-0.3, 0.1, 0.942, 1.32, 0.9),
  sec(0.6, 0.1, 0.915, 1.28, 0.88),
  sec(1.3, 0.12, 0.827, 1.1, 0.76),
  sec(1.85, 0.16, 0.704, 0.9, 0.6),
  sec(2.25, 0.2, 0.546, 0.64, 0.45),
];

const SKULL = [
  sec(-0.5, 0.05, 0.76, 0.7, 0.4),
  sec(-0.05, 0, 0.86, 0.74, 0.1),
  sec(0.45, 0, 0.84, 0.66, 0.06),
  sec(0.85, 0, 0.7, 0.46, 0.05),
  sec(1.4, 0, 0.58, 0.36, 0.05),
  sec(1.85, 0, 0.57, 0.38, 0.05),
  sec(2.1, 0, 0.47, 0.32, 0.05),
  sec(2.25, 0, 0.25, 0.17, 0.03),
];

const JAW = [
  sec(-0.45, -0.1, 0.72, 0.2, 0.44),
  sec(0.1, -0.07, 0.79, 0.05, 0.44),
  sec(0.6, -0.07, 0.7, 0.05, 0.38),
  sec(1.2, -0.07, 0.55, 0.05, 0.28),
  sec(1.8, -0.07, 0.5, 0.05, 0.24),
  sec(2.02, -0.07, 0.41, 0.05, 0.2),
  sec(2.15, -0.07, 0.21, 0.03, 0.1),
];

const TAIL_SEGS = 9;
const TAIL_LEN = 5.6;
const TAIL_Z = -1.82;
const HIP = new THREE.Vector3(0, 0, -1.5);

function tailSection(s, z) {
  const e = clamp(s);
  return sec(z, lerp(0.1, -0.02, e), lerp(0.8, 0.05, e ** 0.9), lerp(0.88, 0.09, e ** 0.8), lerp(0.6, 0.06, e ** 0.9));
}

export function makeCroc() {
  const croc = new THREE.Group();
  const mats = [];
  const M = (color, opts = {}) => {
    const m = mat(color, { unique: true, ...opts });
    m.userData.base = m.color.clone();
    mats.push(m);
    return m;
  };
  const hide = (tex) => M('#e6e6e6', { map: tex, bumpMap: tex.userData.bump, bumpScale: BUMP });
  const skin = hide(skinTexture());
  const skinPlain = hide(skinTexture(false));
  const spikeMat = M(COL.spike);
  // dorsal bosses a shade under the hide's olive-taupe (ref f=45-56), not the darker leg brown
  const spikeSkin = M('#8d7d67');
  const legMat = M(COL.leg);
  const legSkin = M('#ffffff', { map: skinTexture(false, 91, false) });
  const eyeMat = M(COL.eye, { emissive: '#2a2810' });
  const socketMat = M('#9e9276');
  const darkMat = M(COL.dark);
  const toothMat = M(COL.tooth);
  const clawMat = M(COL.claw);
  const mouthMat = M(COL.mouth);
  const tongueMat = M(COL.tongue);
  const throatMat = M(COL.throat);

  const add = (parent, geo, m, opts) => {
    const o = mesh(geo, m, opts);
    parent.add(o);
    return o;
  };
  const grp = (parent, x = 0, y = 0, z = 0) => {
    const g = new THREE.Group();
    g.position.set(x, y, z);
    parent.add(g);
    return g;
  };

  const spikeGeo = new THREE.LatheGeometry(
    [
      [0.52, 0],
      [0.46, 0.2],
      [0.32, 0.45],
      [0.2, 0.66],
      [0.08, 0.8],
      [0, 0.83],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    4,
    Math.PI / 4
  );
  spikeGeo.translate(0, -0.1, 0);
  {
    const p = spikeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.3 * Math.max(0, p.getY(i)) ** 1.5);
    spikeGeo.computeVertexNormals();
  }
  const bossGeo = new THREE.LatheGeometry(
    [
      [0.52, 0],
      [0.52, 0.15],
      [0.47, 0.35],
      [0.38, 0.52],
      [0.25, 0.66],
      [0.1, 0.75],
      [0, 0.77],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    14
  );
  bossGeo.translate(0, -0.1, 0);
  {
    const p = bossGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.18 * Math.max(0, p.getY(i)) ** 1.5);
    bossGeo.computeVertexNormals();
  }
  // pillow-shaped scute: a sphere pushed toward a box so it reads as a rounded oblong plate
  const bumpGeo = new THREE.SphereGeometry(1, 12, 8);
  {
    const p = bumpGeo.attributes.position;
    const f = (v) => Math.sign(v) * Math.abs(v) ** 0.55;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, f(p.getX(i)), f(p.getY(i)), f(p.getZ(i)));
    bumpGeo.computeVertexNormals();
  }
  const toothGeo = new THREE.ConeGeometry(0.5, 1, 5, 1, true);
  const ballGeo = new THREE.SphereGeometry(1, 14, 10);
  const smallGeo = new THREE.SphereGeometry(1, 9, 6);

  const sway = grp(croc);
  const front = grp(sway, HIP.x, HIP.y, HIP.z);
  const inFront = (x, y, z) => [x - HIP.x, y - HIP.y, z - HIP.z];

  // torso
  const torsoGeo = loft(TORSO, { n: 18 });
  add(front, torsoGeo, skin, { pos: inFront(0, 0, 0) });
  const spikeZ = [1.6, 0.98, 0.3, -0.42, -1.12];
  spikeZ.forEach((z, i) => {
    const s = sampleSection(TORSO, z);
    const size = [0.6, 0.85, 0.95, 0.88, 0.78][i];
    for (const side of [1, -1]) {
      const ang = side * 0.7;
      const [x, y] = surfacePoint(s, ang);
      // smooth blunt bosses, oval from above, no ink (ref f=45 profile, f=56 ~42x67 px from above)
      add(front, bossGeo, spikeSkin, {
        pos: inFront(x * 0.95, y - 0.1, z),
        rot: [0, 0, -side * 0.38],
        scale: [0.58 * size, 0.78 * size, 0.95 * size],
      }).userData.boss = true;
    }
  });

  // legs: thigh blob half out of the water, shin and clawed foot below it
  const legs = [];
  const legDefs = [
    [1, 0.82, 0.98],
    [-1, 0.82, 0.98],
    [1, -1.08, 1.0],
    [-1, -1.08, 1.0],
  ];
  legDefs.forEach(([side, z, x], i) => {
    const leg = grp(front, ...inFront(side * x, 0.0, z));
    const hind = i > 1;
    add(leg, ballGeo, legSkin, { pos: [side * 0.02, 0.1, 0], rot: [0, HALF_PI - side * (hind ? 0 : 0.5), 0], scale: hind ? [0.98, 0.88, 0.74] : [0.72, 0.72, 0.6] });
    add(leg, smallGeo, legSkin, { pos: [side * 0.34, -0.42, 0.3], scale: [0.36, 0.52, 0.42], rot: [0.5, 0, side * 0.2] });
    const foot = grp(leg, side * 0.36, -0.82, 0.62);
    add(foot, smallGeo, legMat, { scale: [0.36, 0.17, 0.42] });
    for (let c = -1; c <= 1; c++) {
      add(foot, toothGeo, clawMat, { pos: [c * 0.2, -0.02, 0.42 - Math.abs(c) * 0.06], rot: [HALF_PI + 0.15, 0, -c * 0.25], scale: [0.24, 0.4, 0.24] });
      add(foot, smallGeo, legMat, { pos: [c * 0.2, 0.02, 0.26 - Math.abs(c) * 0.05], scale: [0.12, 0.11, 0.2] });
    }
    legs.push(leg);
  });

  // head
  const head = grp(front, ...inFront(0, 0.4, 2.0));
  const skull = grp(head, 0, 0, 0.05);
  const jaw = grp(head, 0, 0, 0.05);
  skull.scale.z = jaw.scale.z = 0.86;
  head.scale.set(0.76, 0.84, 0.94);
  add(skull, loft(SKULL, { n: 16, zOff: 1.95 }), skinPlain);
  add(jaw, loft(JAW, { n: 16, zOff: 1.95 }), skinPlain);
  for (let r = 0; r < 4; r++) {
    for (let k = -1.5; k <= 1.5; k++) {
      const z = -0.25 + r * 0.27;
      const sct = sampleSection(SKULL, z);
      const [x, y] = surfacePoint(sct, k * 0.24);
      add(skull, bumpGeo, spikeMat, { pos: [x, y - 0.04, z], rot: [0, 0, -k * 0.24], scale: [0.11, 0.035, 0.115] });
    }
  }
  const lens = (sections, y, up) =>
    loft(
      sections.filter((s) => s.z > 0).map((s) => sec(s.z * 0.97, y, s.rx * 0.84, up ? 0.02 : 0.05, up ? 0.05 : 0.02)),
      { n: 12, sq: 1 }
    );
  add(skull, lens(SKULL, -0.04, false), mouthMat);
  add(jaw, lens(JAW, -0.03, true), mouthMat);
  add(jaw, ballGeo, tongueMat, { pos: [0, 0.0, 0.95], scale: [0.3, 0.09, 0.7] });
  add(head, smallGeo, throatMat, { pos: [0, -0.06, 0.2], scale: [0.5, 0.3, 0.3] });

  for (const side of [1, -1]) {
    const eye = grp(skull, side * 0.6, 0.56, 0.5);
    // ref sheet 03: big bulging yellow-olive eye with a slit pupil under a raised fleshy brow, no eyelid pill
    add(eye, smallGeo, eyeMat, { scale: 0.24 });
    add(eye, new THREE.BoxGeometry(0.04, 0.27, 0.08), darkMat, { pos: [side * 0.14, 0.04, 0.1], rot: [0, side * 0.7, 0], cast: false });
    // brow and nostril bulbs stay inked-free so the eye and snout read as one smooth hide from above (ref f=24)
    add(skull, ballGeo, socketMat, { pos: [side * 0.47, 0.66, 0.3], rot: [0.1, side * 0.35, -side * 0.2], scale: [0.15, 0.08, 0.24] }).userData.boss = true;
    add(skull, smallGeo, legMat, { pos: [side * 0.24, 0.33, 1.98], scale: [0.12, 0.08, 0.15] }).userData.boss = true;
    add(skull, smallGeo, darkMat, { pos: [side * 0.25, 0.39, 2.05], scale: [0.055, 0.035, 0.065], cast: false });
    // the ref shows a few big ivory fangs rather than a row of small ones
    for (let i = 0; i < 4; i++) {
      const z = 0.66 + i * 0.46;
      const sk = sampleSection(SKULL, z);
      const big = [1.0, 1.5, 1.1, 1.35][i];
      add(skull, toothGeo, toothMat, { pos: [side * sk.rx * 0.9, -0.13, z], rot: [Math.PI, 0, 0], scale: [0.17 * big, 0.32 * big, 0.17 * big] });
    }
    for (let i = 0; i < 3; i++) {
      const z = 0.86 + i * 0.48;
      const sj = sampleSection(JAW, z);
      const big = [1.15, 1.4, 1.2][i];
      add(jaw, toothGeo, toothMat, { pos: [side * sj.rx * 0.84, 0.07, z], scale: [0.16 * big, 0.3 * big, 0.16 * big] });
    }
    add(skull, toothGeo, toothMat, { pos: [side * 0.17, -0.13, 2.13], rot: [Math.PI, 0, 0], scale: [0.15, 0.28, 0.15] });
    add(jaw, toothGeo, toothMat, { pos: [side * 0.14, 0.06, 2.03], scale: [0.14, 0.24, 0.14] });
  }

  // tail: chain of rigid, slightly overlapping segments
  const tail = [];
  const L = TAIL_LEN / TAIL_SEGS;
  let parent = sway;
  for (let i = 0; i < TAIL_SEGS; i++) {
    const seg = grp(parent, 0, 0, i === 0 ? TAIL_Z : -L);
    const s0 = i / TAIL_SEGS;
    const s1 = (i + 1) / TAIL_SEGS;
    const sections =
      i === TAIL_SEGS - 1
        ? [tailSection(1.02, -L - 0.05), tailSection(s1 - 0.03, -L + 0.12), tailSection(s0, 0), tailSection(s0 - 0.03, 0.16)]
        : [tailSection(s1, -L), tailSection(s0, 0), tailSection(s0 - 0.03, i === 0 ? 0.45 : 0.16)];
    add(seg, loft(sections, { n: 14, zOff: TAIL_Z - i * L }), skin);
    const sm = tailSection((s0 + s1) / 2, -L / 2);
    const size = lerp(0.82, 0.22, s0 ** 0.8);
    if (i < 7) {
      for (const side of [1, -1]) {
        const [x, y] = surfacePoint(sm, side * lerp(0.66, 0.4, s0));
        add(seg, spikeGeo, spikeSkin, { pos: [x, y - 0.05, -L / 2], rot: [0, 0, -side * 0.34], scale: [0.4 * size, 0.55 * size, 0.8 * size] });
      }
    } else {
      add(seg, spikeGeo, spikeSkin, { pos: [0, sm.y + sm.top - 0.04, -L / 2], scale: [0.36 * size, 0.6 * size, 0.7 * size] });
    }
    tail.push(seg);
    parent = seg;
  }

  const white = new THREE.Color('#ffffff');
  croc.userData.materials = mats;
  croc.userData.parts = { sway, front, head, skull, jaw, legs, tail };
  croc.userData.pose = (p = {}) => {
    const time = p.time || 0;
    const bend = clamp(p.tail || 0, -1, 1);
    const open = clamp(p.jaw || 0);
    const rear = clamp(p.rear || 0);
    const flash = clamp(p.flash || 0);
    const swim = clamp(p.swim || 0);

    const sw = time * 4.2;
    sway.position.set(Math.sin(sw + 1.2) * 0.06 * swim, Math.sin(time * 1.1) * 0.03, 0);
    sway.rotation.set(0, Math.sin(sw + 0.6) * 0.045 * swim, Math.sin(sw) * 0.03 * swim);

    front.position.set(HIP.x, HIP.y + rear * 0.5, HIP.z + rear * 0.3);
    front.rotation.set(-rear * 0.58, 0, 0);
    head.rotation.set(-rear * 0.1 - open * 0.3 * (1 - rear), -Math.sin(sw + 0.6) * 0.06 * swim, 0);
    skull.rotation.set(-open * 0.56, 0, 0);
    jaw.rotation.set(open * lerp(0.36, 0.56, rear), 0, 0);

    for (let i = 0; i < 4; i++) {
      const paddle = Math.sin(sw + (i % 2 ? Math.PI : 0) + (i > 1 ? 1.5 : 0)) * 0.4 * swim;
      legs[i].rotation.set(paddle - (i < 2 ? rear * 0.55 : 0), 0, 0);
    }

    for (let i = 0; i < TAIL_SEGS; i++) {
      const w = 0.6 + 0.8 * (i / (TAIL_SEGS - 1));
      const yaw = bend * ((80 * Math.PI) / 180 / TAIL_SEGS) * w;
      const idle = Math.sin(time * 1.3 - i * 0.45) * 0.03 * (0.4 + i / TAIL_SEGS);
      const wave = Math.sin(sw - i * 0.7) * 0.13 * swim;
      // The reference tail tip is under the water through the opening. A downward
      // pitch on the outer segments sinks it; the slap (no sink) still clears the surface.
      const sink = (p.sink || 0) * (i / (TAIL_SEGS - 1));
      tail[i].rotation.set((i === 0 ? rear * 0.12 : 0) - sink, -(yaw + idle + wave), 0);
    }

    // the ref's hit flash is a neutral white body with a pale cyan edge instead of ink (f=395: body median 224,224,224)
    const fk = Math.min(1, flash * 1.6);
    const ghost = clamp(p.ghost ?? 1);
    for (const m of mats) {
      m.color.copy(m.userData.base).lerp(white, fk);
      if (ghost < 0.98) m.color.lerp(FLASH_GLOW, 0.45);
      m.emissive.copy(FLASH_GLOW).multiplyScalar(flash * (m.map ? 0.95 : 0.55));
      m.opacity = ghost;
      m.transparent = ghost < 0.98;
      m.depthWrite = ghost > 0.98;
    }
    for (const d of depthTwins) d.visible = ghost < 0.98;
    for (const h of hullMats) h.color.copy(INK).lerp(FLASH_EDGE, fk);
  };
  // ink only on the silhouette: no dark rings round bosses, plates and fangs
  croc.traverse((o) => {
    if (o.isMesh && (o.geometry === bumpGeo || o.geometry === toothGeo || o.userData.boss)) o.userData.noOutline = true;
  });
  characterShading(croc, { shadow: 0.82, ao: 0.86, rim: 0.14, metal: (m) => m === skin || m === skinPlain, metalSpec: 0.35, metalGloss: 40 });
  addOutlines(croc, { color: INK.getHex(), scale: 1.1 });
  const hullMats = new Set();
  croc.traverse((o) => {
    if (o.userData.isHull) hullMats.add(o.material);
  });
  // the translucent ghost (ref f=395) reads as one frosted silhouette: a depth-only twin of every
  // body mesh fills the depth buffer first, so only the front-most surface blends and inner plates stay hidden
  const depthOnly = new THREE.MeshBasicMaterial({ colorWrite: false });
  const depthTwins = [];
  const bodyMeshes = [];
  croc.traverse((o) => {
    if (o.isMesh && !o.userData.isHull && mats.includes(o.material)) bodyMeshes.push(o);
  });
  for (const o of bodyMeshes) {
    const d = new THREE.Mesh(o.geometry, depthOnly);
    d.userData.noOutline = true;
    d.visible = false;
    o.add(d);
    depthTwins.push(d);
  }
  croc.userData.pose({});
  return croc;
}

const demo = (fn) => () => {
  const object = makeCroc();
  return { object, update: (t) => object.userData.pose(fn(t)) };
};

export const demos = {
  croc: demo((t) => ({ time: t })),
  crocSwim: demo((t) => ({ time: t, swim: 1 })),
  crocTail: demo((t) => ({ time: 0, tail: clamp(t - 1, -1, 1) })),
  crocBite: demo((t) => ({ time: 0, jaw: clamp(t) })),
  crocRear: demo((t) => ({ time: 0, rear: clamp(t), jaw: clamp(t) })),
  crocFlash: demo((t) => ({ time: 0, flash: clamp(t) })),
};
