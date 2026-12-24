import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { TOUCH } from '../src/config.js';
import { createSticks } from '../src/input/sticks.js';

let s;
beforeEach(() => (s = createSticks(TOUCH)));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ≠ ${b}`);

test('輕點在放開時打一發', () => {
  s.down(1, 'aim', 500, 300);
  assert.equal(s.sample().presses, 0);
  s.up(1);
  const { presses, aim } = s.sample();
  assert.deepEqual([presses, aim], [1, null]);
  assert.equal(s.sample().presses, 0);
});

test('拖出死區立刻連射，畫面方向與手指一致', () => {
  s.down(1, 'aim', 500, 300);
  s.move(1, 500 + TOUCH.radius * TOUCH.deadZone - 1, 300);
  assert.equal(s.sample().auto, false);
  s.move(1, 520, 300);
  const { auto, aim } = s.sample();
  assert.equal(auto, true);
  near(aim, (3 * Math.PI) / 4); // 畫面右方
  s.move(1, 500, 340); // 畫面下方，朝向鏡頭
  near(s.sample().aim, Math.PI / 4);
});

test('拖曳後放開不會多打一發', () => {
  s.down(1, 'aim', 500, 300);
  s.move(1, 540, 300);
  assert.equal(s.sample().presses, 1); // 拖出死區就是第一發，之後靠連射
  s.move(1, 545, 300);
  assert.equal(s.sample().presses, 0);
  s.up(1);
  const { presses, auto, aim } = s.sample();
  assert.deepEqual([presses, auto, aim], [0, false, null]);
});

test('一格之內按下、甩動、放開，仍朝甩動的方向打一發', () => {
  s.down(1, 'aim', 500, 300);
  s.move(1, 540, 300);
  s.up(1);
  const { presses, auto, aim } = s.sample();
  assert.deepEqual([presses, auto], [1, false]);
  near(aim, (3 * Math.PI) / 4);
  assert.equal(s.sample().aim, null);
});

test('拖回死區內停止連射，這時放開也不算輕點', () => {
  s.down(1, 'aim', 500, 300);
  s.move(1, 540, 300);
  s.move(1, 502, 300);
  assert.equal(s.sample().auto, false);
  s.up(1);
  assert.equal(s.sample().presses, 0);
});

test('系統中斷後停止連射，也不打出一發', () => {
  s.down(1, 'aim', 500, 300);
  s.cancel(1);
  assert.equal(s.sample().presses, 0);
  s.down(2, 'aim', 500, 300);
  s.move(2, 540, 300);
  s.cancel(2);
  assert.equal(s.sample().auto, false);
});

test('同側第二根手指不影響第一根', () => {
  s.down(1, 'aim', 500, 300);
  s.move(1, 540, 300);
  s.sample();
  s.down(2, 'aim', 600, 100);
  s.move(2, 600, 200);
  s.up(2);
  const { auto, aim, presses } = s.sample();
  assert.deepEqual([auto, presses], [true, 0]);
  near(aim, (3 * Math.PI) / 4);
});

test('兩側可同時操作；手指超出半徑仍有效', () => {
  s.down(1, 'move', 100, 300);
  s.down(2, 'aim', 500, 300);
  s.move(1, 100, 0);
  s.move(2, 900, 300);
  const { move, auto } = s.sample();
  near(move.x, -Math.SQRT1_2);
  near(move.z, -Math.SQRT1_2);
  assert.equal(auto, true);
  const { x, y, baseX, baseY } = s.view.move;
  near(Math.hypot(x - baseX, y - baseY), TOUCH.radius); // 畫面上的搖桿頭留在圈內
});

test('推多推少，移動方向都是單位長度', () => {
  s.down(1, 'move', 100, 300);
  assert.deepEqual(s.sample().move, { x: 0, z: 0 });
  for (const [dx, dy] of [[13, 0], [56, 0], [30, -30], [-200, 90]]) {
    s.move(1, 100 + dx, 300 + dy);
    const { move } = s.sample();
    near(Math.hypot(move.x, move.z), 1);
  }
});

test('reset 後兩側都放開，還沒處理的輕點也不算', () => {
  s.down(1, 'aim', 500, 300);
  s.up(1);
  s.down(2, 'move', 100, 300);
  s.reset();
  const { move, presses } = s.sample();
  assert.deepEqual([move, presses, s.view.move], [{ x: 0, z: 0 }, 0, null]);
});
