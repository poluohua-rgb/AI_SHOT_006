import * as THREE from 'three';
import { clamp, lerp, mulberry32 } from '../core/util.js';

function softTexture(draw, size = 128) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function puffTexture() {
  return softTexture((g, s) => {
    const rng = mulberry32(3);
    const blob = (x, y, r, a) => {
      const rg = g.createRadialGradient(x, y, 0, x, y, r);
      rg.addColorStop(0, `rgba(255,255,255,${a})`);
      rg.addColorStop(0.55, `rgba(255,255,255,${a * 0.75})`);
      rg.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = rg;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
    };
    blob(s / 2, s / 2, s * 0.46, 0.7);
    for (let i = 0; i < 7; i++) {
      const a = rng() * Math.PI * 2;
      blob(s / 2 + Math.cos(a) * s * 0.2, s / 2 + Math.sin(a) * s * 0.18, s * (0.2 + rng() * 0.1), 0.35);
    }
  });
}

function sparkTexture() {
  return softTexture((g, s) => {
    g.translate(s / 2, s / 2);
    const rg = g.createRadialGradient(0, 0, 0, 0, 0, s / 2);
    rg.addColorStop(0, 'rgba(255,255,255,1)');
    rg.addColorStop(0.25, 'rgba(255,240,170,0.9)');
    rg.addColorStop(1, 'rgba(255,200,80,0)');
    g.fillStyle = rg;
    for (let i = 0; i < 4; i++) {
      g.rotate(Math.PI / 4);
      g.beginPath();
      g.ellipse(0, 0, s * 0.48, s * 0.06, 0, 0, Math.PI * 2);
      g.fill();
    }
    g.beginPath();
    g.arc(0, 0, s * 0.16, 0, Math.PI * 2);
    g.fill();
  }, 64);
}

// Dust bursts in castle-centred world coordinates: [frame, x, z, spread, count, size, life]
const BURSTS = [
  [1453, 0.4, 4.4, 0.7, 3, 0.7, 6],
  [1454, -1.6, 3.4, 1.3, 6, 1.3, 11], [1454, 1.4, 3.3, 1.2, 5, 1.2, 10], [1454, -3.0, 2.6, 1.0, 5, 1.5, 12], [1454, 3.0, 2.4, 1.0, 4, 1.3, 11],
  [1456, -3.9, 1.6, 0.9, 5, 1.7, 12], [1457, 3.6, 1.5, 0.8, 4, 1.5, 9], [1459, 3.6, 1.6, 0.7, 3, 1.2, 8], [1460, -3.8, 1.8, 0.9, 5, 1.7, 9],
  [1462, -3.9, 1.8, 0.8, 4, 1.4, 8],
  [1478, -2.4, 3.0, 0.8, 5, 1.4, 10], [1478, 2.1, 3.0, 0.8, 5, 1.4, 10], [1479, -3.8, 2.2, 1.1, 6, 1.9, 13], [1479, 3.6, 2.2, 1.1, 6, 1.9, 13],
  [1481, -0.4, 3.2, 1.0, 4, 1.2, 8], [1482, -4.2, 2.0, 1.2, 5, 1.9, 12], [1482, 4.0, 2.0, 1.2, 5, 1.9, 12],   [1484, -2.6, 3.0, 1.0, 4, 1.4, 9],
  [1484, 2.4, 3.0, 1.0, 4, 1.4, 9],
  [1485, -1.2, 2.6, 1.6, 7, 2.2, 14], [1485, 1.6, 2.6, 1.6, 7, 2.2, 14],
  [1500, 1.0, 4.0, 0.6, 3, 0.8, 6], [1502, -2.8, 2.8, 1.0, 5, 1.5, 11], [1502, 2.8, 2.8, 1.0, 5, 1.5, 11], [1503, -4.2, 2.0, 1.3, 6, 2.0, 13],
  [1503, 4.2, 2.0, 1.3, 6, 2.0, 13], [1505, -3.4, 2.6, 1.2, 5, 1.8, 11], [1505, 3.6, 2.6, 1.2, 5, 1.8, 11], [1507, -4.4, 1.8, 1.2, 4, 1.8, 10],
  [1507, 4.4, 1.8, 1.2, 4, 1.8, 10],
];

const HITS = [1453, 1468, 1476, 1500];

export function buildFx() {
  const group = new THREE.Group();
  const puffMap = puffTexture();
  const rng = mulberry32(9001);
  const puffs = [];
  for (const [f0, x, z, spread, count, size, life] of BURSTS) {
    for (let i = 0; i < count; i++) {
      const shade = 0.9 + rng() * 0.1;
      const mat = new THREE.SpriteMaterial({ map: puffMap, color: new THREE.Color('#b3a6a0').multiplyScalar(shade), transparent: true, depthWrite: false, opacity: 0 });
      const sp = new THREE.Sprite(mat);
      sp.visible = false;
      sp.renderOrder = 8;
      group.add(sp);
      const px = x + (rng() * 2 - 1) * spread;
      const pz = z + (rng() * 2 - 1) * spread * 0.5;
      const out = Math.sign(px + 0.3) || 1;
      puffs.push({
        sp,
        f0: f0 + rng() * 1.2,
        life: life * (0.8 + rng() * 0.5),
        x: px,
        z: pz,
        y: 0.25 + rng() * 0.4,
        vx: out * (0.05 + rng() * 0.09),
        vy: 0.03 + rng() * 0.05,
        size: size * (0.75 + rng() * 0.5),
        rot: rng() * 6.28,
        spin: (rng() - 0.5) * 0.06,
      });
    }
  }

  const sparkMap = sparkTexture();
  const sparks = [];
  for (let i = 0; i < 9; i++) {
    const mat = new THREE.SpriteMaterial({ map: sparkMap, color: '#fff2b0', transparent: true, depthWrite: false, depthTest: false, blending: THREE.AdditiveBlending });
    const sp = new THREE.Sprite(mat);
    sp.visible = false;
    sp.renderOrder = 9;
    group.add(sp);
    const a = (i / 9) * Math.PI * 2 + rng();
    sparks.push({ sp, dx: Math.cos(a), dy: 0.35 + Math.abs(Math.sin(a)) * 0.9, s: 0.5 + rng() * 0.6 });
  }

  /** hit = world position of the hammer head (only read on impact frames). */
  function update(frame, hit) {
    for (const p of puffs) {
      const age = frame - p.f0;
      if (age < 0 || age > p.life) {
        p.sp.visible = false;
        continue;
      }
      const k = age / p.life;
      const grow = 1 - (1 - k) ** 2;
      p.sp.visible = true;
      p.sp.position.set(p.x + p.vx * age * (1 - k * 0.4), p.y + p.vy * age + grow * p.size * 0.25, p.z);
      const s = p.size * lerp(0.8, 2.2, grow);
      p.sp.scale.set(s * 1.25, s, 1);
      p.sp.material.rotation = p.rot + p.spin * age;
      p.sp.material.opacity = 0.74 * clamp(age / 1.2) * (1 - k) ** 1.1;
    }
    let hitAge = -1;
    for (const h of HITS) if (frame >= h - 0.01 && frame < h + 2.5) hitAge = frame - h;
    for (const s of sparks) {
      if (hitAge < 0) {
        s.sp.visible = false;
        continue;
      }
      const k = hitAge / 2.5;
      s.sp.visible = true;
      s.sp.position.set(hit.x + s.dx * (0.15 + hitAge * 0.32) * s.s, 0.12 + s.dy * (0.1 + hitAge * 0.22) * s.s, hit.z + 0.3);
      const sc = s.s * lerp(0.55, 0.25, k);
      s.sp.scale.set(sc, sc, 1);
      s.sp.material.opacity = 1 - k * 0.8;
    }
  }

  return { group, update };
}
