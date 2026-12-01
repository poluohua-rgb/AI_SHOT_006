import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { POSTS, HUB_SLOTS, hubsAt } from './layout.js';
import { clamp, easeOutBack } from '../core/util.js';

const R = 0.262;
const HEIGHT = 1.5;

function colored(geo, hex) {
  const c = new THREE.Color(hex);
  const n = geo.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    a[i * 3] = c.r;
    a[i * 3 + 1] = c.g;
    a[i * 3 + 2] = c.b;
  }
  geo.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return geo.index ? geo.toNonIndexed() : geo;
}

function tube(r0, r1, y0, y1, hex, seg = 14) {
  const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, seg, 1, true);
  g.translate(0, (y0 + y1) / 2, 0);
  return colored(g, hex);
}
function disc(r, y, hex, seg = 14) {
  const g = new THREE.CircleGeometry(r, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return colored(g, hex);
}
function ringGeo(r0, r1, y, hex, seg = 14) {
  const g = new THREE.RingGeometry(r0, r1, seg);
  g.rotateX(-Math.PI / 2);
  g.translate(0, y, 0);
  return colored(g, hex);
}

const WOOD = 0xc08a66;
const WOOD_LOW = 0xa9775a;
const CAP = 0xe8c7a8;
const CAP_RING = 0xd2a888;

function postGeometry(bandHex) {
  return mergeGeometries([
    tube(R, R, -0.5, 0.26, WOOD_LOW),
    tube(R * 1.035, R * 1.035, 0.26, 0.62, bandHex),
    tube(R, R, 0.62, HEIGHT - 0.06, WOOD),
    tube(R, R * 0.9, HEIGHT - 0.06, HEIGHT, 0xd3a27f),
    disc(R * 0.9, HEIGHT, CAP),
    ringGeo(R * 0.28, R * 0.4, HEIGHT + 0.002, CAP_RING),
    ringGeo(R * 0.6, R * 0.7, HEIGHT + 0.002, CAP_RING),
  ]);
}

function brokenGeometry(bandHex) {
  const parts = [
    tube(R, R, -0.5, 0.26, WOOD_LOW),
    tube(R * 1.035, R * 1.035, 0.26, 0.62, bandHex),
    tube(R, R, 0.62, 0.8, WOOD),
    disc(R, 0.8, 0xb98463),
  ];
  // splinters
  const spikes = [
    [0.1, 0.02, 0.55, 0.2],
    [-0.12, 0.08, 0.42, -0.25],
    [0.02, -0.13, 0.62, 0.1],
    [-0.05, 0.14, 0.36, 0.3],
    [0.15, -0.08, 0.3, -0.2],
  ];
  for (const [x, z, h, lean] of spikes) {
    const g = new THREE.ConeGeometry(0.085, h, 5);
    g.translate(0, h / 2, 0);
    g.rotateZ(lean);
    g.translate(x, 0.78, z);
    parts.push(colored(g, 0xdcb694));
  }
  return mergeGeometries(parts);
}

const MAX = 1100;

export function createFence() {
  const group = new THREE.Group();
  const material = new THREE.MeshLambertMaterial({ vertexColors: true });
  const BLUE = 0x2a6fd6;
  const RED = 0xd8342e;
  const kinds = [
    new THREE.InstancedMesh(postGeometry(BLUE), material, MAX),
    new THREE.InstancedMesh(postGeometry(RED), material, 260),
    new THREE.InstancedMesh(brokenGeometry(BLUE), material, 60),
  ];
  for (const m of kinds) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    group.add(m);
  }

  // Soft glow used while a new log bundle is being conjured out of planks.
  const glowMat = new THREE.MeshBasicMaterial({ color: 0xfff6c8, transparent: true, opacity: 0, depthWrite: false });
  const glows = [0, 1].map(() => {
    const g = new THREE.Mesh(new THREE.SphereGeometry(1.75, 20, 12), glowMat.clone());
    g.visible = false;
    group.add(g);
    return g;
  });

  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const pos = new THREE.Vector3();
  const scl = new THREE.Vector3();
  const col = new THREE.Color();
  const white = new THREE.Color(1, 1, 1);
  const hot = new THREE.Color(2.3, 0.42, 0.42);

  function update(f) {
    const n = [0, 0, 0];
    const put = (kind, x, z, sy, s, tint, yaw = 0, y = 0) => {
      const i = n[kind]++;
      pos.set(x, y, z);
      q.setFromAxisAngle(THREE.Object3D.DEFAULT_UP, yaw);
      scl.set(s, sy, s);
      m4.compose(pos, q, scl);
      kinds[kind].setMatrixAt(i, m4);
      kinds[kind].setColorAt(i, tint);
    };
    for (let i = 0; i < POSTS.length; i++) {
      const p = POSTS[i];
      if (f < p.on || f >= p.off) continue;
      const grow = p.on < 0 ? 1 : clamp((f - p.on) / 5, 0, 1);
      const sy = grow >= 1 ? 1 : easeOutBack(grow);
      let tint = white;
      if (p.hl && f >= p.hl[0] && f < p.hl[1]) {
        const pulse = 0.72 + 0.28 * Math.sin((f - p.hl[0]) * 1.4);
        tint = col.copy(white).lerp(hot, pulse);
      }
      if (f >= p.broken) put(2, p.x, p.z, 1, 1, white, i * 2.4);
      else put(p.band, p.x, p.z, sy, 1, tint, i * 1.7);
    }
    let gi = 0;
    for (const h of hubsAt(f)) {
      for (let k = 0; k < h.count; k++) {
        const s = HUB_SLOTS[k];
        const pop = clamp(h.grow * 1.6 - (k / 19) * 0.6, 0, 1);
        if (pop <= 0) continue;
        put(0, h.x + s[0], h.z + s[1], easeOutBack(pop) * 1.04, 0.96, white, k * 1.3);
      }
      if (h.glow > 0 && gi < glows.length) {
        const g = glows[gi++];
        g.visible = true;
        g.position.set(h.x, 0.9, h.z);
        g.material.opacity = 0.75 * h.glow;
        g.scale.setScalar(0.75 + 0.35 * h.glow);
      }
    }
    for (; gi < glows.length; gi++) glows[gi].visible = false;
    kinds.forEach((m, k) => {
      m.count = n[k];
      m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    });
  }

  /** Posts currently highlighted in red (about to be bitten), for the outline overlay. */
  function highlighted(f) {
    return POSTS.filter((p) => p.hl && f >= p.hl[0] && f < p.hl[1]);
  }

  return { group, update, highlighted };
}
