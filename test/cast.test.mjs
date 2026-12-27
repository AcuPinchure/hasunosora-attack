// 施放大招的姿勢，以及殭屍被大招定住的樣子。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { createZombieActor } from '../src/anim/zombie.js';
import { CHARACTER_IDS, POWERS } from '../src/config.js';
import { largestTurn, makeMesh, snapshot } from './fake-mesh.mjs';
import { exposed, heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const skip = !load && '沒有角色檔，先執行 npm run convert';
const playerAt = (over) => ({ x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null, cast: null, air: 0, ...over });
const view = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
const EYES = Array.from({ length: 8 }, (_, i) => view((i * Math.PI) / 4, Math.PI / 6)); // 遊戲的鏡頭看過去，角色可能朝任何方向

// 施放一次，每一格呼叫 each(秒數)
function cast(hero, id, each) {
  const player = playerAt();
  for (let i = 0; i < 40; i++) hero.update(player, FRAME);
  player.cast = { id, time: 0, seconds: POWERS[id].cast };
  for (let t = 0; t < POWERS[id].cast + 0.4; t += FRAME) {
    if (player.cast) {
      player.cast.time = t;
      const [from, to] = POWERS[id].leap ?? [9, 9];
      player.air = t > from && t < to ? (t - from) / (to - from) : 0;
      if (t >= POWERS[id].cast) player.cast = null;
    }
    hero.update(player, FRAME);
    each(t);
  }
}

for (const id of CHARACTER_IDS)
  test(`${id}：施放的動作連續，期間收起武器，結束後拿回來`, async () => {
    const mesh = await makeMesh();
    const hero = createHero(mesh);
    let last = null;
    let most = 0;
    const held = [];
    cast(hero, id, (t) => {
      const now = snapshot(mesh);
      if (last) most = Math.max(most, largestTurn(last, now));
      last = now;
      if (t > 0.1 && t < POWERS[id].cast - 0.05) held.push(hero.guns.R.group.visible);
    });
    assert.ok(most < 0.85, `一格轉了 ${most.toFixed(2)}`);
    assert.ok(held.every((visible) => !visible));
    assert.equal(hero.guns.R.group.visible, true);
  });

describe('真實模型', { concurrency: true }, () => {
  for (const id of CHARACTER_IDS)
    test(`${id}：施放時裙子從遊戲鏡頭都蓋得住，腳不陷進地板`, { skip }, async () => {
      const mesh = await load(id);
      const hero = createHero(mesh);
      hero.update(playerAt(), FRAME);
      const usual = exposed(mesh, EYES); // 站著時；雪菜腰後的蝴蝶結在裙子外面，本來就看得到
      const problems = [];
      let frame = 0;
      cast(hero, id, (t) => {
        if (frame++ % 9) return;
        const share = exposed(mesh, EYES);
        const { low } = heights(mesh);
        if (share > usual + 0.015 || low < -0.05) problems.push(`${t.toFixed(2)}s 露出 ${(share * 100).toFixed(1)}% 最低 ${low.toFixed(3)}`);
      });
      assert.deepEqual(problems, []);
    });
});

test('殭屍：睡著與被捲起時浮在空中，定住時完全不動，醒來後回到地上', async () => {
  const mesh = await makeMesh();
  const actor = createZombieActor(mesh);
  const zombie = { x: 0, z: 0, heading: 0, state: 'walk', stateTime: 1, seed: 0.4, launched: false, hold: null };
  const rootY = () => mesh.bones.get('センター').position.y * mesh.group.scale.x;
  const run = (seconds) => {
    for (let t = 0; t < seconds; t += FRAME) {
      zombie.stateTime += FRAME;
      actor.update(zombie, FRAME);
    }
  };
  actor.bind(zombie);
  run(0.5);
  const ground = rootY();
  const hold = (kind) => Object.assign(zombie, { state: 'held', stateTime: 0, hold: { kind, left: 9 } });
  hold('sleep');
  run(1);
  assert.ok(rootY() > ground + 0.2, `${rootY() - ground}`);
  hold('swirl');
  run(0.6);
  assert.ok(rootY() > ground + 0.08);
  Object.assign(zombie, { state: 'walk', stateTime: 0, hold: null });
  run(0.6);
  assert.ok(Math.abs(rootY() - ground) < 0.04);
  hold('freeze');
  run(0.3);
  const before = snapshot(mesh);
  run(0.5);
  assert.ok(largestTurn(before, snapshot(mesh)) < 1e-6);
});

test('米雅：巨大球棒揮擊時不會陷進地板，時間到換回原本的武器時動作連續', { skip }, async () => {
  const mesh = await load('mia');
  const hero = createHero(mesh);
  const player = playerAt();
  for (let i = 0; i < 30; i++) hero.update(player, FRAME);
  hero.equip('bat', POWERS.mia.big);
  for (let i = 0; i < 30; i++) hero.update(player, FRAME);
  player.swing = { step: 3, time: 0, heading: 0 };
  let lowest = Infinity;
  for (let t = 0; t < 0.8; t += FRAME) {
    player.swing.time = t;
    hero.update(player, FRAME);
    if (hero.cutting) lowest = Math.min(lowest, hero.blade().to.y);
  }
  assert.ok(lowest > 0.12, `最低 ${lowest.toFixed(2)}`);
  player.swing = null;
  const before = snapshot(mesh);
  hero.equip('pistol');
  hero.update(player, FRAME);
  assert.ok(largestTurn(before, snapshot(mesh)) < 0.85);
  assert.ok(hero.guns.L && hero.guns.R);
});

test('米雅：每 0.5 秒連揮巨大球棒，每一次都從收棒接回去，不會瞬間跳過去', { skip }, async () => {
  const mesh = await load('mia');
  const hero = createHero(mesh);
  const player = playerAt();
  hero.equip('bat', POWERS.mia.big);
  for (let i = 0; i < 30; i++) hero.update(player, FRAME);
  const every = 1 / POWERS.mia.bat.rate;
  const first = { usual: 0, joint: 0 };
  let last = snapshot(mesh);
  for (let n = 0; n < 4; n++) {
    player.swing = { step: 3, time: 0, heading: 0 };
    for (let t = 0; t < every; t += FRAME) {
      player.swing.time = t;
      hero.update(player, FRAME);
      const now = snapshot(mesh);
      const turn = largestTurn(last, now);
      if (n > 0 && t < 2 * FRAME) first.joint = Math.max(first.joint, turn);
      else first.usual = Math.max(first.usual, turn);
      last = now;
    }
  }
  assert.ok(first.joint <= first.usual * 1.1, `${first.joint.toFixed(2)} / ${first.usual.toFixed(2)}`);
});
