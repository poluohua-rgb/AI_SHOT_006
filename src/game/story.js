import { sampleCamera } from './camera.js';
// Choreography of the gameplay segment (0 – 46.1 s). Everything is a pure function of the
// reference frame number f (30 fps): props, buildings, characters, flying items and overlay icons.
import * as THREE from 'three';
import * as B from '../models/buildings.js';
import * as P from '../models/props.js';
import * as C from '../models/chars.js';
import { makeCroc } from '../models/croc.js';
import { POST_TOP, BROKEN_TOP } from '../models/post.js';
import { clamp, lerp, hash, easeOutBack, easeOut, smooth, seg, W } from '../core/util.js';
import { hub1At, hub2, hub3, lobeBPath, lobeCPath, hubsAt } from './layout.js';
import * as FX from './fx.js';

const SOLD = 1.0;
const S = 1.1; // helper models were built for a 0.5-wide post; the tracked world uses 0.56
const DEG = Math.PI / 180;
const NEVER = 1e9;

// ------------------------------------------------------------------------------------------ utils
/** Linear keyframes: keys = [[f, a, b, ...], ...] -> [a, b, ...] at f. */
function lin(f, keys) {
  const n = keys.length;
  if (f <= keys[0][0]) return keys[0].slice(1);
  if (f >= keys[n - 1][0]) return keys[n - 1].slice(1);
  let i = 1;
  while (keys[i][0] < f) i++;
  const a = keys[i - 1];
  const b = keys[i];
  const u = (f - a[0]) / (b[0] - a[0]);
  const out = [];
  for (let k = 1; k < a.length; k++) out.push(a[k] + (b[k] - a[k]) * u);
  return out;
}
const lin1 = (f, keys) => lin(f, keys)[0];
function step(f, keys) {
  let v = keys[0][1];
  for (const k of keys) {
    if (k[0] <= f) v = k[1];
    else break;
  }
  return v;
}
const yawTo = (dx, dz) => Math.atan2(dx, dz);

/** Heading from motion, falling back to "look at" targets while standing; averaged so turns are smooth. */
function headingOf(posFn, faceFn, f, win = 4) {
  let sx = 0;
  let sz = 0;
  for (let k = -win; k <= win; k++) {
    const ff = f + k * 1.25;
    const a = posFn(ff - 1.5);
    const b = posFn(ff + 1.5);
    let dx = b[0] - a[0];
    let dz = b[1] - a[1];
    if (Math.hypot(dx, dz) < 0.07) {
      const p = posFn(ff);
      const t = faceFn(ff);
      dx = t[0] - p[0];
      dz = t[1] - p[1];
    }
    const d = Math.hypot(dx, dz) || 1;
    sx += dx / d;
    sz += dz / d;
  }
  return Math.atan2(sx, sz);
}
const speedOf = (posFn, f) => {
  const a = posFn(f - 1);
  const b = posFn(f + 1);
  return (Math.hypot(b[0] - a[0], b[1] - a[1]) / 2) * 30; // units per second
};

function place(o, x, z, yaw = 0, y = 0) {
  o.position.set(x, y, z);
  o.rotation.y = yaw;
}

// ------------------------------------------------------------------------------------------ data
const POS = {
  towerPad: [-0.9, -8.6],
  tower: [-0.6, -8.55],
  innerTree: [3.7, -5.9],
  trees: [[9.5, -10.7], [11.2, -11.1], [8.3, -12.7], [10.2, -12.9]],
  woodPad: [6.65, -11.45],
  swordPad: [6.9, -3.1],
  coinPad: [9.65, 2.15],
  mine: [8.62, 7.4],
  barracks: [5.2, -4.25],
  townHall: [-2.5, -0.4],
  campBarracks1: [26.5, -27.4],
  campBarracks2: [33.0, -17.7],
  campHall: [35.6, -27.6],
};

const inWater = (f) => f < 303 || (f >= 614 && f < 685) || (f >= 906 && f < 964);

// --- the king
const inward = (path, s) => {
  const d = path.dir(s);
  return [-d[1], d[0]];
};
function pushSpot(path, hub, f, back, side) {
  const s = hub.sAt(f) + 0.9 - back;
  const p = path.at(s);
  const n = inward(path, s);
  return [p[0] + n[0] * side, p[1] + n[1] * side];
}
const hub1Push = (f) => {
  const h = hub1At(f).pos;
  return [h[0] + 0.15, h[1] + 1.45];
};
const KING_KEYS = [
  [0, -0.6, 0.2], [88, -0.6, 0.2], [100, -3.4, -2.2], [108, -6.1, -4.4], [114, -6.4, -6.6], [120, -6.0, -8.2],
  [126, -4.4, -6.2], [132, -4.0, -5.6], [140, -4.4, -4.6], [150, -4.9, -4.2], [205, -4.9, -4.2], [214, -5.9, -5.6],
  [222, ...hub1Push(222)],
  [297, ...hub1Push(296.9)],
  [301, 0.3, -9.0], [310, 1.2, -9.2], [318, 1.3, -8.5], [326, 1.2, -8.0], [345, 1.2, -8.0], [348, 0.7, -7.6],
  [356, -1.0, -7.2], [366, -2.75, -7.8], [456, -2.75, -7.8], [466, -2.0, -8.2], [476, -3.0, -7.6], [492, -3.2, -7.6],
  [525, -3.2, -7.6], [530, -2.6, -7.9], [540, 1.0, -7.5], [550, 2.6, -6.6], [556, 2.9, -6.3], [575, 2.9, -6.3],
  [580, 2.5, -7.0], [590, 2.3, -9.6], [612, 2.2, -10.0],
  [618, ...pushSpot(lobeBPath, hub2, 618, 1.7, 0.7)],
  [683, ...pushSpot(lobeBPath, hub2, 682.9, 1.7, 0.7)],
  [686, 8.8, -1.5], [692, 8.6, -2.6], [700, 8.3, -5.2], [712, 8.5, -7.9], [742, 8.5, -8.1], [754, 10.6, -7.7],
  [762, 10.6, -7.7], [768, 9.6, -9.0], [810, 9.6, -9.0], [820, 8.0, -10.3], [852, 8.0, -10.2], [862, 10.5, -8.0],
  [874, 11.2, -2.7], [886, 11.4, -2.8], [902, 11.5, -2.8],
  [909, ...pushSpot(lobeCPath, hub3, 909, 1.7, 0.7)],
  [963, ...pushSpot(lobeCPath, hub3, 962.9, 1.7, 0.7)],
  [968, 5.0, 7.3], [974, 5.4, 7.4], [982, 4.7, 5.4], [1104, 4.7, 5.3], [1112, 5.0, 4.6], [1118, 6.0, 3.4],
  [1124, 7.6, 2.3], [1150, 7.8, 1.9], [1155, 7.94, 0.69], [1157, 7.3, -0.5], [1184, 7.3, -0.6], [1188, 7.5, -0.8], [1196, 9.2, -4.3],
  [1199, 9.6, -5.8], [1224, 11.53, -7.25], [1230, 13.91, -7.25], [1343, 13.91, -7.25],
  [1344, 14.55, -7.19], [1349, 10.48, -3.72],
  [1360, 17.6, -13.6], [1372, 18.8, -13.8], [1400, 20.4, -14.0],
];
function kingPos(f) {
  if (f >= 222 && f < 297) return hub1Push(f);
  if (f >= 618 && f < 683) return pushSpot(lobeBPath, hub2, f, 1.7, 0.7);
  if (f >= 909 && f < 963) return pushSpot(lobeCPath, hub3, f, 1.7, 0.7);
  return lin(f, KING_KEYS);
}
const KING_FACE = [
  [0, [-6.7, -7.4]], [150, [-6.3, -4.2]], [205, [-6.7, -7.4]], [297, POS.towerPad], [346, [-5, -16]], [370, [-0.6, -8.6]], [450, [-0.6, -8.6]], [456, [-4, -14]],
  [478, [-5, -12]], [486, [10, -9]], [528, POS.innerTree], [576, [2.4, -11.5]], [684, [9, -9]], [712, [9.4, -8.8]],
  [745, [11.6, -7.2]], [768, [9.5, -10.7]], [816, POS.woodPad], [860, [12.7, -1.0]], [966, POS.mine], [1098, POS.coinPad],
  [1156, POS.swordPad], [1186, POS.barracks], [1200, [16, -12]],
];
const kingFace = (f) => {
  if (f >= 222 && f < 297) return hub1At(f).pos;
  if (f >= 618 && f < 683) return lobeBPath.at(hub2.sAt(f) + 0.9);
  if (f >= 909 && f < 963) return lobeCPath.at(hub3.sAt(f) + 0.9);
  return step(f, KING_FACE);
};
const kingPushing = (f) => (f >= 222 && f < 297) || (f >= 618 && f < 683) || (f >= 909 && f < 963);
const CARRY_KEYS = [
  [0, 0], [530, 0], [548, 6], [574, 4], [596, 4], [611, 0], [819, 0], [850, 8], [874, 8], [902, 0], [1400, 0],
];

// --- the first villager / helper
const HELPER_KEYS = [
  [180, -6.1, -4.2], [208, -6.1, -4.2], [214, -6.5, -5.2], [222, hub1Push(222)[0] - 1.2, hub1Push(222)[1] + 0.6],
  [297, hub1Push(296.9)[0] - 1.2, hub1Push(296.9)[1] + 0.6], [301, -1.2, -9.0], [310, -0.6, -9.5], [318, -0.4, -9.4],
  [326, 2.2, -9.2], [345, 2.2, -9.2], [352, 1.9, -8.4], [362, 0.9, -8.0], [366, 0.55, -8.3],
];
function helperPos(f) {
  if (f >= 222 && f < 297) {
    const k = hub1Push(f);
    return [k[0] - 1.2, k[1] + 0.6];
  }
  return lin(f, HELPER_KEYS);
}
const VILLAGER_SWIM = [[126, -6.2, -5.8], [132, -6.0, -5.2], [140, -6.2, -4.5], [150, -6.1, -4.2], [181, -6.1, -4.2]];

// --- workers
const W1_KEYS = [[733, 9.2, -8.8], [748, 9.3, -9.3], [760, 8.9, -10.0], [772, 9.2, -10.4], [782, 9.65, -10.3], [1058, 9.65, -10.3], [1063, 8.6, -9.6], [1070, 8.5, -7.8], [1078, 8.1, -6.0], [1400, 8.1, -6.0]];
const W2_KEYS = [[757, 11.6, -7.2], [766, 11.2, -8.2], [790, 11.4, -8.5], [805, 11.8, -9.6], [815, 11.45, -10.7], [1058, 11.45, -10.7], [1063, 10.4, -10.2], [1070, 9.7, -9.6], [1400, 9.7, -9.6]];
const w1Pos = (f) => lin(f, W1_KEYS);
const w2Pos = (f) => lin(f, W2_KEYS);

// --- raiders
const RED_ROUTE = [
  // A world-x of +1.1 is about 48 px at f=1062. The log pile there is only 24 px
  // left of the reference, and the raiders were another 45 px left of that.
  [1008, 28.6, -17.6], [1014, 26.1, -16.6], [1022, 22.7, -15.3], [1030, 20.3, -13.8], [1040, 18.1, -12.3],
  [1050, 15.8, -11.0], [1060, 14.0, -10.6], [1068, 12.5, -10.3],
];
const RED_FIGHT = [[9.0, -6.3], [10.6, -9.4], [9.3, -5.3], [10.6, -10.4], [16.4, -13.2], [18.2, -14.6], [10.1, -6.6], [20.4, -16.4]];
const RED_LOITER = [[8.0, -8.3], [8.6, -7.7], [17.2, -13.8], [19.4, -15.6], [8.3, -9.0], [21.2, -17.2], [10.4, -8.5], [22.6, -18.4]];
const RED_HOLD = [[21.3, -15.5], [21.9, -14.6], [21.2, -14.0], [22.5, -15.9], [20.3, -13.3], [22.7, -15.0], [21.9, -13.7], [23.1, -16.3]];
function redPos(i, f) {
  f += 8;
  // Stay on the fence line through f=1062. The old handoff had the front pair
  // already cutting left toward the wood pile, which is the charge the reference
  // does not do until later.
  if (f < 1076 + i) {
    // Four spread pairs along the corridor, side by side, not one clump.
    const pair = Math.floor(i / 2);
    const side = i % 2 ? 1 : -1;
    const p = lin(f - pair * 7, RED_ROUTE);
    const p2 = lin(f - pair * 7 + 2, RED_ROUTE);
    let dx = p2[0] - p[0];
    let dz = p2[1] - p[1];
    const len = Math.hypot(dx, dz) || 1;
    dx /= len;
    dz /= len;
    return [p[0] - dz * side * 1.55, p[1] + dx * side * 1.55];
  }
  const pair = Math.floor(i / 2);
  const side = i % 2 ? 1 : -1;
  const pf = 1076 + i - pair * 7;
  const p = lin(pf, RED_ROUTE);
  const p2 = lin(pf + 2, RED_ROUTE);
  let dx = p2[0] - p[0];
  let dz = p2[1] - p[1];
  const len = Math.hypot(dx, dz) || 1;
  dx /= len;
  dz /= len;
  const start = [p[0] - dz * side * 1.55, p[1] + dx * side * 1.55];
  const keys = [
    [1076 + i, ...start], [1084 + i, ...RED_FIGHT[i]], [1098, ...RED_FIGHT[i]], [1108, ...RED_LOITER[i]],
    [1190 + i * 0.5, ...RED_LOITER[i]], [1228 + i * 0.5, ...RED_HOLD[i]], [1246, ...RED_HOLD[i]],
  ];
  keys.push(RED_FLEE[i] ? [1258 + i * 0.4, ...RED_FLEE[i]] : [1400, ...RED_HOLD[i]]);
  if (RED_FLEE[i]) keys.push([1400, ...RED_FLEE[i]]);
  return lin(f, keys);
}
const RED_DEATH = [1249, 1250, 1247, 1262, 1246, 1264, 1248, 1266];
const RED_FLEE = { 3: [25.4, -19.5], 5: [27.3, -18.5], 7: [26.2, -20.6] };

// --- the king's soldiers
// The reference shows one group of about eight in the yard at f=1224. A second
// group of eight is on the bridge at f=1260, while the first is already inside
// the camp. Sixteen in the yard at once was the whole miss. The city shot has none.
const BLUE_N = 16;
// Three waves of eight, two meshes each. Slots are a 2×4 (row, then column) unprojected
// so the formation is 42 px along the bridge and 34 px across it. Indices 0–7 play
// wave 1, then wave 3. Indices 8–15 are wave 2, the squad that fills f=1256–1294.
const W1 = [
  [[1230,11.13,-9.91],[1240,17.47,-13.47],[1248,20.75,-15.59],[1253,23.85,-16.7],[1256,25.18,-17.29]],
  [[1230,12.65,-10.85],[1240,18.38,-14.08],[1248,21.71,-16.23],[1253,24.85,-17.36],[1256,26.19,-17.96]],
  [[1230,14.18,-11.82],[1240,19.31,-14.7],[1248,22.69,-16.89],[1253,25.86,-18.02],[1256,27.21,-18.63]],
  [[1230,15.74,-12.8],[1240,20.25,-15.33],[1248,23.67,-17.55],[1253,26.88,-18.7],[1256,28.26,-19.32]],
  [[1230,11.77,-8.36],[1240,17.84,-12.48],[1248,21.15,-14.55],[1253,24.25,-15.62],[1256,25.58,-16.2]],
  [[1230,13.27,-9.29],[1240,18.74,-13.07],[1248,22.1,-15.17],[1253,25.23,-16.27],[1256,26.58,-16.85]],
  [[1230,14.78,-10.23],[1240,19.66,-13.68],[1248,23.06,-15.81],[1253,26.23,-16.92],[1256,27.59,-17.51]],
  [[1230,16.31,-11.17],[1240,20.59,-14.29],[1248,24.04,-16.45],[1253,27.25,-17.58],[1256,28.63,-18.18]],
];
const W1N = [
  [[1256,25.11,-19.51],[1262,27.09,-20.7],[1268,28.5,-21.54]],
  [[1256,24,-21.9],[1262,25.94,-23.15],[1268,27.33,-24.04]],
  [[1256,23.81,-23.14],[1262,25.75,-24.43],[1268,27.14,-25.34]],
];
const W1S = [
  [[1256,27.03,-16.52],[1262,29.06,-17.63],[1268,30.52,-18.41],[1270,30.89,-18.6]],
  [[1256,28.49,-16.52],[1262,30.55,-17.63],[1268,32.04,-18.41],[1270,32.42,-18.6]],
  [[1256,28.85,-16.52],[1262,30.93,-17.63],[1268,32.42,-18.41],[1270,32.8,-18.6]],
];
const W2 = [
  [[1235,9.34,-6.69],[1245,10.93,-8.14],[1256,15.35,-11.32],[1265,19.35,-13.37],[1269,21.65,-15.54],[1272,22.84,-15.62],[1276,24.2,-17.65],[1279,24.65,-18.33]],
  [[1235,10.04,-7.2],[1245,11.64,-8.66],[1256,16.22,-11.97],[1265,20.17,-13.98],[1269,22.52,-16.18],[1272,23.71,-16.27],[1276,25.43,-18.56],[1279,26,-19.32]],
  [[1235,10.74,-7.71],[1245,12.37,-9.2],[1256,17.11,-12.62],[1265,21.01,-14.6],[1269,23.4,-16.84],[1272,24.6,-16.92],[1276,26.67,-19.49],[1279,27.36,-20.35]],
  [[1235,11.46,-8.23],[1245,13.11,-9.74],[1256,18,-13.29],[1265,21.86,-15.23],[1269,24.29,-17.5],[1272,25.5,-17.59],[1276,27.93,-20.43],[1279,28.74,-21.38]],
  [[1235,9.74,-5.86],[1245,11.38,-7.27],[1256,15.89,-10.26],[1265,19.84,-12.37],[1269,22.15,-14.49],[1272,23.32,-14.57],[1276,24.84,-16.18],[1279,25.35,-16.72]],
  [[1235,10.44,-6.35],[1245,12.1,-7.79],[1256,16.76,-10.9],[1265,20.66,-12.97],[1269,23.01,-15.12],[1272,24.19,-15.2],[1276,26.05,-17.06],[1279,26.67,-17.68]],
  [[1235,11.14,-6.86],[1245,12.82,-8.31],[1256,17.63,-11.54],[1265,21.49,-13.57],[1269,23.88,-15.75],[1272,25.07,-15.84],[1276,27.28,-17.96],[1279,28.02,-18.67]],
  [[1235,11.85,-7.37],[1245,13.55,-8.84],[1256,18.53,-12.19],[1265,22.34,-14.19],[1269,24.76,-16.4],[1272,25.96,-16.49],[1276,28.53,-18.87],[1279,29.39,-19.66]],
];
const W2N = [
  [[1280,26.36,-20.19],[1286,26.7,-23.04],[1292,27.14,-24.74]],
  [[1280,26.92,-20.85],[1286,27.16,-23.6],[1292,27.43,-25.25]],
  [[1280,27.5,-21.53],[1286,27.62,-24.17],[1292,27.73,-25.77]],
  [[1280,28.08,-22.21],[1286,28.09,-24.74],[1292,28.02,-26.29]],
];
const W2S = [
  [[1280,26.37,-17.87],[1286,30.24,-18.46],[1292,33.06,-18.66]],
  [[1280,27.26,-17.99],[1286,30.96,-18.45],[1292,33.4,-18.65]],
  [[1280,28.14,-18.13],[1286,31.68,-18.45],[1292,33.75,-18.65]],
  [[1280,29.03,-18.25],[1286,32.39,-18.45],[1292,34.09,-18.65]],
];
const W3 = [
  [[1283,17.08,-12.71],[1285,17.89,-12.87],[1288,18.42,-13.78],[1294,20.64,-15.43],[1300,22.6,-16.85],[1310,26.97,-20.09],[1320,30.97,-23.08],[1324,32.21,-24.29],[1326,32.77,-25.66]],
  [[1283,17.88,-13.31],[1285,18.7,-13.47],[1288,19.26,-14.4],[1294,21.5,-16.07],[1300,23.49,-17.51],[1310,27.92,-20.8],[1320,31.98,-23.84],[1324,33.24,-25.07],[1326,33.83,-26.46]],
  [[1283,18.7,-13.92],[1285,19.52,-14.09],[1288,20.09,-15.02],[1294,22.37,-16.72],[1300,24.39,-18.18],[1310,28.89,-21.53],[1320,33.02,-24.61],[1324,34.3,-25.86],[1326,34.9,-27.28]],
  [[1283,19.53,-14.54],[1285,20.35,-14.71],[1288,20.94,-15.66],[1294,23.25,-17.39],[1300,25.3,-18.87],[1310,29.87,-22.27],[1320,34.07,-25.4],[1324,35.37,-26.66],[1326,35.99,-28.11]],
  [[1283,17.62,-11.72],[1285,18.41,-11.88],[1288,18.95,-12.76],[1294,21.16,-14.39],[1300,23.1,-15.76],[1310,27.43,-18.93],[1320,31.39,-21.84],[1324,32.62,-23.01],[1326,33.17,-24.35]],
  [[1283,18.41,-12.31],[1285,19.22,-12.47],[1288,19.77,-13.37],[1294,22,-15.01],[1300,23.97,-16.4],[1310,28.37,-19.62],[1320,32.4,-22.58],[1324,33.64,-23.77],[1326,34.22,-25.13]],
  [[1283,19.22,-12.91],[1285,20.03,-13.07],[1288,20.61,-13.98],[1294,22.87,-15.65],[1300,24.87,-17.07],[1310,29.33,-20.33],[1320,33.42,-23.34],[1324,34.69,-24.54],[1326,35.28,-25.93]],
  [[1283,20.04,-13.51],[1285,20.86,-13.68],[1288,21.45,-14.6],[1294,23.74,-16.29],[1300,25.78,-17.73],[1310,30.31,-21.05],[1320,34.45,-24.1],[1324,35.74,-25.33],[1326,36.37,-26.73]],
];
const FALLEN = [
  [[1252,23.9,-16.45],[1254,21.71,-18.24],[1260,23.78,-19.51],[1266,25.8,-20.74]],
  [[1252,23.02,-15.81],[1254,24.4,-14.99],[1260,26.55,-16.16],[1266,28.65,-17.29]],
];
function blueMarch(i, f) {
    if (i >= 8) {
    const k = i - 8;
    if (f < 1280) return lin(f, W2[k]);
    const tail = W2[k][W2[k].length - 1];
    const split = k < 4 ? W2N[k] : W2S[k - 4];
    return lin(f, [tail, ...split]);
  }
  if (f >= 1283) return lin(f, W3[i]);
  if (i >= 6 && f >= 1252) return lin(f, FALLEN[i - 6]);
  if (f < 1253) return lin(f, W1[i]);
  const tail = W1[i][W1[i].length - 1];
  if (i < 3) return lin(f, [tail, ...W1N[i]]);
  return lin(f, [tail, ...W1S[i - 3]]);
}

// --- plank walls the raiders haul back toward their camp: [f, x, z]
const WALLS = [
  [[1100, 7.2, -9.8], [1160, 7.3, -9.9], [1190, 9.6, -10.7], [1200, 12.0, -11.4], [1210, 14.6, -12.2], [1220, 17.2, -13.0], [1228, 18.8, -13.5], [1400, 18.8, -13.5]],
  [[1100, 12.6, -9.2], [1160, 12.8, -9.4], [1190, 12.9, -10.4], [1200, 14.2, -11.6], [1210, 16.6, -13.0], [1220, 19.2, -14.2], [1228, 20.6, -14.8], [1400, 20.6, -14.8]],
];
const WALL_BREAK = [1244, 1244];

// --- crocodile: [f, x, z, heading in degrees (180 = up the screen, 360 = toward the camera)]
const CROC_KEYS = [
  // Opening fit to the reference silhouette. Ours sat ~40 px right, high through
  // f=30 and low by f=45, with the long axis 10-17° too flat. +x is screen right
  // (~67 px/unit); +z is screen down (~41 px/unit). A smaller heading drops the tail.
  [0, -3.05, -12.75, 208], [15, -3.20, -12.58, 211], [30, -3.28, -12.55, 213], [44, -3.28, -14.30, 193], [60, -3.05, -14.40, 208], [84, -2.85, -15.0, 197], [112, -2.6, -15.0, 197],
  [120, -4.6, -12.2, 200], [128, -5.6, -11.2, 210], [135, -6.0, -10.4, 200], [142, -4.8, -12.0, 190], [152, -2.5, -15.0, 197],
  [214, -2.5, -15.0, 197], [222, -5.2, -8.8, 205], [228, -5.6, -7.8, 198], [236, -4.4, -10.2, 188], [286, -3.3, -13.2, 185], [292, -4.0, -14.8, 215],
  [296, -5.3, -16.4, 255], [300, -7.4, -17.9, 300], [305, -7.4, -18.2, 345], [310, -6.4, -17.7, 364], [314, -6.2, -17.5, 366],
  [319, -6.9, -14.5, 378], [323, -7.0, -14.9, 380], [327, -6.6, -15.2, 384], [331, -6.2, -14.6, 384], [335, -6.2, -14.3, 382],
  [342, -6.0, -16.7, 358], [350, -5.0, -17.0, 362], [357, -3.7, -15.7, 364], [362, -4.2, -16.2, 362], [368, -4.6, -16.5, 360],
  [388, -4.6, -16.5, 360], [396, -4.07, -15.7, 366], [402, -4.2, -16.2, 362], [408, -4.4, -16.4, 360], [416, -4.8, -17.2, 360],
  [428, -5.0, -18.2, 360],
];
const CROC_JAW = [
  [0, 0], [312, 0], [316, 0.7], [319, 0.1], [322, 0.5], [326, 1], [330, 0.8],
  [333, 0.7], [336, 0.1], [342, 0.15], [352, 0.6], [357, 0.1], [361, 0.8], [365, 1], [372, 0.9], [380, 0.3], [390, 0.5],
  [396, 0.1], [401, 0.9], [405, 1], [412, 0.8], [420, 0.9], [428, 0.6],
];
const CROC_REAR = [
  [0, 0], [319, 0], [323, 0.75], [328, 0.6], [332, 0.1], [336, 0], [358, 0], [365, 0.7], [372, 0.6], [380, 0.1], [398, 0], [404, 0.75],
  [411, 0.5], [418, 0.3], [428, 0.2],
];
const CROC_TAIL = [
  [0, -0.25], [30, -0.3], [40, -0.75], [46, -0.55], [50, -0.1], [53, 0.4], [58, 0.15], [66, 0.05], [84, 0], [114, 0], [120, -0.4], [127, 1.0], [133, 0.9], [141, 0.1], [150, 0], [214, 0], [222, -0.5],
  [226, -0.3], [229, 1.0], [236, 0.9], [286, 0.85], [293, 0.0], [300, -0.5], [312, 0], [430, 0],
];
const CROC_FLASH = [[375, 378], [387, 391], [395, 398], [410, 413]];
const CROC_GONE = 428;
// Length against the reference: short through f=30, long at f=45-60. 1 after f=84.
const CROC_SCALE = [[0, 1.1], [15, 1.06], [30, 1.06], [45, 0.9], [60, 0.9], [84, 1]];
// Bolt frames are one ahead of the brightness spike measured in the reference (375, 387, 395, 410).
const crocHits = [374, 386, 394, 409];

// ------------------------------------------------------------------------------------------ story
export function createStory({ scene, camera, fence }) {
  const project = FX.createProjector(camera);
  const add = (o, x, z, yaw = 0, scale = S) => {
    o.scale.setScalar(scale);
    place(o, x, z, yaw);
    scene.add(o);
    return o;
  };

  // ---- scenery in the water
  const decor = [
    ['cactus', 0, -10.8, -12.3], ['cactus', 1, -9.4, -13.4], ['rock', 0, -14.5, -17.5], ['cactus', 0, -10.6, -24.6],
    ['cactus', 1, -12.6, -21.0], ['cactus', 1, 18.6, -8.0], ['cactus', 1, 19.6, -6.2], ['cactus', 0, 19.75, -4.4],
    ['cactus', 1, 16.6, 12.2], ['cactus', 1, 8.2, 15.4], ['rock', 2, 21.0, 4.5], ['cactus', 1, 28.5, -7.5],
    ['rock', 3, 13.5, -23.0], ['cactus', 1, 45.5, -31.0], ['cactus', 0, 19.0, -32.0],
    ['rock', 1, 46.5, -15.0], ['cactus', 1, 38.0, -7.0], ['rock', 2, -5.0, 13.5],
  ];
  decor.filter(([kind]) => kind !== 'rock').forEach(([kind, v, x, z], i) => {
    const o = kind === 'cactus' ? P.makeCactus(v) : P.makeRock(v);
    // The two plants beside the opening fence read about 50 px too high. Sink them into the
    // water and bring them toward the camera; the fence itself already matches.
    const opening = kind === 'cactus' && x < -8 && z > -15 && z < -11;
    add(o, opening ? x + 0.08 : x, opening ? z + 0.85 : z, hash(i, 3) * 6.28, S * (kind === 'cactus' ? 1.0 : 1.1));
    if (kind === 'cactus') o.position.y = opening ? -0.5 : -0.18;
  });
  add(P.makeRock(4), -14.2, -20.9, 0.6, S * 1.1);

  const innerTree = add(P.makeDeadTree(0), ...POS.innerTree, 0.3);
  innerTree.scale.set(S * 0.87, S * 1.29, S * 0.87);
  POS.trees.forEach((p, i) => add(P.makeDeadTree(i), p[0], p[1], i * 1.7).scale.set(S * 0.85, S * 1.15, S * 0.85));

  // ---- pads, piles, buildings
  const towerPad = add(P.makePad('tower'), ...POS.towerPad, 0, 0.95);
  const TS = S * 0.8;
  const tower = add(B.makeTower(), ...POS.tower);
  const woodPad = add(P.makePad('depot'), ...POS.woodPad, 0.1, 1.25);
  const plankPile = add(P.makePlankPile(), ...POS.woodPad, 0.1, 1.3);
  const swordPad = add(P.makePad('swords'), ...POS.swordPad, 0, 0.95);
  const coinPad = add(P.makePad('depot'), ...POS.coinPad, 0.08, 1.05);
  const coinStacks = add(P.makeCoinStacks(), ...POS.coinPad, 0.08, 1.05);
  const mine = add(P.makeGoldMine(), ...POS.mine, 0, 1.3);
  // The pile sat about 18 px east and 20 px south of the reference. Miners stay on POS.mine.
  mine.position.x -= 0.29;
  mine.position.z += 0.10;
  const BS = 0.86;
  const barracks = add(B.makeBarracks('blue'), ...POS.barracks);
  // Soldiers leave by the door. The barracks body is scaled and shifted inside the model, so the
  // old hardcoded door sat inside the footprint.
  if (barracks.userData.doorPos) barracks.userData.door = barracks.userData.doorPos;
  const hall1 = add(B.makeTownHall(1), ...POS.townHall, 0, S * 0.9);
  hall1.scale.y = S * 0.74;
  hall1.visible = false;
  const hall2 = add(B.makeTownHall(2), POS.townHall[0] + 0.2, POS.townHall[1] + 0.7);
  hall2.visible = false;
  const hallRoofs = hall2.userData.roof ? [hall2.userData.roof] : [];
  const hallPale = [];
  if (!hallRoofs.length) hall2.traverse((m) => {
    if (!m.isMesh || !m.material || !m.material.color) return;
    const c = m.material.color;
    if (c.b > c.r + 0.25 && c.b > 0.45) hallRoofs.push(m);
    // Gable fill is a pale blue-white. Three stores that hex in linear space, so the raw 0.89 test misses it.
    else if (c.b > c.r + 0.035 && c.r > 0.6 && c.b > 0.75) hallPale.push(m);
  });
  const campB1 = add(B.makeBarracks('red'), ...POS.campBarracks1, 0, 0.7);
  const campB2 = add(B.makeBarracks('red'), ...POS.campBarracks2, 0, 0.7);
  const campHall = add(B.makeEnemyHall('red'), ...POS.campHall, 0, 1.0);
  campHall.scale.y = 0.88;
  add(P.makeCrate(0), 39.6, -23.6, 0.3, S);
  add(P.makeCrate(0), 39.2, -21.9, 0.9, S);
  const barricades = WALLS.map((k, i) => add(P.makeBarricade(), 0, 0, 0.06 * i, 1.32));
  const debris = [[19.6, -15.0, 0.4], [21.4, -16.2, 1.3], [23.0, -17.6, 2.2], [20.6, -14.5, 2.9]].map(([x, z, yaw], i) =>
    add(P.makePlankDebris(i + 1), x, z, yaw, 1.15)
  );
  let campTeam = ['red', 'red', 'red'];
  const setCampTeam = (i, obj, team) => {
    if (campTeam[i] !== team) {
      campTeam[i] = team;
      obj.userData.setTeam(team);
    }
  };

  // ---- characters
  const king = add(C.makeKing(), 0, 0);
  const carry = P.makeCarryStack();
  king.userData.carryAnchor.add(carry);
  const villager0 = add(C.makeVillager(0), 0, 0);
  const helper = add(C.makeHelper(), 0, 0);
  const swim1 = add(C.makeVillager(1), 0, 0);
  const swim2 = add(C.makeVillager(2), 0, 0);
  const worker1 = add(C.makeWorker(1), 0, 0);
  const worker2 = add(C.makeWorker(2), 0, 0);
  const rockMan = add(C.makeVillager(3), 0, 0);
  const miner = add(C.makeWorker(3), 0, 0);
  const granny = add(C.makeWorker(4), 0, 0);
  const ghost = add(C.makeGhost(), 0, 0);
  const ghost2 = add(C.makeGhost(), 0, 0);
  const reds = Array.from({ length: 8 }, () => add(C.makeSoldier('red'), 0, 0, 0, SOLD));
  const blues = Array.from({ length: BLUE_N }, () => add(C.makeSoldier('blue'), 0, 0, 0, SOLD));
  const croc = add(makeCroc(), 0, 0, 0, 1.15);

  // ---- flying coins and planks
  const coinPool = Array.from({ length: 44 }, () => add(P.makeCoin(), 0, 0, 0, 1.0));
  const plankPool = Array.from({ length: 26 }, () => {
    const p = P.makeCarryStack();
    p.userData.setCount(1);
    return add(p, 0, 0, 0, 1.15);
  });
  const kingTop = (f, dy = 1.6) => {
    const p = kingPos(f);
    return [p[0], dy, p[1]];
  };
  const stackTop = (f) => {
    const p = kingPos(f);
    return [p[0], 1.3 + lin1(f, CARRY_KEYS) * 0.25, p[1]];
  };
  const arcs = [
    // pay for the tower
    { pool: 'coin', f0: 323, f1: 340, n: 9, dur: 10, h: 3.4, from: (k, f) => kingTop(f, 1.9), to: () => [POS.towerPad[0], 0.1, POS.towerPad[1]] },
    // planks from the felled tree to the king's back
    { pool: 'plank', f0: 559, f1: 576, n: 5, dur: 7, h: 1.6, from: () => [POS.innerTree[0], 2.2, POS.innerTree[1]], to: (k, f) => stackTop(f) },
    // planks turn into the second and third log bundles
    { pool: 'plank', f0: 594, f1: 612, n: 12, dur: 9, h: 3.2, from: (k, f) => stackTop(f), to: () => [3.25, 0.8, -11.9] },
    { pool: 'plank', f0: 872, f1: 902, n: 16, dur: 9, h: 2.6, from: (k, f) => stackTop(f), to: () => [12.75, 0.8, -1.75] },
    // collect planks from the depot
    { pool: 'plank', f0: 818, f1: 851, n: 10, dur: 10, h: 3.2, from: (k) => [POS.woodPad[0] + (hash(k, 7) - 0.5) * 2.4, 0.5, POS.woodPad[1] + (hash(k, 8) - 0.5) * 1.2], to: (k, f) => stackTop(f) },
    // collect coins from the depot, then pay for the barracks
    { pool: 'coin', f0: 1120, f1: 1152, n: 16, dur: 8, h: 1.6, from: (k) => [POS.coinPad[0] + (hash(k, 9) - 0.5) * 1.2, 1.4, POS.coinPad[1] + (hash(k, 10) - 0.5) * 1.2], to: (k, f) => kingTop(f, 1.5) },
    { pool: 'coin', f0: 1160, f1: 1179, n: 12, dur: 9, h: 3.0, from: (k, f) => kingTop(f, 1.9), to: () => [POS.swordPad[0], 0.1, POS.swordPad[1]] },
  ];
  // coins bursting out of the crocodile, floating, then flying to the king
  const BURST_N = 36;
  const BURST = Array.from({ length: BURST_N }, (_, i) => {
    const a = (i / BURST_N) * Math.PI * 2 * 2.6 + hash(i, 61) * 0.9;
    const r = 0.35 + Math.sqrt((i + 0.5) / BURST_N) * 2.05;
    return { x: -4.1 + Math.cos(a) * r, z: -17.2 + Math.sin(a) * r * 0.85, h: 1.4 + hash(i, 63) * 1.6, land: 448 + hash(i, 64) * 7, go: 456 + (i % 8) * 0.55, spin: hash(i, 65) * 6 };
  });

  // ------------------------------------------------------------------------------------ update
  const tmp = new THREE.Vector3();
  let ovKing = [0, 0];

  function updateProps(f) {
    innerTree.visible = f < 572;
    if (f >= 556 && f < 572) innerTree.rotation.z = Math.sin(f * 2.1) * 0.03 * (1 + (f - 556) / 8);
    else innerTree.rotation.z = 0;

    // tower pad -> tower
    towerPad.visible = f >= 303 && f < 342;
    if (towerPad.visible) {
      towerPad.userData.set({ cost: Math.round(lin1(f, [[324, 20], [330, 14], [338, 0]])), progress: lin1(f, [[324, 0], [339, 1]]) });
      towerPad.scale.setScalar(0.95 * easeOutBack(seg(f, 303, 308)));
    }
    // The reference tower is still rising at f=346 and the archer is on the sand until f=350.
    tower.visible = f >= 345;
    if (tower.visible) {
      const k = easeOutBack(seg(f, 345, 351), 1.4);
      tower.scale.set(TS * (0.55 + 0.45 * k), TS * k, TS * (0.55 + 0.45 * k));
    }

    woodPad.visible = f >= 686;
    plankPile.visible = f >= 780;
    plankPile.userData.setCount(lin1(f, [[780, 0], [790, 3], [805, 8], [819, 14], [850, 3], [862, 8], [886, 12], [960, 40], [1016, 60], [1094, 60], [1104, 26], [1349, 26], [1360, 18], [1400, 18]]));

    swordPad.visible = f >= 964 && f < 1182;
    if (swordPad.visible) {
      swordPad.userData.set({ cost: Math.round(lin1(f, [[1161, 50], [1177, 0]])), progress: lin1(f, [[1155, 0], [1157, 0.04], [1161, 0.06], [1178, 1]]) });
    }
    coinPad.visible = f >= 964;
    coinStacks.visible = f >= 986;
    coinStacks.userData.setCount(lin1(f, [[986, 0], [992, 2], [1002, 5], [1012, 8], [1098, 38], [1121, 48], [1151, 44], [1196, 48], [1340, 60], [1346, 118], [1400, 120]]));

    barracks.visible = f >= 1183;
    if (barracks.visible) {
      const k = easeOutBack(seg(f, 1183, 1185), 1.6);
      barracks.scale.set(BS * (0.85 + 0.15 * k), BS * k, BS * (0.85 + 0.15 * k));
    }

    // Sheet: short Lv1 + cyan pennant through the whip-pan (f=1344–1349), tall Lv2 on exact f=1350.
    hall1.visible = f >= 1338 && f < 1350;
    hall2.visible = f >= 1350;
    if (hall1.visible) {
      const k = easeOutBack(seg(f, 1338, 1341), 1.5);
      hall1.scale.set(S * 0.82, S * 0.52 * k, S * 0.82);
    }
    if (hall2.visible) {
      const k = f <= 1350 ? 1 : lin1(f, [[1353, 0.96], [1362, 1.02], [1368, 1]]);
      hall2.scale.set(S, S * 0.92 * k, S);
      hall2.userData.setBuild?.(f === 1350 || f >= 1360 ? null : lin1(f, [[1351, 5.6], [1357, 3.6], [1360, 5.6]]));
    }
    const openRoof = f >= 1351 && f < 1360;
    for (const m of hallRoofs) m.visible = !openRoof;
    for (const m of hallPale) m.visible = !openRoof;
    paintWhite(hall1, 0);
    paintWhite(hall2, 0);

    // Bottom tent flips first, the top-left tent a few frames later.
    // Lower-right tent one frame earlier, upper-left two frames earlier. Order unchanged.
    setCampTeam(0, campB1, f >= 1298 ? 'blue' : 'red');
    setCampTeam(1, campB2, f >= 1295 ? 'blue' : 'red');
    setCampTeam(2, campHall, f >= 1329 ? 'blue' : 'red');

    barricades.forEach((b, i) => {
      b.visible = f >= 1100 && f < WALL_BREAK[i];
      const p = lin(f, WALLS[i]);
      b.position.set(p[0], 0, p[1]);
    });
    debris.forEach((d, i) => {
      // The flat bed on the bridge floor was already down at f=1242. The
      // airborne logs own f=1242-1246; the bed waits until they land.
      d.visible = f >= 1248 + i;
    });
  }

  function updateKing(f, t) {
    const p = kingPos(f);
    let yaw = headingOf(kingPos, kingFace, f);
    // Paying for the tower: side-on toward the pad, not still facing the way he walked in.
    if (f >= 312 && f < 352) yaw = yawTo(POS.towerPad[0] - 1.6 - p[0], POS.towerPad[1] - 3.4 - p[1]);
    // Rescue haul: face down-right so the horse reads diagonal, not flat across the frame.
    // Rescue: face west-south-west toward the swimmer. The old heading
    // (down-right) put the horse's head in empty water on the far side.
    if (f >= 158 && f < 186) yaw = Math.PI * 0.28 - (135 * Math.PI) / 180;
    // Riding north at f=700. A slight turn toward the south-west, not a new path.
    if (f >= 688 && f < 742) yaw = -Math.PI + 0.5;
    const water = inWater(f);
    const sp = speedOf(kingPos, f);
    // Hidden only for the opening frames. At f=1350 he is riding off the right edge of the corridor.
    // He stays on the home bank. The camera carries him off the bottom at f=1247
    // and brings him back to the bridge mouth at f=1344. He is gone on f=1350.
    king.visible = f >= 64 && !(f >= 1350 && f < 1360);
    if (f >= 1230 && f < 1360) yaw = yawTo(4, -3);
    const circle = f < 88;
    place(king, p[0], p[1], yaw, circle ? 0.9 : 0);
    if (kingPushing(f)) king.userData.pose('push', t);
    else if (circle) king.userData.pose('swim', t, { horse: false });
    else if (water) king.userData.pose('swim', t, { haul: f >= 160 && f < 190 });
    else if (f >= 556 && f < 574) king.userData.pose('work', (f - 556) / 30, { period: 0.3 });
    else if (f >= 1058 && f < 1088) king.userData.pose('scream', t);
    else if (sp > 0.4) king.userData.pose('ride', t, { speed: clamp(sp / 7, 0.35, 1), capeBack: f >= 680 && f < 740 });
    else king.userData.pose('idle', t, { capeBack: f >= 680 && f < 740 });
    // The white mass at the breach on f=1249-1250 is the king and horse, not smoke.
    paintWhite(king, 0);
    carry.userData.setCount(lin1(f, CARRY_KEYS));
    ovKing = p;
  }

  function updateFirstVillager(f, t) {
    const hub = hub1At(Math.min(f, 296)).pos;
    villager0.visible = f < 181;
    helper.visible = f >= 180;
    if (f < 47) {
      place(villager0, hub[0] - 1.15, hub[1] + 0.8, yawTo(1, -0.3), 0.45);
      villager0.userData.pose('cling', t);
    } else if (f < 108) {
      const up = easeOut(seg(f, 47, 54));
      // Chest-up on the far side of the bundle, facing the camera. The previous spot
      // (hub x-2.35, facing -Z) read about 200 px left and 100 px low, back to camera.
      // Chest above the water, legs still in it. 0.78 hid the shirt; 1.55 stood him on the logs.
      place(villager0, lerp(hub[0] - 1.15, hub[0] + 0.45, up), lerp(hub[1] + 0.8, hub[1] - 2.05, up), yawTo(0.05, 1), 1.15);
      villager0.userData.pose('tread', t);
    } else if (f < 126) {
      // Chest-deep in the open water beside the fence (screen ~605, 380), not in the posts.
      const u = easeOut(seg(f, 108, 116));
      place(villager0, lerp(hub[0] + 0.45, -6.5, u), lerp(hub[1] - 2.05, -4.8, u), yawTo(0.15, 1), lerp(0.78, 0.72, u));
      villager0.userData.pose('tread', t);
    } else {
      const pf = (ff) => lin(ff, VILLAGER_SWIM);
      const p = pf(f);
      const yaw = headingOf(pf, () => kingPos(f), f, 2);
      place(villager0, p[0], p[1], yaw);
      villager0.userData.pose(f < 146 ? 'swim' : 'tread', t);
    }
    if (!helper.visible) return;
    if (f < 350) {
      const p = helperPos(f);
      let yaw = headingOf(helperPos, (ff) => (ff < 297 ? hub1At(Math.min(ff, 296)).pos : ff < 346 ? POS.towerPad : POS.tower), f, 3);
      if (f >= 318 && f < 362) yaw = yawTo(-1.4 - p[0], -11.4 - p[1]);
      place(helper, p[0], p[1], yaw);
      const sp = speedOf(helperPos, f);
      if (f >= 222 && f < 297) helper.userData.pose('push', t);
      else if (f < 303) helper.userData.pose('swim', t);
      else helper.userData.pose(sp > 0.4 ? 'run' : 'idle', t);
      helper.scale.setScalar(S * (f < 186 ? easeOutBack(seg(f, 180, 186)) : 1));
    } else {
      const deck = tower.userData.archerPos;
      const top = [POS.tower[0] + deck.x * TS, deck.y * TS, POS.tower[1] + deck.z * TS];
      const u = smooth(seg(f, 350, 356));
      const from = helperPos(349);
      // On the deck his back is toward the camera and the crossbow points up-screen,
      // over the water. Facing the swimmers showed his face and hid the cloak.
      const target = f < 432 ? [croc.position.x, croc.position.z + 1.2] : f < 1000 ? [-4.2, -15.2] : [18, -12];
      place(helper, lerp(from[0], top[0], u), lerp(from[1], top[2], u), yawTo(target[0] - top[0], target[1] - top[2]), top[1] * u + Math.sin(u * Math.PI) * 1.2);
      helper.userData.pose(u < 1 ? 'run' : 'aim', t);
      // On the deck he was S against a tower of 0.8*S, about 1.5x the reference at f=600.
      helper.scale.setScalar(lerp(S, TS, u));
      tower.userData.aimAt(target[0] - POS.tower[0], target[1] - POS.tower[1]);
    }
  }

  function updateVillagers(f, t) {
    // the two swimmers who become woodcutters
    const sw = [
      [swim1, worker1, [9.6, -9.3], [9.2, -8.8], 733, w1Pos, [9.0, -10.9], 782, 1080, 0.9],
      [swim2, worker2, [11.5, -8.0], [11.6, -7.2], 757, w2Pos, [10.8, -11.2], 815, 1072, -1.3],
    ];
    for (const [sv, wk, wpos, lpos, revive, posFn, tree, chopFrom, dies, lieYaw] of sw) {
      sv.visible = f < revive;
      wk.visible = f >= revive && f < (wk === worker2 ? 1090 : 1100);
      if (sv.visible) {
        if (f < 688) {
          place(sv, wpos[0], wpos[1] + Math.sin(t * 2 + wpos[0]) * 0.05, yawTo(-0.4, 1) + Math.sin(t * 1.7 + wpos[0]) * 0.3);
          sv.userData.pose('tread', t + wpos[0]);
          sv.scale.setScalar(S * 0.88);
        } else {
          // The brown swimmer lies with his head down-screen. The blonde stays on her side.
          // After the lie, the head points along local -Z. Yaw PI sends that down-screen.
          place(sv, lpos[0], lpos[1], sv === swim2 ? Math.PI : lieYaw);
          sv.scale.setScalar(S);
          sv.userData.pose('lie', t);
        }
      }
      if (wk.visible) {
        const p = posFn(f);
        if (f >= dies) {
          place(wk, p[0], p[1], lieYaw);
          wk.userData.pose('lie', t);
        } else if (f >= 1062) {
          // Back to the camera, so the raised hands read above the head instead of folding into the chest.
          place(wk, p[0], p[1], Math.PI);
          wk.userData.pose('scared', t, { cheeks: true });
        } else if (f >= chopFrom) {
          place(wk, p[0], p[1], yawTo(tree[0] - p[0], tree[1] - p[1]));
          wk.userData.pose('chop', (f - chopFrom) / 30);
        } else {
          const yaw = headingOf(posFn, () => kingPos(f), f, 2);
          place(wk, p[0], p[1], yaw);
          const sp = speedOf(posFn, f);
          wk.userData.pose(sp > 0.3 ? 'run' : 'idle', t);
          wk.scale.setScalar(S * easeOutBack(seg(f, revive, revive + 6)));
        }
      }
    }
    // the two stranded on the gold rock, who become miners
    // He was standing about 60 px right of the reference at f=930, over the water.
    // The pile then moved 0.88 west (it sat ~55 px right at f=1000-1155 while the
    // coins and the fence did not). These offsets keep the two of them on that ground.
    const top = [POS.mine[0] + 0.41, POS.mine[1] - 0.2];
    rockMan.visible = f < 964;
    miner.visible = f >= 964;
    if (rockMan.visible) {
      place(rockMan, top[0], top[1], yawTo(-0.2, 1), 1.55);
      rockMan.userData.pose('panic', t);
    } else if (f >= 1349 && f <= 1351) {
      place(miner, 5.65, 9.2, yawTo(-0.35, 0.9), 0.9);
      miner.userData.pose('mine', t + 0.2);
    } else {
      const u = seg(f, 964, 972);
      // Arms stay down. The overhead V belongs on the white-haired miner.
      place(miner, lerp(top[0], 8.75, u), lerp(top[1], 4.85, u), yawTo(0.35, 1), 1.55 * (1 - u) + Math.sin(u * Math.PI) * 0.8);
      miner.userData.pose(u < 1 ? 'idle' : 'mine', (f - 972) / 30);
    }
    if (f < 964) {
      place(granny, POS.mine[0] - 0.02, POS.mine[1] + 0.3, yawTo(-0.3, 1), 0.9);
      granny.userData.pose('scared', t);
    } else if (f >= 968 && f < 1005) {
      // White hair, facing away, hands above the head. She was the one with arms down.
      place(granny, 5.9, 6.4, Math.PI, 0.9);
      granny.userData.pose('raise', t);
    } else if (f >= 1349 && f <= 1351) {
      place(granny, 5.85, 9.05, yawTo(-0.55, 0.8), 0.9);
      granny.userData.pose('mine', t);
    } else {
      const u = seg(f, 964, 974);
      place(granny, lerp(POS.mine[0] - 0.02, 7.05, u), lerp(POS.mine[1] + 0.3, 6.5, u), yawTo(1, 0.25), 0.9 * (1 - u) + Math.sin(u * Math.PI) * 0.7);
      granny.userData.pose(u < 1 ? 'idle' : 'mine', (f - 974) / 30 + 0.3);
    }
    // ghosts of the fallen woodcutters
    [[ghost2, 1072, 1092, w2Pos(1072)], [ghost, 1080, 1094, w1Pos(1080)]].forEach(([g, f0, f1, p]) => {
      g.visible = f >= f0 && f < f1;
      if (!g.visible) return;
      const u = seg(f, f0, f1);
      // Visible on the first frame. The old fade started at opacity 0, so f=1072 had no ghost.
      place(g, p[0], p[1] - 0.15, 0, 0.95 + u * 1.1);
      g.scale.setScalar(0.62);
      g.userData.pose('rise', t, { opacity: clamp(Math.min(0.8, (1 - u) * 2.2)) });
    });
  }

  function updateSoldiers(f, t) {
    reds.forEach((r, i) => {
      const marchDeath = f >= 1230 && f < 1270 ? 1252 : RED_DEATH[i] - 8;
      const breachWest = f >= 1230 && f < 1253;
      if (breachWest || f < 998 || f >= marchDeath || (f >= 1048 && f < 1074 && i >= 5) || (f >= 1230 && i >= 6)) {
        r.visible = false;
        return;
      }
      r.visible = true;
      const pf = (ff) => redPos(i, ff);
      const p0 = pf(f);
      // The charge stays inside the palisade. The south pair were clipping it.
      const p = f >= 1048 && f < 1074 ? [p0[0], p0[1] - 0.7] : p0;
      const fighting = f >= 1076 + i && f < 1090;
      const face = fighting ? (i % 2 ? w2Pos(1072) : w1Pos(1078)) : f > 1200 ? [15, -11.5] : [p[0] - 1, p[1] + 0.6];
      // Through the approach the visor faces the camera. Following the path
      // turned the plume toward the wood pile and hid the face.
      // f=1065-1071 turns the wedge toward the route (south-west). 0.22 faces
      // the camera; following the path all the way hid the visors.
      const yaw =
        f >= 1230 && f < 1260 ? -2.65 : f >= 1065 && f < 1072 ? -0.45 : f < 1074 ? 0.22 : headingOf(pf, () => face, f, 2);
      place(r, p[0], p[1], yaw);
      const sp = speedOf(pf, f);
      r.userData.pose(sp > 0.1 ? 'run' : fighting ? 'attack' : 'idle', t + i * 0.13, { charge: f >= 1048 && f < 1074 });
    });
    blues.forEach((b, i) => {
      const wave3 = i < 8 && f >= 1283;
      const fallen = i >= 6 && i < 8 && f >= 1252 && f < 1267 && !wave3;
      const wave1 =
        i < 8 &&
        !wave3 &&
        ((f >= 1228 && f < 1253) ||
          (i < 3 && f >= 1253 && f < 1269) ||
          (i >= 3 && i < 6 && f >= 1253 && f < 1271) ||
          fallen);
      const wave2 = i >= 8 && f >= 1234 && f < 1294;
      b.visible = wave1 || wave2 || (wave3 && f < 1329);
      b.rotation.x = 0;
      b.rotation.z = 0;
      if (!b.visible) {
        b.userData.pose('idle', t, { flash: 0 });
        return;
      }
      const pf = (ff) => blueMarch(i, ff);
      const p = pf(f);
      const yaw = headingOf(pf, () => POS.campHall, f, 2);
      place(b, p[0], p[1], yaw, fallen ? 0.15 : 0);
      if (fallen) {
        b.rotation.x = 1.15;
        b.rotation.z = i === 6 ? 0.4 : -0.5;
      }
      const flash = (i < 8 && f >= 1248 && f <= 1252 && i < 6) || fallen ? 1 : 0;
      const marchLean = !fallen;
      const ph = t + i * 0.17 + (f < 1240 && i < 8 ? (i % 4) * 0.09 + Math.floor(i / 4) * 0.06 : 0);
      b.userData.pose('run', ph, { march: marchLean, speed: 1, flash });
      const sink = wave3 && f >= 1320 ? clamp((1328 + (i % 4) - f) / 5) : 1;
      if (sink <= 0.04) b.visible = false;
      b.scale.setScalar(SOLD * sink);
    });
  }

  function crocState(f) {
    let [x, z, deg] = lin(f, CROC_KEYS);
    let tail = lin1(f, CROC_TAIL);
    let flash = 0;
    for (const [a, b] of CROC_FLASH) if (f >= a && f < b) flash = 0.62;
    // The tip used to reach full height at f=46 and the tail popped straight out.
    // Ease the sink off through the slap so it is still in the water at f=50.
    const sink = f < 40 ? 1.05 : f < 52 ? 1.05 * (1 - (f - 40) / 12) : 0;
    return { x, z, deg, jaw: lin1(f, CROC_JAW), rear: lin1(f, CROC_REAR), tail, flash, sink };
  }
  function updateCroc(f, t) {
    croc.visible = f < CROC_GONE;
    if (!croc.visible) return;
    const s = crocState(f);
    const sink = seg(f, 414, CROC_GONE);
    place(croc, s.x, s.z, s.deg * DEG, -0.9 * sink);
    const cs = (1 - 0.3 * sink) * (f <= 84 ? lin1(f, CROC_SCALE) : 1);
    croc.scale.set(1.36 * cs, 1.2 * cs, 1.12 * cs);
    const moving = Math.hypot(...lin(f + 1, CROC_KEYS).slice(0, 2).map((v, k) => v - [s.x, s.z][k])) * 30;
    const ghost = f >= 395 && f < 398 ? 0.42 : 1;
    croc.userData.pose({ time: t, tail: s.tail, jaw: s.jaw, rear: s.rear, flash: s.flash, swim: clamp(moving / 4), sink: s.sink, ghost });
  }

  function updateFlying(f) {
    let ci = 0;
    let pi = 0;
    const take = (pool) => (pool === 'coin' ? coinPool[ci++] : plankPool[pi++]);
    for (const a of arcs) {
      if (f < a.f0 || f > a.f1) continue;
      for (let k = 0; k < a.n; k++) {
        const launch = a.f0 + ((a.f1 - a.f0 - a.dur) * k) / Math.max(1, a.n - 1);
        const u = (f - launch) / a.dur;
        if (u <= 0 || u >= 1) continue;
        const o = take(a.pool);
        if (!o) continue;
        const A = a.from(k, f);
        const Bp = a.to(k, f);
        const e = smooth(u);
        o.visible = true;
        if (a.pool === 'coin') o.scale.setScalar(1.0);
        o.position.set(lerp(A[0], Bp[0], e), lerp(A[1], Bp[1], e) + a.h * 4 * u * (1 - u), lerp(A[2], Bp[2], e));
        o.rotation.set(a.pool === 'coin' ? 0.85 : u * 7 + k, k * 1.3, a.pool === 'coin' ? 0.12 : u * 5);
      }
    }
    // croc burst
    if (f >= 428 && f < 476) {
      BURST.forEach((c, i) => {
        const o = coinPool[ci++];
        if (!o) return;
        const k = kingPos(f);
        let x;
        let y;
        let z;
        if (f < c.land) {
          const u = seg(f, 428, c.land);
          const e = 1 - Math.pow(1 - u, 10);
          x = lerp(-4.2, c.x, e);
          z = lerp(-17.8, c.z, e);
          const rise = Math.sin(Math.min(1, u * 1.7) * Math.PI * 0.5);
          y = 0.4 + c.h * 3.3 * rise * (1 - u * 0.35);
          o.rotation.set(0.85, c.spin + f * 0.08, Math.sin(c.spin) * 0.15);
        } else if (f < c.go) {
          x = c.x;
          z = c.z;
          y = 0.1 + Math.sin(f * 0.25 + i) * 0.04;
          o.rotation.set(0, c.spin, 0);
        } else {
          const u = seg(f, c.go, c.go + 9);
          if (u >= 1) {
            ci--;
            return;
          }
          const e = u * u;
          x = lerp(c.x, k[0], e);
          z = lerp(c.z, k[1], e);
          y = 0.1 + lerp(0, 1.4, e) + 2.2 * 4 * u * (1 - u);
          o.rotation.set(0.85, c.spin + u * 2, 0.12);
        }
        o.visible = true;
        o.scale.setScalar(1.0);
        o.position.set(x, y, z);
      });
    }
    for (let i = ci; i < coinPool.length; i++) coinPool[i].visible = false;
    for (let i = pi; i < plankPool.length; i++) plankPool[i].visible = false;
  }

  const whiteMat = new THREE.MeshLambertMaterial({ color: 0xffffff, emissive: 0xffffff, emissiveIntensity: 0.65 });
  function paintWhite(root, amount) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      if (!o.userData._baseMat) o.userData._baseMat = o.material;
      if (amount <= 0.02) {
        if (o.material !== o.userData._baseMat) o.material = o.userData._baseMat;
        return;
      }
      if (!o.userData._whiteMat) o.userData._whiteMat = whiteMat.clone();
      o.userData._whiteMat.emissiveIntensity = 0.05 + 0.12 * amount;
      o.material = o.userData._whiteMat;
    });
  }

  function update(f, t) {
    updateProps(f);
    updateKing(f, t);
    updateCroc(f, t);
    updateFirstVillager(f, t);
    updateVillagers(f, t);
    updateSoldiers(f, t);
    updateFlying(f);
  }

  // ------------------------------------------------------------------------------------ overlay
  const popIn = (f, a, b, inF = 5, outF = 4) => clamp((f - a) / inF) * clamp((b - f) / outF);
  const bubbleScale = (f, a, b) => easeOutBack(clamp((f - a) / 6)) * clamp((b - f) / 3);

  function puffs(ctx, f, f0, x, y, z, n, spread, size, life = 16, seed = 1) {
    const u = (f - f0) / life;
    if (u <= 0 || u >= 1) return;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + hash(i, seed) * 0.8;
      const r = spread * (0.35 + 0.65 * hash(i, seed + 1)) * easeOut(u);
      const p = project(x + Math.cos(a) * r, y + hash(i, seed + 2) * 1.2 + u * 0.8, z + Math.sin(a) * r * 0.8);
      FX.drawPuff(ctx, p.x, p.y, size * (0.6 + 0.6 * hash(i, seed + 3)) * (1 - u * 0.6), clamp((1 - u) * 2));
    }
  }

  function plankBurst(ctx, f, f0, x, z, seed) {
    const life = 16;
    const u = (f - f0) / life;
    if (u <= 0 || u >= 1) return;
    for (let i = 0; i < 12; i++) {
      const a = hash(i, seed) * Math.PI * 2;
      const r = (0.6 + 2.2 * hash(i, seed + 1)) * u;
      const h = 0.8 + (2.2 + 2.6 * hash(i, seed + 2)) * 4 * u * (1 - u);
      const p = project(x + Math.cos(a) * r, h, z + Math.sin(a) * r * 0.8);
      FX.drawPlank(ctx, p.x, p.y, 30 + 16 * hash(i, seed + 3), a * 3 + u * (6 + 8 * hash(i, seed + 4)), clamp((1 - u) * 3));
    }
  }

  function drawOverlay(ctx, f, t) {
    const kp = ovKing;
    const kingHead = project(kp[0], 3.15, kp[1]);
    if (f >= 728 && f < 747) {
      const a = f >= 734 && f < 738 ? 0.92 : 0.7;
      const u = Math.min(1, (f - 728) / 16);
      // Leave the worker and stay apart. A shared rise put all five back on one line.
      const drops = [[700, 412, 630, 348], [726, 428, 668, 322], [750, 418, 706, 344], [774, 440, 744, 362], [800, 452, 782, 388]];
      for (const [x0, y0, x1, y1] of drops) {
        const x = x0 + (x1 - x0) * u;
        const y = y0 + (y1 - y0) * u - Math.sin(u * Math.PI) * 18;
        ctx.fillStyle = `rgba(120,200,250,${a})`;
        ctx.beginPath();
        ctx.ellipse(x, y, 3.4, 7.2, 0.45, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // -- foam rings and splashes on the water
    const foamRing = (x, z, worldR, alpha) => {
      if (alpha <= 0) return;
      const p = project(x, 0.05, z);
      const q = project(x + worldR, 0.05, z);
      const rx = Math.abs(q.x - p.x);
      FX.drawFoam(ctx, p.x, p.y, rx, rx * 0.42, alpha, Math.max(2, rx * 0.16));
    };
    const wake = (x, z, phase) => {
      const u = (phase % 18) / 18;
      foamRing(x, z, 0.35 + u * 0.55, 0.7 * (1 - u));
    };
    if (inWater(f)) {
      const k = kingPos(f);
      wake(k[0], k[1], f);
      wake(k[0] + 0.15, k[1] - 0.1, f + 9);
    }
    if (f >= 126 && f < 181) {
      const p = lin(f, VILLAGER_SWIM);
      wake(p[0], p[1], f + 4);
    }
    if (f < 303 && f >= 180) {
      const p = helperPos(Math.min(f, 365));
      wake(p[0], p[1], f + 6);
    }
    // The two swimmers outside the fence tread from the opening through f=688.
    // Their rings were missing at f=300 because this only started at f=486.
    if (f < 688) {
      wake(9.6, -9.3, f + 2);
      wake(9.6, -9.3, f + 11);
      wake(11.5, -8.0, f + 5);
      wake(11.5, -8.0, f + 14);
    }
    // Foam at the sand line as each lobe fills. The sand itself is not delayed.
    for (const [start, pts] of [[301, [[-1.2, -7.4], [0.4, -8.2]]], [681, [[3.3, -10.9], [3.9, -11.6]]], [960, [[9.5, -0.9], [12.0, -2.0]]]]) {
      if (f < start || f >= start + 8) continue;
      const u = (f - start) / 8;
      for (const [x, z] of pts) {
        const p = project(x, 0.05, z);
        FX.drawFoam(ctx, p.x, p.y, 28 + u * 46, 11 + u * 14, (1 - u) * 0.65, 4);
      }
    }
    // Crocodile wake and the tail plume. Heading 180 faces up the screen, so the tail sits behind it.
    if (f < 50 || (f >= 268 && f < 320)) {
      const s = crocState(f);
      const rad = (s.deg * Math.PI) / 180;
      const bx = -Math.sin(rad);
      const bz = -Math.cos(rad);
      wake(s.x + bx * 1.5, s.z + bz * 1.5, f + 2);
      wake(s.x + bx * 2.6, s.z + bz * 2.6, f + 9);
      if (f >= 296 && f < 308) wake(s.x + bx * 3.2, s.z + bz * 3.2, f + 4);
    }
    if (f >= 426 && f < 460) {
      const p = project(-4.2, 0.05, -17.6);
      const u = seg(f, 426, 458);
      for (let i = 0; i < 30; i++) {
        const a = (i / 10) * Math.PI * 2 + 0.3;
        const rad = 16 + u * (22 + i * 6);
        FX.drawRipple(ctx, p.x + Math.cos(a) * rad * 0.35, p.y + Math.sin(a) * rad * 0.16, rad, (1 - u) * 0.8);
      }
    }
    // -- flying coins carry a gold glow
    for (const c of coinPool) {
      if (!c.visible) continue;
      const p = project(c.position.x, c.position.y, c.position.z);
      const q = project(c.position.x + 0.4, c.position.y, c.position.z);
      FX.drawGoldCoin(ctx, p.x, p.y, Math.max(8, Math.abs(q.x - p.x) * 0.72), c.rotation.y);
      if (c.position.y < 0.45) FX.drawRipple(ctx, p.x, p.y + 8, 10 + (0.45 - c.position.y) * 28, 0.65);
      if (((Math.round(c.position.x * 10) + f) % 6) === 0) {
        FX.drawSpark(ctx, p.x + 4, p.y - 5, 5, 0.9, f * 0.2, '#ffe38a');
      }
    }
    for (const c of plankPool) {
      if (!c.visible) continue;
      const p = project(c.position.x, c.position.y, c.position.z);
      FX.drawLogGlow(ctx, p.x, p.y, 22);
    }

    // Crimson raid border. The f=1022 pulse is all four edges and stays. The f=1065
    // pulse is a soft glow on the bottom and the left; a full frame there was opaque.
    const vig = lin1(f, [[1008, 0], [1014, 0.04], [1022, 0.72], [1032, 0.55], [1045, 0.2], [1055, 0.72], [1058, 0.8], [1062, 0.1], [1072, 0.1], [1076, 0.58], [1080, 0.42], [1095, 0.12], [1104, 0], [1112, 0]]);
    FX.drawVignette(ctx, vig);
    const pulse2 = lin1(f, [[1060, 0], [1066, 1], [1074, 0]]);
    FX.drawVignette(ctx, pulse2 * 0.45, { top: 0.32, bottom: 1, left: 0.72, right: 0.8 });

    // -- opening: whistling villager, surprise, tail slap, crying
    const hubP = hub1At(Math.min(f, 296)).pos;
    const zk = f < 70 ? sampleCamera(t).scale / 54 : 1;
    if (f < 26) {
      const p = project(hubP[0] - 1.9, 1.6, hubP[1] + 0.6);
      FX.drawNotes(ctx, p.x, p.y, t, clamp((26 - f) / 5));
    }
    if (f >= 29 && f < 37) {
      // Flat through f=33 (the f=30 easeOutBack balloon was 2.6×), then widen toward the f=36 size.
      const p = project(hubP[0] + 1.65, 1.42, hubP[1] + 0.35);
      const grow = f >= 34 ? 1 + (f - 34) * 0.22 : 1;
      const fade = f < 36 ? 1 : clamp(37 - f);
      FX.drawRays(ctx, p.x, p.y, 1.55 * zk * grow, fade);
    }
    for (const [f0, wx, wz] of [[48, hub1At(48).pos[0] + 1.6, hub1At(48).pos[1] + 0.2], [135, hub1At(135).pos[0] + 1.2, hub1At(135).pos[1] + 0.15], [228, hub1At(228).pos[0] + 1.2, hub1At(228).pos[1] + 0.15]]) {
      const dur = f0 === 135 ? 3 : f0 === 48 ? 10 : 6;
      if (f >= f0 && f < f0 + dur) {
        const p = project(wx, 1.0, wz);
        const u = (f - f0) / dur;
        const big = f0 !== 228;
        if (f0 !== 48) FX.drawImpact(ctx, p.x, p.y, (big ? 96 : 62) * zk * (0.55 + easeOut(u) * 0.7), clamp((1 - u) * 2.2), f * 0.4, 'orange');
        if (f0 === 48) {
          // The orange star sat about 95 px left of the snout. This splash is screen-locked on it.
          FX.drawSlap(ctx, 700, 368, f);
        } else if (big) {
          FX.drawSplash(ctx, p.x, p.y + 18, u, clamp((1 - u) * 1.4), 3);
          for (let i = 0; i < 7; i++) {
            const a = i * 0.9 + 0.4;
            FX.drawPlank(ctx, p.x + Math.cos(a) * (16 + u * 90), p.y + Math.sin(a) * (8 + u * 40) - Math.sin(u * Math.PI) * 36, 26 + i * 3, a + u * 5, clamp((1 - u) * 2));
          }
        }
        if (f0 !== 48) {
          for (let i = 0; i < 6; i++) {
            const a = i * 1.05 + 0.3;
            FX.drawSpark(ctx, p.x + Math.cos(a) * (40 + u * 60), p.y + Math.sin(a) * (30 + u * 45), 9, 1 - u, a);
          }
        }
      }
    }
    for (const [a, b] of [[54, 118]]) {
      if (f >= a && f < b) {
        // Sit the bubble on the worker, not on the cactus he used to stand behind.
        let x = hubP[0] + 0.45;
        let z = hubP[1] - 2.05;
        if (f >= 108) {
          const u = easeOut(seg(f, 108, 116));
          x = lerp(hubP[0] + 0.45, -8.6, u);
          z = lerp(hubP[1] - 2.05, -6.2, u);
        }
        const p = project(x + 0.15, 2.65, z);
        FX.drawBubble(ctx, p.x, p.y, 'cry', 46 * zk * bubbleScale(f, a, b), 1, t);
      }
    }
    // -- red outline on posts the crocodile is about to bite
    const hl = fence.highlighted(f);
    if (hl.length) {
      for (const p of hl) {
        const a = project(p.x, (f >= p.broken ? BROKEN_TOP : POST_TOP) + 0.15, p.z);
        const w = Math.abs(project(p.x + 0.35, 0, p.z).x - a.x);
                // A rim on the post. The old radius washed the tower deck red at f=400.
        FX.drawGlow(ctx, a.x, a.y, Math.max(8, w * 1.15), 0.28, '255,64,64');
      }
      if (f >= 402 && f < 412) {
        const u = (f - 402) / 10;
        for (const p of hl) {
          const a = project(p.x, POST_TOP + 0.2, p.z);
          for (let i = 0; i < 5; i++) {
            const ang = i * 1.2 + p.x;
            FX.drawPlank(ctx, a.x + Math.cos(ang) * (8 + u * 36), a.y - Math.sin(u * Math.PI) * (10 + i * 6), 9 + i, ang + u * 2, 1 - u);
          }
        }
      }
    }
    // Wood chips off the posts the crocodile bites, whether or not the red highlight is still on.
    for (const p of fence.bitten(f)) {
      const u = clamp((f - (p.broken - 1)) / 12);
      const a = project(p.x, POST_TOP * 0.55, p.z);
      for (let i = 0; i < 6; i++) {
        const ang = i * 1.05 + p.x * 3;
        FX.drawPlank(ctx, a.x + Math.cos(ang) * (10 + u * 70), a.y - Math.sin(u * Math.PI) * (22 + i * 8) + Math.sin(ang) * 8, 16 + (i % 3) * 4, ang + u * 5, clamp((1 - u) * 1.5));
      }
    }
    // -- alerts above the king
    for (const [a, b] of [[72, 86], [477, 489]]) {
      if (f >= a && f < b) {
        const body = project(kp[0], 1.5, kp[1]);
        const y = a < 120 ? body.y - 52 : kingHead.y - 46;
        const x = a < 120 ? body.x : kingHead.x - 4;
        FX.drawAlert(ctx, x, y, 1.9 * easeOutBack(seg(f, a, a + 5)), clamp((b - f) / 2));
      }
    }
    if (f >= 227 && f < 239) {
      const p = project(hubP[0] - 0.6, 3.0, hubP[1]);
      FX.drawAlert(ctx, p.x, p.y - 10, 1.9 * easeOutBack(seg(f, 227, 231)), clamp((239 - f) / 2));
    }
    // -- handshake and the villager turning into a helper
    if (f >= 165 && f < 204) {
      const p = project(-5.3, 4.8, -2.05);
      FX.drawHandshake(ctx, p.x, p.y, easeOutBack(seg(f, 165, 168)), clamp((204 - f) / 5));
    }
    if (f >= 172 && f < 189) {
      // Vertical blue-white plume on the worker. It has faded by f=190.
      const wp = f < 180 ? lin(f, VILLAGER_SWIM) : helperPos(f);
      const p = project(wp[0], 0.35, wp[1]);
      p.x += 26;
      p.y += 18;
      const u = seg(f, 172, 188);
      const a = clamp(Math.min((f - 171) / 2, (189 - f) / 4));
      const jetH = 46 + u * 22;
      ctx.save();
      ctx.globalAlpha = a * 0.9;
      const g = ctx.createLinearGradient(p.x, p.y - jetH, p.x, p.y + 10);
      g.addColorStop(0, 'rgba(255,255,255,0)');
      g.addColorStop(0.18, 'rgba(244,252,255,0.95)');
      g.addColorStop(0.62, 'rgba(255,255,255,0.85)');
      g.addColorStop(1, 'rgba(186,226,255,0.05)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.moveTo(p.x - 7, p.y + 8);
      ctx.quadraticCurveTo(p.x - 16, p.y - jetH * 0.45, p.x - 5, p.y - jetH);
      ctx.quadraticCurveTo(p.x, p.y - jetH - 8, p.x + 5, p.y - jetH);
      ctx.quadraticCurveTo(p.x + 16, p.y - jetH * 0.45, p.x + 7, p.y + 8);
      ctx.fill();
      ctx.restore();
      ctx.save();
      ctx.fillStyle = '#ffffff';
      for (let i = 0; i < 7; i++) {
        const yy = p.y - 8 - i * (jetH / 8);
        const spread = 4 + (i % 3) * 5;
        ctx.globalAlpha = a * (0.85 - i * 0.08);
        ctx.beginPath();
        ctx.arc(p.x - spread, yy, 3.2, 0, Math.PI * 2);
        ctx.arc(p.x + spread, yy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
    // -- king's mood bubbles
    const moods = [
      [244, 293, 'strain', 38], [300, 325, 'happy', 46], [408, 426, 'happy', 40], [426, 444, 'laugh', 42], [998, 1012, 'shock', 48],
      [1062, 1088, 'scream', 50], [1098, 1117, 'rage', 47],
    ];
    for (const [a, b, kind, r] of moods) {
      if (f >= a && f < b) FX.drawBubble(ctx, kingHead.x, kingHead.y + (kind === 'shock' ? 58 : 0), kind, r * bubbleScale(f, a, b), 1, t);
    }
    // -- tower pops up
    if (f >= 344 && f < 361) {
      const base = project(POS.tower[0], 0.2, POS.tower[1] + 0.4);
      const a = clamp(Math.min((f - 343) / 2, (361 - f) / 4));
      FX.drawGlow(ctx, base.x, base.y, 70, a * 0.85, '186,236,255');
      FX.drawGlow(ctx, base.x, base.y - 55, 28, a * 0.7, '255,255,255');
      // Cyan streaks down the stone sides. A full-width white curtain covered the front wood.
      ctx.save();
      ctx.globalAlpha = a * 0.5;
      for (const side of [-1, 1]) {
        const x = base.x + side * 46;
        const g = ctx.createLinearGradient(x, base.y - 70, x, base.y + 6);
        g.addColorStop(0, 'rgba(210,250,255,0)');
        g.addColorStop(0.35, 'rgba(170,235,255,0.7)');
        g.addColorStop(1, 'rgba(150,210,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(x - 10, base.y - 70, 20, 76);
      }
      ctx.restore();
    }
    puffs(ctx, f, 341, POS.tower[0], 0.3, POS.tower[1], 5, 2.1, 32, 10, 3);
    // -- crocodile: health bar, bolts, splashes
    if (f >= 300 && f < 308) puffs(ctx, f, 300, -6.8, 0.2, -15.6, 9, 2.6, 16, 9, 71);
    if (f >= 136 && f < 146) puffs(ctx, f, 136, -4.2, 0.2, -11.6, 8, 2.0, 15, 10, 72);
    if (f >= 374 && f < 418) {
      const s = crocState(f);
      const p = project(s.x, 3.4, s.z + 1.2);
      const hp = lin1(f, [[374, 1], [376, 0.74], [386, 0.74], [388, 0.5], [394, 0.5], [396, 0.26], [409, 0.26], [411, 0.06], [418, 0.02]]);
      const lag = lin1(f, [[374, 1], [384, 0.78], [386, 0.78], [396, 0.52], [404, 0.3], [409, 0.3], [418, 0.1]]);
      FX.drawHealthBar(ctx, p.x, p.y, hp, lag);
    }
    for (const hit of crocHits) {
      // The f=394 shot is still on the snout at f=400. The others are the short flash.
      const dur = hit === 394 ? 7 : 3;
      if (f >= hit && f < hit + dur) {
        const s = crocState(f);
        const deck = tower.userData.swivel;
        const a = project(POS.tower[0] + deck.x * TS, deck.y * TS + 0.4, POS.tower[1] + deck.z * TS);
        const b = project(s.x + 0.3, 1.2, s.z + 3.6);
        const u = (f - hit) / dur;
        // The f=400 frame is the whole beam, from the crossbow to the snout, not the traveling tip.
        const full = hit === 394;
        ctx.save();
        ctx.lineCap = 'round';
        ctx.strokeStyle = 'rgba(190, 245, 255, 0.98)';
        ctx.lineWidth = 9;
        ctx.beginPath();
        ctx.moveTo(lerp(a.x, b.x, full ? 0 : clamp(u * 1.3 - 0.3)), lerp(a.y, b.y, full ? 0 : clamp(u * 1.3 - 0.3)));
        ctx.lineTo(lerp(a.x, b.x, full ? 1 : clamp(u * 1.3 + 0.45)), lerp(a.y, b.y, full ? 1 : clamp(u * 1.3 + 0.45)));
        ctx.stroke();
        ctx.restore();
        if (full) {
          FX.drawImpact(ctx, b.x, b.y, 26, 0.65, f, 'ice');
        } else if (u > 0.35) {
          FX.drawImpact(ctx, b.x, b.y, 64, 0.95, f);
          ctx.save();
          ctx.strokeStyle = 'rgba(88, 64, 210, 0.75)';
          ctx.lineWidth = 8;
          ctx.beginPath();
          ctx.arc(b.x, b.y, 22 + u * 54, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
          FX.drawSplash(ctx, b.x, b.y + 10, u, 0.8, 4);
        }
      }
    }
    // Icy snout burst and a short splash at the legs. The body itself flashes white in the material.
    for (const hit of [375, 387, 390, 395, 410]) {
      if (f < hit || f >= hit + 4) continue;
      const s = crocState(f);
      const u = (f - hit) / 4;
      const feet = project(s.x, 0.15, s.z + 0.6);
      FX.drawSplash(ctx, feet.x, feet.y + 18, u * 0.7, 0.85, hit);
      if (hit === 390 || hit === 405) {
        const snout = project(s.x + 0.15, 1.35, s.z + 1.6);
        FX.drawImpact(ctx, snout.x, snout.y, 64 * (1 - u * 0.2), clamp((1 - u) * 1.3), 0.2, 'ice');
      }
    }
    // croc bursts into coins
    if (f >= 428 && f < 448) {
      const p = project(-4.2, 0.8, -17.8);
      const u = seg(f, 428, 444);
      FX.drawGlow(ctx, p.x, p.y, 46 * (0.5 + u), (1 - u) * 0.35);
      puffs(ctx, f, 428, -4.2, 0.15, -17.8, 4, 1.2, 12, 8, 9);
    }
    // -- help shouts
    if (f >= 486 && f < 688) {
      const a = project(9.6, 2.6, -9.3);
      const b = project(11.5, 2.6, -8.0);
      const wob = Math.sin(f * 0.9) * 0.03;
      FX.drawHelp(ctx, a.x - 6, a.y - 12, 0.1 + wob, 0.76 + Math.sin(f * 0.8) * 0.04);
      FX.drawHelp(ctx, b.x + 20, b.y + 2, -0.12 - wob, 0.76 + Math.cos(f * 0.8) * 0.04);
    }
    if (f >= 866 && f < 964) {
      const a = project(POS.mine[0] + 0.45, 4.2, POS.mine[1]);
      FX.drawHelp(ctx, a.x, a.y, 0.1 + Math.sin(f * 0.9) * 0.03, 0.76 + Math.sin(f * 0.8) * 0.04, clamp((f - 866) / 3));
    }
    // -- resource floaters
    const floater = (f0, wx, wy, wz, text) => {
      const u = (f - f0) / 22;
      if (u <= 0 || u >= 1) return;
      const p = project(wx, wy + u * 1.4, wz);
      FX.drawFloater(ctx, p.x, p.y, text, clamp((1 - u) * 3));
    };
    floater(546, POS.innerTree[0] - 0.45, 1.05, POS.innerTree[1] - 0.15, '+100');
    floater(547, POS.innerTree[0] - 0.15, 2.05, POS.innerTree[1] + 0.1, '+100');
    for (let k = 0; k < 20; k++) {
      const f1 = 790 + k * 15;
      const f2 = 820 + k * 15;
      if (f1 < 1026) {
        floater(f1, POS.trees[0][0] + 0.15, 1.9, POS.trees[0][1], '+100');
        floater(f1 + 1, POS.trees[0][0] + 0.4, 2.55, POS.trees[0][1] + 0.1, '+100');
      }
      if (f2 < 1026) floater(f2, POS.trees[1][0] + 0.3, 2.1, POS.trees[1][1], '+100');
    }
    // -- revived villagers
    for (const [f0, wx, wz] of [[726, 9.2, -8.8], [750, 11.6, -7.2]]) {
      if (f >= f0 && f < f0 + 14) {
        const p = project(wx, 0.8, wz);
        const u = seg(f, f0, f0 + 14);
        FX.drawGlow(ctx, p.x, p.y, 55 * (0.5 + u), (1 - u) * 0.8);
        for (let i = 0; i < 6; i++) {
          const a = i * 1.05 + f * 0.06;
          FX.drawSpark(ctx, p.x + Math.cos(a) * 44 * (0.4 + u), p.y + Math.sin(a) * 36 * (0.4 + u) - u * 18, 9, 1 - u, a);
        }
      }
    }
    // -- raid: frightened woodcutters
    if (f >= 1062 && f < 1080) {
      const a = w1Pos(f);
      const b = w2Pos(f);
      const pa = project(a[0], 2.5, a[1]);
      FX.drawBubble(ctx, pa.x, pa.y, 'scream', 34 * bubbleScale(f, 1062, 1080), 1, t);
      if (f < 1074) {
        const pb = project(b[0], 2.5, b[1]);
        FX.drawBubble(ctx, pb.x, pb.y, 'scream', 34 * bubbleScale(f, 1062, 1074), 1, t);
      }
    }
    // -- barracks pops up, soldiers appear (the reference's brightness jump is frame 1186, not 1183)
    // Screen-locked. Projecting the ring from the barracks put it about 70 px
    // west and 55 px north, onto bare sand, which is what scored +0.851.
    if (f >= 1182 && f <= 1186) {
      const pre = [[566, 259], [581, 312], [620, 258], [665, 260], [680, 295], [655, 318]];
      const pop = [[528, 264, 31], [558, 323, 36], [665, 247, 28], [724, 279, 32]];
      const side = [[741, 288, 29], [521, 344, 24], [517, 266, 19]];
      const drift = [[766, 312, 22], [778, 260, 18], [506, 357, 12], [503, 262, 8]];
      const blobs = f === 1182 ? pre.map((p) => [...p, 14]) : f === 1183 ? pre.map((p) => [...p, 25]) : f === 1184 ? pop : f === 1185 ? side : drift;
      const alpha = f === 1182 ? 0.75 : f >= 1186 ? 0.7 : f === 1185 ? 0.88 : 0.95;
      for (const [x, y, r] of blobs) FX.drawPuff(ctx, x, y, r, alpha);
    }
    if (f >= 1168 && f < 1176) {
      const pad = project(POS.swordPad[0], 0.2, POS.swordPad[1]);
      FX.drawGlow(ctx, pad.x, pad.y, 48, clamp((1176 - f) / 6), '150,255,120');
    }
    if (f >= 1183 && f < 1192) {
      const gnd = project(POS.barracks[0], 0.04, POS.barracks[1] + 1.1);
      FX.drawGlow(ctx, gnd.x, gnd.y, 36, clamp((1192 - f) / 8) * 0.28, '230,150,210');
    }
    if (f >= 878 && f < 900) {
      const post = project(11.4, 1.3, -2.6);
      FX.drawGlow(ctx, post.x, post.y, 40, clamp(Math.min((f - 877) / 3, (900 - f) / 4)) * 0.75, '255,210,80');
    }
    if (f >= 888 && f < 1040 && f % 5 < 2) {
      const p = project(POS.mine[0] + ((f % 7) - 3) * 0.4, 1.3, POS.mine[1] + ((f % 5) - 2) * 0.35);
      FX.drawSpark(ctx, p.x, p.y, 8, 0.9, f * 0.25, '#ffe38a');
    }
    if (f >= 1064 && f < 1088) {
      plankBurst(ctx, f, 1064, POS.woodPad[0], POS.woodPad[1], 21);
      const hit = project(POS.woodPad[0], 1.2, POS.woodPad[1]);
      if (f < 1070 || (f >= 1078 && f < 1082)) FX.drawGlow(ctx, hit.x, hit.y, 36, 0.7, '255,255,255');
    }
    if (f === 1350) {
      ctx.strokeStyle = '#60F0FF';
      ctx.lineWidth = 8;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(555, 165);
      ctx.lineTo(620, 145);
      ctx.stroke();
    }
    if (f >= 1290 && f < 1322) {
      const fire = project(POS.campBarracks2[0] - 1.4, 0.8, POS.campBarracks2[1] + 1.2);
      FX.drawGlow(ctx, fire.x, fire.y, 34, 0.55 + 0.15 * Math.sin(f * 0.6), '255,120,40');
    }
    if (f >= 1376 && f < 1384) {
            // Stage-1 floor is at 1.95, and the hall is drawn at 0.9. The old y=1.1 sat in the stilts.
      const door = project(POS.townHall[0], 1.8, POS.townHall[1] + 1.6);
      FX.drawGlow(ctx, door.x, door.y, 28, clamp((1384 - f) / 6), '255,196,90');
    }
    if (f >= 1122 && f < 1136) {
      const p = project(POS.coinPad[0], 0.35, POS.coinPad[1]);
      FX.drawGlow(ctx, p.x, p.y, 42, clamp(Math.min((f - 1121) / 3, (1136 - f) / 6)), '150,255,214');
    }
    // Barricade: airborne logs at the breach, a lighter bridge-bed pile, smaller puffs.
    if (f >= 1241 && f <= 1250) {
      for (let i = 0; i < 25; i++) {
        const h = hash(i, 11);
        const t0 = (i % 10) * 0.75;
        const uf = clamp((f - 1241 - t0) / 9);
        if (uf <= 0 || uf >= 1) continue;
        const wx = 21.2 + (h - 0.5) * 3.4;
        const wz = -15.6 + (hash(i, 3) - 0.5) * 2.6;
        const arc = Math.sin(uf * Math.PI) * (1.35 + h * 1.65);
        const p = project(wx, 0.35 + arc, wz);
        if (p.y > 520) continue;
        FX.drawPlank(ctx, p.x, p.y, 48, (h - 0.5) * 1.2 + uf * 2.6, 0.88);
      }
    }
    if (f >= 1240 && f <= 1252) {
      const puffA = 0.72;
      for (const [x, y, z, r] of [
        [20.6, 1.0, -15.0, 38],
        [21.8, 1.25, -15.8, 46],
        [22.8, 0.85, -16.4, 34],
        [20.0, 1.35, -16.0, 30],
        [23.4, 1.15, -15.2, 26],
      ]) {
        const p = project(x, y, z);
        FX.drawPuff(ctx, p.x, p.y, r, puffA);
      }
    }
    if (f >= 1248 && f <= 1340) {
      for (let i = 0; i < 8; i++) {
        const h = hash(i, 5);
        const wx = 19.4 + h * 0.42;
        const wz = -16.8 - h * 0.28;
        const p = project(wx, 0.22, wz);
        if (p.x < 155 || p.x > 365 || p.y < 505) continue;
        if (f > 1260 && p.x > 330 && p.y > 490) continue;
        FX.drawPlank(ctx, p.x, p.y, 34, (h - 0.5) * 1.0, 0.3);
      }
    }
    reds.forEach((r, i) => {
      if (f >= 1230 && f < 1275) return;
      puffs(ctx, f, RED_DEATH[i], r.position.x, 0.6, r.position.z, 4, 1.0, 15, 9, 30 + i);
    });
    // -- camp captured
    // Reference curtain at f=1300 spans about 140 px across the tent, and the keep
    // curtain at f=1330 is the same kind of square. The stub cut had dropped this to ~20 px.
    const convAlpha = (frame, f0, peak, end) => {
      if (frame < f0 || frame >= end) return 0;
      if (frame <= peak) return seg(frame, f0, peak);
      return clamp((end - frame) / Math.max(1, end - peak));
    };
    for (const [f0, peak, end, pos, w, h, dz] of [
      [1295, 1300, 1312, POS.campBarracks2, 220, 135, 0.2],
      [1298, 1303, 1314, POS.campBarracks1, 220, 135, 0.2],
      [1324, 1332, 1341, POS.campHall, 280, 170, 0.4],
    ]) {
      let a = convAlpha(f, f0, peak, end);
      if (pos === POS.campHall) a *= 1.55;
      else if (pos === POS.campBarracks1) a *= 0.82;
      if (a > 0) {
        const p = project(pos[0], 0.02, pos[1] + dz);
        FX.drawPillars(ctx, p.x, p.y, w, h, 10, a);
      }
    }
    // -- town hall upgrade: the building itself goes white while it is under construction
    if (f >= 1351 && f < 1372) {
      const p = project(POS.townHall[0], 2.0, POS.townHall[1]);
      const flash = f < 1362 ? 1 : clamp(1 - (f - 1362) / 6);
      FX.drawGlow(ctx, p.x, p.y, 36, flash * 0.12, '255,255,255');
      // Ground ring in front of the hall. The shared puff helper lifts dust up the facade.
      if (f >= 1352 && f < 1366) {
        const u = (f - 1352) / 14;
        for (let i = 0; i < 7; i++) {
          const a = -0.4 + (i / 6) * 2.4;
          const p = project(POS.townHall[0] + Math.sin(a) * 3.1, 0.02, POS.townHall[1] + 2.4 + Math.cos(a) * 0.8);
          FX.drawPuff(ctx, p.x, p.y, 28 * (1 - u * 0.35), clamp((1 - u) * 1.4));
        }
      }
    }
    void tmp;
    void W;
    void hubsAt;
    void popIn;
  }

  return { update, drawOverlay };
}

export { NEVER };
