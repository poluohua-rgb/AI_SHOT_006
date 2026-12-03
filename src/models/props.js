// Procedural props of the gameplay part: build pads, plank piles, coins, gold mine, plants, rocks.
// Every factory returns a THREE.Group with its origin on the ground at the centre of the footprint,
// already turned the way the object appears in the reference (rotation.y = 0 reproduces that look).
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ConvexGeometry } from 'three/addons/geometries/ConvexGeometry.js';
import { mat, mesh } from '../core/mat.js';
import { clamp, hash, mulberry32 } from '../core/util.js';
import { addOutlines } from '../core/outline.js';

const DEG = Math.PI / 180;

/** Yaw (radians, about +Y) baked into the 'tower' pay pad and into the 'swords' pay pad. */
export const PAD_YAW = 20 * DEG;
export const SWORDS_PAD_YAW = 36 * DEG;
/** Side of the dark rounded tile of a pay pad (the brackets sit just outside it). */
export const PAD_TILE = 2.4;
/** Yaw baked into the depot pad and everything that lies on it (plank pile, coin stacks). */
export const DEPOT_YAW = 29 * DEG;
/** Yaw baked into a barricade: its planks run from far-left to near-right, across the corridor. */
export const BARRICADE_YAW = -60 * DEG;

export const PLANK = { length: 1.08, width: 0.34, height: 0.36 };
export const CARRY_PLANK = { length: 1.0, width: 0.34, height: 0.22 };
export const COIN = { radius: 0.36, height: 0.14 };

// ---------------------------------------------------------------------------------------------
// Geometry helpers (also used by buildings.js)
// ---------------------------------------------------------------------------------------------

const _m = new THREE.Matrix4();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const _p = new THREE.Vector3();
const _s = new THREE.Vector3();
const _c = new THREE.Color();

export function xform(geo, { pos, rot, scale } = {}) {
  _e.set(...(rot || [0, 0, 0]));
  _q.setFromEuler(_e);
  _p.set(...(pos || [0, 0, 0]));
  if (Array.isArray(scale)) _s.set(...scale);
  else _s.setScalar(scale ?? 1);
  return geo.applyMatrix4(_m.compose(_p, _q, _s));
}

/** Give a geometry a uniform per-vertex colour (multiplies the material colour). */
export function tint(geo, r, g = r, b = r) {
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = r;
    a[i * 3 + 1] = g;
    a[i * 3 + 2] = b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/**
 * Collects many small parts and merges them into one mesh per colour, so a whole building is a
 * handful of draw calls. Colours may be a hex/css colour (shared Lambert material) or a material.
 */
export class Batch {
  constructor() {
    this.parts = new Map();
  }

  add(geo, color, opts) {
    const g = geo.index ? geo.toNonIndexed() : geo;
    for (const k of Object.keys(g.attributes)) {
      if (k !== 'position' && k !== 'normal' && k !== 'color') g.deleteAttribute(k);
    }
    g.morphAttributes = {};
    if (opts) xform(g, opts);
    const key = color && color.isMaterial ? color : _c.set(color).getHex();
    if (!this.parts.has(key)) this.parts.set(key, []);
    this.parts.get(key).push(g);
    return this;
  }

  box(w, h, d, color, opts) {
    return this.add(new THREE.BoxGeometry(w, h, d), color, opts);
  }

  /** Box with softly rounded edges; opts.r = edge radius. */
  rbox(w, h, d, color, opts = {}) {
    const r = Math.min(opts.r ?? 0.05, w / 2, h / 2, d / 2);
    return this.add(new RoundedBoxGeometry(w, h, d, opts.seg ?? 1, r), color, opts);
  }

  cyl(rt, rb, h, color, opts = {}) {
    return this.add(new THREE.CylinderGeometry(rt, rb, h, opts.seg || 12, 1, !!opts.open), color, opts);
  }

  /** Straight beam with a w x h cross-section from point a to point b ([x, y, z] arrays). */
  beam(a, b, w, h, color, opts = {}) {
    const d = new THREE.Vector3(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = d.length() + (opts.extra || 0);
    const g = opts.r === 0 ? new THREE.BoxGeometry(len, h, w) : new RoundedBoxGeometry(len, h, w, 1, Math.min(opts.r ?? 0.03, w / 2, h / 2));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d.normalize());
    if (opts.roll) q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), opts.roll));
    const gg = g.toNonIndexed();
    gg.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2), q, new THREE.Vector3(1, 1, 1)));
    return this.add(gg, color);
  }

  /** Adds one merged mesh per colour to `group` and returns the meshes. */
  build(group, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [key, geos] of this.parts) {
      const hasColor = geos.some((g) => g.attributes.color);
      if (hasColor) for (const g of geos) if (!g.attributes.color) tint(g, 1);
      const merged = geos.length === 1 ? geos[0] : mergeGeometries(geos, false);
      const material = key.isMaterial ? key : mat(key);
      const o = mesh(merged, material, { cast, receive });
      group.add(o);
      out.push(o);
    }
    this.parts.clear();
    return out;
  }
}

/** Bake a light-from-above colour ramp into vertex colours (dark sides, pale tops). */
export function shadeByNormal(geo, dark, mid, light, bias = 0) {
  const n = geo.attributes.normal;
  const a = new Float32Array(n.count * 3);
  const cd = new THREE.Color(dark);
  const cm = new THREE.Color(mid);
  const cl = new THREE.Color(light);
  for (let i = 0; i < n.count; i++) {
    const k = clamp(n.getY(i) * 0.75 - n.getX(i) * 0.15 + n.getZ(i) * 0.1 + 0.3 + bias);
    if (k < 0.5) _c.copy(cd).lerp(cm, k * 2);
    else _c.copy(cm).lerp(cl, (k - 0.5) * 2);
    a[i * 3] = _c.r;
    a[i * 3 + 1] = _c.g;
    a[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo;
}

/**
 * Rounded plank / short log lying along X, centred on the origin. The end caps get a darker
 * vertex colour, so use a material with vertexColors.
 */
export function logGeo(length, width, height, endTone = 0.8) {
  const b = Math.min(0.045, width * 0.2, height * 0.2);
  const w = width / 2 - b;
  const h = height / 2 - b;
  const r = Math.min(w, h) * 0.96;
  const s = new THREE.Shape();
  s.moveTo(-w + r, -h);
  s.lineTo(w - r, -h);
  s.quadraticCurveTo(w, -h, w, -h + r);
  s.lineTo(w, h - r);
  s.quadraticCurveTo(w, h, w - r, h);
  s.lineTo(-w + r, h);
  s.quadraticCurveTo(-w, h, -w, h - r);
  s.lineTo(-w, -h + r);
  s.quadraticCurveTo(-w, -h, -w + r, -h);
  const g = new THREE.ExtrudeGeometry(s, {
    depth: length - 2 * b,
    bevelEnabled: true,
    bevelThickness: b,
    bevelSize: b,
    bevelSegments: 1,
    curveSegments: 3,
  });
  g.translate(0, 0, -(length - 2 * b) / 2);
  g.rotateY(Math.PI / 2);
  const n = g.attributes.position.count;
  const col = new Float32Array(n * 3);
  // bark sides: bright along the top, darker toward the crevice underneath
  const py = g.attributes.position;
  for (let i = 0; i < n; i++) col.fill(0.7 + 0.42 * clamp(py.getY(i) / height + 0.5), i * 3, i * 3 + 3);
  const caps = g.groups.find((x) => x.materialIndex === 0);
  if (caps) for (let i = caps.start; i < caps.start + caps.count; i++) col.fill(endTone, i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.clearGroups();
  g.deleteAttribute('uv');
  return g;
}

const WOOD_PLANK = 0xcf986e;
const plankMat = () => mat(WOOD_PLANK, { vertexColors: true });

function canvasTex(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return { canvas, ctx, tex };
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

// ---------------------------------------------------------------------------------------------
// 6. Build pads
// ---------------------------------------------------------------------------------------------

// The lighting rig renders an upward-facing Lambert surface brighter than its albedo;
// pad colours are divided by this so the on-screen colour matches the measured reference.
const GROUND_GAIN = 1.12;
const lit = (hex) => `#${_c.set(hex).multiplyScalar(1 / GROUND_GAIN).getHexString()}`;

const PAD_DARK = lit('#735a4c');
const PAD_GREEN = lit('#22f21a');
const DEPOT_DARK = lit('#7a5b47');
const WHITE = '#ffffff';

function drawCoinIcon(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#7a4a12';
  ctx.beginPath();
  ctx.arc(0, r * 0.1, r * 1.08, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#e8961e';
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#ffd02e';
  ctx.beginPath();
  ctx.arc(0, -r * 0.04, r * 0.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#b8660f';
  ctx.beginPath();
  const w = r * 0.5;
  const h = r * 0.42;
  ctx.moveTo(-w, h);
  ctx.lineTo(-w * 1.05, -h * 0.75);
  ctx.lineTo(-w * 0.45, -h * 0.1);
  ctx.lineTo(0, -h);
  ctx.lineTo(w * 0.45, -h * 0.1);
  ctx.lineTo(w * 1.05, -h * 0.75);
  ctx.lineTo(w, h);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawTowerIcon(ctx, s) {
  // unit box: x -0.5..0.5, y -0.6 (top) .. 0.55 (bottom)
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 0.095 * s;
  const L = (pts) => {
    ctx.beginPath();
    pts.forEach(([x, y], i) => (i ? ctx.lineTo(x * s, y * s) : ctx.moveTo(x * s, y * s)));
    ctx.stroke();
  };
  L([[-0.3, 0.02], [-0.42, 0.55]]);
  L([[0.3, 0.02], [0.42, 0.55]]);
  L([[-0.4, 0.02], [0.4, 0.02]]);
  L([[-0.36, 0.32], [0.36, 0.32]]);
  // crossbow on top: bow arc, string and arrow
  ctx.lineWidth = 0.085 * s;
  ctx.beginPath();
  ctx.ellipse(0.02 * s, -0.2 * s, 0.34 * s, 0.3 * s, -0.35, Math.PI * 1.08, Math.PI * 1.95);
  ctx.stroke();
  L([[-0.3, -0.26], [0.3, -0.12]]);
  L([[0.2, -0.02], [-0.3, -0.52]]);
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(-0.44 * s, -0.66 * s);
  ctx.lineTo(-0.2 * s, -0.56 * s);
  ctx.lineTo(-0.36 * s, -0.4 * s);
  ctx.closePath();
  ctx.fill();
}

function drawSword(ctx, s) {
  // sword pointing up, centred on its guard; blade is a broad leaf shape
  ctx.fillStyle = WHITE;
  ctx.beginPath();
  ctx.moveTo(0, -0.78 * s);
  ctx.quadraticCurveTo(0.2 * s, -0.4 * s, 0.11 * s, 0);
  ctx.lineTo(-0.11 * s, 0);
  ctx.quadraticCurveTo(-0.2 * s, -0.4 * s, 0, -0.78 * s);
  ctx.closePath();
  ctx.fill();
  roundRect(ctx, -0.22 * s, -0.03 * s, 0.44 * s, 0.1 * s, 0.04 * s);
  ctx.fill();
  roundRect(ctx, -0.05 * s, 0.05 * s, 0.1 * s, 0.26 * s, 0.03 * s);
  ctx.fill();
  roundRect(ctx, -0.09 * s, 0.27 * s, 0.18 * s, 0.1 * s, 0.04 * s);
  ctx.fill();
}

function drawSwordsIcon(ctx, s) {
  for (const a of [-0.72, 0.72]) {
    ctx.save();
    ctx.translate(0, 0.08 * s);
    ctx.rotate(a);
    ctx.translate(0, 0.18 * s);
    drawSword(ctx, s * 0.88);
    ctx.restore();
  }
}

function drawBrackets(ctx, c, half, r, lw, color) {
  ctx.strokeStyle = color;
  ctx.lineWidth = lw;
  ctx.lineCap = 'round';
  const k = 0.2;
  for (let i = 0; i < 4; i++) {
    const sx = i === 0 || i === 3 ? -1 : 1;
    const sy = i < 2 ? -1 : 1;
    const cx = c + sx * (half - r);
    const cy = c + sy * (half - r);
    const a0 = Math.atan2(sy, sx) - Math.PI / 4 - k;
    ctx.beginPath();
    ctx.arc(cx, cy, r, a0, a0 + Math.PI / 2 + 2 * k);
    ctx.stroke();
  }
}

function drawPayPad(ctx, size, plane, kind, cost, progress) {
  const u = size / plane; // pixels per world unit
  const c = size / 2;
  const side = PAD_TILE * u;
  const x0 = c - side / 2;
  ctx.clearRect(0, 0, size, size);
  ctx.save();
  roundRect(ctx, x0, x0, side, side, 0.34 * u);
  ctx.clip();
  ctx.fillStyle = PAD_DARK;
  ctx.fillRect(x0, x0, side, side);
  if (progress > 0) {
    const h = side * clamp(progress);
    ctx.fillStyle = PAD_GREEN;
    ctx.fillRect(x0, x0 + side - h, side, h);
  }
  ctx.restore();
  drawBrackets(ctx, c, (PAD_TILE / 2 + (progress > 0 ? 0.24 : 0.12)) * u, 0.46 * u, 0.12 * u, progress > 0 ? PAD_GREEN : WHITE);

  ctx.save();
  ctx.shadowColor = 'rgba(40,24,16,0.35)';
  ctx.shadowBlur = 0.03 * u;
  ctx.shadowOffsetY = 0.025 * u;
  ctx.translate(c - 0.1 * u, c - (kind === 'tower' ? 0.36 : 0.58) * u);
  if (kind === 'tower') drawTowerIcon(ctx, 1.22 * u);
  else {
    ctx.translate(0.1 * u, 0.02 * u);
    drawSwordsIcon(ctx, 0.9 * u);
  }
  ctx.restore();

  const hasCost = cost !== undefined && cost !== null;
  const txt = hasCost ? String(Math.round(cost)) : '';
  const fs = 0.7 * u;
  ctx.font = `900 ${fs}px "Arial Black", "Arial Rounded MT Bold", "DejaVu Sans", Arial, sans-serif`;
  const tw = hasCost ? ctx.measureText(txt).width : 0;
  const coinR = 0.29 * u;
  const gap = 0.1 * u;
  const total = coinR * 2 + (hasCost ? gap + tw : 0);
  const left = c + 0.06 * u - total / 2;
  // Swords take the upper half. The coin and the number sit in the lower half,
  // with the pad's brown between them and the hilts (f=1155).
  const base = c + (kind === 'tower' ? 0.02 : 0.48) * u;
  drawCoinIcon(ctx, left + coinR, base, coinR);
  if (hasCost) {
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    const tx = left + coinR * 2 + gap;
    ctx.strokeStyle = 'rgba(50,34,28,0.5)';
    ctx.lineWidth = 0.1 * u;
    ctx.strokeText(txt, tx, base + 0.045 * u);
    ctx.strokeStyle = WHITE;
    ctx.lineWidth = 0.035 * u;
    ctx.strokeText(txt, tx, base);
    ctx.fillStyle = WHITE;
    ctx.fillText(txt, tx, base);
  }
}

function drawDepotPad(ctx, size, plane) {
  const u = size / plane;
  const c = size / 2;
  const side = 2.6 * u;
  ctx.clearRect(0, 0, size, size);
  ctx.fillStyle = DEPOT_DARK;
  ctx.fillRect(c - side / 2, c - side / 2, side, side);
  // dashed outline: an L at every corner and one dash in the middle of every side
  const h = side / 2 + 0.06 * u;
  const arm = 0.42 * u;
  const dash = 0.38 * u;
  ctx.strokeStyle = WHITE;
  ctx.lineWidth = 0.15 * u;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
    ctx.beginPath();
    ctx.moveTo(c + sx * (h - arm), c + sy * h);
    ctx.arcTo(c + sx * h, c + sy * h, c + sx * h, c + sy * (h - arm), 0.1 * u);
    ctx.lineTo(c + sx * h, c + sy * (h - arm));
    ctx.stroke();
  }
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    ctx.beginPath();
    ctx.moveTo(c + dx * h - dy * dash, c + dy * h - dx * dash);
    ctx.lineTo(c + dx * h + dy * dash, c + dy * h + dx * dash);
    ctx.stroke();
  }
}

/**
 * Flat build pad on the ground. kind: 'tower' | 'swords' | 'depot'.
 * userData.set({ cost, progress }) redraws the pay pads (cached by value).
 */
export function makePad(kind = 'tower') {
  const g = new THREE.Group();
  g.name = `pad-${kind}`;
  const depot = kind === 'depot';
  const plane = depot ? 3.2 : 3.2;
  const size = 512;
  const { ctx, tex } = canvasTex(size);
  const material = new THREE.MeshLambertMaterial({
    map: tex,
    transparent: true,
    depthWrite: false,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(plane, plane), material);
  quad.rotation.x = -Math.PI / 2;
  quad.position.y = 0.02;
  quad.receiveShadow = true;
  quad.castShadow = false;
  quad.renderOrder = 1;
  const turn = new THREE.Group();
  turn.rotation.y = depot ? DEPOT_YAW : kind === 'swords' ? SWORDS_PAD_YAW : PAD_YAW;
  turn.add(quad);
  g.add(turn);

  let key = null;
  const state = { cost: undefined, progress: 0 };
  function set({ cost, progress } = {}) {
    if (depot) return;
    state.cost = cost;
    state.progress = clamp(progress || 0);
    const k = `${cost === undefined || cost === null ? '' : Math.round(cost)}|${Math.round(state.progress * 96)}`;
    if (k === key) return;
    key = k;
    drawPayPad(ctx, size, plane, kind, cost, state.progress);
    tex.needsUpdate = true;
  }
  if (depot) drawDepotPad(ctx, size, plane);
  else set({ cost: kind === 'tower' ? 20 : 50, progress: 0 });
  g.userData.set = set;
  g.userData.kind = kind;
  g.userData.yaw = turn.rotation.y;
  g.userData.size = depot ? 2.6 : PAD_TILE;
  return g;
}

// ---------------------------------------------------------------------------------------------
// 7.–9. Planks: depot pile, carried stack, barricade, debris
// ---------------------------------------------------------------------------------------------

function instanced(geo, material, count, place) {
  const im = new THREE.InstancedMesh(geo, material, count);
  const o = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    place(o, i);
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  }
  im.instanceMatrix.needsUpdate = true;
  im.castShadow = true;
  im.receiveShadow = true;
  im.frustumCulled = false;
  return im;
}

/** Local position of plank i in the pile frame before the baked yaw. 2 columns x 5 rows x 6 layers. */
function pileSlot(i) {
  const layer = Math.floor(i / 10);
  const r = Math.floor((i % 10) / 2);
  const col = i % 2;
  return [
    (col ? 1 : -1) * (PLANK.length / 2 + 0.006) + (hash(i, 3) - 0.5) * 0.03,
    PLANK.height / 2 + layer * PLANK.height,
    (r - 2) * (PLANK.width + 0.005),
  ];
}

/**
 * Stack of short planks on a depot pad: 10 per layer (2 end to end x 5 rows, back row first),
 * 6 layers = 60 planks = a 2.2 x 1.7 x 2.2 block. userData.setCount(n) shows the first n.
 */
export function makePlankPile() {
  const g = new THREE.Group();
  g.name = 'plank-pile';
  const turn = new THREE.Group();
  turn.rotation.y = DEPOT_YAW;
  g.add(turn);
  const im = instanced(logGeo(PLANK.length, PLANK.width, PLANK.height), plankMat(), 60, (o, i) => {
    const [x, y, z] = pileSlot(i);
    o.position.set(x, y, z);
    o.rotation.set(0, (hash(i, 5) - 0.5) * 0.03, 0);
  });
  turn.add(im);
  addOutlines(turn, { color: 0x4a2814, scale: 0.75 });
  const setCount = (n) => {
    im.count = Math.round(clamp(n, 0, 60));
    im.visible = im.count > 0;
  };
  setCount(60);
  g.userData.setCount = setCount;
  g.userData.max = 60;
  g.userData.yaw = DEPOT_YAW;
  /** Centre of plank i in the pile's own coordinates (for planks flying onto / off the pile). */
  g.userData.slot = (i) => new THREE.Vector3(...pileSlot(i)).applyAxisAngle(new THREE.Vector3(0, 1, 0), DEPOT_YAW);
  /** Height of the pile with n planks. */
  g.userData.height = (n) => Math.ceil(clamp(n, 0, 60) / 10) * PLANK.height;
  return g;
}

/**
 * Tall single column of short planks carried on the king's back. Planks lie along X,
 * 0.22 thick; origin at the bottom of the column. userData.setCount(n), n 0..30.
 */
export function makeCarryStack() {
  const g = new THREE.Group();
  g.name = 'carry-stack';
  const { length, width, height } = CARRY_PLANK;
  const im = instanced(logGeo(length, width, height), plankMat(), 30, (o, i) => {
    o.position.set((hash(i, 11) - 0.5) * 0.06, height / 2 + i * height, (hash(i, 12) - 0.5) * 0.04);
    o.rotation.set(0, (hash(i, 13) - 0.5) * 0.1, 0);
  });
  g.add(im);
  addOutlines(g, { color: 0x4a2814, scale: 0.75 });
  const setCount = (n) => {
    im.count = Math.round(clamp(n, 0, 30));
    im.visible = im.count > 0;
  };
  setCount(30);
  g.userData.setCount = setCount;
  g.userData.max = 30;
  g.userData.plankHeight = height;
  g.userData.height = (n) => clamp(n, 0, 30) * height;
  return g;
}

/** Wall of ten long planks stacked on edge, zig-zagging and leaning a little. ~2.4 wide, 2.6 tall. */
export function makeBarricade() {
  const g = new THREE.Group();
  g.name = 'barricade';
  const turn = new THREE.Group();
  turn.rotation.y = BARRICADE_YAW;
  g.add(turn);
  const len = 2.25;
  const h = 0.26;
  const im = instanced(logGeo(len, 0.32, h + 0.02), plankMat(), 10, (o, i) => {
    const y = h / 2 + i * h;
    o.position.set((i % 2 ? 0.09 : -0.09) + (hash(i, 21) - 0.5) * 0.05, y, -y * 0.07 + (hash(i, 22) - 0.5) * 0.03);
    o.rotation.set(0, (hash(i, 23) - 0.5) * 0.05, 0);
  });
  turn.add(im);
  g.userData.yaw = BARRICADE_YAW;
  g.userData.width = 2.4;
  g.userData.height = 2.6;
  return g;
}

/** ~14 short planks lying flat, scattered over about 4 x 2.5 (the smashed barricades). */
export function makePlankDebris(seed = 1) {
  const g = new THREE.Group();
  g.name = 'plank-debris';
  const rnd = mulberry32(seed * 7919 + 13);
  const pts = [];
  for (let i = 0; i < 14; i++) {
    let best = null;
    for (let k = 0; k < 6; k++) {
      const c = [(rnd() - 0.5) * 3.6, (rnd() - 0.5) * 2.1, rnd() * Math.PI];
      const d = Math.min(...pts.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), 9);
      if (!best || d > best.d) best = { c, d };
    }
    pts.push(best.c);
  }
  // short round logs from the smashed barricade, darker than the fresh planks (ref f=1260-1290)
  const im = instanced(logGeo(0.85, 0.3, 0.3), mat(0xa86a50, { vertexColors: true }), 14, (o, i) => {
    const [x, z, a] = pts[i];
    o.position.set(x, 0.15, z);
    o.rotation.set(0, a, 0);
  });
  g.add(im);
  return g;
}

// ---------------------------------------------------------------------------------------------
// 10. Gold mine
// ---------------------------------------------------------------------------------------------

const V3 = (x, y, z) => new THREE.Vector3(x, y, z);

/** Chunky crystal: convex hull of a few jittered points on an ellipsoid, so it has big uneven flat facets. */
function crystalGeo(r, seed, stretch = [1, 1, 1]) {
  const rnd = mulberry32(seed * 977 + 5);
  const pts = [];
  const n = 11;
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const a = i * 2.39996 + rnd() * 0.9;
    const rr = Math.sqrt(1 - y * y);
    const k = 0.8 + rnd() * 0.35;
    pts.push(V3(Math.cos(a) * rr * k * stretch[0] * r, Math.max(-0.55, y) * k * stretch[1] * r, Math.sin(a) * rr * k * stretch[2] * r));
  }
  const g = new ConvexGeometry(pts);
  g.deleteAttribute('uv');
  g.applyMatrix4(_m.makeRotationY(rnd() * 6.28));
  g.computeVertexNormals();
  return g;
}

/** Faceted pyramid crystal: an off-centre apex over a skewed mid ring and a broad base ring. */
function pyramidCrystalGeo(r, seed, stretch = [1, 1, 1]) {
  const rnd = mulberry32(seed * 613 + 11);
  const pts = [V3(0.12 * r, 0.86 * r * stretch[1], -0.05 * r)];
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + rnd() * 0.3;
    const k = 0.9 + rnd() * 0.18;
    pts.push(V3(Math.cos(a) * 1.12 * k * r * stretch[0], -0.55 * r * stretch[1], Math.sin(a) * 1.12 * k * r * stretch[2]));
    const b = a + Math.PI / 6;
    pts.push(V3(Math.cos(b) * 0.84 * k * r * stretch[0], (0.08 + rnd() * 0.1) * r * stretch[1], Math.sin(b) * 0.84 * k * r * stretch[2]));
  }
  const g = new ConvexGeometry(pts);
  g.deleteAttribute('uv');
  g.applyMatrix4(_m.makeRotationY(rnd() * 6.28));
  g.computeVertexNormals();
  return g;
}

export function makeGoldMine() {
  const g = new THREE.Group();
  g.name = 'gold-mine';
  const goldMat = mat(0xffffff, { vertexColors: true });
  const b = new Batch();
  // [x, z, radius, height scale, y lift, seed]
  const chunks = [
    [0.1, -0.15, 1.0, 1.08, 0.5, 1, 1.0, 0.8], // the big central pointed crystal (ref f=1000: ~140 x 140 px)
    [-0.95, 0.3, 0.62, 0.95, 0.3, 2],
    [-1.45, -0.75, 0.55, 0.9, 0.26, 3],
    [-0.55, -1.25, 0.5, 0.85, 0.2, 4],
    [0.5, -1.5, 0.36, 0.8, 0.12, 5],
    [1.6, -0.95, 0.5, 0.95, 0.26, 6],
    [-2.0, 0.55, 0.45, 0.85, 0.18, 7],
    [-0.5, 1.35, 0.46, 0.8, 0.16, 8],
    [0.85, 1.35, 0.42, 0.85, 0.16, 9],
    [1.95, 0.75, 0.32, 0.8, 0.1, 10],
    [-2.3, -0.4, 0.26, 0.8, 0.08, 11],
    [2.25, -0.25, 0.24, 0.8, 0.06, 12],
    [-1.3, 1.55, 0.2, 0.8, 0.05, 13],
  ];
  for (const [x, z, r, hs, y, seed, sx = 1, sz = 0.9] of chunks) {
    // ref f=1000: the big central crystal is a pointed pyramid rather than a rounded block
    const geo = seed === 1 ? pyramidCrystalGeo(r, seed, [sx, hs, sz]) : crystalGeo(r, seed, [sx, hs, sz]);
    geo.translate(x, y, z);
    shadeByNormal(geo, '#c07210', '#f6b41c', '#ffe763', 0.05);
    b.add(geo, goldMat);
  }
  const rocks = [
    [1.55, 0.15, 0.5, 0.2, 21],
    [1.25, 0.95, 0.52, 0.14, 22],
    [-0.1, 1.7, 0.34, 0.06, 23],
    [-1.45, 1.05, 0.3, 0.05, 24],
    [0.9, -1.0, 0.28, 0.05, 25],
  ];
  for (const [x, z, r, y, seed] of rocks) {
    const geo = crystalGeo(r, seed, [1.15, 0.75, 0.9]);
    geo.translate(x, y, z);
    shadeByNormal(geo, '#3e3846', '#615a6a', '#8c8596');
    b.add(geo, goldMat);
  }
  b.build(g);
  addOutlines(g, { color: 0x5a3208, scale: 0.9 });
  return g;
}

// ---------------------------------------------------------------------------------------------
// 11.–12. Coins
// ---------------------------------------------------------------------------------------------

let coinFaceTex = null;
function coinFace() {
  if (coinFaceTex) return coinFaceTex;
  const size = 128;
  const { ctx, tex } = canvasTex(size);
  const c = size / 2;
  const disc = (r, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(c, c, r, 0, Math.PI * 2);
    ctx.fill();
  };
  ctx.fillStyle = '#f0b45a';
  ctx.fillRect(0, 0, size, size);
  // raised rim: lit toward the upper left, shaded lower right
  const rim = ctx.createLinearGradient(0, 0, size, size);
  rim.addColorStop(0, '#fff0a0');
  rim.addColorStop(0.5, '#f8d070');
  rim.addColorStop(1, '#e2a24a');
  ctx.fillStyle = rim;
  ctx.beginPath();
  ctx.arc(c, c, c * 0.99, 0, Math.PI * 2);
  ctx.fill();
  disc(c * 0.8, '#e6a84c');
  disc(c * 0.74, '#f6ca66');
  // embossed crown: shadow down-right, pale highlight up-left, face in between
  const mark = (dx, dy, col) => {
    ctx.fillStyle = col;
    ctx.beginPath();
    const w = c * 0.46;
    const h = c * 0.36;
    ctx.moveTo(c - w + dx, c + h + dy);
    ctx.lineTo(c - w + dx, c - h * 0.55 + dy);
    ctx.lineTo(c - w * 0.5 + dx, c - h * 0.02 + dy);
    ctx.lineTo(c + dx, c - h + dy);
    ctx.lineTo(c + w * 0.5 + dx, c - h * 0.02 + dy);
    ctx.lineTo(c + w + dx, c - h * 0.55 + dy);
    ctx.lineTo(c + w + dx, c + h + dy);
    ctx.closePath();
    ctx.fill();
  };
  mark(3, 4, '#c8873a');
  mark(-2, -2, '#fff6b8');
  mark(0, 0, '#fde486');
  ctx.fillStyle = '#e8b456';
  ctx.fillRect(c - c * 0.46, c + c * 0.16, c * 0.92, c * 0.05);
  coinFaceTex = tex;
  return tex;
}

const COIN_RIM = 0xffa63c;
let coinFaceMaterial = null;
const coinFaceMat = () => {
  if (!coinFaceMaterial) coinFaceMaterial = new THREE.MeshLambertMaterial({ map: coinFace() });
  return coinFaceMaterial;
};

/** Coin body: side wall with a light-to-dark vertical gradient plus a top cap, centred on the origin. */
function coinBodyGeo(bothCaps = false) {
  const { radius: r, height: h } = COIN;
  const side = new THREE.CylinderGeometry(r, r, h, 16, 1, true).toNonIndexed();
  const p = side.attributes.position;
  const col = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) col.fill(p.getY(i) > 0 ? 1.24 : 0.98, i * 3, i * 3 + 3);
  side.setAttribute('color', new THREE.BufferAttribute(col, 3));
  side.deleteAttribute('uv');
  const caps = [];
  const top = new THREE.CircleGeometry(r, 16).toNonIndexed();
  top.rotateX(-Math.PI / 2);
  top.translate(0, h / 2, 0);
  top.deleteAttribute('uv');
  caps.push(tint(top, 1.05));
  if (bothCaps) {
    const bot = new THREE.CircleGeometry(r, 16).toNonIndexed();
    bot.rotateX(Math.PI / 2);
    bot.translate(0, -h / 2, 0);
    bot.deleteAttribute('uv');
    caps.push(tint(bot, 1.05));
  }
  return mergeGeometries([side, ...caps], false);
}

function coinFaceMesh() {
  const o = new THREE.Mesh(new THREE.CircleGeometry(COIN.radius * 0.985, 20), coinFaceMat());
  o.rotation.x = -Math.PI / 2;
  o.receiveShadow = true;
  return o;
}

/** A single coin lying flat, origin at its centre. Radius COIN.radius, thickness COIN.height, faces on both sides. */
export function makeCoin() {
  const g = new THREE.Group();
  g.name = 'coin';
  // loose coins read copper-orange in the air, darker than the lit depot stacks
  g.add(mesh(coinBodyGeo(true), mat(0xe8843a, { vertexColors: true })));
  const top = coinFaceMesh();
  top.position.y = COIN.height / 2 + 0.003;
  const bottom = coinFaceMesh();
  bottom.rotation.x = Math.PI / 2;
  bottom.position.y = -COIN.height / 2 - 0.003;
  g.add(top, bottom);
  addOutlines(g, { color: 0x7a3a12, scale: 0.8 });
  return g;
}

// Four stack positions (a rhombus, as in the reference) in the depot frame before the baked yaw.
const STACK_POS = [
  [-0.41, -0.43],
  [0.43, -0.37],
  [-0.37, 0.41],
  [0.41, 0.46],
];

function coinSlot(i) {
  const s = i % 4;
  const level = Math.floor(i / 4);
  return [
    STACK_POS[s][0] + (hash(i, 41) - 0.5) * 0.035,
    COIN.height / 2 + level * COIN.height,
    STACK_POS[s][1] + (hash(i, 42) - 0.5) * 0.035,
  ];
}

/**
 * Coin stacks on a depot pad. userData.setCount(n), n 0..120. Coins are dealt round-robin onto
 * four stacks (coin i goes to stack i % 4), so 1–3 coins lie singly, ~36 give four stacks of 9
 * and 120 give four stacks of 30 (4.5 tall).
 */
export function makeCoinStacks() {
  const g = new THREE.Group();
  g.name = 'coin-stacks';
  const turn = new THREE.Group();
  turn.rotation.y = DEPOT_YAW;
  g.add(turn);
  const im = instanced(coinBodyGeo(false), mat(COIN_RIM, { vertexColors: true }), 120, (o, i) => {
    const [x, y, z] = coinSlot(i);
    o.position.set(x, y, z);
    o.rotation.set(0, hash(i, 43) * 6.28, 0);
  });
  turn.add(im);
  const faces = STACK_POS.map(() => {
    const f = coinFaceMesh();
    turn.add(f);
    return f;
  });
  const setCount = (n) => {
    n = Math.round(clamp(n, 0, 120));
    im.count = n;
    im.visible = n > 0;
    for (let s = 0; s < 4; s++) {
      const k = Math.floor((n - s + 3) / 4); // coins on stack s
      faces[s].visible = k > 0;
      if (k > 0) {
        const [x, y, z] = coinSlot((k - 1) * 4 + s);
        faces[s].position.set(x, y + COIN.height / 2 + 0.003, z);
        faces[s].rotation.z = -DEPOT_YAW + (hash(s, 44) - 0.5) * 0.5;
      }
    }
  };
  setCount(36);
  g.userData.setCount = setCount;
  g.userData.max = 120;
  g.userData.yaw = DEPOT_YAW;
  /** Centre of coin i in the group's own coordinates (for coins flying onto / off the stacks). */
  g.userData.slot = (i) => new THREE.Vector3(...coinSlot(i)).applyAxisAngle(new THREE.Vector3(0, 1, 0), DEPOT_YAW);
  /** Height of the tallest stack with n coins. */
  g.userData.height = (n) => Math.ceil(clamp(n, 0, 120) / 4) * COIN.height;
  return g;
}

// ---------------------------------------------------------------------------------------------
// 13.–16. Dead tree, cactus, rock, crate
// ---------------------------------------------------------------------------------------------

const TREE = 0xf2c9b4;
const TREE_DARK = 0xc0917c;

let footMat = null;
let footG = null;
const footGeo = () => footG || (footG = new THREE.PlaneGeometry(2.2, 2.2).rotateX(-Math.PI / 2));
/** Submerged sand mound and shadow seen through the water around a trunk foot (hidden under dry sand). */
function footMaterial() {
  if (footMat) return footMat;
  const S = 128;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const x = c.getContext('2d');
  const gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
  gr.addColorStop(0, 'rgba(40,85,170,0.75)');
  gr.addColorStop(0.18, 'rgba(225,135,95,0.75)');
  gr.addColorStop(0.45, 'rgba(225,140,105,0.35)');
  gr.addColorStop(1, 'rgba(225,150,120,0)');
  x.fillStyle = gr;
  x.fillRect(0, 0, S, S);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  footMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  return footMat;
}

/** Bare, leaning trunk with a blunt broken top and a scatter of thin twigs. variant 0–3: 3.2–4.3 tall. */
export function makeDeadTree(variant = 0) {
  const v = ((variant % 4) + 4) % 4;
  const g = new THREE.Group();
  g.name = 'dead-tree';
  const H = [3.75, 3.25, 4.3, 4.0][v];
  const leanX = [0.07, -0.05, 0.04, -0.08][v];
  const leanZ = [-0.03, 0.02, -0.05, 0.03][v];
  const r0 = [0.25, 0.23, 0.26, 0.24][v];
  const at = (u) => [leanX * H * u * (0.6 + 0.4 * u) + Math.sin(u * 4 + v) * 0.04 * u, H * u, leanZ * H * u];
  const geo = new THREE.CylinderGeometry(r0 * 0.14, r0, H, 7, 10);
  geo.translate(0, H / 2, 0);
  geo.rotateY(0.3 + v * 0.4);
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const light = new THREE.Color(TREE);
  const dark = new THREE.Color(TREE_DARK);
  for (let i = 0; i < p.count; i++) {
    const u = p.getY(i) / H;
    const ang = Math.atan2(p.getZ(i), p.getX(i));
    const flare = 1 + 0.5 * Math.max(0, 1 - u * 6) ** 1.5 + 0.06 * Math.sin(ang * 3 + u * 9 + v);
    const [ox, , oz] = at(u);
    p.setXYZ(i, p.getX(i) * flare + ox, p.getY(i), p.getZ(i) * flare + oz);
    // vertical bark furrows and a few darker rings
    const k = clamp(0.5 + 0.35 * Math.sin(ang * 7 + v) + 0.4 * (hash(Math.round(u * 10), 61 + v) > 0.75 ? 1 : 0) - 0.3 * u);
    _c.copy(light).lerp(dark, k * 0.5);
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const b = new Batch();
  const trunk = geo.toNonIndexed();
  trunk.computeVertexNormals();
  const vc = mat(0xffffff, { vertexColors: true });
  b.add(trunk, vc);
  const n = 6 + (v % 3);
  for (let i = 0; i < n; i++) {
    const u = 0.32 + 0.62 * ((i + hash(i, 62 + v) * 0.6) / n);
    const a = i * 2.4 + v * 1.3;
    const len = (0.28 + hash(i, 63 + v) * 0.32) * (1.1 - u * 0.4);
    const up = 0.45 + hash(i, 64 + v) * 0.5;
    const [x, y, z] = at(u);
    const r = r0 * (1 - u * 0.58);
    const dir = [Math.cos(a) * Math.cos(up), Math.sin(up), Math.sin(a) * Math.cos(up)];
    const a1 = [x + dir[0] * r * 0.6, y, z + dir[2] * r * 0.6];
    const cone = new THREE.CylinderGeometry(0.008, 0.032, len, 4, 1);
    cone.translate(0, len / 2, 0);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(...dir));
    cone.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...a1), q, new THREE.Vector3(1, 1, 1)));
    b.add(cone, TREE);
  }
  b.build(g);
  addOutlines(g, { color: 0x4a2c22, scale: 0.9 });
  const foot = new THREE.Mesh(footGeo(), footMaterial());
  foot.position.set(0, 0.012, 0);
  foot.userData.noOutline = true;
  foot.renderOrder = 0;
  g.add(foot);
  g.userData.height = H;
  return g;
}

const CACTUS = 0x7eb0a0;
const CACTUS_RIB = 0xa4d0be;

function ribbed(geo, ribs, amp) {
  const p = geo.attributes.position;
  const col = new Float32Array(p.count * 3);
  const base = new THREE.Color(CACTUS);
  const light = new THREE.Color(CACTUS_RIB);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const k = Math.cos(Math.atan2(z, x) * ribs);
    const f = 1 + amp * k;
    p.setXYZ(i, x * f, p.getY(i), z * f);
    _c.copy(base).lerp(light, clamp(k * 0.5 + 0.5) ** 2);
    col[i * 3] = _c.r;
    col[i * 3 + 1] = _c.g;
    col[i * 3 + 2] = _c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function spine(b, x, y, z, dx, dy, dz) {
  const s = new THREE.ConeGeometry(0.016, 0.1, 3);
  s.translate(0, 0.05, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), new THREE.Vector3(dx, dy, dz).normalize());
  s.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(1, 1, 1)));
  b.add(tint(s, 1), mat(0xf4f6ee, { vertexColors: true }));
}

function addSaguaro(b, ox, oz, s = 1) {
  const cm = mat(0xffffff, { vertexColors: true });
  const col = (r, len, x, y, z, rot) => {
    const geo = ribbed(new THREE.CapsuleGeometry(r, len, 3, 16), 8, 0.07);
    xform(geo, { pos: [ox + x * s, y * s, oz + z * s], rot, scale: s });
    b.add(geo, cm);
  };
  col(0.24, 1.15, 0, 0.7, 0);
  // arms: a short horizontal elbow and an upright end
  col(0.13, 0.26, -0.33, 0.55, 0.02, [0, 0, Math.PI / 2]);
  col(0.14, 0.42, -0.5, 0.86, 0.02);
  col(0.12, 0.22, 0.31, 0.86, -0.02, [0, 0, Math.PI / 2]);
  col(0.125, 0.3, 0.46, 1.1, -0.02);
  for (let i = 0; i < 12; i++) {
    const a = hash(i, 51) * 6.28;
    const y = 0.25 + hash(i, 52) * 1.2;
    spine(b, ox + Math.cos(a) * 0.25 * s, y * s, oz + Math.sin(a) * 0.25 * s, Math.cos(a), 0.3, Math.sin(a));
  }
  for (let i = 0; i < 4; i++) {
    const a = i * 1.57 + 0.4;
    spine(b, ox + Math.cos(a) * 0.1 * s, 1.5 * s, oz + Math.sin(a) * 0.1 * s, Math.cos(a) * 0.5, 1, Math.sin(a) * 0.5);
  }
}

function addBarrel(b, ox, oz, r = 0.45, seed = 0) {
  const cm = mat(0xffffff, { vertexColors: true });
  const geo = ribbed(new THREE.SphereGeometry(r, 20, 10), 10, 0.07);
  xform(geo, { pos: [ox, r * 0.62, oz], scale: [1, 0.95, 1], rot: [0, seed, 0] });
  b.add(geo, cm);
  for (let i = 0; i < 14; i++) {
    const a = ((i % 10) / 10) * 6.283 + seed;
    const e = 0.25 + hash(i + seed * 9, 53) * 1.0;
    const d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)];
    spine(b, ox + d[0] * r * 1.03, r * 0.62 + d[1] * r * 0.95, oz + d[2] * r * 1.03, d[0], d[1], d[2]);
  }
}

/** Desert plant. variant 0 = saguaro with two arms (1.6 tall), 1 = barrel cactus (0.9), 2 = group. */
export function makeCactus(variant = 0) {
  const g = new THREE.Group();
  g.name = 'cactus';
  const b = new Batch();
  if (variant === 1) addBarrel(b, 0, 0, 0.47, 0);
  else if (variant === 2) {
    addBarrel(b, -0.55, -0.75, 0.5, 1);
    addBarrel(b, 0.0, 0.0, 0.36, 2);
    addSaguaro(b, 0.35, 0.95, 1);
  } else addSaguaro(b, 0, 0, 1);
  b.build(g);
  g.traverse((o) => {
    if (o.isMesh && o.material.color && o.material.color.getHex() === 0xf4f6ee) o.userData.noOutline = true;
  });
  addOutlines(g, { color: 0x24403a, scale: 0.85 });
  return g;
}

/** Small orange-brown low-poly rock, about 1.0 wide (meant to poke out of the water). */
export function makeRock(variant = 0) {
  const g = new THREE.Group();
  g.name = 'rock';
  const b = new Batch();
  const m = mat(0xffffff, { vertexColors: true });
  if (variant === 4) {
    // tall pale block standing in the water, seen through the haze (no outline)
    const geo = crystalGeo(0.55, 97, [0.9, 1.5, 0.8], 0.25);
    geo.translate(0, 0.2, 0);
    shadeByNormal(geo, '#7f8fc0', '#b8b0c4', '#d8c0c4');
    b.add(geo, m);
    b.build(g);
    return g;
  }
  const v = ((variant % 4) + 4) % 4;
  const lumps = [
    [0, 0, 0.5, 0.2],
    [0.38, 0.12, 0.26, 0.05],
    [-0.3, -0.2, 0.22, 0.03],
  ];
  const n = v === 1 ? 1 : v === 3 ? 2 : 3;
  for (let i = 0; i < n; i++) {
    const [x, z, r, y] = lumps[i];
    const geo = crystalGeo(r, 60 + v * 7 + i, [1.0, [0.7, 0.9, 0.6, 0.8][v], 0.85], 0.3);
    geo.translate(x, y, z);
    shadeByNormal(geo, '#a8603c', '#d98a5c', '#f2b184');
    b.add(geo, m);
  }
  b.build(g);
  addOutlines(g, { color: 0x5a2c1a, scale: 0.85 });
  return g;
}

/** Small crate, 0.7 cube. variant 0 = grey-brown (the two beside the enemy camp), 1 = light wood. */
export function makeCrate(variant = 0) {
  const g = new THREE.Group();
  g.name = 'crate';
  const b = new Batch();
  addCrate(b, 0, 0, 0, 0.7, variant ? 0.5 : 0.35, variant);
  b.build(g);
  return g;
}

/** Adds a framed crate of the given size to a Batch (bottom centre at x, y, z). */
export function addCrate(b, x, y, z, size = 0.7, yaw = 0, variant = 0) {
  const body = [0x7d6c74, 0xc98a66, 0xb8645e][variant];
  const frame = [0x9a8990, 0xe0a47c, 0xcc7c6e][variant];
  const s = size;
  const t = s * 0.14;
  const parts = new Batch();
  parts.box(s - t * 0.8, s - t * 0.8, s - t * 0.8, body, { pos: [0, s / 2, 0] });
  const h = s / 2 - t / 2;
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      parts.rbox(t, s, t, frame, { pos: [sx * h, s / 2, sz * h], r: 0.02 });
      parts.rbox(s, t, t, frame, { pos: [0, s / 2 + sx * h, sz * h], r: 0.02 });
      parts.rbox(t, t, s, frame, { pos: [sx * h, s / 2 + sz * h, 0], r: 0.02 });
    }
  }
  for (const [key, geos] of parts.parts) for (const geo of geos) b.add(xform(geo, { pos: [x, y, z], rot: [0, yaw, 0] }), key);
  return b;
}

// ---------------------------------------------------------------------------------------------
// Preview demos
// ---------------------------------------------------------------------------------------------

function row(items, gap = 3) {
  const g = new THREE.Group();
  items.forEach((o, i) => {
    o.position.x = (i - (items.length - 1) / 2) * gap;
    g.add(o);
  });
  return g;
}

function padDemo(kind, cost0) {
  const pad = makePad(kind);
  return {
    object: pad,
    update(t) {
      const p = [0, 0.45, 1][Math.floor(t) % 3];
      pad.userData.set({ cost: Math.round(cost0 * (1 - p)), progress: p });
    },
  };
}

function onDepot(o) {
  const g = new THREE.Group();
  g.add(makePad('depot'), o);
  return g;
}

export const demos = {
  padTower: () => padDemo('tower', 20),
  padSwords: () => padDemo('swords', 50),
  padDepot: () => makePad('depot'),
  pads: () => {
    const a = makePad('tower');
    const b = makePad('tower');
    b.userData.set({ cost: 9, progress: 0.55 });
    const c = makePad('swords');
    const d = makePad('swords');
    d.userData.set({ cost: 0, progress: 1 });
    const e = makePad('depot');
    return row([a, b, c, d, e], 3.6);
  },
  plankPile: () => {
    const pile = makePlankPile();
    return {
      object: onDepot(pile),
      update(t) {
        pile.userData.setCount([60, 1, 6, 13, 30][Math.floor(t) % 5]);
      },
    };
  },
  plankPiles: () => {
    const counts = [1, 6, 13, 60];
    return row(
      counts.map((n) => {
        const pile = makePlankPile();
        pile.userData.setCount(n);
        return onDepot(pile);
      }),
      4.2
    );
  },
  carryStack: () => {
    const a = makeCarryStack();
    a.userData.setCount(14);
    const b = makeCarryStack();
    const c = makeCarryStack();
    c.userData.setCount(4);
    return row([c, a, b], 2.5);
  },
  barricade: () => row([makeBarricade(), makeBarricade()], 3.4),
  debris: () => makePlankDebris(1),
  goldMine: () => makeGoldMine(),
  coinStacks: () => {
    const counts = [1, 3, 36, 120];
    return row(
      counts.map((n) => {
        const s = makeCoinStacks();
        s.userData.setCount(n);
        return onDepot(s);
      }),
      4.2
    );
  },
  coinStacksCycle: () => {
    const s = makeCoinStacks();
    return {
      object: onDepot(s),
      update(t) {
        s.userData.setCount([36, 1, 3, 20, 120][Math.floor(t) % 5]);
      },
    };
  },
  coin: () => {
    const a = makeCoin();
    a.position.y = 0.08;
    const b = makeCoin();
    b.position.y = 0.6;
    b.rotation.x = 1.1;
    return row([a, b], 1.6);
  },
  deadTree: () => row([0, 1, 2, 3].map((v) => makeDeadTree(v)), 2.4),
  cactus: () => row([0, 1, 2].map((v) => makeCactus(v)), 2.6),
  rock: () => row([0, 1, 2, 3].map((v) => makeRock(v)), 2),
  crate: () => row([makeCrate(0), makeCrate(1)], 1.6),
  small: () => {
    const g = new THREE.Group();
    const items = [makeCactus(0), makeCactus(1), makeCactus(2), makeRock(0), makeRock(1), makeCrate(0), makeCrate(1), makeCoin()];
    items.forEach((o, i) => {
      o.position.set(((i % 4) - 1.5) * 2.6, 0, Math.floor(i / 4) * 2.6 - 1.3);
      g.add(o);
    });
    return g;
  },
};
