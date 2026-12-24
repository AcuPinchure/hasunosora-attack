import { test } from 'node:test';
import assert from 'node:assert/strict';
import { measureBody } from '../src/anim/body.js';
import { createHips, ready, scurry } from '../src/anim/locomotion.js';
import { applyPose, rigOf } from '../src/anim/pose.js';
import { createHero } from '../src/anim/hero.js';
import { GAIT, PLAYER } from '../src/config.js';
import { wrap } from '../src/math.js';
import { makeMesh, worldPosition } from './fake-mesh.mjs';

const FRAME = 1 / 120;
const body = measureBody(await makeMesh());
const EIGHT = Array.from({ length: 8 }, (_, i) => wrap((i * Math.PI) / 4 + 0.05));
const velocity = (move, speed = PLAYER.speed) => ({ vx: Math.sin(move) * speed, vz: Math.cos(move) * speed });
const COMBOS = EIGHT.flatMap((move) => EIGHT.map((aim) => ({ move, aim })));

// 跑到穩定之後才開始觀察
function running({ move, aim }) {
  const hips = createHips(aim);
  let step;
  for (let i = 0; i < 120; i++) step = hips.update(FRAME, { aim, ...velocity(move) });
  return { next: () => (step = hips.update(FRAME, { aim, ...velocity(move) })), step };
}

test('等速跑時，著地的腳在地板上不動', () => {
  const sole = -Math.min(...body.sole.map(([y]) => y));
  for (const combo of COMBOS) {
    const { next } = running(combo);
    const [x, z] = [Math.sin(combo.move), Math.cos(combo.move)];
    const planted = { L: null, R: null };
    let contacts = 0;
    for (let i = 0; i < 66; i++) {
      const state = next();
      const { feet } = scurry({ body, ...state });
      const [sin, cos] = [Math.sin(state.hips), Math.cos(state.hips)];
      const travelled = i * FRAME * PLAYER.speed;
      for (const side of ['L', 'R']) {
        const foot = feet[side];
        if (foot.y - sole > 0.001 + Math.abs(foot.pitch) * 0.01) {
          planted[side] = null;
          continue;
        }
        const at = { x: foot.x * cos + foot.z * sin + travelled * x, z: -foot.x * sin + foot.z * cos + travelled * z };
        planted[side] ??= at;
        const drift = Math.hypot(at.x - planted[side].x, at.z - planted[side].z);
        assert.ok(drift < 0.03, `滑動 ${drift.toFixed(3)} ${JSON.stringify(combo)}`);
        contacts++;
      }
    }
    assert.ok(contacts > 15, `著地的格數只有 ${contacts}`);
  }
});

test('腿搆得到腳的目標', async () => {
  const mesh = await makeMesh();
  for (const combo of COMBOS) {
    const { next } = running(combo);
    for (let i = 0; i < 33; i++) {
      const pose = scurry({ body, ...next() });
      applyPose(mesh, pose);
      for (const [side, name] of [['L', '左足首'], ['R', '右足首']]) {
        const { x, y, z } = worldPosition(mesh, name);
        const foot = pose.feet[side];
        const miss = Math.hypot(x - foot.x, y - foot.y, z - foot.z);
        assert.ok(miss < 0.012, `差 ${miss.toFixed(3)} ${JSON.stringify(combo)}`);
      }
    }
  }
});

test('穩定後扭腰不超過 45 度，純側跑時腳往側前方', () => {
  for (const combo of COMBOS) {
    const { step } = running(combo);
    assert.ok(Math.abs(step.twist) <= GAIT.maxTwist + 1e-6, JSON.stringify(combo));
    assert.ok(Math.abs(wrap(step.hips + step.twist - combo.aim)) < 1e-9);
    assert.ok(Math.abs(wrap(step.hips + step.dir - combo.move)) < 1e-9);
  }
  const { step } = running({ move: Math.PI / 2, aim: 0 });
  assert.ok(Math.abs(Math.abs(step.dir) - Math.PI / 4) < 1e-6, `${step.dir}`);
});

test('在前進與倒退的交界來回晃，不會反覆切換', () => {
  const hips = createHips(0);
  let changes = 0;
  let last;
  for (let i = 0; i < 240; i++) {
    const angle = ((90 + 5 * Math.sin(i * 0.3)) * Math.PI) / 180;
    const { backward } = hips.update(FRAME, { aim: 0, ...velocity(angle) });
    if (last !== undefined && backward !== last) changes++;
    last = backward;
  }
  assert.ok(changes <= 1, `切換了 ${changes} 次`);
});

test('倒退跑時骨盆仍朝瞄準的方向', () => {
  const { step } = running({ move: Math.PI, aim: 0 });
  assert.equal(step.backward, true);
  assert.ok(Math.abs(step.hips) < 1e-6);
});

test('瞄準突然反轉時，骨盆每秒最多轉 14 rad，最後會轉到位', () => {
  for (const speed of [0, PLAYER.speed]) {
    const hips = createHips(0);
    let last = hips.update(FRAME, { aim: 0, ...velocity(0, speed) }).hips;
    for (let i = 0; i < 120; i++) {
      const now = hips.update(FRAME, { aim: 3, ...velocity(0, speed) }).hips;
      assert.ok(Math.abs(wrap(now - last)) <= 14 * FRAME + 1e-9);
      last = now;
    }
    assert.ok(Math.abs(wrap(last - 3)) < 0.8);
  }
});

test('站著小幅瞄準時腳不動，超過範圍才轉身', () => {
  const hips = createHips(0);
  assert.equal(hips.update(FRAME, { aim: 0.5, vx: 0, vz: 0 }).hips, 0);
  for (let i = 0; i < 60; i++) hips.update(FRAME, { aim: 0.7, vx: 0, vz: 0 });
  assert.ok(Math.abs(hips.update(FRAME, { aim: 0.7, vx: 0, vz: 0 }).hips - 0.7) < 0.03);
});

test('站姿與跑姿都是有限值，只用到存在的骨頭', async () => {
  const mesh = await makeMesh();
  for (const pose of [ready(1.3, { body, twist: 0.4, phase: 0.2, turning: 1 }), scurry({ body, phase: 0.3, speed: 2, dir: 1, twist: -0.5 })]) {
    for (const [name, turn] of Object.entries(pose.bones)) {
      assert.ok(mesh.bones.has(name), name);
      assert.ok(turn.every(Number.isFinite));
    }
  }
});

test('全速跑時頭髮仍會擺動', async () => {
  const mesh = await makeMesh();
  const hero = createHero(mesh);
  const player = { x: 0, z: 0, vx: 0, vz: PLAYER.speed, aim: 0, state: 'active', stateTime: 1 };
  for (let i = 0; i < 60; i++) {
    player.z += PLAYER.speed * FRAME;
    hero.update(player, FRAME);
  }
  const swing = Math.max(...rigOf(mesh).hair.strands.map((strand) => strand.swing.length()));
  assert.ok(swing > 0.02, `${swing}`);
});

test('起步與停下的每一格，骨頭都不會突然跳動', async () => {
  const { largestTurn, snapshot } = await import('./fake-mesh.mjs');
  const mesh = await makeMesh();
  const hero = createHero(mesh);
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1 };
  let last = null;
  for (let i = 0; i < 180; i++) {
    const target = i > 30 && i < 100 ? PLAYER.speed : 0;
    player.vz += Math.max(-40 / 120, Math.min(40 / 120, target - player.vz));
    player.z += player.vz * FRAME;
    hero.update(player, FRAME);
    const now = snapshot(mesh);
    if (last) assert.ok(largestTurn(last, now) < 0.45, `第 ${i} 格轉了 ${largestTurn(last, now).toFixed(2)}`);
    last = now;
  }
});
