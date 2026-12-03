// End-card line, from a local TTS voice retimed onto the reference peaks.
// The first phrase is pitched to 328 Hz, the harmonic-product pitch of the
// reference voice over 51.3–53.45 s. The second phrase was already there.
// The swimmer shouts are three generated cries, not one tracked contour.
// None of the waveforms are taken from the reference.
// 奔奔王国 starts at 51.15 s, 马上称霸 at 52.20 s.
import kingdomUrl from './voices/kingdom.wav?url';
import ruleUrl from './voices/rule.wav?url';
import cry1Url from './voices/cry1.wav?url';
import cry2Url from './voices/cry2.wav?url';
import cry3Url from './voices/cry3.wav?url';

export const SPOKEN = [
  { url: kingdomUrl, t: 51.15, gain: 2.35, bus: 'voice' },
  { url: ruleUrl, t: 52.20, gain: 2.35, bus: 'voice' },
  // Three cries with a rise and a fall, on the room bus so the gaps are not a hard mute.
  // They run 15.88–16.22, 16.28–16.72 and 16.85–17.55.
  { url: cry1Url, t: 15.88, gain: 1.15, pan: -0.28, bus: 'vox' },
  { url: cry2Url, t: 16.28, gain: 1.2, pan: 0.18, bus: 'vox' },
  { url: cry3Url, t: 16.85, gain: 1.05, pan: 0.32, bus: 'vox' },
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
