// 以正式打包的頁面測試觸控操作。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, play, playerOf, skip } from './open-game.mjs';

const shown = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.sticks')).display !== 'none');
const shots = (page) =>
  page.evaluate(() => {
    const { game } = window.__app;
    const step = game.step;
    window.__shots = 0;
    game.step = (...args) => {
      const events = step(...args);
      window.__shots += events.filter(({ type }) => type === 'shot').length;
      return events;
    };
  });

test('觸控：左右手同時操作時邊跑邊連射', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 844, height: 390, touch: true });
  assert.equal(await shown(page), true);
  await shots(page);
  const left = await page.touchscreen.touchStart(150, 250);
  const right = await page.touchscreen.touchStart(700, 250);
  await left.move(150, 200);
  await right.move(760, 250);
  await pause(700);
  const { x, z, aim } = await playerOf(page);
  assert.ok(x < -0.8 && z < -0.8, `${x}, ${z}`); // 往畫面上方
  assert.ok(Math.abs(aim - (3 * Math.PI) / 4) < 1e-6); // 朝畫面右方
  const fired = await page.evaluate(() => window.__shots);
  assert.ok(fired >= 3 && fired <= 6, `${fired}`);
  await left.end();
  await right.end();
  await pause(300);
  const { vx, vz } = await playerOf(page);
  assert.equal(Math.hypot(vx, vz), 0);
  assert.deepEqual(errors, []);
});

test('觸控：輕點只打一發', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  await shots(page);
  await page.touchscreen.tap(700, 250);
  await pause(500);
  assert.equal(await page.evaluate(() => window.__shots), 1);
});

test('按 W 後搖桿隱藏，再碰螢幕又出現', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  await page.keyboard.press('KeyW');
  assert.equal(await shown(page), false);
  await page.touchscreen.tap(700, 250);
  assert.equal(await shown(page), true);
});
