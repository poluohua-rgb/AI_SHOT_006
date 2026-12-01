import * as THREE from 'three';
import '@fontsource/noto-sans-sc/chinese-simplified-700.css';
import '@fontsource/noto-sans-sc/chinese-simplified-900.css';
import '@fontsource/lilita-one/latin-400.css';
import { W, H, FPS, DURATION, clamp } from './core/util.js';
import { CUT_CITY, CUT_END } from './timeline.js';
import { createGame } from './game/game.js';
import { createCity } from './city.js';
import { createEndcard } from './endcard.js';
import { drawGlobalOverlay } from './overlay.js';
import { createAudio } from './audio.js';

const params = new URLSearchParams(location.search);
const captureMode = params.has('capture');
if (captureMode) document.body.classList.add('capture');

const glCanvas = document.getElementById('gl');
const ovCanvas = document.getElementById('overlay');
const ctx = ovCanvas.getContext('2d');

const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

/** Each segment is { update(t), render(renderer), drawOverlay(ctx, t) } and is a pure function of the clip time. */
const segments = [
  { name: 'game', from: 0, to: CUT_CITY, create: createGame },
  { name: 'city', from: CUT_CITY, to: CUT_END, create: createCity },
  { name: 'end', from: CUT_END, to: DURATION + 1, create: createEndcard },
];
for (const s of segments) {
  s.inst = s.create({ renderer });
}

let lastT = -1;
function renderAt(t) {
  t = clamp(t, 0, DURATION - 1e-4);
  lastT = t;
  const s = segments.find((x) => t >= x.from && t < x.to) || segments[segments.length - 1];
  s.inst.update(t);
  s.inst.render(renderer);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, W, H);
  s.inst.drawOverlay(ctx, t);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalAlpha = 1;
  drawGlobalOverlay(ctx, t);
}

const audio = createAudio();

const state = { playing: false, t: 0, startWall: 0, startT: 0, muted: params.has('mute') };
const scrub = document.getElementById('scrub');
const clock = document.getElementById('clock');
const startBtn = document.getElementById('start');
const ppBtn = document.getElementById('playpause');
const muteBtn = document.getElementById('mute');

function syncUi() {
  scrub.value = state.t;
  clock.textContent = `${state.t.toFixed(2)} / ${DURATION.toFixed(2)}`;
  ppBtn.textContent = state.playing ? '⏸' : '▶';
  muteBtn.textContent = state.muted ? '🔇' : '🔊';
}

function play() {
  if (state.t >= DURATION - 0.02) state.t = 0;
  state.playing = true;
  state.startWall = performance.now();
  state.startT = state.t;
  startBtn.classList.add('hidden');
  audio.setMuted(state.muted);
  audio.start(state.t);
  syncUi();
}

function pause() {
  state.playing = false;
  audio.stop();
  syncUi();
}

function seek(t) {
  state.t = clamp(t, 0, DURATION);
  if (state.playing) {
    state.startWall = performance.now();
    state.startT = state.t;
    audio.stop();
    audio.start(state.t);
  }
  renderAt(state.t);
  syncUi();
}

function tick() {
  if (state.playing) {
    const t = state.startT + (performance.now() - state.startWall) / 1000;
    if (t >= DURATION) {
      state.t = DURATION;
      renderAt(DURATION);
      pause();
    } else {
      state.t = t;
      renderAt(t);
      syncUi();
    }
  }
  requestAnimationFrame(tick);
}

startBtn.addEventListener('click', play);
ppBtn.addEventListener('click', () => (state.playing ? pause() : play()));
document.getElementById('restart').addEventListener('click', () => {
  seek(0);
  play();
});
muteBtn.addEventListener('click', () => {
  state.muted = !state.muted;
  audio.setMuted(state.muted);
  syncUi();
});
scrub.addEventListener('input', () => seek(parseFloat(scrub.value)));
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    state.playing ? pause() : play();
  } else if (e.code === 'ArrowRight') seek(state.t + (e.shiftKey ? 1 / FPS : 1));
  else if (e.code === 'ArrowLeft') seek(state.t - (e.shiftKey ? 1 / FPS : 1));
  else if (e.code === 'KeyR') {
    seek(0);
    play();
  } else if (e.code === 'KeyM') muteBtn.click();
});

function fit() {
  if (captureMode) return;
  const stage = document.getElementById('stage');
  const s = Math.min(window.innerWidth / W, window.innerHeight / H);
  stage.style.transform = `scale(${s}) translate(-50%, -50%)`;
}
window.addEventListener('resize', fit);
fit();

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
  const t0 = params.has('t') ? parseFloat(params.get('t')) : 0;
  state.t = t0;
  renderAt(t0);
  syncUi();
  if (params.has('t')) startBtn.classList.add('hidden');
  if (params.has('autoplay')) play();
  window.__shot = {
    ready: true,
    duration: DURATION,
    fps: FPS,
    seek(t) {
      state.t = t;
      renderAt(t);
      return true;
    },
    renderAudioWav: () => audio.renderWav(DURATION),
  };
  requestAnimationFrame(tick);
}
boot();
