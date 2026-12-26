// 載入失敗、不支援或中斷時的行為。需要 Chrome 與已轉好的角色檔。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DIST } from '../tools/build.mjs';
import { click, open, pause, play, screenOf, skip, title, until, winLevel } from './open-game.mjs';

describe('錯誤處理', { concurrency: 3 }, () => {
  test('模型讀取失敗時顯示原因與重試，重試成功後進入標題', { skip }, async (t) => {
    let failures = 1;
    const { page } = await open(t, {
      path: '?test',
      async prepare(page) {
        await page.setRequestInterception(true);
        page.on('request', (request) => (request.url().endsWith('.bin') && failures-- > 0 ? request.abort() : request.continue()));
        await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { value: ['en'] }));
      },
    });
    await until(page, 'error');
    assert.equal(await page.$eval('h2', (heading) => heading.textContent), 'Failed to load');
    assert.match(await page.$eval('.reason', (reason) => reason.textContent), /connection/);
    await click(page, 'retryLoad');
    await until(page, 'title');
  });

  test('任何一個殭屍模型讀取失敗時顯示原因與重試，重試後成功', { skip }, async (t) => {
    let failures = 1;
    const { page, errors } = await open(t, {
      path: '?test',
      async prepare(page) {
        await page.setRequestInterception(true);
        page.on('request', (request) => (/kozue.*\.bin$/.test(request.url()) && failures-- > 0 ? request.respond({ status: 503, body: '' }) : request.continue()));
      },
    });
    await until(page, 'error');
    assert.match(await page.$eval('.reason', (reason) => reason.textContent), /503/);
    await click(page, 'retryLoad');
    await until(page, 'title');
    assert.ok((await page.evaluate(() => window.__app.zombies.count)) >= 10); // 10 位都到齊
    assert.deepEqual(errors.filter((error) => !/503/.test(error)), []);
  });

  for (const [name, response, expected] of [
    ['伺服器回應錯誤', { status: 503, body: '' }, /503/],
    ['檔案不完整', { status: 200, body: 'broken' }, /damaged/],
  ])
    test(`${name}時說明原因`, { skip }, async (t) => {
      const { page } = await open(t, {
        path: '?test',
        async prepare(page) {
          await page.setRequestInterception(true);
          page.on('request', (request) => (request.url().endsWith('.bin') ? request.respond(response) : request.continue()));
          await page.evaluateOnNewDocument(() => Object.defineProperty(navigator, 'languages', { value: ['en'] }));
        },
      });
      await until(page, 'error');
      assert.match(await page.$eval('.reason', (reason) => reason.textContent), expected);
      assert.ok(await page.$('[data-action=retryLoad]'));
    });

  test('載入時進度會增加，最後不超過 100', { skip }, async (t) => {
    const { page } = await title(t, {
      async prepare(page) {
        const client = await page.createCDPSession();
        await client.send('Network.enable');
        await client.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: 4e6, uploadThroughput: 1e6 });
        await page.evaluateOnNewDocument(() => {
          window.seen = [];
          new MutationObserver(() => {
            const text = document.querySelector('.percent')?.textContent.match(/\d+/)?.[0];
            if (text && window.seen.at(-1) !== Number(text)) window.seen.push(Number(text));
          }).observe(document, { subtree: true, childList: true });
        });
      },
    });
    const seen = await page.evaluate(() => window.seen);
    assert.ok(seen.length >= 5, `${seen}`);
    assert.equal(seen.at(-1), 100);
    assert.ok(seen.every((value, i) => value <= 100 && (i === 0 || value > seen[i - 1])), `${seen}`);
  });

  test('WebGL 無法使用時顯示說明', { skip }, async (t) => {
    const { page } = await open(t, {
      path: '?test',
      prepare: (page) => page.evaluateOnNewDocument(() => {
        HTMLCanvasElement.prototype.getContext = () => null;
        Object.defineProperty(navigator, 'languages', { value: ['ja'] });
      }),
    });
    await until(page, 'error');
    assert.equal(await page.$eval('h2', (heading) => heading.textContent), 'このブラウザでは 3D を表示できません');
    assert.equal(await page.$('[data-action=retryLoad]'), null);
  });

  test('WebGL 中斷後自動暫停，恢復後可以繼續', { skip }, async (t) => {
    const { page } = await play(t);
    await page.evaluate(() => {
      window.lost = window.__app.stage.renderer.getContext().getExtension('WEBGL_lose_context');
      window.lost.loseContext();
    });
    await until(page, 'paused');
    // 還沒恢復之前不能繼續，否則遊戲會在沒有畫面時進行
    await click(page, 'resume');
    await page.keyboard.press('Escape');
    assert.equal(await screenOf(page), 'paused');
    await page.evaluate(() => window.lost.restoreContext());
    await page.waitForFunction(() => !window.__app.stage.renderer.getContext().isContextLost());
    await click(page, 'resume');
    await pause(300);
    assert.equal(await screenOf(page), 'playing');
    assert.ok((await page.evaluate(() => window.__app.stage.renderer.info.render.calls)) > 5);
  });

  test('localStorage 無法使用時仍可過關', { skip }, async (t) => {
    const { page, errors } = await play(t, {
      prepare: (page) => page.evaluateOnNewDocument(() => Object.defineProperty(window, 'localStorage', { get() { throw new Error('denied'); } })),
    });
    await winLevel(page);
    await until(page, 'cleared');
    await pause(600);
    await click(page, 'toLevels');
    assert.equal(await page.$eval('[data-level=trial]', (card) => card.classList.contains('done')), true);
    assert.deepEqual(errors, []);
  });

  test('放在子目錄也能執行', { skip }, async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'ha-sub-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    cpSync(DIST, join(root, 'games/ha'), { recursive: true });
    const { page, errors } = await title(t, { root, path: 'games/ha/?test' });
    assert.equal(await page.evaluate(() => document.fonts.check('16px Huninn')), true);
    assert.deepEqual(errors, []);
  });
});
