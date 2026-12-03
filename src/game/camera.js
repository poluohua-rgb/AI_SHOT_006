import * as THREE from 'three';
import { CAMERA_SAMPLES } from './camera-path.js';
import { FPS, H, clamp } from '../core/util.js';

export const PITCH = (39 * Math.PI) / 180;
export const FOV = 15;
const FOCAL = H / 2 / Math.tan((FOV * Math.PI) / 360);
const FWD = new THREE.Vector3(0, -Math.sin(PITCH), -Math.cos(PITCH));

// The whip-pan starts at f=1338 and has landed by f=1345. Only the middle of that
// curve lags the reference, by about a frame, so the read runs ahead inside the window.
function panLead(time) {
  if (time <= 1338 || time >= 1345) return 0;
  // f=1340-1343 were a frame to a frame and a half ahead of the reference. Half of
  // that lead, with f=1339 and f=1344 left as they were.
  const keys = [[1338, 0], [1339, 0.3], [1340, 0.22], [1341, 0.58], [1342, 0.68], [1343, 0.72], [1344, 1.2], [1345, 0]];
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
  return { x: a[0] + (b[0] - a[0]) * u, z: a[1] + (b[1] - a[1]) * u, scale };
}

export function createGameCamera() {
  return new THREE.PerspectiveCamera(FOV, 16 / 9, 1, 400);
}

export function applyCamera(camera, c) {
  const d = FOCAL / c.scale;
  camera.position.set(c.x - FWD.x * d, -FWD.y * d, c.z - FWD.z * d);
  camera.lookAt(c.x, 0, c.z);
  camera.updateMatrixWorld();
}
