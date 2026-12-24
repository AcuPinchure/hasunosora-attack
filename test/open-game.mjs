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

// 開啟並等到可以操作
export async function play(t, options) {
  const opened = await open(t, { path: '?test', ...options });
  await opened.page.waitForFunction(() => window.__app?.game.player.state === 'active', { timeout: 15000 });
  return opened;
}

export const playerOf = (page) => page.evaluate(() => ({ ...window.__app.game.player }));
