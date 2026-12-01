import * as THREE from 'three';
import { addLights } from '../core/mat.js';
import { FPS } from '../core/util.js';
import { createGameCamera, applyCamera, sampleCamera } from './camera.js';
import { createWater } from './water.js';
import { createSand } from './sand.js';
import { createFence } from './fence.js';
import { createStory } from './story.js';

export function createGame() {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x45b0ea);
  const camera = createGameCamera();
  const lights = addLights(scene, { shadowSize: 2048 });

  const water = createWater();
  const sand = createSand();
  const fence = createFence();
  scene.add(water.group, sand.group, fence.group);
  const story = createStory({ scene, camera, fence });

  function update(t) {
    const f = t * FPS;
    const cam = sampleCamera(t);
    applyCamera(camera, cam);
    lights.setShadowTarget(cam.x, cam.z - 3, 30);
    const dist = camera.position.distanceTo(new THREE.Vector3(cam.x, 0, cam.z));
    water.update(t, dist);
    sand.update(f, dist);
    fence.update(f);
    story.update(f, t, cam);
  }

  return {
    update,
    render(renderer) {
      renderer.render(scene, camera);
    },
    drawOverlay(ctx, t) {
      story.drawOverlay(ctx, t * FPS, t);
    },
  };
}
