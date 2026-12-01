// Block lettering of the 奔奔王国 logo, shared by the top-right badge and the end-card title.
// Glyphs are square-capped thick strokes on a 100-unit grid (y down), not a font, so the chunky
// game-logo shapes (short counters, crown tab on 国) survive at any size.

const GLYPHS = {
  奔: {
    w: 100,
    h: 106,
    strokes: [
      [17, [49, 8.5], [50.5, 15]],
      [17, [8.5, 21], [91.5, 21]],
      [17, [45, 27], [12, 50]],
      [17, [55, 27], [89, 48]],
      [14, [33, 47], [67, 47]],
      [15, [50, 47], [50, 72]],
      [17, [8.5, 74], [91.5, 74]],
      [16, [33, 57], [33, 91], [24, 98.5]],
      [16, [75, 57], [75, 98]],
    ],
  },
  王: {
    w: 100,
    h: 97,
    strokes: [
      [21, [12, 10.5], [86, 10.5]],
      [19, [18, 49], [84, 49]],
      [21, [10.5, 86], [89.5, 86]],
      [20, [53, 10], [53, 86]],
    ],
  },
  国: {
    w: 101,
    h: 120,
    loops: [[18, [9, 29], [91, 29], [91, 110], [9, 110]]],
    polys: [[[46, 22], [49, 2], [62, 11], [77, 1], [88, 13], [101, 18], [100, 31], [46, 31]]],
    strokes: [
      [12, [30, 48], [67, 48]],
      [12, [32, 69], [63, 69]],
      [12, [29, 89], [68, 89]],
      [13, [46.5, 48], [46.5, 89]],
      [11, [60.5, 78], [65.5, 81]],
    ],
  },
};

const FAT = 1.16;

export const glyphSize = (ch) => GLYPHS[ch];

/** Fill glyph `ch` with its top-left at (x, y), `s` px per unit, grown outward by `grow` px. */
export function drawGlyph(c, ch, x, y, s, grow, style) {
  const G = GLYPHS[ch];
  c.save();
  c.translate(x, y);
  c.scale(s, s);
  c.fillStyle = style;
  c.strokeStyle = style;
  const g = grow / s;
  c.lineCap = 'square';
  c.lineJoin = 'miter';
  for (const [t, ...pts] of G.strokes || []) {
    c.lineWidth = t * FAT + 2 * g;
    c.beginPath();
    pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.stroke();
  }
  for (const [t, ...pts] of G.loops || []) {
    c.lineWidth = t * FAT + 2 * g;
    c.beginPath();
    pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.closePath();
    c.stroke();
  }
  c.lineJoin = 'round';
  for (const pts of G.polys || []) {
    c.beginPath();
    pts.forEach(([px, py], i) => (i ? c.lineTo(px, py) : c.moveTo(px, py)));
    c.closePath();
    c.fill();
    if (g > 0) {
      c.lineWidth = 2 * g;
      c.stroke();
    }
  }
  c.restore();
}

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * One finished letter: dark outline around face + extrusion, orange-brown extrusion falling down
 * and slightly right, cream-over-gold face with a hard horizon at mid height and a soft sheen.
 * `s` is px per glyph unit. Returns the art canvas, the face-only canvas and the art's tight bounds.
 */
export function buildLogoLetter(ch, s = 2.2) {
  const G = GLYPHS[ch];
  const OUT = 4.2 * s;
  const EXT = Math.max(2, Math.round(9 * s));
  const pad = Math.ceil(OUT + EXT + 6 * s);
  const W = Math.ceil(G.w * s + pad * 2);
  const H = Math.ceil(G.h * s + pad * 2);
  const main = makeCanvas(W, H);
  const face = makeCanvas(W, H);
  const g = main.getContext('2d');
  const f = face.getContext('2d');
  const x0 = pad;
  const y0 = pad - 2 * s;
  const ex = (1.6 * s) / EXT;

  for (let i = 0; i <= EXT; i++) drawGlyph(g, ch, x0 + i * ex, y0 + i, s, OUT, '#43190a');
  // gradients live in glyph units because drawGlyph draws under a translate + scale
  const side = g.createLinearGradient(0, 0, 0, G.h);
  side.addColorStop(0, '#f39a34');
  side.addColorStop(0.45, '#d9702a');
  side.addColorStop(1, '#a3401c');
  for (let i = EXT; i >= 1; i--) drawGlyph(g, ch, x0 + i * ex, y0 + i, s, 0, side);
  drawGlyph(g, ch, x0 + 0.6 * ex, y0 + 0.9, s, 0.35 * s, '#ffb43c');

  const top = y0;
  const grad = f.createLinearGradient(0, 0, 0, G.h);
  grad.addColorStop(0, '#f7ee92');
  grad.addColorStop(0.25, '#fcf8a8');
  grad.addColorStop(0.4, '#fefbd0');
  grad.addColorStop(0.455, '#fffbe6');
  grad.addColorStop(0.47, '#eda24c');
  grad.addColorStop(0.53, '#f4b83d');
  grad.addColorStop(0.78, '#fbcc48');
  grad.addColorStop(0.93, '#f9d46a');
  grad.addColorStop(1, '#f2c45c');
  drawGlyph(f, ch, x0, y0, s, 0, '#fff8d8');
  f.globalCompositeOperation = 'source-atop';
  drawGlyph(f, ch, x0, y0 + 0.6 * s, s, 0, grad);
  const cx = x0 + G.w * s * 0.32;
  const cy = top + G.h * s * 0.22;
  const sheen = f.createRadialGradient(cx, cy, 2 * s, cx, cy, G.w * s * 0.62);
  sheen.addColorStop(0, 'rgba(255,255,255,0.16)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  f.fillStyle = sheen;
  f.fillRect(0, 0, W, H);
  f.globalCompositeOperation = 'source-over';
  g.drawImage(face, 0, 0);

  const data = g.getImageData(0, 0, W, H).data;
  let bx0 = W;
  let by0 = H;
  let bx1 = 0;
  let by1 = 0;
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      if (data[(y * W + x) * 4 + 3] > 24) {
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
    }
  }
  return { main, face, sx: bx0, sy: by0, sw: bx1 - bx0 + 1, sh: by1 - by0 + 1 };
}

// Final rectangles (1280x720 px) of the top-right badge letters, outline and extrusion included.
const BADGE = [
  { ch: '奔', box: [1045, 27, 1103, 88], rot: -0.03 },
  { ch: '奔', box: [1100, 32, 1156, 88], rot: 0.015 },
  { ch: '王', box: [1153, 33, 1203, 85], rot: -0.012 },
  { ch: '国', box: [1197, 25, 1253, 91], rot: 0.015 },
];
let badge = null;

/** The 奔奔王国 badge in the top-right corner of the gameplay and city shots. */
export function drawLogoBadge(ctx) {
  if (!badge) {
    badge = makeCanvas(260, 100);
    const b = badge.getContext('2d');
    b.imageSmoothingQuality = 'high';
    for (const L of BADGE) {
      const a = buildLogoLetter(L.ch, 1.1);
      const [x0, y0, x1, y1] = L.box;
      b.save();
      b.translate((x0 + x1) / 2 - 1020, (y0 + y1) / 2 - 10);
      b.rotate(L.rot);
      b.drawImage(a.main, a.sx, a.sy, a.sw, a.sh, -(x1 - x0) / 2, -(y1 - y0) / 2, x1 - x0, y1 - y0);
      b.restore();
    }
  }
  ctx.save();
  ctx.shadowColor = 'rgba(20,12,30,0.35)';
  ctx.shadowBlur = 5;
  ctx.shadowOffsetY = 2;
  ctx.drawImage(badge, 1020, 10);
  ctx.restore();
}
