// 以正式打包的頁面測試觸控操作。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countShots, pause, play, playerOf, screenOf, skip, title } from './open-game.mjs';

const shown = (page) => page.evaluate(() => getComputedStyle(document.querySelector('.sticks')).display !== 'none');

test('觸控：左右手同時操作時邊跑邊連射', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 844, height: 390, touch: true });
  assert.equal(await shown(page), true);
  await countShots(page);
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
  await countShots(page);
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

test('按著移動搖桿時，另一隻手可以按暫停與測試按鈕，各只算一次', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  const stick = await page.touchscreen.touchStart(150, 250);
  await stick.move(150, 200);
  const tap = async (action) => {
    const { x, y } = await page.$eval(`[data-action=${action}]`, (button) => { const box = button.getBoundingClientRect(); return { x: box.x + box.width / 2, y: box.y + box.height / 2 }; });
    const finger = await page.touchscreen.touchStart(x, y);
    await pause(40);
    await finger.end();
    await pause(100);
  };
  await tap('hurt');
  assert.equal((await playerOf(page)).hp, 80);
  await tap('pause');
  assert.equal(await screenOf(page), 'paused');
  await tap('resume');
  assert.equal(await screenOf(page), 'playing');
  await stick.end();
  await page.touchscreen.tap(...(await page.$eval('[data-action=hurt]', (button) => { const box = button.getBoundingClientRect(); return [box.x + 20, box.y + 10]; })));
  await pause(400);
  assert.equal((await playerOf(page)).hp, 60); // 只有一根手指時瀏覽器會再補發 click，不可算兩次
});

test('按住 W 不放時改用觸控，仍可移動與連射', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  await countShots(page);
  await page.keyboard.down('KeyW');
  const [left, right] = [await page.touchscreen.touchStart(150, 250), await page.touchscreen.touchStart(700, 250)];
  await left.move(190, 250);
  await right.move(740, 250);
  for (let i = 0; i < 12; i++) {
    await page.keyboard.down('KeyW'); // 系統自動重複
    await pause(50);
  }
  const { vx, vz } = await playerOf(page);
  assert.ok(Math.hypot(vx, vz) > 2.5);
  assert.ok((await page.evaluate(() => window.__shots)) >= 3);
});

test('觸控選單按鈕有音效，且只響一次', { skip }, async (t) => {
  const { page } = await title(t, { width: 844, height: 390, touch: true });
  const tap = async (action) => {
    const [x, y] = await page.$eval(`[data-action=${action}]`, (button) => { const box = button.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; });
    await page.touchscreen.tap(x, y);
    await pause(300);
  };
  await tap('start');
  await page.waitForFunction(() => window.__app.audio.state === 'running');
  await page.evaluate(() => {
    window.__played = 0;
    const { start } = AudioBufferSourceNode.prototype;
    AudioBufferSourceNode.prototype.start = function (...args) {
      if (!this.loop) window.__played++; // 不算背景音樂
      return start.apply(this, args);
    };
  });
  await pause(300);
  await tap('back');
  assert.equal(await screenOf(page), 'title');
  assert.equal(await page.evaluate(() => window.__played), 1);
});
