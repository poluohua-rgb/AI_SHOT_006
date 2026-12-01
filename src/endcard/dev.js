// Dev-only page that boots just the end card with the same renderer settings as src/main.js,
// so captures of this segment do not have to build the whole clip.
//   node scripts/capture.mjs --page src/endcard/dev.html --stills 48.2,51.5 --out out/endcard
import * as THREE from 'three';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import '@fontsource/noto-sans-sc/chinese-simplified-900.css';
import '@fontsource/lilita-one/latin-400.css';
import { createEndcard } from '../endcard.js';

const W = 1280;
const H = 720;
const params = new URLSearchParams(location.search);
const glCanvas = document.getElementById('gl');
const ctx = document.getElementById('overlay').getContext('2d');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

async function boot() {
  try {
    await Promise.all([
      document.fonts.load('900 40px "Noto Sans SC"', '奔奔王国救命'),
      document.fonts.load('700 20px "Noto Sans SC"', '广告为宣传创意'),
      document.fonts.load('40px "Lilita One"', '0123456789'),
    ]);
  } catch (e) {
    console.warn('font load failed', e);
  }
  const seg = createEndcard({ renderer });
  const renderAt = (t) => {
    seg.update(t);
    seg.render(renderer);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    seg.drawOverlay(ctx, t);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
  };
  renderAt(params.has('t') ? parseFloat(params.get('t')) : 53.4);
  window.__shot = {
    ready: true,
    duration: 53.5,
    fps: 30,
    seek(t) {
      renderAt(t);
      return true;
    },
    renderAudioWav: () => null,
  };
  if (params.has('play')) {
    const t0 = performance.now();
    const loop = () => {
      renderAt(48.1334 + (((performance.now() - t0) / 1000) % 5.36));
      requestAnimationFrame(loop);
    };
    loop();
  }
}
boot();
