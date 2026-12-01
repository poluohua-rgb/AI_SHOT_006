import * as THREE from 'three';
import { SAND } from './layout.js';
import { clamp, mulberry32 } from '../core/util.js';

export const SAND_COLOR = 0xe6a76e;
const MOTTLE_SPAN = 26;

/** Tileable soft blotches (world-space, MOTTLE_SPAN units per tile) multiplied over the sand colour. */
function mottleTexture() {
  const S = 512;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d');
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, S, S);
  const rnd = mulberry32(19);
  for (let i = 0; i < 70; i++) {
    const x = rnd() * S;
    const y = rnd() * S;
    const r = 25 + rnd() * 70;
    const dark = rnd() < 0.6;
    for (const ox of [-S, 0, S]) {
      for (const oy of [-S, 0, S]) {
        const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
        gr.addColorStop(0, dark ? 'rgba(150,120,120,0.10)' : 'rgba(255,255,255,0.06)');
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = gr;
        g.fillRect(x + ox - r, y + oy - r, 2 * r, 2 * r);
      }
    }
  }
  for (let i = 0; i < 2500; i++) {
    g.fillStyle = rnd() < 0.5 ? 'rgba(120,90,80,0.05)' : 'rgba(255,255,255,0.05)';
    g.fillRect(rnd() * S, rnd() * S, 2, 2);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(1 / MOTTLE_SPAN, 1 / MOTTLE_SPAN);
  return t;
}

/** Far sand turns darker and bluer (ref top-of-frame sand vs ours: about -20, -15, +15). Tint is linear-space, keyed on depth / look-at distance. */
const hazeUniforms = { uDist: { value: 30 }, uHaze: { value: new THREE.Vector3(0.81, 0.81, 1.33) }, uHazeRange: { value: new THREE.Vector2(0.98, 1.18) }, uHazeK: { value: 1 }, uSandTint: { value: new THREE.Vector3(1, 1, 1) } };
function addDepthHaze(material) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, hazeUniforms);
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nvarying float vSandDepth;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvSandDepth = -mvPosition.z;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vSandDepth;\nuniform float uDist;\nuniform vec3 uHaze;\nuniform vec2 uHazeRange;\nuniform float uHazeK;\nuniform vec3 uSandTint;')
      .replace('#include <opaque_fragment>', 'outgoingLight *= uSandTint * mix(vec3(1.0), uHaze, uHazeK * smoothstep(uHazeRange.x, uHazeRange.y, vSandDepth / uDist));\n#include <opaque_fragment>');
  };
  return material;
}

export function createSand() {
  const group = new THREE.Group();
  const mottle = mottleTexture();
  const items = SAND.map((region, i) => {
    const shape = new THREE.Shape(region.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const base = new THREE.Mesh(geo, addDepthHaze(new THREE.MeshBasicMaterial({ color: SAND_COLOR, map: mottle, transparent: true })));
    base.position.y = 0.02 + i * 0.0012;
    base.renderOrder = 1;
    group.add(base);
    return { region, base };
  });

  function update(f, dist) {
    if (dist) hazeUniforms.uDist.value = dist;
    // the far sand already matches the reference in the f=900-1150 shots
    hazeUniforms.uHazeK.value = 1 - clamp((f - 880) / 20, 0, 1) + clamp((f - 1150) / 20, 0, 1);
    // sand is a touch darker in the reference's late wide shots (ours +6..+11 on all channels from f=1260)
    const k = clamp((f - 1250) / 15, 0, 1);
    hazeUniforms.uSandTint.value.set(1 - 0.08 * k, 1 - 0.08 * k, 1 - 0.07 * k);
    for (const it of items) {
      const a = it.region.on < 0 ? 1 : clamp((f - it.region.on) / 5, 0, 1);
      it.base.visible = a > 0;
      it.base.material.opacity = a;
      it.base.material.transparent = a < 1;
      it.base.material.depthWrite = true;
    }
  }
  return { group, update };
}
