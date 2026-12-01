import { FPS, W, clamp, invLerp, lerp } from './core/util.js';
import { CUT_END } from './timeline.js';

// Counter values keyed by reference frame: [frame, value]; linear between keys.
const COIN_KEYS = [
  [0, 20], [324, 20], [338, 0], [459, 0], [472, 25], [1121, 25], [1151, 50], [1161, 50], [1177, 0], [1383, 0],
];
const WOOD_KEYS = [
  [0, 200], [562, 200], [566, 300], [570, 400], [595, 400], [612, 0], [819, 0], [850, 600], [873, 600], [903, 0],
  [1350.16, 0], [1359.5, 800], [1383, 800],
];
const COIN_IN = 66;
const WOOD_IN = 554;

function keyed(keys, f) {
  if (f <= keys[0][0]) return keys[0][1];
  for (let i = 1; i < keys.length; i++) {
    if (f <= keys[i][0]) {
      const [f0, v0] = keys[i - 1];
      const [f1, v1] = keys[i];
      return lerp(v0, v1, f1 === f0 ? 1 : (f - f0) / (f1 - f0));
    }
  }
  return keys[keys.length - 1][1];
}

export function coinCount(t) {
  return Math.round(keyed(COIN_KEYS, t * FPS));
}
export function woodCount(t) {
  return Math.round(keyed(WOOD_KEYS, t * FPS));
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export function drawCoinIcon(ctx, x, y, r) {
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = '#b86a00';
  ctx.beginPath();
  ctx.arc(0, 1.5, r, 0, Math.PI * 2);
  ctx.fill();
  const g = ctx.createLinearGradient(0, -r, 0, r);
  g.addColorStop(0, '#ffe25a');
  g.addColorStop(1, '#f5a800');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#e08f00';
  ctx.lineWidth = r * 0.16;
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.74, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = '#fff3a8';
  const s = r * 0.5;
  ctx.beginPath();
  ctx.moveTo(-s, s * 0.62);
  ctx.lineTo(-s, -s * 0.55);
  ctx.lineTo(-s * 0.45, -s * 0.05);
  ctx.lineTo(0, -s * 0.7);
  ctx.lineTo(s * 0.45, -s * 0.05);
  ctx.lineTo(s, -s * 0.55);
  ctx.lineTo(s, s * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

export function drawLogIcon(ctx, x, y, s) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.42);
  ctx.lineJoin = 'round';
  ctx.fillStyle = '#b9583c';
  ctx.strokeStyle = '#6b2f22';
  ctx.lineWidth = s * 0.09;
  roundRect(ctx, -s * 0.72, -s * 0.36, s * 1.5, s * 0.72, s * 0.3);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#d9785a';
  roundRect(ctx, -s * 0.5, -s * 0.3, s * 1.1, s * 0.22, s * 0.1);
  ctx.fill();
  ctx.fillStyle = '#f1cfa2';
  ctx.beginPath();
  ctx.ellipse(-s * 0.62, 0, s * 0.26, s * 0.37, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  ctx.strokeStyle = '#d6a878';
  ctx.lineWidth = s * 0.06;
  ctx.beginPath();
  ctx.ellipse(-s * 0.62, 0, s * 0.12, s * 0.19, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();
}

function drawCounter(ctx, y, value, kind, alpha) {
  const x = 78;
  const w = 154;
  const h = 56;
  ctx.save();
  ctx.globalAlpha = alpha;
  roundRect(ctx, x, y, w, h, 12);
  ctx.fillStyle = 'rgba(92, 92, 96, 0.9)';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
  ctx.stroke();
  if (kind === 'coin') drawCoinIcon(ctx, x + 30, y + h / 2, 17);
  else drawLogIcon(ctx, x + 31, y + h / 2 + 1, 24);
  ctx.font = '900 30px "Lilita One", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'right';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 5;
  ctx.strokeStyle = 'rgba(40, 40, 44, 0.9)';
  const tx = x + w - 13;
  const ty = y + h / 2 + 3;
  ctx.strokeText(String(value), tx, ty);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(String(value), tx, ty);
  ctx.restore();
}

function drawLogo(ctx) {
  const text = '奔奔王国';
  const cx = 1147;
  const cy = 58;
  ctx.save();
  ctx.font = '900 49px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.translate(cx, cy);
  ctx.scale(1.02, 1);
  ctx.lineWidth = 12;
  ctx.strokeStyle = '#5b2a12';
  ctx.strokeText(text, 0, 4);
  ctx.lineWidth = 9;
  ctx.strokeStyle = '#8a4a16';
  ctx.strokeText(text, 0, 1);
  ctx.lineWidth = 5;
  ctx.strokeStyle = '#e8961f';
  ctx.strokeText(text, 0, 2);
  const g = ctx.createLinearGradient(0, -26, 0, 24);
  g.addColorStop(0, '#fff7d0');
  g.addColorStop(0.42, '#ffe487');
  g.addColorStop(0.5, '#ffc53a');
  g.addColorStop(1, '#f39a1c');
  ctx.fillStyle = g;
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = g;
  ctx.strokeText(text, 0, 0);
  ctx.fillText(text, 0, 0);
  // little ears on the last glyph
  ctx.fillStyle = '#ffe487';
  ctx.strokeStyle = '#5b2a12';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(89, -24);
  ctx.lineTo(94, -36);
  ctx.lineTo(100, -25);
  ctx.closePath();
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

function drawLegal(ctx) {
  ctx.save();
  ctx.font = '700 19px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 4;
  ctx.strokeStyle = 'rgba(30, 30, 30, 0.85)';
  const s = '广告为宣传创意，相关场景需达到一定关卡或条件后方可触发';
  ctx.strokeText(s, W / 2, 699);
  ctx.fillStyle = '#ffffff';
  ctx.fillText(s, W / 2, 699);
  ctx.restore();
}

export function drawGlobalOverlay(ctx, t) {
  const f = t * FPS;
  if (t < CUT_END) {
    drawLogo(ctx);
    if (f >= COIN_IN) drawCounter(ctx, 62, coinCount(t), 'coin', clamp(invLerp(COIN_IN, COIN_IN + 4, f), 0, 1));
    if (f >= WOOD_IN) drawCounter(ctx, 147, woodCount(t), 'wood', clamp(invLerp(WOOD_IN, WOOD_IN + 5, f), 0, 1));
  }
  drawLegal(ctx);
}
