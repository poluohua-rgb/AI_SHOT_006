import * as THREE from 'three';
import { SAND } from './layout.js';
import { clamp } from '../core/util.js';

export const SAND_COLOR = 0xe6ad6e;

export function createSand() {
  const group = new THREE.Group();
  const items = SAND.map((region, i) => {
    const shape = new THREE.Shape(region.poly.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ShapeGeometry(shape);
    geo.rotateX(-Math.PI / 2);
    const base = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: SAND_COLOR, transparent: true }));
    base.position.y = 0.02 + i * 0.0012;
    base.renderOrder = 1;
    group.add(base);
    return { region, base };
  });

  function update(f) {
    for (const it of items) {
      const a = it.region.on < 0 ? 1 : clamp((f - it.region.on) / 5, 0, 1);
      it.base.visible = a > 0;
      it.base.material.opacity = a;
      it.base.material.transparent = a < 1;
      it.base.material.depthWrite = true;
    }
  }
  return { group, update };
}
