import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { ARENA, CHARACTER_IDS, COLORS, WEAPONS } from '../src/config.js';
import { createEffects, createHitStop } from '../src/render/effects.js';
import { createMarker } from '../src/render/marker.js';
import { createShake } from '../src/render/shake.js';

const FRAME = 1 / 60;
const make = () => {
  const scene = new THREE.Scene();
  return { scene, effects: createEffects({ scene, camera: new THREE.Camera() }) };
};
const muzzle = (hand) => new THREE.Vector3(hand === 'L' ? 0.1 : -0.1, 0.7, 0.5);
const AHEAD = 0.5;
const bulletAt = (travelled, id = 1) => ({ id, x: 0, z: travelled, heading: 0, hand: 'L', travelled, ahead: AHEAD });

test('子彈由槍口出現，前進 1 單位內收到中線', () => {
  const { effects } = make();
  effects.sync([bulletAt(AHEAD + 0.05)], muzzle);
  let [tracer] = effects.tracers();
  assert.ok(Math.abs(tracer.head.x - 0.095) < 0.01, `${tracer.head.x}`);
  assert.ok(tracer.head.z - tracer.length >= AHEAD - 1e-6, '不可畫到槍口後面');
  effects.sync([bulletAt(AHEAD + 1)], muzzle);
  [tracer] = effects.tracers();
  assert.ok(Math.abs(tracer.head.x) < 1e-6);
  effects.sync([bulletAt(AHEAD + 2)], muzzle);
  [tracer] = effects.tracers();
  assert.ok(Math.abs(tracer.length - WEAPONS.pistol.feel.tracer) < 1e-6);
  effects.sync([], muzzle);
  assert.deepEqual(effects.tracers(), []);
});

test('連射 60 秒，場景的物件數量不增加，數值都正常', () => {
  const { scene, effects } = make();
  const count = () => {
    let n = 0;
    scene.traverse(() => n++);
    return n;
  };
  const before = count();
  for (let i = 0; i < 3600; i++) {
    if (i % 8 === 0) {
      effects.shell(muzzle('L'), i);
      effects.spark(muzzle('R'), 1);
    }
    effects.sync([bulletAt(3, i)], muzzle);
    effects.update(FRAME);
  }
  assert.equal(count(), before);
  scene.traverse((object) => object.isInstancedMesh && assert.ok(object.instanceMatrix.array.every(Number.isFinite)));
});

test('特效在 1 秒內全部消失', () => {
  const { effects } = make();
  effects.shell(muzzle('L'), 0);
  effects.spark(muzzle('L'), 1);
  assert.ok(effects.alive() > 0);
  for (let i = 0; i < 60; i++) effects.update(FRAME);
  assert.equal(effects.alive(), 0);
});

test('停頓：lag 先增加再追回 0，不為負；時間的總和不變', () => {
  const stop = createHitStop();
  assert.equal(stop.update(FRAME), FRAME);
  stop.renew(0.06);
  stop.hit(0.05);
  let [total, most] = [0, 0];
  for (let i = 0; i < 20; i++) {
    const paced = stop.update(FRAME);
    assert.ok(paced >= 0 && stop.lag >= 0);
    total += paced;
    most = Math.max(most, stop.lag);
    if (i === 1) assert.ok(total < 1e-9, '一開始完全停住');
    if (i * FRAME > 0.05 + 0.12 + 2 * FRAME) assert.equal(stop.lag, 0);
  }
  assert.ok(Math.abs(most - 0.05) < 0.01);
  assert.ok(Math.abs(total - 20 * FRAME) < 1e-9);
});

test('連續命中很多次，停頓總和不超過這一擊的上限', () => {
  for (const limit of [0.06, 0.12]) {
    const stop = createHitStop();
    stop.renew(limit);
    let most = 0;
    for (let i = 0; i < 30; i++) {
      stop.hit(limit);
      stop.update(FRAME);
      most = Math.max(most, stop.lag);
    }
    assert.ok(most <= limit + 1e-9, `${most}`);
    assert.ok(stop.lag < 1e-9);
  }
});

test('衝擊波與劍的閃光會消失，物件數量不增加', () => {
  const { scene, effects } = make();
  const count = scene.children.length;
  for (let i = 0; i < 30; i++) {
    effects.ring({ x: 0, y: 0, z: 0 }, '#ee879d', 1);
    effects.slash({ x: 0, y: 0.7, z: 0 }, 1);
  }
  assert.ok(effects.alive() > 0);
  for (let i = 0; i < 60; i++) effects.update(FRAME);
  assert.equal(effects.alive(), 0);
  effects.ring({ x: 0, y: 0, z: 0 }, '#ee879d', 1);
  effects.reset();
  assert.equal(effects.alive(), 0);
  assert.equal(scene.children.length, count);
});

test('圓弧顯示熱度與剩餘冷卻，過熱時變色，都為 0 時隱藏', () => {
  const marker = createMarker();
  const player = { x: 0, z: 0, aim: 0, state: 'active' };
  const show = (status) => (marker.update(player, { heat: 0, overheated: false, wait: 0, ...status }), marker.arc);
  assert.equal(show({}).share, 0);
  assert.equal(show({}).visible, false);
  const { color } = show({ heat: 0.5 });
  assert.equal(show({ heat: 0.5 }).share, 0.5);
  assert.notEqual(show({ heat: 0.5, overheated: true }).color, color);
  assert.equal(show({ wait: 0.25 }).share, 0.25);
  assert.equal(show({ wait: 0.25 }).visible, true);
});

test('震動會停下來；設為關時鏡頭完全不動', () => {
  const shake = createShake();
  shake.kick(0.05);
  assert.ok(Math.hypot(...Object.values(shake.update(FRAME))) > 0);
  let at;
  for (let i = 0; i < 20; i++) at = shake.update(FRAME);
  assert.deepEqual(at, { x: 0, y: 0 });
  shake.scale = 0;
  shake.kick(0.05);
  assert.deepEqual(shake.update(FRAME), { x: 0, y: 0 });
});

test('震動、閃光、停頓：霰彈槍 > 步槍 > 雙槍 ≥ 衝鋒槍；長槍的後座力也是霰彈槍最大', () => {
  const [shotgun, rifle, pistol, smg] = ['shotgun', 'rifle', 'pistol', 'smg'].map((id) => WEAPONS[id].feel);
  for (const key of ['shake', 'flash']) assert.ok(shotgun[key] > rifle[key] && rifle[key] > pistol[key] && pistol[key] >= smg[key], key);
  assert.ok(shotgun.stop > rifle.stop && rifle.stop >= pistol.stop && pistol.stop > smg.stop);
  for (const key of ['back', 'rise']) assert.ok(shotgun.recoil[key] > rifle.recoil[key] && rifle.recoil[key] > smg.recoil[key], key);
});

test('霰彈槍的彈丸鋪滿 45 度，飛到 4.5 單位為止，碰到牆就停', () => {
  const { effects, scene } = make();
  const count = scene.children.length;
  const flight = (from, heading) => {
    effects.blast(from, heading);
    const seen = [];
    for (let i = 0; i < 60; i++) {
      effects.update(FRAME / 2);
      seen.push(...effects.pellets().map(({ head }) => ({ x: head.x, z: head.z, far: Math.hypot(head.x - from.x, head.z - from.z), angle: Math.atan2(head.x - from.x, head.z - from.z) })));
    }
    assert.deepEqual(effects.pellets(), []);
    return seen;
  };
  const open = flight({ x: 0, y: 0.7, z: 0 }, 0);
  const angles = open.map(({ angle }) => (angle * 180) / Math.PI);
  assert.ok(Math.min(...angles) < -19 && Math.min(...angles) >= -22.5 - 1e-6, `${Math.min(...angles)}`);
  assert.ok(Math.max(...angles) > 19 && Math.max(...angles) <= 22.5 + 1e-6, `${Math.max(...angles)}`);
  const farthest = Math.max(...open.map(({ far }) => far));
  assert.ok(farthest > 4.3 && farthest <= 4.5 + 1e-6, `${farthest}`);
  const half = ARENA.size / 2;
  const walled = flight({ x: 0, y: 0.7, z: half - 2 }, 0);
  assert.ok(Math.max(...walled.map(({ z }) => z)) <= half + 1e-6);
  assert.equal(scene.children.length, count);
});

test('命中停頓時，霰彈槍的彈丸照樣飛出去', () => {
  const { effects } = make();
  effects.blast({ x: 0, y: 0.7, z: 0 }, 0);
  const far = () => Math.max(...effects.pellets().map(({ head }) => head.z));
  const before = far();
  effects.update(0, FRAME);
  assert.ok(far() > before + 0.3);
});

test('衝鋒槍每秒 10 發持續 5 秒：特效物件不增加，停火 1 秒內全部消失', () => {
  const { effects, scene } = make();
  const count = scene.children.length;
  for (let i = 0; i < 300; i++) {
    if (i % 6 === 0) {
      effects.shell(muzzle('R'), 0, WEAPONS.smg.feel.shell);
      effects.spark(muzzle('R'), 1);
    }
    effects.update(FRAME);
  }
  assert.equal(scene.children.length, count);
  for (let i = 0; i < 60; i++) effects.update(FRAME);
  assert.equal(effects.alive(), 0);
});

test('子彈：白色的芯外面包著加深的代表色，換角色時跟著換，霰彈也一樣', () => {
  const { scene, effects } = make();
  const drawn = () => scene.children.filter(({ isInstancedMesh, material }) => isInstancedMesh && material.toneMapped === false && material.depthTest).map(({ geometry }) => geometry);
  for (const id of CHARACTER_IDS) {
    effects.setColor(COLORS[id]);
    const [tracer, pellet] = drawn();
    assert.equal(tracer, pellet);
    const { array } = tracer.attributes.color;
    const shell = new THREE.Color().fromArray(array, 0);
    assert.ok(shell.getHSL({}).l <= 0.451 && shell.getHSL({}).l <= new THREE.Color(COLORS[id]).getHSL({}).l + 1e-3, id);
    assert.deepEqual([...array.slice(-3)], [1, 1, 1]);
  }
});
