// 以正式打包的頁面測試操作與流程。需要 Chrome 與已轉好的角色檔。
import { after, before, test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DIST, build } from '../tools/build.mjs';
import { chromePath, openPage } from '../tools/shot.mjs';

const assets = join(DIST, 'assets');
let skip = false;
if (!existsSync(assets) || !readdirSync(assets).some((name) => name.endsWith('.bin'))) skip = '沒有角色檔，請先執行 npm run convert';
else if (!(await chromePath())) skip = '找不到 Google Chrome';
if (!skip) before(() => build());

let opened;
const open = async (options) => (opened = await openPage(options));
after(() => opened?.close());

test('頁面能開啟且沒有錯誤，也沒有對外請求', { skip }, async () => {
  const { errors, requests, origin, close } = await open();
  await new Promise((done) => setTimeout(done, 500));
  assert.deepEqual(errors, []);
  assert.deepEqual(requests.filter((url) => !url.startsWith(origin) && !url.startsWith('data:')), []);
  await close();
});

const pause = (ms) => new Promise((done) => setTimeout(done, ms));
const ready = async (options) => {
  const opened = await open({ path: '?test', ...options });
  await opened.page.waitForFunction(() => window.__app?.game.player.state === 'active');
  return opened;
};
const playerOf = (page) => page.evaluate(() => ({ ...window.__app.game.player }));

test('按住 D 時角色往畫面右方跑，速度是每秒 3 單位', { skip }, async () => {
  const { page, errors, close } = await ready();
  await page.keyboard.down('KeyD');
  await pause(300);
  const [from, start] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  await pause(800);
  const [to, end] = await page.evaluate(() => [{ ...window.__app.game.player }, performance.now()]);
  const speed = Math.hypot(to.x - from.x, to.z - from.z) / ((end - start) / 1000);
  assert.ok(Math.abs(speed - 3) < 0.25, `${speed}`);
  assert.ok(to.x > from.x && to.z < from.z);
  assert.deepEqual(errors, []);
  await close();
});

test('按住 W 時切換視窗，角色會停下', { skip }, async () => {
  const { page, close } = await ready();
  await page.keyboard.down('KeyW');
  await pause(200);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  await pause(300);
  const { vx, vz } = await playerOf(page);
  assert.equal(Math.hypot(vx, vz), 0);
  await close();
});
