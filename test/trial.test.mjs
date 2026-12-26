import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PLAYER, WAVE, ZOMBIE } from '../src/config.js';
import { createGame } from '../src/sim/game.js';
import { LAST_STAGE, stageOf } from '../src/sim/trial.js';
import { seeded } from './seeded.mjs';

const FRAME = 1 / 60;
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);
const still = { move: { x: 0, z: 0 }, aim: 0, presses: 0, held: false, auto: false };

test('第一階和原本的測試場一樣；每 100 隻升一階，一次比一次難', () => {
  assert.deepEqual(stageOf(0), { stage: 1, speed: ZOMBIE.speed, every: WAVE.every, most: WAVE.most });
  assert.deepEqual([99, 100, 199, 200].map((done) => stageOf(done).stage), [1, 2, 2, 3]);
  for (let done = 100; done <= 1000; done += 100) {
    const [before, after] = [stageOf(done - 100), stageOf(done)];
    assert.ok(after.speed > before.speed && after.every < before.every && after.most > before.most, `${done}`);
  }
});

test('上限：速度為玩家的 1.5 倍，出現的快慢與同時的數量為原本的 500%，之後不再增加', () => {
  for (const done of [1000, 1100, 99999]) {
    const { stage, speed, every, most } = stageOf(done);
    assert.equal(stage, LAST_STAGE);
    near(speed, PLAYER.speed * 1.5);
    near(WAVE.every / every, 5);
    assert.equal(most, WAVE.most * 5);
  }
});

test('打倒第 100 隻時升階一次，沒有過關', () => {
  const game = createGame({ weapon: 'rifle', random: seeded(4) });
  const events = [];
  for (let t = 0; t < 200 && game.progress.done < 101; t += FRAME) {
    game.player.hp = PLAYER.hp;
    const [target] = game.zombies.filter(({ hp }) => hp > 0).sort((a, b) => Math.hypot(a.x - game.player.x, a.z - game.player.z) - Math.hypot(b.x - game.player.x, b.z - game.player.z));
    events.push(...game.step(FRAME, { ...still, aim: target ? headingTo(game.player, target) : 0, held: true, auto: true }));
  }
  assert.deepEqual(events.filter(({ type }) => type === 'stage'), [{ type: 'stage', stage: 2 }]);
  assert.equal(events.some(({ type }) => type === 'clear'), false);
  assert.deepEqual([game.progress.stage, game.cleared], [2, false]);
});

test('最後一階：很快補到 120 隻且不再多，走得比玩家快 1.5 倍，血量不變，都在場內', () => {
  const game = createGame({ random: seeded(9) });
  game.skipTo(1000);
  let fastest = 0;
  for (let t = 0; t < 9; t += FRAME) {
    game.player.hp = PLAYER.hp;
    const before = new Map(game.zombies.map(({ id, x, z }) => [id, { x, z }]));
    game.step(FRAME, still);
    for (const { id, x, z, state } of game.zombies) {
      const from = before.get(id);
      if (from && state === 'walk' && t < 2) fastest = Math.max(fastest, Math.hypot(x - from.x, z - from.z) / FRAME);
      assert.ok(Math.abs(x) <= 15 && Math.abs(z) <= 15);
    }
    assert.ok(game.zombies.length <= 120);
  }
  assert.equal(game.zombies.length, 120);
  assert.ok(game.zombies.every(({ hp }) => hp === ZOMBIE.hp));
  assert.ok(fastest > 4.4, `${fastest}`);
  // 擠在一起時也大致不重疊
  let deep = 0;
  game.zombies.forEach((a, i) => game.zombies.slice(i + 1).forEach((b) => (deep = Math.max(deep, 2 * ZOMBIE.radius - Math.hypot(a.x - b.x, a.z - b.z)))));
  assert.ok(deep < 0.25, `重疊 ${deep}`);
});
