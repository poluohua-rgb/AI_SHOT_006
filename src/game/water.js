import * as THREE from 'three';

const vert = /* glsl */ `
varying vec2 vPos;
void main() {
  vec4 w = modelMatrix * vec4(position, 1.0);
  vPos = w.xz;
  gl_Position = projectionMatrix * viewMatrix * w;
}`;

const frag = /* glsl */ `
precision highp float;
varying vec2 vPos;
uniform float uTime;
uniform vec3 uShallow;
uniform vec3 uDeep;
uniform vec3 uLight;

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
float caustic(vec2 p, float t) {
  // soft cellular web: bright ridges where two warped noise fields cross mid-level
  vec2 w = p + 0.6 * vec2(noise(p * 0.5 + t * 0.15), noise(p * 0.5 - 3.7 - t * 0.12));
  float a = abs(noise(w * 0.9 + vec2(t * 0.08, 0.0)) - 0.5);
  float b = abs(noise(w * 1.3 + 9.1 - vec2(0.0, t * 0.1)) - 0.5);
  return smoothstep(0.22, 0.0, a) * 0.6 + smoothstep(0.18, 0.0, b) * 0.4;
}
void main() {
  vec2 p = vPos;
  float big = fbm(p * 0.06 + vec2(3.1, 9.2));
  vec3 col = mix(uShallow, uDeep, smoothstep(0.32, 0.7, big));
  // broad soft swells
  vec2 q = vec2(p.x * 0.12 + uTime * 0.02, p.y * 0.3 - uTime * 0.03);
  float swell = fbm(q + vec2(big * 1.5, 0.0));
  col = mix(col * 0.97, uLight, 0.16 * smoothstep(0.45, 0.85, swell));
  // caustic web, strongest in the shallower patches
  float c = caustic(p * 0.42, uTime);
  float shallow = 1.0 - smoothstep(0.35, 0.75, big);
  col = mix(col, uLight, c * (0.1 + 0.1 * shallow));
  float glint = smoothstep(0.66, 0.82, fbm(vec2(p.x * 0.3 - uTime * 0.03, p.y * 0.6 + 5.0)));
  col = mix(col, uLight, glint * 0.08);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createWater() {
  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x4fb5e5) },
      uDeep: { value: new THREE.Color(0x52a2de) },
      uLight: { value: new THREE.Color(0x96def6) },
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
    update(t) {
      material.uniforms.uTime.value = t;
    },
  };
}
