// Procedural buildings of the gameplay part: crossbow tower, barracks, enemy hall, town hall, cottage.
// Every factory returns a THREE.Group with its origin on the ground at the centre of the footprint,
// already turned the way the building appears in the reference (rotation.y = 0 reproduces that look).
import * as THREE from 'three';
import { mat } from '../core/mat.js';
import { hash, lerp } from '../core/util.js';
import { Batch, addCrate, tint, xform } from './props.js';
import { addOutlines } from '../core/outline.js';

const DEG = Math.PI / 180;

export const TEAM_COLORS = { blue: 0x4480ea, red: 0xc72b3e };
// the tiled barracks roof is a purer azure than the Town Hall's cobalt in the ref's daylight frames (f=1200-1350)
const BARRACKS_COLORS = { ...TEAM_COLORS, blue: 0x1c86e4 };

/** Yaw baked into each building (radians about +Y; positive turns the local +Z "front" toward screen right). */
export const TOWER_YAW = 40 * DEG;
export const BARRACKS_YAW = 38 * DEG;
export const CAMP_HOUSE_YAW = 47 * DEG;
export const HALL_YAW = 50 * DEG;
export const TOWNHALL_YAW = 38 * DEG;
/** Direction of the tower crossbow at rotation.y = 0, as an angle from -Z toward -X (up-left on screen). */
export const TOWER_AIM0 = 50 * DEG;

const WOOD = 0xf0aa6c; // light structural timber
const WOOD_PALE = 0xdea885; // deck planks
const WOOD_DARK = 0xb87c60; // ladders, stilts
const WOOD_RED = 0xa9695a; // enemy-camp stilts and stairs
const BEAM = 0xe2a262; // roof frame beams
const STONE = 0x9d97a8;
const STONE_LIGHT = 0xd9d6de;
const STONE_DARK = 0x7f7887;
const WALL = 0xf2e6dc;
const WALL_GREY = 0xe2e0e6;
const GLASS = 0x3b3948;
const GOLD = 0xffd630;
const BUILDING_LINE = 0x22243a;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const yAxis = V(0, 1, 0);
const turnY = (p, a) => p.clone().applyAxisAngle(yAxis, a);

// ---------------------------------------------------------------------------------------------
// Roof helpers
// ---------------------------------------------------------------------------------------------

function pushTri(pos, a, b, c) {
  pos.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
}

function finish(pos, col) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  return g;
}

const TILE_DARK = [0.45, 0.62, 0.82];
const TILE_LIGHT = [1.45, 1.42, 1.12];

/**
 * One roof slope covered with rows of rounded, overlapping tiles.
 * Local frame: X across the slope, +Y out of the roof, Z from the top edge (0) down to the eave.
 * rowWidth may be a function of the row index (hip roofs get narrower toward the top).
 * Vertex colours hold a per-tile tint that multiplies the (team) material colour.
 */
function tileSlopeGeo({ rows, rowWidth, length, tile = 0.62, seed = 1, thick = 0.1, lift = 0.1, drop = 0.14, vary = 0 }) {
  const pos = [];
  const col = [];
  const rp = length / rows;
  const K = 5;
  for (let r = 0; r < rows; r++) {
    const w = typeof rowWidth === 'function' ? rowWidth(r) : rowWidth;
    const n = Math.max(1, Math.round(w / tile));
    const tw = w / n;
    const stagger = r % 2 === 1;
    const count = stagger ? n + 1 : n;
    for (let i = 0; i < count; i++) {
      const x0 = Math.max(-w / 2, -w / 2 + (i - (stagger ? 0.5 : 0)) * tw);
      const x1 = Math.min(w / 2, -w / 2 + (i + (stagger ? 0.5 : 1)) * tw);
      if (x1 - x0 < 0.02) continue;
      const h = hash(r * 37 + i, seed);
      const h2 = hash(r * 53 + i * 7, seed + 9);
      const z0 = r === 0 ? 0 : r * rp - rp * 0.3;
      const z1 = (r + 1) * rp + (r === rows - 1 ? drop : rp * 0.1) + (h2 - 0.5) * rp * 0.14;
      const rx = (x1 - x0) / 2;
      const ra = Math.min(tw * 0.42, (z1 - z0) * 0.5);
      const xc = (x0 + x1) / 2;
      const yTop = (z) => 0.015 + thick * 0.5 + ((z - z0) / (z1 - z0)) * (thick * 0.5 + lift * (0.75 + h2 * 0.5));
      const out = [[x0, z0], [x1, z0]];
      for (let k = 0; k <= K; k++) {
        const a = (Math.PI * k) / K;
        out.push([xc + rx * Math.cos(a), z1 - ra + ra * Math.sin(a)]);
      }
      const P = out.map(([x, z]) => [x, yTop(z), z]);
      const t = h > 0.84 ? 0.85 : 0.3 - vary * 0.2 + h * (0.3 + vary * 0.4);
      const c = [lerp(TILE_DARK[0], TILE_LIGHT[0], t), lerp(TILE_DARK[1], TILE_LIGHT[1], t), lerp(TILE_DARK[2], TILE_LIGHT[2], t)];
      // shaded under the row above, brightest along the rounded lower lip
      const shade = (q) => {
        const f = (q[2] - z0) / (z1 - z0);
        const k = 0.56 - vary * 0.16 + (0.62 + vary * 0.16) * Math.min(1, f * 1.4) - 0.14 * Math.max(0, f - 0.85) / 0.15;
        col.push(c[0] * k, c[1] * k, c[2] * k);
      };
      for (let k = 1; k < P.length - 1; k++) {
        pushTri(pos, P[0], P[k + 1], P[k]);
        shade(P[0]);
        shade(P[k + 1]);
        shade(P[k]);
      }
      const mid = pos.length;
      for (let k = 1; k < P.length; k++) {
        const a = P[k];
        const b = P[(k + 1) % P.length];
        const a0 = [a[0], 0, a[2]];
        const b0 = [b[0], 0, b[2]];
        pushTri(pos, a, b, b0);
        pushTri(pos, a, b0, a0);
      }
      for (let k = 0; k < (pos.length - mid) / 3; k++) col.push(c[0] * 0.5, c[1] * 0.56, c[2] * 0.74);
    }
  }
  return finish(pos, col);
}

/**
 * One roof slope made of boards running down the slope (enemy-camp style). Same local frame as
 * tileSlopeGeo.
 */
function plankSlopeGeo({ width, length, planks, seed = 1, thick = 0.09, drop = 0.14 }) {
  const pos = [];
  const col = [];
  const pw = width / planks;
  for (let i = 0; i < planks; i++) {
    const h = hash(i, seed);
    const x0 = -width / 2 + i * pw + 0.02;
    const x1 = x0 + pw - 0.04;
    const z0 = -0.02;
    const z1 = length + drop + (h - 0.5) * 0.22;
    const y1 = 0.02 + thick + (hash(i, seed + 3) - 0.5) * 0.05;
    const c = lerp(0.74, 1.1, hash(i, seed + 5));
    const quad = (a, b, cc, d, s) => {
      pushTri(pos, a, b, cc);
      pushTri(pos, a, cc, d);
      for (let k = 0; k < 6; k++) col.push(c * s, c * s, c * s);
    };
    const A = [x0, y1, z0];
    const B = [x1, y1, z0];
    const C = [x1, y1, z1];
    const D = [x0, y1, z1];
    const A0 = [x0, 0, z0];
    const B0 = [x1, 0, z0];
    const C0 = [x1, 0, z1];
    const D0 = [x0, 0, z1];
    quad(A, D, C, B, 1);
    quad(D, D0, C0, C, 0.8);
    quad(A, A0, D0, D, 0.74);
    quad(C, C0, B0, B, 0.74);
    quad(B, B0, A0, A, 0.8);
  }
  return finish(pos, col);
}

/**
 * Places a slope geometry: `top` is the centre of its top edge, `down` the direction from the top
 * edge to the eave, `along` the direction of the top edge.
 */
function placeSlope(geo, top, down, along) {
  const D = down.clone().normalize();
  let N = new THREE.Vector3().crossVectors(D, along).normalize();
  if (N.y < 0) N.negate();
  const A = new THREE.Vector3().crossVectors(N, D).normalize();
  geo.applyMatrix4(new THREE.Matrix4().makeBasis(A, N, D).setPosition(top));
  return geo;
}

/** Triangular gable prism: base width w along X, height h, thickness t along Z, base centred at the origin. */
function gableGeo(w, h, t) {
  const s = new THREE.Shape();
  s.moveTo(-w / 2, 0);
  s.lineTo(w / 2, 0);
  s.lineTo(0, h);
  s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: t, bevelEnabled: false });
  g.translate(0, 0, -t / 2);
  g.clearGroups();
  return g;
}

/** Gable roof with the ridge along local X or Z. Adds both slopes to the batch under the team material. */
function gableRoof(b, teamMat, { axis = 'z', ridgeY, eaveY, half, length, center = [0, 0], style = 'tiles', seed = 1, tile = 0.62, rows, planks, lift, thick, vary }) {
  const slopeLen = Math.hypot(half, ridgeY - eaveY);
  for (const s of [-1, 1]) {
    const geo =
      style === 'tiles'
        ? tileSlopeGeo({ rows: rows || Math.max(2, Math.round(slopeLen / 0.56)), rowWidth: length, length: slopeLen, tile, seed: seed + (s > 0 ? 17 : 0), ...(lift ? { lift } : {}), ...(vary ? { vary } : {}) })
        : plankSlopeGeo({ width: length, length: slopeLen, planks: planks || Math.round(length / 0.5), seed: seed + (s > 0 ? 17 : 0), ...(thick ? { thick } : {}) });
    const top = axis === 'z' ? V(center[0], ridgeY, center[1]) : V(center[0], ridgeY, center[1]);
    const down = axis === 'z' ? V(s * half, eaveY - ridgeY, 0) : V(0, eaveY - ridgeY, s * half);
    const along = axis === 'z' ? V(0, 0, 1) : V(1, 0, 0);
    b.add(placeSlope(geo, top, down, along), teamMat);
    // dark underlay so nothing shows through between tiles / boards
    const slab = new THREE.BoxGeometry(length - 0.04, 0.05, slopeLen);
    slab.translate(0, -0.03, slopeLen / 2);
    b.add(tint(placeSlope(slab, top, down, along).toNonIndexed(), 0.55, 0.62, 0.72), teamMat);
  }
}

/** Window facing +Z before `yaw`; centre at (x, y, z). */
function addWindow(b, x, y, z, w, h, yaw = 0, frame = STONE_DARK, glass = GLASS) {
  const parts = new Batch();
  const t = 0.09;
  parts.box(w + t * 2, h + t * 2, 0.1, frame, { pos: [0, 0, 0] });
  parts.box(w, h, 0.04, glass, { pos: [0, 0, 0.04] });
  parts.box(t * 0.6, h, 0.05, frame, { pos: [0, 0, 0.05] });
  parts.box(w, t * 0.6, 0.05, frame, { pos: [0, 0, 0.05] });
  parts.box(w + t * 3.4, t, 0.16, frame, { pos: [0, -h / 2 - t, 0.02] });
  for (const [key, geos] of parts.parts) for (const geo of geos) b.add(xform(geo, { pos: [x, y, z], rot: [0, yaw, 0] }), key);
}

/** Crown-topped shield emblem facing +Z before `yaw`, centred at (x, y, z). */
function addCrownShield(b, x, y, z, s = 1, yaw = 0) {
  const sh = new THREE.Shape();
  const w = 0.42 * s;
  const h = 0.5 * s;
  sh.moveTo(-w, h);
  sh.lineTo(-w, -h * 0.35);
  sh.quadraticCurveTo(-w, -h, 0, -h * 1.1);
  sh.quadraticCurveTo(w, -h, w, -h * 0.35);
  sh.lineTo(w, h);
  sh.lineTo(w * 0.52, h);
  sh.lineTo(w * 0.52, h * 0.55);
  sh.lineTo(w * 0.24, h * 0.55);
  sh.lineTo(w * 0.24, h * 1.18);
  sh.lineTo(-w * 0.24, h * 1.18);
  sh.lineTo(-w * 0.24, h * 0.55);
  sh.lineTo(-w * 0.52, h * 0.55);
  sh.lineTo(-w * 0.52, h);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: 0.1 * s, bevelEnabled: true, bevelThickness: 0.03 * s, bevelSize: 0.03 * s, bevelSegments: 1, curveSegments: 4 });
  g.clearGroups();
  b.add(xform(g, { pos: [x, y, z], rot: [0, yaw, 0] }), mat(GOLD, { emissive: 0x5a3c00 }));
}

/** Sword lying in the XY plane, tip toward +Y, centred on its guard; z = thickness direction. */
function swordGeo(b, m4, { blade = 1.0, width = 0.34, bladeColor = 0xf6f7f5, hiltColor = GOLD, thick = 0.09, hilt = 1 }) {
  const sh = new THREE.Shape();
  sh.moveTo(-width / 2, 0);
  sh.lineTo(width / 2, 0);
  sh.lineTo(width * 0.56, blade * 0.62);
  sh.lineTo(0, blade);
  sh.lineTo(-width * 0.56, blade * 0.62);
  sh.closePath();
  const g = new THREE.ExtrudeGeometry(sh, { depth: thick, bevelEnabled: false });
  g.clearGroups();
  g.translate(0, 0.05, 0);
  b.add(g.applyMatrix4(m4), bladeColor);
  const part = (w, h, y, t = thick * 1.5) => {
    const p = new THREE.BoxGeometry(w, h, t);
    p.translate(0, y, t / 2);
    b.add(p.applyMatrix4(m4), hiltColor);
  };
  part(width * 1.9, 0.15 * hilt, 0);
  part(0.13 * hilt, 0.34 * hilt, -0.22 * hilt);
  part(0.26 * hilt, 0.15 * hilt, -0.42 * hilt);
}

function teamMaterial(team, colors = TEAM_COLORS) {
  const m = mat(colors[team] ?? colors.blue, { unique: true, vertexColors: true });
  m.userData.team = true;
  return m;
}

function teamApi(g, teamMat, team, colors = TEAM_COLORS) {
  g.userData.team = team;
  g.userData.setTeam = (t) => {
    g.userData.team = t;
    teamMat.color.set(colors[t] ?? colors.blue);
  };
}

// ---------------------------------------------------------------------------------------------
// 1. Crossbow watchtower
// ---------------------------------------------------------------------------------------------

function crossbowParts() {
  const b = new Batch();
  // inner frame: aims along -Z; golden-wood tiller, blue only at the prod wrap (sheet 09)
  b.rbox(0.3, 0.2, 1.75, 0xca8e66, { pos: [0, 0, -0.08], r: 0.06 });
  b.rbox(0.36, 0.28, 0.5, 0xb47f59, { pos: [0, -0.02, 0.62], r: 0.11 });
  b.box(0.2, 0.05, 1.3, 0xe7aa77, { pos: [0, 0.11, -0.2] });
  // the ref bow is a thick wooden arc, flat across the middle, its tips hooked back toward the string (f=420-480)
  const pts = [];
  for (let i = 0; i <= 16; i++) {
    const s = -1 + (2 * i) / 16;
    const k = Math.abs(s);
    pts.push(V(1.16 * s * (1 - 0.08 * k ** 6), 0.02, -0.8 + 0.5 * k ** 1.6 + 0.4 * k ** 7));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const bow = new THREE.TubeGeometry(curve, 24, 0.1, 7, false);
  b.add(bow, 0xe2a468);
  const wrapPts = pts.filter((p) => Math.abs(p.x) < 0.5);
  const wrap = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(wrapPts), 8, 0.14, 6, false);
  b.add(wrap, 0x1a76e4);
  const tip = pts[pts.length - 1];
  for (const s of [-1, 1]) {
    b.rbox(0.22, 0.2, 0.22, 0xe2a468, { pos: [tip.x * s, 0.02, tip.z + 0.02], r: 0.08 });
    b.beam([tip.x * s * 0.98, 0.03, tip.z], [0, 0.1, 0.42], 0.035, 0.035, 0xf6eede, { r: 0 });
  }
  return b;
}

/**
 * Wooden crossbow watchtower on a tapered stone base. 2.25 wide, deck at y = 4.0, ~5.1 tall.
 * Children: 'crossbow' (pivot at the swivel; aim with rotation.y) with a child 'arrow'.
 */
const BASE_TWIST = -21 * DEG;

export function makeTower() {
  const g = new THREE.Group();
  g.name = 'tower';
  const body = new THREE.Group();
  body.rotation.y = TOWER_YAW;
  // ref f=480: base 148 px wide by 188 tall against 27 px fence posts
  const W = 1.07;
  body.scale.set(W, 1, W);
  g.add(body);
  const b = new Batch();

  // stone base: square frustum with pale edges and a dark hollow, turned on its own so a face
  // rather than a corner leads toward the camera (ref f=400/480)
  const baseH = 1.49;
  const bw = 2.1 / 2;
  const tw = 1.76 / 2;
  const sb = new Batch();
  const frustum = new THREE.CylinderGeometry(tw * Math.SQRT2, bw * Math.SQRT2, baseH, 4, 1).toNonIndexed();
  frustum.rotateY(Math.PI / 4);
  frustum.translate(0, baseH / 2, 0);
  frustum.computeVertexNormals();
  sb.add(frustum, STONE);
  sb.box(tw * 2 + 0.04, 0.07, tw * 2 + 0.04, STONE_LIGHT, { pos: [0, baseH, 0] });
  sb.box(1.1, 0.08, 1.1, 0x4f4553, { pos: [0, baseH + 0.01, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) sb.beam([sx * bw, 0, sz * bw], [sx * tw, baseH, sz * tw], 0.1, 0.1, STONE_LIGHT, { r: 0, extra: 0.04 });
  }
  const stone = new THREE.Group();
  stone.rotation.y = BASE_TWIST;
  sb.build(stone);
  body.add(stone);

  // legs, braces
  const L = 0.6;
  const y0 = baseH;
  const deckY = 4.0;
  const y1 = deckY - 0.22;
  // the ref's tower frame is a paler, less orange tan than the shared timber
  const TW = 0xf6c08e;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.rbox(0.4, y1 - y0 + 0.1, 0.4, TW, { pos: [sx * L, (y0 + y1) / 2, sz * L], r: 0.05 });
  const ym = (y0 + y1) / 2 + 0.05;
  const sides = [
    [[-L, 0, L], [L, 0, L]],
    [[L, 0, L], [L, 0, -L]],
    [[L, 0, -L], [-L, 0, -L]],
    [[-L, 0, -L], [-L, 0, L]],
  ];
  for (const [a, c] of sides) {
    const at = (p, y) => [p[0] * 0.98, y, p[2] * 0.98];
    b.beam(at(a, ym), at(c, ym), 0.16, 0.24, TW);
    b.beam(at(a, y0 + 0.12), at(c, ym - 0.1), 0.1, 0.16, 0xecb27e);
    b.beam(at(c, y0 + 0.12), at(a, ym - 0.1), 0.1, 0.16, 0xe2a874);
    b.beam(at(a, ym + 0.12), at(c, y1 - 0.12), 0.1, 0.16, 0xecb27e);
  }

  // deck: four planks along X on two joists
  const DK = 1.18;
  for (const sx of [-1, 1]) b.box(0.2, 0.16, 1.5 * DK, TW, { pos: [sx * L, y1 + 0.02, 0] });
  // the ref's plank seams are soft grooves, not inked: planks skip the outline, an inked slab under them keeps the deck's silhouette
  b.box(1.66 * DK, 0.16, 1.62 * DK, WOOD_PALE, { pos: [0, deckY - 0.14, 0] });
  const pb = new Batch();
  for (let i = 0; i < 4; i++) {
    const len = (1.66 + hash(i, 71) * 0.16) * DK;
    pb.rbox(len, 0.2, 0.41 * DK, WOOD_PALE, { pos: [(hash(i, 72) - 0.5) * 0.1, deckY - 0.1, (i - 1.5) * 0.42 * DK], r: 0.05 });
  }
  for (const o of pb.build(body)) o.userData.noOutline = true;

  // ladder on the front (+Z) face, right of centre
  const lx = [-0.22, 0.42];
  const lTop = deckY + 0.15;
  const lz0 = 1.32;
  const lz1 = 0.92;
  for (const x of lx) b.beam([x, 0, lz0], [x, lTop, lz1], 0.12, 0.15, WOOD_DARK);
  for (let i = 0; i < 9; i++) {
    const u = (i + 0.7) / 9.6;
    b.box(lx[1] - lx[0], 0.09, 0.08, WOOD_DARK, { pos: [(lx[0] + lx[1]) / 2, lTop * u, lz0 - (lz0 - lz1) * u] });
  }

  // swivel post
  const swivel = V(-0.1, deckY, -0.22);
  b.rbox(0.36, 0.34, 0.36, 0x949aa6, { pos: [swivel.x, deckY + 0.17, swivel.z], r: 0.05 });
  b.build(body);

  const crossbow = new THREE.Group();
  crossbow.name = 'crossbow';
  crossbow.position.copy(turnY(V(swivel.x * W, 0, swivel.z * W), TOWER_YAW)).setY(deckY + 0.46);
  const aim = new THREE.Group();
  aim.rotation.set(0.1, TOWER_AIM0, 0, 'YXZ');
  aim.scale.setScalar(0.92);
  crossbowParts().build(aim);
  const arrow = new THREE.Group();
  arrow.name = 'arrow';
  const ab = new Batch();
  ab.cyl(0.04, 0.04, 1.75, 0xfbf8f0, { pos: [0, 0.17, -0.42], rot: [Math.PI / 2, 0, 0], seg: 6 });
  const head = new THREE.ConeGeometry(0.13, 0.36, 4);
  head.rotateX(-Math.PI / 2);
  head.translate(0, 0.17, -1.45);
  ab.add(head, 0xe9f1f6);
  ab.build(arrow);
  aim.add(arrow);
  crossbow.add(aim);
  g.add(crossbow);

  // ref f=450/1062: the tower's planks and rungs carry a darkened wood-brown line, not navy ink
  addOutlines(g, { color: BUILDING_LINE, scale: 0.8, tint: { l: 0.42, s: 1.1, smax: 0.7, mix: 1, max: 0.24 } });
  g.userData.deckY = deckY;
  /** Where the archer stands (tower-local): on the deck, in front of the swivel next to the ladder top. */
  g.userData.archerPos = turnY(V(0.3 * W, deckY, 0.3 * W), TOWER_YAW);
  g.userData.swivel = crossbow.position.clone();
  g.userData.aim0 = TOWER_AIM0;
  /** Point the crossbow along the ground direction (dx, dz) given in the tower's own frame. */
  g.userData.aimAt = (dx, dz) => {
    crossbow.rotation.y = Math.atan2(-dx, -dz) - TOWER_AIM0;
  };
  g.userData.yaw = TOWER_YAW;
  return g;
}

// ---------------------------------------------------------------------------------------------
// 2. Barracks
// ---------------------------------------------------------------------------------------------

function timberWalls(b, { w, d, h, y = 0, wall = WALL_GREY, post = 0xb97a60, band = STONE_DARK, base = 0x8d8793, baseH = 0.28 }) {
  b.box(w, h, d, wall, { pos: [0, y + h / 2, 0] });
  b.box(w + 0.16, baseH, d + 0.16, base, { pos: [0, y + baseH / 2, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.box(0.24, h, 0.24, post, { pos: [sx * (w / 2 - 0.04), y + h / 2, sz * (d / 2 - 0.04)] });
    b.box(0.1, 0.14, d + 0.02, band, { pos: [sx * (w / 2 + 0.01), y + h * 0.56, 0] });
  }
  for (const sz of [-1, 1]) b.box(w + 0.02, 0.14, 0.1, band, { pos: [0, y + h * 0.56, sz * (d / 2 + 0.01)] });
}

/**
 * Low stone-and-timber barracks with big steep roofs.
 * team: 'blue' | 'red'. style: 'tiles' (the home barracks: L-shaped, rounded tiles, a framed emblem
 * board with two crossed swords; ~4.7 x 5.6 footprint, ridges at 2.5, emblem frame top at 4.1) or
 * 'planks' (the enemy-camp houses: plain 4.0 x 5.2 board roof, ridge at 3.0, with one big sword).
 * By default blue gets 'tiles' and red gets 'planks', as in the reference. userData.setTeam(team).
 */
export function makeBarracks(team = 'blue', style = team === 'red' ? 'planks' : 'tiles') {
  const g = new THREE.Group();
  g.name = 'barracks';
  const yaw = style === 'tiles' ? BARRACKS_YAW : CAMP_HOUSE_YAW;
  const body = new THREE.Group();
  body.rotation.y = yaw;
  g.add(body);
  const tiles = style === 'tiles';
  const colors = tiles ? BARRACKS_COLORS : TEAM_COLORS;
  const teamMat = teamMaterial(team, colors);
  const b = new Batch();
  const wallColor = tiles ? WALL_GREY : WALL;

  const w = tiles ? 2.2 : 3.4; // main body across (X)
  const d = tiles ? 5.0 : 4.6; // along the main ridge (Z)
  // camp tents: low walls under a wide, thick-planked roof whose eaves come down near the ground (ref f=1290)
  const wallH = tiles ? 1.8 : 1.55;
  const ridgeY = tiles ? 3.2 : 3.6;
  const eaveY = tiles ? 1.25 : 1.38;
  const half = tiles ? 1.72 : 2.05;
  const len = d + (tiles ? 0.6 : 1.0);
  timberWalls(b, { w, d, h: wallH, wall: wallColor });
  for (const sz of [-1, 1]) {
    const gz = gableGeo(w, ridgeY - 0.12 - (wallH - 0.1), 0.2);
    gz.translate(0, wallH - 0.1, sz * (d / 2 - 0.1));
    b.add(gz, wallColor);
  }
  gableRoof(b, teamMat, { axis: 'z', ridgeY, eaveY, half, length: len, style, seed: tiles ? 3 : 11, tile: 1.1, rows: 5, planks: 5, lift: 0.16, thick: tiles ? 0 : 0.16, vary: tiles ? 1.5 : 0 });
  b.rbox(tiles ? 0.5 : 0.62, tiles ? 0.17 : 0.22, len + 0.3, tiles ? BEAM : 0xa98474, { pos: [0, ridgeY + (tiles ? 0.07 : 0.12), 0], r: 0.04 });
  addWindow(b, tiles ? 0 : -0.75, 0.78, d / 2 + 0.03, 0.5, 0.4, 0);
  addWindow(b, -w / 2 - 0.03, 0.8, 1.1, 0.56, 0.4, -Math.PI / 2);
  addWindow(b, -w / 2 - 0.03, 0.8, -1.1, 0.56, 0.4, -Math.PI / 2);
  let door;

  if (tiles) {
    // cross wing toward +X with its own ridge (along X) and the door in its front wall
    const wx0 = 0.9;
    const wx1 = 3.75;
    const wz0 = -1.7;
    const wz1 = 1.9;
    const wingRidgeZ = (wz0 + wz1) / 2;
    const wingHalf = (wz1 - wz0) / 2 + 0.35;
    const wing = new Batch();
    timberWalls(wing, { w: wx1 - wx0, d: wz1 - wz0, h: wallH, wall: wallColor });
    for (const [key, geos] of wing.parts) for (const geo of geos) b.add(geo.translate((wx0 + wx1) / 2, 0, wingRidgeZ), key);
    const gx = gableGeo(wz1 - wz0, ridgeY - 0.12 - (wallH - 0.1), 0.2);
    gx.rotateY(Math.PI / 2);
    gx.translate(wx1 - 0.1, wallH - 0.1, wingRidgeZ);
    b.add(gx, wallColor);
    gableRoof(b, teamMat, { axis: 'x', ridgeY, eaveY, half: wingHalf, length: wx1 + 0.3, center: [(wx1 + 0.3) / 2, wingRidgeZ], style, seed: 7, tile: 1.0, rows: 5, lift: 0.16, vary: style === 'tiles' ? 1.5 : 0 });
    b.rbox(wx1 + 0.6, 0.17, 0.42, BEAM, { pos: [(wx1 + 0.6) / 2 + 0.1, ridgeY + 0.07, wingRidgeZ], r: 0.04 });
    addWindow(b, 1.75, 0.8, wz1 + 0.03, 0.5, 0.4, 0);
    addWindow(b, wx1 + 0.03, 0.8, wingRidgeZ, 0.56, 0.4, Math.PI / 2);
    const doorX = 2.55;
    b.box(0.6, 1.0, 0.1, 0x6b4a3e, { pos: [doorX, 0.62, wz1 + 0.03] });
    for (const s of [-1, 1]) b.box(0.12, 1.15, 0.14, STONE_DARK, { pos: [doorX + s * 0.36, 0.62, wz1 + 0.05] });
    b.rbox(0.95, 0.14, 0.6, 0xeae6e4, { pos: [doorX, 0.07, wz1 + 0.42], r: 0.03 });
    b.rbox(1.1, 0.1, 0.28, 0xc98a62, { pos: [doorX, 0.05, wz1 + 0.84], r: 0.03 });
    door = V(doorX, 0, wz1 + 1.3);

    // emblem dormer on the wing's front slope next to the main ridge: a tiled board in a three-beam frame
    const bx0 = 0.02;
    const bw = 2.3;
    const xc = bx0 + bw / 2;
    const zTop = -0.5;
    const zBot = 0.82;
    const yTop = ridgeY + 1.35;
    const yBot = ridgeY + 0.08;
    const sh = new THREE.Shape();
    sh.moveTo(-zTop, 1.2);
    sh.lineTo(-zBot, 1.2);
    sh.lineTo(-zBot, yBot);
    sh.lineTo(-zTop, yTop);
    sh.closePath();
    const prism = new THREE.ExtrudeGeometry(sh, { depth: bw, bevelEnabled: false });
    prism.clearGroups();
    prism.rotateY(Math.PI / 2);
    prism.translate(bx0, 0, 0);
    b.add(prism, WALL_GREY);
    b.box(bw + 0.04, 0.4, 0.1, STONE, { pos: [xc, yBot - 0.24, zBot + 0.03] });
    for (const x of [0.45, 1.15, 1.85]) b.box(0.26, 0.18, 0.12, STONE_DARK, { pos: [bx0 + x, yBot - 0.5, zBot + 0.04] });

    const top = V(xc, yTop + 0.01, zTop);
    const bottom = V(xc, yBot + 0.01, zBot);
    const down = bottom.clone().sub(top);
    const blen = down.length();
    const A = V(1, 0, 0);
    const D = down.clone().normalize();
    const N = new THREE.Vector3().crossVectors(D, A).normalize();
    if (N.y < 0) N.negate();
    const board = tileSlopeGeo({ rows: 3, rowWidth: bw - 0.4, length: blen - 0.12, tile: 0.52, seed: 21, lift: 0.05, drop: 0.02 });
    b.add(placeSlope(board, top, down, A), teamMat);
    const slab = new THREE.BoxGeometry(bw, 0.06, blen);
    slab.translate(0, 0, blen / 2);
    b.add(tint(placeSlope(slab, top, down, A).toNonIndexed(), 0.6, 0.7, 0.8), teamMat);
    const lift = (p, k) => [p.x + N.x * k, p.y + N.y * k, p.z + N.z * k];
    for (const s of [-1, 1]) {
      const x = xc + s * (bw / 2 - 0.1);
      b.beam(lift(top.clone().setX(x), 0.1), lift(bottom.clone().setX(x), 0.1), 0.34, 0.22, BEAM, { extra: 0.16, r: 0.04 });
    }
    b.rbox(bw + 1.1, 0.3, 0.4, BEAM, { pos: [xc, yTop + 0.14, zTop + 0.02], r: 0.05 });

    // two crossed swords on the board
    const up = D.clone().negate();
    const centre = top.clone().lerp(bottom, 0.7).addScaledVector(N, 0.16);
    for (const s of [-1, 1]) {
      const m = new THREE.Matrix4().makeBasis(A, up, N).setPosition(centre.clone().addScaledVector(A, s * 0.36));
      m.multiply(new THREE.Matrix4().makeRotationZ(s * 0.62));
      if (s > 0) m.multiply(new THREE.Matrix4().makeTranslation(0, 0, 0.07));
      swordGeo(b, m, { blade: 1.2, width: 0.46, hilt: 1.15 });
    }
  } else {
    addWindow(b, w / 2 + 0.03, 0.8, 1.2, 0.56, 0.4, Math.PI / 2);
    // one big sword lying on the camera-facing (-X) slope plus a couple of gold studs
    const top = V(0, ridgeY, 0);
    const D = V(-half, eaveY - ridgeY, 0).normalize();
    const A = V(0, 0, 1);
    const N = new THREE.Vector3().crossVectors(D, A).normalize();
    if (N.y < 0) N.negate();
    const centre = top.clone().addScaledVector(D, 1.3).addScaledVector(N, 0.16).addScaledVector(A, 0.35);
    const m = new THREE.Matrix4().makeBasis(A, D.clone().negate(), N).setPosition(centre);
    m.multiply(new THREE.Matrix4().makeRotationZ(1.3));
    swordGeo(b, m, { blade: 2.15, width: 0.95, bladeColor: 0xd6dae2, thick: 0.13, hilt: 2.0 });
    for (const [u, v] of [[1.55, -1.7], [2.5, 0.15]]) {
      const p = top.clone().addScaledVector(D, u).addScaledVector(N, 0.18).addScaledVector(A, v);
      b.box(0.26, 0.14, 0.32, GOLD, { pos: [p.x, p.y, p.z], rot: [0, 0.4, 0.75] });
    }
    // glowing doorway on the front gable
    b.box(0.66, 1.0, 0.06, 0xffb347, { pos: [0.7, 0.62, d / 2 + 0.04] });
    b.box(0.86, 0.12, 0.1, 0xb07a60, { pos: [0.7, 1.17, d / 2 + 0.05] });
    door = V(0.7, 0, d / 2 + 0.9);
  }

  const inner = new THREE.Group();
  const shiftX = tiles ? -0.75 : 0;
  inner.position.x = shiftX;
  body.add(inner);
  b.build(inner);
  const scale = tiles ? 0.96 : 1;
  body.scale.setScalar(scale);
  addOutlines(g, { color: BUILDING_LINE, scale: 0.8, tint: { l: 0.42, s: 1.1, smax: 0.7, mix: 1, max: 0.24 } });
  teamApi(g, teamMat, team, colors);
  g.userData.style = style;
  g.userData.yaw = yaw;
  /** Spot on the ground just outside the door (barracks-local), where soldiers come out. */
  g.userData.doorPos = turnY(door.setX(door.x + shiftX), yaw).multiplyScalar(scale);
  return g;
}

// ---------------------------------------------------------------------------------------------
// 3. Enemy hall (also town hall stage 1): two-storey board-roofed house on stilts
// ---------------------------------------------------------------------------------------------

function brazier(color = 0x6f7f9c) {
  const g = new THREE.Group();
  g.name = 'brazier';
  const b = new Batch();
  b.cyl(0.06, 0.07, 1.3, WOOD_RED, { pos: [0, 0.65, 0], seg: 6 });
  b.beam([0, 0.02, 0], [0.28, 0.4, 0.05], 0.06, 0.06, WOOD_RED);
  b.cyl(0.27, 0.16, 0.26, color, { pos: [0, 1.4, 0], seg: 8 });
  b.cyl(0.2, 0.2, 0.05, 0x2f2c38, { pos: [0, 1.52, 0], seg: 8 });
  b.build(g);
  return g;
}

function stiltHouse(teamMat, { hw = 1.05, hd = 1.05, floorY = 1.55, wallH = 2.65, roofH = 1.3, shield = 1.25, porchH = 1.3, sideRoof = 0.72, leanH = 1.5, extras = false, clutter = false } = {}) {
  const b = new Batch();
  const T = teamMat;
  // hw = half width (X, along the ridge), hd = half depth (Z)
  const eaveY = floorY + wallH;
  const ridgeY = eaveY + roofH;
  const STILT = 0x9c6257;
  const BOARD = 0xf1cfa0;
  const RIDGE = 0xcfa07a;

  // cream walls with team-coloured corner posts
  b.box(hw * 2, eaveY - floorY, hd * 2, WALL, { pos: [0, (floorY + eaveY) / 2, 0] });
  for (const sx of [-1, 1]) {
    const gab = gableGeo(hd * 2, ridgeY - eaveY - 0.08, 0.14);
    gab.rotateY(Math.PI / 2);
    gab.translate(sx * (hw - 0.07), eaveY, 0);
    b.add(gab, WALL);
    for (const sz of [-1, 1]) {
      const postLo = extras ? 0 : floorY - 0.3;
      const post = new THREE.BoxGeometry(0.18, eaveY + 0.1 - postLo, 0.18).toNonIndexed();
      post.translate(sx * hw, (postLo + eaveY + 0.1) / 2, sz * hd);
      b.add(tint(post, 0.86), T);
    }
  }
  b.box(hw * 2 + 0.3, 0.14, hd * 2 + 0.3, STILT, { pos: [0, floorY - 0.05, 0] });

  // steep main roof, ridge along X, with a pale ridge board
  gableRoof(b, T, { axis: 'x', ridgeY, eaveY: eaveY - 0.2, half: hd + 0.27, length: hw * 2 + 0.7, style: 'planks', seed: 5, planks: 5 });
  b.rbox(hw * 2 + 0.95, 0.15, 0.4, RIDGE, { pos: [0, ridgeY + 0.07, 0], r: 0.04 });

  // window on the front (+Z) wall, crown shield on the -X gable
  addWindow(b, 0.12, floorY + wallH * 0.62, hd + 0.03, 0.62, 0.68, 0, 0x8a8078, 0xf3ede6);
  addCrownShield(b, -hw - 0.05, floorY + wallH * 0.76, 0.0, shield, -Math.PI / 2);

  // stilts and nailed-on cross boards
  const sx0 = hw + 0.03;
  const sz0 = hd + 0.03;
  if (!extras) for (const [x, z] of [[-sx0, -sz0], [sx0, -sz0], [-sx0, sz0], [sx0, sz0]]) b.box(0.18, floorY, 0.18, STILT, { pos: [x, floorY / 2, z] });
  b.beam([-sx0 - 0.25, 0.7, sz0 + 0.1], [0.2, 1.0, sz0 + 0.1], 0.07, 0.2, BOARD);
  b.beam([sx0, 0.3, -sz0], [sx0, floorY - 0.2, sz0], 0.07, 0.14, STILT);
  b.beam([-sx0, 0.3, -sz0], [sx0, floorY - 0.2, -sz0], 0.07, 0.14, STILT);

  // -X side: platform under a small gabled roof whose ridge board points away from the wall
  const px = -hw - 0.72;
  b.box(1.4, 0.1, 1.7, STILT, { pos: [px, floorY - 0.03, 0.05] });
  for (const z of [-0.7, 0.8]) b.box(0.15, floorY + porchH - 0.45, 0.15, STILT, { pos: [px - 0.6, (floorY + porchH - 0.45) / 2, z] });
  b.beam([px - 0.72, 0.85, 0.9], [px - 0.72, 1.15, -0.6], 0.07, 0.2, BOARD);
  const porchTop = V(px, floorY + porchH, 0.05);
  for (const s of [-1, 1]) {
    b.add(placeSlope(plankSlopeGeo({ width: 1.45, length: 1.05, planks: 3, seed: 31 + s }), porchTop, V(0, -0.62, s * 0.85), V(1, 0, 0)), T);
  }
  b.rbox(1.6, 0.13, 0.32, RIDGE, { pos: [px - 0.02, porchTop.y + 0.07, porchTop.z], r: 0.04 });

  // +Z side: stair landing under a lean-to roof
  const lx = extras ? 0.15 : 0.4;
  const landY = floorY - 0.3;
  b.box(1.3, 0.1, 1.05, STILT, { pos: [lx, landY, hd + 0.55] });
  if (extras) {
    // a front door at floor level under a short canopy instead of the tall lean-to
    b.box(0.55, 0.9, 0.04, 0x3a2b30, { pos: [lx - 0.1, floorY + 0.45, hd + 0.02] });
    b.add(placeSlope(plankSlopeGeo({ width: 1.35, length: 0.95, planks: 4, seed: 41 }), V(lx - 0.1, floorY + 1.05, hd + 0.02), V(0, -0.42, 0.85), V(1, 0, 0)), T);
  } else {
    for (const x of [lx - 0.58, lx + 0.58]) b.box(0.14, landY + leanH - 0.65, 0.14, STILT, { pos: [x, (landY + leanH - 0.65) / 2, hd + 1.0] });
    b.add(placeSlope(plankSlopeGeo({ width: 1.45, length: 1.3, planks: 4, seed: 41 }), V(lx, landY + leanH, hd + 0.02), V(0, -0.58, 1.12), V(1, 0, 0)), T);
  }

  // +X side: small roof high on the gable
  b.add(placeSlope(plankSlopeGeo({ width: 1.3, length: 0.85, planks: 3, seed: 51 }), V(hw + 0.02, floorY + wallH * sideRoof, -0.1), V(0.72, -0.5, 0), V(0, 0, 1)), T);

  // plank ramp from the ground up to the landing
  const rampA = [lx + 0.45, 0.03, hd + 2.55];
  const rampB = [lx + 0.1, landY + 0.07, hd + 1.0];
  for (const o of [-0.25, 0, 0.25]) b.beam([rampA[0] + o, rampA[1], rampA[2]], [rampB[0] + o, rampB[1], rampB[2]], 0.23, 0.07, 0x945a50);
  for (const u of [0.22, 0.7]) {
    b.box(0.86, 0.07, 0.1, BOARD, { pos: [lerp(rampA[0], rampB[0], u), lerp(rampA[1], rampB[1], u) + 0.07, lerp(rampA[2], rampB[2], u)], rot: [0, 0.2, 0] });
  }

  // crates stacked on and around a low platform at the +X side
  const cx = hw + 0.85;
  b.box(1.3, 0.1, 1.4, STILT, { pos: [cx, 0.8, 0.9] });
  for (const [x, z] of [[cx - 0.55, 1.5], [cx + 0.55, 1.5], [cx + 0.55, 0.3]]) b.box(0.13, 0.8, 0.13, STILT, { pos: [x, 0.4, z] });
  addCrate(b, cx - 0.2, 0.85, 0.6, 0.74, 0.15, 1);
  addCrate(b, cx - 0.15, 1.59, 0.62, 0.6, -0.3, 1);
  addCrate(b, cx + 0.95, 0, 1.3, 0.72, 0.5, 1);
  b.cyl(0.07, 0.07, 1.5, 0xe2b08a, { pos: [cx + 0.5, 0.75, 1.55], seg: 6 });
  b.cyl(0.1, 0.1, 0.1, BOARD, { pos: [cx + 0.5, 1.52, 1.55], seg: 6 });

  if (extras) {
    // -X back corner: a small annex hung below the shield, under its own gabled roof
    const ax = -hw - 0.42;
    const az = -hd + 0.5;
    const aTop = floorY + wallH * 0.5;
    b.box(0.8, aTop - floorY - 0.35, 0.85, WALL, { pos: [ax + 0.02, (floorY + aTop - 0.35) / 2, az] });
    const wingTop = V(ax - 0.08, aTop, az);
    for (const s of [-1, 1]) {
      b.add(placeSlope(plankSlopeGeo({ width: 1.15, length: 0.75, planks: 3, seed: 61 + s }), wingTop, V(0, -0.45, s * 0.6), V(1, 0, 0)), T);
    }
    b.rbox(1.25, 0.12, 0.28, RIDGE, { pos: [ax - 0.1, aTop + 0.06, az], r: 0.04 });

  }
  if (extras || clutter) {
    // under the floor: plank walls between the stilts
    const PLANK = 0x84504a;
    const encH = floorY - 0.25;
    b.box(hw + 0.2, encH, 0.08, PLANK, { pos: [-(hw + 0.2) / 2 - 0.05, encH / 2, sz0 - 0.02] });
    b.box(0.08, encH, hd * 2, PLANK, { pos: [-sx0 + 0.02, encH / 2, 0] });
  }
  if (clutter) {
    // scaffold boards and a crate pile beside the ramp foot (ref Lv1 town hall f=1350)
    for (const [a0, a1] of [[[-sx0 - 0.1, 0.15, sz0 + 0.12], [lx - 0.35, floorY - 0.15, sz0 + 0.12]], [[-sx0 - 0.1, floorY - 0.3, sz0 + 0.14], [lx - 0.35, 0.3, sz0 + 0.14]]]) {
      b.beam(a0, a1, 0.07, 0.22, 0x945a50);
    }
    addCrate(b, lx - 0.4, 0, hd + 1.8, 0.62, 0.3, 2);
    addCrate(b, lx - 0.35, 0.62, hd + 1.75, 0.5, -0.2, 2);
    addCrate(b, lx - 0.95, 0, hd + 2.35, 0.56, 0.6, 2);
    // ref f=1350: a tall crate stack, leaning boards and stray posts round the stair foot, more boards under the -X porch
    for (const [z, lean, w] of [[-0.2, 0.5, 0.24], [0.7, 0.4, 0.22]]) {
      b.beam([px - 1.05 - lean, 0.02, z], [px - 0.72, floorY + 0.25, z + 0.08], 0.06, w, 0x945a50);
    }
    addCrate(b, lx - 1.35, 0, hd + 1.2, 0.66, 0.4, 2);
    addCrate(b, lx - 1.3, 0.66, hd + 1.15, 0.58, -0.25, 2);
    addCrate(b, lx - 1.32, 1.24, hd + 1.2, 0.46, 0.2, 2);
    for (const [x, z, lean] of [[lx - 0.9, hd + 0.45, 0.3], [lx - 1.85, hd + 0.75, 0.45]]) {
      b.beam([x - lean, 0.02, z + 0.25], [x, floorY + 0.1, z], 0.06, 0.22, 0x945a50);
    }
    for (const [x, z, h] of [[lx - 1.9, hd + 1.55, 1.1], [lx - 0.75, hd + 2.0, 0.8]]) {
      b.box(0.14, h, 0.14, STILT, { pos: [x, h / 2, z], rot: [0.08, 0.3, -0.1] });
    }
  }
  if (extras) {

    // red-brown crates on the landing and piled at the front-right corner
    addCrate(b, hw - 0.15, landY + 0.05, hd + 0.45, 0.6, 0.2, 2);
    addCrate(b, hw + 0.55, 0, hd + 0.9, 0.72, 0.25, 2);
    addCrate(b, hw + 1.2, 0, hd + 0.35, 0.66, -0.2, 2);
    addCrate(b, hw + 0.75, 0.72, hd + 0.75, 0.56, 0.5, 2);
  }

  // flagpole with a team pennant
  const fx = -0.55;
  const fz = -0.3;
  b.cyl(0.035, 0.045, 2.4, 0xb98f7c, { pos: [fx, ridgeY + 1.1, fz], seg: 6 });
  b.cyl(0.07, 0.07, 0.1, 0xe7c8b0, { pos: [fx, ridgeY + 2.3, fz], seg: 6 });
  const pen = new THREE.Shape();
  pen.moveTo(0, 0);
  pen.lineTo(0, 0.48);
  pen.quadraticCurveTo(0.7, 0.5, 1.05, 0.3);
  pen.quadraticCurveTo(1.45, 0.1, 1.95, 0.08);
  pen.quadraticCurveTo(1.4, -0.03, 1.0, 0.02);
  pen.quadraticCurveTo(0.5, 0.08, 0, 0);
  const flag = new THREE.ExtrudeGeometry(pen, { depth: 0.03, bevelEnabled: false, curveSegments: 5 });
  flag.clearGroups();
  flag.deleteAttribute('uv');
  flag.translate(fx + 0.03, ridgeY + 1.72, fz - 0.015);
  b.add(tint(flag, 1.08), T);
  return b;
}

/**
 * Main building of the enemy camp: cream two-storey house on stilts with steep board roofs,
 * stairs, crates and a pennant. ~5 x 4.7 footprint, ridge at 5.5, flagpole top at 7.9.
 * Child 'brazier' is the fire bowl on a pole standing beside it. userData.setTeam(team).
 */
let groundStainTex = null;
function groundStain(rx, rz) {
  if (!groundStainTex) {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(64, 64, 8, 64, 64, 64);
    gr.addColorStop(0, 'rgba(84,26,34,0.9)');
    gr.addColorStop(0.6, 'rgba(92,32,38,0.72)');
    gr.addColorStop(0.85, 'rgba(108,44,44,0.35)');
    gr.addColorStop(1, 'rgba(110,52,36,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, 128, 128);
    groundStainTex = new THREE.CanvasTexture(c);
    groundStainTex.colorSpace = THREE.SRGBColorSpace;
  }
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(rx * 2, rz * 2),
    new THREE.MeshBasicMaterial({ map: groundStainTex, transparent: true, depthWrite: false, toneMapped: false }),
  );
  m.rotation.x = -Math.PI / 2;
  m.renderOrder = 3;
  m.name = 'ground-stain';
  return m;
}

export function makeEnemyHall(team = 'red') {
  const g = new THREE.Group();
  g.name = 'enemy-hall';
  // trodden dark earth under the stilts (ref f=1245)
  const stain = groundStain(4.4, 3.8);
  stain.position.set(0.2, 0.07, 0.7);
  g.add(stain);
  const body = new THREE.Group();
  body.rotation.y = HALL_YAW;
  g.add(body);
  const teamMat = teamMaterial(team);
  stiltHouse(teamMat, { shield: 0.9, floorY: 1.1, extras: true }).build(body);
  const br = brazier();
  br.position.set(-3.2, 0, 0.3);
  g.add(br);
  teamApi(g, teamMat, team);
  g.userData.yaw = HALL_YAW;
  /** Foot of the plank ramp (hall-local, on the ground). */
  g.userData.doorPos = turnY(V(0.6, 0, 1.05 + 2.9), HALL_YAW);
  return g;
}

// ---------------------------------------------------------------------------------------------
// 4. Town hall
// ---------------------------------------------------------------------------------------------

function townHallStage2(teamMat) {
  const b = new Batch();
  const T = teamMat;
  const hw = 1.15; // half size of the central tower
  const topY = 4.9;

  // central tower: pale stone walls in a timber frame on stone plinths
  b.box(hw * 2, topY - 0.3, hw * 2, 0xe9e2e2, { pos: [0, (topY + 0.3) / 2, 0] });
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.rbox(0.34, topY - 0.5, 0.34, 0xe7ae78, { pos: [sx * hw, (topY + 0.5) / 2, sz * hw], r: 0.05 });
      const pl = new THREE.CylinderGeometry(0.2 * Math.SQRT2, 0.3 * Math.SQRT2, 0.6, 4, 1).toNonIndexed();
      pl.rotateY(Math.PI / 4);
      pl.translate(sx * hw, 0.3, sz * hw);
      pl.computeVertexNormals();
      b.add(pl, 0xeeeaea);
    }
  }
  for (const y of [2.35, 3.8]) {
    for (const s of [-1, 1]) {
      b.rbox(hw * 2 + 0.5, 0.26, 0.26, 0xf0b97e, { pos: [0, y, s * hw], r: 0.05 });
      b.rbox(0.26, 0.26, hw * 2 + 0.5, 0xf0b97e, { pos: [s * hw, y, 0], r: 0.05 });
    }
  }
  // brick courses
  for (const y of [1.0, 1.5, 2.0, 2.8, 3.3, 4.2, 4.6]) {
    b.box(hw * 2 + 0.02, 0.03, hw * 2 + 0.02, 0xcfc6c8, { pos: [0, y, 0] });
  }
  addCrownShield(b, 0.05, 3.05, hw + 0.06, 1.3, 0);

  // open-topped stone parapet with merlons and a dark well; low enough to stay under the roof
  const pt = 0.16;
  for (const s of [-1, 1]) {
    b.box(hw * 2 + 0.1, 0.22, pt, 0xe9e2e2, { pos: [0, topY + 0.11, s * (hw - pt / 2 + 0.05)] });
    b.box(pt, 0.22, hw * 2 + 0.1, 0xe9e2e2, { pos: [s * (hw - pt / 2 + 0.05), topY + 0.11, 0] });
    for (const u of [-0.78, 0, 0.78]) {
      b.box(0.3, 0.16, pt + 0.02, 0xf2eded, { pos: [u * hw, topY + 0.3, s * (hw - pt / 2 + 0.05)] });
      b.box(pt + 0.02, 0.16, 0.3, 0xf2eded, { pos: [s * (hw - pt / 2 + 0.05), topY + 0.3, u * hw] });
    }
  }
  b.box(hw * 2 - 0.2, 0.04, hw * 2 - 0.2, 0x6e646c, { pos: [0, topY - 0.02, 0] });

  // steep tiled gable roof (ridge along Z, toward the shield face) with a cap block and a metal spike
  const r = new Batch();
  const half = 1.55;
  const roofH = 1.95;
  const eaveY = topY - 0.12;
  const ridgeY = eaveY + roofH;
  const roofLen = hw * 2 + 0.56;
  gableRoof(r, T, { axis: 'z', ridgeY, eaveY, half, length: roofLen, style: 'tiles', seed: 61, tile: 0.68, rows: 5, vary: 1 });
  for (const sz of [-1, 1]) {
    const gz = gableGeo(hw * 2, roofH * (hw / half) - 0.1, 0.16);
    gz.translate(0, topY - 0.05, sz * (hw - 0.02));
    r.add(gz, 0xe4ecf6);
    for (const s of [-1, 1]) r.beam([0, ridgeY - 0.14, sz * (roofLen / 2 - 0.12)], [s * (half - 0.1), eaveY - 0.03, sz * (roofLen / 2 - 0.12)], 0.14, 0.14, T);
  }
  r.beam([0, ridgeY + 0.04, -roofLen / 2 - 0.05], [0, ridgeY + 0.04, roofLen / 2 + 0.05], 0.3, 0.2, T, { r: 0.08 });
  r.rbox(0.5, 0.28, 0.5, 0xf3d6a8, { pos: [0, ridgeY + 0.16, 0], r: 0.05 });
  r.cyl(0.05, 0.06, 0.9, 0xa7a9b3, { pos: [0, ridgeY + 0.7, 0], seg: 6 });
  r.cyl(0.08, 0.08, 0.14, 0xb9bbc4, { pos: [0, ridgeY + 1.15, 0], seg: 6 });
  b.roof = r;

  // -X wing: walled stone terrace with a plank deck, an arched doorway into the tower and a ladder
  const tw = 1.65;
  const tx = -hw - tw / 2;
  const th = 1.55;
  b.box(tw, th, 2.5, 0xe6dfe0, { pos: [tx, th / 2, 0.1] });
  b.box(tw - 0.3, 0.06, 2.2, 0xdab99a, { pos: [tx + 0.05, th + 0.02, 0.1] });
  for (let i = 0; i < 4; i++) b.box(tw - 0.3, 0.07, 0.03, 0xb99676, { pos: [tx + 0.05, th + 0.03, -0.7 + i * 0.55] });
  for (const sz of [-1, 1]) {
    b.box(tw, 0.32, 0.16, 0xa9a4ae, { pos: [tx, th + 0.14, 0.1 + sz * 1.2] });
    b.rbox(0.28, th + 0.75, 0.28, 0xe7ae78, { pos: [tx - tw / 2 + 0.05, (th + 0.75) / 2, 0.1 + sz * 1.22], r: 0.05 });
    b.box(0.4, 0.3, 0.4, 0xbdb8c0, { pos: [tx - tw / 2 + 0.05, 0.15, 0.1 + sz * 1.22] });
  }
  b.box(0.16, 0.32, 2.5, 0xa9a4ae, { pos: [tx - tw / 2 + 0.06, th + 0.14, 0.1] });
  for (const y of [0.5, 1.0]) b.box(tw + 0.02, 0.03, 2.52, 0xcfc6c8, { pos: [tx, y, 0.1] });
  const arch = new THREE.TorusGeometry(0.36, 0.1, 5, 10, Math.PI);
  arch.rotateY(Math.PI / 2);
  arch.translate(-hw - 0.05, th + 0.55, 0.1);
  b.add(arch, 0x8f8a96);
  for (const s of [-1, 1]) b.box(0.2, 0.6, 0.2, 0x8f8a96, { pos: [-hw - 0.05, th + 0.28, 0.1 + s * 0.36] });
  b.box(0.08, 0.85, 0.56, 0x5a4a4a, { pos: [-hw - 0.02, th + 0.42, 0.1] });
  const lz = 1.5;
  for (const x of [tx + 0.25, tx + 0.8]) b.beam([x, 0, lz + 0.75], [x, th + 0.2, lz - 0.1], 0.09, 0.11, 0xc98e62);
  for (let i = 0; i < 5; i++) {
    const u = (i + 0.6) / 5.4;
    b.box(0.55, 0.08, 0.07, 0xc98e62, { pos: [tx + 0.525, (th + 0.2) * u, lz + 0.75 - 0.85 * u] });
  }

  // +X wing: lower walled stone annex behind the porch
  const ax = hw + 0.75;
  b.box(1.5, 2.0, 1.9, 0xe6dfe0, { pos: [ax, 1.0, -0.35] });
  b.box(1.5, 0.3, 0.16, 0xa9a4ae, { pos: [ax, 2.1, -1.25] });
  b.box(0.16, 0.3, 1.9, 0xa9a4ae, { pos: [ax + 0.7, 2.1, -0.35] });
  for (const y of [0.5, 1.0, 1.5]) b.box(1.52, 0.03, 1.92, 0xcfc6c8, { pos: [ax, y, -0.35] });
  for (const sz of [-1, 1]) {
    b.rbox(0.28, 2.75, 0.28, 0xe7ae78, { pos: [ax + 0.72, 1.4, -0.35 + sz * 0.95], r: 0.05 });
    b.box(0.4, 0.3, 0.4, 0xbdb8c0, { pos: [ax + 0.72, 0.15, -0.35 + sz * 0.95] });
  }

  // small tiled porch on two posts at the front (+Z), toward +X
  const px = 0.75;
  const pz = hw + 0.75;
  const pTop = 2.05;
  for (const s of [-1, 1]) {
    const geo = tileSlopeGeo({ rows: 2, rowWidth: 1.55, length: 0.95, tile: 0.5, seed: 91 + s, lift: 0.08 });
    b.add(placeSlope(geo, V(px, pTop, pz), V(s * 0.78, -0.55, 0), V(0, 0, 1)), T);
    const slab = new THREE.BoxGeometry(1.45, 0.06, 0.95);
    slab.translate(0, -0.03, 0.475);
    b.add(tint(placeSlope(slab, V(px, pTop, pz), V(s * 0.78, -0.55, 0), V(0, 0, 1)).toNonIndexed(), 0.6, 0.7, 0.8), T);
    b.rbox(0.22, 1.3, 0.22, 0xe7ae78, { pos: [px + s * 0.55, 0.85, pz + 0.6], r: 0.04 });
    const pl = new THREE.CylinderGeometry(0.17 * Math.SQRT2, 0.25 * Math.SQRT2, 0.42, 4, 1).toNonIndexed();
    pl.rotateY(Math.PI / 4);
    pl.translate(px + s * 0.55, 0.21, pz + 0.6);
    pl.computeVertexNormals();
    b.add(pl, 0xeeeaea);
  }
  b.box(0.7, 1.3, 0.08, 0x5a4a4a, { pos: [px, 0.75, hw + 0.03] });
  return b;
}

function lantern() {
  const g = new THREE.Group();
  g.name = 'lantern';
  const b = new Batch();
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.08, 0.75, 0.08, 0xe0a070, { pos: [sx * 0.22, 0.375, sz * 0.22] });
  b.box(0.56, 0.08, 0.56, 0xe0a070, { pos: [0, 0.7, 0] });
  b.box(0.56, 0.08, 0.56, 0xb9b3bb, { pos: [0, 0.04, 0] });
  b.box(0.36, 0.55, 0.36, 0xd9d2d6, { pos: [0, 0.38, 0] });
  b.cyl(0.26, 0.2, 0.16, 0x4c4652, { pos: [0, 0.82, 0], seg: 8 });
  b.cyl(0.19, 0.19, 0.05, 0xf08a7a, { pos: [0, 0.9, 0], seg: 8 });
  b.build(g);
  return g;
}

/**
 * The player's hall. stage 1: tall narrow blue-roofed stilt house with a yellow shield (the
 * enemy-hall design mirrored and slimmer, ridge at 6.9). stage 2: pale stone hall in a timber frame
 * with a steep tiled gable roof, walled side terraces, ladder and a small tiled porch (~5.3 x 4.3,
 * ridge at 6.7, spike top at 7.9).
 */
export function makeTownHall(stage = 2) {
  const g = new THREE.Group();
  g.name = 'town-hall';
  const teamMat = teamMaterial('blue');
  const body = new THREE.Group();
  g.add(body);
  if (stage === 1) {
    body.rotation.y = -58 * DEG;
    body.scale.x = -1;
    // ref f=1350: ~1.4x taller than the barracks-normalised build, mostly wall and stilts, body ~10% narrower
    stiltHouse(teamMat, { hw: 0.85, hd: 0.8, floorY: 1.95, wallH: 3.9, roofH: 1.05, shield: 0.95, porchH: 0.95, sideRoof: 0.42, leanH: 1.15 , clutter: true }).build(body);
    const br = brazier();
    br.position.set(2.5, 0, 1.3);
    g.add(br);
    g.userData.yaw = body.rotation.y;
    g.userData.doorPos = turnY(V(-0.85, 0, 0.7 + 2.9), body.rotation.y);
  } else {
    body.rotation.y = TOWNHALL_YAW;
    // ref f=1376: the Lv2 hall is ~15% narrower than the stage-2 build at the same height
    const NARROW = 0.87;
    body.scale.set(NARROW, 1, NARROW);
    const hb = townHallStage2(teamMat);
    // own (double-sided) wall materials so a clip plane can raise the tower from its foundation without touching shared materials
    const clip = new THREE.Plane(new THREE.Vector3(0, -1, 0), 1e6);
    for (const m of hb.build(body)) {
      if (m.material !== teamMat) m.material = m.material.clone();
      m.material.side = THREE.DoubleSide;
      m.material.clippingPlanes = [clip];
    }
    /** Cut the walls off at tower-local height y (model units, uses the group's current scale); null shows them whole. */
    g.userData.setBuild = (y) => {
      clip.constant = y == null ? 1e6 : g.position.y + y * g.scale.y;
    };
    /** The tower's roof (tiles, gables, ridge, spike); hide it for the open-topped build phase. */
    const roof = new THREE.Group();
    roof.name = 'town-hall-roof';
    // the ref's cobalt tiles are drawn with dark navy outlines
    const tileEdge = new THREE.LineBasicMaterial({ color: 0x14287a, transparent: true, opacity: 0.75 });
    for (const m of hb.roof.build(roof)) if (m.material === teamMat) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 30), tileEdge));
    body.add(roof);
    g.userData.roof = roof;
    const la = lantern();
    la.position.set(2.75 * NARROW, 0, 2.1 * NARROW);
    la.rotation.y = 0.5;
    g.add(la);
    g.userData.yaw = TOWNHALL_YAW;
    g.userData.doorPos = turnY(V(0.75 * NARROW, 0, 3.0 * NARROW), TOWNHALL_YAW);
  }
  g.userData.stage = stage;
  teamApi(g, teamMat, 'blue');
  return g;
}

// ---------------------------------------------------------------------------------------------
// 5. Cottage
// ---------------------------------------------------------------------------------------------

/** Small blue-roofed cottage, ~3 x 2.6, ~2.6 tall. variant 0–3 changes proportions and facing. */
export function makeHouse(variant = 0) {
  const v = ((variant % 4) + 4) % 4;
  const g = new THREE.Group();
  g.name = 'house';
  const body = new THREE.Group();
  const yaw = [-28, 35, 62, -55][v] * DEG;
  body.rotation.y = yaw;
  g.add(body);
  const teamMat = teamMaterial('blue');
  const b = new Batch();
  const w = [2.0, 2.2, 1.9, 2.1][v]; // across (X)
  const d = [2.5, 2.3, 2.6, 2.2][v]; // along the ridge (Z)
  const eaveY = [1.15, 1.05, 1.2, 1.1][v];
  const ridgeY = eaveY + [1.25, 1.35, 1.2, 1.3][v];
  b.box(w, eaveY + 0.2, d, WALL, { pos: [0, (eaveY + 0.2) / 2, 0] });
  b.box(w + 0.12, 0.22, d + 0.12, 0xb9b3bb, { pos: [0, 0.11, 0] });
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box(0.18, eaveY + 0.2, 0.18, 0xc98a62, { pos: [sx * (w / 2 - 0.03), (eaveY + 0.2) / 2, sz * (d / 2 - 0.03)] });
  for (const sz of [-1, 1]) {
    const gz = gableGeo(w, ridgeY - eaveY - 0.1, 0.16);
    gz.translate(0, eaveY + 0.15, sz * (d / 2 - 0.08));
    b.add(gz, WALL);
  }
  b.box(w + 0.04, 0.12, 0.1, 0xc98a62, { pos: [0, eaveY + 0.12, d / 2 + 0.02] });
  gableRoof(b, teamMat, { axis: 'z', ridgeY, eaveY: eaveY - 0.1, half: w / 2 + 0.3, length: d + 0.5, style: 'tiles', seed: 100 + v * 7, tile: 0.52, rows: 3 });
  b.rbox(0.34, 0.14, d + 0.75, BEAM, { pos: [0, ridgeY + 0.07, 0], r: 0.04 });
  // door and window on the front gable, brick chimney on the +X slope
  b.box(0.55, 0.85, 0.08, 0x8a5a48, { pos: [-0.25, 0.55, d / 2 + 0.02] });
  addWindow(b, 0.55, 0.75, d / 2 + 0.03, 0.34, 0.34, 0, 0xc98a62, GLASS);
  b.box(0.42, 0.9, 0.42, 0xc8584a, { pos: [w * 0.28, ridgeY - 0.2, -d * 0.18] });
  b.box(0.52, 0.12, 0.52, 0xe7dcd4, { pos: [w * 0.28, ridgeY + 0.28, -d * 0.18] });
  b.build(body);
  teamApi(g, teamMat, 'blue');
  g.userData.yaw = yaw;
  return g;
}

// ---------------------------------------------------------------------------------------------
// Preview demos
// ---------------------------------------------------------------------------------------------

function row(items, gap = 6) {
  const g = new THREE.Group();
  items.forEach((o, i) => {
    o.position.x = (i - (items.length - 1) / 2) * gap;
    g.add(o);
  });
  return g;
}

export const demos = {
  tower: () => makeTower(),
  towerAim: () => {
    const tower = makeTower();
    return {
      object: tower,
      update(t) {
        tower.getObjectByName('crossbow').rotation.y = Math.sin(t * 1.5) * 1.2;
      },
    };
  },
  barracks: () => makeBarracks('blue'),
  barracksRed: () => makeBarracks('red'),
  barracksBoth: () => row([makeBarracks('blue'), makeBarracks('red'), makeBarracks('red', 'tiles')], 7),
  barracksFlip: () => {
    const o = makeBarracks('red');
    return {
      object: o,
      update(t) {
        o.userData.setTeam(Math.floor(t) % 2 ? 'blue' : 'red');
      },
    };
  },
  enemyHall: () => makeEnemyHall('red'),
  enemyHallBlue: () => makeEnemyHall('blue'),
  townHall1: () => makeTownHall(1),
  townHall: () => makeTownHall(2),
  townHalls: () => row([makeTownHall(1), makeTownHall(2)], 7),
  house: () => row([0, 1, 2, 3].map((v) => makeHouse(v)), 4.5),
  all: () => {
    const g = new THREE.Group();
    const items = [makeTower(), makeBarracks('blue'), makeBarracks('red'), makeEnemyHall('red'), makeTownHall(1), makeTownHall(2), makeHouse(0), makeHouse(1)];
    items.forEach((o, i) => {
      o.position.set(((i % 4) - 1.5) * 8, 0, Math.floor(i / 4) * 9 - 4.5);
      g.add(o);
    });
    return g;
  },
};
