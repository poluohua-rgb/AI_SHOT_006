import * as THREE from 'three';
import { CAMERA_SAMPLES } from './camera-path.js';
import { FPS, H, clamp } from '../core/util.js';

export const PITCH = (39 * Math.PI) / 180;
export const FOV = 15;

// The whip-pan starts at f=1338 and has landed by f=1345. Only the middle of that
// curve lags the reference, by about a frame, so the read runs ahead inside the window.
function panLead(time) {
  if (time <= 1338 || time >= 1345) return 0;
  // f=1340-1343 were a frame to a frame and a half ahead of the reference. Half of
  // that lead, with f=1339 and f=1344 left as they were.
  // f=1338-1342 already match the reference at this lead. f=1343 is the early
  // frame: the reference there matches the camera we draw at f=1342, so the read
  // sits back by a frame on that one sample and nowhere else.
  const keys = [[1338, 0], [1339, 0.3], [1340, 0.22], [1341, 0.58], [1342, 0.68], [1343, -0.32], [1344, 1.2], [1345, 0]];
  let a = keys[0];
  let b = keys[1];
  for (let i = 0; i < keys.length - 1; i++) {
    if (time >= keys[i][0]) {
      a = keys[i];
      b = keys[i + 1];
    }
  }
  return a[1] + (b[1] - a[1]) * ((time - a[0]) / (b[0] - a[0]));
}

/** Camera sample at clip time t: ground point looked at and pixels per world unit there. */
export function sampleCamera(t) {
  const time = t * FPS;
  const f = clamp(time + panLead(time), 0, CAMERA_SAMPLES.length - 1);
  const i = Math.floor(f);
  const j = Math.min(i + 1, CAMERA_SAMPLES.length - 1);
  const u = f - i;
  const a = CAMERA_SAMPLES[i];
  const b = CAMERA_SAMPLES[j];
  let scale = a[2] + (b[2] - a[2]) * u;
  // The city camera is calibrated at 44 px/unit. Ease the last game frames up to that
  // so the f=1384 cut does not pop the buildings larger.
  if (time > 1342) scale += (44 - scale) * Math.min(1, (time - 1342) / 40);
  let x = a[0] + (b[0] - a[0]) * u;
  let z = a[1] + (b[1] - a[1]) * u;
  // Settled base, after the pan has landed. A look shift of (-1.25, +1.75) is the
  // camera move that puts the three buildings on the reference; the buildings stay put.
  if (time >= 1345 && time < 1364) {
    const inn = Math.min(1, (time - 1345) / 5);
    const out = Math.min(1, Math.max(0, (1364 - time) / 8));
    // The full (-1.25, +1.75) fit cut the building error from about 68 px to 24 px
    // and raised this frame by +0.86, because the shore moved with the buildings.
    // Half of it, held only while the pan has just settled, is the part that helps.
    const k = inn * out;
    x += -0.62 * k;
    z += 0.88 * k;
  }
  // The reference holds still from f=1350 to the city cut. At f=1350 the lumber
  // pad was 40 px right and 11 px up, while the near shore was about 20 px too
  // low: one scale or look shift fixes one and moves the other the wrong way.
  // One degree steeper and a wider field of view puts both on the reference.
  // The pan has landed at f=1345. The city scene starts at f=1385, so f=1384
  // keeps this hold. The reference there matches the hold, not the city opening.
  let fov = FOV;
  let pitch = 39;
  if (time >= 1345 && time < 1385) {
    const hold = Math.min(1, (time - 1345) / 5);
    x += (-0.87 - x) * hold;
    z += (-3.52 - z) * hold;
    scale += (37 - scale) * hold;
    fov += (17.5 - fov) * hold;
    pitch += (40 - pitch) * hold;
  }
  return { x, z, scale, fov, pitch };
}

export function createGameCamera() {
  return new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 400);
}

export function applyCamera(camera, c) {
  const pitch = ((c.pitch ?? 39) * Math.PI) / 180;
  const fov = c.fov ?? FOV;
  const focal = H / 2 / Math.tan((fov * Math.PI) / 360);
  const d = focal / c.scale;
  const fwd = new THREE.Vector3(0, -Math.sin(pitch), -Math.cos(pitch));
  if (camera.fov !== fov) {
    camera.fov = fov;
    camera.updateProjectionMatrix();
  }
  camera.position.set(c.x - fwd.x * d, -fwd.y * d, c.z - fwd.z * d);
  camera.lookAt(c.x, 0, c.z);
  camera.updateMatrixWorld();
}
