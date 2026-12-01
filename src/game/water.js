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
void main() {
  vec2 p = vPos;
  float big = fbm(p * 0.07 + vec2(3.1, 9.2));
  vec3 col = mix(uShallow, uDeep, smoothstep(0.3, 0.72, big));
  // soft darker swells, stretched along x like the wind streaks in the shot
  vec2 q = vec2(p.x * 0.16 + uTime * 0.02, p.y * 0.42 - uTime * 0.035);
  float swell = fbm(q + vec2(big * 1.5, 0.0));
  col *= 1.0 - 0.1 * smoothstep(0.4, 0.75, swell);
  // thin bright ripple lines
  vec2 r = vec2(p.x * 0.5 + uTime * 0.05, p.y * 1.5 - uTime * 0.09);
  float n = fbm(r + 2.0 * vec2(fbm(r * 0.5 + 4.0), fbm(r * 0.5 - 7.0)));
  float line = smoothstep(0.035, 0.0, abs(n - 0.5)) * smoothstep(0.35, 0.6, fbm(p * 0.2 - 3.0));
  col = mix(col, uLight, line * 0.22);
  float glint = smoothstep(0.62, 0.8, fbm(vec2(p.x * 0.35 - uTime * 0.03, p.y * 0.9 + 5.0)));
  col = mix(col, uLight, glint * 0.1);
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export function createWater() {
  const material = new THREE.ShaderMaterial({
    vertexShader: vert,
    fragmentShader: frag,
    uniforms: {
      uTime: { value: 0 },
      uShallow: { value: new THREE.Color(0x35b3e3) },
      uDeep: { value: new THREE.Color(0x4f9fe0) },
      uLight: { value: new THREE.Color(0x9fdcf7) },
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
