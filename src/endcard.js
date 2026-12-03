import * as THREE from 'three';
import { FPS } from './core/util.js';
import { FOV, applyCamera } from './endcard/camera.js';
import { buildEnvironment } from './endcard/env.js';
import { buildCastle } from './endcard/castle.js';
import { buildBuilder } from './endcard/builder.js';
import { buildFx } from './endcard/fx.js';
import { createTitle } from './endcard/title.js';

/** Two thin beams enter from the top edge and drop about 35 px a frame. Gone by f=1484. */
function drawTopBeams(ctx, frame) {
  if (frame < 1478 || frame >= 1483) return;
  const drop = (frame - 1480) * 35;
  const beam = (x, y, w, h, rgb, slant) => {
    const y0 = y + drop;
    if (y0 + h < 0 || y0 > 160) return;
    ctx.save();
    ctx.beginPath();
    if (slant) {
      ctx.moveTo(x, Math.max(0, y0));
      ctx.lineTo(x + w, Math.max(0, y0 + 18));
      ctx.lineTo(x + w - 10, Math.max(0, y0 + h));
      ctx.lineTo(x + 8, Math.max(0, y0 + h - 16));
    } else {
      ctx.rect(x, y0, w, h);
    }
    ctx.clip();
    ctx.fillStyle = `rgb(${rgb})`;
    ctx.fillRect(x - 4, y0 - 4, w + 20, h + 8);
    ctx.restore();
  };
  // f=1480: both are thin dark vertical pillars. The right one was a wide pale card.
  beam(538, 0, 16, 58, '144,143,148', false);
  // The reference pair sits about 70 px further east, two steps rather than one pillar.
  beam(712, 0, 12, 54, '132,130,136', false);
  beam(728, 0, 12, 40, '144,143,148', false);
}

export function createEndcard() {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 16 / 9, 0.3, 1400);

  const hemi = new THREE.HemisphereLight(0xeaf2ff, 0x9fb890, 1.75);
  const ambient = new THREE.AmbientLight(0xffffff, 0.45);
  const sun = new THREE.DirectionalLight(0xfff3dc, 1.9);
  // Slightly lower than 0.66 so the castle's shadow stretches a little
  // farther. Swinging the light behind the castle darkened the facade.
  const sunDir = new THREE.Vector3(-0.62, 0.56, 0.42).normalize();
  sun.position.copy(sunDir).multiplyScalar(60);
  sun.target.position.set(0, 2, 0);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 5;
  const sc = sun.shadow.camera;
  sc.left = -19;
  sc.right = 19;
  sc.top = 14;
  sc.bottom = -12;
  sc.near = 10;
  sc.far = 120;
  sc.updateProjectionMatrix();
  scene.add(hemi, ambient, sun, sun.target);

  const env = buildEnvironment(scene);
  const castle = buildCastle();
  scene.add(castle.group);
  const builder = buildBuilder();
  scene.add(builder.group);
  const fx = buildFx();
  scene.add(fx.group);
  const title = createTitle();

  return {
    update(t) {
      const frame = t * FPS;
      // The reference holds 25 identical frames at f=1580-1604. Freeze the
      // camera, the flag, the mason's sway, the sky and the lights there.
      const held = frame >= 1580;
      const tf = held ? 1580 : frame;
      const tt = held ? 1580 / FPS : t;
      applyCamera(camera, tf);
      env.update(tt);
      castle.update(tf, tt);
      builder.update(tf, tt);
      fx.update(tf, builder.hit);
    },
    render(renderer) {
      renderer.render(scene, camera);
    },
    drawOverlay(ctx, t) {
      const frame = t * FPS;
      const tt = frame >= 1580 ? 1580 / FPS : t;
      title.draw(ctx, tt);
      drawTopBeams(ctx, frame);
    },
  };
}
