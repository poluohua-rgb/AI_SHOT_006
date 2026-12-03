import * as THREE from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Inverted-hull toon outlines: every lit mesh gets a back-face child pushed out along smoothed
// normals by a constant number of screen pixels.

const shared = {
  uOutline: { value: 0.002 },
  uOrtho: { value: 0 },
};
const PX = 1.6;

function updateWidth(camera) {
  if (camera.isOrthographicCamera) {
    shared.uOrtho.value = 1;
    shared.uOutline.value = (PX * (camera.top - camera.bottom)) / camera.zoom / 720;
  } else {
    shared.uOrtho.value = 0;
    shared.uOutline.value = (PX * 2 * Math.tan((camera.fov * Math.PI) / 360)) / camera.zoom / 720;
  }
}

const matCache = new Map();
export function outlineMaterial(color = 0x2e211d, scale = 1, parent = null) {
  const key = `${color}|${scale}|${parent ? parent.uuid : ''}`;
  if (matCache.has(key)) return matCache.get(key);
  const m = new THREE.MeshBasicMaterial({ color, side: THREE.BackSide, transparent: true, depthWrite: true });
  m.userData.isOutline = true;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uOutline = shared.uOutline;
    sh.uniforms.uOrtho = shared.uOrtho;
    sh.uniforms.uScale = { value: scale };
    sh.vertexShader = sh.vertexShader
      .replace('void main() {', 'uniform float uOutline;\nuniform float uOrtho;\nuniform float uScale;\nvoid main() {')
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        vec3 oN = normal;
        #ifdef USE_INSTANCING
          oN = mat3(instanceMatrix) * oN;
        #endif
        vec3 vN = normalize(normalMatrix * oN);
        float k = uOrtho > 0.5 ? 1.0 : -mvPosition.z;
        mvPosition.xyz += vN * uOutline * uScale * k;
        gl_Position = projectionMatrix * mvPosition;`
      );
  };
  m.customProgramCacheKey = () => `outline${scale}`;
  matCache.set(key, m);
  return m;
}

const hullCache = new WeakMap();
/** Position-only copy of `geo` with normals averaged across hard edges, so the hull has no cracks. */
export function hullGeometry(geo) {
  if (hullCache.has(geo)) return hullCache.get(geo);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', geo.attributes.position.clone());
  if (geo.index) g.setIndex(geo.index.clone());
  const merged = mergeVertices(g, 1e-4);
  merged.computeVertexNormals();
  hullCache.set(geo, merged);
  return merged;
}

function wantsOutline(o) {
  if (!o.isMesh || o.userData.noOutline || o.userData.isHull) return false;
  const m = o.material;
  if (Array.isArray(m)) return m.every((x) => !x.isMeshBasicMaterial && !x.isShaderMaterial);
  if (!m || m.isMeshBasicMaterial || m.isShaderMaterial || m.isShadowMaterial || m.isPointsMaterial) return false;
  if (m.side === THREE.DoubleSide && !o.userData.outline) return false;
  if (m.transparent && m.opacity < 1 && !o.userData.outline) return false;
  return true;
}

/** Hull mesh for one (possibly instanced) mesh; follows its parent's opacity and instance count. */
export function makeHull(o, { color = 0x2e211d, scale = 1 } = {}) {
  const pm = Array.isArray(o.material) ? o.material[0] : o.material;
  const mat = outlineMaterial(color, scale, pm);
  const geo = hullGeometry(o.geometry);
  let h;
  if (o.isInstancedMesh) {
    h = new THREE.InstancedMesh(geo, mat, o.instanceMatrix.count);
    h.instanceMatrix = o.instanceMatrix;
    h.count = o.count;
  } else {
    h = new THREE.Mesh(geo, mat);
  }
  h.userData.isHull = true;
  h.castShadow = false;
  h.receiveShadow = false;
  h.frustumCulled = o.frustumCulled;
  h.renderOrder = o.renderOrder;
  h.raycast = () => {};
  h.onBeforeRender = (r, s, camera) => {
    updateWidth(camera);
    if (o.isInstancedMesh) h.count = o.count;
    mat.opacity = pm.opacity;
  };
  o.add(h);
  return h;
}

/**
 * Adds outlines to every eligible mesh under `root` (lit, opaque, single-sided, not already done).
 * Mark a mesh with userData.noOutline to skip it. Returns root.
 */
export function addOutlines(root, opts = {}) {
  const todo = [];
  root.traverse((o) => {
    if (wantsOutline(o) && !o.userData.hasHull) todo.push(o);
  });
  for (const o of todo) {
    o.userData.hasHull = true;
    makeHull(o, opts.tint ? { ...opts, color: tintColor(o, opts) } : opts);
  }
  return root;
}

const _hsl = {};
/**
 * Outline in a darkened, slightly richer hue of the part's own fill. opts.tint = { l: lightness factor,
 * s: saturation factor, mix: 0..1 toward that hue from opts.color }. Textured or vertex-coloured parts keep opts.color.
 */
function tintColor(o, { color = 0x2e211d, tint }) {
  const m = Array.isArray(o.material) ? o.material[0] : o.material;
  if (!m || !m.color || m.map || m.vertexColors) return color;
  m.color.getHSL(_hsl);
  const l = Math.min(_hsl.l * (tint.l ?? 0.4), tint.max ?? 1);
  const c = new THREE.Color().setHSL(_hsl.h, Math.min(tint.smax ?? 1, _hsl.s * (tint.s ?? 1.1)), l);
  return new THREE.Color(color).lerp(c, tint.mix ?? 1).getHex();
}
