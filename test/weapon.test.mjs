import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createWeapon } from '../src/sim/weapon.js';

// 每一格的輸入由 input(i) 決定，回傳每一發的手
function run({ fps = 60, seconds, input }) {
  const weapon = createWeapon();
  const shots = [];
  for (let i = 0; i < Math.round(fps * seconds); i++) {
    const hand = weapon.step(1 / fps, { presses: 0, auto: false, ...input(i) });
    if (hand) shots.push(hand);
  }
  return shots;
}

test('按住不連射：一次按下只有一發', () => {
  assert.equal(run({ seconds: 1, input: (i) => ({ presses: i === 0 ? 1 : 0 }) }).length, 1);
});

test('每格都點，每秒 8 發，不受幀率影響', () => {
  for (const fps of [30, 60, 144]) {
    const { length } = run({ fps, seconds: 10, input: () => ({ presses: 1 }) });
    assert.ok(length === 80 || length === 81, `${fps} fps：${length}`);
  }
});

test('觸控連射每秒 6 發，不受幀率影響', () => {
  for (const fps of [30, 60, 144]) {
    const { length } = run({ fps, seconds: 10, input: () => ({ auto: true }) });
    assert.ok(length === 60 || length === 61, `${fps} fps：${length}`);
  }
});

test('間隔內點三下只多打一發', () => {
  assert.equal(run({ seconds: 1, input: (i) => ({ presses: [1, 3][i] ?? 0 }) }).length, 2);
});

test('同一格點兩下會打兩發', () => {
  assert.equal(run({ seconds: 1, input: (i) => ({ presses: i === 0 ? 2 : 0 }) }).length, 2);
});

test('休息很久之後，連點的間隔仍不短於上限', () => {
  const weapon = createWeapon();
  weapon.step(1 / 60, { presses: 1, auto: false });
  for (let i = 0; i < 600; i++) weapon.step(1 / 60, { presses: 0, auto: false });
  assert.ok(weapon.step(1 / 60, { presses: 1, auto: false }));
  let gap = 0;
  do gap++;
  while (!weapon.step(1 / 60, { presses: 1, auto: false }));
  assert.ok(gap / 60 >= 1 / 8 - 1e-9, `${gap} 格`);
});

test('左右手輪流', () => {
  assert.deepEqual(run({ seconds: 0.6, input: () => ({ auto: true }) }).slice(0, 4), ['L', 'R', 'L', 'R']);
});
