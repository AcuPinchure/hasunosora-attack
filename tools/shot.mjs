// 以無頭 Chrome 開啟打包好的頁面，供瀏覽器測試與截圖使用。close() 只關閉這裡開的瀏覽器與伺服器。
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { DIST } from './build.mjs';
import { serve } from './serve.mjs';

// 已安裝的 Google Chrome 路徑，找不到則為 null
export async function chromePath() {
  try {
    const path = await puppeteer.executablePath('chrome');
    return existsSync(path) ? path : null;
  } catch {
    return null;
  }
}

// prepare(page) 在開啟頁面之前執行，用來攔截請求或覆寫瀏覽器功能
export async function openPage({ path = '', width = 1280, height = 720, scale = 1, touch = false, root = DIST, prepare } = {}) {
  const errors = [];
  const requests = [];
  const server = await serve({ root });
  let browser;
  const close = async () => {
    await browser?.close();
    await server.close();
  };
  try {
    const options = {
      executablePath: await chromePath(),
      args: ['--enable-unsafe-swiftshader'], // 沒有顯示卡可用時改用軟體繪圖
      defaultViewport: { width, height, deviceScaleFactor: scale, isMobile: touch, hasTouch: touch },
    };
    // 連續開關很多次時，Chrome 偶爾一啟動就結束，再試一次
    browser = await puppeteer.launch(options).catch(() => puppeteer.launch(options));
    const page = await browser.newPage();
    page.on('pageerror', (error) => errors.push(String(error)));
    page.on('console', (message) => message.type() === 'error' && errors.push(message.text()));
    page.on('request', (request) => requests.push(request.url()));
    await prepare?.(page);
    await page.goto(`${server.origin}/${path}`);
    return { page, errors, requests, origin: server.origin, close };
  } catch (error) {
    await close();
    throw error;
  }
}
