// Spoken end-card line, generated with a local TTS voice (Melo Chinese) and retimed to the
// reference onsets. The waveform is not from the reference. The two clips are the phrases
// 奔奔王国 (51.47 s) and 马上称霸 (52.42 s).
import kingdomUrl from './voices/kingdom.wav?url';
import ruleUrl from './voices/rule.wav?url';
import shoutAUrl from './voices/shout-a.wav?url';
import shoutBUrl from './voices/shout-b.wav?url';
import shoutCUrl from './voices/shout-c.wav?url';
import shoutDUrl from './voices/shout-d.wav?url';

export const SPOKEN = [
  { url: kingdomUrl, t: 51.47, gain: 2.8 },
  { url: ruleUrl, t: 52.42, gain: 2.8 },
  // Wordless swimmer shouts. Pitch and length follow the voiced bursts in the reference;
  // the waveform is a generated formant shout, not a copy of that recording.
  { url: shoutAUrl, t: 15.9, gain: 1.05, pan: -0.15 },
  { url: shoutBUrl, t: 16.14, gain: 0.9, pan: -0.35 },
  { url: shoutCUrl, t: 16.48, gain: 0.8, pan: -0.2 },
  { url: shoutDUrl, t: 16.82, gain: 0.95, pan: 0.35 },
];

export async function loadSpoken(ctx) {
  const out = [];
  for (const v of SPOKEN) {
    const raw = await (await fetch(v.url)).arrayBuffer();
    out.push({ t: v.t, gain: v.gain, pan: v.pan || 0, buffer: await ctx.decodeAudioData(raw) });
  }
  return out;
}

export function scheduleSpoken(k, clips) {
  if (!clips) return;
  for (const c of clips) k.sample(c.t, c.buffer, { gain: c.gain, pan: c.pan || 0, bus: 'vox' });
}
