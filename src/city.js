import * as THREE from 'three';
import { clamp, lerp, seg, smooth, kf, mulberry32, hash } from './core/util.js';
import { addLights } from './core/mat.js';
import * as B from './models/buildings.js';
import * as P from './models/props.js';
import { createGround } from './city/ground.js';
import * as M from './city/models.js';
import * as FX from './game/fx.js';

const FPS = 30;
const FOV = 22;
/** Camera pitch of the gameplay view the shot starts from, and of the far city view (measured: the walls are round at 42 deg). */
const PITCH_NEAR = (47 * Math.PI) / 180;
const PITCH_FAR = (42 * Math.PI) / 180;
/** Screen pixels per world unit at the hall in the gameplay view (reference frame 1382). */
const PPU0 = 44;

/**
 * Camera track measured from the reference: [frame, hallX, hallY, zoom] where hallX/Y is the screen position of
 * a point on the hall (5 px right of / 130 px above its ground centre at zoom 1) and zoom is relative to frame 1382.
 */
const TRACK = [
  [1383, 587.5, 347.5, 1.0],
  [1384, 588.5, 350.0, 1.0],
  [1385, 588.5, 350.0, 1.0],
  [1386, 588.0, 349.0, 0.999],
  [1387, 589.5, 345.0, 0.963],
  [1388, 590.0, 352.5, 0.871],
  [1389, 594.5, 365.0, 0.761],
  [1390, 606.0, 382.5, 0.551],
  [1391, 610.5, 389.5, 0.476],
  [1392, 612.5, 395.5, 0.412],
  [1393, 615.0, 402.0, 0.319],
  [1394, 616.5, 404.5, 0.288],
  [1395, 619.5, 416.0, 0.244],
  [1396, 624.5, 419.5, 0.2265],
  [1397, 621.5, 415.5, 0.2285],
  [1398, 622.0, 402.0, 0.2295],
  [1399, 618.0, 397.0, 0.2295],
  [1400, 613.0, 402.5, 0.2295],
  [1401, 619.0, 408.0, 0.2295],
  [1402, 621.5, 409.5, 0.2295],
  [1410, 621.0, 410.0, 0.2295],
  [1443, 623.5, 411.5, 0.2288],
];
const YAW_START = 1397;
const YAW_RATE = (-0.1 * Math.PI) / 180;

const CITY = { x: -0.6, z: -1.5, r: 20.4 };
const ANNEX = { x: 31.5, z: -26.2, r: 9.4 };
const CAMP = { x: 10.5, z: -44.3, r: 10.6 };
const CORRIDOR_W = 2.9;
const ROAD_C = [0.3, 0.0];
const ROAD_R = [4.8, 11.3];
const LOBES = [
  [-0.3, -2.8, 7.1],
  [9.5, -9.5, 7.2],
  [9.5, 1.5, 5.2],
  [9.5, 6.5, 5.5],
];
const BLOB = [7.4, -4.3];
const HOUSE_SCALE = 0.82;

/** x, z, ry, generator options, frame the roof shows up on the ground, frame the house stands. */
const HOUSES = [
  [-8.7, -1.6, 0.0, { w: 4.3, d: 3.4, seed: 11 }, 1384, 1386],
  [-3.6, 7.7, 0.5, { w: 4.2, d: 3.4, seed: 12 }, 1383.7, 1385],
  [-5.6, -8.7, -0.55, { w: 4.2, d: 3.4, seed: 13 }, 1386, 1387],
  [3.0, -9.2, 0.6, { w: 4.0, d: 3.3, seed: 14 }, 1386.6, 1387.6],
  [8.6, -0.4, 0.0, { w: 4.0, d: 3.3, seed: 15 }, 1388, 1389],
  [16.0, -1.5, 1.45, { w: 4.6, d: 3.8, wallH: 2.3, roofH: 2.3, emblem: 'cross', seed: 16 }, 1389, 1390.5],
  [11.6, 8.3, -0.45, { w: 4.2, d: 3.4, seed: 17 }, 1390.5, 1392],
  [2.6, 13.6, 0.3, { w: 4.2, d: 3.4, seed: 18 }, 1392.5, 1394],
  [-5.0, 14.9, 0.0, { w: 3.4, d: 3.0, wallH: 1.4, roofH: 1.5, seed: 19 }, 1393.5, 1395],
  [-12.0, 10.5, -0.5, { w: 4.4, d: 3.6, emblem: 'x', seed: 20 }, 1395, 1396.5],
  [-17.0, -1.7, 0.0, { w: 4.6, d: 3.4, seed: 21 }, 1396.5, 1398],
  [-14.4, -11.1, -0.5, { w: 5.0, d: 4.0, wallH: 2.0, roofH: 2.1, emblem: 'cross', seed: 22 }, 1396.5, 1398],
  [5.2, -17.1, 0.25, { w: 5.2, d: 4.0, wallH: 1.8, roofH: 2.0, emblem: 'x', seed: 23 }, 1397.5, 1399],
  [-6.0, -17.1, -0.3, { w: 3.4, d: 3.0, wallH: 1.5, roofH: 1.5, chimney: false, seed: 24 }, 1399.5, 1401.5],
  [27.2, -26.5, 0.4, { w: 3.6, d: 3.0, emblem: 'x', seed: 31 }, 1388, 1389.5],
  [34.6, -27.5, -0.3, { w: 4.4, d: 3.8, wallH: 2.4, roofH: 2.3, emblem: 'cross', seed: 32 }, 1388, 1389.5],
  [32.6, -19.2, 0.5, { w: 3.4, d: 3.0, emblem: 'x', seed: 33 }, 1388.5, 1390],
  // Infill so the main island reads as a town (the first 14 left wide empty sand).
  [12.4, -8.6, 0.4, { w: 3.4, d: 2.8, wallH: 1.4, roofH: 1.4, chimney: false, seed: 51 }, 1387, 1388.4],
  [-9.4, -6.2, 0.2, { w: 3.3, d: 2.8, wallH: 1.35, roofH: 1.35, seed: 52 }, 1387.4, 1388.8],
  [4.4, 6.2, -0.4, { w: 3.6, d: 3.0, seed: 53 }, 1391.6, 1393],
  [-2.2, 9.4, 0.15, { w: 3.2, d: 2.7, wallH: 1.3, roofH: 1.3, chimney: false, seed: 54 }, 1388.8, 1390],
  [14.2, 5.4, 0.8, { w: 3.5, d: 3.0, emblem: 'x', seed: 55 }, 1389.2, 1390.6],
  [-15.6, 4.6, -0.2, { w: 3.6, d: 3.0, seed: 56 }, 1389.6, 1391],
  [6.8, -13.4, 0.3, { w: 3.3, d: 2.8, chimney: false, seed: 57 }, 1390, 1391.4],
  [-1.4, -13.6, -0.15, { w: 3.4, d: 2.9, seed: 58 }, 1390.4, 1391.8],
  [17.4, -8.2, 1.1, { w: 3.2, d: 2.7, wallH: 1.3, roofH: 1.25, seed: 59 }, 1391, 1392.4],
  [-18.2, -8.4, 0.4, { w: 3.5, d: 2.9, seed: 60 }, 1391.4, 1392.8],
  [9.2, 12.4, -0.35, { w: 3.3, d: 2.8, chimney: false, seed: 61 }, 1392, 1393.4],
  [-8.8, 8.6, 0.55, { w: 3.2, d: 2.7, seed: 62 }, 1392.6, 1394],
];

/** Red camp in the far view, rebuilt in stone like the reference: a red-roofed keep and two tiled barracks (x, z, yaw, scale). */
const CAMP_KEEP = [10.3, -49.0, 0.0, 0.9];
const CAMP_TENTS = [
  [4.2, -42.6, -0.9, 0.95],
  [17.0, -43.2, -0.9, 0.95],
];

/** cx, cz, rx, rz, height, seed */
const MESAS = [
  [-25, -61.2, 15.5, 14.2, 11, 3],
  [-68, -61.2, 13, 18.6, 11, 4],
  [22.5, -68.9, 8, 9.8, 10, 5],
  [44.5, -45.4, 8, 7.7, 5.5, 6],
  [-56.5, 8.7, 7.5, 12.6, 9, 7],
  [-36.5, -30.1, 2.3, 2.8, 2.6, 8],
  [-10.6, -26.5, 3.2, 2.7, 3.2, 9],
  [-30, 23.5, 3.6, 3.7, 4, 10],
  [33.5, 30.1, 5.5, 4.9, 6.5, 11],
  [25.2, 9.2, 1.9, 1.9, 1.8, 12],
  [53, 5.5, 2.0, 2.0, 2.2, 13],
  [-38, 37.2, 3, 2.8, 3, 14],
  [70, -21.9, 6, 8.7, 6, 15],
  [-80, -21.9, 6, 9.8, 7, 16],
  [62, 35.0, 5, 4.4, 4, 17],
];

/** Warm night lights: x, y, z, intensity, cutoff distance. */
const TORCHES = [
  [2.9, 2.0, 3.0, 1, 12],
  [-3.4, 2.0, 1.7, 1, 12],
  [1.2, 2.0, -5.0, 0.8, 11],
  [-11.5, 2.0, -6.0, 0.9, 11],
  [3.6, 2.0, -13.8, 1.1, 11],
  [-6.2, 2.2, -14.9, 1.2, 10],
  [12.2, 2.0, 2.6, 1, 12],
  [-13.2, 2.0, 6.1, 0.9, 11],
  [-3.2, 2.0, 12.0, 0.9, 11],
  [8.2, 2.0, 12.0, 0.9, 11],
  [12.0, 2.0, -9.8, 0.8, 11],
  [29.6, 2.0, -23.0, 1, 11],
  [35.2, 2.0, -23.6, 0.9, 10],
  // red camp: lamps by the keep door and each tent rather than one pool in the middle
  [10.6, 2.0, -46.6, 0.8, 9],
  [5.6, 2.0, -40.8, 0.7, 8],
  [16.0, 2.0, -41.4, 0.7, 8],
];
const FILLS = [
  [CITY.x, 15, CITY.z + 4, 1.5, 28],
  [ANNEX.x, 9, ANNEX.z, 1.0, 14],
  [CAMP.x, 10, CAMP.z, 1.1, 15],
];

/** Shared gameplay model if its factory exists and works, otherwise the local stand-in. */
function shared(factory, args, fallback) {
  if (typeof factory === 'function') {
    try {
      const o = factory(...args);
      if (o && o.isObject3D) return o;
    } catch (e) {
      console.warn('city: shared model failed, using stand-in', e);
    }
  }
  return fallback();
}

const mix3 = (a, b, k) => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];

function trackAt(f) {
  const n = TRACK.length;
  if (f <= TRACK[0][0]) return TRACK[0];
  if (f >= TRACK[n - 1][0]) return TRACK[n - 1];
  let i = 1;
  while (TRACK[i][0] < f) i++;
  const a = TRACK[i - 1];
  const b = TRACK[i];
  const k = (f - a[0]) / (b[0] - a[0]);
  // zoom is interpolated geometrically so the pull-out speed stays even between frames
  return [f, lerp(a[1], b[1], k), lerp(a[2], b[2], k), a[3] * (b[3] / a[3]) ** k];
}

function ringPoints(c, r, a0, a1, step) {
  const n = Math.max(2, Math.round((Math.abs(a1 - a0) * r) / step));
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const a = lerp(a0, a1, i / n);
    pts.push([c.x + Math.cos(a) * r, c.z + Math.sin(a) * r]);
  }
  return pts;
}

function instanced(geo, material, count, { cast = true, receive = true } = {}) {
  const m = new THREE.InstancedMesh(geo, material, count);
  m.castShadow = cast;
  m.receiveShadow = receive;
  m.frustumCulled = false;
  return m;
}

export function createCity() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x45b0ea);
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 2, 900);
  camera.rotation.order = 'YXZ';

  const lights = addLights(scene);
  const dayLight = {
    hemiSky: lights.hemi.color.clone(),
    hemiGround: lights.hemi.groundColor.clone(),
    ambient: lights.ambient.color.clone(),
    sun: lights.sun.color.clone(),
  };
  const sunDirDay = new THREE.Vector3(-9, 22, 7).normalize();
  const sunDirNight = new THREE.Vector3(11, 15, -10).normalize();
  const sunDir = new THREE.Vector3();
  const lup = new THREE.Color();
  const lupDay = new THREE.Color();

  const vc = M.vcMat();
  const mesaMat = M.vcMat();
  const mesaTop = new THREE.Color().setRGB(M.C.mesaTop[0] / 255, M.C.mesaTop[1] / 255, M.C.mesaTop[2] / 255, THREE.SRGBColorSpace);
  // roofs (blue-dominant vertex colours) keep some glow at night, as in the reference
  const roofGlow = { value: 0 };
  const houseMat = M.vcMat();
  houseMat.onBeforeCompile = (shader) => {
    shader.uniforms.uRoofGlow = roofGlow;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uRoofGlow;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += uRoofGlow * vColor.rgb * vec3(0.35, 0.8, 1.0) * step(vColor.r * 2.2, vColor.b);');
  };
  houseMat.customProgramCacheKey = () => 'city-house';
  const dummy = new THREE.Object3D();
  const mk = (geo, material = vc) => {
    const m = new THREE.Mesh(geo, material);
    m.castShadow = true;
    m.receiveShadow = true;
    scene.add(m);
    return m;
  };

  // ---- ground -------------------------------------------------------------------------------------------------
  const corridorAng = Math.atan2(ANNEX.z - CITY.z, ANNEX.x - CITY.x);
  const corridorLen = Math.hypot(ANNEX.z - CITY.z, ANNEX.x - CITY.x);
  const roadAng = Math.atan2(ANNEX.z - ROAD_C[1], ANNEX.x - ROAD_C[0]);
  const skirts = MESAS.slice(0, 12).map(([cx, cz, rx, rz]) => [cx + rx * 0.25, cz + rz * 0.4, Math.min(rx, rz) * 0.95]);
  skirts.push([0.5, -33.3, 2.2], [17.5, -31.9, 2.0], [-24, -44.3, 5]);
  const ground = createGround({
    lobes: LOBES,
    discs: [
      [ANNEX.x, ANNEX.z, ANNEX.r],
      [CAMP.x, CAMP.z, CAMP.r],
    ],
    corridor: [CITY.x, CITY.z, ANNEX.x, ANNEX.z],
    corridorW: CORRIDOR_W + 0.1,
    skirts,
    roadC: ROAD_C,
    roadR: ROAD_R,
    spokes: [
      [Math.PI / 2, ROAD_R[0], ROAD_R[1], 0],
      [Math.PI / 4, ROAD_R[0], ROAD_R[1], 0.2],
      [(3 * Math.PI) / 4, ROAD_R[0], ROAD_R[1], 0.5],
      [roadAng, ROAD_R[0], 36, 0.6],
      [(-3 * Math.PI) / 4, ROAD_R[0], ROAD_R[1], 0.9],
      [-1.4, ROAD_R[0], ROAD_R[1], 1.0],
    ],
  });
  scene.add(ground.mesh);
  const gu = ground.uniforms;

  // ---- gameplay base that the time-lapse starts from ---------------------------------------------------------------
  const fencePts = [];
  LOBES.forEach(([cx, cz, r], li) => {
    const n = Math.round((2 * Math.PI * r) / 0.53);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const x = cx + Math.cos(a) * r;
      const z = cz + Math.sin(a) * r;
      if (LOBES.every(([ox, oz, or], lj) => lj === li || Math.hypot(x - ox, z - oz) > or - 0.05)) fencePts.push([x, z]);
    }
  });
  const fence = instanced(M.postGeo(), vc, fencePts.length);
  fencePts.forEach(([x, z], i) => {
    dummy.position.set(x, 0, z);
    dummy.rotation.set(0, hash(i, 3) * 6, 0);
    dummy.scale.set(1, 0.92 + hash(i, 7) * 0.2, 1);
    dummy.updateMatrix();
    fence.setMatrixAt(i, dummy.matrix);
  });
  scene.add(fence);

  const oldBase = new THREE.Group();
  scene.add(oldBase);
  const addOld = (obj, x, z, ry = 0) => {
    obj.position.set(x, 0, z);
    obj.rotation.y = ry;
    obj.traverse((o) => {
      if (o.isMesh) {
        o.castShadow = true;
        o.receiveShadow = true;
      }
    });
    oldBase.add(obj);
    return obj;
  };
  const standIn = (geo, ry = 0) => () => {
    const m = new THREE.Mesh(geo(), vc);
    m.rotation.y = ry;
    const g = new THREE.Group();
    g.add(m);
    return g;
  };
  addOld(shared(B.makeTower, [], standIn(M.watchtowerGeo)), 1.2, -7.4);
  addOld(shared(B.makeBarracks, ['blue'], standIn(() => M.houseGeo({ w: 4.8, d: 3.9, wallH: 1.6, roofH: 2.0, emblem: 'x', chimney: false, seed: 5 }), 0.62)), 7.2, -4.4);
  const planks = addOld(shared(P.makePlankPile, [], standIn(M.depotGeo, 0.6)), 7.6, -9.8);
  if (planks.userData.setCount) planks.userData.setCount(planks.userData.max || 60);
  addOld(shared(P.makePad, ['depot'], standIn(() => M.padGeo(3.4), 0.6)), 7.6, -9.8);
  const coins = addOld(shared(P.makeCoinStacks, [], standIn(M.coinsGeo, 0.3)), 10.0, 0.6);
  if (coins.userData.setCount) coins.userData.setCount(88);
  addOld(shared(P.makePad, ['depot'], standIn(() => M.padGeo(3.0), 0.6)), 10.0, 0.6);
  const goldRock = shared(P.makeGoldMine, [], standIn(() => M.goldRockGeo(5)));
  goldRock.position.set(9.6, 0, 5.0);
  goldRock.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  scene.add(goldRock);

  // ---- permanent scenery ---------------------------------------------------------------------------------------
  const hall = shared(B.makeTownHall, [2], standIn(M.hallGeo));
  hall.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  scene.add(hall);
  // the enemy camp is lamplit at night in the ref: its buildings get their own materials with a warm glow
  const campMats = [];
  // team roofs (vertex-coloured, shared per building) turn a muted rose under the camp lamps
  const campRoofs = [];
  const CAMP_ROSE = new THREE.Color(0.62, 0.3, 0.32);
  // the ref's camp tiles are a pink crimson even before dusk
  const CAMP_PINK = new THREE.Color(0.75, 0.3, 0.36);
  const campBuild = (obj, [x, z, ry, sc]) => {
    obj.position.set(x, 0, z);
    obj.rotation.y = ry;
    obj.scale.setScalar(sc);
    obj.traverse((o) => {
      if (o.isMesh) o.castShadow = o.receiveShadow = true;
      if (o.isMesh && o.material && o.material.emissive && !o.material.vertexColors) {
        o.material = o.material.clone();
        campMats.push(o.material);
      } else if (o.isMesh && o.material?.userData.team) {
        if (!campRoofs.some((r) => r.m === o.material)) campRoofs.push({ m: o.material, base: o.material.color.clone() });
        // the ref's camp tiles are smooth crimson: neutral, low-contrast shading instead of the blue-dark tile rows
        o.userData.noOutline = true;
        for (const h of o.children) if (h.userData.isHull) h.visible = false;
        const col = o.geometry.getAttribute('color');
        if (col) {
          o.geometry = o.geometry.clone();
          const c = o.geometry.getAttribute('color');
          for (let i = 0; i < c.count; i++) {
            const l = 0.62 + 0.4 * ((c.getX(i) + c.getY(i) + c.getZ(i)) / 3);
            c.setXYZ(i, l, l, l);
          }
        }
      } else if (o.isLineSegments && o.material?.color?.getHex() === 0x14287a) {
        o.material = o.material.clone();
        o.material.color.setHex(0x4a1a24);
        o.material.opacity = 0.45;
      }
    });
    scene.add(obj);
  };
  const redKeep = shared(B.makeTownHall, [2], () => new THREE.Mesh(M.houseGeo({ w: 3.6, d: 3.4, wallH: 3.0, roofH: 2.3, roof: M.C.red, seed: 41 }), vc));
  if (redKeep.userData.setTeam) redKeep.userData.setTeam('red');
  campBuild(redKeep, CAMP_KEEP);
  CAMP_TENTS.forEach((t, i) => campBuild(shared(B.makeBarracks, ['red', 'tiles'], () => new THREE.Mesh(M.houseGeo({ w: 4.4, d: 3.6, roof: M.C.red, emblem: 'x', seed: 42 + i }), vc)), t));
  // furnace: squat dark dome with a glowing mouth in the middle of the camp
  const furnace = new THREE.Group();
  const furnBody = new THREE.Mesh(new THREE.SphereGeometry(0.95, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x8a7e86 }));
  furnBody.scale.y = 0.85;
  const furnBase = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 1.1, 0.25, 14), new THREE.MeshLambertMaterial({ color: 0x9a8e92 }));
  furnBase.position.y = 0.12;
  const furnMouth = new THREE.Mesh(new THREE.CircleGeometry(0.34, 12), new THREE.MeshBasicMaterial({ color: 0xff5a2a }));
  furnMouth.position.set(0, 0.42, 0.9);
  furnMouth.rotation.x = -0.25;
  const furnTop = new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.26, 0.3, 10), new THREE.MeshBasicMaterial({ color: 0xff7a3a }));
  furnTop.position.y = 0.88;
  furnace.add(furnBase, furnBody, furnMouth, furnTop);
  furnace.position.set(10.2, 0, -43.0);
  furnace.traverse((o) => {
    if (o.isMesh) o.castShadow = o.receiveShadow = true;
  });
  scene.add(furnace);

  const scenery = [];
  if (typeof P.makeDeadTree === 'function') {
    [
      [9.8, -11.8],
      [11.0, -11.3],
      [12.0, -12.0],
      [12.8, -11.1],
    ].forEach(([x, z], i) => {
      const tree = shared(P.makeDeadTree, [i], () => new THREE.Group());
      tree.position.set(x, 0, z);
      tree.traverse((o) => {
        if (o.isMesh) o.castShadow = o.receiveShadow = true;
      });
      scene.add(tree);
    });
  } else scenery.push(M.place(M.trunksGeo(), 9.8, 0, -11.8));
  const mesaParts = [];
  for (const [cx, cz, rx, rz, h, seed] of MESAS) mesaParts.push(...M.mesaParts(cx, cz, rx, rz, h, seed));
  mk(M.merge(mesaParts), mesaMat);
  const rs = mulberry32(99);
  const cityGreens = mk(
    M.merge([
      M.place(M.cactusGeo(0.9), -6.6, 0, 2.8, 1),
      M.place(M.cactusGeo(0.9), 9.2, 0, -5.7, 2),
      M.place(M.cactusGeo(0.9), -11.6, 0, -17.5, 3),
      M.place(M.bushGeo(0.5), -7.6, 0, 6.1),
      M.place(M.bushGeo(0.5), 13.6, 0, -6.8),
    ]),
  );
  const greens = [
    [-7.5, -11.5, 1.1],
    [-17.5, -43.7, 1.2],
    [25.6, 7.9, 0.9],
    [27.5, -60.1, 1.2],
    [39, -40.4, 1.1],
    [-27.5, -46.5, 1.3],
    [33, 36.1, 1.1],
  ];
  for (const [x, z, s] of greens) scenery.push(M.place(M.cactusGeo(s), x, 0, z, rs() * 6));
  const bushes = [
    [-6.3, -12.2, 0.55],
    [-24, -43.7, 0.6],
    [-21, -45.4, 0.5],
    [-14.5, -45.9, 0.5],
    [1.5, -57.9, 0.6],
    [14.5, -30.1, 0.5],
    [-19.5, -16.9, 0.6],
    [16.5, -60.1, 0.6],
    [-40, -45.9, 0.6],
    [-52, 21.9, 0.6],
    [35, -62.3, 0.5],
    [22, 15.8, 0.5],
  ];
  for (const [x, z, r] of bushes) scenery.push(M.place(M.bushGeo(r), x, 0, z, rs() * 6));
  const campPosts = Math.round((2 * Math.PI * (CAMP.r - 0.3)) / 0.58);
  mk(M.merge(scenery));
  // the ref camp palisade is pale: cream-capped pink posts over a red foot band
  const campFence = instanced(M.postGeo(M.C.red, [222, 150, 146], [244, 226, 210], 0.27, 1.25), vc, campPosts);
  for (let i = 0; i < campPosts; i++) {
    const a = (i / campPosts) * Math.PI * 2;
    dummy.position.set(CAMP.x + Math.cos(a) * (CAMP.r - 0.3), 0, CAMP.z + Math.sin(a) * (CAMP.r - 0.3));
    dummy.rotation.set(0, 0, 0);
    dummy.scale.set(1, 1, 1);
    dummy.updateMatrix();
    campFence.setMatrixAt(i, dummy.matrix);
  }
  scene.add(campFence);

  // ---- houses --------------------------------------------------------------------------------------------------
  const puffs = [];
  const rp = mulberry32(2024);
  const windows = [];
  const houses = HOUSES.map(([x, z, ry, opts, f0, f1]) => {
    const geo = M.houseGeo(opts);
    const mesh = mk(geo, houseMat);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = ry;
    mesh.scale.setScalar(HOUSE_SCALE);
    const top = geo.userData.top * HOUSE_SCALE;
    if (f1 > 0) {
      for (let i = 0; i < 12; i++) {
        puffs.push({
          x: x + (rp() - 0.5) * 3.4,
          y: top * (0.3 + rp() * 0.6),
          z: z + (rp() - 0.2) * 2.2,
          f0: f1 - 2.0 + rp() * 2.2,
          dur: 1.6 + rp() * 2.0,
          size: i < 3 ? 0.4 + rp() * 0.35 : 0.16 + rp() * 0.2,
        });
      }
    }
    const k = HOUSE_SCALE;
    const dx = geo.userData.door[0] * k;
    const dz = geo.userData.door[1] * k;
    const c = Math.cos(ry);
    const s = Math.sin(ry);
    windows.push([x + dx * c + (dz + 0.07) * s, 0.86 * k, z - dx * s + (dz + 0.07) * c, ry, 0.62 * k, 0.86 * k]);
    const wx = (opts.w || 4) * 0.22 * k;
    windows.push([x + wx * c + (dz + 0.08) * s, (0.3 + (opts.wallH || 1.6) * 0.58) * k, z - wx * s + (dz + 0.08) * c, ry, 0.5 * k, 0.4 * k]);
    return { mesh, f0, f1 };
  });

  // smithy next to the last house: stone stack, anvil rocks
  const smithy = mk(
    M.merge([
      M.cy(0.75, 1.0, 3.8, [108, 116, 150], { pos: [-8.6, 1.9, -19.2], seg: 8 }),
      M.cy(0.95, 0.95, 0.4, [86, 92, 122], { pos: [-8.6, 3.9, -19.2], seg: 8 }),
      ...[
        [-9.8, -16.6, 0.9],
        [-8.2, -15.5, 0.7],
        [-10.6, -18.2, 0.8],
        [-3.4, -18.8, 0.8],
        [-2.6, -17.6, 0.6],
      ].map(([x, z, r], i) => M.part(new THREE.IcosahedronGeometry(r, 0), [168, 176, 200], { pos: [x, r * 0.5, z], rot: [i, i * 2, 0] })),
    ]),
  );
  // farm plot
  const farm = mk(
    M.merge(
      [0, 1, 2, 3].map((i) => M.bx(1.5, 0.12, 1.5, i % 3 ? [200, 196, 110] : [150, 180, 96], { pos: [-16.6 + (i % 2) * 1.7, 0.06, 2.9 + Math.floor(i / 2) * 1.7] })),
    ),
  );

  // ---- city wall -----------------------------------------------------------------------------------------------
  const gapMain = Math.asin(CORRIDOR_W / CITY.r);
  const gapAnnex = Math.asin(CORRIDOR_W / ANNEX.r);
  const SEG = 1.7;
  const wallMat = M.vcMat();
  const towerGeo = M.wallTowerGeo();
  function buildWall(paths, towers, order) {
    const segs = [];
    for (const pts of paths) {
      for (let i = 0; i < pts.length - 1; i++) {
        const [x0, z0] = pts[i];
        const [x1, z1] = pts[i + 1];
        segs.push({ x: (x0 + x1) / 2, z: (z0 + z1) / 2, ry: -Math.atan2(z1 - z0, x1 - x0), len: Math.hypot(x1 - x0, z1 - z0) });
      }
    }
    const wallMesh = instanced(M.wallSegGeo(SEG), wallMat, segs.length);
    const towerMesh = instanced(towerGeo, wallMat, towers.length);
    scene.add(wallMesh, towerMesh);
    segs.forEach((s, i) => (s.delay = order(s.x, s.z, i)));
    const tw = towers.map(([x, z, ry], i) => ({ x, z, ry, delay: order(x, z, i + 50) * 0.8 }));
    return { segs, towers: tw, wallMesh, towerMesh };
  }
  const mainTowers = [];
  const nMain = 14;
  for (let i = 0; i <= nMain; i++) {
    const a = corridorAng + gapMain + ((2 * Math.PI - 2 * gapMain) * i) / nMain;
    mainTowers.push([CITY.x + Math.cos(a) * CITY.r, CITY.z + Math.sin(a) * CITY.r, -a]);
  }
  const mainWall = buildWall([ringPoints(CITY, CITY.r, corridorAng + gapMain, corridorAng + 2 * Math.PI - gapMain, SEG)], mainTowers, (x, z, i) => hash(i, 11));
  const annexTowers = [];
  const nAnnex = 8;
  for (let i = 0; i <= nAnnex; i++) {
    const a = corridorAng + Math.PI + gapAnnex + ((2 * Math.PI - 2 * gapAnnex) * i) / nAnnex;
    annexTowers.push([ANNEX.x + Math.cos(a) * ANNEX.r, ANNEX.z + Math.sin(a) * ANNEX.r, -a]);
  }
  const corridorPaths = [-1, 1].map((side) => {
    const ux = Math.cos(corridorAng);
    const uz = Math.sin(corridorAng);
    const d0 = Math.sqrt(CITY.r ** 2 - CORRIDOR_W ** 2) + 1.0;
    const d1 = corridorLen - Math.sqrt(ANNEX.r ** 2 - CORRIDOR_W ** 2) - 1.0;
    const n = Math.round((d1 - d0) / SEG);
    const pts = [];
    for (let i = 0; i <= n; i++) {
      const d = lerp(d0, d1, i / n);
      pts.push([CITY.x + ux * d - uz * CORRIDOR_W * side, CITY.z + uz * d + ux * CORRIDOR_W * side]);
    }
    return pts;
  });
  const annexWall = buildWall(
    [ringPoints(ANNEX, ANNEX.r, corridorAng + Math.PI + gapAnnex, corridorAng + 3 * Math.PI - gapAnnex, SEG), ...corridorPaths],
    annexTowers,
    (x, z, i) => hash(i, 5) * 0.5,
  );
  const rw = mulberry32(7);
  const sparkle = (wall, fa, fb) => {
    for (const s of wall.segs) {
      for (let k = 0; k < 2; k++) {
        if (rw() < 0.45) continue;
        puffs.push({ x: s.x + (rw() - 0.5) * 1.6, y: 1.2 + rw() * 1.6, z: s.z + (rw() - 0.5) * 1.6, f0: lerp(fa, fb, rw()), dur: 2.5 + rw() * 5, size: 0.3 + rw() * 0.3 });
      }
    }
  };
  sparkle(annexWall, 1396.8, 1398.6);
  sparkle(mainWall, 1396.8, 1400.5);

  function updateWall(wall, f, fStart, spread) {
    wall.segs.forEach((s, i) => {
      const k = smooth(seg(f, fStart + s.delay * spread, fStart + s.delay * spread + 0.7));
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(s.len / SEG, Math.max(k, 1e-4), k > 0 ? 1 : 1e-4);
      dummy.updateMatrix();
      wall.wallMesh.setMatrixAt(i, dummy.matrix);
    });
    wall.towers.forEach((s, i) => {
      const k = smooth(seg(f, fStart + s.delay * spread, fStart + s.delay * spread + 0.7));
      dummy.position.set(s.x, 0, s.z);
      dummy.rotation.set(0, s.ry, 0);
      dummy.scale.set(k > 0 ? 1 : 1e-4, Math.max(k, 1e-4), k > 0 ? 1 : 1e-4);
      dummy.updateMatrix();
      wall.towerMesh.setMatrixAt(i, dummy.matrix);
    });
    wall.wallMesh.instanceMatrix.needsUpdate = true;
    wall.towerMesh.instanceMatrix.needsUpdate = true;
  }
  const annexWallMat = M.vcMat();
  annexWall.wallMesh.material = annexWallMat;
  annexWall.towerMesh.material = annexWallMat;

  // ---- puffs, night glows ----------------------------------------------------------------------------------------
  const puffMesh = instanced(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), puffs.length, { cast: false, receive: false });
  scene.add(puffMesh);

  const windowMat = new THREE.MeshBasicMaterial({ color: 0xffb050 });
  const windowMesh = instanced(new THREE.BoxGeometry(1, 1, 0.06), windowMat, windows.length, { cast: false, receive: false });
  windows.forEach(([x, y, z, ry, w, h], i) => {
    dummy.position.set(x, y, z);
    dummy.rotation.set(0, ry, 0);
    dummy.scale.set(w, h, 1);
    dummy.updateMatrix();
    windowMesh.setMatrixAt(i, dummy.matrix);
  });
  scene.add(windowMesh);

  const warm = new THREE.Color().setRGB(1.0, 0.46, 0.24);
  const warmFill = new THREE.Color().setRGB(1.0, 0.38, 0.21);
  const torches = TORCHES.map(([x, y, z, k, dist]) => {
    const l = new THREE.PointLight(warm, 0, dist, 1.2);
    l.position.set(x, y, z);
    scene.add(l);
    return { l, k };
  });
  const fills = FILLS.map(([x, y, z, k, dist]) => {
    const l = new THREE.PointLight(warmFill, 0, dist, 0.0001);
    l.position.set(x, y, z);
    scene.add(l);
    return { l, k };
  });
  const glowMat = new THREE.SpriteMaterial({ map: M.glowTexture(), color: 0xffb860, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true });
  const glows = TORCHES.map(([x, y, z, k]) => {
    const s = new THREE.Sprite(glowMat);
    s.position.set(x, y * 0.6, z);
    s.userData.k = k;
    scene.add(s);
    return s;
  });

  // ---- haze overlay --------------------------------------------------------------------------------------------
  const rh = mulberry32(31);
  const haze = [];
  const hazeBlob = (x, y, r, a, n, spread) => {
    for (let i = 0; i < n; i++) haze.push({ x: x + (rh() - 0.5) * spread * 0.6, y: y + (rh() - 0.5) * spread * 2, r: r * (0.7 + rh() * 0.6), a: a * (0.7 + rh() * 0.5), ph: rh() * 6.28 });
  };
  hazeBlob(1260, 380, 210, 0.55, 9, 340);
  hazeBlob(1130, 520, 130, 0.3, 4, 200);
  hazeBlob(1180, 120, 120, 0.3, 3, 120);
  hazeBlob(0, 260, 120, 0.5, 4, 90);
  hazeBlob(10, 620, 110, 0.5, 4, 110);
  hazeBlob(60, 30, 150, 0.35, 3, 40);
  hazeBlob(900, 700, 120, 0.22, 3, 60);

  const state = { f: 1383, night: 0, hazeK: 0, blur: 0 };

  // Radial smear used while the camera yanks out. Composited in render() so a screenshot includes it.
  const blurTarget = new THREE.WebGLRenderTarget(1280, 720);
  const blurScene = new THREE.Scene();
  const blurCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const blurMat = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: blurTarget.texture }, uAmount: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
    fragmentShader: /* glsl */ `
      precision highp float;
      uniform sampler2D tDiffuse;
      uniform float uAmount;
      varying vec2 vUv;
      void main() {
        vec2 c = vec2(0.5);
        vec2 d = vUv - c;
        vec4 col = vec4(0.0);
        float w = 0.0;
        for (int i = 0; i < 7; i++) {
          float k = float(i) / 6.0;
          float wt = 1.0 - k * 0.65;
          col += texture2D(tDiffuse, c + d * (1.0 - uAmount * k)) * wt;
          w += wt;
        }
        gl_FragColor = col / w;
        #include <colorspace_fragment>
      }`,
  });
  blurScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), blurMat));
  const _right = new THREE.Vector3();
  const _up = new THREE.Vector3();
  const _fwd = new THREE.Vector3();
  const _pt = new THREE.Vector3();

  function update(t) {
    const f = clamp(t * FPS, 1383, 1443.99);
    state.f = f;
    // Twilight follows the reference brightness, a few hundredths per frame.
    // The old keys jumped 0.22 in a single frame at 1415, 1418 and 1421.
    const night = kf(f, [
      [1408, 0, 'linear'],
      [1410, 0.04, 'linear'],
      [1412, 0.12, 'linear'],
      [1414, 0.24, 'linear'],
      [1416, 0.39, 'linear'],
      [1418, 0.56, 'linear'],
      [1420, 0.66, 'linear'],
      [1422, 0.78, 'linear'],
      [1424, 0.91, 'linear'],
      [1428, 1, 'linear'],
      [1443, 1, 'linear'],
    ]);
    state.night = night;
    const z0 = trackAt(f)[3];
    const z1 = trackAt(Math.min(f + 1, 1443))[3];
    state.blur = Math.min(0.02, Math.abs(Math.log(z1 / z0)) * 0.22);

    // camera
    const [, sx, sy, zoom] = trackAt(f);
    const ppu = PPU0 * zoom;
    const dist = 720 / (2 * ppu * Math.tan((FOV * Math.PI) / 360));
    camera.fov = FOV;
    camera.rotation.set(-lerp(PITCH_NEAR, PITCH_FAR, smooth(seg(f, 1386, 1391))), YAW_RATE * Math.max(0, f - YAW_START), 0);
    camera.position.set(0, 0, 0);
    camera.updateMatrixWorld();
    camera.matrixWorld.extractBasis(_right, _up, _fwd);
    _fwd.negate();
    const gx = sx - 5 * zoom;
    const gy = sy + 130 * zoom;
    camera.position
      .copy(_fwd)
      .multiplyScalar(-dist)
      .addScaledVector(_right, -(gx - 640) / ppu)
      .addScaledVector(_up, (gy - 360) / ppu);
    camera.near = Math.max(2, dist * 0.3);
    camera.far = dist * 2.2 + 200;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();

    // lights: day rig -> blue night with a low moon from the back right, purple dusk in between
    const dusk = Math.sin(Math.PI * clamp(night)) ** 1.5;
    const tint = (dst, day, nr, ng, nb) => {
      dst.setRGB(lerp(day.r, day.r * nr, night), lerp(day.g, day.g * ng, night) * (1 - 0.22 * dusk), lerp(day.b, day.b * nb, night));
    };
    tint(lights.hemi.color, dayLight.hemiSky, 0.05, 0.05, 0.215);
    tint(lights.hemi.groundColor, dayLight.hemiGround, 0.05, 0.05, 0.2);
    tint(lights.ambient.color, dayLight.ambient, 0.05, 0.05, 0.215);
    tint(lights.sun.color, dayLight.sun, 0.1, 0.1, 0.36);
    sunDir.copy(sunDirDay).lerp(sunDirNight, smooth(night)).normalize();
    const far = smooth(seg(zoom, 1, 0.23));
    const sr = lerp(24, 92, far);
    lights.sun.target.position.set(lerp(1, 0, far), 0, lerp(-2, -20, far));
    lights.sun.position.copy(lights.sun.target.position).addScaledVector(sunDir, 110);
    const sc = lights.sun.shadow.camera;
    sc.left = -sr;
    sc.right = sr;
    sc.top = sr;
    sc.bottom = -sr;
    sc.near = 10;
    sc.far = 230;
    sc.updateProjectionMatrix();
    const up = (dst, col) => {
      const s = lights.sun;
      dst.setRGB(
        (lights.ambient.color.r * lights.ambient.intensity + lights.hemi.color.r * lights.hemi.intensity + col.r * s.intensity * sunDir.y) / Math.PI,
        (lights.ambient.color.g * lights.ambient.intensity + lights.hemi.color.g * lights.hemi.intensity + col.g * s.intensity * sunDir.y) / Math.PI,
        (lights.ambient.color.b * lights.ambient.intensity + lights.hemi.color.b * lights.hemi.intensity + col.b * s.intensity * sunDir.y) / Math.PI,
      );
    };
    up(lup, lights.sun.color);
    lupDay.setRGB(
      (dayLight.ambient.r * lights.ambient.intensity + dayLight.hemiSky.r * lights.hemi.intensity + dayLight.sun.r * lights.sun.intensity * sunDirDay.y) / Math.PI,
      (dayLight.ambient.g * lights.ambient.intensity + dayLight.hemiSky.g * lights.hemi.intensity + dayLight.sun.g * lights.sun.intensity * sunDirDay.y) / Math.PI,
      (dayLight.ambient.b * lights.ambient.intensity + dayLight.hemiSky.b * lights.hemi.intensity + dayLight.sun.b * lights.sun.intensity * sunDirDay.y) / Math.PI,
    );
    /** Albedo that renders as the given sRGB colour on flat ground under light l. */
    const albedo = (dst, rgb, l) => {
      dst.setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, THREE.SRGBColorSpace);
      dst.r /= l.r;
      dst.g /= l.g;
      dst.b /= l.b;
    };

    // ground
    const farK = smooth(seg(f, 1386, 1393));
    // Far water stays the lighter mix: [84,160,206] rendered ~20 levels darker than the
    // reference. Night colours are the model pass (f=1425 #2A4C91 vs ref #2B4D91).
    const water = mix3(mix3([82, 178, 233], [113, 176, 210], farK), [30, 66, 146], night);
    const waterHi = mix3(mix3([132, 206, 244], [133, 191, 221], farK), [62, 92, 172], night);
    albedo(gu.uWater.value, water, lup);
    albedo(gu.uWaterHi.value, waterHi, lup);
    gu.uNightGlow.value = 0.35 * night;
    for (const m of campMats) m.emissive.setRGB(0.34, 0.22, 0.2).multiplyScalar(night);
    for (const r of campRoofs) {
      r.m.color.copy(r.base).lerp(CAMP_PINK, 0.42 * (1 - night)).lerp(CAMP_ROSE, 0.45 * night);
      r.m.emissive.setRGB(0.09, 0.025, 0.03).multiplyScalar(night);
    }
    albedo(gu.uHazeCol.value, [200, 140, 130], lup);
    gu.uHaze.value = (0.26 - 0.2 * night) * smooth(seg(f, 1406, 1414));
    gu.uHazeD.value.set(dist * 1.1, dist * 1.45);
    const sand = mix3([220, 160, 112], [226, 170, 124], farK);
    albedo(gu.uSand.value, sand, lupDay);
    const grow = Math.sin(Math.PI * seg(f, 1385.5, 1390.5));
    albedo(gu.uSandRim.value, mix3([214, 146, 96], [240, 150, 150], grow), lupDay);
    gu.uRimW.value = lerp(0.9, 3.2, grow);
    albedo(gu.uSkirt.value, mix3([222, 150, 100], [70, 52, 84], night), lup);
    albedo(gu.uRoad.value, mix3([196, 120, 100], [184, 118, 104], farK), lupDay);
    albedo(gu.uBlobCol.value, mix3([166, 104, 96], [84, 52, 60], seg(f, 1387.5, 1389)), lupDay);
    scene.background.copy(gu.uWater.value).multiply(lup);
    gu.uTime.value = (f - 1383) / FPS;
    gu.uStreak.value = lerp(0.4, 0.25, farK) * (1 - 0.6 * night);
    gu.uMottle.value = 0.9 * night;
    const wallUp = seg(f, 1396.8, 1398.2);
    gu.uSoft.value = kf(f, [
      [1383.4, 0.0, 'linear'],
      [1384, 0.5, 'linear'],
      [1389, 0.45, 'linear'],
      [1392, 0.08, 'linear'],
    ]);
    gu.uWobble.value = kf(f, [
      [1383.4, 0, 'linear'],
      [1384, 1.0, 'linear'],
      [1391, 0.9, 'linear'],
      [1395, 0.55, 'linear'],
      [1397.2, 0.1, 'linear'],
    ]);
    const lobeGrow = kf(f, [
      [1383.4, 0, 'linear'],
      [1384, 0.9, 'linear'],
      [1386, 1.3, 'linear'],
      [1389, 1.0, 'linear'],
      [1391.5, -3, 'linear'],
    ]);
    LOBES.forEach((l, i) => gu.uLobes.value[i].set(l[0], l[1], l[2] + lobeGrow));
    gu.uLobeOn.value = 1;
    const mainR = kf(f, [
      [1383, 5.5, 'linear'],
      [1386, 7.0, 'linear'],
      [1387, 11.5, 'linear'],
      [1388, 13.3, 'linear'],
      [1389, 15.8, 'linear'],
      [1390, 18.4, 'linear'],
      [1391, CITY.r, 'linear'],
    ]);
    gu.uMain.value.set(CITY.x, CITY.z, mainR + wallUp * 0.25);
    const sweep1 = kf(f, [
      [1386.4, 0, 'linear'],
      [1387, 2.0, 'linear'],
      [1388, 2.9, 'linear'],
      [1389, 3.8, 'linear'],
      [1390, 4.8, 'linear'],
      [1391, 6.5, 'linear'],
    ]);
    const a1 = Math.atan2(BLOB[1] - ROAD_C[1], BLOB[0] - ROAD_C[0]) + 0.25;
    if (sweep1 <= 0) gu.uRing1.value.set(0, -1, -2);
    else gu.uRing1.value.set(a1 + sweep1 / 2, Math.min(sweep1 / 2, Math.PI), Math.min(sweep1 / 2, Math.PI));
    const sweep2 = kf(f, [
      [1395.4, 0, 'linear'],
      [1396.4, 1.7, 'linear'],
      [1397.2, 2.8, 'linear'],
      [1398, 4.2, 'linear'],
      [1398.6, 5.4, 'linear'],
      [1399.4, 6.5, 'linear'],
    ]);
    if (sweep2 <= 0) gu.uRing2.value.set(0, -1, -2);
    else gu.uRing2.value.set(2.1, Math.min(sweep2 / 2, Math.PI), Math.min(sweep2 / 2, Math.PI));
    gu.uSpokeP.value = clamp((f - 1390.3) / 2.6, 0, 3);
    const blob = kf(f, [
      [1384.5, [3.0, 0], 'linear'],
      [1385, [3.5, 0.6], 'linear'],
      [1387, [3.9, 0.7], 'linear'],
      [1388, [3.6, 0.75], 'linear'],
      [1389, [3.0, 0.95], 'linear'],
      [1390, [2.2, 0.85], 'linear'],
      [1391, [1.3, 0.6], 'linear'],
      [1392, [1.0, 0], 'linear'],
    ]);
    gu.uBlob.value.set(BLOB[0], BLOB[1], blob[0], blob[1]);

    // base props that the time-lapse wipes away
    // The wooden ring is gone at the city cut. Holding it to f=1396 left the ring on
    // screen at f=1384 (the largest v7 regression, +3.14). The stone wall rises on its own.
    fence.visible = f < 1383.5;
    oldBase.visible = f < 1384.5;
    cityGreens.visible = f >= 1386.5;
    goldRock.visible = f < 1388.5;
    goldRock.scale.setScalar(lerp(1, 0.55, seg(f, 1386.5, 1388.5)));

    for (const h of houses) {
      if (h.f1 <= 0) continue;
      h.mesh.visible = f >= h.f0 - 0.5;
      const rise = smooth(seg(f, h.f1 - 1.1, h.f1));
      const squash = 1 + 0.12 * Math.sin(Math.PI * seg(f, h.f1, h.f1 + 1.2));
      h.mesh.scale.set(HOUSE_SCALE, HOUSE_SCALE * lerp(0.1, 1, rise) * squash, HOUSE_SCALE);
    }
    smithy.visible = f >= 1398.5;
    smithy.scale.set(1, Math.max(0.01, smooth(seg(f, 1398.5, 1400))), 1);
    farm.visible = f >= 1396.5;

    updateWall(annexWall, f, 1396.6, 1.1);
    updateWall(mainWall, f, 1396.4, 1.3);
    annexWallMat.emissive.setScalar(0.08 * (1 - smooth(seg(f, 1396.8, 1398.6))));
    wallMat.emissive.setScalar(0.3 * (1 - smooth(seg(f, 1398.0, 1399.6))));

    puffs.forEach((p, i) => {
      const k = (f - p.f0) / p.dur;
      const s = k > 0 && k < 1 ? p.size * Math.sin(Math.PI * k) ** 0.6 : 0;
      dummy.position.set(p.x, p.y + Math.max(k, 0) * 0.6, p.z);
      dummy.rotation.set(0, 0, 0);
      dummy.scale.setScalar(Math.max(s, 1e-4));
      dummy.updateMatrix();
      puffMesh.setMatrixAt(i, dummy.matrix);
    });
    puffMesh.instanceMatrix.needsUpdate = true;

    // night lights
    roofGlow.value = 0.36 * smooth(seg(night, 0.3, 0.95));
    const wd = Math.sin(Math.PI * night);
    wallMat.color.setRGB(1 - 0.22 * night + 0.04 * wd, 1 - 0.12 * night + 0.22 * wd, 1 + 0.5 * night + 0.04 * wd);
    annexWallMat.color.copy(wallMat.color);
    const mesaK = kf(f, [
      [1407, 0, 'linear'],
      [1413, 0.27, 'linear'],
      [1416, 0.65, 'linear'],
      [1420, 0.92, 'linear'],
      [1425, 1, 'linear'],
    ]);
    albedo(mesaMat.color, mix3([216, 175, 151], [99, 67, 78], mesaK), lup);
    mesaMat.color.r /= mesaTop.r;
    mesaMat.color.g /= mesaTop.g;
    mesaMat.color.b /= mesaTop.b;
    const lit = smooth(seg(night, 0.3, 1.0));
    for (const { l, k } of torches) {
      l.intensity = 13 * k * lit;
    }
    for (const { l, k } of fills) {
      l.intensity = 1.05 * k * lit;
    }
    windowMesh.visible = lit > 0.02;
    windowMat.color.setRGB(lerp(0.25, 1, lit), lerp(0.2, 0.62, lit), lerp(0.2, 0.2, lit));
    glowMat.opacity = lit * 0.8;
    for (const g of glows) {
      g.visible = lit > 0.02;
      g.scale.setScalar(3.6 * g.userData.k * (0.92 + 0.08 * Math.sin(f * 1.7 + g.position.x)));
    }

    state.hazeK = smooth(seg(f, 1391.5, 1396));
  }

  function render(renderer) {
    if (state.blur < 0.012) {
      renderer.setRenderTarget(null);
      renderer.render(scene, camera);
      return;
    }
    renderer.setRenderTarget(blurTarget);
    renderer.render(scene, camera);
    blurMat.uniforms.uAmount.value = state.blur;
    renderer.setRenderTarget(null);
    renderer.render(blurScene, blurCam);
  }

  // White puffs and roof sparkles while the outer houses rise. Screen band measured at f=1406.
  const BUILD_FX = [
    [-17.0, -1.7, 1398], [-14.4, -11.1, 1398], [5.2, -17.1, 1399], [-6.0, -17.1, 1401.5],
    [-12.0, 10.5, 1396.5], [-5.0, 14.9, 1395], [-18.2, -8.4, 1392.8],
    [2.6, 13.6, 1394], [11.6, 8.3, 1392],
  ];
  function linStar(f) {
    const keys = [[1398, 0], [1402, 0.95], [1406, 0.55], [1410, 0.25], [1415, 0]];
    if (f <= keys[0][0] || f >= keys[keys.length - 1][0]) return 0;
    for (let i = 1; i < keys.length; i++) {
      if (f <= keys[i][0]) {
        const [a, va] = keys[i - 1];
        const [b, vb] = keys[i];
        return va + (vb - va) * ((f - a) / (b - a));
      }
    }
    return 0;
  }
  function drawOverlay(ctx, t) {
    if (state.f >= 1392 && state.f < 1416) {
      for (const [x, z, f1] of BUILD_FX) {
        const u = (state.f - (f1 - 2)) / 14;
        if (u <= 0 || u >= 1) continue;
        _pt.set(x, 2.4, z).project(camera);
        const sx = (_pt.x * 0.5 + 0.5) * 1280;
        const sy = (-_pt.y * 0.5 + 0.5) * 720;
        const a = Math.sin(u * Math.PI);
        // The puffs were about five times the reference's bright-pixel budget. 60% smaller.
        FX.drawPuff(ctx, sx, sy - 6, 11, a * 0.9);
        FX.drawPuff(ctx, sx + 16, sy + 8, 6, a * 0.7);
        FX.drawGlow(ctx, sx + 8, sy + 24, 7, a * 0.22, '220,130,60');
        FX.drawSpark(ctx, sx - 8, sy - 18, 4, a * 0.5, state.f * 0.3, '#ffffff');
        FX.drawSpark(ctx, sx + 14, sy - 6, 3, a * 0.4, state.f * 0.2, '#fff6c2');
      }
      // 17 four-point stars on the outer wall ring, not scattered across the frame.
      const starA = linStar(state.f);
      const stars = [
        [430, 280, 5], [470, 310, 7], [510, 290, 4], [450, 350, 6], [540, 340, 5], [490, 390, 4], [560, 380, 6], [420, 400, 5],
        [460, 470, 5], [520, 500, 7], [490, 540, 4], [570, 520, 6],
        [790, 280, 6], [850, 310, 5], [910, 270, 7], [860, 380, 4], [940, 420, 5],
      ];
      ctx.save();
      ctx.globalAlpha = starA;
      ctx.fillStyle = '#f8fbff';
      for (const [x, y, r] of stars) {
        ctx.fillRect(x - 1.5, y - r, 3, r * 2);
        ctx.fillRect(x - r, y - 1.5, r * 2, 3);
      }
      ctx.restore();
    }
    const k = state.hazeK;
    if (k <= 0) return;
    const n = state.night;
    const col = mix3([255, 206, 192], [118, 62, 48], smooth(n));
    const alpha = lerp(0.72, 0.5, n) * k;
    const drift = (state.f - 1396) * 0.35;
    ctx.save();
    for (const b of haze) {
      const x = b.x + Math.sin(b.ph) * 20 + drift * Math.cos(b.ph) * 0.6 + (1 - k) * (b.x > 640 ? 160 : -160);
      const y = b.y + Math.cos(b.ph * 1.7) * 14 - drift * 0.5;
      const g = ctx.createRadialGradient(x, y, 0, x, y, b.r);
      const c = `${col[0] | 0},${col[1] | 0},${col[2] | 0}`;
      g.addColorStop(0, `rgba(${c},${(b.a * alpha).toFixed(3)})`);
      g.addColorStop(0.55, `rgba(${c},${(b.a * alpha * 0.55).toFixed(3)})`);
      g.addColorStop(1, `rgba(${c},0)`);
      ctx.fillStyle = g;
      ctx.fillRect(x - b.r, y - b.r, b.r * 2, b.r * 2);
    }
    ctx.restore();
    // The left haze stays. Only the bottom-left water is pulled to cool navy
    // (35,44,90); it was reading (67,59,106). A faint peach veil on the far right.
    if (state.f >= 1422 && state.f < 1440) {
      const g = ctx.createLinearGradient(0, 200, 380, 200);
      g.addColorStop(0, 'rgba(130, 55, 60, 0.38)');
      g.addColorStop(1, 'rgba(130, 55, 60, 0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 180, 400, 540);
      // Wide feathers. A filled rectangle left a hard edge on the water.
      const navy = ctx.createRadialGradient(40, 690, 30, 40, 690, 280);
      navy.addColorStop(0, 'rgba(16, 24, 62, 0.5)');
      navy.addColorStop(1, 'rgba(16, 24, 62, 0)');
      ctx.fillStyle = navy;
      ctx.fillRect(0, 400, 340, 320);
      const peach = ctx.createRadialGradient(1240, 400, 20, 1240, 400, 300);
      peach.addColorStop(0, 'rgba(210, 165, 120, 0.14)');
      peach.addColorStop(1, 'rgba(210, 165, 120, 0)');
      ctx.fillStyle = peach;
      ctx.fillRect(900, 80, 380, 640);
      // Warm window on each of the three enemy buildings. A corner mist here
      // scored +3 on the lower left, so it stays off.
      for (const [x, z] of [[CAMP_KEEP[0], CAMP_KEEP[1]], [CAMP_TENTS[0][0], CAMP_TENTS[0][1]], [CAMP_TENTS[1][0], CAMP_TENTS[1][1]]]) {
        _pt.set(x, 2.4, z).project(camera);
        const sx = (_pt.x * 0.5 + 0.5) * 1280;
        const sy = (-_pt.y * 0.5 + 0.5) * 720;
        FX.drawGlow(ctx, sx, sy, 9, 0.8, '255,148,42');
        ctx.save();
        ctx.fillStyle = 'rgba(255, 176, 64, 0.9)';
        ctx.fillRect(sx - 4, sy - 5, 8, 10);
        ctx.restore();
      }
    }
  }

  update(1383 / FPS);
  return { update, render, drawOverlay };
}
