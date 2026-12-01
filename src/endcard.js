import * as THREE from 'three';
import { FPS } from './core/util.js';
import { FOV, applyCamera } from './endcard/camera.js';
import { buildEnvironment } from './endcard/env.js';
import { buildCastle } from './endcard/castle.js';
import { buildBuilder } from './endcard/builder.js';
import { buildFx } from './endcard/fx.js';
import { createTitle } from './endcard/title.js';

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
      applyCamera(camera, frame);
      env.update(t);
      castle.update(frame, t);
      builder.update(frame, t);
      fx.update(frame, builder.hit);
    },
    render(renderer) {
      renderer.render(scene, camera);
    },
    drawOverlay(ctx, t) {
      title.draw(ctx, t);
    },
  };
}
