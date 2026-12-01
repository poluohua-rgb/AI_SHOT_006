import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { mulberry32 } from '../core/util.js';

// Fence post: a lathe with a rounded top, painted from one canvas atlas per band colour.
// Atlas: lower half = side (u wraps around the post, v follows height), upper half = end grain
// (planar top-down mapping), so grain, band and growth rings all come from the texture.

export const POST_R = 0.262;
export const POST_TOP = 1.28;
export const BAND = [-0.03, 0.34];
export const BROKEN_TOP = 0.7;
const Y0 = -0.5;
const BEVEL = 0.085;
const SIDE_V = 0.5;

const atlases = new Map();

function sideToV(y) {
  return ((y - Y0) / (POST_TOP - Y0)) * SIDE_V * 0.98;
}

function paintAtlas(band) {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = S;
  c.height = S * 2;
  const g = c.getContext('2d');
  const rnd = mulberry32(band === 'red' ? 7 : 3);

  // side grain (canvas y grows down, texture v grows up: side occupies the bottom half)
  const top = S;
  g.fillStyle = '#c48c6c';
  g.fillRect(0, top, S, S);
  for (let i = 0; i < 140; i++) {
    const x = rnd() * S;
    const w = 1 + rnd() * 4;
    const dark = rnd() < 0.6;
    g.strokeStyle = dark ? `rgba(110,66,46,${0.08 + rnd() * 0.16})` : `rgba(226,180,150,${0.08 + rnd() * 0.14})`;
    g.lineWidth = w;
    g.beginPath();
    let xx = x;
    g.moveTo(xx, top);
    for (let y = top; y <= top + S; y += 16) {
      xx += (rnd() - 0.5) * 3;
      g.lineTo(xx, y);
    }
    g.stroke();
  }
  for (let i = 0; i < 5; i++) {
    const x = rnd() * S;
    const y = top + S * (0.25 + rnd() * 0.5);
    g.fillStyle = 'rgba(105,62,44,0.35)';
    g.beginPath();
    g.ellipse(x, y, 4 + rnd() * 3, 9 + rnd() * 6, 0, 0, Math.PI * 2);
    g.fill();
  }
  // band
  const vy = (y) => top + S - (sideToV(y) / SIDE_V) * S;
  const b0 = vy(BAND[1]);
  const b1 = vy(BAND[0]);
  const bandCol = band === 'red' ? ['#e23c34', '#a81d1c', '#f36a5c'] : ['#1f6fe0', '#0f47b0', '#4a92f2'];
  g.fillStyle = bandCol[0];
  g.fillRect(0, b0, S, b1 - b0);
  g.fillStyle = bandCol[1];
  g.fillRect(0, b0, S, 3);
  g.fillRect(0, b1 - 3, S, 3);
  g.fillStyle = bandCol[2];
  g.fillRect(0, b0 + 3, S, 3);
  for (let i = 0; i < 60; i++) {
    g.fillStyle = `rgba(255,255,255,${rnd() * 0.06})`;
    g.fillRect(rnd() * S, b0 + 6, 2 + rnd() * 8, b1 - b0 - 9);
  }
  // below the band (under water): darker wet wood
  g.fillStyle = 'rgba(70,50,60,0.45)';
  g.fillRect(0, b1, S, top + S - b1);

  // end grain: pale cream disc with soft grey growth rings
  const cx = S / 2;
  const cy = S / 2;
  const rad = S / 2;
  g.fillStyle = '#bda99a';
  g.fillRect(0, 0, S, S);
  const rg = g.createRadialGradient(cx, cy, rad * 0.1, cx, cy, rad);
  rg.addColorStop(0, 'rgba(200,186,174,1)');
  rg.addColorStop(0.75, 'rgba(192,171,157,1)');
  rg.addColorStop(1, 'rgba(171,136,117,1)');
  g.fillStyle = rg;
  g.fillRect(0, 0, S, S);
  const rings = [0.12, 0.27, 0.42, 0.58, 0.72];
  for (const r of rings) {
    g.strokeStyle = `rgba(136,120,120,${0.42 + rnd() * 0.15})`;
    g.lineWidth = 7 + rnd() * 4;
    g.beginPath();
    for (let a = 0; a <= 48; a++) {
      const t = (a / 48) * Math.PI * 2;
      const rr = r * rad * 0.88 * (1 + 0.05 * Math.sin(t * 3 + r * 9) + 0.03 * Math.sin(t * 5 + r * 4));
      const x = cx + 6 + Math.cos(t) * rr;
      const y = cy - 4 + Math.sin(t) * rr;
      if (a) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }
  g.fillStyle = 'rgba(160,130,125,0.6)';
  g.beginPath();
  g.arc(cx + 6, cy - 4, 6, 0, Math.PI * 2);
  g.fill();

  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

export function postAtlas(band = 'blue') {
  if (!atlases.has(band)) atlases.set(band, paintAtlas(band));
  return atlases.get(band);
}

/** Lathe profile [r, y] from the buried foot to the domed top. */
function profile(top) {
  const pts = [
    [POST_R, Y0],
    [POST_R, BAND[0]],
    [POST_R * 1.03, BAND[0] + 0.02],
    [POST_R * 1.03, BAND[1] - 0.02],
    [POST_R, BAND[1]],
  ];
  const ys = top - BEVEL;
  for (let y = BAND[1] + 0.2; y < ys; y += 0.2) pts.push([POST_R, y]);
  pts.push([POST_R, ys]);
  for (let i = 1; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    pts.push([POST_R - BEVEL + Math.cos(a) * BEVEL, ys + Math.sin(a) * BEVEL]);
  }
  pts.push([POST_R * 0.55, top + 0.004]);
  pts.push([0, top + 0.008]);
  return pts;
}

function latheWithUv(pts, capFrom, seg = 16) {
  const geo = new THREE.LatheGeometry(
    pts.map(([r, y]) => new THREE.Vector2(r, y)),
    seg
  );
  const pos = geo.attributes.position;
  const uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);
    if (y > capFrom + 1e-4) {
      uv.setXY(i, 0.5 + (x / POST_R) * 0.25, 0.75 - (z / POST_R) * 0.25);
    } else {
      uv.setY(i, sideToV(y));
    }
  }
  geo.computeVertexNormals();
  return geo;
}

export function postGeometry() {
  return latheWithUv(profile(POST_TOP), POST_TOP - BEVEL * 0.6);
}

/** Snapped post: short stump with a jagged splintered top. */
export function brokenPostGeometry() {
  const pts = profile(BROKEN_TOP).filter(([, y]) => y < BROKEN_TOP - 0.02);
  pts.push([POST_R, BROKEN_TOP], [POST_R * 0.9, BROKEN_TOP + 0.01], [0, BROKEN_TOP + 0.01]);
  const parts = [latheWithUv(pts, BROKEN_TOP + 0.005)];
  const spikes = [
    [0.1, 0.02, 0.4, 0.2],
    [-0.12, 0.08, 0.3, -0.25],
    [0.02, -0.13, 0.46, 0.1],
    [-0.05, 0.14, 0.26, 0.3],
    [0.15, -0.08, 0.22, -0.2],
    [-0.15, -0.06, 0.34, -0.15],
  ];
  for (const [x, z, h, lean] of spikes) {
    const g = new THREE.ConeGeometry(0.09, h, 4);
    g.translate(0, h / 2, 0);
    g.rotateZ(lean);
    g.translate(x, BROKEN_TOP - 0.04, z);
    const uv = g.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.3, 0.75 + uv.getY(i) * 0.2);
    parts.push(g.toNonIndexed());
  }
  return mergeGeometries(parts.map((p) => (p.index ? p.toNonIndexed() : p)));
}

export function postMaterial(band = 'blue') {
  return new THREE.MeshLambertMaterial({ map: postAtlas(band) });
}

let shadeMat = null;
/**
 * Deep-blue patch on the water around each submerged post foot, sharing the posts' instance
 * matrices. Sits between the water (y 0) and the sand (y 0.02), so it only shows over water.
 */
export function addContactShade(posts) {
  if (!shadeMat) {
    const S = 128;
    const c = document.createElement('canvas');
    c.width = c.height = S;
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    gr.addColorStop(0, 'rgba(20,80,190,0.8)');
    gr.addColorStop(0.35, 'rgba(25,95,200,0.55)');
    gr.addColorStop(1, 'rgba(40,120,210,0)');
    g.fillStyle = gr;
    g.fillRect(0, 0, S, S);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    shadeMat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  }
  const geo = new THREE.PlaneGeometry(1.7, 1.7);
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.012, 0);
  const m = new THREE.InstancedMesh(geo, shadeMat, posts.instanceMatrix.count);
  m.instanceMatrix = posts.instanceMatrix;
  m.frustumCulled = false;
  m.renderOrder = 0;
  m.userData.noOutline = true;
  m.onBeforeRender = () => {
    m.count = posts.count;
  };
  return m;
}
