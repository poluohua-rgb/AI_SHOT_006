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
    ctx.fillStyle = '#3a2218';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.38, r * 0.32, r * 0.42, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ff8b9a';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.46, r * 0.16, r * 0.2, 0, 0, TAU);
    ctx.fill();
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
  } else if (kind === 'shock') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(s * ex, ey, r * 0.2, r * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = BROWN;
      circle(ctx, s * ex, ey + r * 0.02, r * 0.1);
      ctx.fill();
    }
    ctx.fillStyle = BROWN;
    ctx.beginPath();
    ctx.ellipse(0, r * 0.42, r * 0.22, r * 0.28, 0, 0, TAU);
    ctx.fill();
  } else if (kind === 'scream') {
    for (const s of [-1, 1]) {
      ctx.fillStyle = '#ffffff';
      ctx.beginPath();
      ctx.ellipse(s * r * 0.3, -r * 0.24, r * 0.18, r * 0.24, 0, 0, TAU);
      ctx.fill();
      ctx.fillStyle = '#2c241c';
      ctx.beginPath();
      ctx.ellipse(s * r * 0.3, -r * 0.22, r * 0.07, r * 0.09, 0, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = '#3a2418';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.22, r * 0.16, r * 0.22, 0, 0, TAU);
    ctx.fill();
    ctx.fillStyle = '#ffe14a';
    ctx.strokeStyle = '#9E5A14';
    ctx.lineWidth = 1.5;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(s * r * 0.46, r * 0.16, r * 0.26, r * 0.32, s * 0.35, 0, 0, TAU);
      ctx.fill();
      ctx.stroke();
    }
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
  ctx.scale(s, s * 1.6);
  ctx.fillStyle = '#ffe81a';
  ctx.strokeStyle = '#2b1b0c';
  ctx.lineWidth = 3;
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
  ctx.strokeStyle = '#240808';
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
  const blob = (dx, dy, rr) => {
    const g = ctx.createRadialGradient(x + dx - rr * 0.3, y + dy - rr * 0.35, rr * 0.1, x + dx, y + dy, rr);
    g.addColorStop(0, '#ffffff');
    g.addColorStop(0.62, '#f7f4f1');
    g.addColorStop(1, 'rgba(216,212,222,0.15)');
    ctx.fillStyle = g;
    circle(ctx, x + dx, y + dy, rr);
    ctx.fill();
  };
  blob(-r * 0.38, r * 0.08, r * 0.62);
  blob(0, -r * 0.28, r * 0.72);
  blob(r * 0.4, r * 0.06, r * 0.58);
  blob(0, r * 0.18, r * 0.48);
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

/**
 * Layered impact. `violet` is the tail slap (pale core, violet shock, gold rays, white spray).
 * `orange` is the second slap on the log bundle. `gold` is the smaller hit spark.
 */
export function drawImpact(ctx, x, y, r, alpha = 1, rot = 0, style = 'gold') {
  if (alpha <= 0 || r <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.rotate(rot);
  const burst = (n, fill, inner) => {
    ctx.beginPath();
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * TAU - Math.PI / 2;
      const jag = 0.78 + ((i * 17 + 5) % 9) / 18;
      const rr = (i % 2 ? inner : jag) * r;
      const px = Math.cos(a) * rr;
      const py = Math.sin(a) * rr * (style === 'violet' ? 0.86 : 1);
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = fill;
    ctx.fill();
  };
  if (style === 'violet') {
    ctx.beginPath();
    ctx.ellipse(0, r * 0.06, r * 0.7, r * 0.46, -0.15, 0, TAU);
    const shock = ctx.createRadialGradient(0, 0, r * 0.05, 0, 0, r * 0.72);
    shock.addColorStop(0, 'rgba(221,238,255,0.15)');
    shock.addColorStop(0.55, 'rgba(155,120,216,0.55)');
    shock.addColorStop(1, 'rgba(155,120,216,0)');
    ctx.fillStyle = shock;
    ctx.fill();
    burst(12, '#fff698', 0.22);
    ctx.beginPath();
    ctx.ellipse(0, 0, r * 0.26, r * 0.2, 0, 0, TAU);
    const core = ctx.createRadialGradient(-r * 0.06, -r * 0.06, 1, 0, 0, r * 0.28);
    core.addColorStop(0, '#ffffff');
    core.addColorStop(1, '#ddeeff');
    ctx.fillStyle = core;
    ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.92)';
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU + ((i * 3) % 5) * 0.04;
      const d = r * (0.48 + (i % 5) * 0.07);
      ctx.beginPath();
      ctx.ellipse(Math.cos(a) * d, Math.sin(a) * d * 0.72, r * 0.028, r * 0.055, a, 0, TAU);
      ctx.fill();
    }
  } else if (style === 'ice') {
    burst(10, 'rgba(186,236,255,0.95)', 0.28);
    burst(8, '#ffffff', 0.12);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.16, 0, TAU);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
  } else if (style === 'orange') {
    burst(11, '#ff8c20', 0.46);
    burst(11, '#fff4a0', 0.2);
    ctx.beginPath();
    ctx.arc(0, 0, r * 0.14, 0, TAU);
    ctx.fillStyle = '#fff8d0';
    ctx.fill();
    ctx.strokeStyle = '#ff8c20';
    ctx.lineWidth = Math.max(2, r * 0.045);
    ctx.stroke();
  } else {
    star(ctx, 11, r, r * 0.42, 0, 0.45);
    ctx.fillStyle = '#fff698';
    ctx.strokeStyle = '#ff8c20';
    ctx.lineWidth = Math.max(2, r * 0.06);
    ctx.lineJoin = 'round';
    ctx.fill();
    ctx.stroke();
  }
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
  ctx.font = '700 26px "Lilita One", "Noto Sans SC", sans-serif';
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

/** Three curled notes with a cyan ribbon, gone before the slap. */
export function drawNotes(ctx, x, y, time, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  ctx.lineCap = 'round';
  ctx.strokeStyle = 'rgba(168,232,255,0.9)';
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  for (let i = 0; i <= 28; i++) {
    const u = i / 28;
    const px = -46 + u * 96;
    const py = Math.sin(u * 7 + time * 4) * 14 + (u - 0.5) * 8;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.strokeStyle = 'rgba(255,184,208,0.75)';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  for (let i = 0; i <= 22; i++) {
    const u = i / 22;
    const px = -30 + u * 70;
    const py = Math.sin(u * 5 + time * 3.2 + 1) * 10 - 16;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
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
  note(-34, -10 + bob, 0.72, '#ffffff');
  note(-2, 8 - bob * 0.6, 0.84, '#a8e8ff');
  note(30, -6 + bob * 0.4, 0.7, '#ffb8d0');
  ctx.restore();
}

/** Shaded comic handshake: ink outline, peach hands, gold-studded cuffs. About 160×130 at scale 1.6. */
export function drawHandshake(ctx, x, y, s = 1, alpha = 1) {
  if (alpha <= 0 || s <= 0) return;
  ctx.save();
  ctx.globalAlpha *= alpha;
  ctx.translate(x, y);
  // Opaque clasp is about 153×100 at s=1, centred on the anchor.
  ctx.scale(s, s);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  const halo = ctx.createRadialGradient(0, 0, 24, 0, 0, 100);
  halo.addColorStop(0, 'rgba(255,255,255,0.5)');
  halo.addColorStop(0.5, 'rgba(255,255,255,0.14)');
  halo.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.ellipse(0, 2, 98, 68, 0, 0, TAU);
  ctx.fill();
  // ref f=176-184 (5x crop): level emoji clasp between two tilted metallic cuffs with gold hex studs; the
  // right hand's fingers wrap down-left over the left hand, the left thumb lies along the top
  const INKC = '#1e1214';
  const cuff = (sx) => {
    ctx.save();
    ctx.translate(sx * 56, -6);
    ctx.rotate(sx * -0.42);
    const g = ctx.createLinearGradient(0, -30, 0, 30);
    g.addColorStop(0, '#dccbcf');
    g.addColorStop(0.45, '#9c8486');
    g.addColorStop(1, '#5e3a30');
    ctx.fillStyle = g;
    ctx.strokeStyle = INKC;
    ctx.lineWidth = 3.6;
    ctx.beginPath();
    ctx.roundRect(-20, -30, 40, 60, 9);
    ctx.fill();
    ctx.stroke();
    const sg = ctx.createLinearGradient(0, -9, 0, 9);
    sg.addColorStop(0, '#ffdc56');
    sg.addColorStop(1, '#d08a10');
    ctx.fillStyle = sg;
    ctx.strokeStyle = '#7a4a08';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    for (let i = 0; i < 6; i++) ctx.lineTo(Math.cos((i / 6) * TAU) * 9, 2 + Math.sin((i / 6) * TAU) * 9);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  };
  cuff(-1);
  cuff(1);
  const skin = ctx.createLinearGradient(0, -30, 0, 46);
  skin.addColorStop(0, '#fff0ea');
  skin.addColorStop(0.45, '#fcd6cc');
  skin.addColorStop(1, '#eba292');
  ctx.fillStyle = skin;
  ctx.strokeStyle = INKC;
  ctx.lineWidth = 3.6;
  ctx.beginPath();
  ctx.moveTo(-38, -20);
  ctx.bezierCurveTo(-16, -30, 14, -30, 36, -22);
  ctx.lineTo(42, 18);
  ctx.bezierCurveTo(30, 34, 12, 46, -6, 46);
  ctx.bezierCurveTo(-22, 46, -34, 40, -40, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();
  // left hand's lower fingers peeking out under the clasp
  for (const [fx, fy] of [[-30, 36], [-17, 43]]) {
    ctx.beginPath();
    ctx.ellipse(fx, fy, 9, 6, 0.5, 0, TAU);
    ctx.fill();
    ctx.stroke();
  }
  // right hand's fingers: creases running down-left
  ctx.strokeStyle = '#a85448';
  ctx.lineWidth = 2.6;
  for (const k of [0, 1, 2]) {
    ctx.beginPath();
    ctx.moveTo(30 - k * 3, 2 + k * 10);
    ctx.quadraticCurveTo(12 - k * 3, 14 + k * 9, -2 - k * 5, 30 + k * 6);
    ctx.stroke();
  }
  // left thumb along the top with its shadow underneath
  ctx.strokeStyle = 'rgba(176,92,80,0.75)';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(-22, -4);
  ctx.quadraticCurveTo(0, 2, 18, -6);
  ctx.stroke();
  ctx.fillStyle = '#ffe6de';
  ctx.beginPath();
  ctx.ellipse(-2, -11, 19, 7, 0.12, 0, TAU);
  ctx.fill();
  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.beginPath();
  ctx.ellipse(-16, -18, 9, 3.2, -0.15, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Red danger vignette around the screen edge. `edges` scales each side (default 1). */
export function drawVignette(ctx, alpha, edges = {}) {
  if (alpha <= 0) return;
  const e = { top: 1, bottom: 1, left: 1, right: 1, ...edges };
  ctx.save();
  const band = (k, x, y, w, h, x0, y0, x1, y1) => {
    const a = alpha * e[k];
    if (a <= 0.01) return;
    const g = ctx.createLinearGradient(x0, y0, x1, y1);
    g.addColorStop(0, `rgba(230,28,52,${0.92 * a})`);
    g.addColorStop(0.55, `rgba(230,28,52,${0.4 * a})`);
    g.addColorStop(1, 'rgba(230,28,52,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, h);
  };
  band('top', 0, 0, W, 88, 0, 0, 0, 88);
  band('bottom', 0, H - 88, W, 88, 0, H, 0, H - 88);
  band('left', 0, 0, 86, H, 0, 0, 86, 0);
  band('right', W - 88, 0, 88, H, W, 0, W - 88, 0);
  ctx.restore();
}

/** Soft ground-layer conversion halo with bright vertical ribbons (no roof wireframe). */
export function drawPillars(ctx, x, y, w, h, n = 5, alpha = 1) {
  if (alpha <= 0) return;
  ctx.save();
  const gy = y + h * 0.08;
  ctx.globalCompositeOperation = 'lighter';
  ctx.globalAlpha *= alpha * 0.72;
  const glow = ctx.createRadialGradient(x, gy, 4, x, gy, Math.max(w, h) * 0.68);
  glow.addColorStop(0, 'rgba(255,255,255,0.62)');
  glow.addColorStop(0.35, 'rgba(200,232,255,0.5)');
  glow.addColorStop(0.7, 'rgba(168,216,255,0.28)');
  glow.addColorStop(1, 'rgba(232,244,255,0)');
  ctx.fillStyle = glow;
  ctx.beginPath();
  ctx.ellipse(x, gy, w * 0.5, h * 0.4, 0, 0, Math.PI * 2);
  ctx.fill();
  const ribbons = Math.min(n, 12);
  for (let i = 0; i < ribbons; i++) {
    const u = ribbons === 1 ? 0.5 : i / (ribbons - 1);
    const px = x - w * 0.34 + w * 0.68 * u;
    const rw = 22 + (i % 3) * 11;
    const y0 = y - h * 1.05;
    const y1 = y + h * 0.15;
    const g = ctx.createLinearGradient(px, y0, px, y1);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(0.22, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(200,238,255,0.82)');
    g.addColorStop(0.72, 'rgba(128,208,255,0.55)');
    g.addColorStop(1, 'rgba(168,216,255,0)');
    const ribbonA = alpha * 0.92;
    ctx.globalAlpha = ribbonA;
    ctx.fillStyle = g;
    ctx.fillRect(px - rw / 2, y0, rw, y1 - y0);
    ctx.globalAlpha = ribbonA * 0.65;
    ctx.fillStyle = 'rgba(255,255,255,0.85)';
    ctx.fillRect(px - Math.max(3, rw * 0.14), y0 + (y1 - y0) * 0.18, Math.max(6, rw * 0.28), (y1 - y0) * 0.72);
  }
  ctx.restore();
}

/** Capture effect: a translucent box of light with streaks rising out of the ground. (x, y) = bottom centre. */
export function drawBeams(ctx, x, y, w, h, alpha, time) {
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  const g = ctx.createLinearGradient(0, y - h, 0, y);
  g.addColorStop(0, 'rgba(255,255,255,0)');
  g.addColorStop(0.55, 'rgba(225,240,255,0.06)');
  g.addColorStop(1, 'rgba(255,255,255,0.12)');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x - w / 2, y - h * 0.18);
  ctx.lineTo(x, y);
  ctx.lineTo(x + w / 2, y - h * 0.18);
  ctx.lineTo(x + w / 2, y - h);
  ctx.lineTo(x - w / 2, y - h);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = 'rgba(184,168,255,0.9)';
  ctx.lineWidth = 3;
  ctx.strokeRect(x - w / 2, y - h * 0.28, w, h * 0.16);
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
  core.addColorStop(0.4, 'rgba(255,255,255,0.85)');
  core.addColorStop(0.72, 'rgba(60,152,255,0.55)');
  core.addColorStop(1, 'rgba(230,242,255,0.18)');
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

/**
 * Screen-locked crocodile slap. (x, y) is the snout at f=48. The ring grows
 * east for four frames, then the middle stays ice-blue and the spray drifts right.
 */
export function drawSlap(ctx, x, y, frame) {
  const k = frame - 48;
  if (k < 0 || k > 8) return;
  ctx.save();
  // f=48-51: jagged white core travels east from x=721 to x=804, around a
  // hollow ice-blue centre. f=52-56: that core breaks into a diagonal wake.
  if (k <= 3) {
    // Sheet centres: f=49 (738,378), f=50 (778,380), f=51 (812,378).
    const pts = [[718, 374], [738, 378], [778, 380], [812, 378]];
    const [cx, cy] = pts[k];
    ctx.fillStyle = 'rgba(254,249,202,0.94)';
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU + 0.2;
      const inner = 34 + (i % 3) * 4;
      const outer = 92 + (i % 4) * 16;
      const w = 0.16 + (i % 2) * 0.05;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(a - w) * inner, cy + Math.sin(a - w) * inner * 0.72);
      ctx.lineTo(cx + Math.cos(a) * outer, cy + Math.sin(a) * outer * 0.7);
      ctx.lineTo(cx + Math.cos(a + w) * inner, cy + Math.sin(a + w) * inner * 0.72);
      ctx.closePath();
      ctx.fill();
    }
    ctx.fillStyle = 'rgba(252,254,250,0.95)';
    ctx.beginPath();
    const n = 16;
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU - 0.3;
      const rad = i % 2 ? 58 : 40;
      const px = cx + Math.cos(a) * rad;
      const py = cy + Math.sin(a) * rad * 0.78;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fill();
    // The centre stays hollow ice-blue once the burst is open.
    if (k >= 2) {
      ctx.fillStyle = 'rgba(198,216,236,0.55)';
      ctx.beginPath();
      ctx.ellipse(cx, cy + 2, 22, 16, 0, 0, TAU);
      ctx.fill();
    }
  } else {
    const u = (k - 4) / 4;
    const alpha = Math.max(0.55, 0.95 - u * 0.35);
    ctx.fillStyle = `rgba(252,254,250,${alpha})`;
    for (let i = 0; i < 9; i++) {
      const t = i / 8;
      const x = 775 + t * 165;
      const y = 310 + t * 145;
      const rx = 22 - t * 10;
      const ry = 16 - t * 7;
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, 0.7, 0, TAU);
      ctx.fill();
    }
    ctx.fillStyle = `rgba(254,249,202,${alpha})`;
    for (let i = 0; i < 14; i++) {
      const t = i / 13;
      const dx = 790 + t * 150 + ((i * 17) % 13) - 6;
      const dy = 325 + t * 125 + ((i * 9) % 11) - 5;
      ctx.beginPath();
      ctx.ellipse(dx, dy, 5 + (i % 3), 8, 0.6, 0, TAU);
      ctx.fill();
    }
  }
  void x;
  void y;
  ctx.restore();
}

/**
 * Tail-slap foam: a white crown of blobs and jagged streaks, not a flat ring.
 * (x, y) is the waterline. progress 0 = impact, 1 = spent.
 */
export function drawFoamCrown(ctx, x, y, progress, alpha = 1, scale = 1) {
  if (alpha <= 0) return;
  const p = clamp(progress);
  const rise = Math.sin(Math.min(1, p * 1.15) * Math.PI);
  const fade = alpha * (1 - p * 0.35);
  const s = scale;
  ctx.save();
  ctx.globalAlpha *= fade * 0.55;
  const blobs = [
    [0, 22, 64, 18, 0.45],
    [0, 4, 54, 22, 0.55],
    [-34, -6, 32, 16, 0.4],
    [32, -4, 30, 14, 0.4],
    [-8, -16 - 40 * rise, 36, 22, 0.5],
    [16, -28 - 30 * rise, 26, 16, 0.4],
    [0, -70 * rise - 12, 16, 12, 0.35],
  ];
  for (const [dx, dy, rx, ry, a] of blobs) {
    const g = ctx.createRadialGradient(x + dx * s, y + dy * s, 2, x + dx * s, y + dy * s, Math.max(rx, ry) * s);
    g.addColorStop(0, `rgba(255,255,255,${a})`);
    g.addColorStop(0.4, `rgba(236,248,255,${a * 0.72})`);
    g.addColorStop(1, 'rgba(180,220,255,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.ellipse(x + dx * s, y + dy * s, rx * s * (0.85 + 0.2 * rise), ry * s, 0, 0, TAU);
    ctx.fill();
  }
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  for (let i = 0; i < 11; i++) {
    const ang = -Math.PI / 2 + (i - 5) * 0.2;
    const len = (36 + (i % 4) * 18) * (0.4 + 0.7 * rise) * s;
    ctx.strokeStyle = i % 2 === 0 ? 'rgba(255,255,255,0.95)' : 'rgba(190,230,255,0.8)';
    ctx.lineWidth = 2.2 + (i % 3) * 1.4;
    ctx.beginPath();
    const x0 = x + Math.cos(ang) * 10 * s;
    const y0 = y + Math.sin(ang) * 6 * s;
    const kink = (i % 2 === 0 ? 10 : -10) * (1 - p) * s;
    ctx.moveTo(x0, y0);
    ctx.lineTo(x + Math.cos(ang) * len * 0.5 + kink, y + Math.sin(ang) * len * 0.55);
    ctx.lineTo(x + Math.cos(ang) * len, y + Math.sin(ang) * len);
    ctx.stroke();
  }
  for (let i = 0; i < 8; i++) {
    const a = -2.4 + i * 0.55;
    const reach = (18 + (i % 4) * 12 + rise * 20) * s;
    ctx.fillStyle = i % 3 === 0 ? 'rgba(170,220,255,0.9)' : '#ffffff';
    circle(ctx, x + Math.cos(a) * reach * 0.7, y - (20 + rise * (16 + (i % 3) * 14)) * s + Math.sin(a) * 8 * s, (2.2 + (i % 3)) * s);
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

/** A gold coin with a crown face and a soft halo, drawn over the flying mesh. */
export function drawGoldCoin(ctx, x, y, r, spin = 0) {
  if (r < 2) return;
  ctx.save();
  ctx.strokeStyle = 'rgba(202,119,84,0.9)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(x, y, r * 1.12, 0, TAU);
  ctx.stroke();
  ctx.restore();
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(spin * 0.15);
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, TAU);
  ctx.fillStyle = '#CA7754';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.84, 0, TAU);
  const face = ctx.createRadialGradient(-r * 0.28, -r * 0.32, r * 0.08, 0, 0, r * 0.9);
  face.addColorStop(0, '#f6c492');
  face.addColorStop(0.42, '#F0B97D');
  face.addColorStop(1, '#c97a52');
  ctx.fillStyle = face;
  ctx.fill();
  ctx.strokeStyle = '#f3c79a';
  ctx.lineWidth = Math.max(1.2, r * 0.08);
  ctx.beginPath();
  ctx.arc(0, 0, r * 0.72, 0, TAU);
  ctx.stroke();
  ctx.fillStyle = '#b06a48';
  ctx.beginPath();
  const w = r * 0.34;
  const h = r * 0.28;
  ctx.moveTo(-w, h * 0.7);
  ctx.lineTo(-w, -h * 0.15);
  ctx.lineTo(-w * 0.5, -h * 0.45);
  ctx.lineTo(0, -h);
  ctx.lineTo(w * 0.5, -h * 0.45);
  ctx.lineTo(w, -h * 0.15);
  ctx.lineTo(w, h * 0.7);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = 'rgba(255,250,220,0.85)';
  ctx.beginPath();
  ctx.ellipse(-r * 0.22, -r * 0.28, r * 0.16, r * 0.07, -0.6, 0, TAU);
  ctx.fill();
  ctx.restore();
}

/** Yellow rim around a flying log, plus the chop sparkles. A tight box hid under the mesh. */
export function drawLogGlow(ctx, x, y, len) {
  if (len < 4) return;
  drawGlow(ctx, x, y, len * 0.55, 0.4, '255,210,60');
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-0.55);
  ctx.strokeStyle = 'rgba(255,244,190,0.9)';
  ctx.lineWidth = Math.max(2, len * 0.12);
  ctx.beginPath();
  ctx.roundRect(-len * 0.55, -len * 0.14, len * 1.1, len * 0.28, 3);
  ctx.stroke();
  ctx.restore();
  drawSpark(ctx, x - len * 0.1, y - len * 0.48, len * 0.4, 1, 0.3, '#fff8d0');
  drawSpark(ctx, x + len * 0.42, y - len * 0.05, len * 0.26, 0.9, 0.8, '#ffe14a');
  drawSpark(ctx, x - len * 0.3, y + len * 0.12, len * 0.18, 0.75, 1.1, '#ffffff');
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
