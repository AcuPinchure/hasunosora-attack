import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { FEEL, WEAPON } from '../src/config.js';
import { createEffects, createHitStop } from '../src/render/effects.js';
import { createShake } from '../src/render/shake.js';
import { createTargetView } from '../src/render/target.js';

const FRAME = 1 / 60;
const make = () => {
  const scene = new THREE.Scene();
  return { scene, effects: createEffects({ scene, camera: new THREE.Camera() }) };
};
const muzzle = (hand) => new THREE.Vector3(hand === 'L' ? 0.1 : -0.1, 0.7, 0.5);
const bulletAt = (travelled, id = 1) => ({ id, x: 0, z: travelled, heading: 0, hand: 'L', travelled });

test('子彈由槍口出現，前進 1 單位內收到中線', () => {
  const { effects } = make();
  effects.sync([bulletAt(WEAPON.muzzleAhead + 0.05)], muzzle);
  let [tracer] = effects.tracers();
  assert.ok(Math.abs(tracer.head.x - 0.095) < 0.01, `${tracer.head.x}`);
  assert.ok(tracer.head.z - tracer.length >= WEAPON.muzzleAhead - 1e-6, '不可畫到槍口後面');
  effects.sync([bulletAt(WEAPON.muzzleAhead + 1)], muzzle);
  [tracer] = effects.tracers();
  assert.ok(Math.abs(tracer.head.x) < 1e-6);
  assert.ok(Math.abs(tracer.length - FEEL.tracer) < 1e-6);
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

test('命中停頓：凍結期間回傳 0，之後恢復，總共只少 0.04 秒', () => {
  const stop = createHitStop();
  assert.equal(stop.take(FRAME), FRAME);
  stop.hit();
  let total = 0;
  for (let i = 0; i < 6; i++) total += stop.take(FRAME);
  assert.ok(Math.abs(total - (6 * FRAME - FEEL.hitStop)) < 1e-9);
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

test('靶子中彈時往子彈的方向晃，倒下後平躺，立起後回到直立', () => {
  const target = { x: 1, z: 2, r: 0.42, state: 'up', stateTime: 5 };
  const view = createTargetView(target);
  const tilt = () => new THREE.Vector3(0, 1, 0).applyQuaternion(view.hinge.quaternion);
  const run = (frames) => {
    for (let i = 0; i < frames; i++) {
      target.stateTime += FRAME; // 平常由規則推進
      view.update(FRAME);
    }
  };
  view.hit(Math.PI / 2);
  run(3);
  assert.ok(tilt().x > 0.02 && Math.abs(tilt().z) < 1e-6);
  Object.assign(target, { state: 'down', stateTime: 0 });
  run(30);
  assert.ok(tilt().x > 0.95, `${tilt().x}`);
  Object.assign(target, { state: 'up', stateTime: 0 });
  run(90);
  assert.ok(tilt().y > 0.999);
});

test('不論從哪個方向擊倒，靶子都平躺在地板上，不會陷進去', () => {
  for (let i = 0; i < 16; i++) {
    const target = { x: 0, z: 0, r: 0.42, state: 'up', stateTime: 5 };
    const view = createTargetView(target);
    view.hit((i * Math.PI) / 8);
    Object.assign(target, { state: 'down', stateTime: 0 });
    for (let n = 0; n < 60; n++) {
      target.stateTime += FRAME;
      view.update(FRAME);
    }
    view.group.updateMatrixWorld(true);
    const { min } = new THREE.Box3().setFromObject(view.hinge, true);
    assert.ok(min.y > -0.03, `方向 ${i}：最低點 ${min.y.toFixed(2)}`);
  }
});
