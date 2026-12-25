import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { createGhosts, createTrail } from '../src/render/trail.js';
import { makeMesh } from './fake-mesh.mjs';

const FRAME = 1 / 60;
const blade = (angle) => {
  const dir = new THREE.Vector3(Math.sin(angle), 0, Math.cos(angle));
  return { from: dir.clone().multiplyScalar(0.3).setY(0.7), to: dir.clone().multiplyScalar(1.1).setY(0.7) };
};

test('刀光在 30 fps 時仍是平滑的圓弧，0.3 秒內消失', () => {
  const scene = new THREE.Scene();
  const trail = createTrail(scene, '#ee879d');
  trail.begin();
  for (let i = 0; i <= 4; i++) {
    trail.sample(blade(-1.6 + i * 0.8)); // 每格轉 46 度
    trail.update(1 / 30);
  }
  const edge = trail.edge();
  assert.ok(edge.length > 12);
  for (let i = 0; i < edge.length; i++) {
    assert.ok(Math.abs(Math.hypot(edge[i].x, edge[i].z) - 1.1) < 0.02, '補上的點要在圓弧上，不是直線');
    if (i) assert.ok(edge[i].distanceTo(edge[i - 1]) < 0.3);
  }
  for (let t = 0; t < 0.3; t += FRAME) trail.update(FRAME);
  assert.equal(trail.edge().length, 0);
});

test('兩次揮擊的刀光不相連；reset 立刻清掉', () => {
  const trail = createTrail(new THREE.Scene(), '#ee879d');
  trail.begin();
  trail.sample(blade(0));
  trail.sample(blade(0.2));
  const before = trail.strips();
  trail.begin();
  trail.sample(blade(2.5));
  trail.sample(blade(2.7));
  assert.deepEqual([before, trail.strips()], [1, 2]);
  trail.reset();
  assert.equal(trail.edge().length, 0);
});

test('殘影最多 4 個，留在原地後消失，物件數量不增加', async () => {
  const scene = new THREE.Scene();
  const mesh = await makeMesh();
  const hero = createHero(mesh);
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null };
  const ghosts = createGhosts(scene, mesh, '#ee879d');
  const count = scene.children.length;
  for (let i = 0; i < 10; i++) {
    player.x = i;
    hero.update(player, FRAME);
    ghosts.drop();
  }
  assert.equal(ghosts.alive(), 4);
  assert.equal(scene.children.length, count);
  const [ghost] = scene.children.filter(({ visible, isSkinnedMesh }) => visible && isSkinnedMesh);
  const before = ghost.skeleton.boneMatrices.slice();
  player.x = 99;
  hero.update(player, FRAME);
  ghost.skeleton.update();
  assert.deepEqual(ghost.skeleton.boneMatrices.slice(), before);
  for (let i = 0; i < 30; i++) ghosts.update(FRAME);
  assert.equal(ghosts.alive(), 0);
  ghosts.drop();
  ghosts.reset();
  assert.equal(ghosts.alive(), 0);
});

test('連續揮擊 60 秒，場景物件數量不增加', () => {
  const scene = new THREE.Scene();
  const trail = createTrail(scene, '#ee879d');
  const count = scene.children.length;
  for (let i = 0; i < 3600; i++) {
    if (i % 30 === 0) trail.begin();
    if (i % 30 < 8) trail.sample(blade(((i % 30) - 4) * 0.5));
    trail.update(FRAME);
  }
  assert.equal(scene.children.length, count);
});
