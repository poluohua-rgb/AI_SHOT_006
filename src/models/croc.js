// The giant crocodile. Head toward +Z, origin on the water surface under the middle of the body;
// roughly 10 long (tail 4.5), 3.3 wide across the legs, back about 1.5 above the water.
import * as THREE from 'three';
import { mat, mesh } from '../core/mat.js';
import { clamp, lerp, mulberry32 } from '../core/util.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const COL = {
  side: '#7c7753',
  band: '#8d896e',
  bandDark: '#74785a',
  belly: '#b3a383',
  spike: '#8a8362',
  leg: '#78724f',
  eye: '#d9cf45',
  tooth: '#f1e6d6',
  claw: '#e3cfb2',
  mouth: '#823249',
  tongue: '#a34c62',
  throat: '#45141f',
  dark: '#2c2618',
};

const UV_LEN = 2.6;

function skinTexture(band = true) {
  const S = 256;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const rnd = mulberry32(77);
  x.fillStyle = COL.side;
  x.fillRect(0, 0, S, S);
  const belly = x.createLinearGradient(0, 0, S, 0);
  belly.addColorStop(0, COL.belly);
  belly.addColorStop(0.2, 'rgba(185,170,138,0)');
  belly.addColorStop(0.8, 'rgba(185,170,138,0)');
  belly.addColorStop(1, COL.belly);
  x.fillStyle = belly;
  x.fillRect(0, 0, S, S);
  for (let i = 0; i < 520; i++) {
    const u = rnd();
    const px = u * S;
    const py = rnd() * S;
    const light = rnd() < 0.6;
    x.fillStyle = light ? 'rgba(172,160,128,0.4)' : 'rgba(104,92,68,0.3)';
    const r = 2 + rnd() * 3.5;
    for (const oy of [-S, 0, S]) {
      x.beginPath();
      x.ellipse(px, py + oy, r * 0.8, r, 0, 0, TAU);
      x.fill();
    }
  }
  const b0 = S * 0.425;
  const b1 = S * 0.575;
  if (band) {
    x.fillStyle = COL.bandDark;
    x.fillRect(b0, 0, b1 - b0, S);
  }
  const cols = 3;
  const rows = 8;
  const cw = (b1 - b0) / cols;
  const ch = S / rows;
  for (let r = 0; band && r < rows; r++) {
    for (let k = 0; k < cols; k++) {
      const g = 0.9 + rnd() * 0.16;
      const col = new THREE.Color(COL.band).multiplyScalar(g);
      if (rnd() < 0.3) col.lerp(new THREE.Color('#97a06c'), 0.45);
      x.fillStyle = `#${col.getHexString()}`;
      x.beginPath();
      x.roundRect(b0 + k * cw + 2, r * ch + 2.5, cw - 4, ch - 5, 5);
      x.fill();
    }
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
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
  sec(-2.1, 0.08, 0.54, 0.62, 0.45),
  sec(-1.8, 0.1, 0.8, 0.9, 0.62),
  sec(-1.15, 0.1, 1.0, 1.2, 0.82),
  sec(-0.3, 0.1, 1.07, 1.32, 0.9),
  sec(0.6, 0.1, 1.04, 1.28, 0.88),
  sec(1.3, 0.12, 0.94, 1.1, 0.76),
  sec(1.85, 0.16, 0.8, 0.9, 0.6),
  sec(2.25, 0.2, 0.62, 0.64, 0.45),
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
const TAIL_LEN = 4.5;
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
  const skin = M('#ffffff', { map: skinTexture() });
  const skinPlain = M('#ffffff', { map: skinTexture(false) });
  const spikeMat = M(COL.spike);
  const legMat = M(COL.leg);
  const eyeMat = M(COL.eye);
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
      [0.5, 0],
      [0.47, 0.3],
      [0.36, 0.62],
      [0.2, 0.88],
      [0, 1],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    7
  );
  spikeGeo.translate(0, -0.1, 0);
  {
    const p = spikeGeo.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, p.getZ(i) - 0.3 * Math.max(0, p.getY(i)) ** 1.5);
    spikeGeo.computeVertexNormals();
  }
  const bumpGeo = new THREE.SphereGeometry(1, 8, 5);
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
    const size = [0.7, 0.95, 1.08, 1.08, 0.98][i];
    for (const side of [1, -1]) {
      const ang = side * 0.7;
      const [x, y] = surfacePoint(s, ang);
      add(front, spikeGeo, spikeMat, {
        pos: inFront(x * 0.97, y - 0.08, z),
        rot: [0, 0, -side * 0.42],
        scale: [0.36 * size, 0.8 * size, 0.74 * size],
      });
      const [bx, by] = surfacePoint(sampleSection(TORSO, z - 0.28), side * 1.12);
      add(front, bumpGeo, spikeMat, { pos: inFront(bx * 0.97, by - 0.03, z - 0.28), rot: [0, 0, -side * 0.9], scale: [0.13, 0.1, 0.2] });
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
    add(leg, ballGeo, legMat, { pos: [side * 0.06, 0.06, 0], scale: [0.68, hind ? 0.78 : 0.7, hind ? 0.98 : 0.84] });
    add(leg, smallGeo, legMat, { pos: [side * 0.3, -0.42, 0.3], scale: [0.32, 0.5, 0.38], rot: [0.5, 0, side * 0.2] });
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
  head.scale.setScalar(0.86);
  add(skull, loft(SKULL, { n: 16, zOff: 1.95 }), skinPlain);
  add(jaw, loft(JAW, { n: 16, zOff: 1.95 }), skinPlain);
  for (let r = 0; r < 4; r++) {
    for (let k = -1.5; k <= 1.5; k++) {
      const z = -0.25 + r * 0.27;
      const sct = sampleSection(SKULL, z);
      const [x, y] = surfacePoint(sct, k * 0.24);
      add(skull, bumpGeo, spikeMat, { pos: [x, y - 0.04, z], rot: [0, 0, -k * 0.24], scale: [0.11, 0.07, 0.115] });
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
    const eye = grp(skull, side * 0.56, 0.5, 0.5);
    add(eye, smallGeo, eyeMat, { scale: 0.17 });
    add(eye, new THREE.BoxGeometry(0.035, 0.24, 0.07), darkMat, { pos: [side * 0.12, 0.03, 0.1], rot: [0, side * 0.7, 0], cast: false });
    add(skull, ballGeo, legMat, { pos: [side * 0.52, 0.66, 0.36], rot: [0.1, side * 0.35, -side * 0.2], scale: [0.21, 0.14, 0.46] });
    add(skull, smallGeo, legMat, { pos: [side * 0.24, 0.33, 1.98], scale: [0.16, 0.11, 0.19] });
    add(skull, smallGeo, darkMat, { pos: [side * 0.25, 0.39, 2.05], scale: [0.055, 0.035, 0.065], cast: false });
    for (let i = 0; i < 5; i++) {
      const z = 0.62 + i * 0.36;
      const sk = sampleSection(SKULL, z);
      const big = [0.8, 1.15, 0.85, 1.1, 0.8][i];
      add(skull, toothGeo, toothMat, { pos: [side * sk.rx * 0.9, -0.13, z], rot: [Math.PI, 0, 0], scale: [0.17 * big, 0.32 * big, 0.17 * big] });
    }
    for (let i = 0; i < 4; i++) {
      const z = 0.8 + i * 0.36;
      const sj = sampleSection(JAW, z);
      const big = [0.85, 1.1, 0.8, 1][i];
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
        add(seg, spikeGeo, spikeMat, { pos: [x, y - 0.05, -L / 2], rot: [0, 0, -side * 0.34], scale: [0.36 * size, 0.8 * size, 0.74 * size] });
      }
    } else {
      add(seg, spikeGeo, spikeMat, { pos: [0, sm.y + sm.top - 0.04, -L / 2], scale: [0.36 * size, 0.85 * size, 0.7 * size] });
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
      tail[i].rotation.set(i === 0 ? rear * 0.12 : 0, -(yaw + idle + wave), 0);
    }

    for (const m of mats) {
      m.color.copy(m.userData.base).lerp(white, flash);
      m.emissive.setScalar(flash * (m.map ? 0.74 : 0.32));
    }
  };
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
