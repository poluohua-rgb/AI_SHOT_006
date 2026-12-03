// End-card line, from a local TTS voice (kingdom-tts.wav / rule-tts.wav) retimed onto the
// reference peaks with an attack and a decay. Swimmer shouts are a generated formant yell
// (scripts/make-voices.py). None of the waveforms are taken from the reference.
// 奔奔王国 starts at 51.15 s, 马上称霸 at 52.20 s.
import kingdomUrl from './voices/kingdom.wav?url';
import ruleUrl from './voices/rule.wav?url';
import shoutUrl from './voices/shout.wav?url';

export const SPOKEN = [
  { url: kingdomUrl, t: 51.15, gain: 2.35, bus: 'voice' },
  { url: ruleUrl, t: 52.20, gain: 2.35, bus: 'voice' },
  // One continuous yell, 15.74-17.56 s, levelled to the reference contour.
  { url: shoutUrl, t: 15.74, gain: 1, pan: -0.1 },
];

export async function loadSpoken(ctx) {
  const out = [];
  for (const v of SPOKEN) {
    const raw = await (await fetch(v.url)).arrayBuffer();
    out.push({ t: v.t, gain: v.gain, pan: v.pan || 0, bus: v.bus, buffer: await ctx.decodeAudioData(raw) });
  }
  return out;
}

export function scheduleSpoken(k, clips) {
  if (!clips) return;
  for (const c of clips) k.sample(c.t, c.buffer, { gain: c.gain, pan: c.pan || 0, bus: c.bus || 'vox' });
}
