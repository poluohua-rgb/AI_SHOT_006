# AI_SHOT_006 — 奔奔王国 gameplay ad, recreated in code

A scripted, frame-accurate recreation of a 53.5 s / 1280×720 / 30 fps mobile-game ad
("奔奔王国": a little king fences off water with log posts, turns it into land, fights a
crocodile, rescues villagers, repels a raid, captures the enemy camp, and the base grows
into a walled city and finally a castle with the game logo).

Everything on screen is generated at run time: three.js geometry built in code, canvas-drawn
UI / emoji bubbles / effects, and a Web Audio soundtrack synthesised from scratch.
**No pixels and no audio from the reference video are included in this repository.**

## Run

```bash
npm install
npm run dev          # http://127.0.0.1:5173/
```

Click the play button (or press Space). The clip is a pure function of time, so it can be
scrubbed freely.

| Control | Action |
| --- | --- |
| Space | play / pause |
| ← / → | seek 1 s (Shift: one frame) |
| R | restart |
| M | mute |

URL parameters: `?t=12.5` start paused at a time, `?autoplay`, `?mute`, `?capture` (hide the
player chrome, used by the capture script).

`npm run build` writes a static site to `dist/` (`npm run preview` serves it on port 4173).

## Render a video or stills

Needs Chrome/Chromium (set `CHROME_PATH` if it is not in a standard place) and `ffmpeg`,
plus the dev server running.

```bash
npm run video                                         # out/ai-shot-006.mp4 (H.264 + AAC)
node scripts/capture.mjs --stills 4.5,17.5 --out out  # PNG stills at those times
node scripts/capture.mjs --sheet out/cmp.png --ref reference.mp4 4.5,17.5   # reference | recreation rows
npm run audio                                         # out/soundtrack.wav
```

The first frame takes a while in headless (software GL) Chrome because all three scenes are
built up front.

## How it is put together

| Time | Segment | Code |
| --- | --- | --- |
| 0 – 46.13 s | Gameplay: fence building, crocodile, tower, rescues, raid, counter-attack, town hall | `src/game/` |
| 46.13 – 48.13 s | Time-lapse pull-out to the walled city, day → night | `src/city.js`, `src/city/` |
| 48.13 – 53.5 s | End card: castle assembling on a meadow, logo | `src/endcard.js`, `src/endcard/` |

- `src/main.js` — director: picks the segment for the current time, renders it, draws the 2D overlay.
- `src/timeline.js` — cut times. Reference frame `n` is `t = n / 30`.
- `src/overlay.js` — HUD counters, logo, legal line (present over the whole clip).
- `src/game/camera-path.js` — per-frame camera samples for the gameplay shot;
  `layout.js` — fence posts, log-bundle paths, sand regions and their timing;
  `story.js` — every character, prop, building and effect keyed by frame;
  `fence.js`, `sand.js`, `water.js`, `fx.js` — rendering of those parts.
- `src/models/` — procedural models (buildings, props, characters, crocodile).
  `preview.html?m=buildings.tower` shows a single model.
- `src/audio.js`, `src/audio/` — music, effects and wordless voices, placed on the clip timeline.

## Known differences from the reference

This is a hand-built approximation, not a pixel copy:

- Models are low-poly look-alikes built from primitives; the original's sculpted meshes,
  toon outlines, textures and character faces are simplified. Emoji bubbles and icons are
  redrawn by hand.
- Character animation is procedural (bob, swing, lean) rather than the original skeletal animation;
  small per-frame motions (splashes, crowd jostling, exact soldier formations) differ.
- Water, lighting, shadows and colours are matched by eye and are a little flatter than the original.
- The city and end-card backgrounds (rocks, mountains, clouds, grass) follow the original's
  layout but not its exact shapes.
- The soundtrack reproduces tempo, key, form and cue timing with synthesised instruments;
  shouted words and the end-card voice-over are wordless stand-ins.
