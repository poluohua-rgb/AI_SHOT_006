import * as THREE from 'three';
import { POSTS, HUB_SLOTS, hubsAt } from './layout.js';
import { clamp, easeOutBack } from '../core/util.js';
import { postGeometry, brokenPostGeometry, postMaterial, addContactShade } from '../models/post.js';
import { makeHull } from '../core/outline.js';

const MAX = 1100;

export function createFence() {
  const group = new THREE.Group();
  const blue = postMaterial('blue');
  const kinds = [
    new THREE.InstancedMesh(postGeometry(), blue, MAX),
    new THREE.InstancedMesh(postGeometry(), postMaterial('red'), 260),
    new THREE.InstancedMesh(brokenPostGeometry(), blue, 60),
  ];
  for (const m of kinds) {
    m.castShadow = true;
    m.receiveShadow = true;
    m.frustumCulled = false;
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.setColorAt(0, new THREE.Color(1, 1, 1));
    makeHull(m, { color: 0x3a1c12, scale: 1.2 });
    group.add(m);
    group.add(addContactShade(m));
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
        const pulse = 0.35 + 0.15 * Math.sin((f - p.hl[0]) * 1.4);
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

  /** Posts whose tops just came off, so the bite can throw chips after the red flash ends. */
  function bitten(f) {
    return POSTS.filter((p) => p.broken < 4000 && f >= p.broken - 1 && f < p.broken + 14);
  }

  return { group, update, highlighted, bitten };
}
