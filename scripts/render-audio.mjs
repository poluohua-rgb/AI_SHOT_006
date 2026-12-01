#!/usr/bin/env node
// Renders the synthesised soundtrack to a WAV file without the browser UI.
//
//   node scripts/render-audio.mjs [--out out/soundtrack.wav] [--url http://127.0.0.1:5173/] [--direct [--only music|sfx] [--flat]]
//
// Opens the running dev (or preview) server page in headless Chrome, waits for window.__shot.ready and
// writes what window.__shot.renderAudioWav() returns (48 kHz stereo 16-bit PCM).
// --direct skips the page (and its 3D scenes) and imports src/audio.js on its own: same result, but much
// quicker to start and immune to dev-server reloads. Dev server only; handy while tuning the sound
// (--only renders just the music or just the effects, --flat bypasses the master soft clipper).
import puppeteer from 'puppeteer-core';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opt = { url: 'http://127.0.0.1:5173/', out: 'out/soundtrack.wav', page: 'index.html', direct: false };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--url') opt.url = argv[++i];
  else if (a === '--out') opt.out = argv[++i];
  else if (a === '--page') opt.page = argv[++i];
  else if (a === '--direct') opt.direct = true;
  else if (a === '--only') opt.only = argv[++i];
  else if (a === '--flat') opt.flat = true;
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
  protocolTimeout: 600000,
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

// Other edits to the project make the dev server reload the page; a render that is interrupted by such a
// reload is simply started again.
async function renderOnce() {
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warning') console.error(`[console.${m.type()}]`, m.text());
  });
  try {
    let b64;
    if (opt.direct) {
      await page.goto(new URL('src/timeline.js', opt.url).href, { waitUntil: 'load', timeout: 120000 });
      b64 = await page.evaluate(async (only, flat) => {
        const [audio, util] = await Promise.all([import('/src/audio.js'), import('/src/core/util.js')]);
        const parts = { music: only !== 'sfx', sfx: only !== 'music', flat };
        return audio.createAudio().renderWav(util.DURATION, parts);
      }, opt.only || null, !!opt.flat);
    } else {
      const sep = opt.page.includes('?') ? '&' : '?';
      await page.goto(new URL(`${opt.page}${sep}capture`, opt.url).href, { waitUntil: 'domcontentloaded', timeout: 180000 });
      await page.waitForFunction('window.__shot && window.__shot.ready', { timeout: 180000 }).catch((e) => {
        throw new Error(`the page never became ready (${e.message})${errors.length ? `; page errors: ${errors.join('; ')}` : ''}`);
      });
      b64 = await page.evaluate(() => window.__shot.renderAudioWav());
    }
    if (!b64) throw new Error(`renderAudioWav() returned nothing ${errors.join('; ')}`);
    return Buffer.from(b64, 'base64');
  } finally {
    await page.close().catch(() => {});
  }
}

try {
  const started = Date.now();
  let bytes = null;
  for (let attempt = 1; !bytes; attempt++) {
    try {
      bytes = await renderOnce();
    } catch (e) {
      const reloaded = /Execution context was destroyed|detached|Target closed|Session closed/.test(e.message);
      if (!reloaded || attempt >= 8) throw e;
      console.error(`page reloaded during the render, retrying (${attempt})`);
    }
  }
  mkdirSync(dirname(resolve(opt.out)), { recursive: true });
  writeFileSync(opt.out, bytes);
  const seconds = (bytes.length - 44) / (48000 * 4);
  console.log(`wrote ${opt.out}  ${(bytes.length / 1e6).toFixed(1)} MB  ${seconds.toFixed(2)} s  (rendered in ${((Date.now() - started) / 1000).toFixed(1)} s)`);
} finally {
  await browser.close();
}
