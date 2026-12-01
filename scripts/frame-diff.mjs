#!/usr/bin/env node
// Render (optional) and score every frame against the reference.
//
//   node scripts/frame-diff.mjs --rec out/demo.mp4 --ref ref.mp4 [--baseline v2.mp4] [--sheets dir]
//   node scripts/frame-diff.mjs --render out/demo.mp4 --ref ref.mp4 --baseline v2.mp4 --sheets dir
//
// Writes <sheets>/mae.json (per-frame mean absolute difference at 320x180) and contact
// sheets of aligned pairs every 15 frames. A 3-second range that scores higher than the
// baseline is printed as a regression.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const argv = process.argv.slice(2);
const opt = { width: 320, height: 180, step: 15, sheetRows: 10 };
for (let i = 0; i < argv.length; i++) {
  const a = argv[i];
  if (a === '--rec') opt.rec = argv[++i];
  else if (a === '--ref') opt.ref = argv[++i];
  else if (a === '--baseline') opt.baseline = argv[++i];
  else if (a === '--sheets') opt.sheets = argv[++i];
  else if (a === '--render') opt.render = argv[++i];
  else if (a === '--url') opt.url = argv[++i];
  else {
    console.error(`unknown argument ${a}`);
    process.exit(1);
  }
}
if (!opt.ref || !(opt.rec || opt.render)) {
  console.error('need --ref and either --rec or --render');
  process.exit(1);
}

function decode(path) {
  const ff = spawn(
    'ffmpeg',
    ['-v', 'error', '-i', path, '-vf', `scale=${opt.width}:${opt.height}`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', 'pipe:1'],
    { stdio: ['ignore', 'pipe', 'inherit'] },
  );
  return ff.stdout;
}

function maeSeries(recPath, refPath) {
  const frame = opt.width * opt.height * 3;
  const rec = decode(recPath);
  const ref = decode(refPath);
  const out = [];
  let recBuf = Buffer.alloc(0);
  let refBuf = Buffer.alloc(0);
  let recOff = 0;
  let refOff = 0;
  let recEnded = false;
  let refEnded = false;
  // Compact only after a megabyte has been consumed. Copying the tail on every
  // frame is quadratic and stalls the ffmpeg pipes.
  const compact = (buf, off) => (off > 1 << 20 ? [Buffer.from(buf.subarray(off)), 0] : [buf, off]);
  return new Promise((resolvePromise, reject) => {
    const pump = () => {
      while (recBuf.length - recOff >= frame && refBuf.length - refOff >= frame) {
        let sum = 0;
        for (let i = 0; i < frame; i++) sum += Math.abs(recBuf[recOff + i] - refBuf[refOff + i]);
        out.push(sum / frame);
        recOff += frame;
        refOff += frame;
      }
      [recBuf, recOff] = compact(recBuf, recOff);
      [refBuf, refOff] = compact(refBuf, refOff);
      if (recEnded && refEnded && recBuf.length - recOff < frame && refBuf.length - refOff < frame) resolvePromise(out);
    };
    rec.on('data', (c) => {
      recBuf = Buffer.concat([recBuf, c]);
      pump();
    });
    ref.on('data', (c) => {
      refBuf = Buffer.concat([refBuf, c]);
      pump();
    });
    rec.on('end', () => {
      recEnded = true;
      pump();
    });
    ref.on('end', () => {
      refEnded = true;
      pump();
    });
    rec.on('error', reject);
    ref.on('error', reject);
  });
}

function mean(xs) {
  return xs.reduce((s, v) => s + v, 0) / xs.length;
}

if (opt.render) {
  mkdirSync(dirname(resolve(opt.render)), { recursive: true });
  const args = ['scripts/capture.mjs', '--video', opt.render];
  if (opt.url) args.push('--url', opt.url);
  const r = spawnSync('node', args, { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
  opt.rec = opt.render;
}

const recMae = await maeSeries(opt.rec, opt.ref);
console.log(`frames ${recMae.length}  mean MAE ${mean(recMae).toFixed(3)}`);
let baseMae = null;
if (opt.baseline) {
  baseMae = await maeSeries(opt.baseline, opt.ref);
  console.log(`baseline frames ${baseMae.length}  mean MAE ${mean(baseMae).toFixed(3)}`);
}

const seg = 90;
const regressions = [];
for (let i = 0; i < recMae.length; i += seg) {
  const a = recMae.slice(i, i + seg);
  const line = `f=${i}-${i + a.length - 1}  mae ${mean(a).toFixed(3)}`;
  if (baseMae) {
    const b = baseMae.slice(i, i + seg);
    const d = mean(a) - mean(b);
    console.log(`${line}  baseline ${mean(b).toFixed(3)}  delta ${d >= 0 ? '+' : ''}${d.toFixed(3)}`);
    if (d > 0.35) regressions.push({ from: i, to: i + a.length - 1, delta: d });
  } else console.log(line);
}
if (regressions.length) {
  console.log('ranges worse than baseline:');
  for (const r of regressions) console.log(`  f=${r.from}-${r.to}  +${r.delta.toFixed(3)}`);
}

if (opt.sheets) {
  mkdirSync(opt.sheets, { recursive: true });
  writeFileSync(
    `${opt.sheets}/mae.json`,
    JSON.stringify({ rec: opt.rec, ref: opt.ref, baseline: opt.baseline || null, mae: recMae, baselineMae: baseMae, regressions }, null, 0),
  );
  const payload = JSON.stringify({
    sheets: opt.sheets,
    ref: opt.ref,
    rec: opt.rec,
    step: opt.step,
    rows: opt.sheetRows,
    frames: recMae.length,
  });
  const r = spawnSync('python3', ['scripts/frame-sheets.py', payload], { stdio: 'inherit' });
  if (r.status !== 0) process.exit(r.status || 1);
}
if (regressions.length) process.exit(2);
