// 2D overlay effects for the gameplay segment: speech bubbles with faces, alert bursts,
// help shouts, puffs, flashes, health bar, floaters. All drawn with canvas paths.
import * as THREE from 'three';
import { W, H, clamp } from '../core/util.js';

const TAU = Math.PI * 2;

export function createProjector(camera) {
  const v = new THREE.Vector3();
  return (x, y, z) => {
    v.set(x, y, z).project(camera);
    return { x: (v.x * 0.5 + 0.5) * W, y: (-v.y * 0.5 + 0.5) * H };
  };
}

function circle(ctx, x, y, r) {
  ctx.beginPath();
  ctx.arc(x, y, r, 0, TAU);
}

// --------------------------------------------------------------------------------------------- faces
function faceBase(ctx, r, kind) {
  const g = ctx.createRadialGradient(-r * 0.2, -r * 0.3, r * 0.1, 0, 0, r * 1.05);
  if (kind === 'rage') {
    g.addColorStop(0, '#ff8a3c');
    g.addColorStop(1, '#e8451a');
  } else {
    g.addColorStop(0, '#ffe566');
    g.addColorStop(0.75, '#ffc92e');
    g.addColorStop(1, '#f2a516');
  }
  circle(ctx, 0, 0, r);
  ctx.fillStyle = g;
  ctx.fill();
  if (kind === 'scared') {
    ctx.save();
    circle(ctx, 0, 0, r);
    ctx.clip();
    const b = ctx.createLinearGradient(0, -r, 0, r * 0.15);
    b.addColorStop(0, 'rgba(70,130,235,0.95)');
    b.addColorStop(1, 'rgba(70,130,235,0)');
    ctx.fillStyle = b;
    ctx.fillRect(-r, -r, 2 * r, 1.2 * r);
    ctx.restore();
  }
}

const BROWN = '#6b3a12';

function drawFace(ctx, kind, r, time) {
  faceBase(ctx, r, kind);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = BROWN;
  ctx.fillStyle = BROWN;
  ctx.lineWidth = r * 0.13;
  const ex = r * 0.38;
  const ey = -r * 0.14;
  if (kind === 'happy') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * ex, ey - r * 0.08, r * 0.1, r * 0.17, 0, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.moveTo(-r * 0.58, r * 0.12);
    ctx.quadraticCurveTo(0, r * 0.95, r * 0.58, r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.5, r * 0.15);
    ctx.quadraticCurveTo(0, r * 0.42, r * 0.5, r * 0.15);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'laugh') {
    ctx.fillStyle = '#f0b000';
    ctx.strokeStyle = '#8a5a00';
    ctx.lineWidth = r * 0.06;
    for (const s of [-1, 1]) {
      ctx.save();
      ctx.translate(s * ex, ey);
      star(ctx, 4, r * 0.22, r * 0.09, 0, 0);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }
    ctx.fillStyle = BROWN;
    ctx.strokeStyle = BROWN;
    ctx.beginPath();
    ctx.moveTo(-r * 0.6, r * 0.12);
    ctx.quadraticCurveTo(0, r * 1.0, r * 0.6, r * 0.12);
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.moveTo(-r * 0.52, r * 0.15);
    ctx.quadraticCurveTo(0, r * 0.42, r * 0.52, r * 0.15);
    ctx.closePath();
    ctx.fill();
  } else if (kind === 'strain') {
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * (ex + r * 0.18), ey - r * 0.17);
      ctx.lineTo(s * (ex - r * 0.14), ey);
      ctx.lineTo(s * (ex + r * 0.18), ey + r * 0.15);
      ctx.stroke();
    }
    ctx.lineWidth = r * 0.11;
    ctx.beginPath();
    const y = r * 0.42;
    ctx.moveTo(-r * 0.42, y);
    for (let i = 1; i <= 6; i++) ctx.lineTo(-r * 0.42 + (i * r * 0.84) / 6, y + (i % 2 ? -1 : 1) * r * 0.09);
    ctx.stroke();
  } else if (kind === 'cry') {
    ctx.lineWidth = r * 0.11;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(s * ex, ey + r * 0.02, r * 0.16, Math.PI * 1.1, Math.PI * 1.9);
      ctx.stroke();
      ctx.fillStyle = '#4aa8ff';
      ctx.fillRect(s * ex - r * 0.12, ey + r * 0.06, r * 0.24, r * 0.95);
    }
    ctx.fillStyle = BROWN;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.45, r * 0.27, r * 0.3, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(-r * 0.2, r * 0.2, r * 0.4, r * 0.1);
  } else if (kind === 'relief') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = 'rgba(255,120,90,0.55)';
      ctx.beginPath();
      ctx.ellipse(s * r * 0.56, r * 0.2, r * 0.22, r * 0.14, 0, 0, TAU);
      ctx.fill();
      ctx.beginPath();
      ctx.arc(s * ex, ey + r * 0.08, r * 0.17, Math.PI * 1.15, Math.PI * 1.85);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.16, r * 0.36, Math.PI * 0.18, Math.PI * 0.82);
    ctx.stroke();
  } else if (kind === 'scared') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(s * ex, ey, r * 0.19, r * 0.22, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = BROWN;
      circle(ctx, s * ex, ey + r * 0.02, r * 0.09);
      ctx.fill();
      ctx.lineWidth = r * 0.09;
      ctx.beginPath();
      ctx.moveTo(s * (ex - r * 0.2), ey - r * 0.36);
      ctx.lineTo(s * (ex + r * 0.16), ey - r * 0.44);
      ctx.stroke();
    }
    ctx.fillStyle = BROWN;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.5, r * 0.2, r * 0.26, 0, 0, TAU);
    ctx.fill();
  } else if (kind === 'rage') {
    ctx.strokeStyle = '#4a1608';
    ctx.fillStyle = '#4a1608';
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(s * (ex - r * 0.26), ey - r * 0.3);
      ctx.lineTo(s * (ex + r * 0.2), ey - r * 0.02);
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(s * ex, ey + r * 0.14, r * 0.1, r * 0.12, 0, 0, TAU);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(0, r * 0.72, r * 0.34, Math.PI * 1.22, Math.PI * 1.78);
    ctx.stroke();
  } else if (kind === 'scream') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(s * ex, ey, r * 0.22, r * 0.28, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = BROWN;
      circle(ctx, s * ex, ey, r * 0.08);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, r * 0.42, r * 0.28, r * 0.36, 0, 0, TAU);
    ctx.fill();
  }
  void time;
}

/** White speech bubble with a face; (x, y) is the tip of the tail. r is the bubble radius in pixels. */
export function drawBubble(ctx, x, y, kind, r = 46, alpha = 1, time = 0) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y - r * 1.32);
  ctx.beginPath();
  ctx.arc(0, 0, r, Math.PI * 0.62, Math.PI * 0.38);
  ctx.lineTo(0, r * 1.32);
  ctx.closePath();
  ctx.fillStyle = '#ffffff';
  ctx.strokeStyle = 'rgba(70,70,80,0.85)';
  ctx.lineWidth = Math.max(1.5, r * 0.06);
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  drawFace(ctx, kind, r * 0.72, time);
  ctx.restore();
}

// --------------------------------------------------------------------------------------------- alerts
function star(ctx, n, r0, r1, rot = 0, jitter = 0) {
  ctx.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = rot + (i * Math.PI) / n;
    const wob = 1 + jitter * Math.sin(i * 12.9898) * 0.5;
    const r = (i % 2 ? r1 : r0) * wob;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

/** Red spiky burst with a white "!!". */
export function drawAlert(ctx, x, y, s = 1, alpha = 1, rot = -0.12) {
  if (alpha <= 0 || s <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.scale(s, s);
  star(ctx, 9, 36, 22, 0.2, 0.25);
  ctx.fillStyle = '#e0252b';
  ctx.strokeStyle = '#8f0d14';
  ctx.lineWidth = 2.5;
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  for (const dx of [-8, 8]) {
    ctx.beginPath();
    ctx.moveTo(dx - 5.5, -20);
    ctx.lineTo(dx + 5.5, -20);
    ctx.lineTo(dx + 3, 5);
    ctx.lineTo(dx - 3, 5);
    ctx.closePath();
    ctx.fill();
    circle(ctx, dx, 14, 4.6);
    ctx.fill();
  }
  ctx.restore();
}

/** Three yellow wedges fanning upward (surprise mark). */
export function drawRays(ctx, x, y, s = 1, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#ffe81a';
  ctx.strokeStyle = '#2b1b0c';
  ctx.lineWidth = 1.5;
  for (const a of [-0.62, 0, 0.62]) {
    ctx.save();
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-4, -16);
    ctx.lineTo(-10, -52);
    ctx.lineTo(10, -52);
    ctx.lineTo(4, -16);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

/** Red "救命!" shout with spikes pointing down at the shouter. */
export function drawHelp(ctx, x, y, rot = 0, s = 1, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = '#e31b23';
  ctx.strokeStyle = '#7a0a10';
  ctx.lineWidth = 1.5;
  for (const [sx, sy, a, len] of [[-48, 16, 0.85, 38], [4, 26, 0.05, 34], [52, 14, -0.9, 38]]) {
    ctx.save();
    ctx.translate(sx, sy);
    ctx.rotate(a);
    ctx.beginPath();
    ctx.moveTo(-5.5, 0);
    ctx.lineTo(5.5, 0);
    ctx.lineTo(0, len);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.rotate(rot);
  ctx.font = '900 36px "Noto Sans SC", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = '#4a0508';
  ctx.strokeText('救命!', 0, 0);
  ctx.fillStyle = '#e31b23';
  ctx.fillText('救命!', 0, 0);
  ctx.restore();
}

// --------------------------------------------------------------------------------------------- puffs etc
export function drawPuff(ctx, x, y, r, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  const g = ctx.createRadialGradient(x - r * 0.25, y - r * 0.3, r * 0.1, x, y, r);
  g.addColorStop(0, '#ffffff');
  g.addColorStop(0.7, '#f4f1ee');
  g.addColorStop(1, '#d9d2cc');
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.restore();
}

export function drawGlow(ctx, x, y, r, alpha = 1, color = '255,255,255') {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${clamp(alpha)})`);
  g.addColorStop(0.55, `rgba(${color},${clamp(alpha) * 0.75})`);
  g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g;
  circle(ctx, x, y, r);
  ctx.fill();
  ctx.restore();
}

/** Four-point sparkle. */
export function drawSpark(ctx, x, y, r, alpha = 1, rot = 0, color = '#ffffff') {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  ctx.fillStyle = color;
  ctx.beginPath();
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    const rr = i % 2 ? r * 0.2 : r;
    if (i === 0) ctx.moveTo(Math.cos(a) * rr, Math.sin(a) * rr);
    else ctx.lineTo(Math.cos(a) * rr, Math.sin(a) * rr);
  }
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

/** Impact burst: white core with yellow jagged outline. */
export function drawImpact(ctx, x, y, r, alpha = 1, rot = 0) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  star(ctx, 11, r, r * 0.52, 0, 0.5);
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.strokeStyle = '#ffe14a';
  ctx.lineWidth = Math.max(2, r * 0.07);
  ctx.lineJoin = 'round';
  ctx.fill();
  ctx.stroke();
  ctx.restore();
}

export function drawHealthBar(ctx, x, y, frac, lag) {
  const w = 118;
  const h = 22;
  ctx.save();
  ctx.translate(x - w / 2, y - h / 2);
  ctx.beginPath();
  ctx.roundRect(0, 0, w, h, 5);
  ctx.fillStyle = '#1b1b1b';
  ctx.fill();
  const inner = w - 6;
  if (lag > frac) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(3, 3, inner * clamp(lag), h - 6, 3);
    ctx.fill();
  }
  if (frac > 0) {
    ctx.fillStyle = '#e8262b';
    ctx.beginPath();
    ctx.roundRect(3, 3, inner * clamp(frac), h - 6, 3);
    ctx.fill();
  }
  ctx.restore();
}

/** Small green "+N" resource floater with a log icon. */
export function drawFloater(ctx, x, y, text, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.font = '700 15px "Lilita One", "Noto Sans SC", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.lineJoin = 'round';
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = 'rgba(20,60,10,0.9)';
  ctx.strokeText(text, x, y);
  ctx.fillStyle = '#55f04a';
  ctx.fillText(text, x, y);
  ctx.save();
  ctx.translate(x - 11, y);
  ctx.rotate(-0.5);
  ctx.fillStyle = '#b9583c';
  ctx.strokeStyle = '#5a2a1c';
  ctx.lineWidth = 1.2;
  ctx.beginPath();
  ctx.roundRect(-8, -3.5, 16, 7, 3);
  ctx.fill();
  ctx.stroke();
  ctx.restore();
  ctx.restore();
}

/** Floating music notes on a little wavy staff. */
export function drawNotes(ctx, x, y, time, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.strokeStyle = 'rgba(255,255,255,0.75)';
  ctx.lineWidth = 1.6;
  for (let k = 0; k < 4; k++) {
    ctx.beginPath();
    for (let i = 0; i <= 20; i++) {
      const u = i / 20;
      const px = -70 + u * 150;
      const py = -60 + k * 7 + u * 62 + Math.sin(u * 5 + time * 3 + k * 0.4) * 5;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.stroke();
  }
  const note = (nx, ny, s, color) => {
    ctx.save();
    ctx.translate(nx, ny);
    ctx.scale(s, s);
    ctx.fillStyle = color;
    ctx.strokeStyle = color;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(-8, 10, 6, 4.5, -0.3, 0, TAU);
    ctx.ellipse(8, 6, 6, 4.5, -0.3, 0, TAU);
    ctx.fill();
    ctx.beginPath();
    ctx.moveTo(-3, 10);
    ctx.lineTo(-3, -12);
    ctx.lineTo(13, -16);
    ctx.lineTo(13, 6);
    ctx.stroke();
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(-3, -11);
    ctx.lineTo(13, -15);
    ctx.stroke();
    ctx.restore();
  };
  const bob = Math.sin(time * 5) * 3;
  note(-38, -32 + bob, 1.15, '#f4b9f0');
  note(34, 22 - bob, 0.85, '#f2efe6');
  ctx.restore();
}

/** Handshake icon (two clasped hands with dark cuffs, white outline). */
export function drawHandshake(ctx, x, y, s = 1, alpha = 1) {
  if (alpha <= 0 || s <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const shape = (fill, pts) => {
    ctx.beginPath();
    pts.forEach(([px, py], i) => (i ? ctx.lineTo(px, py) : ctx.moveTo(px, py)));
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  // white backing
  ctx.strokeStyle = '#ffffff';
  ctx.lineWidth = 9;
  ctx.beginPath();
  ctx.moveTo(-52, -6);
  ctx.lineTo(-22, -22);
  ctx.lineTo(18, -20);
  ctx.lineTo(52, -4);
  ctx.lineTo(44, 16);
  ctx.lineTo(12, 26);
  ctx.lineTo(-20, 24);
  ctx.lineTo(-46, 16);
  ctx.closePath();
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  // cuffs with gold studs
  shape('#3b2a22', [[-54, -10], [-36, -18], [-28, 14], [-48, 18]]);
  shape('#3b2a22', [[54, -8], [36, -18], [30, 12], [48, 18]]);
  ctx.fillStyle = '#f4b820';
  for (const [sx, sy] of [[-46, -2], [-40, 6], [46, -2], [40, 6]]) {
    ctx.beginPath();
    ctx.arc(sx, sy, 2.4, 0, TAU);
    ctx.fill();
  }
  // hands
  shape('#f7c8b4', [[-36, -18], [-8, -22], [20, -6], [26, 10], [8, 24], [-10, 20], [-28, 14]]);
  shape('#fbe3d6', [[36, -18], [10, -20], [-14, -4], [-18, 8], [-4, 14], [12, 2], [30, 12]]);
  ctx.strokeStyle = '#c98a78';
  ctx.lineWidth = 2;
  for (const dx of [-8, 0, 8]) {
    ctx.beginPath();
    ctx.moveTo(dx - 2, 10 + dx * 0.2);
    ctx.lineTo(dx + 6, 20 + dx * 0.2);
    ctx.stroke();
  }
  ctx.restore();
}

/** Red danger vignette around the screen edge. */
export function drawVignette(ctx, alpha) {
  if (alpha <= 0) return;
  ctx.save();
  const g = ctx.createRadialGradient(W / 2, H / 2, H * 0.42, W / 2, H / 2, H * 1.05);
  g.addColorStop(0, 'rgba(255,30,70,0)');
  g.addColorStop(0.42, `rgba(255,30,88,${0.16 * alpha})`);
  g.addColorStop(1, `rgba(255,20,70,${0.62 * alpha})`);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
}

/** Capture effect: a translucent box of light with streaks rising out of the ground. (x, y) = bottom centre. */
export function drawBeams(ctx, x, y, w, h, alpha, time) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, y - h, 0, y);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(225,240,255,0.22)');
  g.addColorStop(1, 'rgba(255,255,255,0.42)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 0.18);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w / 2, y - h * 0.18);
  ctx.lineTo(x + w / 2, y - h);
  ctx.lineTo(x - w / 2, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.35)';
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 0.18);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w / 2, y - h * 0.18);
  ctx.lineTo(x, y - h * 0.36);
  ctx.closePath();
  ctx.fill();
  // solid column of light up the middle of the capture volume
  const core = ctx.createLinearGradient(0, y - h, 0, y);
  core.addColorStop(0, 'rgba(255,255,255,0)');
  core.addColorStop(0.45, 'rgba(255,255,255,0.72)');
  core.addColorStop(1, 'rgba(230,242,255,0.22)');
  ctx.fillStyle = core;
  ctx.beginPath();
  ctx.moveTo(x - w * 0.08, y);
  ctx.lineTo(x + w * 0.08, y);
  ctx.lineTo(x + w * 0.18, y - h);
  ctx.lineTo(x - w * 0.18, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.lineCap = 'round';
  for (let i = 0; i < 24; i++) {
    const r1 = Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
    const r2 = Math.abs(Math.sin(i * 78.233 + 1.7) * 12345.678) % 1;
    const ph = (time * (1.1 + r2) + r1) % 1;
    const sx = x - w / 2 + w * ((i + 0.5) / 24);
    const base = y - h * 0.18 * (1 - Math.abs((i + 0.5) / 8 - 1)) - h * 0.02;
    const y0 = base - h * 0.75 * ph;
    const len = h * (0.16 + 0.22 * r2);
    const lg = ctx.createLinearGradient(0, y0 - len, 0, y0);
    lg.addColorStop(0, 'rgba(255,255,255,0)');
    lg.addColorStop(0.5, `rgba(255,255,255,${0.9 * (1 - ph)})`);
    lg.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.strokeStyle = lg;
    ctx.lineWidth = 2.5 + 2.5 * r1;
    ctx.beginPath();
    ctx.moveTo(sx, y0);
    ctx.lineTo(sx, y0 - len);
    ctx.stroke();
  }
  ctx.restore();
}

/** White foam ellipse on the water, rx/ry in pixels. */
export function drawFoam(ctx, x, y, rx, ry, alpha = 1, width = 3) {
  if (alpha <= 0 || rx < 2 || ry < 1) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(255,255,255,0.95)';
  ctx.lineWidth = width;
  ctx.beginPath();
  ctx.ellipse(0, 0, rx, ry, 0, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(186,228,255,0.8)';
  ctx.lineWidth = Math.max(1.5, width * 0.55);
  ctx.beginPath();
  ctx.ellipse(0, ry * 0.15, rx * 0.72, ry * 0.62, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/**
 * Water splash: an expanding foam ring plus white and pale-blue droplets.
 * progress 0 = impact, 1 = spent.
 */
export function drawSplash(ctx, x, y, progress, alpha = 1, seed = 1) {
  if (alpha <= 0) return;
  const p = clamp(progress);
  const ring = 36 + p * 150;
  drawFoam(ctx, x, y + 6, ring, ring * 0.38, alpha * (1 - p * 0.45), 4 + (1 - p) * 3);
  if (p < 0.65) {
    ctx.save();
    ctx.translate(x, y);
    ctx.globalAlpha *= alpha * (1 - p / 0.65);
    ctx.rotate(seed);
    star(ctx, 12, 34 + (1 - p) * 28, 12, 0.2, 0.35);
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    ctx.strokeStyle = '#9fd8ff';
    ctx.lineWidth = 3;
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.save();
  ctx.globalAlpha *= alpha;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + seed * 0.17;
    const climb = Math.sin(Math.min(1, p * 1.35) * Math.PI);
    const reach = (0.35 + ((i * 7) % 10) / 14) * (22 + p * 86);
    const px = x + Math.cos(a) * reach;
    const py = y + Math.sin(a) * reach * 0.32 - climb * (18 + (i % 5) * 9);
    const rad = (1 - p) * (3.2 + (i % 4));
    ctx.fillStyle = i % 3 === 0 ? 'rgba(180,225,255,0.95)' : '#ffffff';
    circle(ctx, px, py, Math.max(0.6, rad));
    ctx.fill();
  }
  ctx.restore();
}

/** Concentric splash ring under a coin that has hit the water. */
export function drawRipple(ctx, x, y, r, alpha = 1) {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.strokeStyle = 'rgba(255,255,255,0.92)';
  ctx.lineWidth = 2.2;
  ctx.beginPath();
  ctx.ellipse(x, y, r, r * 0.36, 0, 0, TAU);
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(x, y, r * 0.55, r * 0.2, 0, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** Soft gold disc and a bright rim, drawn under a flying coin. */
export function drawCoinGlow(ctx, x, y, r) {
  if (r < 2) return;
  drawGlow(ctx, x, y, r * 2.6, 0.72, '255,206,64');
  ctx.save();
  ctx.strokeStyle = 'rgba(255,244,190,0.95)';
  ctx.lineWidth = Math.max(1.5, r * 0.22);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.05, 0, TAU);
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,176,40,0.85)';
  ctx.lineWidth = Math.max(1, r * 0.12);
  ctx.beginPath();
  ctx.arc(x, y, r * 1.35, 0, TAU);
  ctx.stroke();
  ctx.restore();
}

/** A tumbling plank, used for smashed barricades. */
export function drawPlank(ctx, x, y, len, rot, alpha) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  const w = len;
  const h = len * 0.26;
  ctx.beginPath();
  ctx.roundRect(-w / 2, -h / 2, w, h, h * 0.45);
  ctx.fillStyle = '#c08a62';
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = '#7d5235';
  ctx.stroke();
  ctx.beginPath();
  ctx.ellipse(w / 2 - h * 0.45, 0, h * 0.28, h * 0.36, 0, 0, Math.PI * 2);
  ctx.fillStyle = '#e6c3a0';
  ctx.fill();
  ctx.restore();
}
