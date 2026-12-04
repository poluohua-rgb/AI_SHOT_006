// Procedural chibi characters: king on his horse, villagers, helper, workers, soldiers, ghost.
// Every factory returns a THREE.Group with its origin on the ground (water surface for the
// swimming poses) under the character's centre, facing +Z at rotation.y = 0, and a
// `userData.pose(anim, time, opts)` that sets every joint from scratch (pure function of its arguments).
import * as THREE from 'three';
import { mat, mesh, box, cyl, sphere } from '../core/mat.js';
import { clamp, lerp, smooth } from '../core/util.js';
import { addOutlines } from '../core/outline.js';
import { characterShading } from '../core/charshade.js';

const TAU = Math.PI * 2;
const HALF_PI = Math.PI / 2;

const C = {
  skin: '#ffe2d6',
  skinDark: '#e9bd9f',
  gold: '#fbc934',
  goldDark: '#7a4a22',
  royal: '#35a2f6',
  royalDeep: '#1c66d6',
  cape: '#2e9cf0',
  steel: '#9a9299',
  steelLight: '#d9d3d3',
  steelDark: '#443940',
  horse: '#e6dcd5',
  hoof: '#d8cabd',
  mane: '#f8d560',
  maneDark: '#eab83a',
  brownHair: '#6b4030',
  wood: '#a9743f',
  iron: '#8d95a3',
  eye: '#2b1d1c',
};

const geoCache = new Map();
function cached(key, make) {
  let g = geoCache.get(key);
  if (!g) {
    g = make();
    geoCache.set(key, g);
  }
  return g;
}

/**
 * Box with rounded edges and smooth normals. k = subdivisions per half axis:
 * 1 = puffed chamfer (48 tris), 2 = bevelled (192), 3 = round (432).
 */
function rboxGeo(w, h, d, r, k = 2) {
  const half = [w / 2, h / 2, d / 2];
  r = Math.min(r, half[0], half[1], half[2]);
  const g = new THREE.BoxGeometry(w, h, d, 2 * k, 2 * k, 2 * k);
  const pos = g.attributes.position;
  const nor = g.attributes.normal;
  const e = [0, 0, 0];
  const b = [0, 0, 0];
  for (let i = 0; i < pos.count; i++) {
    const v = [pos.getX(i), pos.getY(i), pos.getZ(i)];
    for (let a = 0; a < 3; a++) {
      const j = Math.round((Math.abs(v[a]) / half[a]) * k);
      const s = Math.sign(v[a]);
      if (j === 0) {
        e[a] = 0;
        b[a] = 0;
      } else {
        const ex = k === 1 ? 1 : j === 1 ? 0 : Math.tan((Math.PI / 4) * ((j - 1) / (k - 1)));
        e[a] = s * ex;
        b[a] = s * (half[a] - r);
      }
    }
    const len = Math.hypot(e[0], e[1], e[2]) || 1;
    pos.setXYZ(i, b[0] + (e[0] / len) * r, b[1] + (e[1] / len) * r, b[2] + (e[2] / len) * r);
    nor.setXYZ(i, e[0] / len, e[1] / len, e[2] / len);
  }
  g.computeBoundingSphere();
  return g;
}

function rbox(w, h, d, r, c, opts = {}) {
  const k = opts.k || 2;
  return mesh(cached(`rb|${w}|${h}|${d}|${r}|${k}`, () => rboxGeo(w, h, d, r, k)), c, opts);
}

const ball = (r, c, opts = {}) =>
  mesh(cached(`sp|${r}|${opts.seg || 12}`, () => new THREE.SphereGeometry(r, opts.seg || 12, opts.segH || 8)), c, opts);

function group(parent, x = 0, y = 0, z = 0) {
  const g = new THREE.Group();
  g.position.set(x, y, z);
  if (parent) parent.add(g);
  return g;
}

const fract = (x) => x - Math.floor(x);

const OUTLINE = 0x2a1c1e;
// ref outlines (f=480, 975, 1065, 1224): about 1.6-1.9 px measured, in a dark hue of each part's own fill
const OUTLINE_W = 1.25;
// sheet tints (navy #0C2060, maroon #5F0C12, espresso #342016): lightness 0.14-0.21, saturation ~0.77
const OUTLINE_TINT = { l: 0.36, s: 1.2, smax: 0.78, mix: 1, max: 0.21 };
// blades, lances, helm steel and axe/pick heads catch a specular glint
const METAL = new Set([C.steel, C.steelLight, C.iron, '#e4eaf2', '#b4bac6', '#727886', '#8cc6f2'].map((c) => new THREE.Color(c).getHex()));
const isMetal = (m) => METAL.has(m.color.getHex());
const SKINS = new Set([C.skin, C.skinDark].map((c) => new THREE.Color(c).getHex()));
const isSkin = (m) => SKINS.has(m.color.getHex());
/** Toon outline on the body parts; small unshadowed details (eyes, brows, trims) stay flat. */
function outline(g, color = OUTLINE, shade = {}, tint = OUTLINE_TINT) {
  g.traverse((o) => {
    if (o.isMesh && !o.castShadow) o.userData.noOutline = true;
  });
  characterShading(g, { metal: isMetal, skin: isSkin, ...shade });
  return addOutlines(g, { color, scale: OUTLINE_W, tint });
}

/** Swing curve for chopping: 0 = raised, 1 = struck. Strike lands at phase 0.6. */
function strike(p) {
  if (p < 0.42) return 1 - smooth(p / 0.42);
  if (p < 0.6) return ((p - 0.42) / 0.18) ** 2;
  return 1 - 0.12 * Math.sin(((p - 0.6) / 0.4) * Math.PI);
}

/**
 * Cloth strip hanging from its origin toward -Y, bending toward -Z. set(a0, curl, wave, t):
 * a0 = angle from straight down toward the back at the top, curl = extra angle reached at the hem,
 * wave = flutter amplitude (radians) travelling down the cloth.
 */
const capeTex = new Map();
/** Cloth shading for a cape: soft vertical fold bands, darker toward the hem, a deeper lining edge. */
function capeTexture(color, deep = null) {
  const key = deep ? `${color}|${deep.n}|${deep.dark}|${deep.light}` : color;
  if (capeTex.has(key)) return capeTex.get(key);
  const W = 128;
  const H = 128;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const x = c.getContext('2d');
  x.fillStyle = color;
  x.fillRect(0, 0, W, H);
  if (deep) {
    // full-depth folds: sky-lit crests and saturated deep-blue troughs across the whole width
    for (let px = 0; px < W; px++) {
      const s = Math.sin(((px + 0.5) / W) * deep.n * TAU + 0.6);
      const k = Math.sign(s) * Math.abs(s) ** 0.7;
      x.fillStyle = k > 0 ? `rgba(200,240,255,${(k * deep.light).toFixed(3)})` : `rgba(0,46,190,${(-k * deep.dark).toFixed(3)})`;
      x.fillRect(px, 0, 1, H);
    }
  }
  for (let i = 0; !deep && i < 7; i++) {
    const cx = ((i + 0.5) / 7) * W;
    const gr = x.createLinearGradient(cx - 10, 0, cx + 10, 0);
    gr.addColorStop(0, 'rgba(0,20,80,0)');
    gr.addColorStop(0.5, i % 2 ? 'rgba(0,20,90,0.38)' : 'rgba(255,255,255,0.14)');
    gr.addColorStop(1, 'rgba(0,20,80,0)');
    x.fillStyle = gr;
    x.fillRect(cx - 10, H * 0.15, 20, H);
  }
  const v = x.createLinearGradient(0, 0, 0, H);
  v.addColorStop(0, 'rgba(255,255,255,0.12)');
  v.addColorStop(0.5, 'rgba(0,0,0,0)');
  v.addColorStop(1, 'rgba(0,15,70,0.42)');
  x.fillStyle = v;
  x.fillRect(0, 0, W, H);
  x.fillStyle = 'rgba(0,25,90,0.45)';
  x.fillRect(0, H - 6, W, 6);
  x.fillRect(0, 0, 4, H);
  x.fillRect(W - 4, 0, 4, H);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  capeTex.set(key, t);
  return t;
}

const capeMats = new Map();
function capeMaterial(color, deep) {
  const key = deep ? `${color}|deep` : color;
  if (!capeMats.has(key)) capeMats.set(key, mat('#ffffff', { unique: true, side: THREE.DoubleSide, map: capeTexture(color, deep) }));
  return capeMats.get(key);
}

function makeCape(wTop, wBot, len, color, { rows = 6, cols = 4, wrap = 0.1, folds = 0, deep = null } = {}) {
  const n = (rows + 1) * (cols + 1);
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const uv = new Float32Array(n * 2);
  for (let i = 0; i <= rows; i++) {
    for (let j = 0; j <= cols; j++) {
      uv[(i * (cols + 1) + j) * 2] = j / cols;
      uv[(i * (cols + 1) + j) * 2 + 1] = 1 - i / rows;
    }
  }
  geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = [];
  for (let i = 0; i < rows; i++) {
    for (let j = 0; j < cols; j++) {
      const a = i * (cols + 1) + j;
      const b = a + 1;
      const c = a + cols + 1;
      const d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), len * 1.4);
  const m = mesh(geo, capeMaterial(color, deep));
  m.userData.set = (a0, curl, wave, t, billow = 0) => {
    let y = 0;
    let z = 0;
    const ds = len / rows;
    for (let i = 0; i <= rows; i++) {
      const f = i / rows;
      if (i > 0) {
        const g = (i - 0.5) / rows;
        const ang = a0 + curl * g + wave * Math.sin(t * 11 - g * 4.2) * (0.35 + 0.65 * g);
        y -= Math.cos(ang) * ds;
        z -= Math.sin(ang) * ds;
      }
      const w = lerp(wTop, wBot, f);
      for (let j = 0; j <= cols; j++) {
        const u = j / cols - 0.5;
        const o = (i * (cols + 1) + j) * 3;
        const flutter = wave * Math.sin(t * 9 + u * 3 - f * 3) * 0.12 * f;
        pos[o] = u * w;
        pos[o + 1] = y + flutter * 0.5;
        pos[o + 2] = z + 4 * u * u * wrap * (1 - f) + flutter + folds * f * Math.cos(u * 15.7) - billow * Math.sin(f * Math.PI) * Math.cos(u * Math.PI);
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  m.userData.set(0.3, 0, 0, 0);
  return m;
}

function makeAxe() {
  const g = new THREE.Group();
  g.add(cyl(0.028, 0.032, 0.6, C.wood, { seg: 6, rot: [HALF_PI, 0, 0], pos: [0, 0, 0.2] }));
  g.add(rbox(0.07, 0.26, 0.2, 0.03, C.iron, { k: 1, pos: [0, -0.07, 0.43] }));
  g.add(box(0.03, 0.06, 0.2, '#c9d1dc', { pos: [0, -0.2, 0.43] }));
  return g;
}

function makePick() {
  const g = new THREE.Group();
  g.add(cyl(0.028, 0.032, 0.66, C.wood, { seg: 6, rot: [HALF_PI, 0, 0], pos: [0, 0, 0.23] }));
  const head = cached('pickhead', () => {
    const geo = new THREE.CylinderGeometry(0.05, 0.05, 0.6, 6, 4);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const f = 1 - 0.75 * (Math.abs(y) / 0.3) ** 1.5;
      p.setXYZ(i, p.getX(i) * f, y, p.getZ(i) * f - y * y * 1.1);
    }
    geo.computeVertexNormals();
    return geo;
  });
  g.add(mesh(head, C.iron, { pos: [0, 0, 0.56] }));
  return g;
}

// ---------------------------------------------------------------------------------------------
// Humanoid on foot (villagers, helper, workers)
// ---------------------------------------------------------------------------------------------

let wetMat = null;
/** Navy patch on the water surface where a swimmer's submerged body would show through. */
function addWetShade(g, w, l) {
  if (!wetMat) {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const x = c.getContext('2d');
    const gr = x.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(30,40,120,0.85)');
    gr.addColorStop(0.55, 'rgba(36,56,140,0.65)');
    gr.addColorStop(1, 'rgba(50,90,180,0)');
    x.fillStyle = gr;
    x.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    wetMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  }
  const m = new THREE.Mesh(cached('wetplane', () => new THREE.PlaneGeometry(1, 1).rotateX(-HALF_PI)), wetMat);
  m.scale.set(w, 1, l);
  m.position.set(0, 0.1, 0);
  m.renderOrder = 4;
  m.castShadow = m.receiveShadow = false;
  m.userData.noOutline = true;
  m.visible = false;
  g.add(m);
  return m;
}

const HIP = 0.36;

function addFace(head, cfg) {
  const z = 0.325;
  if (cfg.ears) {
    for (const s of [-1, 1]) {
      head.add(rbox(0.08, 0.15, 0.12, 0.035, cfg.ears, { k: 1, pos: [s * 0.35, 0.33, 0.1] }));
      head.add(box(0.02, 0.08, 0.06, '#c98a80', { pos: [s * 0.39, 0.33, 0.1], cast: false }));
    }
  }
  for (const s of [-1, 1]) {
    if (cfg.eyes === 'slit') {
      // ref f=60 swimmer: brown lid slits (117,86,73) under heavy dark brows (86,59,46), no whites
      head.add(box(0.11, 0.04, 0.03, '#6e4c3e', { pos: [s * 0.14, 0.39, z], cast: false }));
      head.add(box(0.22, 0.06, 0.04, cfg.brows, { pos: [s * 0.15, 0.455, z + 0.005], rot: [0, 0, s * 0.18], cast: false }));
      continue;
    }
    if (cfg.brows) {
      head.add(box(0.13, 0.095, 0.02, '#fbf3ee', { pos: [s * 0.15, 0.4, z - 0.004], cast: false }));
      head.add(box(0.065, 0.085, 0.03, C.eye, { pos: [s * 0.135, 0.395, z], cast: false }));
      head.add(box(0.21, 0.065, 0.04, cfg.brows, { pos: [s * 0.15, 0.485, z + 0.005], rot: [0, 0, s * 0.3], cast: false }));
    } else {
      head.add(box(0.07, 0.09, 0.03, C.eye, { pos: [s * 0.15, 0.36, z], cast: false }));
    }
    head.add(box(0.022, 0.022, 0.02, '#ffffff', { pos: [s * 0.15 + 0.012, cfg.brows ? 0.415 : 0.37, z + 0.012], cast: false }));
  }
  if (cfg.beard) {
    head.add(rbox(0.62, 0.34, 0.2, 0.09, cfg.beard, { pos: [0, 0.15, 0.25] }));
    head.add(rbox(0.72, 0.28, 0.32, 0.09, cfg.beard, { k: 1, pos: [0, 0.16, 0.1] }));
    head.add(rbox(0.42, 0.13, 0.1, 0.05, '#4e281f', { k: 1, pos: [0, 0.26, 0.345] }));
  }
  if (cfg.moustache) head.add(rbox(0.4, 0.13, 0.1, 0.05, cfg.moustache, { k: 1, pos: [0, 0.19, 0.33] }));
  if (cfg.eyes === 'slit') head.add(rbox(0.17, 0.14, 0.1, 0.05, '#f2c6b4', { k: 1, pos: [0, 0.31, 0.35], cast: false }));
  else if (cfg.nose !== false) head.add(rbox(cfg.beard ? 0.13 : 0.1, cfg.beard ? 0.11 : 0.09, 0.08, 0.04, C.skinDark, { k: 1, pos: [0, cfg.brows ? 0.33 : 0.29, 0.345], cast: false }));
}

function addHair(head, style, color, cfg) {
  if (style === 'ring') {
    head.add(rbox(0.74, 0.5, 0.42, 0.12, color, { pos: [0, 0.33, -0.15] }));
  } else if (style === 'mop') {
    // from the ref's top-down camera hair caps read round (f=835, 975), not square
    head.add(ball(0.41, color, { seg: 16, segH: 10, pos: [0, 0.5, -0.01], scale: [0.98, 0.62, 0.95] }));
    head.add(rbox(0.75, 0.42, 0.34, 0.14, color, { pos: [0, 0.32, -0.19] }));
    head.add(ball(0.2, new THREE.Color(color).lerp(new THREE.Color('#d8a074'), 0.25).getHex(), { pos: [-0.08, 0.69, 0.04], scale: [1.25, 0.2, 1], cast: false }));
  } else if (style === 'bun' || style === 'cap') {
    head.add(ball(0.4, color, { seg: 16, segH: 10, pos: [0, 0.47, -0.05], scale: [0.98, 0.68, 0.9] }));
    head.add(rbox(0.72, 0.48, 0.3, 0.14, color, { k: 3, pos: [0, 0.28, -0.2] }));
    if (style === 'cap') head.add(ball(0.2, new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.12).getHex(), { pos: [-0.08, 0.66, 0.02], scale: [1.25, 0.2, 1], cast: false }));
    else if (cfg.bun) head.add(ball(0.13, cfg.bun, { pos: [0, 0.72, -0.2], scale: [1.3, 0.8, 0.9] }));
    else head.add(ball(0.16, color, { pos: [0, 0.74, -0.18] }));
  } else if (style === 'fluffy') {
    // puffy cap without a topknot (ref f=965)
    head.add(ball(0.43, color, { pos: [0, 0.45, -0.05], scale: [1, 0.86, 1] }));
  } else if (style === 'hood') {
    head.add(ball(0.43, color, { seg: 16, segH: 12, pos: [0, 0.44, -0.08], scale: [1, 1.1, 0.9] }));
    head.add(rbox(0.7, 0.12, 0.2, 0.06, color, { k: 1, pos: [0, 0.69, 0.2], rot: [0.35, 0, 0] }));
    head.add(rbox(0.7, 0.46, 0.34, 0.16, color, { pos: [0, 0.2, -0.24] }));
    // ref f=450: the hood crown catches a broad sky-cyan sheen (77,181,234)
    if (cfg.hoodGlint) head.add(ball(0.36, cfg.hoodGlint, { seg: 16, segH: 12, pos: [0.04, 0.56, 0.0], scale: [1, 1.1, 0.9], cast: false }));
  }
}

function makeHuman(cfg) {
  const g = new THREE.Group();
  const rig = group(g);
  rig.scale.setScalar(cfg.scale || 1);
  const hips = group(rig, 0, HIP, 0);
  const body = group(hips);
  const j = { rig, hips, body, legs: [], arms: [] };

  const pants = cfg.pants || '#6b4a36';
  for (const s of [1, -1]) {
    const leg = group(hips, s * 0.13, 0.02, 0);
    leg.add(rbox(0.21, 0.3, 0.25, 0.06, pants, { k: 1, pos: [0, -0.15, 0] }));
    leg.add(rbox(0.22, 0.12, 0.3, 0.05, cfg.shoes || '#4a3024', { k: 1, pos: [0, -0.3, 0.03] }));
    j.legs.push(leg);
  }
  if (cfg.skirt) body.add(rbox(0.6, 0.3, 0.46, 0.1, cfg.skirt, { pos: [0, 0.02, 0] }));

  body.add(rbox(0.52, 0.52, 0.36, 0.1, cfg.shirt, { pos: [0, 0.26, 0] }));
  if (cfg.vest) {
    // open vest over the whole torso, shirt showing down the front
    body.add(rbox(0.555, 0.5, 0.39, 0.1, cfg.vest, { pos: [0, 0.255, 0] }));
    body.add(box(0.17, 0.34, 0.02, cfg.shirt, { pos: [0, 0.31, 0.196], cast: false }));
  }
  if (cfg.trim) {
    // thin collar and hem only (ref f=1065)
    body.add(box(0.44, 0.035, 0.3, cfg.trim, { pos: [0, 0.51, 0], cast: false }));
    body.add(box(0.53, 0.035, 0.37, cfg.trim, { pos: [0, 0.02, 0], cast: false }));
  }
  if (cfg.belt) body.add(box(0.54, 0.07, 0.38, cfg.belt, { pos: [0, 0.07, 0], cast: false }));
  if (cfg.pads) {
    for (const s of [1, -1]) body.add(ball(0.13, cfg.pads, { seg: 8, segH: 6, pos: [s * 0.31, 0.44, 0] }));
  }

  // arm = shoulder joint; elbow 0.14 below it; forearm slides down the elbow by `reach` (0 at rest) so raised
  // hands can clear the head top (shoulder to head top 0.66, arm 0.44 at rest, up to 0.76 with reach 0.32)
  j.elbows = [];
  j.forearms = [];
  j.lowerSleeves = [];
  for (const s of [1, -1]) {
    const arm = group(body, s * 0.34, 0.42, 0);
    arm.add(rbox(0.17, 0.2, 0.19, 0.07, cfg.sleeve || cfg.shirt, { k: 1, pos: [0, -0.06, 0] }));
    const elbow = group(arm, 0, -0.14, 0);
    const lower = group(elbow);
    lower.add(rbox(0.168, 0.14, 0.188, 0.06, cfg.sleeve || cfg.shirt, { k: 1, pos: [0, -0.06, 0] }));
    const fore = group(elbow);
    if (cfg.cuff) fore.add(rbox(0.19, 0.08, 0.21, 0.03, cfg.cuff, { k: 1, pos: [0, -0.1, 0] }));
    fore.add(rbox(0.2, 0.2, 0.21, 0.07, cfg.hand || C.skin, { k: 1, pos: [0, -0.2, 0] }));
    j.arms.push(arm);
    j.elbows.push(elbow);
    j.forearms.push(fore);
    j.lowerSleeves.push(lower);
  }
  /** Forearm extension per arm (0 = rest length 0.44, 0.32 = 0.76 to the hand tip); the lower sleeve stretches to fill it. */
  j.setReach = (k0 = 0, k1 = k0) => {
    [k0, k1].forEach((k, i) => {
      j.forearms[i].position.y = -k;
      j.lowerSleeves[i].scale.y = 1 + k / 0.12;
    });
  };

  const head = group(body, 0, 0.5, 0);
  // ref villagers' heads are about torso-wide (f=945, 975)
  head.scale.setScalar(0.9);
  head.add(rbox(0.68, 0.62, 0.64, 0.21, cfg.skin || C.skin, { k: 3, pos: [0, 0.33, 0] }));
  if (cfg.hair) addHair(head, cfg.hair, cfg.hairColor, cfg);
  addFace(head, cfg);
  j.head = head;

  if (cfg.tool) {
    const tool = group(j.forearms[1], 0, -0.2, 0);
    tool.add(cfg.tool === 'axe' ? makeAxe() : makePick());
    j.tool = tool;
  }
  if (cfg.cape) {
    const [cw0, cw1, cl] = cfg.capeSize || [0.56, 0.78, 0.8];
    j.cape = makeCape(cw0, cw1, cl, cfg.cape, { rows: 5, cols: 3, wrap: 0.16, deep: cfg.capeDeep });
    j.cape.position.set(0, 0.5, -0.2);
    body.add(j.cape);
  }

  outline(g);
  j.wet = addWetShade(g, 1.9 * (cfg.scale || 1), 2.2 * (cfg.scale || 1));
  g.userData.joints = j;
  g.userData.pose = (anim, time = 0, opts = {}) => poseHuman(j, cfg, anim, time, opts);
  g.userData.pose('idle', 0);
  return g;
}

function poseHuman(j, cfg, anim, t, opts) {
  const { rig, hips, body, head, legs, arms, tool, cape } = j;
  const [armL, armR] = arms;
  const [legL, legR] = legs;
  rig.position.set(0, 0, 0);
  rig.rotation.set(0, 0, 0);
  hips.position.set(0, HIP, 0);
  hips.rotation.set(0, 0, 0);
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  armL.rotation.set(0, 0, 0.12);
  armR.rotation.set(0, 0, -0.12);
  armL.position.set(-0.34, 0.42, 0);
  armR.position.set(0.34, 0.42, 0);
  j.elbows[0].rotation.set(0, 0, 0);
  j.elbows[1].rotation.set(0, 0, 0);
  j.setReach(0);
  legL.rotation.set(0, 0, 0);
  legR.rotation.set(0, 0, 0);
  if (tool) {
    tool.visible = opts.tool ?? false;
    tool.rotation.set(0.4, 0, 0);
  }
  let capeA = 0.22;
  let capeCurl = 0.1;
  let capeWave = 0.02;

  const known = cfg.anims || HUMAN_ANIMS;
  if (!known.includes(anim)) anim = 'idle';
  if (cfg.alias && cfg.alias[anim]) anim = cfg.alias[anim];
  if (j.wet) j.wet.visible = anim === 'tread';

  switch (anim) {
    case 'run': {
      const sp = opts.speed ?? 1;
      const ph = t * TAU * 2.7;
      const s = Math.sin(ph);
      legL.rotation.x = s * 0.95 * sp;
      legR.rotation.x = -s * 0.95 * sp;
      armL.rotation.x = -s * 0.85 * sp;
      armR.rotation.x = s * 0.85 * sp;
      hips.position.y += Math.abs(Math.cos(ph)) * 0.07 * sp;
      body.rotation.x = 0.2 * sp;
      body.rotation.z = s * 0.05 * sp;
      head.rotation.x = -0.08 * sp;
      capeA = 0.22 + 0.75 * sp;
      capeWave = 0.2 * sp;
      break;
    }
    case 'panic': {
      const w = t * TAU * 3.4;
      armL.rotation.set(-2.75 + Math.sin(w) * 0.2, 0, 0.6 + Math.sin(w) * 0.32);
      armR.rotation.set(-2.75 + Math.sin(w + 1.3) * 0.2, 0, -0.6 - Math.sin(w + 1.3) * 0.32);
      hips.position.y += Math.abs(Math.sin(w * 0.5)) * 0.07;
      body.rotation.z = Math.sin(w * 0.5) * 0.07;
      head.rotation.x = -0.12;
      legL.rotation.z = 0.12;
      legR.rotation.z = -0.12;
      break;
    }
    case 'cling': {
      const L = 1.18;
      hips.rotation.x = L;
      hips.position.set(0, -0.2 + Math.sin(t * 2.6) * 0.02, -0.34);
      head.rotation.x = -0.8;
      const a = -HALF_PI - 0.3 - L;
      armL.rotation.set(a, 0, 0.12);
      armR.rotation.set(a, 0, -0.12);
      legL.rotation.x = 0.1 + Math.sin(t * 4.5) * 0.22;
      legR.rotation.x = 0.1 - Math.sin(t * 4.5) * 0.22;
      break;
    }
    case 'swim': {
      const L = 1.3;
      const ph = t * TAU * 1.5;
      hips.rotation.set(L, 0, Math.sin(ph) * 0.14);
      hips.position.set(0, -0.2 + Math.sin(ph * 2) * 0.015, -0.3);
      head.rotation.x = -0.85;
      armL.rotation.set(ph, 0, 0.12);
      armR.rotation.set(ph + Math.PI, 0, -0.12);
      legL.rotation.x = 0.1 + Math.sin(t * 13) * 0.35;
      legR.rotation.x = 0.1 - Math.sin(t * 13) * 0.35;
      capeA = -0.25;
      capeCurl = 0.25;
      capeWave = 0.1;
      break;
    }
    case 'tread': {
      const w = t * TAU * 2.2;
      hips.position.y = HIP - 0.74 + Math.sin(t * 3.1) * 0.045;
      body.rotation.z = Math.sin(w * 0.5) * 0.06;
      armL.rotation.set(-2.6 + Math.sin(w) * 0.25, 0, 0.55 + Math.sin(w) * 0.4);
      armR.rotation.set(-2.6 + Math.sin(w + 2) * 0.25, 0, -0.55 - Math.sin(w + 2) * 0.4);
      head.rotation.x = -0.25;
      legL.rotation.x = Math.sin(t * 6) * 0.4;
      legR.rotation.x = -Math.sin(t * 6) * 0.4;
      capeA = 1.2;
      break;
    }
    case 'lie': {
      hips.rotation.x = -HALF_PI;
      hips.position.set(0, 0.2, 0.42);
      armL.rotation.set(0, 0, 1.2);
      armR.rotation.set(0, 0, -1.2);
      legL.rotation.z = 0.2;
      legR.rotation.z = -0.2;
      head.rotation.z = 0.12;
      break;
    }
    case 'raise': {
      // Overhead V. Reach 0.3 clears the head top; z is opposite on the two shoulders.
      armL.rotation.set(-0.25, 0, -2.7);
      armR.rotation.set(-0.25, 0, 2.7);
      j.setReach(0.3);
      body.rotation.x = 0.12;
      head.rotation.x = 0.08;
      if (tool) tool.visible = true;
      break;
    }
    case 'scared': {
      const sh = Math.sin(t * 46);
      rig.position.x = sh * 0.014;
      hips.position.y -= 0.05;
      body.rotation.x = 0.16;
      head.rotation.x = 0.18;
      if (opts.cheeks) {
        // The elbow fold (x -1.7, reach 0.05) tucked the hands into the torso
        // on this camera. The overhead V is the pose that clears the head.
        armL.rotation.set(-0.25, 0, -2.7);
        armR.rotation.set(-0.25, 0, 2.7);
        j.setReach(0.3);
      } else {
        // A wide z reads as a horizontal T from this camera. Keep the arms near the head.
        armL.rotation.set(-2.35, 0, 0.18 + sh * 0.04);
        armR.rotation.set(-2.35, 0, -0.18 + sh * 0.04);
      }
      legL.rotation.z = 0.14;
      legR.rotation.z = -0.14;
      break;
    }
    case 'chop': {
      const s = strike(fract(t / (opts.period || 0.5)));
      body.rotation.set(lerp(-0.06, 0.2, s), lerp(-0.55, 0.3, s), 0);
      armR.rotation.set(lerp(-2.5, -1.2, s), 0, lerp(-0.75, 0.15, s));
      armL.rotation.set(lerp(-1.7, -1.25, s), 0, lerp(-0.25, -0.5, s));
      head.rotation.y = lerp(0.3, -0.15, s);
      if (tool) {
        tool.visible = opts.tool ?? true;
        tool.rotation.x = lerp(0.25, 0.85, s);
      }
      break;
    }
    case 'mine': {
      const s = strike(fract(t / (opts.period || 0.62)));
      body.rotation.x = lerp(-0.2, 0.42, s);
      armR.rotation.set(lerp(-3.0, -1.0, s), 0, 0.3);
      armL.rotation.set(lerp(-3.0, -1.0, s), 0, -0.3);
      head.rotation.x = lerp(-0.1, 0.1, s);
      if (tool) {
        tool.visible = opts.tool ?? true;
        tool.rotation.x = lerp(0.3, 0.8, s);
      }
      break;
    }
    case 'push': {
      const L = 0.62;
      const rock = Math.sin(t * 7.5);
      hips.position.y = HIP - 0.58 + rock * 0.015;
      body.rotation.x = L + rock * 0.04;
      head.rotation.x = -0.35;
      const a = -HALF_PI - 0.15 - L;
      armL.rotation.set(a - rock * 0.05, 0, 0.1);
      armR.rotation.set(a + rock * 0.05, 0, -0.1);
      legL.rotation.x = 0.3 + rock * 0.25;
      legR.rotation.x = 0.3 - rock * 0.25;
      capeA = 0.5;
      capeCurl = 0.5;
      capeWave = 0.08;
      break;
    }
    case 'aim': {
      const sw = Math.sin(t * 1.7) * 0.02;
      body.rotation.x = 0.1;
      armL.rotation.set(-1.3 + sw, 0, -0.2);
      armR.rotation.set(-1.3 - sw, 0, 0.2);
      head.rotation.x = 0.05;
      capeA = 0.12;
      break;
    }
    default: {
      const br = Math.sin(t * 2.3);
      body.position.y = br * 0.008;
      armL.rotation.z = 0.14 + br * 0.03;
      armR.rotation.z = -0.14 - br * 0.03;
      head.rotation.x = br * 0.015;
    }
  }
  if (cape) cape.userData.set(capeA, capeCurl, capeWave, t);
}

const HUMAN_ANIMS = ['idle', 'run', 'panic', 'cling', 'swim', 'tread', 'lie', 'scared', 'chop', 'mine', 'push', 'aim'];

const VILLAGERS = [
  { shirt: '#6aa5bd', pants: '#6a4838', hair: 'ring', hairColor: '#6a4034', beard: '#6a4034', brows: '#56392c', eyes: 'slit', ears: '#e8afa2' },
  // ref f=1065 (sheets 05/08): rounded caps without topknots, no white front straps
  { shirt: '#c9a476', sleeve: '#e8ded4', belt: '#6c4a32', pants: '#8a5a40', skirt: '#c4a070', hair: 'cap', hairColor: '#f3d59a', shoes: '#583a2c', scale: 0.86 },
  { shirt: '#623f34', sleeve: '#e4dad2', trim: '#e4dad2', pants: '#3e2c26', hair: 'cap', hairColor: '#4c3238', shoes: '#2e1c1d' },
  { shirt: '#b4a096', vest: '#5d4338', sleeve: '#7a5e52', pants: '#4f3a33', hair: 'mop', hairColor: '#6b4630', moustache: '#4a2a22', brows: '#55342a' },
];

/** Civilians before recruitment. variant 0 bearded man, 1 blonde, 2 dark-haired, 3 gold-rock man. */
export function makeVillager(variant = 0) {
  return makeHuman({ ...VILLAGERS[variant] || VILLAGERS[0], anims: ['idle', 'run', 'panic', 'cling', 'swim', 'tread', 'lie'] });
}

/** Recruited blue-hooded helper. */
export function makeHelper() {
  return makeHuman({
    shirt: '#5d4148',
    pants: '#4c3136',
    shoes: '#352024',
    hand: '#5a3a33',
    hair: 'hood',
    hairColor: '#1f5ddc',
    hoodGlint: '#5cc0f2',
    cape: '#2672ea',
    // the ref archer is mostly cloak: hood to deck, wider than the body (f=480)
    capeSize: [0.64, 1.12, 1.0],
    capeDeep: { n: 2, dark: 0.5, light: 0.1 },
    pads: '#c4c0c4',
    nose: false,
    anims: ['idle', 'run', 'swim', 'push', 'aim'],
  });
}

const WORKERS = {
  1: { ...VILLAGERS[1], tool: 'axe' },
  2: { ...VILLAGERS[2], tool: 'axe' },
  // ref f=990 vest (130,100,87) and hair (134,89,63) are warm browns; the white-haired miner wears a rose tunic over an olive apron (sheet 07)
  3: { shirt: '#f1e6dc', vest: '#7c6558', pants: '#4f3a33', hair: 'mop', hairColor: '#87543a', moustache: '#55342a', brows: '#55342a', tool: 'pick' },
  4: { shirt: '#d89566', cuff: '#ece4dc', pants: '#91825e', skirt: '#91825e', hair: 'fluffy', hairColor: '#fbf6f0', beard: '#f4efe6', scale: 0.84, tool: 'pick', shoes: '#6b5a3c' },
};

/** Rescued villagers at work. variant 1 blonde + axe, 2 dark-haired + axe, 3 miner + pickaxe, 4 white-haired granny + pickaxe. */
export function makeWorker(variant = 1) {
  return makeHuman({ ...WORKERS[variant] || WORKERS[1], anims: ['idle', 'run', 'chop', 'mine', 'scared', 'lie', 'raise'] });
}

// ---------------------------------------------------------------------------------------------
// King on his horse
// ---------------------------------------------------------------------------------------------

function makeCrown() {
  const g = new THREE.Group();
  const band = cached('crownband', () => {
    const pts = [
      [0.18, 0],
      [0.27, 0],
      [0.335, 0.2],
      [0.24, 0.2],
      [0.18, 0.08],
    ].map(([x, y]) => new THREE.Vector2(x, y));
    return new THREE.LatheGeometry(pts, 20);
  });
  g.add(mesh(band, C.gold));
  g.add(cyl(0.25, 0.2, 0.02, C.goldDark, { seg: 20, pos: [0, 0.13, 0], cast: false }));
  // shadowed band top so the gaps between crenels read from above (sheet 01 cavity #BA7616)
  g.add(mesh(cached('crowntop', () => new THREE.RingGeometry(0.24, 0.336, 20).rotateX(-HALF_PI)), '#ba7616', { pos: [0, 0.202, 0], cast: false }));
  for (let i = 0; i < 5; i++) {
    const a = ((i + 0.5) / 5) * TAU;
    const p = group(g, Math.sin(a) * 0.275, 0.14, Math.cos(a) * 0.275);
    p.rotation.y = a;
    // five square crenels with softened corners and clear gaps (ref f=875 from above); six read as a ring of bumps
    p.add(rbox(0.2, 0.3, 0.14, 0.025, C.gold, { pos: [0, 0.11, 0.01], rot: [0.2, 0, 0] }));
  }
  return g;
}

function makeHorse(j) {
  const horse = new THREE.Group();
  horse.add(rbox(0.66, 0.5, 1.12, 0.22, C.horse, { pos: [0, 0.53, -0.03] }));
  // saddlecloth: royal blue with a light sky-blue hem and flank diamond (ref f=540)
  horse.add(rbox(0.71, 0.46, 0.84, 0.08, '#2a6ee6', { k: 1, pos: [0, 0.51, -0.08] }));
  // curved stirrup rail wrapping up each flank with a gold stud, not a straight hem bar (sheet 02)
  const rail = cached('saddlerail', () => {
    const pts = [[0.58, 0.32], [0.38, 0.36], [0.31, 0.12], [0.3, -0.12], [0.32, -0.36], [0.56, -0.42]].map(([y, z]) => new THREE.Vector3(0, y, z));
    return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 20, 0.035, 6, false);
  });
  for (const s of [1, -1]) {
    horse.add(mesh(rail, '#2692f6', { pos: [s * 0.37, 0, -0.08] }));
    horse.add(ball(0.04, '#f2c24c', { pos: [s * 0.39, 0.31, -0.08], cast: false }));
  }
  for (const s of [1, -1]) horse.add(box(0.02, 0.11, 0.11, '#62bcf6', { pos: [s * 0.36, 0.47, -0.1], rot: [Math.PI / 4, 0, 0], cast: false }));

  const neck = group(horse, 0, 0.62, 0.41);
  neck.add(rbox(0.38, 0.5, 0.36, 0.12, C.horse, { k: 1, pos: [0, 0.12, 0.08], rot: [0.45, 0, 0] }));
  // the golden mane is the horse's biggest read in the ref (f=480-570): a full mass over neck and poll
  neck.add(rbox(0.5, 0.64, 0.46, 0.17, C.mane, { pos: [0, 0.22, 0.02], rot: [0.4, 0, 0] }));
  const head = group(neck, 0, 0.3, 0.2);
  head.add(rbox(0.46, 0.38, 0.44, 0.15, C.mane, { pos: [0, 0.1, 0.05] }));
  head.add(rbox(0.34, 0.28, 0.44, 0.12, C.horse, { k: 1, pos: [0, -0.04, 0.24], rot: [0.25, 0, 0] }));
  head.add(rbox(0.38, 0.15, 0.3, 0.06, C.mane, { k: 1, pos: [0, 0.14, 0.22], rot: [0.45, 0, 0] }));
  // bridle: brown noseband and cheek straps with gold studs
  head.add(box(0.35, 0.04, 0.05, '#6a3a22', { pos: [0, -0.07, 0.33], rot: [0.25, 0, 0], cast: false }));
  for (const s of [1, -1]) {
    head.add(box(0.02, 0.2, 0.04, '#6a3a22', { pos: [s * 0.172, 0.0, 0.17], rot: [0.25, 0, 0], cast: false }));
    head.add(box(0.025, 0.045, 0.045, C.gold, { pos: [s * 0.176, -0.07, 0.31], cast: false }));
    head.add(box(0.025, 0.03, 0.03, '#c79a8e', { pos: [s * 0.08, -0.1, 0.46], cast: false }));
  }
  for (const s of [1, -1]) {
    head.add(mesh(cached('ear', () => new THREE.ConeGeometry(0.065, 0.18, 5)), '#fffaf4', { pos: [s * 0.14, 0.28, 0.02], rot: [0, 0, -s * 0.2] }));
    head.add(box(0.03, 0.08, 0.07, C.eye, { pos: [s * 0.172, 0.02, 0.26], cast: false }));
    head.add(box(0.032, 0.025, 0.025, '#ffffff', { pos: [s * 0.174, 0.04, 0.275], cast: false }));
  }
  j.neck = neck;
  j.hhead = head;

  j.hlegs = [];
  for (const [x, z] of [
    [0.19, 0.36],
    [-0.19, 0.36],
    [0.19, -0.42],
    [-0.19, -0.42],
  ]) {
    const leg = group(horse, x, 0.36, z);
    leg.add(rbox(0.22, 0.3, 0.25, 0.07, C.horse, { k: 1, pos: [0, -0.13, 0] }));
    leg.add(rbox(0.24, 0.12, 0.28, 0.05, C.hoof, { k: 1, pos: [0, -0.3, 0.01] }));
    j.hlegs.push(leg);
  }
  const tail = group(horse, 0, 0.68, -0.57);
  tail.add(rbox(0.2, 0.4, 0.18, 0.08, C.mane, { k: 1, pos: [0, -0.16, -0.02] }));
  tail.add(rbox(0.16, 0.42, 0.15, 0.06, C.maneDark, { k: 1, pos: [0, -0.44, -0.04] }));
  j.tail = tail;
  return horse;
}

const SEAT = 0.72;
const KING_SCALE = 1.1;

/**
 * The king. Rides a small cream horse on land; in 'swim' / 'push' the rig sinks so that only the
 * king's chest, the horse's head and the floating cape stay above y = 0.
 * userData.carryAnchor: Object3D at the foot of a stack carried on his back (+Y = up the stack).
 */
export function makeKing() {
  const g = new THREE.Group();
  const scaler = group(g);
  scaler.scale.setScalar(KING_SCALE);
  const rig = group(scaler);
  const j = { rig };
  j.horse = makeHorse(j);
  rig.add(j.horse);

  const seat = group(rig, 0, SEAT, -0.08);
  j.seat = seat;
  j.legs = [];
  for (const s of [1, -1]) {
    const leg = group(seat, s * 0.38, 0.08, 0.04);
    leg.add(rbox(0.16, 0.36, 0.24, 0.06, C.steel, { k: 1, pos: [0, -0.16, 0.02] }));
    leg.add(rbox(0.17, 0.12, 0.29, 0.05, C.steelDark, { k: 1, pos: [0, -0.35, 0.05] }));
    j.legs.push(leg);
  }
  const body = group(seat);
  j.body = body;
  body.add(rbox(0.66, 0.52, 0.48, 0.14, C.steel, { pos: [0, 0.26, 0] }));
  body.add(rbox(0.68, 0.14, 0.5, 0.05, C.steelDark, { k: 1, pos: [0, 0.07, 0] }));
  body.add(rbox(0.44, 0.26, 0.1, 0.04, '#b3acb1', { k: 1, pos: [0, 0.27, 0.21] }));
  body.add(rbox(0.72, 0.16, 0.56, 0.07, C.royal, { k: 1, pos: [0, 0.49, 0] }));
  body.add(rbox(0.17, 0.17, 0.06, 0.02, C.gold, { k: 1, pos: [0, 0.42, 0.28], rot: [0, 0, Math.PI / 4] }));

  j.arms = [];
  for (const s of [1, -1]) {
    const arm = group(body, s * 0.4, 0.4, 0);
    // dark slate sleeve, flared off-white gauntlet cuff and mitten (sheet 01)
    // no shoulder ball: the ref shows a dark sleeve ending in a big light-grey gauntlet (f=875)
    arm.add(rbox(0.17, 0.28, 0.19, 0.07, '#403e48', { k: 1, pos: [0, -0.08, 0] }));
    arm.add(cyl(0.16, 0.1, 0.13, '#e4e4ea', { seg: 10, pos: [0, -0.21, 0] }));
    arm.add(rbox(0.25, 0.23, 0.25, 0.09, '#e4e4ea', { k: 1, pos: [0, -0.34, 0] }));
    j.arms.push(arm);
  }
  const axe = group(j.arms[1], 0, -0.32, 0);
  axe.add(makeAxe());
  j.axe = axe;

  const head = group(body, 0, 0.5, 0);
  j.head = head;
  head.add(rbox(0.56, 0.42, 0.52, 0.14, C.skin, { pos: [0, 0.2, 0] }));
  head.add(rbox(0.58, 0.22, 0.5, 0.08, C.brownHair, { k: 1, pos: [0, 0.34, -0.03] }));
  head.add(rbox(0.54, 0.2, 0.16, 0.06, C.brownHair, { k: 1, pos: [0, 0.07, 0.21] }));
  head.add(rbox(0.6, 0.2, 0.3, 0.06, C.brownHair, { k: 1, pos: [0, 0.09, 0.08] }));
  head.add(rbox(0.32, 0.08, 0.08, 0.03, '#59301f', { k: 1, pos: [0, 0.14, 0.27] }));
  head.add(rbox(0.09, 0.07, 0.07, 0.03, C.skinDark, { k: 1, pos: [0, 0.2, 0.27], cast: false }));
  for (const s of [1, -1]) {
    head.add(box(0.06, 0.08, 0.03, C.eye, { pos: [s * 0.13, 0.25, 0.26], cast: false }));
    head.add(box(0.14, 0.04, 0.04, '#59301f', { pos: [s * 0.13, 0.315, 0.26], rot: [0, 0, s * 0.2], cast: false }));
  }
  const crown = makeCrown();
  crown.scale.setScalar(1.02);
  crown.position.set(0, 0.24, -0.01);
  head.add(crown);
  // the ref crown is inked in dark amber, not the body's near-black
  addOutlines(crown, { color: 0x7a3e0c, scale: 0.7 });

  // ref cape spread 0.80 (f=480-540): deep troughs and pale crests, not the light bands of the villagers' capes
  j.cape = makeCape(0.7, 0.9, 0.84, C.cape, { rows: 7, cols: 6, wrap: 0.2, folds: 0.06, deep: { n: 2.5, dark: 0.6, light: 0.04 } });
  j.cape.position.set(0, 0.52, -0.26);
  body.add(j.cape);

  const carryAnchor = group(body, 0, 0.06, -0.5);
  g.userData.carryAnchor = carryAnchor;
  outline(g);
  g.userData.joints = j;
  g.userData.pose = (anim, time = 0, opts = {}) => poseKing(j, anim, time, opts);
  g.userData.pose('idle', 0);
  return g;
}

const KING_ANIMS = ['idle', 'ride', 'swim', 'work', 'push', 'cheer'];

function poseKing(j, anim, t, opts) {
  const { rig, horse, seat, body, head, arms, legs, cape, axe, neck, hhead, hlegs, tail } = j;
  const [armL, armR] = arms;
  if (!KING_ANIMS.includes(anim)) anim = 'idle';
  const sp = anim === 'ride' ? clamp(opts.speed ?? 1) : 0;

  const br = Math.sin(t * 2.2);
  const ph = t * TAU * 2.6;
  const gs = Math.sin(ph);
  const gc = Math.cos(ph);

  rig.position.set(0, sp * (0.05 + 0.055 * gs), 0);
  rig.rotation.set(sp * 0.07 * gc, 0, 0);
  horse.visible = true;
  horse.position.set(0, 0, 0);
  horse.rotation.set(0, 0, 0);
  seat.position.set(0, SEAT - 0.05, 0.02);
  seat.rotation.set(0.15, 0, 0);
  body.position.set(0, br * 0.006, 0);
  body.rotation.set(0.72 + sp * (0.05 - 0.03 * gc), 0, 0);
  head.rotation.set(-0.18 + sp * (-0.03 + 0.02 * gc) + br * 0.012, 0, 0);
  armL.rotation.set(-1.45 - sp * 0.08 * gs, 0.15, 0.08);
  armR.rotation.set(-1.45 + sp * 0.08 * gs, -0.15, -0.08);
  legs[0].rotation.set(0.62 + sp * 0.12 * gs, 0, 0.14);
  legs[1].rotation.set(0.62 + sp * 0.12 * gs, 0, -0.14);
  neck.rotation.set(Math.sin(t * 1.3) * 0.03 * (1 - sp) + sp * (0.12 + 0.12 * gs), 0, 0);
  hhead.rotation.set(sp * 0.08 * gc, 0, 0);
  const lead = [0, 0.5, 2.6, 3.1];
  for (let i = 0; i < 4; i++) hlegs[i].rotation.set(sp * 0.85 * Math.sin(ph + lead[i]), 0, 0);
  // positive x swings the tail back off the rump (ref f=1170: hangs to the hocks); negative tucked it under the body
  tail.rotation.set(0.25 + sp * (0.2 + 0.1 * gs), 0, Math.sin(t * 1.7) * 0.1 * (1 - sp) + 0.12);
  axe.visible = false;
  axe.rotation.set(0.4, 0, 0);
  let capeA = lerp(0.78, 0.82, sp);
  let capeCurl = lerp(-0.72, 0.55, sp);
  let capeWave = lerp(0.015, 0.32, sp);
  let capeBillow = 0.16 * sp;

  if (anim === 'work') {
    const s = strike(fract(t / (opts.period || 0.53)));
    body.rotation.set(lerp(-0.08, 0.2, s), lerp(-0.4, 0.25, s), 0);
    head.rotation.y = lerp(0.25, -0.1, s);
    armR.rotation.set(lerp(-2.7, -1.15, s), 0, lerp(-0.6, 0.1, s));
    armL.rotation.set(-0.8, 0, 0.5);
    axe.visible = opts.tool ?? true;
    axe.rotation.x = lerp(0.25, 0.85, s);
    neck.rotation.x += s * 0.04;
    capeWave = 0.05;
  } else if (anim === 'cheer') {
    const w = t * TAU * 2;
    const b = Math.abs(Math.sin(w * 0.5));
    rig.position.y = b * 0.12;
    armL.rotation.set(-2.8, 0, 0.5 + Math.sin(w) * 0.2);
    armR.rotation.set(-2.8, 0, -0.5 - Math.sin(w) * 0.2);
    head.rotation.x = -0.15;
    neck.rotation.x = -0.1 * b;
    capeA = 0.78 + 0.25 * b;
    capeCurl = -0.6;
    capeWave = 0.1;
  } else if (anim === 'scream') {
    armL.rotation.set(-2.2, 0.55, 1.05);
    armR.rotation.set(-2.2, -0.55, -1.05);
    head.rotation.x = -0.28;
    body.rotation.x = -0.08;
  } else if (anim === 'swim' || anim === 'push') {
    const pushing = anim === 'push';
    const w = t * TAU * 1.6;
    const bob = Math.sin(t * 3.3);
    horse.visible = opts.horse ?? true;
    rig.position.y = (pushing ? -0.66 : -0.7) + bob * 0.025;
    rig.rotation.x = pushing ? 0.06 : 0.03 * Math.sin(w);
    neck.rotation.x = pushing ? 0.12 : -0.22 + 0.05 * Math.sin(w);
    hhead.rotation.x = pushing ? 0.1 : -0.12;
    for (let i = 0; i < 4; i++) hlegs[i].rotation.x = 0.6 * Math.sin(w * 1.5 + lead[i]);
    tail.rotation.x = 1.3;
    horse.position.y = -0.1;
    horse.rotation.x = -0.1;
    if (pushing) {
      const rock = Math.sin(t * 7.5);
      const L = 0.55 + rock * 0.05;
      body.rotation.x = L;
      head.rotation.x = -0.3;
      const a = -HALF_PI - 0.2 - L;
      armL.rotation.set(a + rock * 0.06, 0, 0.2);
      armR.rotation.set(a - rock * 0.06, 0, -0.2);
      capeA = 0.75;
      capeCurl = 0.75;
      capeWave = 0.07;
    } else if (opts.haul) {
      // Rescue only: cape drapes off the shoulders instead of sitting board-stiff.
      // Pitching the horse group did not read as a rear-up and scored worse.
      body.rotation.x = 0.28;
      capeA = 0.3;
      capeCurl = -0.7;
      capeWave = 0.16;
    } else {
      body.rotation.x = 0.12;
      armL.rotation.set(-1.15 + Math.sin(w) * 0.5, 0, 0.7 + Math.cos(w) * 0.25);
      armR.rotation.set(-1.15 - Math.sin(w) * 0.5, 0, -0.7 + Math.cos(w) * 0.25);
      capeA = 0.82;
      capeCurl = 0.78;
      capeWave = 0.09;
    }
  }
  if (opts.capeBack && (anim === 'idle' || anim === 'ride')) {
    capeA = 1.35;
    capeCurl = -0.2;
    capeWave = 0.18;
  }
  cape.userData.set(capeA, capeCurl, capeWave, t, capeBillow);
}

// ---------------------------------------------------------------------------------------------
// Soldiers
// ---------------------------------------------------------------------------------------------

const TEAMS = {
  red: { main: '#f61a34', dark: '#a80e26', line: '#7c0a18', cloak: '#d41432', crest: '#f02a48' },
  blue: { main: '#2a70d0', dark: '#1f62d0', line: '#2c3684', cloak: '#286ccc', crest: '#1c5ccc', glow: '#3a9ef8' },
};

const SOLDIER_HIP = 0.3;
const ARMOUR_SPEC = { red: 0.31, blue: 0.1 };

/** Stubby armoured knight, team 'red' | 'blue'. About 1.5 tall, roughly 800 triangles. */
export function makeSoldier(team = 'red') {
  const col = TEAMS[team] || TEAMS.red;
  const main = col.glow ? mat(col.main, { emissive: col.glow, emissiveIntensity: 0.6 }) : col.main;
  const g = new THREE.Group();
  const rig = group(g);
  const hips = group(rig, 0, SOLDIER_HIP, 0);
  const j = { rig, hips, legs: [] };
  for (const s of [1, -1]) {
    const leg = group(hips, s * 0.14, 0.02, 0);
    // raiders show pale steel greaves above the red boots (ref f=1062); knights' legs stay dark
    leg.add(box(0.17, 0.2, 0.2, team === 'red' ? '#d6d2d8' : '#4a2f2c', { pos: [0, -0.1, 0] }));
    leg.add(rbox(0.21, 0.14, 0.3, 0.05, main, { k: 1, pos: [0, -0.24, 0.03] }));
    j.legs.push(leg);
  }
  const body = group(hips);
  j.body = body;
  body.add(rbox(0.6, 0.52, 0.46, 0.14, main, { pos: [0, 0.25, 0] }));
  body.add(box(0.5, 0.07, 0.48, col.dark, { pos: [0, 0.06, 0], cast: false }));

  // short cloak from the shoulders instead of a back shield
  const cloak = group(body, 0, 0.5, -0.2);
  j.cloak = cloak;
  cloak.rotation.x = 0.28;
  const cw = team === 'blue' ? 0.46 : 0.6;
  const ch = team === 'blue' ? 0.42 : 0.62;
  cloak.add(rbox(cw, ch, 0.07, 0.03, col.glow ? mat(col.cloak, { emissive: col.glow, emissiveIntensity: 0.58 }) : col.cloak, { k: 1, pos: [0, -ch / 2, -0.03] }));
  cloak.add(box(cw + 0.02, 0.06, 0.09, col.dark, { pos: [0, -0.01, -0.03] }));
  // rounded pauldrons with a dark rim
  for (const s of [-1, 1]) {
    body.add(sphere(0.17, main, { pos: [s * 0.33, 0.46, 0], scale: [1, 0.7, 1.05], seg: 10 }));
    body.add(cyl(0.165, 0.165, 0.035, col.dark, { seg: 10, pos: [s * 0.33, 0.41, 0], cast: false }));
  }

  // dome helmet: crest ridge over the top, visor with grille slits, face showing underneath
  const head = group(body, 0, 0.48, 0.02);
  j.head = head;
  if (team === 'blue') {
    // the ref knights' helm is a rounded bucket with a framed side plate on each cheek (ref f=1224)
    head.add(rbox(0.8, 0.6, 0.8, 0.22, main, { k: 1, pos: [0, 0.37, -0.02] }));
    for (const s of [-1, 1]) {
      // ref f=1230: the plate frames read as ~2 px strokes at march size
      for (const z of [-0.2, 0.17]) head.add(box(0.02, 0.3, 0.045, col.line, { pos: [s * 0.405, 0.35, z], cast: false }));
      head.add(box(0.02, 0.045, 0.41, col.line, { pos: [s * 0.405, 0.5, -0.015], cast: false }));
    }
  } else {
    // boxy great-helm under the plume, its visor face square to the front (ref f=1062)
    head.add(rbox(0.78, 0.58, 0.78, 0.2, main, { k: 1, pos: [0, 0.36, -0.02] }));
  }
  head.add(cyl(0.4, 0.4, 0.08, col.dark, { seg: 14, pos: [0, 0.16, -0.02], cast: false }));
  // blue: thin dark ridge; red: a tall plume sweeping back
  const crest = team === 'red'
    ? mesh(cached('plume', () => new THREE.TorusGeometry(0.3, 0.15, 8, 14, Math.PI * 0.75).rotateZ(-Math.PI * 0.05).rotateY(HALF_PI)), col.crest, { pos: [0, 0.4, -0.2], scale: [2.1, 0.75, 1.05] })
    : mesh(cached('crest', () => new THREE.TorusGeometry(0.33, 0.065, 6, 14, Math.PI).rotateY(HALF_PI)), col.crest, { pos: [0, 0.4, -0.04] });
  head.add(crest);
  if (team === 'blue') for (const s of [-1, 1]) head.add(mesh(cached('crest', () => null), col.crest, { pos: [s * 0.17, 0.37, -0.04], rot: [0, 0, s * 0.42], scale: [1, 0.9, 0.9], cast: false }));
  if (team === 'red') {
    // the ref raider visor (sheet 11): two side-by-side window panels, dark crimson inside a dark maroon frame
    head.add(rbox(0.6, 0.3, 0.16, 0.05, main, { k: 1, pos: [0, 0.37, 0.34] }));
    for (const s of [-1, 1]) {
      for (const dy of [-0.11, 0.11]) head.add(box(0.21, 0.025, 0.02, col.line, { pos: [s * 0.13, 0.37 + dy, 0.425], cast: false }));
      for (const dx of [-0.095, 0.095]) head.add(box(0.025, 0.245, 0.02, col.line, { pos: [s * 0.13 + dx, 0.37, 0.425], cast: false }));
      head.add(box(0.17, 0.2, 0.01, '#9a0c22', { pos: [s * 0.13, 0.37, 0.42], cast: false }));
    }
  } else {
    // twin framed eye windows (sheet 10), not a slotted grille
    head.add(rbox(0.52, 0.24, 0.16, 0.05, main, { k: 1, pos: [0, 0.38, 0.34] }));
    for (const s of [-1, 1]) {
      for (const dy of [-0.09, 0.09]) head.add(box(0.19, 0.036, 0.02, col.line, { pos: [s * 0.12, 0.38 + dy, 0.425], cast: false }));
      for (const dx of [-0.08, 0.08]) head.add(box(0.036, 0.21, 0.02, col.line, { pos: [s * 0.12 + dx, 0.38, 0.425], cast: false }));
      head.add(box(0.14, 0.16, 0.01, '#195eb7', { pos: [s * 0.12, 0.38, 0.42], cast: false }));
    }
  }
  if (team === 'red') {
    // ref sheet 11: only a warm peach chin shows under the sloped visor (215,153,123), no eyes
    head.add(rbox(0.52, 0.25, 0.16, 0.08, '#d7997b', { k: 1, pos: [0, 0.13, 0.33] }));
  } else {
    head.add(rbox(0.46, 0.2, 0.1, 0.05, C.skin, { k: 1, pos: [0, 0.18, 0.3] }));
    for (const s of [-1, 1]) {
      head.add(box(0.06, 0.08, 0.03, C.eye, { pos: [s * 0.12, 0.25, 0.365], cast: false }));
      head.add(box(0.02, 0.02, 0.02, '#ffffff', { pos: [s * 0.12 + 0.012, 0.265, 0.378], cast: false }));
    }
    head.add(box(0.16, 0.035, 0.03, '#b8574a', { pos: [0, 0.135, 0.36], cast: false }));
  }

  j.arms = [];
  for (const s of [1, -1]) {
    const arm = group(body, s * 0.35, 0.36, 0.02);
    arm.add(rbox(0.18, 0.34, 0.2, 0.06, main, { k: 1, pos: [0, -0.12, 0] }));
    j.arms.push(arm);
  }
  const lance = group(body, -0.4, 0.14, 0.1);
  j.lance = lance;
  if (team === 'blue') {
    // short broad silver sword held low (ref f=1222): pale-blue guard, short grip, pointed tip
    // bright two-bevel blade without ink, sky-cyan guard (sheet 10)
    lance.add(box(0.15, 0.035, 0.56, '#eef4fa', { pos: [0, 0.008, 0.42], cast: false }));
    lance.add(box(0.17, 0.03, 0.56, '#a5b0be', { pos: [0, -0.012, 0.42], cast: false }));
    lance.add(mesh(cached('swordtip', () => new THREE.ConeGeometry(0.12, 0.2, 4).rotateX(HALF_PI).rotateZ(Math.PI / 4).scale(1, 0.3, 1)), '#eef4fa', { pos: [0, 0, 0.8], cast: false }));
    lance.add(box(0.36, 0.08, 0.08, '#4cb2f2', { pos: [0, 0, 0.12], cast: false }));
    lance.add(cyl(0.045, 0.045, 0.18, '#3a5a9a', { seg: 6, rot: [HALF_PI, 0, 0], pos: [0, 0, 0.0], cast: false }));
  } else {
    // smooth bright silver cone lance behind a red vamplate, white glove on the grip (ref sheet 11: no rings)
    lance.add(mesh(cached('conelance', () => new THREE.ConeGeometry(0.14, 0.78, 10).rotateX(HALF_PI)), '#d4dae4', { pos: [0, 0, 0.5] }));
    lance.add(cyl(0.17, 0.12, 0.07, main, { seg: 10, rot: [HALF_PI, 0, 0], pos: [0, 0, 0.1] }));
    lance.add(rbox(0.15, 0.13, 0.13, 0.04, '#f2eeee', { k: 1, pos: [0, 0, 0.0], cast: false }));
  }

  // polished plate: the ref armour carries crisp white-sky top glints (f=1062 2.2%, f=1224 1.3% of armour px)
  const plate = new Set([col.main, col.dark].map((c) => new THREE.Color(c).getHex()));
  const armour = { metal: (m) => isMetal(m) || plate.has(m.color.getHex()), metalSpec: col.glow ? ARMOUR_SPEC.blue : ARMOUR_SPEC.red, metalGloss: 42 };
  outline(g, new THREE.Color(col.line).multiplyScalar(0.7).getHex(), armour, null);
  j.setFlash = soldierFlash(g, col.line);
  g.userData.joints = j;
  g.userData.pose = (anim, time = 0, opts = {}) => poseSoldier(j, anim, time, opts);
  g.userData.pose('idle', 0);
  return g;
}

/**
 * Per-soldier hit flash. The ref knights smashing the barricade (f=1248-1266) turn flat white with no
 * hull ink, keeping only the dark visor frame. Swaps in a private material so other soldiers are untouched.
 */
function soldierFlash(g, lineColor) {
  const line = new THREE.Color(lineColor).getHex();
  const parts = [];
  g.traverse((o) => {
    if (!o.isMesh) return;
    if (o.userData.isHull) parts.push([o, null]);
    else if (o.material.color && o.material.color.getHex() !== line) parts.push([o, o.material]);
  });
  const white = new THREE.MeshLambertMaterial({ color: '#e8e8ee', emissive: '#ffffff', emissiveIntensity: 0 });
  let on = false;
  return (k) => {
    const want = k > 0.02;
    white.emissiveIntensity = 0.15 * k;
    if (want === on) return;
    on = want;
    for (const [o, m] of parts) {
      if (m) o.material = want ? white : m;
      else o.visible = !want;
    }
  };
}

/** opts.flash 0..1 turns the soldier hit-flash white. */
function poseSoldier(j, anim, t, opts) {
  j.setFlash(opts.flash || 0);
  const { rig, hips, body, head, legs, arms, lance } = j;
  rig.position.set(0, 0, 0);
  hips.position.set(0, SOLDIER_HIP, 0);
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  head.rotation.set(0, 0, 0);
  legs[0].rotation.set(0, 0, 0);
  legs[1].rotation.set(0, 0, 0);
  arms[0].rotation.set(0, 0, 0.15);
  arms[1].rotation.set(-0.9, 0, -0.1);
  lance.position.set(-0.4, 0.14, 0.1);
  lance.rotation.set(0, 0, 0);

  if (anim === 'run' || anim === 'attack') {
    const sp = opts.speed ?? 1;
    const ph = t * TAU * 3;
    const s = Math.sin(ph);
    let lean = 0.42;
    let reach = 0;
    if (anim === 'attack') {
      const p = fract(t / (opts.period || 0.45));
      reach = p < 0.25 ? Math.sin((p / 0.25) * HALF_PI) : 1 - smooth((p - 0.25) / 0.75);
      lean = 0.3 + 0.22 * reach;
    }
    if (opts.charge) lean = 0.67;
    // The march on the bridge leans about 12° and the cloak streams back.
    if (opts.march) lean = 0.22;
    const stride = anim === 'attack' ? 0.35 : 0.95;
    legs[0].rotation.x = s * stride * sp;
    legs[1].rotation.x = -s * stride * sp;
    hips.position.y += Math.abs(Math.cos(ph)) * 0.06 * sp;
    body.rotation.set(lean, 0, s * 0.05 * sp);
    body.position.z = reach * 0.12;
    head.rotation.x = -lean * 0.5;
    arms[0].rotation.x = -s * 0.7 * sp;
    arms[1].rotation.x = -0.9 - reach * 0.5;
    lance.rotation.x = -lean + s * 0.03;
    lance.position.z = 0.1 + reach * 0.42;
    lance.position.y = 0.14 + reach * 0.05;
    if (j.cloak) j.cloak.rotation.x = opts.march ? 1.05 : 0.55;
  } else {
    const br = Math.sin(t * 2.3);
    body.position.y = br * 0.008;
    body.rotation.x = 0.04;
    lance.rotation.x = -0.5 + br * 0.015;
    arms[1].rotation.x = -1.1;
    if (j.cloak) j.cloak.rotation.x = 0.28;
  }
}

// ---------------------------------------------------------------------------------------------
// Ghost
// ---------------------------------------------------------------------------------------------

/** Pale green translucent ghost, about 1.1 wide and 1.5 tall, origin under its hem. */
export function makeGhost() {
  const g = new THREE.Group();
  const tilt = group(g);
  const inner = group(tilt);
  const R = 0.52;
  const H = 1.5;
  const seg = 16;
  const rows = 12;
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array((rows + 1) * (seg + 1) * 3);
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const col = new Float32Array((rows + 1) * (seg + 1) * 3);
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const idx = [];
  for (let i = 0; i < rows; i++) {
    for (let k = 0; k < seg; k++) {
      const a = i * (seg + 1) + k;
      const b = a + seg + 1;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  geo.setIndex(idx);
  geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, H / 2, 0), H);
  const top = new THREE.Color('#e8ffd4');
  const hem = new THREE.Color('#7ed050');
  const shape = (time) => {
    for (let i = 0; i <= rows; i++) {
      const f = i / rows;
      let y;
      let r;
      if (f < 0.42) {
        const a = (f / 0.42) * HALF_PI;
        y = H - R + Math.cos(a) * R;
        r = Math.sin(a) * R;
      } else {
        const d = (f - 0.42) / 0.58;
        y = (H - R) * (1 - d);
        r = R * (1 + 0.12 * d * d);
      }
      for (let k = 0; k <= seg; k++) {
        const a = (k / seg) * TAU;
        const o = (i * (seg + 1) + k) * 3;
        const d = f < 0.42 ? 0 : (f - 0.42) / 0.58;
        const ripple = 1 + 0.1 * d * d * Math.sin(a * 4 + time * 5);
        pos[o] = Math.sin(a) * r * ripple;
        pos[o + 1] = y + (i === rows ? 0.09 * Math.sin(a * 4 + time * 5 + 1.2) : 0);
        pos[o + 2] = Math.cos(a) * r * ripple * 0.8;
        const c = top.clone().lerp(hem, smooth(d));
        col[o] = c.r;
        col[o + 1] = c.g;
        col[o + 2] = c.b;
      }
    }
    geo.attributes.position.needsUpdate = true;
    geo.computeVertexNormals();
  };
  shape(0);
  const bodyMat = mat('#ffffff', {
    unique: true,
    vertexColors: true,
    transparent: true,
    opacity: 0.8,
    emissive: '#5ec040',
    emissiveIntensity: 0.55,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const bodyMesh = mesh(geo, bodyMat, { cast: false, receive: false });
  inner.add(bodyMesh);
  const dark = mat('#5d7358', { unique: true, transparent: true, opacity: 0.85 });
  const zf = R * 0.8;
  for (const s of [1, -1]) {
    inner.add(ball(0.1, dark, { pos: [s * 0.18, 1.08, zf * 0.93], scale: [1, 1.5, 0.3], rot: [-0.3, 0, -s * 0.2], cast: false, receive: false }));
  }
  inner.add(ball(0.12, dark, { pos: [0, 0.76, zf * 1.0], scale: [1, 1.45, 0.3], cast: false, receive: false }));

  g.userData.materials = [bodyMat, dark];
  g.userData.pose = (anim, time = 0, opts = {}) => {
    const fade = opts.opacity ?? 1;
    bodyMat.opacity = 0.8 * fade;
    dark.opacity = 0.85 * fade;
    tilt.rotation.set(opts.tilt ?? -0.45, 0, 0);
    inner.rotation.set(0, 0, Math.sin(time * 4.6) * 0.1);
    inner.position.set(Math.sin(time * 4.6 + 0.8) * 0.05, 0.06 + Math.sin(time * 6.2) * 0.04, 0);
    const sq = 1 + Math.sin(time * 6.2 + 1) * 0.04;
    inner.scale.set(1 / sq, sq, 1 / sq);
    shape(time);
  };
  g.userData.pose('rise', 0);
  return g;
}

// ---------------------------------------------------------------------------------------------
// Preview demos
// ---------------------------------------------------------------------------------------------

/** Four copies of a character, turned 0 / 90 / 180 / 270 degrees, all running the same anim. */
function turnaround(make, anim, opts, gap = 2.2) {
  return () => {
    const object = new THREE.Group();
    const items = [];
    for (let i = 0; i < 4; i++) {
      const c = make();
      c.position.x = (i - 1.5) * gap;
      c.rotation.y = (i * Math.PI) / 2;
      object.add(c);
      items.push(c);
    }
    return { object, update: (t) => items.forEach((c) => c.userData.pose(anim, t, opts)) };
  };
}

function row(makers, gap = 2.2) {
  return () => {
    const object = new THREE.Group();
    const items = makers.map(([make, anim, opts, ry], i) => {
      const c = make();
      c.position.x = (i - (makers.length - 1) / 2) * gap;
      c.rotation.y = ry || 0;
      object.add(c);
      return [c, anim, opts];
    });
    return { object, update: (t) => items.forEach(([c, anim, opts]) => c.userData.pose(anim, t, opts)) };
  };
}

function withStack(make, anim, opts) {
  return () => {
    const r = turnaround(make, anim, opts)();
    r.object.children.forEach((k) => {
      for (let i = 0; i < 6; i++) {
        k.userData.carryAnchor.add(cyl(0.11, 0.11, 0.8, '#c99a66', { seg: 8, rot: [0, 0, HALF_PI], pos: [0, 0.11 + i * 0.22, 0] }));
      }
    });
    return r;
  };
}

const single = (make, anim, opts) => () => {
  const object = make();
  return { object, update: (t) => object.userData.pose(anim, t, opts) };
};

export const demos = {
  king1Idle: single(makeKing, 'idle'),
  king1Ride: single(makeKing, 'ride', { speed: 1 }),
  king1Swim: single(makeKing, 'swim'),
  king1Work: single(makeKing, 'work'),
  kingIdle: turnaround(makeKing, 'idle'),
  kingRide: turnaround(makeKing, 'ride', { speed: 1 }),
  kingSwim: turnaround(makeKing, 'swim'),
  kingWork: turnaround(makeKing, 'work'),
  kingPush: turnaround(makeKing, 'push'),
  kingCheer: turnaround(makeKing, 'cheer'),
  kingCarry: withStack(makeKing, 'ride', { speed: 1 }),
  villagerIdle: turnaround(() => makeVillager(0), 'idle', {}, 2.4),
  villagerCling: turnaround(() => makeVillager(0), 'cling', {}, 2.4),
  villagerPanic: turnaround(() => makeVillager(0), 'panic', {}, 2.4),
  villagerRun: turnaround(() => makeVillager(0), 'run', {}, 2.4),
  villagerSwim: row([0, 1, 2, 3].map((v) => [() => makeVillager(v), 'swim', {}, v * HALF_PI])),
  villagerTread: row([1, 2, 1, 2].map((v, i) => [() => makeVillager(v), 'tread', {}, i * HALF_PI])),
  villagerLie: row([1, 2, 0, 3].map((v, i) => [() => makeVillager(v), 'lie', {}, i * HALF_PI + 0.5])),
  villagers: row([0, 1, 2, 3, 0, 1, 2, 3].map((v, i) => [() => makeVillager(v), i < 4 ? 'idle' : 'panic', {}, i < 4 ? 0 : Math.PI])),
  helperIdle: turnaround(makeHelper, 'idle', {}, 2.4),
  helperRun: turnaround(makeHelper, 'run', {}, 2.4),
  helperSwim: turnaround(makeHelper, 'swim', {}, 2.4),
  helperPush: turnaround(makeHelper, 'push', {}, 2.4),
  helperAim: turnaround(makeHelper, 'aim', {}, 2.4),
  workers: row([1, 2, 3, 4, 1, 2, 3, 4].map((v, i) => [() => makeWorker(v), 'idle', {}, i < 4 ? 0 : Math.PI])),
  workersWork: row([1, 2, 3, 4, 1, 2, 3, 4].map((v, i) => [() => makeWorker(v), v < 3 ? 'chop' : 'mine', {}, i < 4 ? 0 : Math.PI])),
  workersSide: row([1, 2, 3, 4, 1, 2, 3, 4].map((v, i) => [() => makeWorker(v), v < 3 ? 'chop' : 'mine', {}, i < 4 ? HALF_PI : -HALF_PI])),
  workersScared: row([1, 2, 1, 2].map((v, i) => [() => makeWorker(v), i < 2 ? 'scared' : 'lie', {}, i * 0.8])),
  workersRun: row([1, 2, 3, 4].map((v, i) => [() => makeWorker(v), 'run', {}, i * HALF_PI])),
  soldierRed: single(() => makeSoldier('red'), 'run'),
  soldierBlue: single(() => makeSoldier('blue'), 'run'),
  soldiersIdle: row(['red', 'red', 'red', 'red', 'blue', 'blue', 'blue', 'blue'].map((c, i) => [() => makeSoldier(c), 'idle', {}, i * HALF_PI])),
  soldiersRun: row(['red', 'red', 'red', 'red', 'blue', 'blue', 'blue', 'blue'].map((c, i) => [() => makeSoldier(c), 'run', {}, i * HALF_PI])),
  soldiersFlash: row(['red', 'blue', 'blue', 'blue'].map((c, i) => [() => makeSoldier(c), 'run', { charge: true, flash: i ? 1 : 0.6 }, i * HALF_PI])),
  soldiersAttack: row(['red', 'red', 'red', 'red', 'blue', 'blue', 'blue', 'blue'].map((c, i) => [() => makeSoldier(c), 'attack', {}, i * HALF_PI])),
  ghost: row([0, 1, 2].map((i) => [makeGhost, 'rise', { opacity: 1 - i * 0.3 }, 0])),
  lineup: row(
    [
      [makeKing, 'idle'],
      [() => makeVillager(0), 'idle'],
      [() => makeVillager(1), 'idle'],
      [() => makeVillager(2), 'idle'],
      [() => makeVillager(3), 'idle'],
      [makeHelper, 'idle'],
      [() => makeWorker(3), 'idle'],
      [() => makeWorker(4), 'idle'],
      [() => makeSoldier('red'), 'idle'],
      [() => makeSoldier('blue'), 'idle'],
      [makeGhost, 'rise'],
    ],
    1.9
  ),
};
