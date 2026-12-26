import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ZOMBIE } from '../src/config.js';
import { createSmoke } from '../src/render/smoke.js';
import { createZombieViews } from '../src/render/zombie-view.js';
import { makeMesh, worldPosition } from './fake-mesh.mjs';

const FRAME = 1 / 60;
const zombieAt = (over) => ({ id: 1, model: 0, seed: 0.3, x: 0, z: 0, heading: 0, hp: 100, state: 'walk', stateTime: 1, launched: false, vanishing: null, ...over });

// 記下透明度與閃白，複本也一樣
function watch(mesh) {
  const { setOpacity, setFlash, clone } = mesh;
  const looks = { opacity: 1, flash: 0 };
  return Object.assign(mesh, {
    looks,
    setOpacity: (value) => setOpacity((looks.opacity = value)),
    setFlash: (value) => setFlash((looks.flash = value)),
    clone: () => watch(clone()),
  });
}
const meshes = async (count) => Promise.all(Array.from({ length: count }, async () => watch(await makeMesh())));

test('連續 200 隻出現又死亡：複本不超過上限，場景物件不再增加', async () => {
  const scene = new THREE.Scene();
  const models = await meshes(3);
  const views = createZombieViews(scene, models);
  const list = [];
  let most = 0;
  for (let id = 0; id < 200; id++) {
    list.push(zombieAt({ id, model: (id * 7) % 3 }));
    if (list.length > 14) list.shift();
    views.sync(list, FRAME, 0);
    most = Math.max(most, views.count);
    assert.equal(views.drawn, list.length);
  }
  assert.ok(most <= 44, `${most}`);
  assert.equal(scene.children.length, 6); // 每種模型兩批：不透明的與淡入淡出中的
});

test('換掉一整批 24 隻時全部畫得出來，複本不超過上限', async () => {
  const scene = new THREE.Scene();
  const views = createZombieViews(scene, await meshes(3));
  views.sync(Array.from({ length: 24 }, (_, id) => zombieAt({ id, model: id % 3 })), FRAME, 0);
  assert.equal(views.drawn, 24);
  views.sync(Array.from({ length: 24 }, (_, id) => zombieAt({ id: id + 100, model: 0 })), FRAME, 0);
  assert.equal(views.drawn, 24);
  assert.ok(views.count <= 44, `${views.count}`);
});

test('凍結時染成藍色，解除後恢復', async () => {
  const scene = new THREE.Scene();
  const views = createZombieViews(scene, await meshes(1));
  const glow = () => views.crowds[0].glowAt(0).getHexString();
  views.sync([zombieAt({ id: 1, state: 'held', hold: { kind: 'freeze', left: 1 } })], FRAME, 0);
  assert.notEqual(glow(), '000000');
  views.sync([zombieAt({ id: 1 })], FRAME, 0);
  assert.equal(glow(), '000000');
});

test('一次畫很多隻的骨架和 three.js 自己算的一致，換很多種姿勢都一樣', async () => {
  const [mesh] = await meshes(1);
  const views = createZombieViews(new THREE.Scene(), [mesh]);
  const { rig } = mesh.parts;
  const row = views.crowds[0].createRow();
  const matrix = new THREE.Matrix4();
  for (const state of ['walk', 'attack', 'stagger', 'idle', 'dying'])
    for (const stateTime of [0.1, 0.4, 0.7]) {
      views.sync([zombieAt({ state, stateTime, x: 2, z: -3, heading: 1.1 })], FRAME, 0);
      views.crowds[0].pose(mesh, row);
      mesh.group.updateMatrixWorld(true);
      const inverse = mesh.group.matrixWorld.clone().invert();
      rig.bones.forEach((bone, i) => {
        const [x, y, z] = rig.rests[i];
        matrix.copy(inverse).multiply(bone.matrixWorld).multiply(new THREE.Matrix4().makeTranslation(-x, -y, -z)).transpose();
        for (let n = 0; n < 12; n++) assert.ok(Math.abs(matrix.elements[n] - row[i * 12 + n]) < 1e-4, `${state} ${bone.name}`);
      });
    }
});

test('戰鬥中重新預熱：場上的殭屍不變，全部都在場上時也不出錯', async () => {
  const scene = new THREE.Scene();
  const views = createZombieViews(scene, await meshes(3));
  for (const count of [2, 3, 7]) {
    const list = Array.from({ length: count }, (_, id) => zombieAt({ id, model: id % 3 }));
    views.sync(list, FRAME, 0);
    let rendered = 0;
    views.warm(() => rendered++);
    assert.equal(rendered, 1);
    assert.equal(views.drawn, count);
    assert.equal(scene.children.length, 6);
  }
});

test('120 隻：全部畫得出來；看不到的不畫，走進畫面就出現', async () => {
  const views = createZombieViews(new THREE.Scene(), await meshes(3), { sees: ({ x }) => x < 100 });
  const list = Array.from({ length: 120 }, (_, id) => zombieAt({ id, model: id % 3, x: id < 90 ? id : 200 }));
  views.sync(list, FRAME, 0);
  assert.equal(views.drawn, 90);
  for (const zombie of list) zombie.x = 5;
  views.sync(list, FRAME, 0);
  assert.equal(views.drawn, 120);
  views.sync([], FRAME, 0);
  assert.equal(views.drawn, 0);
});

test('死亡：先倒地，化煙時淡出，最後回收；再出現時不透明、站著、沒有閃白', async () => {
  const scene = new THREE.Scene();
  const models = await meshes(1);
  const views = createZombieViews(scene, models);
  const [mesh] = models;
  const head = () => {
    mesh.group.updateMatrixWorld(true);
    return worldPosition(mesh, '頭').y;
  };
  const zombie = zombieAt();
  views.sync([zombie], FRAME, 0);
  const standing = head();
  views.hit(1, Math.PI);
  Object.assign(zombie, { state: 'dying', stateTime: 0, hp: 0 });
  for (let t = 0; t < ZOMBIE.fall; t += FRAME) {
    zombie.stateTime += FRAME;
    views.sync([zombie], FRAME, 0);
    assert.equal(mesh.looks.opacity, 1);
  }
  assert.ok(head() < standing * 0.5);
  zombie.vanishing = ZOMBIE.vanish * 0.5;
  views.sync([zombie], FRAME, 0);
  assert.ok(mesh.looks.opacity > 0.1 && mesh.looks.opacity < 0.9);
  views.sync([], FRAME, 0);
  assert.equal(views.drawn, 0);
  views.sync([zombieAt({ id: 2 })], FRAME, 0);
  assert.equal(views.drawn, 1);
  assert.deepEqual([mesh.looks.opacity, mesh.looks.flash], [1, 0]);
  assert.ok(Math.abs(head() - standing) < 0.1);
});

test('出現時由透明淡入；中彈閃白一下就恢復', async () => {
  const models = await meshes(1);
  const views = createZombieViews(new THREE.Scene(), models);
  const { looks } = models[0];
  views.sync([zombieAt({ state: 'appear', stateTime: 0.05 })], FRAME, 0);
  assert.ok(looks.opacity < 0.3);
  const zombie = zombieAt();
  views.hit(1, 0);
  views.sync([zombie], FRAME, 0);
  assert.ok(looks.flash > 0.4);
  for (let i = 0; i < 12; i++) views.sync([zombie], FRAME, 0);
  assert.equal(looks.flash, 0);
});

test('命中停頓時殭屍的畫面停住，之後追上規則的位置', async () => {
  const models = await meshes(1);
  const views = createZombieViews(new THREE.Scene(), models);
  const zombie = zombieAt();
  const { position } = models[0].group;
  views.sync([zombie], FRAME, 0);
  let lag = 0;
  for (let i = 0; i < 6; i++) {
    zombie.x += 0.1;
    lag += FRAME;
    views.sync([zombie], FRAME, lag);
    assert.equal(position.x, 0);
  }
  let last = 0;
  while (lag > 0) {
    lag = Math.max(0, lag - FRAME);
    zombie.x += 0.1;
    views.sync([zombie], FRAME, lag);
    assert.ok(position.x > last);
    last = position.x;
  }
  assert.ok(Math.abs(position.x - zombie.x) < 1e-9);
});

test('重新開始後沒有任何殭屍，也不留下停頓', async () => {
  const models = await meshes(1);
  const views = createZombieViews(new THREE.Scene(), models);
  views.sync([zombieAt()], FRAME, 0.1);
  views.reset();
  assert.equal(views.drawn, 0);
  views.sync([zombieAt({ id: 9, x: 3 })], FRAME, 0);
  assert.equal(models[0].group.position.x, 3);
});

test('白煙：噴出後散開並消失，同時 30 團也不超過 160 顆', () => {
  const scene = new THREE.Scene();
  const smoke = createSmoke(scene);
  const objects = scene.children.length;
  smoke.puff({ x: 1, y: 0.3, z: 2 }, 1);
  assert.ok(smoke.alive() >= 6);
  for (let i = 0; i < 90; i++) smoke.update(FRAME);
  assert.equal(smoke.alive(), 0);
  for (let i = 0; i < 30; i++) smoke.puff({ x: i, y: 0.3, z: 0 }, 1);
  assert.ok(smoke.alive() <= 160);
  smoke.reset();
  assert.equal(smoke.alive(), 0);
  assert.equal(scene.children.length, objects);
});
