import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../core/util.js';
import { FOCAL, cameraAt, groundPoint } from './camera.js';
import { groundHeight } from './env.js';
import { addOutlines } from '../core/outline.js';

// Castle local frame: x to the right, y up, z towards the camera. The front faces of the two
// big pillars are at z = ZF; the body is centred on the origin.
const ZF = 2.6;
const TAU = Math.PI * 2;

function canvasTexture(w, h, draw, { repeat = false } = {}) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/**
 * Ashlar masonry: large staggered courses of warm greige stone with soft per-block tone and 1 px seams only
 * ~15 luma below the stone (ref f=1585: 28-42 x 18-26 px blocks, no dark mortar). One repeat = 2 x 2 units.
 */
function masonryTexture(seed) {
  return canvasTexture(
    256,
    256,
    (g, w, h) => {
      const rng = mulberry32(seed);
      g.fillStyle = '#ebe3e3';
      g.fillRect(0, 0, w, h);
      const rows = 3;
      const rh = h / rows;
      for (let r = 0; r < rows; r++) {
        let x = -rng() * 60;
        while (x < w) {
          const bw = 70 + rng() * 50;
          const t = 0.96 + rng() * 0.06;
          const c = (v) => Math.round(Math.min(255, v * t));
          for (const bx of x + bw > w ? [x, x - w] : [x]) {
            g.fillStyle = `rgb(${c(252)},${c(246)},${c(244)})`;
            g.fillRect(bx + 1, r * rh + 1, bw - 2, rh - 2);
            const sh = g.createLinearGradient(0, r * rh, 0, (r + 1) * rh);
            sh.addColorStop(0, 'rgba(255,255,255,0.08)');
            sh.addColorStop(0.2, 'rgba(255,255,255,0)');
            sh.addColorStop(0.8, 'rgba(0,0,0,0)');
            sh.addColorStop(1, 'rgba(60,40,38,0.07)');
            g.fillStyle = sh;
            g.fillRect(bx + 1, r * rh + 1, bw - 2, rh - 2);
          }
          x += bw;
        }
      }
      plaster(g, w, h, rng, 30);
    },
    { repeat: true }
  );
}

/** Soft painterly plaster grain and faint weathering streaks, no joints. */
function plaster(g, w, h, rng, streaks) {
  for (let i = 0; i < 60; i++) {
    const px = rng() * w;
    const py = rng() * h;
    const r = 18 + rng() * 40;
    const warm = rng() < 0.5;
    const gr = g.createRadialGradient(px, py, 0, px, py, r);
    gr.addColorStop(0, warm ? 'rgba(200,150,110,0.05)' : 'rgba(90,85,100,0.045)');
    gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr;
    for (const ox of [0, -w, w]) for (const oy of [0, -h, h]) g.fillRect(px - r + ox, py - r + oy, 2 * r, 2 * r);
  }
  for (let i = 0; i < streaks; i++) {
    const sx = rng() * w;
    const sy = rng() * h;
    const len = 40 + rng() * 170;
    const sw = 1.5 + rng() * 4.5;
    const st = g.createLinearGradient(0, sy, 0, sy + len);
    const a = 0.015 + rng() * 0.035;
    st.addColorStop(0, `rgba(70,52,56,${a})`);
    st.addColorStop(1, 'rgba(70,52,56,0)');
    g.fillStyle = st;
    for (const oy of [0, -h]) g.fillRect(sx, sy + oy, sw, len);
  }
}

/** Smooth cast stone for the battered buttresses and piers (ref: zero block lines on them). */
function smoothStoneTexture(seed) {
  return canvasTexture(
    256,
    256,
    (g, w, h) => {
      const rng = mulberry32(seed);
      g.fillStyle = '#f6f0ee';
      g.fillRect(0, 0, w, h);
      plaster(g, w, h, rng, 24);
    },
    { repeat: true }
  );
}

function tileTexture() {
  return canvasTexture(
    128,
    128,
    (g, w, h) => {
      g.fillStyle = '#3a5fd0';
      g.fillRect(0, 0, w, h);
      const rows = 4;
      const rh = h / rows;
      const rng = mulberry32(5);
      for (let r = 0; r < rows; r++) {
        const off = (r % 2) * 16;
        for (let x = -32 + off; x < w; x += 32) {
          const l = 48 + rng() * 14;
          g.fillStyle = `hsl(223,62%,${l}%)`;
          g.fillRect(x + 1, r * rh + 1, 30, rh - 2);
          g.fillStyle = 'rgba(150,196,255,0.75)';
          g.fillRect(x + 1, r * rh + rh - 7, 30, 5);
          g.fillStyle = 'rgba(24,44,130,0.6)';
          g.fillRect(x, r * rh, 32, 2.5);
          g.fillRect(x, r * rh, 2, rh);
        }
      }
    },
    { repeat: true }
  );
}

function doorTexture() {
  return canvasTexture(128, 208, (g, w, h) => {
    g.fillStyle = '#6a3a2c';
    g.fillRect(0, 0, w, h);
    const planks = 6;
    const pw = (w - 8) / planks;
    const rng = mulberry32(77);
    for (let i = 0; i < planks; i++) {
      const l = 50 + rng() * 7;
      g.fillStyle = `hsl(17,50%,${l}%)`;
      g.fillRect(4 + i * pw + 1, 4, pw - 2, h - 8);
      g.fillStyle = 'rgba(255,190,140,0.25)';
      g.fillRect(4 + i * pw + 1, 4, 2.5, h - 8);
    }
    g.fillStyle = '#5a3026';
    g.fillRect(w / 2 - 2.5, 0, 5, h);
    for (const y of [26, h - 52]) {
      g.fillStyle = '#76442c';
      g.fillRect(4, y, w - 8, 15);
      g.fillStyle = 'rgba(40,16,10,0.45)';
      g.fillRect(4, y + 15, w - 8, 3);
      for (let i = 0; i < 6; i++) {
        const rx = 14 + i * 20;
        const ry = y + 7.5;
        g.fillStyle = 'rgba(30,12,8,0.55)';
        g.beginPath();
        g.arc(rx + 0.8, ry + 1.6, 3.6, 0, TAU);
        g.fill();
        const rg = g.createRadialGradient(rx - 1.2, ry - 1.4, 0.3, rx, ry, 3.6);
        rg.addColorStop(0, '#f0c49a');
        rg.addColorStop(0.45, '#c98a5e');
        rg.addColorStop(1, '#5a3424');
        g.fillStyle = rg;
        g.beginPath();
        g.arc(rx, ry, 3.4, 0, TAU);
        g.fill();
      }
    }
    for (const x of [w / 2 - 15, w / 2 + 15]) {
      g.strokeStyle = 'rgba(40,16,10,0.5)';
      g.lineWidth = 4.5;
      g.beginPath();
      g.arc(x + 1, h * 0.52 + 2, 8.5, 0, TAU);
      g.stroke();
      g.strokeStyle = '#6a4632';
      g.beginPath();
      g.arc(x, h * 0.52, 8.5, 0, TAU);
      g.stroke();
      g.strokeStyle = '#c9946a';
      g.lineWidth = 1.6;
      g.beginPath();
      g.arc(x, h * 0.52, 9, Math.PI * 1.05, Math.PI * 1.85);
      g.stroke();
      g.fillStyle = '#5a3a2c';
      g.beginPath();
      g.arc(x, h * 0.52 - 9, 4, 0, TAU);
      g.fill();
    }
  });
}

/**
 * Box with independent bottom and top rectangles (tapered pillars, flared caps).
 * b / t = [x0, x1, z0, z1] at y0 / y1. UVs are world-scaled (0.5 per unit) for the masonry map.
 */
function blockGeometry(b, t, y0, y1) {
  const P = [
    [b[0], y0, b[3]], [b[1], y0, b[3]], [b[1], y0, b[2]], [b[0], y0, b[2]],
    [t[0], y1, t[3]], [t[1], y1, t[3]], [t[1], y1, t[2]], [t[0], y1, t[2]],
  ];
  const pos = [];
  const uv = [];
  const quad = (a, b2, c, d, uvOf) => {
    for (const i of [a, b2, c, a, c, d]) {
      pos.push(...P[i]);
      uv.push(...uvOf(P[i]));
    }
  };
  const k = 0.5;
  quad(0, 1, 5, 4, (p) => [p[0] * k, p[1] * k]);
  quad(2, 3, 7, 6, (p) => [-p[0] * k, p[1] * k]);
  quad(1, 2, 6, 5, (p) => [-p[2] * k + 0.37, p[1] * k]);
  quad(3, 0, 4, 7, (p) => [p[2] * k + 0.61, p[1] * k]);
  quad(4, 5, 6, 7, (p) => [p[0] * k, -p[2] * k]);
  quad(3, 2, 1, 0, (p) => [p[0] * k, p[2] * k]);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.computeVertexNormals();
  return geo;
}

function shadowed(m, cast = true) {
  m.castShadow = cast;
  m.receiveShadow = true;
  return m;
}

export function buildCastle() {
  const root = new THREE.Group();
  const stoneMap = masonryTexture(11);
  const smoothMap = smoothStoneTexture(12);
  const tiles = tileTexture();
  const L = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
  const M = {
    light: L('#dad0d0', { map: smoothMap }),
    cap: L('#d8cfca'),
    wall: L('#beb6b9', { map: stoneMap }),
    fascia: L('#ada6a7'),
    dark: L('#bba9a7', { map: smoothMap }),
    arch: L('#786d70'),
    key: L('#978a8b'),
    lintel: L('#695f63'),
    rafter: L('#8f8486'),
    base: L('#6b615e'),
    baseTop: L('#978c89'),
    blue: L('#4068d8'),
    blueDark: L('#3152ba'),
    blueLight: L('#7fb0f6'),
    carpet: L('#4a72dc'),
    tile: L('#ffffff', { map: tiles }),
    gold: L('#f0b440'),
    goldDeep: L('#dd8622'),
    goldDark: L('#cf8a28'),
    goldLight: L('#ffd768'),
    wood: L('#c69a6a'),
    hole: new THREE.MeshBasicMaterial({ color: '#3b3338' }),
    slab: L('#d6d0d2'),
  };
  // dark orange edges on the gold emblems, like the ref's crisp crown and banner bevels
  const goldEdge = new THREE.LineBasicMaterial({ color: '#6a3a0a' });
  // soft recessed seams on the stone block edges (ref: 1-1.5 px, a few tens of luma darker, never black ink)
  const edgeMat = new THREE.LineBasicMaterial({ color: '#6a5c5c', transparent: true, opacity: 0.7 });
  const stone = new Set([M.light, M.wall, M.dark, M.cap, M.fascia, M.base, M.arch, M.key, M.lintel]);
  const blk = (b, t, y0, y1, material, cast = true) => {
    const geo = blockGeometry(b, t || b, y0, y1);
    const m = shadowed(new THREE.Mesh(geo, material), cast);
    if (stone.has(material)) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 20), edgeMat));
    return m;
  };
  const pieces = [];
  /** Registers an animated piece; keys = [[frame, value], ...] with value = dy | [dy, dx, rz] | null (hidden). */
  const piece = (obj, keys, parent = root) => {
    parent.add(obj);
    pieces.push({ obj, keys, rest: obj.position.clone(), rz: obj.rotation.z });
    return obj;
  };
  const group = (...children) => {
    const g = new THREE.Group();
    for (const c of children) g.add(c);
    return g;
  };

  /* ---- temporary slab that the first hammer blow raises ---- */
  const world = new THREE.Group();
  world.add(root);
  const slab = blk([-0.5, 0.5, -0.5, 0.5], [-0.485, 0.485, -0.48, 0.48], 0, 1, M.slab);
  world.add(slab);
  // measured screen rectangles of the slab on its two frames: [frame, x0, x1, yTop, yBottom]
  const SLAB = [[1453, 337, 625, 505, 575], [1454, 412, 720, 527, 595]].map(([f, x0, x1, yt, yb]) => {
    const p = groundPoint(f, (x0 + x1) / 2, yb);
    const depth = p.distanceTo(cameraAt(f).pos);
    return { f, x: p.x, z: p.z - 0.5, w: ((x1 - x0) * depth) / FOCAL, h: ((yb - yt) * depth) / FOCAL };
  });

  /* ---- base, steps ---- */
  const base = new THREE.Group();
  base.add(blk([-2.6, 2.6, -2.5, 1.7], null, 0, 0.85, M.base));
  for (const s of [-1, 1]) {
    const o = s < 0 ? [-2.94, -1.5] : [1.5, 2.94];
    const ot = s < 0 ? [-2.88, -1.52] : [1.52, 2.88];
    base.add(blk([o[0], o[1], 1.2, 2.92], [ot[0], ot[1], 1.22, 2.86], 0, 0.88, M.base));
    base.add(blk([ot[0], ot[1], 1.22, 2.86], null, 0.88, 0.885, M.baseTop, false));
    const i = s < 0 ? [-1.5, -0.72] : [0.72, 1.5];
    base.add(blk([i[0], i[1], 1.6, 3.0], [i[0] + 0.02, i[1] - 0.02, 1.6, 2.95], 0, 0.84, M.base));
    base.add(blk([i[0] + 0.02, i[1] - 0.02, 1.6, 2.95], null, 0.84, 0.845, M.baseTop, false));
  }
  const stepZ = [3.22, 3.0, 2.78];
  for (let k = 0; k < 3; k++) {
    base.add(blk([-0.72, 0.72, 1.6, stepZ[k]], null, k * 0.28, (k + 1) * 0.28, M.base));
    base.add(blk([-0.58, 0.58, 1.62, stepZ[k] + 0.025], null, k * 0.28 + 0.02, (k + 1) * 0.28 + 0.025, M.carpet));
  }
  piece(base, [[1455, 0]]);

  /* ---- outer walls and side towers ---- */
  const merlons = (x0, x1, z0, z1, y, n, material, size = 0.2) => {
    const g = new THREE.Group();
    const w = (x1 - x0) / (n * 2 - 1);
    for (let i = 0; i < n; i++) g.add(blk([x0 + i * 2 * w, x0 + (i * 2 + 1) * w, z0, z1], null, y, y + size, material));
    return g;
  };
  const sideTower = (s) => {
    const g = new THREE.Group();
    g.add(blk([-0.64, 0.64, -0.64, 0.64], [-0.6, 0.6, -0.6, 0.6], 0, 0.5, M.base));
    g.add(blk([-0.5, 0.5, -0.5, 0.5], [-0.42, 0.42, -0.42, 0.42], 0.5, 1.72, M.light));
    g.add(blk([-0.44, 0.44, -0.44, 0.44], [-0.55, 0.55, -0.55, 0.55], 1.72, 1.86, M.cap));
    g.add(blk([-0.55, 0.55, -0.55, 0.55], null, 1.86, 2.14, M.cap));
    for (const cx of [-1, 1]) {
      for (const cz of [-1, 1]) {
        const xr = cx > 0 ? [0.37, 0.55] : [-0.55, -0.37];
        const zr = cz > 0 ? [0.37, 0.55] : [-0.55, -0.37];
        g.add(blk([xr[0], xr[1], zr[0], zr[1]], null, 2.14, 2.3, M.cap));
      }
    }
    g.position.set(s * 3.48, 0, 0.95);
    return g;
  };
  const outerWall = (s) => {
    const g = new THREE.Group();
    const x0 = s < 0 ? -3.05 : 2.55;
    const x1 = s < 0 ? -2.55 : 3.05;
    g.add(blk([x0, x1, 0.6, 1.2], null, 0, 1.75, M.wall));
    g.add(merlons(x0, x1, 0.6, 1.2, 1.75, 2, M.wall, 0.24));
    g.add(blk([s < 0 ? -2.6 : 2.3, s < 0 ? -2.3 : 2.6, -2.4, 1.2], null, 0.85, 2.3, M.wall));
    return g;
  };
  piece(outerWall(1), [[1456, -2.4], [1457, 0]]);
  piece(sideTower(1), [[1459, -2.4], [1460, 0]]);
  piece(outerWall(-1), [[1460, -2.4], [1461, 0]]);
  piece(sideTower(-1), [[1462, -2.4], [1463, 0]]);

  /* ---- big pillars ---- */
  for (const s of [-1, 1]) {
    const b = s < 0 ? [-2.84, -1.5] : [1.5, 2.84];
    const t = s < 0 ? [-2.47, -1.54] : [1.54, 2.47];
    const p = blk([b[0], b[1], 1.5, ZF], [t[0], t[1], 1.6, ZF - 0.06], 0.88, 3.83, M.light);
    piece(p, [[1477, 0], [1478, 6.3], [1479, 0]]);
    const rear = blk(s < 0 ? [-1.45, -1.0, -2.0, -1.55] : [1.0, 1.45, -2.0, -1.55], null, 0.85, 3.8, M.dark);
    piece(rear, [[1478, -2.3], [1479, 6.0], [1480, 0]]);
    const inner = blk(s < 0 ? [-1.46, -0.93, 1.75, 2.42] : [0.93, 1.46, 1.75, 2.42], null, 0.85, 3.8, M.dark);
    piece(inner, [[1481, 3.6], [1482, 0]]);
  }

  /* ---- arch ---- */
  const arch = new THREE.Group();
  for (const s of [-1, 1]) {
    arch.add(blk(s < 0 ? [-0.84, -0.56, 1.95, 2.3] : [0.56, 0.84, 1.95, 2.3], null, 0.85, 2.5, M.arch));
    arch.add(blk(s < 0 ? [-0.91, -0.5, 1.9, 2.37] : [0.5, 0.91, 1.9, 2.37], null, 2.5, 2.76, M.key));
  }
  const ringShape = new THREE.Shape();
  ringShape.absarc(0, 0, 0.84, 0, Math.PI, false);
  ringShape.lineTo(-0.56, 0);
  ringShape.absarc(0, 0, 0.56, Math.PI, 0, true);
  ringShape.lineTo(0.84, 0);
  const ring = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(ringShape, { depth: 0.35, bevelEnabled: false, curveSegments: 10 }), M.arch));
  ring.position.set(0, 2.76, 1.95);
  ring.add(new THREE.LineSegments(new THREE.EdgesGeometry(ring.geometry, 20), edgeMat));
  arch.add(ring);
  arch.add(blk([-0.2, 0.2, 1.95, 2.4], [-0.17, 0.17, 1.95, 2.4], 3.27, 3.76, M.key));
  piece(arch, [[1482, 3.56], [1483, 0]]);

  /* ---- lintel, caps, turret boxes ---- */
  const top = new THREE.Group();
  top.add(blk([-1.5, 1.5, 1.7, 2.5], null, 3.8, 4.2, M.lintel));
  for (const s of [-1, 1]) {
    top.add(blk(s < 0 ? [-2.54, -1.56, 1.56, 2.58] : [1.56, 2.54, 1.56, 2.58], s < 0 ? [-2.68, -1.44, 1.42, 2.72] : [1.44, 2.68, 1.42, 2.72], 3.83, 3.95, M.cap));
    top.add(blk(s < 0 ? [-2.68, -1.44, 1.42, 2.72] : [1.44, 2.68, 1.42, 2.72], null, 3.95, 4.25, M.cap));
    top.add(blk(s < 0 ? [-2.5, -1.62, 1.62, 2.5] : [1.62, 2.5, 1.62, 2.5], null, 4.25, 4.62, M.light));
    const win = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.2), M.hole);
    win.position.set(s * 2.06, 4.38, 2.505);
    const winTop = new THREE.Mesh(new THREE.CircleGeometry(0.11, 12), M.hole);
    winTop.position.set(s * 2.06, 4.49, 2.505);
    top.add(win, winTop);
  }
  piece(top, [[1483, 0], [1484, 5.4], [1485, 0]]);

  /* ---- rafters ---- */
  const beam = (x0, y0, x1, y1, thick, z0, z1, material) => {
    const len = Math.hypot(x1 - x0, y1 - y0);
    const m = shadowed(new THREE.Mesh(new THREE.BoxGeometry(len, thick, z1 - z0), material));
    m.position.set((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2);
    m.rotation.z = Math.atan2(y1 - y0, x1 - x0);
    return m;
  };
  const APEX = 6.44;
  const rafters = new THREE.Group();
  for (const s of [-1, 1]) {
    rafters.add(beam(s * 1.7, 4.1, 0, APEX, 0.32, 2.08, 2.46, M.rafter));
    rafters.add(beam(s * 1.0, 4.2, 0, 5.95, 0.2, 2.05, 2.33, M.rafter));
  }
  const finShape = new THREE.Shape();
  finShape.moveTo(-0.36, -0.3);
  finShape.lineTo(0.36, -0.3);
  finShape.lineTo(0.36, 0.02);
  finShape.lineTo(0, 0.34);
  finShape.lineTo(-0.36, 0.02);
  finShape.closePath();
  const finial = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(finShape, { depth: 0.46, bevelEnabled: false }), M.rafter));
  finial.position.set(0, APEX - 0.1, 2.08);
  const finialHole = new THREE.Mesh(new THREE.CircleGeometry(0.16, 3), M.arch);
  finialHole.position.set(0, APEX - 0.16, 2.545);
  finialHole.rotation.z = Math.PI / 2;
  rafters.add(finial, finialHole);
  piece(rafters, [[1489, [4.2, 0.4, -0.4]], [1492, 0]]);

  /* ---- door, body side walls ---- */
  const door = new THREE.Group();
  const leaf = new THREE.Mesh(new THREE.PlaneGeometry(0.98, 1.56), L('#ffffff', { map: doorTexture() }));
  leaf.position.set(0, 0.85 + 0.78, 2.07);
  door.add(leaf);
  door.add(blk([-0.56, 0.56, 1.75, 2.05], null, 0.85, 2.5, M.arch, false));
  for (const s of [-1, 1]) door.add(blk(s < 0 ? [-2.5, -2.3, -2.4, 1.5] : [2.3, 2.5, -2.4, 1.5], null, 2.3, 3.8, M.wall));
  for (const s of [-1, 1]) door.add(blk(s < 0 ? [-2.5, -1.5, -2.4, 1.5] : [1.5, 2.5, -2.4, 1.5], null, 3.8, 4.15, M.lintel));
  door.add(blk([-2.5, 2.5, -2.5, -2.3], null, 0.85, 3.8, M.wall));
  piece(door, [[1496, 0]]);

  /* ---- gable wall (drops in behind the rafters) ---- */
  const wallShape = new THREE.Shape();
  wallShape.moveTo(-1.5, 0.85);
  wallShape.lineTo(1.5, 0.85);
  wallShape.lineTo(1.5, 4.2);
  wallShape.lineTo(0, 6.36);
  wallShape.lineTo(-1.5, 4.2);
  wallShape.closePath();
  const wallGeo = new THREE.ExtrudeGeometry(wallShape, { depth: 0.3, bevelEnabled: false });
  const wuv = wallGeo.attributes.uv;
  for (let i = 0; i < wuv.count; i++) wuv.setXY(i, wuv.getX(i) * 0.5, wuv.getY(i) * 0.5);
  const gableWall = shadowed(new THREE.Mesh(wallGeo, M.wall));
  gableWall.position.z = 1.72;
  // The stone gable only appears as it seats. A tall slab hanging at f=1500 is not the falling trim.
  piece(gableWall, [[1504, 1.4], [1506, 0]]);
  const fallWhite = L('#f6f3ee');
  for (const s of [-1, 1]) {
    const panel = blk(s < 0 ? [-0.95, -0.55, 1.85, 2.15] : [0.55, 0.95, 1.85, 2.15], null, 3.5, 5.7, fallWhite);
    panel.rotation.z = s * 0.12;
    piece(panel, [[1496, 7.2], [1500, 3.4], [1504, 0.4], [1508, null]]);
  }
  piece(blk([-0.22, 0.22, 1.9, 2.15], null, 5.5, 6.15, fallWhite), [[1497, 6.4], [1500, 3.0], [1504, 0.3], [1508, null]]);

  /* ---- gold shields ---- */
  const shieldShape = (w, h1, h2) => {
    const s = new THREE.Shape();
    s.moveTo(-w, 0);
    s.lineTo(w, 0);
    s.lineTo(w, -h1);
    s.lineTo(0, -h2);
    s.lineTo(-w, -h1);
    s.closePath();
    return s;
  };
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    // slim spike shield: dark gold rim, lit face, a raised centre ridge
    const outer = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape(0.42, 0.3, 1.36), { depth: 0.14, bevelEnabled: false }), [M.goldDark, M.goldDark]));
    const innerPlate = new THREE.Mesh(new THREE.ExtrudeGeometry(shieldShape(0.32, 0.24, 1.1), { depth: 0.04, bevelEnabled: false }), [M.gold, M.goldDark]);
    innerPlate.position.set(0, -0.07, 0.12);
    const ridgeGeo = new THREE.ExtrudeGeometry(shieldShape(0.07, 0.24, 1.02), { depth: 0.05, bevelEnabled: false });
    const ridge = new THREE.Mesh(ridgeGeo, [M.goldLight, M.goldDeep]);
    ridge.position.set(0, -0.1, 0.15);
    g.add(outer, innerPlate, ridge);
    for (const m of [outer, innerPlate, ridge]) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 20), goldEdge));
    g.position.set(s * 2.06, 3.84, ZF - 0.03);
    piece(g, [[1502, 8.5], [1503, 7.4], [1504, 3.0], [1505, 0]]);
  }

  /* ---- gable fascia ---- */
  const fasciaShape = new THREE.Shape();
  fasciaShape.moveTo(-1.42, 4.2);
  fasciaShape.lineTo(1.42, 4.2);
  fasciaShape.lineTo(0, 6.22);
  fasciaShape.closePath();
  const fascia = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(fasciaShape, { depth: 0.06, bevelEnabled: false }), M.fascia), false);
  fascia.position.z = 2.34;
  piece(fascia, [[1505, 3.3], [1506, 1.5], [1507, 0]]);

  /* ---- roofs ---- */
  const slopeLen = Math.hypot(1.7, APEX + 0.1 - 4.15);
  const slopeAng = Math.atan2(APEX + 0.1 - 4.15, 1.7);
  const roof = new THREE.Group();
  for (const s of [-1, 1]) {
    const g = new THREE.BoxGeometry(slopeLen, 0.14, 4.1);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 6, uv.getY(i) * 5);
    const m = shadowed(new THREE.Mesh(g, [M.blue, M.blue, M.tile, M.blueDark, M.blue, M.blue]));
    m.position.set(s * 0.85 + s * Math.sin(slopeAng) * 0.13, (APEX + 0.1 + 4.15) / 2 + Math.cos(slopeAng) * 0.13, -0.25);
    m.rotation.z = -s * slopeAng;
    roof.add(m);
  }
  const ridge = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 4.3, 8), M.blueDark));
  ridge.rotation.x = Math.PI / 2;
  ridge.position.set(0, APEX + 0.22, -0.2);
  roof.add(ridge);
  piece(roof, [[1510, 0]]);

  // chunky tiles along the front rake of both slopes; they fly in one by one
  const tileGeo = new THREE.BoxGeometry(0.46, 0.14, 0.5);
  const rng = mulberry32(606);
  const nx = Math.sin(slopeAng);
  const ny = Math.cos(slopeAng);
  for (const s of [-1, 1]) {
    for (let k = 0; k < 8; k++) {
      const f = (k + 0.5) / 8;
      const m = shadowed(new THREE.Mesh(tileGeo, k % 2 ? M.blue : M.carpet));
      const px = s * lerp(1.7, 0.06, f);
      const py = lerp(4.15, APEX + 0.08, f);
      m.position.set(px + s * nx * 0.17, py + ny * 0.17, 2.0);
      m.rotation.z = -s * slopeAng;
      const land = 1506 + Math.floor(rng() * 5);
      const dx = (rng() - 0.5) * 5;
      piece(m, [[land - 3, [5.5 + rng() * 2, dx, rng() * 3]], [land - 2, [3.4 + rng(), dx * 0.6, rng() * 2]], [land - 1, [1.3 + rng() * 0.6, dx * 0.25, rng()]], [land, 0]]);
    }
  }

  // more tiles rain onto the slopes behind the gable (their resting places are hidden from the front)
  const bigTile = new THREE.BoxGeometry(0.72, 0.15, 0.46);
  for (let k = 0; k < 14; k++) {
    const s = k % 2 ? 1 : -1;
    const f = 0.15 + rng() * 0.7;
    const m = shadowed(new THREE.Mesh(bigTile, k % 3 ? M.blue : M.carpet));
    m.position.set(s * lerp(1.7, 0.1, f), lerp(4.0, APEX, f) - 0.25, 0.4 + rng() * 1.0);
    m.rotation.z = -s * slopeAng;
    const land = 1506 + Math.floor(rng() * 6);
    const dx = (rng() - 0.5) * 6.5;
    const hgt = 4.5 + rng() * 2.5;
    piece(m, [[land - 4, [hgt + 1.4, dx, rng() * 3]], [land - 3, [hgt, dx * 0.85, rng() * 3]], [land - 2, [hgt * 0.6, dx * 0.6, rng() * 2]], [land - 1, [hgt * 0.25, dx * 0.25, rng()]], [land, 0]]);
  }

  // annex roofs either side of the body, sloping down towards the camera
  for (const s of [-1, 1]) {
    const g = new THREE.Group();
    const ang = Math.atan2(1.05, 0.9);
    const len = Math.hypot(0.9, 1.05);
    const geo = new THREE.BoxGeometry(0.95, 0.12, len);
    const uv = geo.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 1.5, uv.getY(i) * 0.75);
    const m = shadowed(new THREE.Mesh(geo, [M.blue, M.blue, M.tile, M.blueDark, M.blue, M.blue]));
    m.rotation.x = ang;
    m.position.set(s * 2.78, 3.62, -0.3);
    const roll = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 1.0, 8), M.blue));
    roll.rotation.z = Math.PI / 2;
    roll.position.set(s * 2.8, 4.17, -0.74);
    const rollEnd = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.12, 0.06, 8), M.blueLight);
    rollEnd.rotation.z = Math.PI / 2;
    rollEnd.position.set(s * 3.31, 4.17, -0.74);
    const annex = blk(s < 0 ? [-3.3, -2.5, -2.2, 0.1] : [2.5, 3.3, -2.2, 0.1], null, 0.85, 3.15, M.wall);
    g.add(roll, rollEnd);
    piece(g, [[1503, 4.5], [1504, 0]]);
    piece(group(annex), [[1486, 0]]);
    piece(group(m), [[1506, [4.8, s * 1.2, 0.4 * s]], [1507, [2.2, s * 0.5, 0.2 * s]], [1508, 0]]);
  }

  /* ---- flag ---- */
  const flag = new THREE.Group();
  const pole = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.055, 1.75, 8), M.wood));
  pole.position.set(0, 7.45, 0);
  const knob = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.14, 8), M.gold);
  knob.position.set(0, 8.36, 0);
  const FLAG_W = 1.78;
  const FLAG_H = 0.76;
  const clothGeo = new THREE.PlaneGeometry(FLAG_W, FLAG_H, 14, 4);
  const cloth = new THREE.Mesh(clothGeo, new THREE.MeshLambertMaterial({ color: '#4a7cee', side: THREE.DoubleSide }));
  cloth.position.set(0, 7.74, 0);
  const clothBase = Float32Array.from(clothGeo.attributes.position.array);
  flag.add(pole, knob, cloth);
  piece(flag, [[1511, 0], [1512, null], [1514, 3.1], [1515, 0.28], [1516, -0.74], [1517, -0.23], [1518, 0]]);

  /* ---- cone roofs ---- */
  // shingle planks round each tier, one per facet: lit left edge, shaded right edge, soft seams, darker under the tier above
  const shingles = canvasTexture(256, 64, (g, w, h) => {
    const n = 16;
    const pw = w / n;
    g.fillStyle = '#2a40c8';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < n; i++) {
      const gr = g.createLinearGradient(i * pw, 0, (i + 1) * pw, 0);
      gr.addColorStop(0, '#ffffff');
      gr.addColorStop(0.35, '#e8eeff');
      gr.addColorStop(1, '#5a74ff');
      g.fillStyle = gr;
      g.fillRect(i * pw + 1, 0, pw - 2, h);
    }
    const sh = g.createLinearGradient(0, 0, 0, h);
    sh.addColorStop(0, 'rgba(16,24,110,0.6)');
    sh.addColorStop(0.4, 'rgba(16,24,110,0)');
    sh.addColorStop(0.8, 'rgba(255,255,255,0.1)');
    sh.addColorStop(1, 'rgba(255,255,255,0.4)');
    g.fillStyle = sh;
    g.fillRect(0, 0, w, h);
  }, { repeat: true });
  // three flared tiers with a dark lip under each, like the ref's stacked shingle skirts
  const coneLip = new THREE.MeshLambertMaterial({ color: '#2a56e6' });
  const coneUnder = new THREE.MeshLambertMaterial({ color: '#142a96' });
  const coneEdge = new THREE.LineBasicMaterial({ color: '#1a2c78', transparent: true, opacity: 0.7 });
  const coneRoof = (x, y, z, R, H, spike, lands, tipLand) => {
    const n = 3;
    for (let k = 0; k < n; k++) {
      const rb = R * (1.04 - (k / n) * 0.74);
      const rt = k === n - 1 ? 0.03 : rb * 0.42;
      const h = (H / n) * (k === n - 1 ? 1.2 : 1.3);
      const g = new THREE.Group();
      const body = shadowed(new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, 8, 1), new THREE.MeshLambertMaterial({ color: k % 2 ? '#72bcff' : '#7ac2ff', map: shingles, flatShading: true })));
      body.position.y = h / 2;
      body.add(new THREE.LineSegments(new THREE.EdgesGeometry(body.geometry, 10), coneEdge));
      const rim = new THREE.Mesh(new THREE.CylinderGeometry(rb * 1.0, rb * 1.05, 0.07, 8, 1), coneLip);
      rim.position.y = 0.025;
      const under = new THREE.Mesh(new THREE.CylinderGeometry(rb * 1.05, rb * 0.55, 0.1, 8, 1), coneUnder);
      under.position.y = -0.04;
      g.add(body, rim, under);
      g.rotation.y = k * 0.35;
      g.position.set(x, y + (k * H * 0.94) / n, z);
      const land = lands[k + 1];
      const side = x < 0 ? -1 : 1;
      piece(g, [[land - 4, [8, side * 2.2, 0]], [land - 3, [5.5, side * 1.7, 0]], [land - 2, [3.4, side * 1.0, 0]], [land - 1, [1.5, side * 0.4, 0]], [land, 0]]);
    }
    const tip = new THREE.Group();
    const spGeo = new THREE.ConeGeometry(0.15, spike, 4);
    const sp = shadowed(new THREE.Mesh(spGeo, new THREE.MeshLambertMaterial({ color: '#f2b84a', flatShading: true })));
    sp.add(new THREE.LineSegments(new THREE.EdgesGeometry(spGeo, 20), edgeMat));
    sp.position.y = spike / 2;
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.08, 6), M.goldDark);
    tip.add(sp, collar);
    tip.position.set(x, y + H * 0.96, z);
    piece(tip, [[tipLand - 3, 6.5], [tipLand - 2, 3.8], [tipLand - 1, 1.6], [tipLand, 0]]);
  };
  coneRoof(-2.06, 4.6, 2.06, 0.68, 1.16, 0.55, [1516, 1517, 1518, 1519], 1520);
  coneRoof(2.06, 4.6, 2.06, 0.68, 1.16, 0.55, [1516, 1517, 1518, 1519], 1521);
  coneRoof(-3.48, 2.12, 0.95, 0.58, 1.12, 0.5, [1518, 1519, 1520, 1521], 1524);
  coneRoof(3.48, 2.12, 0.95, 0.58, 1.12, 0.5, [1518, 1519, 1520, 1521], 1525);
  for (const s of [-1, 1]) {
    piece(blk(s < 0 ? [-3.5, -2.8, -2.0, -1.3] : [2.8, 3.5, -2.0, -1.3], null, 0, 2.45, M.wall), [[1486, 0]]);
    coneRoof(s * 3.15, 2.45, -1.65, 0.46, 0.95, 0.42, [1519, 1520, 1521, 1522], 1525);
  }

  /* ---- small lintel blocks ---- */
  const lb = new THREE.Group();
  for (const s of [-1, 1]) lb.add(blk(s < 0 ? [-0.44, -0.04, 2.3, 2.62] : [0.04, 0.44, 2.3, 2.62], null, 4.2, 4.47, M.arch));
  piece(lb, [[1517, 0]]);

  /* ---- crown emblem ---- */
  const crownShape = new THREE.Shape();
  const cp = [
    [-0.74, -0.8], [0.74, -0.8], [0.84, -0.7], [1.03, 0.58], [0.95, 0.68], [0.56, 0.68], [0.52, 0.64], [0.52, 0.3], [0.375, 0.3], [0.375, 0.76],
    [0.32, 0.82], [-0.32, 0.82], [-0.375, 0.76], [-0.375, 0.3], [-0.52, 0.3], [-0.52, 0.64], [-0.56, 0.68], [-0.95, 0.68], [-1.03, 0.58], [-0.84, -0.7],
  ];
  crownShape.moveTo(cp[0][0], cp[0][1]);
  for (let i = 1; i < cp.length; i++) crownShape.lineTo(cp[i][0], cp[i][1]);
  crownShape.closePath();
  const crown = new THREE.Group();
  const crownFace = L('#e9a62a');
  const crownSide = L('#cf7f1e');
  const crownBody = shadowed(new THREE.Mesh(new THREE.ExtrudeGeometry(crownShape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.035, bevelSegments: 1 }), [crownFace, crownSide]));
  const flatM = (c) => new THREE.MeshBasicMaterial({ color: c });
  // the ref's recess under the tab is a deep shadowed orange, the crown's strongest contrast
  const recess = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.62), flatM('#b4661a'));
  recess.position.set(0, -0.14, 0.345);
  const recessTop = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.12), flatM('#6a360c'));
  recessTop.position.set(0, 0.125, 0.347);
  const recessSide = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.62), flatM('#84440f'));
  recessSide.position.set(-0.515, -0.14, 0.347);
  const recessLip = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.05), flatM('#f7d660'));
  recessLip.position.set(0, -0.47, 0.347);
  const tabFace = flatM('#f2c13a');
  const tab = shadowed(new THREE.Mesh(new THREE.BoxGeometry(0.75, 0.92, 0.14), [crownSide, crownSide, flatM('#fbd858'), flatM('#b06e1a'), tabFace, crownSide]), false);
  tab.position.set(0, 0.36, 0.38);
  const tabShade = new THREE.Mesh(new THREE.PlaneGeometry(0.75, 0.08), flatM('#6a360c'));
  tabShade.position.set(0, -0.14, 0.348);
  crown.add(recessSide);
  const recessRight = new THREE.Mesh(new THREE.PlaneGeometry(0.07, 0.62), flatM('#84440f'));
  recessRight.position.set(0.515, -0.14, 0.347);
  const recessBottom = new THREE.Mesh(new THREE.PlaneGeometry(1.08, 0.06), flatM('#84440f'));
  recessBottom.position.set(0, -0.425, 0.347);
  crown.add(recessRight, recessBottom);
  const gloss = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.06), new THREE.MeshBasicMaterial({ color: '#ffe89a', transparent: true, opacity: 0.55 }));
  gloss.position.set(0, -0.72, 0.346);
  // bevel: the body face is the darker rim, a raised lighter plate sits inside it
  const insetShape = new THREE.Shape(cp.map(([x, y]) => new THREE.Vector2(x * 0.88, y * 0.86 - 0.01)));
  const inset = new THREE.Mesh(new THREE.ExtrudeGeometry(insetShape, { depth: 0.004, bevelEnabled: false }), [L('#f9ca3e'), crownSide]);
  inset.position.z = 0.34;
  for (const m of [crownBody, inset, tab]) m.add(new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry, 20), goldEdge));
  crown.add(crownBody, inset, recess, recessTop, recessLip, tabShade, tab, gloss);
  // the ref crown carries a solid dark-brown silhouette line, heavier than the 1 px edge seams
  inset.userData.noOutline = true;
  addOutlines(crown, { color: 0x4a2606, scale: 1.2 });
  const CROWN_K = 0.93;
  crown.position.set(0, 5.2, 2.44);
  const crownKeys = [[1537, 4.96], [1538, 2.02], [1539, 0.42], [1540, -0.04], [1541, 0]];
  piece(crown, crownKeys);

  /* ---- the finished castle's shadow on the right meadow: a slanted band from the east wall, traced at f=1570 ---- */
  const SHADE = [[800, 552], [850, 556], [915, 572], [960, 586], [985, 600], [975, 606], [890, 603], [866, 584], [818, 578], [800, 580]];
  const shadeW = SHADE.map(([u, v]) => {
    const p = groundPoint(1570, u, v);
    return groundPoint(1570, u, v, groundHeight(p.x, p.z));
  });
  const sx0 = Math.min(...shadeW.map((p) => p.x)) - 1.5;
  const sx1 = Math.max(...shadeW.map((p) => p.x)) + 1.5;
  const sz0 = Math.min(...shadeW.map((p) => p.z)) - 1.5;
  const sz1 = Math.max(...shadeW.map((p) => p.z)) + 1.5;
  const shadeMap = canvasTexture(256, 256, (g, w, h) => {
    g.filter = 'blur(5px)';
    g.fillStyle = '#fff';
    g.beginPath();
    shadeW.forEach((p, i) => g[i ? 'lineTo' : 'moveTo'](((p.x - sx0) / (sx1 - sx0)) * w, ((p.z - sz0) / (sz1 - sz0)) * h));
    g.fill();
  });
  const shadeGeo = new THREE.PlaneGeometry(sx1 - sx0, sz1 - sz0, 12, 12);
  shadeGeo.rotateX(-Math.PI / 2);
  const sp = shadeGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i) + (sx0 + sx1) / 2;
    const z = sp.getZ(i) + (sz0 + sz1) / 2;
    sp.setXYZ(i, x, groundHeight(x, z) + 0.03, z);
  }
  const shadeMat = new THREE.MeshBasicMaterial({ color: '#08501c', map: shadeMap, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const shade = new THREE.Mesh(shadeGeo, shadeMat);
  world.add(shade);

  root.position.set(-0.47, 0, 0.3);
  root.rotation.y = THREE.MathUtils.degToRad(6);

  const sample = (keys, x) => {
    if (x < keys[0][0] - 0.5) return null;
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1][0] <= x + 1e-4) i++;
    const a = keys[i];
    if (a[1] === null) return null;
    const b = keys[i + 1];
    if (!b || b[1] === null || x <= a[0]) return a[1];
    const u = clamp(x - (b[0] - 1));
    if (u <= 0) return a[1];
    const va = Array.isArray(a[1]) ? a[1] : [a[1], 0, 0];
    const vb = Array.isArray(b[1]) ? b[1] : [b[1], 0, 0];
    return [lerp(va[0], vb[0], u), lerp(va[1], vb[1], u), lerp(va[2], vb[2], u)];
  };

  const cp3 = clothGeo.attributes.position;
  function update(frame, t) {
    for (const p of pieces) {
      const v = sample(p.keys, frame);
      if (v === null) {
        p.obj.visible = false;
        continue;
      }
      p.obj.visible = true;
      const dy = Array.isArray(v) ? v[0] : v;
      const dx = Array.isArray(v) ? v[1] : 0;
      const rz = Array.isArray(v) ? v[2] : 0;
      p.obj.position.set(p.rest.x + dx, p.rest.y + dy, p.rest.z);
      p.obj.rotation.z = p.rz + rz;
    }
    // first blow: a pale slab swells out of the ground for two frames, then the real base replaces it
    if (frame > 1452.5 && frame < 1454.5) {
      const k = clamp(frame - 1453);
      const a = SLAB[0];
      const b = SLAB[1];
      slab.visible = true;
      slab.position.set(lerp(a.x, b.x, k), 0, lerp(a.z, b.z, k));
      slab.scale.set(lerp(a.w, b.w, k), lerp(a.h, b.h, k), 1.0);
    } else slab.visible = false;
    shade.visible = frame > 1512;
    shadeMat.opacity = 0.7 * clamp((frame - 1512) / 18);
    // crown squashes slightly on impact
    const sq = frame > 1538.5 && frame < 1540.5 ? 1 - 0.08 * (1 - Math.abs(frame - 1539.4)) : 1;
    crown.scale.set(CROWN_K * (1 + (1 - sq) * 0.6), CROWN_K * sq, CROWN_K);
    // flag cloth: travelling wave, pinned at the pole
    for (let i = 0; i < cp3.count; i++) {
      const bx = clothBase[i * 3];
      const by = clothBase[i * 3 + 1];
      const u = (bx + FLAG_W / 2) / FLAG_W;
      const v = by / (FLAG_H / 2);
      const notch = u > 0.99 ? 0.3 * (1 - Math.abs(v)) : 0;
      const w = Math.sin(u * 7.5 - t * 7.2) * 0.42 * u + Math.sin(u * 3.1 - t * 4.1 + 1) * 0.24 * u;
      cp3.setXYZ(i, -(u * FLAG_W - notch) * (1 - 0.03 * Math.sin(t * 2.3) * u), by + Math.sin(u * 5 - t * 5) * 0.035 * u - u * 0.03, w);
    }
    cp3.needsUpdate = true;
    clothGeo.computeVertexNormals();
  }

  return { group: world, update };
}
