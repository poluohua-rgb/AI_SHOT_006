import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

export const C = {
  cream: [246, 238, 222],
  stone: [170, 172, 186],
  stoneL: [226, 229, 238],
  stoneD: [128, 130, 150],
  wood: [172, 114, 74],
  woodL: [230, 172, 108],
  woodD: [120, 80, 62],
  blue: [60, 136, 234],
  blueD: [36, 92, 205],
  red: [214, 60, 58],
  brick: [198, 86, 64],
  gold: [255, 198, 44],
  goldD: [240, 150, 30],
  white: [255, 255, 255],
  cactus: [104, 170, 128],
  bush: [128, 196, 178],
  mesaTop: [240, 194, 160],
  mesaSide: [250, 192, 158],
  mesaSideD: [186, 100, 112],
  wall: [214, 209, 204],
};

const _c = new THREE.Color();
const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();

function paint(g, color) {
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  _c.setRGB(color[0] / 255, color[1] / 255, color[2] / 255, THREE.SRGBColorSpace);
  for (let i = 0; i < n; i++) {
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  return g;
}

/** Clone a primitive into a non-indexed, vertex-coloured, transformed piece ready for merging. */
export function part(geo, color, { pos = [0, 0, 0], rot = [0, 0, 0], scale = [1, 1, 1] } = {}) {
  const g = geo.index ? geo.toNonIndexed() : geo.clone();
  if (g.attributes.uv) g.deleteAttribute('uv');
  _m.compose(_p.set(...pos), _q.setFromEuler(_e.set(...rot)), _s.set(...scale));
  g.applyMatrix4(_m);
  return paint(g, color);
}
export const bx = (w, h, d, color, o) => part(new THREE.BoxGeometry(w, h, d), color, o);
export const cy = (rt, rb, h, color, o = {}) => part(new THREE.CylinderGeometry(rt, rb, h, o.seg || 10), color, o);

export function merge(parts) {
  const g = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return g;
}

/** Transform an already painted geometry (rotation about Y, then translation). */
export function place(g, x, y, z, ry = 0, s = 1) {
  _m.compose(_p.set(x, y, z), _q.setFromEuler(_e.set(0, ry, 0)), _s.set(s, s, s));
  g.applyMatrix4(_m);
  return g;
}

const trisGeo = (tris, color) => {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(tris.flat(2)), 3));
  g.computeVertexNormals();
  return paint(g, color);
};

/** Gable prism: ridge along x at height h above the base rectangle w (x) by d (z). */
function prism(w, d, h, color) {
  const x0 = -w / 2;
  const x1 = w / 2;
  const z0 = -d / 2;
  const z1 = d / 2;
  return trisGeo(
    [
      [[x1, 0, z1], [x1, 0, z0], [x1, h, 0]],
      [[x0, 0, z0], [x0, 0, z1], [x0, h, 0]],
      [[x0, 0, z1], [x1, 0, z1], [x1, h, 0]],
      [[x0, 0, z1], [x1, h, 0], [x0, h, 0]],
      [[x1, 0, z0], [x0, 0, z0], [x0, h, 0]],
      [[x1, 0, z0], [x0, h, 0], [x1, h, 0]],
    ],
    color,
  );
}

const shade = (c, k) => [Math.min(255, c[0] * k), Math.min(255, c[1] * k), Math.min(255, c[2] * k)];

/**
 * Shingled gable roof. Ridge along x at y = yRidge; the slopes run down to z = +-(d / 2 + ov).
 * Returns an array of painted parts.
 */
export function roofParts({ w, d, roofH, yRidge, color, rnd, ov = 0.32, ovx = 0.28, tile = 0.47 }) {
  const out = [];
  const alpha = Math.atan2(roofH, d / 2);
  const slope = (d / 2 + ov) / Math.cos(alpha);
  const rows = Math.max(3, Math.round(slope / tile));
  const cols = Math.max(3, Math.round((w + 2 * ovx) / (tile * 1.05)));
  const tw = (w + 2 * ovx) / cols;
  const rl = slope / rows;
  const tileGeo = new THREE.BoxGeometry(tw * 0.95, 0.13, rl * 1.2);
  const slab = new THREE.BoxGeometry(w + 2 * ovx - 0.1, 0.1, slope);
  for (const side of [1, -1]) {
    const rotM = new THREE.Matrix4().makeRotationX(side * alpha);
    const base = new THREE.Matrix4().makeTranslation(0, yRidge, 0).multiply(rotM);
    const sl = paint(slab.toNonIndexed(), shade(color, 0.8));
    sl.deleteAttribute('uv');
    sl.applyMatrix4(new THREE.Matrix4().makeTranslation(0, -0.02, (side * slope) / 2)).applyMatrix4(base);
    out.push(sl);
    for (let r = 0; r < rows; r++) {
      const off = r % 2 ? tw / 2 : 0;
      for (let c = 0; c < cols + (r % 2 ? 1 : 0); c++) {
        let x = -(w + 2 * ovx) / 2 + tw * (c + 0.5) - off;
        let sx = 1;
        if (r % 2 && (c === 0 || c === cols)) {
          sx = 0.5;
          x += c === 0 ? tw / 4 : -tw / 4;
        }
        const g = tileGeo.toNonIndexed();
        g.deleteAttribute('uv');
        g.applyMatrix4(
          new THREE.Matrix4()
            .makeTranslation(x, 0.07 + (rows - r) * 0.012, side * rl * (r + 0.5))
            .multiply(new THREE.Matrix4().makeRotationX(-side * 0.09))
            .multiply(new THREE.Matrix4().makeScale(sx, 1, 1)),
        );
        g.applyMatrix4(base);
        out.push(paint(g, shade(color, 0.8 + rnd() * 0.34 - (r === rows - 1 ? 0.08 : 0))));
      }
    }
  }
  tileGeo.dispose();
  slab.dispose();
  return out;
}

/**
 * Timber house with a gabled shingle roof. Origin at ground centre, ridge along local x, door on +z.
 * opts: w, d, wallH, roofH, roof (rgb), chimney, emblem ('x' | 'cross' | null), seed.
 */
export function houseGeo(opts = {}) {
  const { w = 4, d = 3.3, wallH = 1.6, roofH = 1.9, roof = C.blue, chimney = true, emblem = null, seed = 1, wall = C.cream } = opts;
  // the town's blue houses vary in build (seeded) so the time-lapse city doesn't read as one repeated shed
  const kind = opts.kind || (roof === C.blue && !emblem ? HOUSE_KINDS[seed % HOUSE_KINDS.length] : 'plain');
  const rnd = mulberry32(seed);
  const P = [];
  const upper = kind === 'tall' ? 1.25 : 0;
  const y0 = 0.3 + wallH + upper;
  P.push(bx(w + 0.3, 0.36, d + 0.3, C.stone, { pos: [0, 0.18, 0] }));
  P.push(bx(w, wallH, d, wall, { pos: [0, 0.3 + wallH / 2, 0] }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      P.push(bx(0.28, wallH + 0.1, 0.28, C.wood, { pos: [(sx * w) / 2, 0.3 + wallH / 2, (sz * d) / 2] }));
    }
    P.push(bx(0.24, 0.24, d + 0.3, C.wood, { pos: [(sx * w) / 2, y0, 0] }));
  }
  for (const sz of [-1, 1]) P.push(bx(w + 0.3, 0.24, 0.24, C.wood, { pos: [0, y0, (sz * d) / 2] }));
  if (upper) {
    // jettied upper storey: white plaster between dark timber posts and braces
    const yU = 0.3 + wallH;
    P.push(bx(w + 0.2, 0.2, d + 0.2, C.woodD, { pos: [0, yU, 0] }));
    P.push(bx(w + 0.1, upper, d + 0.1, [250, 248, 242], { pos: [0, yU + upper / 2, 0] }));
    for (const sz of [-1, 1]) {
      for (let i = 0; i <= 3; i++) P.push(bx(0.16, upper, 0.06, C.woodD, { pos: [-w / 2 + (w * i) / 3, yU + upper / 2, sz * (d / 2 + 0.08)] }));
      for (const sx of [-1, 1]) P.push(bx(0.12, upper * 1.15, 0.05, C.woodD, { pos: [sx * w * 0.33, yU + upper / 2, sz * (d / 2 + 0.09)], rot: [0, 0, sx * 0.62] }));
      P.push(bx(0.5, 0.42, 0.08, [96, 120, 168], { pos: [0, yU + upper * 0.55, sz * (d / 2 + 0.1)] }));
    }
  }
  P.push(place(prism(w - 0.05, d - 0.05, roofH - 0.05, wall), 0, y0, 0));
  P.push(...roofParts({ w, d, roofH, yRidge: y0 + roofH, color: roof, rnd }));
  P.push(bx(w + 1.5, 0.2, 0.3, C.woodL, { pos: [0, y0 + roofH + 0.14, 0] }));
  if (chimney) {
    const cx = w * (0.18 + rnd() * 0.15) * (rnd() < 0.5 ? -1 : 1);
    P.push(bx(0.6, 1.2, 0.6, C.brick, { pos: [cx, y0 + roofH * 0.8, -d * 0.18] }));
    P.push(bx(0.78, 0.16, 0.78, shade(C.brick, 1.15), { pos: [cx, y0 + roofH * 0.8 + 0.62, -d * 0.18] }));
  }
  const doorX = -w * 0.18;
  P.push(bx(0.75, 1.05, 0.1, C.woodD, { pos: [doorX, 0.3 + 0.52, d / 2 + 0.03] }));
  P.push(bx(0.6, 0.5, 0.1, [96, 120, 168], { pos: [w * 0.22, 0.3 + wallH * 0.58, d / 2 + 0.03] }));
  let top = y0 + roofH;
  if (kind === 'wing') {
    // lower cross wing at the back left with its own gable
    const ww = d * 0.75;
    const wd = w * 0.45;
    const wh = wallH * 0.85;
    const wr = roofH * 0.7;
    const wx = -w / 2 + wd / 2 - 0.1;
    const wz = -d / 2 - ww / 2 + 0.3;
    const wing = [bx(wd, wh, ww, wall, { pos: [0, 0.3 + wh / 2, 0] }), bx(wd + 0.3, 0.36, ww + 0.3, C.stone, { pos: [0, 0.18, 0] })];
    wing.push(place(prism(ww - 0.05, wd - 0.05, wr - 0.05, wall), 0, 0.3 + wh, 0, Math.PI / 2));
    for (const r of roofParts({ w: ww, d: wd, roofH: wr, yRidge: 0.3 + wh + wr, color: roof, rnd })) wing.push(place(r, 0, 0, 0, Math.PI / 2));
    for (const g of wing) P.push(place(g, wx, 0, wz));
  } else if (kind === 'tower') {
    // round stone stair tower on the front right corner with a conical blue roof
    const tr = Math.min(w, d) * 0.24;
    const th = y0 + roofH * 0.55;
    const tx = w / 2 - tr * 0.3;
    const tz = d / 2 - tr * 0.3;
    P.push(cy(tr, tr * 1.08, th, C.stone, { pos: [tx, th / 2, tz], seg: 10 }));
    for (const y of [th * 0.35, th * 0.7]) P.push(cy(tr * 1.03, tr * 1.03, 0.08, C.stoneD, { pos: [tx, y, tz], seg: 10 }));
    P.push(cy(tr * 1.18, tr * 1.18, 0.22, C.stoneL, { pos: [tx, th + 0.1, tz], seg: 10 }));
    P.push(cy(0.02, tr * 1.3, roofH * 1.1, C.blueD, { pos: [tx, th + 0.2 + roofH * 0.55, tz], seg: 10 }));
    P.push(bx(0.3, 0.42, 0.08, [96, 120, 168], { pos: [tx, th * 0.6, tz + tr + 0.03] }));
    top = Math.max(top, th + 0.2 + roofH * 1.1);
  } else if (kind === 'stall') {
    // market lean-to on the front: striped awning on two posts, a counter and crates
    const aw = w * 0.55;
    const ax = w * 0.18;
    const az = d / 2 + 0.75;
    for (const sx of [-1, 1]) P.push(bx(0.14, 1.5, 0.14, C.wood, { pos: [ax + (sx * aw) / 2, 0.3 + 0.75, az + 0.55] }));
    const stripes = 6;
    for (let i = 0; i < stripes; i++) {
      P.push(bx(aw / stripes, 0.08, 1.5, i % 2 ? C.white : C.blue, { pos: [ax - aw / 2 + (aw / stripes) * (i + 0.5), 0.3 + 1.6, az], rot: [0.32, 0, 0] }));
    }
    P.push(bx(aw * 0.9, 0.5, 0.5, C.woodL, { pos: [ax, 0.3 + 0.25, az + 0.3] }));
    P.push(bx(0.5, 0.45, 0.5, C.wood, { pos: [ax - aw / 2 - 0.4, 0.22, az + 0.4], rot: [0, 0.4, 0] }));
    P.push(bx(0.4, 0.35, 0.4, C.woodL, { pos: [ax - aw / 2 - 0.3, 0.62, az + 0.35], rot: [0, -0.2, 0] }));
  }
  if (emblem) {
    const ez = d * 0.3;
    const ey = y0 + roofH * 0.62;
    P.push(bx(1.35, 1.25, 0.5, wall, { pos: [0, ey, ez] }));
    P.push(bx(1.55, 0.16, 0.6, C.woodL, { pos: [0, ey + 0.66, ez] }));
    const mark = emblem === 'cross' ? [255, 230, 90] : [250, 250, 250];
    const rot = emblem === 'cross' ? 0 : Math.PI / 4;
    P.push(bx(1.0, 0.2, 0.08, mark, { pos: [0, ey, ez + 0.27], rot: [0, 0, rot] }));
    P.push(bx(0.2, 1.0, 0.08, mark, { pos: [0, ey, ez + 0.27], rot: [0, 0, rot] }));
  }
  const geo = merge(P);
  geo.userData.door = [doorX, d / 2];
  geo.userData.top = top;
  return geo;
}

const HOUSE_KINDS = ['plain', 'tall', 'wing', 'tower', 'stall'];

/** Stand-in town hall (used only when models/buildings.js has no makeTownHall). */
export function hallGeo() {
  const rnd = mulberry32(77);
  const P = [];
  const bw = 2.5;
  const y1 = 5.1;
  P.push(bx(bw + 0.5, 1.2, bw + 0.5, C.stone, { pos: [0, 0.6, 0] }));
  P.push(bx(bw, y1, bw, [236, 234, 230], { pos: [0, y1 / 2, 0] }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      P.push(bx(0.34, y1 - 0.4, 0.34, C.woodL, { pos: [(sx * bw) / 2, y1 / 2 + 0.2, (sz * bw) / 2] }));
      P.push(bx(0.52, 0.8, 0.52, C.stoneL, { pos: [(sx * bw) / 2, 0.4, (sz * bw) / 2] }));
    }
  }
  for (const y of [2.9, y1 - 0.15]) {
    P.push(bx(bw + 0.5, 0.3, 0.3, C.woodL, { pos: [0, y, bw / 2] }));
    P.push(bx(bw + 0.5, 0.3, 0.3, C.woodL, { pos: [0, y, -bw / 2] }));
    P.push(bx(0.3, 0.3, bw + 0.5, C.woodL, { pos: [bw / 2, y, 0] }));
    P.push(bx(0.3, 0.3, bw + 0.5, C.woodL, { pos: [-bw / 2, y, 0] }));
  }
  const roof = merge([
    place(prism(bw + 0.2, bw + 0.2, 1.9, [236, 234, 230]), 0, 0, 0),
    ...roofParts({ w: bw + 0.5, d: bw + 0.3, roofH: 2.0, yRidge: 2.0, color: C.blue, rnd, ov: 0.55, ovx: 0.3, tile: 0.6 }),
  ]);
  roof.applyMatrix4(new THREE.Matrix4().makeRotationY(Math.PI / 2));
  P.push(place(roof, 0, y1, 0));
  P.push(bx(0.5, 0.3, 0.5, C.woodL, { pos: [0, y1 + 2.2, -0.3] }));
  P.push(bx(0.14, 1.0, 0.14, C.stone, { pos: [0, y1 + 2.8, -0.3] }));
  P.push(bx(1.05, 0.7, 0.16, C.gold, { pos: [0, 3.95, bw / 2 + 0.1] }));
  for (const sx of [-0.38, 0, 0.38]) P.push(bx(0.28, 0.4, 0.16, C.gold, { pos: [sx, 4.45, bw / 2 + 0.1] }));
  P.push(bx(2.3, 1.25, 3.3, C.stoneL, { pos: [-bw / 2 - 1.05, 0.62, 0.3] }));
  P.push(bx(1.9, 0.1, 2.9, C.wood, { pos: [-bw / 2 - 1.05, 1.3, 0.3] }));
  for (const sz of [-1, 1]) P.push(bx(0.4, 1.7, 0.4, C.woodL, { pos: [-bw / 2 - 2.1, 0.85, 0.3 + sz * 1.6] }));
  P.push(bx(0.5, 1.9, 0.12, C.wood, { pos: [-bw / 2 - 0.9, 0.7, 2.25], rot: [-0.35, 0, 0] }));
  P.push(bx(1.5, 0.14, 1.3, C.blue, { pos: [0.55, 2.0, bw / 2 + 0.75], rot: [0.5, 0, 0] }));
  for (const sx of [-0.1, 1.2]) P.push(bx(0.26, 1.9, 0.26, C.woodL, { pos: [sx, 0.95, bw / 2 + 1.25] }));
  P.push(bx(0.7, 1.2, 0.1, C.stoneD, { pos: [-0.45, 1.5, bw / 2 + 0.04] }));
  const g = merge(P);
  g.applyMatrix4(new THREE.Matrix4().makeRotationY(0.7));
  return g;
}

/** Stand-in crossbow watchtower. */
export function watchtowerGeo() {
  const P = [];
  P.push(cy(1.05, 1.5, 1.3, C.stoneL, { pos: [0, 0.65, 0], seg: 4, rot: [0, Math.PI / 4, 0] }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) P.push(bx(0.2, 3.6, 0.2, C.wood, { pos: [sx * 0.8, 2.6, sz * 0.8] }));
  }
  P.push(bx(2.3, 0.2, 2.3, C.woodL, { pos: [0, 4.4, 0] }));
  P.push(bx(2.0, 0.14, 0.14, C.wood, { pos: [0, 3.0, 0.8], rot: [0, 0, 0.6] }));
  P.push(bx(0.5, 3.4, 0.1, C.wood, { pos: [0.5, 2.4, 1.15], rot: [-0.18, 0, 0] }));
  P.push(bx(1.7, 0.14, 0.2, C.woodL, { pos: [0, 5.0, 0], rot: [0, 0.7, 0] }));
  P.push(bx(0.2, 0.14, 1.5, C.wood, { pos: [0, 5.0, 0], rot: [0, 0.7, 0] }));
  return merge(P);
}

export function depotGeo() {
  const P = [];
  for (let l = 0; l < 3; l++) {
    for (let i = 0; i < 5; i++) {
      P.push(bx(0.5, 0.34, 2.6, l % 2 ? [226, 176, 120] : [212, 160, 108], { pos: [-1.1 + i * 0.55, 0.2 + l * 0.36, 0] }));
    }
  }
  return merge(P);
}

export function padGeo(size = 3.2) {
  const P = [];
  const h = size / 2;
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    for (const o of [-0.62, 0, 0.62]) {
      P.push(bx(size * 0.2, 0.04, 0.16, C.white, { pos: [Math.cos(a) * h - Math.sin(a) * o * h, 0.03, Math.sin(a) * h + Math.cos(a) * o * h], rot: [0, -a + Math.PI / 2, 0] }));
    }
  }
  return merge(P);
}

export function coinsGeo() {
  const P = [];
  const at = [
    [-0.45, 0.25, 3.3],
    [0.5, 0.1, 3.0],
    [0.05, -0.5, 3.6],
  ];
  for (const [x, z, h] of at) {
    const n = Math.round(h / 0.22);
    for (let i = 0; i < n; i++) P.push(cy(0.52, 0.52, 0.19, i % 2 ? C.goldD : [255, 178, 50], { pos: [x, 0.11 + i * 0.22, z], seg: 12 }));
  }
  return merge(P);
}

export function goldRockGeo(seed = 5, grey = 0) {
  const rnd = mulberry32(seed);
  const P = [];
  for (let i = 0; i < 9; i++) {
    const a = rnd() * 6.28;
    const r = i === 0 ? 0 : 0.7 + rnd() * 1.3;
    const s = i === 0 ? 1.5 : 0.5 + rnd() * 0.6;
    const isGrey = rnd() < 0.2 + grey;
    const col = isGrey ? [112, 110, 126] : rnd() < 0.5 ? [255, 214, 60] : [246, 184, 36];
    P.push(part(new THREE.IcosahedronGeometry(s, 0), col, { pos: [Math.cos(a) * r, s * 0.55, Math.sin(a) * r], rot: [rnd() * 3, rnd() * 3, rnd() * 3], scale: [1, 0.9 + rnd() * 0.5, 1] }));
  }
  return merge(P);
}

export function trunksGeo() {
  const P = [];
  const at = [
    [0, 0, 6.2, 0.05],
    [1.2, 0.5, 5.2, -0.08],
    [2.2, -0.2, 6.6, 0.04],
    [3.0, 0.7, 4.6, -0.05],
  ];
  for (const [x, z, h, tilt] of at) {
    P.push(cy(0.07, 0.32, h, [182, 132, 108], { pos: [x, h / 2, z], rot: [0, 0, tilt], seg: 6 }));
    P.push(cy(0.03, 0.09, 1.1, [182, 132, 108], { pos: [x + 0.3, h * 0.62, z], rot: [0, 0, -0.9], seg: 5 }));
  }
  return merge(P);
}

export function cactusGeo(s = 1) {
  const P = [];
  P.push(cy(0.3, 0.34, 1.9, C.cactus, { pos: [0, 0.95, 0], seg: 8 }));
  P.push(part(new THREE.SphereGeometry(0.3, 8, 6), C.cactus, { pos: [0, 1.9, 0] }));
  P.push(cy(0.17, 0.17, 0.6, C.cactus, { pos: [0.45, 1.0, 0], rot: [0, 0, Math.PI / 2], seg: 6 }));
  P.push(cy(0.17, 0.17, 0.7, C.cactus, { pos: [0.7, 1.3, 0], seg: 6 }));
  P.push(cy(0.15, 0.15, 0.5, C.cactus, { pos: [-0.42, 0.8, 0], rot: [0, 0, Math.PI / 2], seg: 6 }));
  P.push(cy(0.15, 0.15, 0.5, C.cactus, { pos: [-0.62, 1.0, 0], seg: 6 }));
  const g = merge(P);
  g.scale(s, s, s);
  return g;
}

export const bushGeo = (r = 0.6) => part(new THREE.IcosahedronGeometry(r, 1), C.bush, { pos: [0, r * 0.45, 0], scale: [1, 0.8, 1] });

/** Fence post with a coloured band; origin at ground. */
export function postGeo(band = [44, 98, 214], body = [170, 118, 88], top = [226, 176, 136], r = 0.26, h = 1.3) {
  return merge([
    cy(r, r, h * 0.38, body, { pos: [0, h * 0.19, 0], seg: 8 }),
    cy(r * 1.02, r * 1.02, h * 0.22, band, { pos: [0, h * 0.49, 0], seg: 8 }),
    cy(r, r, h * 0.38, body, { pos: [0, h * 0.79, 0], seg: 8 }),
    cy(r * 0.92, r * 0.92, 0.05, top, { pos: [0, h, 0], seg: 8 }),
  ]);
}

/** One crenellated wall segment of length len along local x, centred on the wall line. */
export function wallSegGeo(len, h = 2.3, th = 1.5) {
  const P = [];
  P.push(bx(len, h, th, C.wall, { pos: [0, h / 2, 0] }));
  P.push(bx(len, 0.04, th - 0.6, shade(C.wall, 0.68), { pos: [0, h + 0.02, 0] }));
  // masonry courses: thin darker seams standing just proud of both faces
  for (const y of [0.55, 1.15, 1.75]) {
    for (const s of [-1, 1]) P.push(bx(len, 0.06, 0.02, shade(C.wall, 0.8), { pos: [0, y, s * (th / 2 + 0.01)] }));
  }
  P.push(bx(len + 0.02, 0.35, th + 0.06, shade(C.wall, 0.88), { pos: [0, 0.17, 0] }));
  const n = Math.max(1, Math.round(len / 0.95));
  for (let i = 0; i < n; i++) {
    const x = -len / 2 + (len / n) * (i + 0.5);
    for (const s of [-1, 1]) P.push(bx((len / n) * 0.55, 0.45, 0.32, C.wall, { pos: [x, h + 0.22, s * (th / 2 - 0.16)] }));
  }
  return merge(P);
}

export function wallTowerGeo(w = 2.4, h = 3.5) {
  const P = [];
  P.push(bx(w, h, w, C.wall, { pos: [0, h / 2, 0] }));
  for (const y of [0.7, 1.4, 2.1]) P.push(bx(w + 0.03, 0.07, w + 0.03, shade(C.wall, 0.8), { pos: [0, y, 0] }));
  P.push(bx(w + 0.4, 0.55, w + 0.4, shade(C.wall, 1.04), { pos: [0, h - 0.1, 0] }));
  P.push(bx(w - 0.5, 0.06, w - 0.5, shade(C.wall, 0.72), { pos: [0, h + 0.2, 0] }));
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) P.push(bx(0.7, 0.55, 0.7, C.wall, { pos: [sx * (w / 2 - 0.14), h + 0.44, sz * (w / 2 - 0.14)] }));
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    P.push(bx(0.34, 0.8, 0.06, [60, 110, 220], { pos: [Math.sin(a) * (w / 2 + 0.02), h * 0.5, Math.cos(a) * (w / 2 + 0.02)], rot: [0, a, 0] }));
  }
  return merge(P);
}

function polyBlock(cx, cz, rx, rz, y0, h, rnd, P, tone = 0) {
  const n = 5 + Math.floor(rnd() * 3);
  const a0 = rnd() * 6.28;
  const bot = [];
  const top = [];
  const taper = 0.9 + rnd() * 0.06;
  for (let i = 0; i < n; i++) {
    const a = a0 + ((i + (rnd() - 0.5) * 0.5) / n) * Math.PI * 2;
    const k = 0.8 + rnd() * 0.3;
    const x = Math.cos(a) * rx * k;
    const z = Math.sin(a) * rz * k;
    bot.push([cx + x, y0, cz + z]);
    top.push([cx + x * taper, y0 + h, cz + z * taper]);
  }
  const sideA = [];
  const sideB = [];
  const cap = [];
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const quad = [
      [bot[j], bot[i], top[i]],
      [bot[j], top[i], top[j]],
    ];
    const facing = Math.atan2(bot[i][2] + bot[j][2] - 2 * cz, bot[i][0] + bot[j][0] - 2 * cx);
    (Math.cos(facing - Math.PI) > 0.45 ? sideB : sideA).push(...quad);
    cap.push([[cx, y0 + h, cz], top[j], top[i]]);
  }
  const k = 1 - tone * 0.04;
  if (sideA.length) P.push(trisGeo(sideA, shade(C.mesaSide, k)));
  if (sideB.length) P.push(trisGeo(sideB, shade(C.mesaSideD, k)));
  P.push(trisGeo(cap, shade(C.mesaTop, k * (0.97 + rnd() * 0.06))));
}

/** Low-poly desert mesa: a broad plateau with stacked angular slabs and low ledges on an elliptical footprint. */
export function mesaParts(cx, cz, rx, rz, h, seed) {
  const rnd = mulberry32(seed);
  const P = [];
  const big = Math.max(rx, rz);
  polyBlock(cx, cz, rx, rz, 0, h * 0.5, rnd, P);
  const tiers = big > 9 ? 4 : big > 4 ? 2 : 1;
  for (let i = 0; i < tiers; i++) {
    const a = rnd() * 6.28;
    const r = tiers === 1 ? 0.15 : 0.3 + rnd() * 0.25;
    const s = tiers === 1 ? 0.6 : 0.36 + rnd() * 0.2;
    polyBlock(cx + Math.cos(a) * rx * r, cz + Math.sin(a) * rz * r - rz * 0.1, rx * s, rz * s, h * 0.5, h * (0.25 + rnd() * 0.3), rnd, P, 1);
  }
  const ledges = big > 9 ? 6 : big > 4 ? 3 : 1;
  for (let i = 0; i < ledges; i++) {
    const a = rnd() * 6.28;
    const s = 0.22 + rnd() * 0.16;
    polyBlock(cx + Math.cos(a) * rx * 0.92, cz + Math.sin(a) * rz * 0.92, rx * s + 0.6, rz * s + 0.6, 0, h * (0.18 + rnd() * 0.2), rnd, P, 2);
  }
  return P;
}

export const vcMat = (opts = {}) => new THREE.MeshLambertMaterial({ vertexColors: true, ...opts });

/** Soft round sprite texture used for flame glows. */
export function glowTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)');
  gr.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  g.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
