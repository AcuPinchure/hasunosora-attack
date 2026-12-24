// 測試場。
import * as THREE from 'three';
import { ARENA } from '../config.js';

export function createField() {
  const group = new THREE.Group();
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(ARENA.size, ARENA.size), new THREE.MeshToonMaterial({ color: '#c3bccb' }));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  const grid = new THREE.GridHelper(ARENA.size, ARENA.size, '#a597b5', '#a597b5');
  grid.position.y = 0.002;
  group.add(floor, grid);
  const wall = new THREE.MeshToonMaterial({ color: '#8fa6d6' });
  const half = ARENA.size / 2;
  const add = (w, h, d, x, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), wall);
    mesh.position.set(x, h / 2, z);
    group.add(mesh);
  };
  add(ARENA.size, 2.6, 0.2, 0, -half - 0.1);
  add(0.2, 2.6, ARENA.size, -half - 0.1, 0);
  add(ARENA.size, 0.2, 0.2, 0, half + 0.1);
  add(0.2, 0.2, ARENA.size, half + 0.1, 0);
  return { group };
}
