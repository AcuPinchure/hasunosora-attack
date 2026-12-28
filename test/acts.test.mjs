import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { cheer, down, spawn } from '../src/anim/acts.js';
import { faceMorphs } from '../src/anim/face.js';
import { createHero } from '../src/anim/hero.js';
import { ACTS, CHARACTER_IDS, PLAYER } from '../src/config.js';
import { largestTurn, makeMesh, snapshot } from './fake-mesh.mjs';
import { exposed, heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const LENGTH = { ...ACTS, active: 0.5 };
const playerAt = (over) => ({ x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 0, ...over });

function step(hero, player, dt = FRAME) {
  player.x += player.vx * dt;
  player.z += player.vz * dt;
  player.stateTime += dt;
  hero.update(player, dt);
}

test('每個動作與前後的銜接都連續', async () => {
  const mesh = await makeMesh();
  for (const [name, before] of [['spawn', null], ['down', PLAYER.speed], ['down', 0], ['cheer', PLAYER.speed]]) {
    const hero = createHero(mesh);
    const player = playerAt({ state: before === null ? name : 'active', vx: before ?? 0, aim: 0.9 });
    for (let i = 0; i < 40 && before !== null; i++) step(hero, player);
    let last = null;
    const check = (label) => {
      const now = { turns: snapshot(mesh), y: mesh.bones.get('センター').position.y / 10 };
      if (last) {
        const turn = largestTurn(last.turns, now.turns);
        assert.ok(turn < 0.6, `${label} 骨頭轉了 ${turn.toFixed(2)}`);
        assert.ok(Math.abs(now.y - last.y) < 0.08, `${label} 高度變了 ${(now.y - last.y).toFixed(3)}`);
      }
      last = now;
    };
    if (before !== null) check('');
    for (const state of [name, 'active']) {
      Object.assign(player, { state, stateTime: 0, vx: 0 });
      for (let t = 0; t < LENGTH[state] + 0.2; t += FRAME) {
        step(hero, player);
        check(`${name}→${state} ${t.toFixed(2)}`);
      }
    }
  }
});

test('動作做完後停在最後的姿勢', async () => {
  const { body } = createHero(await makeMesh());
  for (const act of [spawn, down, cheer]) {
    const name = act.name;
    const end = act(ACTS[name], { body, twist: 0 });
    assert.deepEqual({ ...act(ACTS[name] + 5, { body, twist: 0 }), morphs: null }, { ...end, morphs: null }, name);
  }
});

test('倒下後坐在地板上、上身垂下，身體與槍都不陷進地板', { skip: !load && '沒有角色檔' }, async () => {
  const mesh = await load();
  const hero = createHero(mesh);
  const player = playerAt();
  for (let i = 0; i < 20; i++) step(hero, player);
  Object.assign(player, { state: 'down', stateTime: 0 });
  for (let i = 0; i < ACTS.down / FRAME + 30; i++) step(hero, player);
  const { low, high } = heights(mesh);
  assert.ok(low >= -0.045, `最低點 ${low.toFixed(3)}`);
  assert.ok(high <= 0.95, `最高點 ${high.toFixed(3)}`);
  for (const { group } of Object.values(hero.guns)) {
    const { min } = new THREE.Box3().setFromObject(group.children[0], true);
    assert.ok(min.y > -0.02 && min.y < 0.2, `槍的高度 ${min.y.toFixed(3)}`);
  }
});

test('受傷時腳步與瞄準不中斷', async () => {
  const [hero, plain] = [createHero(await makeMesh()), createHero(await makeMesh())];
  const [a, b] = [playerAt({ vx: PLAYER.speed }), playerAt({ vx: PLAYER.speed })];
  for (let i = 0; i < 30; i++) {
    if (i === 20) for (const hand of ['L', 'R']) hero.kick(hand), plain.kick(hand); // 射擊中，雙槍舉著
    step(hero, a);
    step(plain, b);
  }
  hero.hurt();
  const barrel = (at) => new THREE.Vector3(0, 0, 1).applyQuaternion(at.guns.L.group.getWorldQuaternion(new THREE.Quaternion()));
  let leaned = 0;
  let blinked = 0;
  for (let i = 0; i < 30; i++) {
    step(hero, a);
    step(plain, b);
    assert.deepEqual(hero.pose.feet, plain.pose.feet);
    assert.ok(barrel(hero).angleTo(barrel(plain)) < (10 * Math.PI) / 180);
    leaned = Math.max(leaned, plain.pose.bones.上半身[0] - hero.pose.bones.上半身[0]);
    if (!hero.group.children[0].visible) blinked++;
  }
  assert.ok(leaned > 0.15, `${leaned}`);
  assert.ok(blinked > 5);
  assert.equal(hero.group.children[0].visible, true);
});

test('閉眼的表情加總不超過 1，每個表情都在 0..1', () => {
  for (const state of ['spawn', 'active', 'down', 'cheer'])
    for (const hurtTime of [0.1, Infinity])
      for (const firing of [false, true])
        for (let clock = 0; clock < 12; clock += FRAME) {
          const morphs = faceMorphs({ state, stateTime: clock, firing, hurtTime, clock });
          const shut = ['blink', 'happy', 'hau', 'calm', 'cross'].reduce((sum, key) => sum + (morphs[key] ?? 0), 0);
          assert.ok(shut <= 1 + 1e-9, `${state} ${shut}`);
          assert.ok(Object.values(morphs).every((value) => value >= 0 && value <= 1));
        }
  assert.ok(faceMorphs({ state: 'cheer', stateTime: 1, firing: false, hurtTime: Infinity, clock: 1 }).happy > 0.8);
});

test('戰鬥中的表情：倒下 😵、受傷 😣、攻擊 😡，受傷優先於攻擊；其他時候照舊', () => {
  const of = (over) => faceMorphs({ state: 'active', stateTime: 1, firing: false, hurtTime: Infinity, clock: 1, ...over });
  for (const stateTime of [0, 0.5, 5]) {
    const { cross, blink, mouthO } = of({ state: 'down', stateTime, hurtTime: 0.01, firing: true });
    assert.deepEqual([cross, blink], [1, 0]);
    assert.ok(mouthO > 0 && mouthO < 0.6);
  }
  for (const firing of [false, true]) {
    const { hau, mouthA = 0, mouthO = 0, angry = 0 } = of({ firing, hurtTime: 0.1 });
    assert.ok(hau > 0.8);
    assert.deepEqual([mouthA, mouthO, angry], [0, 0, 0]);
  }
  for (let clock = 0; clock < 8; clock += 0.05) {
    const { angry, glare, mouthA, blink } = of({ firing: true, clock });
    assert.equal(angry, 1);
    assert.ok(glare > 0 && mouthA > 0 && mouthA < 0.5 && blink === 0);
  }
  assert.equal(of({}).smile, 0.4);
  assert.equal(of({ hurtTime: 0.41 }).hau ?? 0, 0);
});

// 遊戲鏡頭固定，角色可能朝任何方向，等於由四周以同樣的俯角看
const CAMERA_DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const [yaw, pitch] = [(i * Math.PI) / 4, Math.PI / 6];
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
});

for (const id of CHARACTER_IDS)
for (const state of ['active', 'spawn', 'down', 'cheer'])
  test(`${id} ${state}：裙子從各個方向看都蓋得住，鞋子不陷進地板`, { skip: !load && '沒有角色檔' }, async () => {
    const mesh = await load(id);
    const hero = createHero(mesh);
    hero.update(playerAt(), FRAME);
    const usual = exposed(mesh, CAMERA_DIRECTIONS); // 站著時；雪菜腰後的蝴蝶結在裙子外面，本來就看得到
    const running = state === 'active';
    const player = playerAt(state === 'spawn' ? { state } : { vz: running ? PLAYER.speed : 0 });
    if (state !== 'spawn') for (let i = 0; i < 20; i++) step(hero, player);
    if (!running) Object.assign(player, { state, stateTime: 0 });
    const problems = [];
    for (let i = 1; i <= LENGTH[state] / FRAME; i++) {
      step(hero, player);
      if (i % (id === 'ayumu' ? 6 : 12)) continue;
      const share = exposed(mesh, CAMERA_DIRECTIONS);
      const { low } = heights(mesh);
      if (share > usual + 0.015 || low < -0.045) problems.push(`${(i * FRAME).toFixed(1)}s 露出 ${(share * 100).toFixed(1)}% 最低 ${low.toFixed(3)}`);
    }
    assert.deepEqual(problems, []);
  });
