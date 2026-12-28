// 瀏覽器測試共用：開啟打包好的頁面，測試結束時（包括失敗）一定會關閉。
// 頁面由 npm test 事先打包一次；單獨執行某個檔案前，請先 npm run build。
import { existsSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DIST } from '../tools/build.mjs';
import { chromePath, openPage } from '../tools/shot.mjs';

const assets = join(DIST, 'assets');
const converted = existsSync(join(DIST, 'main.js')) && existsSync(assets) && readdirSync(assets).some((name) => name.endsWith('.bin'));

// 不能執行瀏覽器測試的原因，可以執行則為 false
export const skip = !converted ? '沒有角色檔，請先執行 npm run convert 與 npm run build' : !(await chromePath()) && '找不到 Google Chrome';

export const pause = (ms) => new Promise((done) => setTimeout(done, ms));

export async function open(t, options) {
  const opened = await openPage(options);
  t.after(opened.close);
  return opened;
}

// 開啟並停在標題。teach 為保留第一次遊玩的教學
export async function title(t, { teach = false, ...options } = {}) {
  const opened = await open(t, { path: '?test', ...options });
  await opened.page.waitForFunction(() => window.__app?.flow.screen === 'title', { timeout: 15000 });
  if (!teach) await opened.page.evaluate(() => window.__app.save.update({ tutorial: 'off' }));
  return opened;
}

// 開啟並進入測試場，等到可以操作。預設不出現教學
export async function play(t, { weapon = 'pistol', character = 'ayumu', tutorial = 'off', ...options } = {}) {
  const opened = await title(t, options);
  await opened.page.evaluate(async (id, who, teach) => {
    const { flow, save, choose } = window.__app;
    save.update({ weapon: id, tutorial: teach });
    ['start', 'play'].forEach((action) => flow.send(action));
    if (who !== save.data.character) await choose(who);
    ['choose', 'depart'].forEach((action) => flow.send(action));
  }, weapon, character, tutorial);
  await opened.page.waitForFunction(() => window.__app.game.player.state === 'active', { timeout: 15000 });
  return opened;
}

// 等按鈕滑到定位
export const settled = (page) => page.waitForFunction(() => document.getAnimations().every((one) => !/^from-/.test(one.animationName)));
export const screenOf = (page) => page.evaluate(() => window.__app.flow.screen);
export const until = (page, screen) => page.waitForFunction((wanted) => window.__app?.flow.screen === wanted, { timeout: 15000 }, screen);
// 等滑入的動畫結束再點
export async function press(page, selector) {
  await settled(page);
  await page.click(selector);
}
// 選角色與選武器的下一步要等動畫演完才換頁
export async function click(page, action) {
  const before = await screenOf(page);
  await settled(page);
  await page.click(`[data-action="${action}"]:not([hidden])`);
  if (action === 'choose' || action === 'depart') await page.waitForFunction((from) => window.__app.flow.screen !== from, {}, before);
}

// 記錄射出幾發，之後以 window.__shots 取得
export const countShots = (page) =>
  page.evaluate(() => {
    const { game } = window.__app;
    const { step } = game;
    window.__shots = 0;
    game.step = (...args) => {
      const events = step(...args);
      window.__shots += events.filter(({ type }) => type === 'shot').length;
      return events;
    };
  });

export const playerOf = (page) => page.evaluate(() => ({ ...window.__app.game.player }));

// 直接推進規則，瞄準最近的殭屍連續攻擊，直到過關
export const winLevel = (page) =>
  page.evaluate(() => {
    const { game, step } = window.__app;
    game.goal = 40; // 試煉沒有終點，這裡當成一般的關卡
    for (let i = 0; i < 12000 && !game.cleared; i++) {
      game.player.hp = 100; // 站著不動也不會倒下
      const { x, z } = game.player;
      const far = (zombie) => Math.hypot(zombie.x - x, zombie.z - z);
      const [near] = game.zombies.filter(({ hp }) => hp > 0).sort((a, b) => far(a) - far(b));
      step(1 / 60, { move: { x: 0, z: 0 }, aim: near ? Math.atan2(near.x - x, near.z - z) : null, presses: 0, auto: Boolean(near) });
    }
    return { ...game.progress };
  });
