// Spoken end-card line, generated with a local TTS voice (Melo Chinese) and retimed to the
// reference onsets. The waveform is not from the reference. The two clips are the phrases
// 奔奔王国 (51.47 s) and 马上称霸 (52.42 s).
import kingdomUrl from './voices/kingdom.wav?url';
import ruleUrl from './voices/rule.wav?url';

export const SPOKEN = [
  { url: kingdomUrl, t: 51.47, gain: 1.35 },
  { url: ruleUrl, t: 52.42, gain: 1.35 },
];

export async function loadSpoken(ctx) {
  const out = [];
  for (const v of SPOKEN) {
    const raw = await (await fetch(v.url)).arrayBuffer();
    out.push({ t: v.t, gain: v.gain, buffer: await ctx.decodeAudioData(raw) });
  }
  return out;
}

export function scheduleSpoken(k, clips) {
  if (!clips) return;
  for (const c of clips) k.sample(c.t, c.buffer, { gain: c.gain, bus: 'vox' });
}
