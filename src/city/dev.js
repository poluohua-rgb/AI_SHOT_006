// Development-only page that runs the city shot alone, with the renderer set up like src/main.js.
//   node scripts/capture.mjs --page src/city/dev.html --stills 46.2,47.5 --out out/city
import * as THREE from 'three';
import { createCity } from '../city.js';

const q = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas: document.getElementById('gl'), antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(1280, 720, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const ctx = document.getElementById('overlay').getContext('2d');
const city = createCity({ renderer });

function seek(t) {
  city.update(t);
  city.render(renderer);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, 1280, 720);
  city.drawOverlay(ctx, t);
  return true;
}
const t0 = q.has('t') ? parseFloat(q.get('t')) : 1383 / 30;
seek(t0);
window.__shot = { ready: true, duration: 53.5, fps: 30, seek, renderAudioWav: async () => null };
if (!q.has('capture')) {
  const start = performance.now();
  const loop = () => {
    seek(q.has('t') ? t0 : 1383 / 30 + (((performance.now() - start) / 1000) % (61 / 30)));
    requestAnimationFrame(loop);
  };
  loop();
}
