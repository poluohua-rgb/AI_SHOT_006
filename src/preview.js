// Development-only model viewer, lit and framed like the gameplay camera.
//   preview.html?m=<file>.<demo>&dist=30&pitch=47&yaw=0&bg=sand|water|grass&y=0&t=0
// <file> is a module in src/models/ that exports `demos`, a map of name -> () => Object3D | { object, update(t) }.
import * as THREE from 'three';
import { addLights } from './core/mat.js';

const modules = import.meta.glob('./models/*.js');
const q = new URLSearchParams(location.search);
const [file, demo] = (q.get('m') || '').split('.');
const num = (k, d) => (q.has(k) ? parseFloat(q.get(k)) : d);

const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(1280, 720, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const bg = q.get('bg') || 'sand';
const groundColor = { sand: 0xd9995a, water: 0x4bb4ea, grass: 0x3fbf3a }[bg] || 0xd9995a;
scene.background = new THREE.Color(groundColor);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshLambertMaterial({ color: groundColor }));
ground.rotation.x = -Math.PI / 2;
ground.receiveShadow = true;
scene.add(ground);
const lights = addLights(scene);
lights.setShadowTarget(0, 0, num('shadow', 16));

const camera = new THREE.PerspectiveCamera(num('fov', 22), 16 / 9, 0.5, 600);
const pitch = (num('pitch', 47) * Math.PI) / 180;
const yaw = (num('yaw', 0) * Math.PI) / 180;
const dist = num('dist', 30);
const ty = num('y', 0);
camera.position.set(Math.sin(yaw) * Math.cos(pitch) * dist, ty + Math.sin(pitch) * dist, Math.cos(yaw) * Math.cos(pitch) * dist);
camera.lookAt(0, ty, 0);

let update = null;
async function boot() {
  const loader = modules[`./models/${file}.js`];
  if (!loader) throw new Error(`no module src/models/${file}.js`);
  const mod = await loader();
  const fn = mod.demos && mod.demos[demo];
  if (!fn) throw new Error(`no demo "${demo}" in ${file}.js; have: ${Object.keys(mod.demos || {}).join(', ')}`);
  const r = fn();
  const object = r.isObject3D ? r : r.object;
  update = r.isObject3D ? null : r.update;
  scene.add(object);
  const seek = (t) => {
    if (update) update(t);
    renderer.render(scene, camera);
    return true;
  };
  seek(num('t', 0));
  window.__shot = { ready: true, duration: 10, fps: 30, seek, renderAudioWav: async () => null };
  if (!q.has('capture')) {
    const t0 = performance.now();
    const loop = () => {
      seek(num('t', 0) + (performance.now() - t0) / 1000);
      requestAnimationFrame(loop);
    };
    loop();
  }
}
boot().catch((e) => {
  console.error(e);
  document.body.insertAdjacentHTML('beforeend', `<pre style="color:#f88;position:absolute;top:0">${e.message}</pre>`);
});
