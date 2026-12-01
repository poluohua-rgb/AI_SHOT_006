import * as THREE from 'three';
import { mulberry32, clamp, lerp, smooth } from '../core/util.js';
import { FOCAL, PITCH, fromScreen, groundDepth } from './camera.js';

const D_B = 0.875; // dolly distance of the pose in which the scenery layout was measured (frames 1459-1476)

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function texture(c, { srgb = true, repeat = false, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

/* ------------------------------------------------------------------ sky */

function puff(g, x, y, r) {
  g.moveTo(x + r, y);
  g.arc(x, y, r, 0, Math.PI * 2);
}

/**
 * Cumulus cloud from a list of [x, y, r] lobes (screen pixels of the layout pose). Lobes are
 * unioned, lit from the upper left and shaded lavender underneath, with a few inner billows.
 */
function drawCumulus(g, lobes, rng, { shade = 0.55, k = 1 } = {}) {
  let x0 = 1e9;
  let y0 = 1e9;
  let x1 = -1e9;
  let y1 = -1e9;
  for (const [x, y, r] of lobes) {
    x0 = Math.min(x0, x - r);
    y0 = Math.min(y0, y - r);
    x1 = Math.max(x1, x + r);
    y1 = Math.max(y1, y + r);
  }
  const pad = 30;
  const w = Math.ceil((x1 - x0 + pad * 2) * k);
  const h = Math.ceil((y1 - y0 + pad * 2) * k);
  const c = canvas(w, h);
  const q = c.getContext('2d');
  q.setTransform(k, 0, 0, k, (pad - x0) * k, (pad - y0) * k);
  q.fillStyle = '#ffffff';
  q.beginPath();
  for (const [x, y, r] of lobes) puff(q, x, y, r);
  q.fill();
  q.globalCompositeOperation = 'source-atop';
  const grad = q.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(232,232,242,1)');
  grad.addColorStop(1, `rgba(${lerp(236, 184, shade)},${lerp(237, 189, shade)},${lerp(246, 220, shade)},1)`);
  q.fillStyle = grad;
  q.fillRect(x0 - pad, y0 - pad, x1 - x0 + pad * 2, y1 - y0 + pad * 2);
  // inner billows: each lobe gets a soft shadow crescent at its lower right and a bright cap
  q.filter = 'blur(6px)';
  for (const [x, y, r] of lobes) {
    if (r < 22) continue;
    const sh = q.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.35, x, y, r * 1.05);
    sh.addColorStop(0, 'rgba(255,255,255,0)');
    sh.addColorStop(0.7, 'rgba(206,210,232,0)');
    sh.addColorStop(1, `rgba(192,196,226,${0.85 * shade})`);
    q.fillStyle = sh;
    q.beginPath();
    puff(q, x, y, r * 1.05);
    q.fill();
  }
  for (let i = 0; i < lobes.length; i++) {
    const [x, y, r] = lobes[i];
    if (r < 26) continue;
    const n = 1 + Math.floor(rng() * 2);
    for (let j = 0; j < n; j++) {
      const a = -Math.PI * (0.15 + rng() * 0.7);
      const px = x + Math.cos(a) * r * 0.45 * rng();
      const py = y + Math.sin(a) * r * 0.45 * rng() + r * 0.1;
      const pr = r * (0.3 + rng() * 0.25);
      const hl = q.createRadialGradient(px - pr * 0.2, py - pr * 0.3, 0, px, py, pr);
      hl.addColorStop(0, 'rgba(255,255,255,0.95)');
      hl.addColorStop(0.7, 'rgba(255,255,255,0.5)');
      hl.addColorStop(1, 'rgba(255,255,255,0)');
      q.fillStyle = hl;
      q.beginPath();
      puff(q, px, py, pr);
      q.fill();
    }
  }
  q.filter = 'none';
  g.save();
  g.filter = 'blur(1.2px)';
  g.drawImage(c, x0 - pad, y0 - pad, w / k, h / k);
  g.restore();
}

/** Lobes along a poly-line: big ones on the spine, small ones bubbling along the upper edge. */
function lobesAlong(rng, pts, r0, r1, n, jitter = 0.35) {
  const out = [];
  for (let i = 0; i < n; i++) {
    const f = (i + rng() * 0.6) / n;
    const s = f * (pts.length - 1);
    const k = Math.min(Math.floor(s), pts.length - 2);
    const u = s - k;
    const x = lerp(pts[k][0], pts[k + 1][0], u);
    const y = lerp(pts[k][1], pts[k + 1][1], u);
    const r = lerp(r0, r1, rng());
    out.push([x + (rng() - 0.5) * r * jitter, y + (rng() - 0.5) * r * jitter, r]);
  }
  return out;
}

function buildSky() {
  const SKY_Z = 800;
  const SW = 1150;
  const SH = 660;
  const CW = 2048;
  const CH = Math.round((CW * SH) / SW);
  const c = canvas(CW, CH);
  const g = c.getContext('2d');
  const k = ((SKY_Z / FOCAL) * CW) / SW;
  // work in pixels of the 1280x720 layout frame
  g.setTransform(k, 0, 0, k, CW / 2 - 640 * k, CH / 2 - 360 * k);
  const X0 = -200;
  const X1 = 1480;
  const Y0 = -160;
  const Y1 = 880;

  const sky = g.createLinearGradient(0, -40, 0, 470);
  sky.addColorStop(0, '#6ea6de');
  sky.addColorStop(0.3, '#84b6e4');
  sky.addColorStop(0.62, '#9ec4e8');
  sky.addColorStop(0.85, '#aec4e4');
  sky.addColorStop(1, '#a9b8d8');
  g.fillStyle = sky;
  g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);
  // brighter where the sun sits behind the clouds, top centre-right
  const glow = g.createRadialGradient(660, -60, 20, 660, -60, 620);
  glow.addColorStop(0, 'rgba(255,255,255,0.4)');
  glow.addColorStop(0.5, 'rgba(235,244,255,0.12)');
  glow.addColorStop(1, 'rgba(235,244,255,0)');
  g.fillStyle = glow;
  g.fillRect(X0, Y0, X1 - X0, Y1 - Y0);

  const rng = mulberry32(77);

  // distant pale cloud bank low on the left and right
  g.save();
  g.globalAlpha = 0.75;
  drawCumulus(g, [...lobesAlong(rng, [[-160, 330], [60, 300], [240, 320]], 50, 90, 9), [-60, 380, 140], [150, 390, 130]], rng, { shade: 0.35, k });
  drawCumulus(g, [...lobesAlong(rng, [[1090, 300], [1260, 270], [1460, 290]], 45, 80, 9), [1300, 350, 130]], rng, { shade: 0.3, k });
  g.restore();

  // left cumulus (shows left of and above the big cliff)
  drawCumulus(
    g,
    [
      [-70, 215, 120], [40, 175, 105], [120, 120, 82], [205, 95, 70], [285, 78, 62], [360, 70, 50], [430, 82, 44], [495, 108, 36],
      [20, 250, 110], [150, 215, 110], [280, 180, 100], [400, 160, 80], [470, 150, 50], [-120, 300, 100], [90, 300, 90],
      ...lobesAlong(rng, [[-110, 150], [10, 95], [100, 58], [200, 42], [300, 30], [400, 36], [470, 70], [520, 110]], 18, 38, 30, 0.5),
    ],
    rng,
    { shade: 0.5, k }
  );
  // small cloud peeking out at the top left corner
  drawCumulus(g, [[-140, 10, 80], [-40, -20, 70], [40, -45, 50], ...lobesAlong(rng, [[-150, -40], [70, -30]], 16, 30, 8)], rng, { shade: 0.4, k });

  // the large cumulus tower filling the upper right
  drawCumulus(
    g,
    [
      [1330, 60, 230], [1150, 40, 170], [1010, 30, 130], [900, 40, 100], [1240, 200, 150], [1090, 180, 110], [980, 150, 80],
      [1400, 250, 150], [830, 95, 62], [770, 130, 44], [870, -40, 110], [1000, -80, 140], [1200, -120, 200],
      ...lobesAlong(rng, [[735, 150], [770, 100], [830, 55], [860, 0], [820, -70]], 20, 42, 16, 0.6),
      ...lobesAlong(rng, [[760, 170], [860, 190], [960, 215], [1060, 250], [1160, 300], [1290, 330], [1450, 340]], 22, 46, 26, 0.5),
    ],
    rng,
    { shade: 0.6, k }
  );
  // inner billow edges of the big cloud (grey-lavender creases)
  g.save();
  g.globalAlpha = 0.5;
  drawCumulus(g, lobesAlong(rng, [[900, 120], [1010, 80], [1120, 110], [1230, 60], [1350, 120]], 30, 60, 10, 0.8), rng, { shade: 0.2, k });
  g.restore();

  // haze towards the horizon
  const haze = g.createLinearGradient(0, 250, 0, 520);
  haze.addColorStop(0, 'rgba(176,190,222,0)');
  haze.addColorStop(0.6, 'rgba(172,186,220,0.5)');
  haze.addColorStop(1, 'rgba(170,184,218,0.9)');
  g.fillStyle = haze;
  g.fillRect(X0, 250, X1 - X0, Y1 - 250);

  const tex = texture(c, { aniso: 1 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(SW, SH), new THREE.MeshBasicMaterial({ map: tex, fog: false, depthWrite: false }));
  m.position.copy(fromScreen(640, 360, SKY_Z));
  m.rotation.x = PITCH;
  m.renderOrder = -10;
  m.frustumCulled = false;
  return m;
}

/* ------------------------------------------------------------ god rays */

function buildRays() {
  // drawn in layout-frame pixels on a plane just in front of the cliffs
  const Z = 96;
  const PW = 170;
  const PH = 96;
  const CW = 1024;
  const CH = Math.round((CW * PH) / PW);
  const c = canvas(CW, CH);
  const g = c.getContext('2d');
  const k = ((Z / FOCAL) * CW) / PW;
  g.setTransform(k, 0, 0, k, CW / 2 - 640 * k, CH / 2 - 360 * k);
  const rng = mulberry32(5);
  const sx = 580;
  const sy = -330;
  g.filter = 'blur(2.5px)';
  const shafts = [
    [119, 2.6, 0.2], [114.5, 1.4, 0.26], [111, 3, 0.2], [107.5, 1.2, 0.26], [104, 2.2, 0.2], [100, 1.4, 0.24], [96, 2.6, 0.16],
    [92, 1.2, 0.18], [88, 2, 0.12],
  ];
  for (const [deg, wdeg, a] of shafts) {
    const a0 = THREE.MathUtils.degToRad(deg - wdeg / 2);
    const a1 = THREE.MathUtils.degToRad(deg + wdeg / 2);
    const L = 1250 + rng() * 150;
    const grad = g.createRadialGradient(sx, sy, 330, sx, sy, L);
    grad.addColorStop(0, 'rgba(255,255,255,0)');
    grad.addColorStop(0.18, `rgba(255,252,244,${a})`);
    grad.addColorStop(0.62, `rgba(255,250,240,${a * 0.8})`);
    grad.addColorStop(0.86, `rgba(250,252,255,${a * 0.25})`);
    grad.addColorStop(1, 'rgba(250,252,255,0)');
    g.fillStyle = grad;
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(a0) * L, sy + Math.sin(a0) * L);
    g.lineTo(sx + Math.cos(a1) * L, sy + Math.sin(a1) * L);
    g.closePath();
    g.fill();
  }
  g.filter = 'none';
  const tex = texture(c, { aniso: 1 });
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, fog: false, opacity: 1 });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(PW, PH), mat);
  m.position.copy(fromScreen(640, 360, Z, D_B));
  m.rotation.x = PITCH;
  m.renderOrder = 5;
  return m;
}

/** Soft mist bands that sit in front of the cliff feet. */
function buildMist() {
  const group = new THREE.Group();
  const mk = (Z, v0, v1, alpha, color) => {
    const c = canvas(64, 128);
    const g = c.getContext('2d');
    const grad = g.createLinearGradient(0, 0, 0, 128);
    grad.addColorStop(0, `rgba(${color},0)`);
    grad.addColorStop(0.55, `rgba(${color},${alpha * 0.75})`);
    grad.addColorStop(0.85, `rgba(${color},${alpha})`);
    grad.addColorStop(1, `rgba(${color},${alpha})`);
    g.fillStyle = grad;
    g.fillRect(0, 0, 64, 128);
    const a = fromScreen(640, v0, Z, D_B);
    const b = fromScreen(640, v1, Z, D_B);
    const h = a.y - b.y;
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry((Z / FOCAL) * 2400, h),
      new THREE.MeshBasicMaterial({ map: texture(c, { aniso: 1 }), transparent: true, depthWrite: false, fog: false })
    );
    m.position.set(a.x, (a.y + b.y) / 2, a.z);
    m.renderOrder = 4;
    group.add(m);
  };
  mk(175, 230, 470, 0.42, '178,190,224');
  mk(104, 300, 478, 0.58, '176,189,224');
  return group;
}

/* ------------------------------------------------------------- cliffs */

function pushQuad(pos, col, a, b, c, d, ca, cb, cc, cd) {
  // a-b-c-d counter-clockwise seen from outside
  pos.push(...a, ...b, ...c, ...a, ...c, ...d);
  col.push(...ca, ...cb, ...cc, ...ca, ...cc, ...cd);
}

/**
 * One cliff block given by where its front top edge appears in the layout frame.
 * u0,u1: left/right pixel of the top edge, v: pixel row (vR for a sloping top), z: axial depth.
 */
function cliffBlock(pos, col, { u0, u1, v, vR = v, z, deep = 9, tl = 0.04, tr = 0.04, tf = 0.05, top, bot, tint = 1, side = 0.93 }) {
  const a = fromScreen(u0, v, z, D_B);
  const b = fromScreen(u1, vR, z, D_B);
  const yb = -4;
  const hl = a.y - yb;
  const hr = b.y - yb;
  const zf = a.z;
  const zb = zf - deep;
  const p = {
    ftl: [a.x, a.y, zf], ftr: [b.x, b.y, zf], btl: [a.x + deep * 0.05, a.y, zb], btr: [b.x - deep * 0.05, b.y, zb],
    fbl: [a.x - hl * tl, yb, zf + hl * tf], fbr: [b.x + hr * tr, yb, zf + hr * tf],
    bbl: [a.x - hl * tl, yb, zb], bbr: [b.x + hr * tr, yb, zb],
  };
  const T = new THREE.Color(top).multiplyScalar(tint);
  const B = new THREE.Color(bot);
  const t = [T.r, T.g, T.b];
  const bo = [B.r, B.g, B.b];
  const ts = t.map((x) => x * side);
  const bs = bo.map((x) => lerp(x, x * side, 0.5));
  // front face split into vertical facets of slightly different value, with a pale chamfer along
  // the top edge, like the reference's faceted rock columns
  const n = Math.max(2, Math.round((u1 - u0) / 40));
  const at = (q0, q1, f) => q0.map((x, i) => lerp(x, q1[i], f));
  const bv = (hl + hr) * 0.006;
  for (let i = 0; i < n; i++) {
    const f0 = i / n;
    const f1 = (i + 1) / n;
    const k = 0.965 + ((Math.sin((u0 + i * 37) * 12.9898) * 43758.5453) % 1 + 1) % 1 * 0.07;
    const tk = t.map((x) => x * k);
    const bk = bo.map((x) => x * lerp(1, k, 0.5));
    const tl0 = at(p.ftl, p.ftr, f0);
    const tr0 = at(p.ftl, p.ftr, f1);
    pushQuad(pos, col, at(p.fbl, p.fbr, f0), at(p.fbl, p.fbr, f1), tr0, tl0, bk, bk, tk, tk);
    const rim = t.map((x) => Math.min(1, x * 1.2));
    const d0 = [tl0[0], tl0[1] - bv, tl0[2] + 0.08];
    const d1 = [tr0[0], tr0[1] - bv, tr0[2] + 0.08];
    pushQuad(pos, col, d0, d1, [tr0[0], tr0[1], tr0[2] + 0.08], [tl0[0], tl0[1], tl0[2] + 0.08], tk, tk, rim, rim);
  }
  pushQuad(pos, col, p.bbl, p.fbl, p.ftl, p.btl, bs, bs, ts, ts);
  pushQuad(pos, col, p.fbr, p.bbr, p.btr, p.ftr, bs, bs, ts, ts);
  const lit = t.map((x) => Math.min(1, x * 1.12));
  pushQuad(pos, col, p.ftl, p.ftr, p.btr, p.btl, lit, lit, lit, lit);
}

function buildCliffs() {
  const pos = [];
  const col = [];
  const L = { top: '#6f79a6', bot: '#8f9cc6' };
  const R = { top: '#7482ae', bot: '#95a3cc' };
  const blocks = [
    // left massif, back to front
    { u0: 262, u1: 385, v: 20, vR: 24, z: 132, tl: 0.03, tr: 0, ...L, tint: 1.0 },
    { u0: 378, u1: 474, v: 36, vR: 68, z: 138, tl: 0, tr: 0.03, ...L, tint: 1.08 },
    { u0: 112, u1: 262, v: 166, vR: 160, z: 120, tl: 0.1, tr: 0, ...L, tint: 1.06 },
    { u0: 468, u1: 506, v: 160, vR: 168, z: 128, tl: 0, tr: 0.24, ...L, tint: 1.02 },
    { u0: 245, u1: 420, v: 150, vR: 148, z: 124, tl: 0, tr: 0.02, ...L, tint: 1.03 },
    { u0: 440, u1: 548, v: 300, vR: 306, z: 119, tl: 0, tr: 0.2, ...L, tint: 1.07 },
    { u0: 280, u1: 446, v: 336, vR: 340, z: 113, tl: 0.03, tr: 0.03, top: '#8690bd', bot: '#99a6cf', tint: 1 },
    { u0: 104, u1: 262, v: 332, vR: 330, z: 112, tl: 0.1, tr: 0, top: '#8892bf', bot: '#9aa7cf', tint: 1 },
    { u0: 215, u1: 335, v: 372, vR: 374, z: 106, tl: 0.05, tr: 0.05, top: '#8f9ac5', bot: '#9daad1', tint: 1 },
    { u0: 236, u1: 305, v: 398, vR: 398, z: 99, tl: 0.04, tr: 0.04, top: '#98a2cb', bot: '#a2aed4', tint: 1 },
    { u0: 478, u1: 560, v: 416, vR: 420, z: 104, tl: 0.03, tr: 0.1, top: '#97a2cb', bot: '#a2aed4', tint: 1 },
    { u0: -60, u1: 70, v: 356, vR: 348, z: 150, tl: 0.1, tr: 0.1, top: '#a7b3d8', bot: '#afbbdc', tint: 1 },
    // far middle
    { u0: 536, u1: 612, v: 240, vR: 244, z: 300, top: '#9eadd6', bot: '#aab8dc', tint: 1 },
    { u0: 566, u1: 668, v: 384, vR: 388, z: 190, top: '#94a2cc', bot: '#a4b1d6', tint: 1 },
    // right group, back to front
    { u0: 662, u1: 703, v: 166, vR: 163, z: 250, ...R, tint: 0.97 },
    { u0: 700, u1: 806, v: 157, vR: 166, z: 244, ...R, tint: 1.0 },
    { u0: 925, u1: 1078, v: 180, vR: 184, z: 215, tr: 0.01, ...R, tint: 1.0 },
    { u0: 800, u1: 927, v: 204, vR: 206, z: 226, ...R, tint: 1.05 },
    { u0: 1076, u1: 1128, v: 232, vR: 236, z: 228, ...R, tint: 1.03 },
    { u0: 1124, u1: 1216, v: 242, vR: 246, z: 236, tl: 0, top: '#8f93bb', bot: '#a5a9cc', tint: 1.05 },
    { u0: 640, u1: 762, v: 246, vR: 250, z: 206, ...R, tint: 1.06 },
    { u0: 868, u1: 1004, v: 274, vR: 278, z: 196, ...R, tint: 1.07 },
    { u0: 756, u1: 884, v: 300, vR: 303, z: 192, top: '#8391bb', bot: '#98a6ce', tint: 1 },
    { u0: 998, u1: 1146, v: 318, vR: 322, z: 190, top: '#8795bf', bot: '#9aa8cf', tint: 1 },
    { u0: 1140, u1: 1236, v: 300, vR: 304, z: 210, top: '#8e9bc4', bot: '#9fadd2', tint: 1 },
    { u0: 1228, u1: 1420, v: 258, vR: 290, z: 330, top: '#aab7da', bot: '#b2bfde', tint: 1 },
    { u0: 652, u1: 760, v: 352, vR: 356, z: 176, top: '#8f9dc7', bot: '#9eacd2', tint: 1 },
  ];
  for (const b of blocks) cliffBlock(pos, col, b);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const m = new THREE.Mesh(geo, mat);
  m.renderOrder = -5;
  return m;
}

/* ------------------------------------------------------------- ground */

export const GROUND = { x0: -42, x1: 42, z0: -58, z1: 26 };
const GT = 2048;

/** Meadow height: flat around the castle, a broad hill rising at the far right. */
export function groundHeight(x, z) {
  const hill = 5.4 * Math.exp(-(((x - 70) / 38) ** 2) - ((z + 105) / 50) ** 2);
  const left = 1.4 * Math.exp(-(((x + 60) / 40) ** 2) - ((z + 90) / 50) ** 2);
  const swell = 0.5 * smooth((-z - 30) / 60);
  return hill + left + swell;
}

// centre line of the dirt path: [x, z, half width]
const PATH = [
  [0.1, -60, 0.3], [-0.1, -30, 0.3], [0.5, -18, 0.32], [0.86, -9.6, 0.34], [0.6, -6, 0.5], [-0.15, -4.2, 1.3], [-1.2, -3, 2.4], [-1.0, -1, 2.4],
  [-0.8, 1, 2.3], [-0.28, 2.5, 1.83], [0.25, 3.5, 1.35], [0.72, 4.5, 0.98], [1.1, 5.5, 0.75], [1.42, 6.5, 0.53], [1.74, 7.5, 0.38], [2.08, 8.5, 0.36],
  [2.0, 9.8, 0.38], [1.65, 10.9, 0.4], [1.2, 11.9, 0.4], [0.7, 12.8, 0.42], [0.2, 13.9, 0.45], [-0.2, 15.5, 0.48], [-0.2, 18, 0.5], [0.4, 22, 0.55],
  [1.0, 27, 0.6],
];

function buildGroundTexture() {
  const c = canvas(GT, GT);
  const g = c.getContext('2d');
  const sx = GT / (GROUND.x1 - GROUND.x0);
  const sz = GT / (GROUND.z1 - GROUND.z0);
  const X = (x) => (x - GROUND.x0) * sx;
  const Z = (z) => (z - GROUND.z0) * sz;
  const rng = mulberry32(4242);

  g.fillStyle = '#1fae42';
  g.fillRect(0, 0, GT, GT);
  // depth gradient: deeper blue-green far away, vivid near the camera
  const dg = g.createLinearGradient(0, Z(-58), 0, Z(26));
  dg.addColorStop(0, '#1b8645');
  dg.addColorStop(0.45, '#158539');
  dg.addColorStop(0.72, '#118a30');
  dg.addColorStop(1, '#0a6c26');
  g.fillStyle = dg;
  g.fillRect(0, 0, GT, GT);

  const blob = (x, z, rx, rz, color, alpha) => {
    const gx = X(x);
    const gz = Z(z);
    g.save();
    g.translate(gx, gz);
    g.scale(rx * sx, rz * sz);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    rg.addColorStop(0, `rgba(${color},${alpha})`);
    rg.addColorStop(0.55, `rgba(${color},${alpha * 0.7})`);
    rg.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = rg;
    g.beginPath();
    g.arc(0, 0, 1, 0, Math.PI * 2);
    g.fill();
    g.restore();
  };
  // broad mottling
  for (let i = 0; i < 220; i++) {
    const x = lerp(GROUND.x0, GROUND.x1, rng());
    const z = lerp(GROUND.z0, GROUND.z1, rng());
    const r = 2 + rng() * 5;
    if (rng() < 0.5) blob(x, z, r * 1.6, r, '10,120,44', 0.12 + rng() * 0.14);
    else blob(x, z, r * 1.6, r, '44,190,76', 0.08 + rng() * 0.1);
  }
  // small painterly clumps between the broad mottling and the blade strokes
  for (let i = 0; i < 2400; i++) {
    const x = lerp(GROUND.x0, GROUND.x1, rng());
    const z = lerp(GROUND.z0, GROUND.z1, rng());
    const r = 0.6 + rng() * 1.4;
    if (rng() < 0.5) blob(x, z, r * 1.5, r, '8,104,38', 0.09 + rng() * 0.07);
    else blob(x, z, r * 1.5, r, '58,206,88', 0.07 + rng() * 0.06);
  }
  // sunlit banks either side of the path and around the castle
  const lit = [
    [0.6, 7.2, 4.0, 2.6, 0.9], [1.6, 8.8, 2.6, 2.2, 0.7], [-6.5, 2.4, 4.0, 1.8, 0.12], [-1.0, 12.0, 3.4, 2.2, 0.35], [4.3, 5.4, 2.4, 1.6, 0.12],
    [-9, 4, 4, 2, 0.25], [-7, -2, 5, 2.5, 0.2], [14.5, 9, 3.5, 3, 0.3], [2.5, -9, 5, 3, 0.2], [-3, -12, 6, 4, 0.2],
  ];
  for (const [x, z, rx, rz, a] of lit) blob(x, z, rx, rz, '62,234,96', Math.min(1, a * 1.3));
  // shade: the castle's long shadow over the left front, right of the castle, under the trees, foreground corners
  const dark = [
    [-7.5, 5.6, 6.0, 2.6, 0.75], [-4.2, 7.6, 3.2, 1.6, 0.45],
    [-13.2, 0.9, 3.2, 1.3, 0.75], [14.6, 0.0, 3.0, 1.2, 0.7], [-15, 13, 8, 6, 0.95], [-7, 17.5, 7, 3.5, 0.5], [6.5, 17, 7, 4, 0.5], [-9, 12, 4, 3, 0.5],
    [7.5, 7, 3.6, 3.2, 0.55], [5.2, 5.9, 2.4, 1.3, 0.65], [9.5, 4, 4.5, 2.6, 0.35], [9.5, -17.2, 4.5, 1.4, 0.5], [-13, -31, 4, 1.4, 0.4], [-11, 7, 4, 2.5, 0.35],
  ];
  for (const [x, z, rx, rz, a] of dark) blob(x, z, rx, rz, '6,96,40', a);

  // blade strokes, drawn along z so they read as upright grass from the low camera
  const strokes = (n, len, w, colors, alpha) => {
    g.lineCap = 'round';
    for (let i = 0; i < n; i++) {
      const x = lerp(GROUND.x0, GROUND.x1, rng());
      const z = lerp(GROUND.z0 + 20, GROUND.z1, rng() ** 0.7);
      const l = len * (0.5 + rng());
      g.strokeStyle = colors[Math.floor(rng() * colors.length)];
      g.globalAlpha = alpha * (0.4 + rng() * 0.6);
      g.lineWidth = w * (0.6 + rng() * 0.8);
      g.beginPath();
      g.moveTo(X(x), Z(z));
      g.lineTo(X(x + (rng() - 0.5) * 0.12), Z(z - l));
      g.stroke();
    }
    g.globalAlpha = 1;
  };
  strokes(4000, 0.4, 1.4, ['#129238', '#15983a', '#0f8834', '#1aa03e'], 0.1);
  strokes(4000, 0.4, 1.4, ['#3fd05a', '#52da68', '#34c652', '#62e276'], 0.1);
  // the ref meadow is a soft painterly mottle, so soften the grass layers once before the path goes on
  g.filter = 'blur(1.2px)';
  g.drawImage(c, 0, 0);
  g.filter = 'none';

  // dirt path
  const pathShape = (grow) => {
    g.beginPath();
    const left = [];
    const right = [];
    for (let i = 0; i < PATH.length; i++) {
      const [x, z, w] = PATH[i];
      const p0 = PATH[Math.max(i - 1, 0)];
      const p1 = PATH[Math.min(i + 1, PATH.length - 1)];
      let tx = p1[0] - p0[0];
      let tz = p1[1] - p0[1];
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      left.push([x - tz * (w + grow), z + tx * (w + grow)]);
      right.push([x + tz * (w + grow), z - tx * (w + grow)]);
    }
    const pts = [...left, ...right.reverse()];
    // smooth closed curve through the outline points
    const n = pts.length;
    for (let i = 0; i < n; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % n];
      const mx = (a[0] + b[0]) / 2;
      const mz = (a[1] + b[1]) / 2;
      if (i === 0) g.moveTo(X(mx), Z(mz));
      const c2 = pts[(i + 2) % n];
      g.quadraticCurveTo(X(b[0]), Z(b[1]), X((b[0] + c2[0]) / 2), Z((b[1] + c2[1]) / 2));
    }
    g.closePath();
  };
  g.save();
  g.filter = 'blur(3px)';
  g.fillStyle = 'rgba(9,110,40,0.55)';
  pathShape(0.22);
  g.fill();
  g.filter = 'blur(1.5px)';
  g.fillStyle = '#ab8e86';
  pathShape(0);
  g.fill();
  g.filter = 'none';
  g.clip();
  // dirt mottling
  for (let i = 0; i < 500; i++) {
    const p = PATH[Math.floor(rng() * PATH.length)];
    const x = p[0] + (rng() - 0.5) * 6;
    const z = p[1] + (rng() - 0.5) * 6;
    blob(x, z, 0.3 + rng() * 0.9, 0.2 + rng() * 0.5, rng() < 0.5 ? '146,118,112' : '190,164,152', 0.35);
  }
  g.restore();
  // grass blades creeping over the path edge
  g.lineCap = 'round';
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const segLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(segLen * 26);
    for (let j = 0; j < n; j++) {
      const f = rng();
      const x = lerp(a[0], b[0], f);
      const z = lerp(a[1], b[1], f);
      const w = lerp(a[2], b[2], f);
      let tx = b[0] - a[0];
      let tz = b[1] - a[1];
      tx /= segLen;
      tz /= segLen;
      const side = rng() < 0.5 ? -1 : 1;
      const off = w + 0.12 - rng() * 0.3;
      const px = x + -tz * side * off;
      const pz = z + tx * side * off;
      g.strokeStyle = ['#2fc452', '#4ddb66', '#1faa40', '#63e678'][Math.floor(rng() * 4)];
      g.lineWidth = 1.5 + rng() * 2;
      g.globalAlpha = 0.9;
      g.beginPath();
      g.moveTo(X(px), Z(pz));
      g.lineTo(X(px + (rng() - 0.5) * 0.2), Z(pz - 0.25 - rng() * 0.5));
      g.stroke();
    }
  }
  g.globalAlpha = 1;
  return texture(c, { aniso: 16 });
}

function buildGround() {
  const group = new THREE.Group();
  const tex = buildGroundTexture();
  const fogged = { fog: true };
  // near field: textured
  const w = GROUND.x1 - GROUND.x0;
  const d = GROUND.z1 - GROUND.z0;
  const geo = new THREE.PlaneGeometry(w, d, 42, 42);
  geo.rotateX(-Math.PI / 2);
  geo.translate((GROUND.x0 + GROUND.x1) / 2, 0, (GROUND.z0 + GROUND.z1) / 2);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) p.setY(i, groundHeight(p.getX(i), p.getZ(i)));
  geo.computeVertexNormals();
  const near = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ map: tex, ...fogged }));
  near.receiveShadow = true;
  group.add(near);
  // far field: plain, slightly below so the seam never shows
  const far = new THREE.PlaneGeometry(700, 420, 70, 42);
  far.rotateX(-Math.PI / 2);
  far.translate(10, 0, -150);
  const fp = far.attributes.position;
  const colors = [];
  const cA = new THREE.Color('#1e904b');
  for (let i = 0; i < fp.count; i++) {
    const x = fp.getX(i);
    const z = fp.getZ(i);
    const inside = x > GROUND.x0 + 1 && x < GROUND.x1 - 1 && z > GROUND.z0 + 1 && z < GROUND.z1 - 1;
    fp.setY(i, groundHeight(x, z) - (inside ? 0.6 : 0.02));
    colors.push(cA.r, cA.g, cA.b);
  }
  far.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  far.computeVertexNormals();
  const farMesh = new THREE.Mesh(far, new THREE.MeshLambertMaterial({ vertexColors: true, ...fogged }));
  group.add(farMesh);
  return group;
}

/* --------------------------------------------------------------- trees */

const SUN_DIR = new THREE.Vector3(-0.62, 0.66, 0.42).normalize();

/**
 * Low-poly pine with its sun shading baked into vertex colours (lit yellow-green on the sun
 * side, deep green in shade) so the two framing trees read like the reference regardless of
 * the scene lights.
 */
function pineGeometry(rng, { h = 6, r = 1.4, tiers = 6, sides = 7, lit = '#9bd764', mid = '#4d8246', shade = '#2f5237', haze = 0 }) {
  const pos = [];
  const col = [];
  const trunkH = h * 0.11;
  const cLit = new THREE.Color(lit);
  const cMid = new THREE.Color(mid);
  const cShade = new THREE.Color(shade);
  const cHaze = new THREE.Color('#8fa6c4');
  const cTrunk = new THREE.Color('#5a4040');
  const n = new THREE.Vector3();
  const e1 = new THREE.Vector3();
  const e2 = new THREE.Vector3();
  const tmp = new THREE.Color();
  const tri = (a, b, c, base) => {
    e1.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    e2.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
    n.crossVectors(e1, e2).normalize();
    const l = n.dot(SUN_DIR);
    if (base) tmp.copy(base).multiplyScalar(0.75 + 0.35 * clamp(l));
    else if (l > 0.25) tmp.copy(cMid).lerp(cLit, smooth((l - 0.25) / 0.45));
    else tmp.copy(cShade).lerp(cMid, smooth((l + 0.35) / 0.6));
    if (haze) tmp.lerp(cHaze, haze);
    pos.push(...a, ...b, ...c);
    for (let k = 0; k < 3; k++) col.push(tmp.r, tmp.g, tmp.b);
  };
  const ring = (y, rad, off, phase, wob = 0) => {
    const out = [];
    for (let i = 0; i < sides; i++) {
      const a = phase + (i / sides) * Math.PI * 2;
      const rr = rad * (1 + wob * (((i * 7) % 3) - 1));
      out.push([Math.cos(a) * rr + off[0], y + Math.cos(a + off[2]) * rad * 0.07, Math.sin(a) * rr + off[1]]);
    }
    return out;
  };
  const band = (r0, r1, base) => {
    for (let i = 0; i < sides; i++) {
      const j = (i + 1) % sides;
      tri(r0[i], r1[i], r1[j], base);
      tri(r0[i], r1[j], r0[j], base);
    }
  };
  band(ring(0, r * 0.15, [0, 0, 0], 0), ring(trunkH + 0.4, r * 0.11, [0, 0, 0], 0), cTrunk);
  const usable = h - trunkH;
  const step = usable / (tiers + 0.55);
  let y = trunkH;
  for (let t = 0; t < tiers; t++) {
    const f = t / (tiers - 1);
    const rad = r * lerp(1, 0.3, f ** 0.9);
    const radTop = rad * 0.42;
    const off = [(rng() - 0.5) * 0.1 * rad, (rng() - 0.5) * 0.1 * rad, rng() * 6.28];
    const phase = rng() * 6.28;
    const lower = ring(y, rad, off, phase, 0.06);
    const last = t === tiers - 1;
    const upper = last ? ring(h, 0.015, [0, 0, 0], phase) : ring(y + step * 1.5, radTop, off, phase);
    const lip = ring(y + step * 0.12, rad * 0.5, off, phase);
    band(lip, lower, null);
    band(lower, upper, null);
    y += step;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildTrees() {
  const group = new THREE.Group();
  const rng = mulberry32(31);
  const sway = [];
  const nearMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: true });
  const farMat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false });
  const add = (tip, h, opts, mat, cast) => {
    const m = new THREE.Mesh(pineGeometry(rng, { h, ...opts }), mat);
    m.position.set(tip.x, tip.y - h, tip.z);
    m.castShadow = cast;
    group.add(m);
    return m;
  };
  // the two big pines framing the shot (tip pixel in the final pose, measured depth)
  // Tip and base measured at f=1450 (off the left edge), 1470, 1500, 1530 and 1570.
  // A final-pose tip of (16, 298) at depth 26 follows the camera move at all five.
  // Height 5.88 puts the trunk base on the measured ground line, about 14 px above h=6.2.
  const tl = add(fromScreen(16, 298, 26), 5.88, { r: 1.5, tiers: 6, lit: '#4c8546', mid: '#36613b', shade: '#294b33' }, nearMat, true);
  const tr = add(fromScreen(1274, 320, 26.2), 5.7, { r: 1.4, tiers: 6, lit: '#4e8846', mid: '#37613b', shade: '#2a4b34' }, nearMat, true);
  // The reference tip stays on that parallax path. A 0.09 rad swing throws it ~25 px off at f=1500 and f=1570.
  sway.push([tl, 0.0, 0.018], [tr, 1.7, 0.09]);
  // distant small pines: [u, v of the tip in the final pose, depth, height, haze]
  const far = [
    [57, 398, 62, 4.6, 0.5], [107, 396, 71, 5.4, 0.55], [377, 438, 57, 3.3, 0.42], [408, 455, 58, 2.3, 0.42], [850, 430, 47, 2.8, 0.25],
    [876, 444, 49, 2.0, 0.28], [1165, 372, 101, 5.6, 0.62], [1213, 362, 92, 6.0, 0.55], [1242, 384, 110, 5.0, 0.66], [1300, 380, 96, 5.5, 0.6],
    [-20, 420, 80, 5, 0.6], [1262, 395, 150, 6, 0.75],
  ];
  for (const [u, v, z, h, haze] of far) add(fromScreen(u, v, z), h, { r: h * 0.24, tiers: 5, sides: 6, haze, lit: '#6fae58' }, farMat, false);
  return { group, sway };
}

/* ----------------------------------------------------- rocks, log, bush */

function prism(pts, y0, y1, colTop, colSide, inset = 0.0, rise = 0, shades = null) {
  // pts: outline [x, z] ordered left-back, front, right-back (clockwise seen from above with +z towards the viewer)
  const pos = [];
  const col = [];
  const n = pts.length;
  let cx = 0;
  let cz = 0;
  for (const q of pts) {
    cx += q[0] / n;
    cz += q[1] / n;
  }
  const topPts = pts.map(([x, z]) => [lerp(x, cx, inset), lerp(z, cz, inset)]);
  const topY = (q) => y1 + rise * (cz - q[1]);
  const T = new THREE.Color(colTop);
  const S = new THREE.Color(colSide);
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    const a = [pts[i][0], y0, pts[i][1]];
    const b = [pts[j][0], y0, pts[j][1]];
    const c = [topPts[j][0], topY(topPts[j]), topPts[j][1]];
    const d = [topPts[i][0], topY(topPts[i]), topPts[i][1]];
    pos.push(...a, ...b, ...c, ...a, ...c, ...d);
    const k2 = shades ? shades[i % shades.length] : 1;
    for (let k = 0; k < 6; k++) col.push(S.r * k2, S.g * k2, S.b * k2);
  }
  for (let i = 1; i < n - 1; i++) {
    pos.push(topPts[0][0], topY(topPts[0]), topPts[0][1], topPts[i][0], topY(topPts[i]), topPts[i][1], topPts[i + 1][0], topY(topPts[i + 1]), topPts[i + 1][1]);
    for (let k = 0; k < 3; k++) col.push(T.r, T.g, T.b);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.computeVertexNormals();
  return geo;
}

function buildRocks() {
  const group = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true });
  // the big boulder right of the castle; outline from the two faces visible in the layout frames
  const crack = fromScreen(890, 536, 41.5);
  const rgt = fromScreen(987, 536, 42.5);
  const top = fromScreen(890, 484, 41.5).y;
  const x0 = crack.x - 2.7;
  const zc = crack.z;
  const boulder = new THREE.Mesh(
    prism(
      [
        [x0, zc - 0.9], [crack.x, zc + 0.15], [rgt.x, rgt.z - 0.25], [rgt.x + 0.1, rgt.z - 2.6], [x0 + 0.5, zc - 3.0],
      ],
      -0.3,
      top - 0.12,
      '#dcbfb8',
      '#8e92b6',
      0.04,
      0.13,
      [0.9, 1, 1.02, 0.9, 0.9]
    ),
    mat
  );
  boulder.castShadow = true;
  group.add(boulder);
  // low pink slab leaning against its left end
  const slab = new THREE.Mesh(prism([[x0 - 1.9, zc - 0.5], [x0 - 0.2, zc + 0.3], [x0 + 0.3, zc - 1.4], [x0 - 1.5, zc - 1.8]], -0.2, 0.42, '#d8beb6', '#a898a8', 0.1, 0.1), mat);
  group.add(slab);
  // rock under the two distant pines, mid left
  const fr = fromScreen(400, 512, 57);
  group.add(new THREE.Mesh(prism([[fr.x - 1.9, fr.z - 0.3], [fr.x + 1.5, fr.z], [fr.x + 1.2, fr.z - 2], [fr.x - 1.6, fr.z - 2.2]], -0.3, 1.25, '#c9c0d6', '#99a0c4', 0.06, 0.1), mat));
  // far rocks at the meadow edge
  const fr2 = fromScreen(300, 470, 96);
  group.add(new THREE.Mesh(prism([[fr2.x - 3, fr2.z], [fr2.x + 3, fr2.z], [fr2.x + 2.6, fr2.z - 4], [fr2.x - 2.6, fr2.z - 4]], -0.3, 2.4, '#c2c2dc', '#a3abd0', 0.05, 0.08), mat));
  // small stones on the meadow
  const pebble = (x, z, s) => {
    const m = new THREE.Mesh(prism([[-0.5, 0.3], [0.2, 0.45], [0.55, 0], [0.2, -0.4], [-0.45, -0.3]], -0.05, 0.3, '#c9c4d2', '#8c8fae', 0.25), mat);
    m.position.set(x, 0, z);
    m.scale.setScalar(s);
    group.add(m);
  };
  pebble(-2.25, 9.0, 0.42);
  pebble(-0.7, 2.6, 0.3);
  return group;
}

function barkTexture() {
  // u runs around the trunk, v along it: long ridges and grooves with a few knots
  const c = canvas(256, 512);
  const g = c.getContext('2d');
  const rng = mulberry32(31);
  g.fillStyle = '#7a4428';
  g.fillRect(0, 0, 256, 512);
  for (let i = 0; i < 26; i++) {
    const x = rng() * 256;
    const w = 3 + rng() * 9;
    const light = rng() < 0.55;
    g.strokeStyle = light ? `rgba(196,122,66,${0.35 + rng() * 0.35})` : `rgba(64,32,18,${0.45 + rng() * 0.35})`;
    g.lineWidth = light ? w : w * 0.5;
    g.beginPath();
    let px = x;
    g.moveTo(px, -10);
    for (let y = 0; y <= 520; y += 40) {
      px += (rng() - 0.5) * 6;
      g.lineTo(px, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 6; i++) {
    const x = rng() * 256;
    const y = rng() * 512;
    g.fillStyle = 'rgba(52,26,14,0.8)';
    g.beginPath();
    g.ellipse(x, y, 5 + rng() * 4, 9 + rng() * 6, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = 'rgba(176,108,58,0.8)';
    g.lineWidth = 2;
    g.stroke();
  }
  const t = texture(c, { aniso: 4 });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function buildLog() {
  const group = new THREE.Group();
  const barkMap = barkTexture();
  const bark = new THREE.MeshLambertMaterial({ color: '#e8f8ff', map: barkMap });
  const barkDark = new THREE.MeshLambertMaterial({ color: '#c4ccd0', map: barkMap });
  const cut = new THREE.MeshLambertMaterial({ color: '#b27444' });
  const L = 2.0;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.27, L, 10, 5), bark);
  const bp = body.geometry.attributes.position;
  const rng = mulberry32(9);
  for (let i = 0; i < bp.count; i++) {
    const y = bp.getY(i);
    if (Math.abs(y) < L / 2 - 0.01) {
      const k = 1 + (rng() - 0.5) * 0.14;
      bp.setX(i, bp.getX(i) * k);
      bp.setZ(i, bp.getZ(i) * k);
    }
  }
  body.geometry.computeVertexNormals();
  body.rotation.z = Math.PI / 2;
  body.castShadow = true;
  group.add(body);
  // broken, splintered end instead of a clean saw cut
  const endA = new THREE.Mesh(new THREE.ConeGeometry(0.23, 0.22, 10, 1, true), cut);
  endA.rotation.z = Math.PI / 2;
  endA.position.x = -L / 2 - 0.1;
  group.add(endA);
  // forked prong at the broken end and a branch curling up at the other
  const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.16, 0.75, 8), barkDark);
  fork.position.set(-L / 2 + 0.05, 0.12, 0.16);
  fork.rotation.set(0.35, 0, Math.PI / 2 - 0.35);
  group.add(fork);
  const stub = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.15, 0.6, 8), barkDark);
  stub.position.set(0.8, 0.32, -0.04);
  stub.rotation.z = -0.75;
  group.add(stub);
  const stub2 = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.11, 0.38, 7), barkDark);
  stub2.position.set(-0.3, 0.3, 0.2);
  stub2.rotation.set(0.9, 0, 0.3);
  group.add(stub2);
  const twigMat = new THREE.MeshLambertMaterial({ color: '#5a3420' });
  for (const [x, y, z, rx, rz, l] of [[-1.1, 0.2, 0.32, 0.6, 1.0, 0.4], [-0.95, 0.25, 0.05, -0.4, 0.5, 0.32], [1.05, 0.55, -0.02, 0.2, -1.4, 0.28]]) {
    const tw = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.03, l, 5), twigMat);
    tw.position.set(x, y, z);
    tw.rotation.set(rx, 0, rz);
    group.add(tw);
  }
  const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshLambertMaterial({ color: '#3fae48' }));
  leaf.scale.set(1.6, 0.35, 0.9);
  leaf.position.set(0.1, 0.27, 0);
  group.add(leaf);
  // grey rock the right end rests on
  const rock = new THREE.Mesh(
    prism([[0.3, 0.6], [1.5, 0.55], [1.7, -0.2], [1.1, -0.6], [0.2, -0.4]], -0.45, -0.12, '#bcc0d6', '#8990b2', 0.12),
    new THREE.MeshBasicMaterial({ vertexColors: true })
  );
  group.add(rock);
  group.position.set(-2.9, 0.12, 13.5);
  group.rotation.y = 0.75;
  group.rotation.z = 0.04;
  return group;
}

function buildBush() {
  const group = new THREE.Group();
  const rng = mulberry32(12);
  const mats = ['#3f9a3a', '#2f7f30', '#56b044'].map((c) => new THREE.MeshLambertMaterial({ color: c, side: THREE.DoubleSide }));
  for (let i = 0; i < 16; i++) {
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 5), mats[i % 3]);
    const a = rng() * 6.28;
    const r = rng() * 0.3;
    leaf.scale.set(0.6, 0.9 + rng() * 0.6, 0.35);
    leaf.position.set(Math.cos(a) * r, 0.18 + rng() * 0.12, Math.sin(a) * r);
    leaf.rotation.set((rng() - 0.5) * 1.2, a, (rng() - 0.5) * 1.2);
    group.add(leaf);
  }
  group.position.set(2.4, 0, 14.3);
  return group;
}

/* --------------------------------------------------------- grass tufts */

function buildTuftTexture() {
  const c = canvas(128, 64);
  const g = c.getContext('2d');
  const rng = mulberry32(8);
  g.clearRect(0, 0, 128, 64);
  g.lineCap = 'round';
  for (let i = 0; i < 26; i++) {
    const x = 10 + rng() * 108;
    const h = 22 + rng() * 38;
    const lean = (rng() - 0.5) * 22;
    const w = 5 + rng() * 5;
    const shade = 200 + Math.floor(rng() * 55);
    g.fillStyle = `rgb(${shade},${shade},${shade})`;
    g.beginPath();
    g.moveTo(x - w / 2, 64);
    g.quadraticCurveTo(x - w / 4 + lean * 0.3, 64 - h * 0.6, x + lean, 64 - h);
    g.quadraticCurveTo(x + w / 4 + lean * 0.4, 64 - h * 0.5, x + w / 2, 64);
    g.closePath();
    g.fill();
  }
  return texture(c, { aniso: 4 });
}

function inPath(x, z, margin = 0) {
  for (let i = 0; i < PATH.length - 1; i++) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const f = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz));
    const px = a[0] + dx * f;
    const pz = a[1] + dz * f;
    const w = lerp(a[2], b[2], f) + margin;
    if ((x - px) ** 2 + (z - pz) ** 2 < w * w) return true;
  }
  return false;
}

function buildTufts() {
  const rng = mulberry32(2024);
  const tex = buildTuftTexture();
  const geo = new THREE.PlaneGeometry(1, 0.5);
  geo.translate(0, 0.25, 0);
  const mat = new THREE.MeshBasicMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, fog: true });
  const items = [];
  const palette = ['#0f8c35', '#0c7e30', '#27b94a', '#2fc24f', '#35c956', '#3fd05c', '#2bbd4c', '#31c452'];
  const tryAdd = (x, z, s, ci, onEdge = false) => {
    if (!onEdge && inPath(x, z, 0.05)) return;
    if (Math.abs(x + 0.3) < 4.5 && z > -3 && z < 3.3) return; // castle footprint
    items.push([x, z, s, ci]);
  };
  // scattered over the near meadow only: further back they shrink to hard specks the ref's soft meadow doesn't have
  for (let i = 0; i < 220; i++) {
    const z = lerp(-14, 21, rng() ** 0.8);
    if (z < 6) continue;
    const span = 6 + (25 - z) * 0.62;
    const x = -0.4 + (rng() * 2 - 1) * span;
    tryAdd(x, z, 0.2 + rng() * 0.24, 2 + Math.floor(rng() * (palette.length - 2)));
  }
  // fringe along both path edges
  for (let i = 5; i < PATH.length - 1; i++) {
    const a = PATH[i];
    const b = PATH[i + 1];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const n = Math.ceil(len * 5);
    for (let j = 0; j < n; j++) {
      const f = rng();
      const side = rng() < 0.5 ? -1 : 1;
      const w = lerp(a[2], b[2], f) + 0.1 + rng() * 0.25;
      const tx = (b[0] - a[0]) / len;
      const tz = (b[1] - a[1]) / len;
      tryAdd(lerp(a[0], b[0], f) - tz * side * w, lerp(a[1], b[1], f) + tx * side * w, 0.2 + rng() * 0.22, 3 + Math.floor(rng() * 3), true);
    }
  }
  // dark clumps at the foot of the big trees and the castle
  const clump = (cx, cz, rx, rz, n, s) => {
    for (let i = 0; i < n; i++) tryAdd(cx + (rng() * 2 - 1) * rx, cz + (rng() * 2 - 1) * rz, s * (0.7 + rng() * 0.6), Math.floor(rng() * 2));
  };
  clump(-12.6, 1.4, 2.6, 0.7, 60, 0.7);
  clump(14.2, 0.4, 2.4, 0.6, 50, 0.7);
  clump(-0.2, 3.5, 3.6, 0.25, 0, 0.6);
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  items.forEach(([x, z, s, ci], i) => {
    e.set(0, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.12);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, groundHeight(x, z) - 0.02, z), q, new THREE.Vector3(s * (0.8 + rng() * 0.6), s * (0.7 + rng() * 0.7), 1));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.set(palette[ci]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/** Taller bright tufts hugging the castle base; they only exist once the base has been raised. */
function buildBaseTufts() {
  const rng = mulberry32(515);
  const geo = new THREE.PlaneGeometry(1, 0.5);
  geo.translate(0, 0.25, 0);
  const mat = new THREE.MeshBasicMaterial({ map: buildTuftTexture(), alphaTest: 0.5, side: THREE.DoubleSide, fog: true });
  const items = [];
  const row = (x0, x1, z0, z1, n, s) => {
    for (let i = 0; i < n; i++) items.push([lerp(x0, x1, rng()), lerp(z0, z1, rng()), s * (0.7 + rng() * 0.6)]);
  };
  row(-3.5, -0.95, 3.25, 3.75, 46, 0.62);
  row(-4.8, -3.3, 1.2, 2.6, 22, 0.55);
  row(2.6, 4.6, 1.6, 3.3, 22, 0.55);
  row(2.9, 3.6, 3.2, 3.8, 8, 0.5);
  const palette = ['#2fd052', '#3fe060', '#25b848', '#4ee86c'];
  const mesh = new THREE.InstancedMesh(geo, mat, items.length);
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  items.forEach(([x, z, s], i) => {
    e.set(0, (rng() - 0.5) * 0.5, (rng() - 0.5) * 0.12);
    q.setFromEuler(e);
    m4.compose(new THREE.Vector3(x, -0.02, z), q, new THREE.Vector3(s * 1.1, s * 1.2, 1));
    mesh.setMatrixAt(i, m4);
    mesh.setColorAt(i, col.set(palette[i % palette.length]));
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.instanceColor.needsUpdate = true;
  return mesh;
}

/* ------------------------------------------------------------ assemble */

export function buildEnvironment(scene) {
  const hazeColor = new THREE.Color('#a9bbdc');
  scene.fog = new THREE.Fog(hazeColor, 30, 230);
  scene.background = new THREE.Color('#9fbfe2');

  const sky = buildSky();
  const cliffs = buildCliffs();
  const mist = buildMist();
  const rays = buildRays();
  const ground = buildGround();
  const trees = buildTrees();
  const rocks = buildRocks();
  const log = buildLog();
  const bush = buildBush();
  const tufts = buildTufts();
  const baseTufts = buildBaseTufts();
  scene.add(sky, cliffs, mist, rays, ground, trees.group, rocks, log, bush, tufts, baseTufts);
  const skyRestX = sky.position.x;
  const skyRestY = sky.position.y;
  const rayRestX = rays.position.x;

  return {
    update(t) {
      baseTufts.visible = t * 30 > 1454.5;
      log.visible = t * 30 >= 1455;
      for (const [m, ph, amp = 0.09] of trees.sway) {
        m.rotation.z = Math.sin(t * 1.6 + ph) * amp;
        m.rotation.x = Math.sin(t * 1.1 + ph * 2) * amp * 0.55;
      }
      // Two incommensurate sines, so the clouds never sit still and never walk off the frame.
      sky.position.x = skyRestX + Math.sin(t * 1.7) * 12 + Math.sin(t * 0.53) * 8;
      sky.position.y = skyRestY + Math.sin(t * 1.15 + 0.6) * 5;
      rays.position.x = rayRestX + Math.sin(t * 1.3) * 4 + Math.sin(t * 0.61) * 2.5;
      rays.material.opacity = 0.74 + Math.sin(t * 1.6) * 0.18;
    },
  };
}

export { groundDepth };
