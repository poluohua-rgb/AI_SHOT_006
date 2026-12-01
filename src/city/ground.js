import * as THREE from 'three';

const MAX_LOBES = 4;
const MAX_DISCS = 3;
const MAX_SKIRTS = 16;
const MAX_SPOKES = 6;

const GLSL = /* glsl */ `
uniform float uTime;
uniform vec3 uWater;
uniform vec3 uWaterHi;
uniform vec3 uSand;
uniform vec3 uSandRim;
uniform vec3 uSkirt;
uniform vec3 uRoad;
uniform vec3 uBlobCol;
uniform vec3 uLobes[${MAX_LOBES}];
uniform float uLobeOn;
uniform vec3 uMain;
uniform vec3 uDiscs[${MAX_DISCS}];
uniform vec4 uCorridor;
uniform float uCorridorW;
uniform vec3 uSkirts[${MAX_SKIRTS}];
uniform float uSoft;
uniform float uRimW;
uniform float uWobble;
uniform float uStreak;
uniform float uMottle;
uniform vec2 uRoadC;
uniform vec2 uRoadR;
uniform float uRoadW;
uniform vec3 uRing1;
uniform vec3 uRing2;
uniform vec4 uSpokes[${MAX_SPOKES}];
uniform float uSpokeP;
uniform vec4 uBlob;
uniform float uNightGlow;
uniform float uGlowR;
uniform vec3 uHazeCol;
uniform vec2 uHazeD;
uniform float uHaze;

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x), mix(h21(i + vec2(0.0, 1.0)), h21(i + vec2(1.0, 1.0)), f.x), f.y);
}
float sdSeg(vec2 p, vec2 a, vec2 b) {
  vec2 pa = p - a;
  vec2 ba = b - a;
  float h = clamp(dot(pa, ba) / max(dot(ba, ba), 1e-4), 0.0, 1.0);
  return length(pa - ba * h);
}
float arcMask(float a, vec3 arc) {
  float x = mod(a - arc.x + 3.14159265, 6.2831853) - 3.14159265;
  return smoothstep(-arc.y - 0.12, -arc.y, x) * (1.0 - smoothstep(arc.z, arc.z + 0.12, x));
}

vec3 cityGround(vec2 p) {
  float wob = (vnoise(p * 0.33) - 0.5) * 1.1 + (vnoise(p * 1.1) - 0.5) * 0.35;
  float d = 1e3;
  for (int i = 0; i < ${MAX_LOBES}; i++) d = min(d, length(p - uLobes[i].xy) - uLobes[i].z + (1.0 - uLobeOn) * 60.0);
  d = min(d, length(p - uMain.xy) - uMain.z);
  d += wob * uWobble;
  float dStatic = 1e3;
  for (int i = 0; i < ${MAX_DISCS}; i++) dStatic = min(dStatic, length(p - uDiscs[i].xy) - uDiscs[i].z);
  dStatic = min(dStatic, sdSeg(p, uCorridor.xy, uCorridor.zw) - uCorridorW);
  dStatic += wob * 0.25;
  d = min(d, dStatic);
  float aa = fwidth(d) * 0.8;
  float sandM = 1.0 - smoothstep(-uSoft - aa, uSoft + aa, d);

  float ds = 1e3;
  for (int i = 0; i < ${MAX_SKIRTS}; i++) ds = min(ds, length(p - uSkirts[i].xy) - uSkirts[i].z);
  ds += wob * 1.6;
  float skirtM = (1.0 - smoothstep(-2.2, 0.4, ds)) * 0.7;

  float n1 = vnoise(vec2(p.x * 0.22 + uTime * 0.25, p.y * 1.5 - uTime * 0.1));
  float n2 = vnoise(vec2(p.x * 0.5 - uTime * 0.3, p.y * 3.4 + 7.0));
  float streak = smoothstep(0.62, 0.8, n1 * 0.65 + n2 * 0.35 + 0.06);
  vec3 water = mix(uWater, uWaterHi, streak * uStreak);
  water = mix(water, uWaterHi, (1.0 - smoothstep(0.0, 1.4, d)) * 0.3);
  // broad dusk swells: large soft light and dark patches
  float sw = vnoise(p * 0.09 + vec2(uTime * 0.02, 3.0)) * 0.6 + vnoise(p * 0.23 - 5.0) * 0.4;
  water *= 1.0 + uMottle * (sw - 0.5);
  // night: lamplight off the islands lifts the water near the shore, the open water further out sinks
  water *= 1.0 + uNightGlow * ((1.0 - smoothstep(0.0, uGlowR, d)) - 0.1);

  vec3 sand = uSand * (0.965 + 0.07 * vnoise(p * 0.55 + 3.0));
  sand = mix(sand, uSandRim, smoothstep(-uRimW, 0.0, d) * 0.6);

  vec2 q = p - uRoadC;
  float r = length(q);
  float a = atan(q.y, q.x);
  float w = uRoadW;
  float road = (1.0 - smoothstep(w - 0.3, w, abs(r - uRoadR.x))) * arcMask(a, uRing1);
  road = max(road, (1.0 - smoothstep(w - 0.3, w, abs(r - uRoadR.y))) * arcMask(a, uRing2));
  for (int i = 0; i < ${MAX_SPOKES}; i++) {
    vec4 s = uSpokes[i];
    float t0 = clamp(uSpokeP - s.w, 0.0, 1.0);
    vec2 dir = vec2(cos(s.x), sin(s.x));
    float ds2 = sdSeg(q, dir * s.y, dir * mix(s.y, s.z, t0));
    road = max(road, (1.0 - smoothstep(w * 0.85 - 0.3, w * 0.85, ds2)) * step(0.001, t0));
  }
  road *= 0.92 + 0.08 * vnoise(p * 2.0);
  // cobbles: offset rows of rounded stones with darker joints
  vec2 cp = p * 2.4;
  cp.x += 0.5 * mod(floor(cp.y), 2.0);
  vec2 cf = fract(cp) - 0.5;
  float joint = smoothstep(0.3, 0.47, max(abs(cf.x), abs(cf.y)));
  vec3 cobble = uRoad * (0.9 + 0.18 * h21(floor(cp))) * (1.0 - 0.25 * joint);
  sand = mix(sand, cobble, road * 0.85);

  float bd = length(p - uBlob.xy) + wob * 0.6;
  sand = mix(sand, uBlobCol, (1.0 - smoothstep(uBlob.z * 0.55, uBlob.z, bd)) * uBlob.w);

  vec3 col = mix(water, uSkirt, skirtM);
  col = mix(col, sand, sandM);
  // dusk: warm lavender-peach haze over the farthest ground at the top of the frame
  col = mix(col, uHazeCol, uHaze * smoothstep(uHazeD.x, uHazeD.y, distance(vCityWp, cameraPosition)));
  return col;
}
`;

const pad = (list, n, make) => {
  const out = list.slice(0, n);
  while (out.length < n) out.push(make());
  return out;
};

/**
 * One big lit ground plane whose albedo (water, sand islands, dirt roads) is computed in the fragment
 * shader from world position. All colours are linear THREE.Color uniforms set by the caller every frame.
 */
export function createGround({ lobes, discs, corridor, corridorW, skirts, spokes, roadC, roadR }) {
  const far = () => new THREE.Vector3(9999, 9999, 0.01);
  const u = {
    uTime: { value: 0 },
    uWater: { value: new THREE.Color() },
    uWaterHi: { value: new THREE.Color() },
    uSand: { value: new THREE.Color() },
    uSandRim: { value: new THREE.Color() },
    uSkirt: { value: new THREE.Color() },
    uRoad: { value: new THREE.Color() },
    uBlobCol: { value: new THREE.Color() },
    uLobes: { value: pad(lobes.map((l) => new THREE.Vector3(...l)), MAX_LOBES, far) },
    uLobeOn: { value: 1 },
    uMain: { value: new THREE.Vector3(0, 0, 1) },
    uDiscs: { value: pad(discs.map((l) => new THREE.Vector3(...l)), MAX_DISCS, far) },
    uCorridor: { value: new THREE.Vector4(...corridor) },
    uCorridorW: { value: corridorW },
    uSkirts: { value: pad(skirts.map((l) => new THREE.Vector3(...l)), MAX_SKIRTS, far) },
    uSoft: { value: 0.02 },
    uRimW: { value: 0.9 },
    uWobble: { value: 0 },
    uStreak: { value: 0.3 },
    uMottle: { value: 0 },
    uRoadC: { value: new THREE.Vector2(...roadC) },
    uRoadR: { value: new THREE.Vector2(...roadR) },
    uRoadW: { value: 0.68 },
    uRing1: { value: new THREE.Vector3(0, 0, -1) },
    uRing2: { value: new THREE.Vector3(0, 0, -1) },
    uSpokes: { value: pad(spokes.map((s) => new THREE.Vector4(...s)), MAX_SPOKES, () => new THREE.Vector4(0, 0, 0, 99)) },
    uSpokeP: { value: 0 },
    uBlob: { value: new THREE.Vector4(0, 0, 1, 0) },
    uNightGlow: { value: 0 },
    uGlowR: { value: 25 },
    uHazeCol: { value: new THREE.Color() },
    uHazeD: { value: new THREE.Vector2(1e4, 2e4) },
    uHaze: { value: 0 },
  };
  const material = new THREE.MeshLambertMaterial({ color: 0xffffff });
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, u);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vCityWp;')
      .replace('#include <project_vertex>', '#include <project_vertex>\nvCityWp = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vCityWp;\n${GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb = cityGround(vCityWp.xz);');
  };
  material.customProgramCacheKey = () => 'city-ground';
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), material);
  mesh.rotation.x = -Math.PI / 2;
  mesh.receiveShadow = true;
  return { mesh, uniforms: u };
}
