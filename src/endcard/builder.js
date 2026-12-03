import * as THREE from 'three';
import { lerp, smooth } from '../core/util.js';
import { addOutlines } from '../core/outline.js';
import { characterShading } from '../core/charshade.js';

const DEG = Math.PI / 180;

/** Piecewise-linear track over frames: keys = [[frame, value], ...]. */
function track(keys) {
  return (f) => {
    if (f <= keys[0][0]) return keys[0][1];
    for (let i = 1; i < keys.length; i++) {
      if (f <= keys[i][0]) {
        const a = keys[i - 1];
        const b = keys[i];
        return lerp(a[1], b[1], (f - a[0]) / (b[0] - a[0]));
      }
    }
    return keys[keys.length - 1][1];
  };
}

// Hammer angle in the builder's sagittal plane (deg): 0 = straight ahead, 90 = up, 180 = behind,
// negative = head on the ground in front of him.
const DOWN = -24;
const HAMMER = track([
  [1444, 198], [1446, 172], [1448, 160], [1452, 148], [1454, 110], [1455, DOWN], [1464, DOWN], [1466, 96], [1467, 40], [1468, DOWN],
  [1469, DOWN], [1471, 120], [1474, 146], [1475, 80], [1476, DOWN], [1485, DOWN], [1487, 100], [1489, 150], [1498, 154], [1499, 80],
  [1500, DOWN], [1512, DOWN], [1516, 20],
]);
const LEAN = track([
  [1444, 0.5], [1446, 0.2], [1452, 0.15], [1454, 0.0], [1455, 0.55], [1464, 0.5], [1466, 0.0], [1468, 0.5], [1469, 0.5],
  [1471, -0.1], [1474, -0.2], [1475, -0.05], [1476, 0.55], [1485, 0.5], [1487, 0], [1489, -0.12], [1498, -0.12], [1499, -0.05], [1500, 0.55],
  [1512, 0.5], [1517, 0],
]);
const CROUCH = track([
  [1444, 0.3], [1446, 0], [1454, 0], [1455, 0.7], [1464, 0.75], [1466, 0.1], [1468, 0.75], [1469, 0.7], [1471, 0.1], [1475, 0], [1476, 0.75],
  [1485, 0.75], [1487, 0], [1499, 0], [1500, 0.75], [1512, 0.75], [1517, 0],
]);
const POS_X = track([[1444, 2.9], [1452, 2.45], [1455, 1.9], [1512, 1.9], [1519, 1.55]]);
const POS_Z = track([[1444, 3.7], [1512, 3.78], [1519, 3.75]]);
const YAW = track([[1444, -90], [1512, -90], [1518, 0]]);
const REST = track([[1514, 0], [1516, 1]]);

export function buildBuilder() {
  const root = new THREE.Group();
  const L = (color, o = {}) => new THREE.MeshLambertMaterial({ color, ...o });
  const M = {
    // ref f=1562-1600 (sheet 06): light denim overalls, deeper blue gloves, copper moustache over a bare chin
    blue: L('#4c8cec'),
    blueDark: L('#3a76e0'),
    glove: L('#3c5ef0'),
    shirt: L('#fbf7fb'),
    skin: L('#f8c2a8'),
    skinDark: L('#f2a492'),
    helmet: L('#5e5c66', { flatShading: true }),
    helmetTop: L('#a99e9e', { flatShading: true }),
    moustache: L('#b45b48'),
    belt: L('#78453d'),
    buckle: L('#d0d2da'),
    button: L('#f2f6fc'),
    handle: L('#7c4a2c'),
    head: L('#3a3f50', { flatShading: true }),
    headLight: L('#525a70', { flatShading: true }),
    mouth: L('#7c2a2a'),
  };
  const add = (parent, geo, material, x = 0, y = 0, z = 0, cast = true) => {
    const m = new THREE.Mesh(geo, material);
    m.position.set(x, y, z);
    m.castShadow = cast;
    parent.add(m);
    return m;
  };

  const hips = new THREE.Group();
  root.add(hips);
  const body = new THREE.Group();
  hips.add(body);

  const torso = add(body, new THREE.SphereGeometry(0.29, 14, 10), M.blue, 0, 0.27, 0);
  // ref f=1590: torso width / figure height 0.51 (was 0.56), head about 10% smaller
  torso.scale.set(0.91, 0.98, 0.86);
  for (const s of [-1, 1]) add(body, new THREE.SphereGeometry(0.12, 8, 6), M.skin, s * 0.23, 0.42, 0, false);
  add(body, new THREE.SphereGeometry(0.2, 12, 8), M.shirt, 0, 0.41, 0.07, false).scale.set(1.05, 0.55, 1);
  const bib = add(body, new THREE.BoxGeometry(0.3, 0.2, 0.06), M.blueDark, 0, 0.3, 0.245, false);
  bib.rotation.x = -0.22;
  for (const s of [-1, 1]) {
    const strap = add(body, new THREE.BoxGeometry(0.06, 0.24, 0.05), M.blueDark, s * 0.13, 0.47, 0.19, false);
    strap.rotation.x = -0.5;
    add(body, new THREE.SphereGeometry(0.034, 8, 6), M.button, s * 0.11, 0.34, 0.27, false);
  }
  add(body, new THREE.CylinderGeometry(0.315, 0.31, 0.08, 14), M.belt, 0, 0.14, 0).scale.set(0.875, 1, 0.92);
  add(body, new THREE.BoxGeometry(0.15, 0.12, 0.05), M.buckle, 0, 0.14, 0.29, false);
  add(body, new THREE.BoxGeometry(0.09, 0.06, 0.03), M.belt, 0, 0.14, 0.31, false);

  const head = new THREE.Group();
  head.position.set(0, 0.64, 0.02);
  head.scale.setScalar(0.9);
  body.add(head);
  add(head, new THREE.SphereGeometry(0.26, 14, 10), M.skin, 0, 0, 0);
  add(head, new THREE.SphereGeometry(0.035, 8, 6), M.skin, 0, -0.03, 0.25, false);
  for (const s of [-1, 1]) {
    const m = add(head, new THREE.SphereGeometry(0.12, 10, 8), M.moustache, s * 0.1, -0.1, 0.215, false);
    m.scale.set(1.25, 0.66, 0.66);
    m.rotation.z = s * 0.4;
    add(head, new THREE.SphereGeometry(0.055, 6, 5), M.skin, s * 0.26, -0.04, 0, false);
  }
  add(head, new THREE.SphereGeometry(0.13, 10, 8), M.skin, 0, -0.19, 0.15, false).scale.set(1.1, 0.7, 1);
  add(head, new THREE.SphereGeometry(0.06, 8, 6), M.mouth, 0, -0.14, 0.235, false).scale.set(1.3, 0.45, 0.5);
  // faceted tapered iron cap, about two thirds of the moustache-to-moustache width, pulled low over the eyes (ref sheet 06)
  const helmet = add(head, new THREE.CylinderGeometry(0.2, 0.3, 0.28, 4, 1), M.helmet, 0, 0.165, 0.0);
  helmet.rotation.set(0.1, Math.PI / 4 + 0.35, 0);
  const helmetTop = add(head, new THREE.CylinderGeometry(0.13, 0.2, 0.05, 4, 1), M.helmetTop, 0, 0.33, -0.014, false);
  helmetTop.rotation.set(0.1, Math.PI / 4 + 0.35, 0);

  const LEG = 0.17;
  const legs = [-1, 1].map((s) => {
    const g = new THREE.Group();
    g.position.set(s * 0.115, 0, 0);
    add(g, new THREE.CylinderGeometry(0.095, 0.08, LEG + 0.06, 8), M.skin, 0, -LEG / 2 + 0.03, 0);
    const foot = add(g, new THREE.SphereGeometry(0.1, 8, 6), M.skin, 0, -LEG + 0.03, 0.05);
    foot.scale.set(0.95, 0.55, 1.4);
    hips.add(g);
    return g;
  });

  const arms = [-1, 1].map((s) => {
    const g = new THREE.Group();
    const upper = add(g, new THREE.CylinderGeometry(0.08, 0.09, 1, 8), M.skin, 0, 0.5, 0);
    // ref f=1590: compact fists barely wider than the sleeve, not mittens
    const glove = add(g, new THREE.SphereGeometry(0.108, 10, 8), M.glove, 0, 1, 0);
    glove.scale.set(1, 0.95, 1);
    const cuff = add(g, new THREE.CylinderGeometry(0.1, 0.088, 0.15, 8), M.glove, 0, 0.88, 0, false);
    root.add(g);
    return { g, upper, glove, cuff, s };
  });

  const hammer = new THREE.Group();
  root.add(hammer);
  const HANDLE = 0.74;
  add(hammer, new THREE.CylinderGeometry(0.036, 0.04, HANDLE, 7), M.handle, 0, HANDLE / 2, 0);
  const hh = add(hammer, new THREE.BoxGeometry(0.34, 0.36, 0.54), M.head, 0, HANDLE + 0.08, 0);
  hh.geometry = hh.geometry.toNonIndexed();
  hh.geometry.computeVertexNormals();
  add(hammer, new THREE.BoxGeometry(0.37, 0.39, 0.1), M.headLight, 0, HANDLE + 0.08, 0.24, false);
  add(hammer, new THREE.BoxGeometry(0.37, 0.39, 0.1), M.headLight, 0, HANDLE + 0.08, -0.24, false);
  add(hammer, new THREE.BoxGeometry(0.12, 0.08, 0.12), M.handle, 0, HANDLE + 0.29, 0, false);

  const UP = new THREE.Vector3(0, 1, 0);
  const v0 = new THREE.Vector3();
  const v1 = new THREE.Vector3();
  const v2 = new THREE.Vector3();
  const q = new THREE.Quaternion();
  const placeArm = (arm, from, to) => {
    v2.subVectors(to, from);
    const len = Math.max(v2.length(), 0.05);
    arm.g.position.copy(from);
    arm.g.quaternion.setFromUnitVectors(UP, v2.multiplyScalar(1 / len));
    arm.upper.scale.y = len;
    arm.upper.position.y = len / 2;
    arm.glove.position.y = len;
    arm.cuff.position.y = len - 0.17;
  };

  /** State needed by the effects: world position of the hammer head when it is on the ground. */
  const hit = new THREE.Vector3();

  function update(frame, t) {
    const rest = smooth(REST(frame));
    const crouch = CROUCH(frame);
    const lean = LEAN(frame);
    const a = HAMMER(frame) * DEG;
    const yaw = YAW(frame) * DEG;
    const settled = frame > 1519;
    const cheer = smooth((frame - 1531) / 4) * 0.35;
    const bob = settled ? Math.sin(t * 2.4) * 0.09 : 0;

    root.position.set(POS_X(frame), 0, POS_Z(frame));
    root.scale.setScalar(1.12);
    root.rotation.y = yaw;
    const hipY = LEG - crouch * 0.05 + bob;
    hips.position.set(0, hipY, 0);
    // settled: leaning back against the wall with the chest and face to the camera (ref f=1560-1604)
    body.rotation.set(lean + (settled ? -0.12 : 0), 0, settled ? Math.sin(t * 2.2) * 0.14 : 0);
    head.rotation.x = -lean * 0.55 + (settled ? -0.12 : 0);
    const run = frame < 1446 ? Math.sin(frame * 2.4) : 0;
    legs[0].rotation.set(run * 0.7 - crouch * 0.5, 0, -crouch * 0.35 - cheer * 0.15);
    legs[1].rotation.set(-run * 0.7 - crouch * 0.5, 0, crouch * 0.35 + cheer * 1.0);
    legs[1].position.y = cheer * 0.06;

    // two-handed swing pose
    const pivot = v0.set(0.02, hipY + 0.4 + 0.2 * Math.sin(a) - crouch * 0.12, 0.4 * Math.cos(a * 0.5) + 0.06 + lean * 0.14);
    const dir = v1.set(0, Math.sin(a), Math.cos(a));
    hammer.position.copy(pivot).addScaledVector(dir, -0.1);
    hammer.rotation.set(Math.PI / 2 - a, 0, 0);
    const shY = hipY + 0.42 - lean * 0.04;
    const shZ = lean * 0.42;
    const gripA = new THREE.Vector3().copy(pivot).addScaledVector(dir, 0.02);
    const gripB = new THREE.Vector3().copy(pivot).addScaledVector(dir, 0.24);
    let fromL = new THREE.Vector3(-0.25, shY, shZ);
    let fromR = new THREE.Vector3(0.25, shY, shZ);
    let toL = gripA;
    let toR = gripB;

    if (rest > 0) {
      // hammer stands head-down at his left; left hand on the handle, right hand waves / salutes
      const hx = 0.5;
      const hz = 0.12;
      hammer.position.lerp(v2.set(hx, 0.18 + HANDLE + 0.08, hz), rest);
      hammer.rotation.set(lerp(Math.PI / 2 - a, Math.PI, rest), 0, lerp(0, -0.12, rest));
      const wave = Math.sin(t * 11) * (1 - cheer);
      // salute: the glove beside the helm brim, not above it
      const handR = new THREE.Vector3(lerp(-0.46, -0.32, cheer) - wave * 0.06, hipY + lerp(0.72, 0.76, cheer) + wave * 0.04, lerp(0.16, 0.22, cheer));
      const handL = new THREE.Vector3(hx - 0.04, 0.66 + bob, hz + 0.02);
      fromL = new THREE.Vector3(-0.25, shY, shZ);
      toL = gripA.lerp(handR, rest);
      toR = gripB.lerp(handL, rest);
    }
    if (frame >= 1574) {
      // Victory stride: lean to screen-right, right mitten on the brow, left foot back.
      body.rotation.z = -0.26;
      body.rotation.x = -0.06;
      toL = new THREE.Vector3(-0.08, hipY + 1.02, 0.2);
      legs[1].rotation.set(0.9, 0, 0.2);
    }
    placeArm(arms[0], fromL, toL);
    placeArm(arms[1], fromR, toR);

    root.updateMatrixWorld(true);
    hit.set(0, HANDLE + 0.08, 0).applyMatrix4(hammer.matrixWorld);
  }

  characterShading(root, {
    metal: (m) => m === M.head || m === M.headLight || m === M.buckle || m === M.button || m === M.helmet || m === M.helmetTop,
    skin: (m) => m === M.skin || m === M.skinDark,
  });
  addOutlines(root, { color: 0x1e1a26 });
  return { group: root, update, hit };
}

