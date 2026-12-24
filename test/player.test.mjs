import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MAX_FRAME, MAX_STEP } from '../src/config.js';
import { createArena } from '../src/sim/arena.js';
import { keysToWorld } from '../src/sim/iso.js';
import { createPlayer, movePlayer, splitFrame } from '../src/sim/player.js';

const open = createArena({ size: 1000, blocks: [] });
const start = (x = 0, z = 0) => createPlayer({ x, z, heading: 0 });
const speedOf = ({ vx, vz }) => Math.hypot(vx, vz);
function walk(player, move, seconds, arena = open) {
  for (let t = 0; t < seconds - 1e-9; t += 0.01) movePlayer(player, move, 0.01, arena);
}

test('0.1 秒到全速，放開 0.1 秒停下', () => {
  const player = start();
  walk(player, { x: 1, z: 0 }, 0.1);
  assert.ok(Math.abs(speedOf(player) - 4) < 0.01);
  walk(player, { x: 0, z: 0 }, 0.1);
  assert.ok(speedOf(player) < 1e-9);
});

test('八個方向速度相同', () => {
  const distances = [];
  for (const right of [-1, 0, 1])
    for (const up of [-1, 0, 1]) {
      if (!right && !up) continue;
      const player = start();
      walk(player, keysToWorld(right, up), 1);
      distances.push(Math.hypot(player.x, player.z));
    }
  assert.ok(Math.max(...distances) - Math.min(...distances) < 1e-6);
});

test('斜向撞牆會沿牆滑動，不會卡住或穿過', () => {
  const arena = createArena({ size: 10, blocks: [] });
  const player = start(4, 0);
  walk(player, { x: Math.SQRT1_2, z: Math.SQRT1_2 }, 1, arena);
  assert.ok(Math.abs(player.x - 4.7) < 1e-9);
  assert.ok(player.z > 2.5, `沿牆只走了 ${player.z}`);
  assert.ok(Math.abs(player.vx) < 1e-9);
});

test('撞到靶子會繞開，任何時刻都不重疊', () => {
  const block = { x: 0, z: 3, r: 0.42 };
  const arena = createArena({ size: 30, blocks: [block] });
  for (const x of [0, 0.05, -0.3, 0.6]) {
    const player = start(x, 0);
    for (let i = 0; i < 200; i++) {
      movePlayer(player, { x: 0, z: 1 }, 0.01, arena);
      assert.ok(Math.hypot(player.x - block.x, player.z - block.z) >= 0.72 - 1e-6);
    }
    if (Math.abs(x) >= 0.05) assert.ok(player.z > 3.5, `x=${x} 卡住了`);
  }
});

test('卡頓很久的一格只補算 MAX_FRAME，且切成小步', () => {
  const steps = splitFrame(5);
  assert.ok(Math.abs(steps.reduce((a, b) => a + b, 0) - MAX_FRAME) < 1e-9);
  assert.ok(steps.every((dt) => dt <= MAX_STEP + 1e-12));
  assert.deepEqual(splitFrame(0), []);
  assert.deepEqual(splitFrame(-1), []);
  assert.deepEqual(splitFrame(0.007), [0.007]);
});
