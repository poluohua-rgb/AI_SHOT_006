// Soundtrack built with the Web Audio API. Music and effects are synthesised; the end-card
// announcement is a generated voice clip (src/audio/voices). `schedule` builds the score on any
// BaseAudioContext; the live player and the offline WAV render both use it.
import { createKit, SAMPLE_RATE } from './audio/synth.js';
import { scheduleMusic } from './audio/music.js';
import { scheduleCues } from './audio/cues.js';
import { loadSpoken, scheduleSpoken } from './audio/voices.js';


/**
 * Build the score (music + effects) on `ctx`, playing into `destination`. `fromTime` is the clip time that
 * corresponds to the context time `startAt`; everything that ended before it is skipped.
 *
 * The score is built progressively: the returned session's `extend(untilClipTime)` creates every voice that
 * starts before that time (and after the previous call). The live player extends a few seconds ahead of the
 * playhead, the offline render extends at fixed suspend points, so both stay cheap however long the clip is.
 * Start times are sample-accurate and independent of when `extend` is called.
 * `parts` can leave out the music or the effects, or bypass the master soft clipper (`flat`), to check the mix.
 */
export function schedule(ctx, destination, fromTime = 0, startAt = 0, parts = { music: true, sfx: true }, spoken = null) {
  const kit = createKit(ctx, destination, fromTime, startAt, !parts.flat);
  let done = -Infinity;
  return {
    extend(until) {
      if (until <= done) return;
      kit.setWindow(done, until);
      if (parts.music) scheduleMusic(kit);
      if (parts.sfx) {
        scheduleCues(kit);
        scheduleSpoken(kit, spoken);
      }
      done = until;
    },
    /** Clip time that is sounding at the context's current time. */
    position: () => fromTime + (ctx.currentTime - startAt),
    dispose: kit.dispose,
  };
}

function encodeWav(buffer) {
  const frames = buffer.length;
  const ch = buffer.numberOfChannels;
  const bytes = new Uint8Array(44 + frames * ch * 2);
  const dv = new DataView(bytes.buffer);
  const str = (off, s) => {
    for (let i = 0; i < s.length; i++) bytes[off + i] = s.charCodeAt(i);
  };
  str(0, 'RIFF');
  dv.setUint32(4, 36 + frames * ch * 2, true);
  str(8, 'WAVEfmt ');
  dv.setUint32(16, 16, true);
  dv.setUint16(20, 1, true);
  dv.setUint16(22, ch, true);
  dv.setUint32(24, buffer.sampleRate, true);
  dv.setUint32(28, buffer.sampleRate * ch * 2, true);
  dv.setUint16(32, ch * 2, true);
  dv.setUint16(34, 16, true);
  str(36, 'data');
  dv.setUint32(40, frames * ch * 2, true);
  const data = [];
  for (let c = 0; c < ch; c++) data.push(buffer.getChannelData(c));
  let off = 44;
  for (let i = 0; i < frames; i++) {
    for (let c = 0; c < ch; c++) {
      const x = Math.max(-1, Math.min(1, data[c][i]));
      dv.setInt16(off, Math.round(x * 32767), true);
      off += 2;
    }
  }
  return bytes;
}

function toBase64(bytes) {
  let s = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) s += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
  return btoa(s);
}

const LOOKAHEAD = 4; // seconds of score kept scheduled ahead of the live playhead
const OFFLINE_STEP = 2;

export function createAudio() {
  let ctx = null;
  let out = null;
  let session = null;
  let pending = 0;
  let pump = 0;
  let muted = false;

  function halt() {
    if (pending) clearTimeout(pending);
    if (pump) clearInterval(pump);
    pending = 0;
    pump = 0;
    if (session) session.dispose();
    session = null;
  }

  return {
    /** Begin playback from clip time t. Only call after a user gesture (or in capture mode). */
    start(t) {
      halt();
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return;
      if (!ctx) {
        ctx = new AC({ sampleRate: SAMPLE_RATE, latencyHint: 'interactive' });
        out = ctx.createGain();
        out.connect(ctx.destination);
      }
      out.gain.value = muted ? 0 : 1;
      if (ctx.state !== 'running') ctx.resume();
      const asked = performance.now();
      // While scrubbing, start() arrives in bursts: only the last request is built, and the time that has
      // passed since it was made is added to the clip position.
      pending = setTimeout(async () => {
        pending = 0;
        const lead = 0.06;
        const elapsed = (performance.now() - asked) / 1000;
        const latency = (ctx.outputLatency || 0) + (ctx.baseLatency || 0);
        const spoken = await loadSpoken(ctx).catch(() => null);
        const s = schedule(ctx, out, t + elapsed + lead + latency, ctx.currentTime + lead, { music: true, sfx: true }, spoken);
        session = s;
        s.extend(s.position() + LOOKAHEAD);
        pump = setInterval(() => s.extend(s.position() + LOOKAHEAD), 400);
      }, 40);
    },
    /** Stop immediately (pause / seek). */
    stop() {
      halt();
    },
    setMuted(flag) {
      muted = !!flag;
      if (out) out.gain.value = muted ? 0 : 1;
    },
    /** Offline-render the whole soundtrack; resolves to a base64 string of a 48 kHz stereo 16-bit PCM WAV. */
    async renderWav(duration, parts) {
      const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
      const off = new OAC(2, Math.ceil(duration * SAMPLE_RATE), SAMPLE_RATE);
      const spoken = parts && parts.sfx === false ? null : await loadSpoken(off);
      const s = schedule(off, off.destination, 0, 0, parts, spoken);
      s.extend(OFFLINE_STEP + 0.5);
      for (let at = OFFLINE_STEP; at < duration; at += OFFLINE_STEP) {
        off.suspend(at).then(() => {
          s.extend(at + OFFLINE_STEP + 0.5);
          off.resume();
        });
      }
      const buffer = await off.startRendering();
      return toBase64(encodeWav(buffer));
    },
  };
}
