import { clamp, lerp } from '../core/util.js';

// Final rectangles (1280x720 px) of each letter including outline and extrusion, landing frame, tilt.
const LETTERS = [
  { ch: '奔', box: [429, 63, 546, 186], land: 1541, rot: -0.03 },
  { ch: '奔', box: [543, 74, 651, 188], land: 1543, rot: 0.015 },
  { ch: '王', box: [650, 71, 742, 174], land: 1545.2, rot: -0.012 },
  { ch: '国', box: [746, 60, 845, 187], land: 1547.5, rot: 0.015, crown: true },
];
// vertical offset (px) around the landing frame: fast fall, small overshoot, settle
const DROP = [[-4, -310], [-3, -224], [-2, -146], [-1, -86], [0, -11], [1, 6], [2, -4], [3, 0]];

const FONT = '900 220px "Noto Sans SC", "Noto Sans CJK SC", "Microsoft YaHei", sans-serif';
const SIZE_W = 440;
const SIZE_H = 480;
const FAT = 3.5;
const OUTLINE = 9;
const EXTRUDE = 18;

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

function buildLetter({ ch, crown }) {
  const main = makeCanvas(SIZE_W, SIZE_H);
  const face = makeCanvas(SIZE_W, SIZE_H);
  const g = main.getContext('2d');
  const f = face.getContext('2d');
  const cx = SIZE_W / 2;
  const base = 330;
  for (const c of [g, f]) {
    c.font = FONT;
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.lineJoin = 'round';
    c.lineCap = 'round';
  }
  const mt = g.measureText(ch);
  const left = cx - mt.actualBoundingBoxLeft;
  const right = cx + mt.actualBoundingBoxRight;
  const top = base - mt.actualBoundingBoxAscent;
  const bottom = base + mt.actualBoundingBoxDescent;
  const w = right - left;
  const crownPath = (c, dx, dy) => {
    const P = [[0.36, 0.06], [0.4, -0.15], [0.56, -0.04], [0.71, -0.22], [0.86, -0.05], [1.01, -0.16], [1.01, 0.08]];
    c.beginPath();
    P.forEach(([u, v], i) => {
      const x = left + u * w + dx;
      const y = top + v * w + dy;
      if (i === 0) c.moveTo(x, y);
      else c.lineTo(x, y);
    });
    c.closePath();
  };
  const draw = (c, dx, dy, lw, style) => {
    c.fillStyle = style;
    c.strokeStyle = style;
    c.lineWidth = lw;
    c.strokeText(ch, cx + dx, base + dy);
    c.fillText(ch, cx + dx, base + dy);
    if (crown) {
      crownPath(c, dx, dy);
      c.stroke();
      c.fill();
    }
  };
  const ex = 3.5 / EXTRUDE;
  for (let i = 0; i <= EXTRUDE; i++) draw(g, i * ex, i, FAT + OUTLINE * 2, '#5e2b10');
  const side = g.createLinearGradient(0, top, 0, bottom + EXTRUDE);
  side.addColorStop(0, '#e0892c');
  side.addColorStop(0.5, '#c86c20');
  side.addColorStop(1, '#93431a');
  for (let i = EXTRUDE; i >= 1; i--) draw(g, i * ex, i, FAT, side);

  const y0 = top - FAT / 2 - (crown ? w * 0.12 : 0);
  const y1 = bottom + FAT / 2;
  const grad = f.createLinearGradient(0, y0, 0, y1);
  grad.addColorStop(0, '#fff6b4');
  grad.addColorStop(0.28, '#ffe870');
  grad.addColorStop(0.49, '#ffd848');
  grad.addColorStop(0.55, '#fcbc30');
  grad.addColorStop(0.84, '#f6a425');
  grad.addColorStop(1, '#ee8f1e');
  draw(f, 0, 0, FAT, '#fffde0');
  f.globalCompositeOperation = 'source-atop';
  draw(f, 0, 4, FAT, grad);
  // soft glossy sheen on the upper left of every letter
  const sheen = f.createRadialGradient(left + w * 0.3, top + (bottom - top) * 0.2, 4, left + w * 0.3, top + (bottom - top) * 0.2, w * 0.6);
  sheen.addColorStop(0, 'rgba(255,255,255,0.32)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  f.fillStyle = sheen;
  f.fillRect(0, 0, SIZE_W, SIZE_H);
  f.globalCompositeOperation = 'source-over';
  g.drawImage(face, 0, 0);

  // tight bounds of the finished artwork
  const data = g.getImageData(0, 0, SIZE_W, SIZE_H).data;
  let bx0 = SIZE_W;
  let by0 = SIZE_H;
  let bx1 = 0;
  let by1 = 0;
  for (let y = 0; y < SIZE_H; y++) {
    for (let x = 0; x < SIZE_W; x++) {
      if (data[(y * SIZE_W + x) * 4 + 3] > 24) {
        if (x < bx0) bx0 = x;
        if (x > bx1) bx1 = x;
        if (y < by0) by0 = y;
        if (y > by1) by1 = y;
      }
    }
  }
  return { main, face, sx: bx0, sy: by0, sw: bx1 - bx0 + 1, sh: by1 - by0 + 1 };
}

function dropOffset(rel) {
  if (rel < DROP[0][0] - 0.5) return null;
  if (rel >= DROP[DROP.length - 1][0]) return 0;
  if (rel <= DROP[0][0]) return DROP[0][1];
  for (let i = 1; i < DROP.length; i++) {
    if (rel <= DROP[i][0]) return lerp(DROP[i - 1][1], DROP[i][1], rel - DROP[i - 1][0]);
  }
  return 0;
}

export function createTitle() {
  let art = null;
  let tmp = null;

  function draw(ctx, t) {
    const frame = t * 30;
    if (frame < LETTERS[0].land - 4.6) return;
    if (!art) {
      art = LETTERS.map(buildLetter);
      tmp = makeCanvas(SIZE_W, SIZE_H);
    }
    const tg = tmp.getContext('2d');
    // glint: a slanted white band sweeping left to right once, then a faint slow shimmer
    const sweep = (frame - 1549) / 7.5;
    const glintX = lerp(380, 900, sweep);
    const glintOn = sweep > -0.1 && sweep < 1.1;
    const shimmerX = 640 + Math.sin(t * 1.3 + 0.6) * 260;

    LETTERS.forEach((L, i) => {
      const off = dropOffset(frame - L.land);
      if (off === null) return;
      const a = art[i];
      const [x0, y0, x1, y1] = L.box;
      const w = x1 - x0;
      const h = y1 - y0;
      const cxp = (x0 + x1) / 2;
      const cyp = (y0 + y1) / 2 + off;
      const squash = off > 0 ? 1 - off * 0.006 : 1;
      ctx.save();
      ctx.translate(cxp, cyp + (h * (1 - squash)) / 2);
      ctx.rotate(L.rot + clamp(-off / 300, 0, 1) * (i % 2 ? 0.1 : -0.1));
      ctx.scale(1 + (1 - squash) * 0.6, squash);
      ctx.shadowColor = 'rgba(20,12,30,0.38)';
      ctx.shadowBlur = 9;
      ctx.shadowOffsetY = 5;
      ctx.drawImage(a.main, a.sx, a.sy, a.sw, a.sh, -w / 2, -h / 2, w, h);
      ctx.shadowColor = 'transparent';

      const band = (centreX, half, alpha) => {
        // band position expressed in the letter's source pixels
        const k = a.sw / w;
        const cx = a.sx + (centreX - x0) * k;
        tg.globalCompositeOperation = 'source-over';
        tg.clearRect(0, 0, SIZE_W, SIZE_H);
        tg.drawImage(a.face, 0, 0);
        tg.globalCompositeOperation = 'source-in';
        const gr = tg.createLinearGradient(cx - half * k, 0, cx + half * k, half * k * 0.7);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        tg.fillStyle = gr;
        tg.fillRect(0, 0, SIZE_W, SIZE_H);
        ctx.drawImage(tmp, a.sx, a.sy, a.sw, a.sh, -w / 2, -h / 2, w, h);
      };
      if (off === 0 || frame > L.land) {
        if (glintOn) band(glintX, 46, 0.95);
        else if (frame > 1557) band(shimmerX, 90, 0.22);
      }
      ctx.restore();
    });
  }

  return { draw };
}
