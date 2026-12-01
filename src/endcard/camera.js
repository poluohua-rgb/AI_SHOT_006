import * as THREE from 'three';
import { clamp, lerp } from '../core/util.js';

// The end-card camera never rotates after the first pull-back: it dollies along its own optical axis
// (plus a few frames of vertical shake when heavy pieces land). `D` is the distance behind the final
// pose and `DH` the vertical offset, one entry per frame starting at frame D0.
export const FOV = 34;
export const FOCAL = 360 / Math.tan(THREE.MathUtils.degToRad(FOV / 2));
export const PITCH = Math.atan(95 / FOCAL);
export const POS_END = new THREE.Vector3(-0.39, 2.657, 25.0);
const FWD = new THREE.Vector3(0, Math.sin(PITCH), -Math.cos(PITCH));
const UP = new THREE.Vector3(0, Math.cos(PITCH), Math.sin(PITCH));

const POS_A = new THREE.Vector3(1.798, 1.42, 15.655);
const PITCH_A = THREE.MathUtils.degToRad(5.0);
const F_START = 1444;
const F_PULL = 1452;
const PULL = [0, 0.095, 0.425, 0.797, 0.956, 0.989, 1];

const D0 = 1459;
// prettier-ignore
const D = [0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,0.875,1.606,1.880,1.893,1.879,1.883,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,1.870,2.095,2.431,2.603,2.609,2.635,2.611,2.581,2.568,2.553,2.532,2.508,2.479,2.445,2.408,2.374,2.332,2.292,2.248,2.203,2.154,2.103,2.053,2.001,1.947,1.895,1.839,1.782,1.722,1.664,1.600,1.536,1.472,1.410,1.345,1.281,1.211,1.148,1.081,1.016,0.949,0.885,0.820,0.752,0.689,0.624,0.565,0.500,0.438,0.374,0.315,0.261,0.206,0.151,0.099,0.053,0,0];
// prettier-ignore
const DH = [0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.093,-0.032,-0.18,-0.047,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,-0.349,-0.117,0.102,0,-0.119,-0.07,0,0.047,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0];

function sample(arr, x) {
  const i = clamp(Math.floor(x), 0, arr.length - 1);
  const j = Math.min(i + 1, arr.length - 1);
  return lerp(arr[i], arr[j], clamp(x - i));
}

function dollyPos(d, dh, out) {
  return out.copy(POS_END).addScaledVector(FWD, -d).setY(POS_END.y - d * FWD.y + dh);
}

const tmpB = new THREE.Vector3();

/** Camera position and pitch for a (fractional) reference frame number. */
export function cameraAt(frame, out = { pos: new THREE.Vector3(), pitch: 0 }) {
  if (frame <= F_PULL) {
    out.pos.copy(POS_A);
    out.pitch = PITCH_A;
  } else if (frame < D0) {
    const k = sample(PULL, frame - F_PULL);
    dollyPos(D[0], 0, tmpB);
    out.pos.lerpVectors(POS_A, tmpB, k);
    out.pitch = lerp(PITCH_A, PITCH, k);
  } else {
    const x = frame - D0;
    dollyPos(sample(D, x), sample(DH, x), out.pos);
    out.pitch = PITCH;
  }
  return out;
}

export function applyCamera(camera, frame) {
  const c = cameraAt(Math.max(frame, F_START));
  camera.position.copy(c.pos);
  camera.rotation.set(c.pitch, 0, 0, 'YXZ');
  camera.updateMatrixWorld();
}

/**
 * World position of the point seen at pixel (u, v) of the 1280x720 frame at axial depth `z`
 * from the camera sitting `d` behind the final pose. Used to place scenery straight from
 * measurements of the layout.
 */
export function fromScreen(u, v, z, d = 0, out = new THREE.Vector3()) {
  dollyPos(d, 0, out);
  out.addScaledVector(FWD, z);
  out.x += ((u - 640) / FOCAL) * z;
  out.addScaledVector(UP, ((360 - v) / FOCAL) * z);
  return out;
}

/** Axial depth from the final camera pose to the ground point (y = groundY) seen at pixel row v. */
export function groundDepth(v, d = 0, groundY = 0) {
  const camY = POS_END.y - d * FWD.y;
  // camY + z * (FWD.y + UP.y * (360 - v) / FOCAL) = groundY
  return (groundY - camY) / (FWD.y + (UP.y * (360 - v)) / FOCAL);
}

const gpTmp = { pos: new THREE.Vector3(), pitch: 0 };
const gpDir = new THREE.Vector3();
const gpEuler = new THREE.Euler(0, 0, 0, 'YXZ');
/** World point on the plane y = groundY seen at pixel (u, v) by the camera of the given frame. */
export function groundPoint(frame, u, v, groundY = 0, out = new THREE.Vector3()) {
  const c = cameraAt(frame, gpTmp);
  gpDir.set((u - 640) / FOCAL, -(v - 360) / FOCAL, -1).applyEuler(gpEuler.set(c.pitch, 0, 0));
  const k = (groundY - c.pos.y) / gpDir.y;
  return out.copy(c.pos).addScaledVector(gpDir, k);
}
