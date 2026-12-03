import * as THREE from 'three';
import { POSTS, SAND } from './layout.js';

const vert = /* glsl */ `
varying vec2 vPos;
varying float vDepth;
varying vec3 vClip;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xz;
  vec4 v = viewMatrix * w;
  vDepth = -v.z;
  gl_Position = projectionMatrix * v;
  vClip = gl_Position.xyw;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vPos;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uLight;
uniform vec3 uSeabed;
uniform vec3 uTint;
varying float vDepth;
uniform float uDist;
uniform float uGradK;
uniform vec3 uNear;
uniform vec3 uFar;
varying vec3 vClip;
uniform float uGlare;
uniform vec3 uGlareCol;
uniform vec3 uTrough;
uniform float uSpark;
uniform sampler2D uProx;
uniform vec4 uProxBox;
uniform float uGrain;
uniform float uNearK;
uniform vec3 uGlareLeft;
uniform vec3 uShoal;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.1; a *= 0.5; }
  return v;
}
vec2 hash2(vec2 p) {
  return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453);
}
float caustic(vec2 p, float t) {
  // organic cell web: edges of a drifting Voronoi pattern on noise-warped coordinates
  vec2 w = p + 0.9 * vec2(fbm(p * 0.45 + t * 0.1), fbm(p * 0.45 - 3.7 - t * 0.08)) - 0.45;
  vec2 n = floor(w), f = fract(w);
  float d1 = 8.0, d2 = 8.0;
  for (int j = -1; j <= 1; j++) {
    for (int i = -1; i <= 1; i++) {
      vec2 g = vec2(float(i), float(j));
      vec2 o = 0.5 + 0.42 * sin(t * 0.5 + 6.2831 * hash2(n + g));
      vec2 r = g + o - f;
      float d = dot(r, r);
      if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) { d2 = d; }
    }
  }
  float e = sqrt(d2) - sqrt(d1);
  return smoothstep(0.34, 0.0, e) * smoothstep(0.25, 0.75, noise(p * 0.9 + t * 0.15));
}
float shoalBand(vec2 p) {
  vec2 a = vec2(-13.2, -9.35), b = vec2(-9.93, -10.91), c = vec2(-8.54, -13.09);
  float d = min(length(p - a - (b - a) * clamp(dot(p - a, b - a) / dot(b - a, b - a), 0.0, 1.0)),
                length(p - b - (c - b) * clamp(dot(p - b, c - b) / dot(c - b, c - b), 0.0, 1.0)));
  return exp(-2.0 * d * d / (0.65 * 0.65));
}
void main() {
  vec2 p = vPos;
  float prox = texture2D(uProx, (p - uProxBox.xy) / uProxBox.zw).r;
  float near = uNearK * smoothstep(0.03, 0.5, prox);
  // open water is calm with sparse stronger ripple patches, as in the ref
  float ripple = smoothstep(0.55, 0.75, fbm(p * 0.09 + vec2(7.3, 2.1) + uTime * 0.015));
  float g = uGrain * mix(0.85, 2.0, ripple) * (1.0 + 3.2 * near);
  float big = fbm(p * 0.06 + vec2(3.1, 9.2));
  vec3 col = mix(uShallow, uDeep, smoothstep(0.32, 0.7, big));
  col *= uTint;
  // near water greyer, far water more cyan (depth over the look-at distance)
  float rr = vDepth / uDist;
  vec3 grad = mix(vec3(1.0), uNear, 1.0 - smoothstep(0.85, 1.0, rr)) * mix(vec3(1.0), uFar, smoothstep(1.0, 1.18, rr));
  col *= mix(vec3(1.0), grad, uGradK);
  // broad soft swells
  vec2 q = vec2(p.x * 0.12 + uTime * 0.02, p.y * 0.3 - uTime * 0.03);
  float swell = fbm(q + vec2(big * 1.5, 0.0));
  col = mix(col * 0.97, uLight, 0.16 * smoothstep(0.45, 0.85, swell));
  // long wind-brushed streaks, stretched along X and bent by a slow wobble
  vec2 sp = vec2(p.x * 0.16 + 0.9 * sin(p.y * 0.11 + uTime * 0.05), p.y * 0.9 + uTime * 0.04);
  float streak = fbm(sp + vec2(swell, 0.0));
  col *= 0.97 + 0.05 * smoothstep(0.3, 0.75, streak);
  // warm seabed showing through in soft patches
  float bed = smoothstep(0.52, 0.78, fbm(p * 0.085 + vec2(21.0, 4.0)));
  col = mix(col, uSeabed, bed * 0.08);
  // caustic web, strongest in the shallower patches. Kept quieter than the
  // first pass: the brighter web raised the frame difference against the reference.
  float c = caustic(p * 0.8, uTime);
  float shallow = 1.0 - smoothstep(0.35, 0.75, big);
  col = mix(col, uLight, c * (0.03 + 0.02 * shallow) * g);
  // the ref's calm water grain: soft pale wisps stretched across the view, not a crisp web
  float wisp = fbm(vec2(p.x * 1.0 + uTime * 0.05, p.y * 2.6 - uTime * 0.04) + vec2(swell * 2.0, streak));
  // zero-mean: the water between wisps gives back the brightness they add
  col = mix(col, uLight, 0.09 * g * (smoothstep(0.6, 0.67, wisp) - 0.07));
  // the ref's stronger ripples hug shores and posts: wavy bands following the shoreline
  float band = sin(prox * 55.0 - uTime * 1.6 + 2.0 * noise(p * 1.3));
  col = mix(col, uLight, near * 0.09 * smoothstep(0.55, 0.95, band));
  col *= 1.0 - near * 0.05 * smoothstep(0.55, 0.95, -band);
  float glint = smoothstep(0.66, 0.82, fbm(vec2(p.x * 0.3 - uTime * 0.03, p.y * 0.6 + 5.0)));
  col = mix(col, uLight, glint * 0.08 * uGrain);
  // sparse sun sparkles: short thin dashes lying across the view, faded with distance so they never alias
  float sk = smoothstep(0.78, 0.92, noise(vec2(p.x * 3.0 + uTime * 0.6, p.y * 16.0 + sin(p.x * 0.7) * 3.0)));
  sk *= smoothstep(0.55, 0.8, noise(p * 0.5 + 7.0)) * (1.0 - smoothstep(30.0, 60.0, vDepth));
  col = mix(col, vec3(1.0), sk * uSpark);
  // opening shots: sun reflection pinned to the upper left of the frame, pale water with a brighter ripple web
  if (uGlare > 0.0) {
    vec2 ndc = vClip.xy / vClip.z - vec2(-0.75, 0.9);
    float gm = uGlare * exp(-(ndc.x * ndc.x / 1.1 + ndc.y * ndc.y / 0.45));
    // below the ref's bright upper-left band the sunlit water left of the cactus is a deeper sky-cyan; the right keeps the pale sheen
    vec2 sc = vClip.xy / vClip.z;
    vec3 gc = mix(uGlareLeft, uGlareCol, max(smoothstep(-0.55, 0.05, sc.x), smoothstep(0.2, 0.45, sc.y)));
    col = mix(col, gc, gm * 0.9);
    // the sheen is broken by darker wave troughs: short slanted dashes, long across the frame, thin in depth
    vec2 tp = vec2(p.x * 1.0 + p.y * 0.3, p.y * 2.4 - p.x * 0.55 + 0.8 * sin(p.x * 0.6 + uTime * 0.2) + uTime * 0.15);
    float trough = smoothstep(0.54, 0.72, fbm(tp));
    col = mix(col, uTrough, gm * trough * 0.5);
    col = mix(col, vec3(1.0), gm * (c * 0.1 + glint * 0.15));
    // ref f=15-60, placed from its f=25 frame and locked to the world: a sandy-lavender shoal rising from the lower left under the cactus
    vec2 wp = p + 0.35 * vec2(noise(p * 1.1 + 3.0) - 0.5, noise(p * 1.1 - 5.0) - 0.5);
    col = mix(col, uShoal, uGlare * 0.7 * shoalBand(wp) * (0.7 + 0.6 * noise(p * 1.4 + 9.0)));
  }
  // slightly see-through so submerged bodies, tails and post feet read tinted under the surface
  gl_FragColor = vec4(col, 0.88);
  #include <colorspace_fragment>
}`;

const ONE = new THREE.Vector3(1, 1, 1);
const LATE = new THREE.Vector3(1.27, 0.94, 1.0);
const NEAR = new THREE.Vector3(1.21, 0.94, 0.89);
const FAR = new THREE.Vector3(0.92, 1.13, 1.06);
const RING = new THREE.Vector3(1.16, 0.93, 0.91);
const NEAR_LOBE = new THREE.Vector3(0.92, 0.86, 0.96);
const OPEN_NEAR = new THREE.Vector3(0.86, 1.0, 0.97);
const EARLY_NEAR = new THREE.Vector3(0.98, 0.95, 0.9);
const OPEN_FAR = new THREE.Vector3(1.35, 1.25, 1.08);

// world-space map of shores and standing posts, blurred, so ripples can gather near them
const PROX = { x0: -22, z0: -46, size: 76, px: 512 };
function createProx() {
  const c = document.createElement('canvas');
  c.width = c.height = PROX.px;
  const g = c.getContext('2d');
  const raw = document.createElement('canvas');
  raw.width = raw.height = PROX.px;
  const r = raw.getContext('2d');
  const texture = new THREE.CanvasTexture(c);
  texture.flipY = false;
  const k = PROX.px / PROX.size;
  const X = (x) => (x - PROX.x0) * k;
  const Z = (z) => (z - PROX.z0) * k;
  let key = '';
  // plants standing in the water ripple like the posts do (the ref's busiest calm tiles hug them)
  let plants = [];
  const v = new THREE.Vector3();
  return {
    texture,
    update(f, root) {
      if (root && !plants.length) {
        root.traverse((o) => {
          if (o.name === 'cactus') plants.push(o.getWorldPosition(v).clone());
        });
      }
      const posts = POSTS.filter((p) => f >= p.on && f < p.off);
      const sand = SAND.filter((s) => f >= s.on);
      const next = `${posts.length}|${sand.length}|${plants.length}`;
      if (next === key) return;
      key = next;
      r.fillStyle = '#000';
      r.fillRect(0, 0, PROX.px, PROX.px);
      r.fillStyle = '#fff';
      for (const s of sand) {
        r.beginPath();
        s.poly.forEach(([x, z], i) => r[i ? 'lineTo' : 'moveTo'](X(x), Z(z)));
        r.closePath();
        r.fill();
      }
      for (const p of posts) {
        r.beginPath();
        r.arc(X(p.x), Z(p.z), 0.45 * k, 0, Math.PI * 2);
        r.fill();
      }
      for (const p of plants) {
        r.beginPath();
        r.arc(X(p.x), Z(p.z), 1.2 * k, 0, Math.PI * 2);
        r.fill();
      }
      g.fillStyle = '#000';
      g.fillRect(0, 0, PROX.px, PROX.px);
      g.filter = `blur(${(1.6 * k).toFixed(1)}px)`;
      g.drawImage(raw, 0, 0);
      g.filter = 'none';
      texture.needsUpdate = true;
    },
  };
}

export function createWater() {
  const prox = createProx();
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x4fb5e5) },
      uDeep: { value: new THREE.Color(0x52a2de) },
      uLight: { value: new THREE.Color(0x96def6) },
      uSeabed: { value: new THREE.Color(0xb8986e) },
      uTint: { value: new THREE.Vector3(1, 1, 1) },
      uDist: { value: 30 },
      uGradK: { value: 0 },
      uNear: { value: NEAR.clone() },
      uFar: { value: FAR.clone() },
      uGlare: { value: 0 },
      uGlareCol: { value: new THREE.Color(0xb4e0f8) },
      uTrough: { value: new THREE.Color(0x58aae4) },
      uSpark: { value: 0.0 },
      uProx: { value: prox.texture },
      uProxBox: { value: new THREE.Vector4(PROX.x0, PROX.z0, PROX.size, PROX.size) },
      uGrain: { value: 1.35 },
      uNearK: { value: 1.0 },
      uGlareLeft: { value: new THREE.Color(0x8ccbef) },
      uShoal: { value: new THREE.Color(0x80b2d8) },
    },
  });
  const group = new THREE.Group();
  const plane = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), material);
  plane.rotation.x = -Math.PI / 2;
  plane.position.set(10, 0, -10);
  group.add(plane);

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.ShadowMaterial({ color: 0x1a1208, opacity: 0.26 })
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.set(10, 0.045, -10);
  shadow.receiveShadow = true;
  shadow.renderOrder = 3;
  group.add(shadow);

  return {
    group,
    update(t, dist) {
      material.uniforms.uTime.value = t;
      prox.update(t * 30, group.parent);
      if (dist) material.uniforms.uDist.value = dist;
      const f = t * 30;
      const ramp = (a, b) => Math.min(1, Math.max(0, (f - a) / (b - a)));
      // linear-space tint per stretch of the clip: brighter and warmer at the opening, sandier and less green from the second lobe on
      const tint = material.uniforms.uTint.value;
      if (f < 100) tint.set(1.27, 1.0, 1.02).lerp(ONE, ramp(80, 100));
      else tint.set(1, 1, 1).lerp(RING, ramp(293, 297) * (1 - 0.4 * ramp(312, 330)) * (1 - ramp(356, 362))).lerp(LATE, ramp(470, 540));
      const u = material.uniforms;
      // from the raid on the ref's calm water is about 1.3x quieter than the opening's (40 px tile medians f=1125-1380)
      u.uGrain.value = 1.35 * (1 - 0.28 * ramp(1100, 1120)) * (1 - 0.45 * ramp(1348, 1350));
      if (f < 70) {
        // opening shots: the far water is lighter turquoise, the near water a touch less red
        u.uNear.value.copy(OPEN_NEAR);
        u.uFar.value.copy(OPEN_FAR);
        u.uGradK.value = 1 - ramp(64, 70);
        u.uGlare.value = 1 - ramp(64, 70);
      } else {
        u.uGlare.value = 0;
        // the near water up to the first lobe is a deeper cyan in the ref (bottom third ~10 less red)
        u.uNear.value.copy(NEAR).lerp(EARLY_NEAR, ramp(86, 100) * (1 - ramp(262, 275))).lerp(NEAR_LOBE, ramp(630, 645) * (1 - ramp(1300, 1340)));
        u.uFar.value.copy(FAR);
        u.uGradK.value = ramp(70, 72) * (1 - ramp(88, 94)) + ramp(90, 100) * (1 - ramp(885, 900)) + ramp(1345, 1352) + 0.6 * ramp(262, 275) * (1 - ramp(622, 635));
      }
    },
  };
}
