import * as THREE from 'three';

const cache = new Map();

/**
 * Shared soft-shaded material. Same colour + options returns the same instance,
 * so do not mutate the result; pass { unique: true } for a private copy
 * (needed when a model fades, flashes or recolours).
 */
export function mat(color, opts = {}) {
  const { unique = false, ...rest } = opts;
  const key = unique ? null : `${new THREE.Color(color).getHexString()}|${JSON.stringify(rest)}`;
  if (key && cache.has(key)) return cache.get(key);
  const m = new THREE.MeshLambertMaterial({ color, ...rest });
  if (key) cache.set(key, m);
  return m;
}

/** Unlit material (icons on the ground, glows, flat decals). */
export function flat(color, opts = {}) {
  return new THREE.MeshBasicMaterial({ color, ...opts });
}

/** Mesh helper: geometry + colour (or material), with shadows on. */
export function mesh(geo, colorOrMat, opts = {}) {
  const m = colorOrMat && colorOrMat.isMaterial ? colorOrMat : mat(colorOrMat);
  const o = new THREE.Mesh(geo, m);
  o.castShadow = opts.cast !== false;
  o.receiveShadow = opts.receive !== false;
  if (opts.pos) o.position.set(...opts.pos);
  if (opts.rot) o.rotation.set(...opts.rot);
  if (opts.scale) {
    if (Array.isArray(opts.scale)) o.scale.set(...opts.scale);
    else o.scale.setScalar(opts.scale);
  }
  if (opts.name) o.name = opts.name;
  return o;
}

export const box = (w, h, d, c, opts) => mesh(new THREE.BoxGeometry(w, h, d), c, opts);
export const cyl = (rt, rb, h, c, opts = {}) =>
  mesh(new THREE.CylinderGeometry(rt, rb, h, opts.seg || 16, 1, !!opts.open), c, opts);
export const sphere = (r, c, opts = {}) =>
  mesh(new THREE.SphereGeometry(r, opts.seg || 20, opts.segH || 14), c, opts);
export const cone = (r, h, c, opts = {}) => mesh(new THREE.ConeGeometry(r, h, opts.seg || 16), c, opts);

/**
 * Standard lighting rig used by every scene so models look the same everywhere.
 * Returns { sun, hemi, ambient, setShadowTarget(x, z, radius) }.
 */
export function addLights(scene, { shadowSize = 2048 } = {}) {
  const hemi = new THREE.HemisphereLight(0xffffff, 0xb9a48c, 1.55);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xffffff, 0.55);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff4e0, 1.75);
  sun.position.set(-9, 22, 7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(shadowSize, shadowSize);
  sun.shadow.bias = -0.0006;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 4;
  scene.add(sun);
  scene.add(sun.target);
  const dir = new THREE.Vector3(-9, 22, 7).normalize();
  function setShadowTarget(x, z, radius = 22) {
    sun.target.position.set(x, 0, z);
    sun.position.set(x + dir.x * 60, dir.y * 60, z + dir.z * 60);
    const c = sun.shadow.camera;
    c.left = -radius;
    c.right = radius;
    c.top = radius;
    c.bottom = -radius;
    c.near = 1;
    c.far = 140;
    c.updateProjectionMatrix();
  }
  setShadowTarget(0, 0);
  return { sun, hemi, ambient, setShadowTarget };
}
