#!/usr/bin/env node
// Headless capture of the recreation: stills, reference comparison sheets, or the full video.
//
//   node scripts/capture.mjs --stills 4.5,17.5 [--out out]           out/still-4.50.png ...
//   node scripts/capture.mjs --sheet out/cmp.png --ref ref.mp4 4.5,17.5   rows of  reference | recreation
//   node scripts/capture.mjs --video out/recreation.mp4 [--from 0 --to 53.5] [--no-audio]
//   node scripts/capture.mjs --page "preview.html?m=buildings.tower" --stills 0 --out out/prev
//
// Needs a running dev or preview server (--url, default http://127.0.0.1:5173/), Chrome and ffmpeg.
import puppeteer from 'puppeteer-core';
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opt = { url: 'http://127.0.0.1:5173/', out: 'out', page: 'index.html', from: 0, to: null, audio: true, times: [] };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--url') opt.url = argv[++i];
  else if (a === '--out') opt.out = argv[++i];
  else if (a === '--page') opt.page = argv[++i];
  else if (a === '--stills') opt.times.push(...argv[++i].split(',').map(Number));
  else if (a === '--sheet') opt.sheet = argv[++i];
  else if (a === '--ref') opt.ref = argv[++i];
  else if (a === '--video') opt.video = argv[++i];
  else if (a === '--from') opt.from = parseFloat(argv[++i]);
  else if (a === '--to') opt.to = parseFloat(argv[++i]);
  else if (a === '--no-audio') opt.audio = false;
  else if (a === '--wav') opt.wavFile = argv[++i];
  else if (a === '--cols') opt.cols = parseInt(argv[++i], 10);
  else if (/^[\d.,]+$/.test(a)) opt.times.push(...a.split(',').map(Number));
  else {
    console.error(`unknown argument ${a}`);
    process.exit(1);
  }
}

function findChrome() {
  const c = [
    process.env.CHROME_PATH,
    '/usr/local/bin/google-chrome',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean);
  const hit = c.find((p) => existsSync(p));
  if (!hit) throw new Error('Chrome not found; set CHROME_PATH');
  return hit;
}

const W = 1280;
const H = 720;
const browser = await puppeteer.launch({
  executablePath: findChrome(),
  headless: 'new',
  args: [
    '--no-sandbox',
    '--disable-dev-shm-usage',
    '--use-angle=swiftshader',
    '--use-gl=angle',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
    '--hide-scrollbars',
    '--autoplay-policy=no-user-gesture-required',
    `--window-size=${W},${H}`,
  ],
  defaultViewport: { width: W, height: H, deviceScaleFactor: 1 },
});

try {
  const page = await browser.newPage();
  page.on('pageerror', (e) => console.error('[pageerror]', e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.error(`[console.${m.type()}]`, m.text());
  });
  const sep = opt.page.includes('?') ? '&' : '?';
  const target = new URL(`${opt.page}${sep}capture`, opt.url).href;
  await page.goto(target, { waitUntil: 'load', timeout: 120000 });
  await page.waitForFunction('window.__shot && window.__shot.ready', { timeout: 240000 });
  const clip = { x: 0, y: 0, width: W, height: H };
  const shot = async (t, path, type = 'png') => {
    await page.evaluate((x) => window.__shot.seek(x), t);
    await page.screenshot({ path, clip, type, ...(type === 'jpeg' ? { quality: 95 } : {}) });
  };

  if (opt.video) {
    const info = await page.evaluate(() => ({ duration: window.__shot.duration, fps: window.__shot.fps }));
    const fps = info.fps;
    const f0 = Math.round(opt.from * fps);
    const f1 = Math.round((opt.to ?? info.duration) * fps);
    mkdirSync(dirname(resolve(opt.video)), { recursive: true });
    let wav = null;
    let ownWav = false;
    if (opt.audio) {
      if (opt.wavFile) {
        // Mux the exported wav as-is. Re-rendering in the page is a different
        // OfflineAudioContext pass and is what put the right-channel spike in v14.
        wav = opt.wavFile;
      } else {
        const b64 = await page.evaluate(() => window.__shot.renderAudioWav());
        if (b64) {
          wav = `${opt.video}.wav`;
          writeFileSync(wav, Buffer.from(b64, 'base64'));
          ownWav = true;
        }
      }
    }
    const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-'];
    if (wav) {
      if (f0 > 0) args.push('-ss', String(f0 / fps));
      args.push('-i', wav);
    }
    args.push('-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-crf', '16', '-preset', 'medium', '-r', String(fps));
    if (wav) args.push('-c:a', 'aac', '-b:a', '160k', '-shortest');
    args.push('-movflags', '+faststart', opt.video);
    const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
    const done = new Promise((res, rej) => ff.on('close', (c) => (c === 0 ? res() : rej(new Error(`ffmpeg exit ${c}`)))));
    const started = Date.now();
    for (let f = f0; f < f1; f++) {
      await page.evaluate((x) => window.__shot.seek(x), f / fps);
      const buf = await page.screenshot({ clip, type: 'jpeg', quality: 95 });
      if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
      if ((f - f0) % 150 === 0) console.log(`frame ${f}/${f1}  ${((Date.now() - started) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end();
    await done;
    if (ownWav) rmSync(wav, { force: true });
    console.log(`wrote ${opt.video}`);
  } else if (opt.sheet) {
    if (!opt.ref) throw new Error('--sheet needs --ref <reference video>');
    const tmp = join(opt.out, '.sheet');
    mkdirSync(tmp, { recursive: true });
    const cols = opt.cols || 1;
    const cellW = cols === 1 ? 640 : 480;
    const cellH = Math.round((cellW * 9) / 16);
    const inputs = [];
    const filters = [];
    const rows = [];
    let n = 0;
    for (const t of opt.times) {
      const mine = join(tmp, `m${n}.png`);
      const ref = join(tmp, `r${n}.png`);
      await shot(t, mine);
      const frame = Math.round(t * 30);
      spawnSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', opt.ref, '-vf', `select=eq(n\\,${frame})`, '-frames:v', '1', ref]);
      inputs.push('-i', ref, '-i', mine);
      const label = `${t.toFixed(2)}s`;
      filters.push(
        `[${2 * n}:v]scale=${cellW}:${cellH},drawbox=x=0:y=0:w=130:h=26:color=black@0.7:t=fill,drawtext=text='REF ${label}':x=5:y=5:fontsize=16:fontcolor=yellow[r${n}]`,
        `[${2 * n + 1}:v]scale=${cellW}:${cellH},drawbox=x=0:y=0:w=60:h=26:color=black@0.7:t=fill,drawtext=text='OURS':x=5:y=5:fontsize=16:fontcolor=lime[m${n}]`,
        `[r${n}][m${n}]hstack=2[row${n}]`
      );
      rows.push(`[row${n}]`);
      n++;
    }
    if (n === 1) filters.push('[row0]null[out]');
    else if (cols === 1) filters.push(`${rows.join('')}vstack=${n}[out]`);
    else {
      const lay = rows.map((_, i) => `${(i % cols) * cellW * 2}_${Math.floor(i / cols) * cellH}`).join('|');
      filters.push(`${rows.join('')}xstack=inputs=${n}:layout=${lay}:fill=black[out]`);
    }
    mkdirSync(dirname(resolve(opt.sheet)), { recursive: true });
    const r = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...inputs, '-filter_complex', filters.join(';'), '-map', '[out]', '-frames:v', '1', opt.sheet], {
      stdio: 'inherit',
    });
    if (r.status !== 0) throw new Error('ffmpeg sheet failed');
    rmSync(tmp, { recursive: true, force: true });
    console.log(`wrote ${opt.sheet}`);
  } else {
    mkdirSync(opt.out, { recursive: true });
    const times = opt.times.length ? opt.times : [0];
    for (const t of times) {
      const p = join(opt.out, `still-${t.toFixed(2)}.png`);
      await shot(t, p);
      console.log(`wrote ${p}`);
    }
  }
} finally {
  await browser.close();
}
