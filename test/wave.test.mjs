import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, WAVE, ZOMBIE } from '../src/config.js';
import { createArena } from '../src/sim/arena.js';
import { createWave } from '../src/sim/wave.js';
import { seeded } from './seeded.mjs';

const arena = createArena(ARENA);
const FRAME = 1 / 60;
const away = (at, player) => Math.hypot(at.x - player.x, at.z - player.z);
const places = [{ x: 0, z: 0 }, { x: 14.7, z: 14.7 }, { x: -14, z: 0 }, { x: 6, z: -9 }];

test('開場一次 12 隻，離步夢至少 7 單位、彼此不重疊、都在場內', () => {
  for (const player of places)
    for (let seed = 0; seed < 40; seed++) {
      const born = createWave({ random: seeded(seed) }).step(FRAME, { alive: 0, player, arena });
      assert.equal(born.length, WAVE.first);
      born.forEach((at, i) => {
        assert.ok(away(at, player) >= WAVE.firstDistance);
        assert.deepEqual(arena.confine(at.x, at.z, ZOMBIE.radius), { x: at.x, z: at.z });
        for (const other of born.slice(0, i)) assert.ok(away(at, other) >= 2 * ZOMBIE.radius);
      });
    }
});

test('之後由場邊補：離步夢至少 5 單位、間隔至少 0.25 秒、同時最多 24 隻', () => {
  for (const player of places) {
    const wave = createWave({ random: seeded(7) });
    let alive = wave.step(FRAME, { alive: 0, player, arena }).length;
    let last = 0;
    let most = 0;
    for (let i = 1; i < 60 * 60; i++) {
      const born = wave.step(FRAME, { alive, player, arena });
      assert.ok(born.length <= 1);
      if (born.length) {
        assert.ok(i - last >= WAVE.every / FRAME - 1e-6);
        last = i;
        const [at] = born;
        assert.ok(away(at, player) >= WAVE.distance);
        assert.ok(Math.max(Math.abs(at.x), Math.abs(at.z)) >= arena.half - 1, '在場邊');
        alive++;
      }
      most = Math.max(most, alive);
      if (i % 120 === 0) alive--;
    }
    assert.equal(most, WAVE.most);
  }
});

test('重新開始後又是一次 12 隻', () => {
  const wave = createWave({ random: seeded(3) });
  const go = () => wave.step(FRAME, { alive: 0, player: places[0], arena }).length;
  assert.deepEqual([go(), go()], [12, 0]);
  wave.restart();
  assert.equal(go(), 12);
});
