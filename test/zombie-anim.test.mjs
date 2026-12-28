import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { zombieMorphs } from '../src/anim/face.js';
import { createZombieActor } from '../src/anim/zombie.js';
import { ZOMBIE } from '../src/config.js';
import { HASU } from '../tools/convert.mjs';
import { largestTurn, makeMesh, snapshot, worldPosition } from './fake-mesh.mjs';
import { exposed, heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const skip = !load && '沒有角色檔';
const zombieAt = (over) => ({ id: 1, seed: 0.3, x: 0, z: 0, heading: 0, hp: 100, state: 'walk', stateTime: 0, launched: false, vanishing: null, ...over });
// 每種演出：[狀態, 長度, 其他]
const ACTIONS = {
  walk: ['walk', 1.5], idle: ['idle', 1], attack: ['attack', ZOMBIE.claw], stagger: ['stagger', ZOMBIE.stagger],
  dying: ['dying', ZOMBIE.fall + ZOMBIE.vanish], launched: ['dying', ZOMBIE.fall + ZOMBIE.flight + ZOMBIE.vanish, { launched: true }],
};

function move(actor, zombie, dt = FRAME) {
  zombie.stateTime += dt;
  if (zombie.state === 'walk') {
    zombie.x += Math.sin(zombie.heading) * ZOMBIE.speed * dt;
    zombie.z += Math.cos(zombie.heading) * ZOMBIE.speed * dt;
  }
  actor.update(zombie, dt);
}
function begin(mesh, name, over) {
  const actor = createZombieActor(mesh);
  const zombie = zombieAt(over);
  actor.bind(zombie);
  for (let i = 0; i < 30; i++) move(actor, zombie);
  const [state, seconds, more] = ACTIONS[name];
  if (state === 'stagger' || state === 'dying') actor.hit(zombie.heading + Math.PI);
  Object.assign(zombie, { state, stateTime: 0, ...more });
  return { actor, zombie, seconds };
}

const DIRECTIONS = Array.from({ length: 8 }, (_, i) => {
  const [yaw, pitch] = [(i * Math.PI) / 4, Math.PI / 6];
  return new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
});

for (const { id } of HASU) {
  test(`${id}：走路、攻擊、受擊、倒地、打飛，裙子從遊戲鏡頭都蓋得住`, { skip }, async () => {
    const mesh = await load(id);
    const problems = [];
    for (const name of Object.keys(ACTIONS)) {
      const { actor, zombie, seconds } = begin(mesh, name);
      for (let i = 1; i <= seconds / FRAME; i++) {
        move(actor, zombie);
        if (i % 5) continue;
        const share = exposed(mesh, DIRECTIONS);
        if (share > 0.015) problems.push(`${name} ${(i * FRAME).toFixed(2)}s 露出 ${(share * 100).toFixed(1)}%`);
      }
    }
    assert.deepEqual(problems, []);
  });

  test(`${id}：倒地後身體貼地，不陷進地板也不浮空`, { skip }, async () => {
    const mesh = await load(id);
    for (const name of ['dying', 'launched']) {
      const { actor, zombie, seconds } = begin(mesh, name);
      for (let t = 0; t < seconds - ZOMBIE.vanish; t += FRAME) move(actor, zombie);
      const parts = {};
      const { low, high } = heights(mesh, (bone, { y }) => {
        const part = /上半身|下半身/.test(bone) ? 'body' : /足首/.test(bone) ? 'feet' : null;
        if (part) parts[part] = Math.min(parts[part] ?? Infinity, y);
      });
      assert.ok(low > -0.1 && low < 0.04, `${name} 最低 ${low.toFixed(3)}`);
      assert.ok(high < 0.85, `${name} 最高 ${high.toFixed(3)}`);
      assert.ok(parts.body < 0.14, `${name} 身體離地 ${parts.body.toFixed(3)}`);
      assert.ok(parts.feet < 0.14, `${name} 腳離地 ${parts.feet.toFixed(3)}`);
    }
  });
}

test('走路時雙手前伸、著地的腳不滑動', async () => {
  const mesh = await makeMesh();
  const { actor, zombie } = begin(mesh, 'walk');
  let last = null;
  let planted = 0;
  for (let i = 0; i < 120; i++) {
    move(actor, zombie);
    actor.group.updateMatrixWorld(true);
    for (const side of ['左', '右']) {
      const [hand, shoulder] = [worldPosition(mesh, `${side}手首`), worldPosition(mesh, `${side}腕`)];
      assert.ok(hand.z - shoulder.z > 0.1, `${side}手往前 ${(hand.z - shoulder.z).toFixed(3)}`);
    }
    const feet = ['左足首', '右足首'].map((name) => worldPosition(mesh, name));
    // 任何時刻都有一隻腳踩在原地
    if (last && Math.min(...feet.map((at, n) => Math.hypot(at.x - last[n].x, at.z - last[n].z))) < 0.004) planted++;
    last = feet;
  }
  assert.ok(planted > 110, `${planted}`);
});

test('不同 seed 的節奏、歪頭與手的高度不同', async () => {
  const looks = [];
  for (const seed of [0.1, 0.5, 0.9]) {
    const mesh = await makeMesh();
    const { actor, zombie } = begin(mesh, 'walk', { seed });
    for (let i = 0; i < 40; i++) move(actor, zombie);
    actor.group.updateMatrixWorld(true);
    looks.push([mesh.bones.get('頭').rotation.z, worldPosition(mesh, '左手首').y, actor.phase]);
  }
  // 某一瞬間可能有一項剛好相近，但任兩隻至少有兩項明顯不同
  for (const [a, b] of [[0, 1], [1, 2], [0, 2]]) {
    const differ = [0.03, 0.01, 0.05].filter((least, k) => Math.abs(looks[a][k] - looks[b][k]) > least);
    assert.ok(differ.length >= 2, `${looks[a]} | ${looks[b]}`);
  }
});

test('攻擊的手在 0.5 秒時伸到最前', async () => {
  const mesh = await makeMesh();
  const { actor, zombie, seconds } = begin(mesh, 'attack');
  const reach = [];
  for (let t = FRAME; t < seconds; t += FRAME) {
    move(actor, zombie);
    actor.group.updateMatrixWorld(true);
    reach.push([t, (worldPosition(mesh, '左手首').z + worldPosition(mesh, '右手首').z) / 2 - zombie.z]);
  }
  const most = Math.max(...reach.map(([, z]) => z));
  const [at] = reach.find(([, z]) => z > most - 0.01);
  assert.ok(Math.abs(at - ZOMBIE.windup) < 0.06, `${at.toFixed(2)}`);
  // 先舉起來才抓下去，看得出要攻擊了
  assert.ok(reach.find(([t]) => t > 0.25)[1] < most - 0.1);
});

test('狀態切換時骨頭不突然跳動', async () => {
  const mesh = await makeMesh();
  const actor = createZombieActor(mesh);
  const zombie = zombieAt();
  actor.bind(zombie);
  let last = null;
  const steps = [['appear', 0.4], ['walk', 0.7], ['attack', 0.4], ['stagger', 0.1], ['stagger', 0.15], ['walk', 0.3], ['attack', 0.85], ['walk', 0.2], ['idle', 0.5], ['walk', 0.3], ['stagger', 0.05], ['dying', 0.9]];
  for (const [state, seconds] of steps) {
    Object.assign(zombie, { state, stateTime: 0 });
    if (state === 'stagger') actor.hit(Math.PI);
    for (let t = 0; t < seconds; t += FRAME) {
      move(actor, zombie);
      const now = snapshot(mesh);
      if (last) assert.ok(largestTurn(last, now) < 0.6, `${state} ${t.toFixed(2)} 轉了 ${largestTurn(last, now).toFixed(2)}`);
      last = now;
    }
  }
});

test('受擊往受力的方向仰，綁定新的殭屍後不殘留', async () => {
  const mesh = await makeMesh();
  const lean = (heading) => {
    const { actor, zombie } = begin(mesh, 'stagger');
    actor.hit(heading);
    for (let t = 0; t < 0.08; t += FRAME) move(actor, zombie);
    actor.group.updateMatrixWorld(true);
    return worldPosition(mesh, '頭').sub(worldPosition(mesh, 'センター'));
  };
  assert.ok(lean(0).z > lean(Math.PI).z + 0.05); // 從背後打中往前倒
  assert.ok(lean(Math.PI / 2).x > lean(-Math.PI / 2).x + 0.05);

  const { actor, zombie } = begin(mesh, 'dying');
  for (let i = 0; i < 60; i++) move(actor, zombie);
  actor.bind(zombieAt({ state: 'appear', x: 5 }));
  actor.update(zombieAt({ state: 'appear', x: 5 }), FRAME);
  actor.group.updateMatrixWorld(true);
  assert.ok(worldPosition(mesh, '頭').y > 0.6);
  assert.ok(Math.abs(worldPosition(mesh, 'センター').x - 5) < 0.2);
});

test('表情：攻擊張嘴、中彈驚訝、死亡閉眼；加總不超過 1', () => {
  const face = (state, stateTime, clock = 1) => zombieMorphs({ state, stateTime, clock, seed: 0.4 });
  assert.ok(face('attack', 0.45).mouthA > 0.6);
  assert.ok(face('stagger', 0.08).surprised > 0.5);
  assert.equal(face('dying', 0.5).blink, 1);
  let blinked = false;
  for (const state of ['appear', 'walk', 'idle', 'attack', 'stagger', 'dying'])
    for (let clock = 0; clock < 12; clock += FRAME) {
      const morphs = face(state, clock % 1, clock);
      assert.ok(Object.values(morphs).every((value) => value >= 0 && value <= 1));
      assert.ok((morphs.blink ?? 0) + (morphs.surprised ?? 0) <= 1 + 1e-9);
      if (state === 'walk' && morphs.blink > 0.9) blinked = true;
    }
  assert.ok(blinked);
});

test('擠在人群中忽快忽慢時，頭與手不會抖動', async () => {
  const mesh = await makeMesh();
  const actor = createZombieActor(mesh);
  const zombie = zombieAt({ seed: 0.9 });
  actor.bind(zombie);
  let before = null;
  let worst = 0;
  for (let i = 0; i < 60 * 30; i++) {
    const speed = 3 + 1.5 * Math.sin(i / 5); // 被同伴推擠，速度一直在變
    zombie.stateTime += FRAME;
    zombie.z += speed * FRAME;
    actor.update(zombie, FRAME);
    const now = ['頭', '上半身', '左腕', '右腕'].map((name) => mesh.bones.get(name).quaternion.clone());
    if (before && i > 60) worst = Math.max(worst, ...now.map((turn, k) => turn.angleTo(before[k])));
    before = now;
  }
  assert.ok(worst < (3 * Math.PI) / 180, `一格最多轉了 ${((worst * 180) / Math.PI).toFixed(1)} 度`);
});
