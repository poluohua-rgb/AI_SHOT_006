// A slow master trim after the clipper. Ramps only, no steps.
// Every value stays inside 1.5 dB of unity (0.841 to 1.189). The arrangement
// carries the loudness; this only takes out a broad tilt.
// Correction per section, in dB, is the ramp's mean distance from unity.
export const RIDE = [
  [0.0, 1],
  [41.2, 1],
  [42.3, 1.122], // +1.0 dB, the city sits under the reference
  [44.6, 1.122],
  [45.5, 1],
  [53.5, 1],
];
