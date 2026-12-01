import * as THREE from 'three';
import { CAMERA_SAMPLES } from './camera-path.js';
import { FPS, H, clamp } from '../core/util.js';

export const PITCH = (39 * Math.PI) / 180;
export const FOV = 15;
const FOCAL = H / 2 / Math.tan((FOV * Math.PI) / 360);
const FWD = new THREE.Vector3(0, -Math.sin(PITCH), -Math.cos(PITCH));

/** Camera sample at clip time t: ground point looked at and pixels per world unit there. */
export function sampleCamera(t) {
  const time = t * FPS;
  // The return from the camp starts late: at f=1344 the reference is already on the hall.
  const looked = time >= 1334 && time < 1348 ? Math.min(time + 4, CAMERA_SAMPLES.length - 1) : time;
  const f = clamp(looked, 0, CAMERA_SAMPLES.length - 1);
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
