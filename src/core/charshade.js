import * as THREE from 'three';

// Volumetric character shading on top of the Lambert rig: a soft key-light form gradient, occlusion on
// down-facing surfaces (under chins, arms and hems), a lit-side rim and an optional specular glint for metal.
// The reference characters read as soft-lit plastic figures rather than flat cel fills (character crops
// f=480, 975, 1065, 1224, 1570).

// The key direction follows the scene's shadow-casting sun each frame (day rig, dusk swing, end-card sun).
const sunW = { value: new THREE.Vector3(-9, 22, 7).normalize() };
const sceneSun = new WeakMap();
function findSun(scene) {
  let s = sceneSun.get(scene);
  if (s === undefined || (s && s.parent === null)) {
    s = null;
    scene.traverse((o) => {
      if (!s && o.isDirectionalLight && o.castShadow) s = o;
    });
    sceneSun.set(scene, s);
  }
  return s;
}
function followSun(renderer, scene) {
  const s = findSun(scene);
  if (s) sunW.value.subVectors(s.position, s.target.position).normalize();
}

export const SHADE = {
  /** form gradient: brightness at the terminator side relative to the lit side */
  shadow: 0.7,
  /** brightness of fully down-facing surfaces */
  ao: 0.74,
  rim: 0.22,
  spec: 0,
  gloss: 28,
  /** colour the terminator side is multiplied toward (skin shades warm, not grey) */
  warm: [1, 1, 1],
};

/** Skin: softer, warm-shadowed form with a broad soft sheen (ref faces f=160, 945, 1530). */
export const SKIN = { shadow: 0.92, ao: 0.92, warm: [1, 0.9, 0.86], rim: 0.3, spec: 0.07, gloss: 8 };

const FRAG_HEAD = `uniform vec3 uSunW;
uniform float uFormK;
uniform float uAOK;
uniform float uRimK;
uniform float uSpecK;
uniform float uGlossK;
uniform vec3 uWarm;
void main() {`;

const FRAG_LIGHT = `vec3 csSun = normalize((viewMatrix * vec4(uSunW, 0.0)).xyz);
	vec3 csView = normalize(vViewPosition);
	vec3 csNW = normalize((vec4(normal, 0.0) * viewMatrix).xyz);
	float csNdl = dot(normal, csSun);
	float csForm = mix(uFormK, 1.0, smoothstep(-0.45, 0.85, csNdl));
	float csAO = mix(uAOK, 1.0, smoothstep(-0.8, 0.3, csNW.y));
	vec3 csTint = mix(uWarm, vec3(1.0), smoothstep(-0.45, 0.85, csNdl));
	vec3 outgoingLight = (reflectedLight.directDiffuse + reflectedLight.indirectDiffuse) * csForm * csAO * csTint + totalEmissiveRadiance;
	float csFr = pow(1.0 - clamp(dot(normal, csView), 0.0, 1.0), 3.0);
	outgoingLight += diffuseColor.rgb * csFr * uRimK * smoothstep(-0.2, 0.6, csNdl);
	outgoingLight += vec3(pow(max(dot(normal, normalize(csSun + csView)), 0.0), uGlossK) * uSpecK);`;

const LIGHT_LINE = 'vec3 outgoingLight = reflectedLight.directDiffuse + reflectedLight.indirectDiffuse + totalEmissiveRadiance;';

function patch(m, o) {
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uSunW = sunW;
    sh.uniforms.uFormK = { value: o.shadow };
    sh.uniforms.uAOK = { value: o.ao };
    sh.uniforms.uRimK = { value: o.rim };
    sh.uniforms.uSpecK = { value: o.spec };
    sh.uniforms.uGlossK = { value: o.gloss };
    sh.uniforms.uWarm = { value: new THREE.Vector3(...o.warm) };
    sh.fragmentShader = sh.fragmentShader.replace('void main() {', FRAG_HEAD).replace(LIGHT_LINE, FRAG_LIGHT);
  };
  m.customProgramCacheKey = () => 'charshade';
  m.userData.charShade = true;
  m.needsUpdate = true;
  return m;
}

const clones = new Map();
/**
 * Gives every lit mesh under `root` the character shading. Shared materials are swapped for cached shaded
 * copies; materials listed in root.userData.materials (owned and animated by the model) are patched in place.
 * opts.metal(material) -> true gives that part a specular glint; opts.skin(material) -> true gives it SKIN
 * (overridable with opts.skinShade); opts overrides SHADE per character.
 */
export function characterShading(root, opts = {}) {
  const own = new Set(root.userData.materials || []);
  const base = { ...SHADE, ...opts };
  const metal = opts.metal || (() => false);
  const skin = opts.skin || (() => false);
  const skinTune = { ...base, ...SKIN, ...opts.skinShade };
  const tune = (m) => (metal(m) ? { ...base, spec: opts.metalSpec ?? 0.32, gloss: opts.metalGloss ?? 30 } : skin(m) ? skinTune : base);
  root.traverse((ob) => {
    if (!ob.isMesh || ob.userData.isHull) return;
    const m = ob.material;
    if (!m || Array.isArray(m) || !m.isMeshLambertMaterial || m.userData.charShade) return;
    const o = tune(m);
    if (!ob.userData.followsSun) {
      const prev = ob.onBeforeRender;
      ob.onBeforeRender = function (renderer, scene, ...rest) {
        followSun(renderer, scene);
        prev.call(this, renderer, scene, ...rest);
      };
      ob.userData.followsSun = true;
    }
    if (own.has(m)) {
      patch(m, o);
      return;
    }
    const key = `${m.uuid}|${o.shadow}|${o.ao}|${o.rim}|${o.spec}|${o.gloss}|${o.warm}`;
    let c = clones.get(key);
    if (!c) {
      c = patch(m.clone(), o);
      clones.set(key, c);
    }
    ob.material = c;
  });
  return root;
}
