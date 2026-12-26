import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA, WEAPON } from '../src/config.js';
import { createDesktop } from '../src/input/desktop.js';
import { keysToWorld, projectToView } from '../src/sim/iso.js';

const view = { width: 13, height: CAMERA.viewHeight, center: { x: 0, y: CAMERA.lookY, z: 0 } };
const player = { x: 0, z: 0, aim: 0 };
const ctx = { view, player };
const over = (x, z) => projectToView({ x, y: WEAPON.muzzleHeight, z }, view);
const same = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-9, JSON.stringify(a));

test('用按鍵位置判斷，開著輸入法也能移動', () => {
  const d = createDesktop();
  assert.equal(d.key('KeyW', true, false), true);
  same(d.sample(ctx).move, keysToWorld(0, 1));
  assert.equal(d.key('KeyQ', true, false), false); // 不是遊戲按鍵
});

test('按住空白鍵只算一次', () => {
  const d = createDesktop();
  d.key('Space', true, false);
  d.key('Space', true, true);
  assert.equal(d.sample(ctx).presses, 1);
  assert.equal(d.sample(ctx).presses, 0);
  assert.equal(d.sample(ctx).auto, false);
});

test('held：滑鼠或空白鍵按著時為 true，全部放開或 reset 才為 false', () => {
  const d = createDesktop();
  const held = () => d.sample(ctx).held;
  assert.equal(held(), false);
  d.press();
  d.key('Space', true, false);
  assert.equal(held(), true);
  d.release();
  assert.equal(held(), true);
  d.key('Space', false, false);
  assert.equal(held(), false);
  d.press();
  d.reset();
  assert.equal(held(), false);
  d.key('Space', true, false);
  d.key('MetaLeft', true, false);
  assert.equal(held(), false);
});

test('同一格內點兩下都記得', () => {
  const d = createDesktop();
  d.press();
  d.press();
  assert.equal(d.sample(ctx).presses, 2);
});

test('A 與 D 同時按互相抵銷，放開其一立刻生效', () => {
  const d = createDesktop();
  d.key('KeyA', true, false);
  d.key('KeyD', true, false);
  same(d.sample(ctx).move, { x: 0, z: 0 });
  d.key('KeyA', false, false);
  same(d.sample(ctx).move, keysToWorld(1, 0));
});

test('reset 之後，之前按住的鍵與還沒處理的點擊都不再有作用', () => {
  const d = createDesktop();
  d.key('KeyW', true, false);
  d.press();
  d.reset();
  const { move, presses } = d.sample(ctx);
  same(move, { x: 0, z: 0 });
  assert.equal(presses, 0);
  d.key('KeyW', true, true); // 一直按著不放，系統還在送重複的按鍵
  same(d.sample(ctx).move, { x: 0, z: 0 });
});

test('按下 Cmd 時放開所有移動鍵：macOS 之後不會再通知放開', () => {
  const d = createDesktop();
  d.key('KeyW', true, false);
  assert.equal(d.key('MetaLeft', true, false), false);
  same(d.sample(ctx).move, { x: 0, z: 0 });
  d.key('KeyD', true, false); // 按著 Cmd 的期間又按下
  d.key('MetaLeft', false, false);
  same(d.sample(ctx).move, { x: 0, z: 0 });
});

test('滑鼠不動、角色移動時，瞄準方向會跟著更新', () => {
  const d = createDesktop();
  d.pointer(over(0, 3));
  assert.ok(Math.abs(d.sample(ctx).aim) < 1e-9);
  const { aim } = d.sample({ view, player: { x: -3, z: 0, aim: 0 } });
  assert.ok(Math.abs(aim - Math.PI / 4) < 1e-9);
});

test('滑鼠疊在角色身上或還沒動過時，沿用原本的方向', () => {
  const d = createDesktop();
  assert.equal(d.sample({ view, player: { x: 0, z: 0, aim: 1.2 } }).aim, 1.2);
  d.pointer(over(3, 0));
  d.sample(ctx);
  d.pointer(over(0.1, 0));
  assert.ok(Math.abs(d.sample(ctx).aim - Math.PI / 2) < 1e-9);
});

test('E 發動大招：按一次只算一次，reset 之後不留', () => {
  const desktop = createDesktop();
  const sample = () => desktop.sample({ view: { width: 13, height: 7.4, center: { x: 0, y: 0.5, z: 0 } }, player: { x: 0, z: 0, aim: 0 } }).power;
  assert.equal(sample(), false);
  assert.equal(desktop.key('KeyE', true, false), true);
  desktop.key('KeyE', true, true); // 按著不放
  assert.deepEqual([sample(), sample()], [true, false]);
  desktop.key('KeyE', false, false);
  desktop.key('KeyE', true, false);
  desktop.reset();
  assert.equal(sample(), false);
});
