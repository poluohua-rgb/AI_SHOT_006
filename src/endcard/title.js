import { clamp, lerp } from '../core/util.js';
import { buildLogoLetter } from '../core/logo-art.js';

// Final rectangles (1280x720 px) of each letter including outline and extrusion, landing frame, tilt.
const LETTERS = [
  { ch: '奔', box: [429, 63, 551, 188], land: 1541, rot: -0.03 },
  { ch: '奔', box: [541, 75, 653, 188], land: 1543, rot: 0.015 },
  { ch: '王', box: [648, 73, 747, 182], land: 1545.2, rot: -0.012 },
  { ch: '国', box: [744, 60, 843, 186], land: 1547.5, rot: 0.015 },
];
// vertical offset (px) around the landing frame: fast fall, small overshoot, settle
const DROP = [[-4, -310], [-3, -224], [-2, -146], [-1, -86], [0, -11], [1, 6], [2, -4], [3, 0]];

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
      art = LETTERS.map((L) => buildLogoLetter(L.ch, 2.2));
      tmp = document.createElement('canvas');
      tmp.width = art[0].main.width;
      tmp.height = art[0].main.height;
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
        tmp.width = a.face.width;
        tmp.height = a.face.height;
        tg.drawImage(a.face, 0, 0);
        tg.globalCompositeOperation = 'source-in';
        const gr = tg.createLinearGradient(cx - half * k, 0, cx + half * k, half * k * 0.7);
        gr.addColorStop(0, 'rgba(255,255,255,0)');
        gr.addColorStop(0.5, `rgba(255,255,255,${alpha})`);
        gr.addColorStop(1, 'rgba(255,255,255,0)');
        tg.fillStyle = gr;
        tg.fillRect(0, 0, tmp.width, tmp.height);
        ctx.drawImage(tmp, a.sx, a.sy, a.sw, a.sh, -w / 2, -h / 2, w, h);
      };
      if (off === 0 || frame > L.land) {
        if (glintOn) band(glintX, 46, 0.95);
        else if (frame > 1557) band(shimmerX, 90, 0.22);
      }
      ctx.restore();
    });
    if (frame >= 1545 && frame < 1605) {
      const spots = [[478, 96], [560, 68], [648, 108], [736, 72], [812, 98]];
      spots.forEach(([x, y], i) => {
        const ph = (frame * 0.55 + i * 1.7) % 5;
        const a = ph < 2.2 ? Math.sin((ph / 2.2) * Math.PI) : 0;
        if (a < 0.05) return;
        ctx.save();
        ctx.fillStyle = `rgba(255, 244, 210, ${a.toFixed(3)})`;
        ctx.translate(x, y);
        ctx.rotate(0.5);
        ctx.fillRect(-16, -2.5, 32, 5);
        ctx.fillRect(-2.5, -16, 5, 32);
        ctx.restore();
      });
    }
  }

  return { draw };
}
