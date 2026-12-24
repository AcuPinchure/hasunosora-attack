// 以正式打包的頁面測試鍵盤與滑鼠操作。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, countShots, open, pause, play, playerOf, skip, title } from './open-game.mjs';

test('頁面能開啟且沒有錯誤，也沒有對外請求', { skip }, async (t) => {
  const { errors, requests, origin } = await open(t);
  await new Promise((done) => setTimeout(done, 500));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:')), []);
});

test('按住 D 時角色往畫面右方跑，速度是每秒 3 單位', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.keyboard.down('KeyD');
  await pause(300);
  const [from, start] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  await pause(800);
  const [to, end] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  const speed = Math.hypot(to.x - from.x, to.z - from.z) / ((end - start) / 1000);
  assert.ok(Math.abs(speed - 3) < 0.25, `${speed}`);
  assert.ok(to.x > from.x && to.z < from.z);
  assert.deepEqual(errors, []);
});

test('按住 W 時切換視窗再繼續，角色會停下', { skip }, async (t) => {
  const { page } = await play(t);
  await page.keyboard.down('KeyW');
  await pause(200);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await page.evaluate(() => window.__app.flow.send('resume'));
  await pause(300);
  const { vx, vz } = await playerOf(page);
  assert.equal(Math.hypot(vx, vz), 0);
});

test('第一次點擊後聲音啟用，暫停時停止、繼續後恢復', { skip }, async (t) => {
  const { page, errors } = await title(t);
  const state = () => page.evaluate(() => window.__app.audio.state);
  assert.notEqual(await state(), 'running');
  await click(page, 'start');
  await page.waitForFunction(() => window.__app.audio.state === 'running');
  await click(page, 'play');
  await click(page, 'pause');
  await page.waitForFunction(() => window.__app.audio.state === 'suspended');
  await click(page, 'resume');
  await page.waitForFunction(() => window.__app.audio.state === 'running');
  assert.deepEqual(errors, []);
});

test('戰鬥中的繪製次數不超過 80，換場地後不增加', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.mouse.move(900, 300);
  await page.keyboard.down('KeyA');
  let most = 0;
  for (let i = 0; i < 12; i++) {
    await page.mouse.down();
    await page.mouse.up();
    await pause(60);
    most = Math.max(most, await page.evaluate(() => window.__app.stage.renderer.info.render.calls));
  }
  assert.ok(most > 5 && most <= 80, `${most}`);
  const memory = () => page.evaluate(() => { const { geometries, textures } = window.__app.stage.renderer.info.memory; return [geometries, textures]; });
  const before = await memory();
  for (let i = 0; i < 3; i++) await page.evaluate(() => ['pause', 'restart'].forEach((action) => window.__app.flow.send(action)));
  await pause(200);
  assert.deepEqual(await memory(), before);
  assert.deepEqual(errors, []);
});

test('按著右鍵時，左鍵每一下都打出一發', { skip }, async (t) => {
  const { page } = await play(t);
  await countShots(page);
  await page.mouse.move(900, 300);
  await page.mouse.down({ button: 'right' });
  for (let i = 0; i < 4; i++) {
    await page.mouse.down();
    await pause(40);
    await page.mouse.up();
    await pause(140);
  }
  assert.equal(await page.evaluate(() => window.__shots), 4);
});
