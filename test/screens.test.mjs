// 以正式打包的頁面測試畫面與流程。需要 Chrome 與已轉好的角色檔。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { click, countShots, pause, play, playerOf, screenOf, skip, title, until } from './open-game.mjs';

// 直接推進規則，把四個靶子都擊倒
const knockAll = (page) =>
  page.evaluate(() => {
    const { game } = window.__app;
    for (let i = 0; i < game.targets.length; i++)
      for (let n = 0; n < 40 && !game.targets[i].done; n++) {
        const { x, z } = game.targets[i];
        const aim = Math.atan2(x - game.player.x, z - game.player.z);
        window.__app.step(1 / 60, { move: { x: 0, z: 0 }, aim, presses: 0, auto: true });
        window.__app.step(1 / 60, { move: { x: 0, z: 0 }, aim, presses: 0, auto: true });
      }
    return game.progress;
  });

// 這些測試不量時間，可以同時開幾個瀏覽器
describe('畫面', { concurrency: 3 }, () => {
test('標題 → 選關 → 擊倒四靶 → 過關 → 重新載入後選關顯示已過關', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await click(page, 'start');
  await click(page, 'play');
  await page.waitForFunction(() => window.__app.game.player.state === 'active');
  assert.deepEqual(await knockAll(page), { done: 4, total: 4 });
  await until(page, 'cleared');
  await pause(600); // 剛跳出時不接受點擊
  await click(page, 'keepPlaying');
  assert.equal(await screenOf(page), 'playing');
  assert.equal((await playerOf(page)).state, 'active');
  await page.reload();
  await until(page, 'title');
  await click(page, 'start');
  assert.equal(await page.$eval('[data-level=test]', (card) => card.classList.contains('done')), true);
  assert.equal(await page.$$eval('.level:disabled', (cards) => cards.length), 3);
  assert.deepEqual(errors, []);
});

test('受傷按五次後倒下，再試一次回到滿血與 0 / 4', { skip }, async (t) => {
  const { page, errors } = await play(t);
  for (let i = 0; i < 5; i++) await click(page, 'hurt');
  assert.equal((await playerOf(page)).hp, 0);
  await until(page, 'downed');
  await pause(600);
  await click(page, 'restart');
  assert.equal(await screenOf(page), 'playing');
  const state = await page.evaluate(() => ({ hp: __app.game.player.hp, ...__app.game.progress, life: document.querySelector('.hp i').style.width }));
  assert.deepEqual(state, { hp: 100, done: 0, total: 4, life: '100%' });
  assert.deepEqual(errors, []);
});

test('暫停期間完全停住；按住 W 暫停再繼續不會自己跑', { skip }, async (t) => {
  const { page } = await play(t);
  await page.keyboard.down('KeyW');
  await pause(200);
  await page.keyboard.press('Escape');
  assert.equal(await screenOf(page), 'paused');
  const read = () => page.evaluate(() => JSON.stringify([__app.game.player, __app.game.targets]));
  const before = await read();
  await pause(300);
  assert.equal(await read(), before);
  await page.keyboard.press('Escape');
  assert.equal(await screenOf(page), 'playing');
  await pause(300);
  const { vx, vz } = await playerOf(page);
  assert.equal(Math.hypot(vx, vz), 0);
});

test('點測試按鈕與暫停鈕不會射擊，之後按空白鍵也不會再觸發按鈕', { skip }, async (t) => {
  const { page } = await play(t);
  await countShots(page);
  await click(page, 'hurt');
  await pause(100);
  assert.equal(await page.evaluate(() => window.__shots), 0);
  await page.keyboard.press('Space');
  await pause(100);
  assert.equal(await page.evaluate(() => window.__shots), 1);
  assert.equal((await playerOf(page)).hp, 80);
  await click(page, 'pause');
  assert.equal(await screenOf(page), 'paused');
  assert.equal(await page.evaluate(() => window.__shots), 1);
});

test('離開視窗會暫停；設定從暫停開啟後返回暫停', { skip }, async (t) => {
  const { page } = await play(t);
  await page.evaluate(() => window.dispatchEvent(new Event('blur')));
  assert.equal(await screenOf(page), 'paused');
  await click(page, 'openSettings');
  await page.click('[data-shake=off]');
  await page.click('[data-language=ja]');
  assert.equal(await page.$eval('h2', (heading) => heading.textContent), '設定');
  assert.equal(await page.evaluate(() => __app.stage.shake.scale), 0);
  await click(page, 'back');
  assert.equal(await page.$eval('h2', (heading) => heading.textContent), '一時停止');
  assert.equal(await page.evaluate(() => document.documentElement.lang), 'ja');
  assert.deepEqual(await page.evaluate(() => { const { language, shake } = JSON.parse(localStorage['hasunosora-attack']); return [language, shake]; }), ['ja', 'off']);
});

test('手機直向時暫停並顯示轉向提示，轉回後停在暫停選單', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  const covered = () => page.$eval('.rotate', (element) => getComputedStyle(element).display !== 'none');
  assert.equal(await covered(), false);
  await page.setViewport({ width: 390, height: 844, isMobile: true, hasTouch: true });
  await until(page, 'paused');
  assert.equal(await covered(), true);
  await page.setViewport({ width: 844, height: 390, isMobile: true, hasTouch: true });
  await pause(100);
  assert.deepEqual([await covered(), await screenOf(page)], [false, 'paused']);
});

const ROUTES = {
  title: [], levels: ['start'], settings: ['openSettings'], credits: ['openCredits'], playing: ['start', 'play'],
  paused: ['start', 'play', 'pause'], cleared: ['start', 'play', 'clearShown'], downed: ['start', 'play', 'downShown'],
};
for (const [width, height] of [[844, 390], [1280, 720], [667, 375], [1024, 768], [820, 1180], [600, 900]])
  test(`${width}×${height}：三種語言的每個畫面都放得下`, { skip }, async (t) => {
    const { page } = await title(t, { width, height });
    const problems = await page.evaluate((routes) => {
      const { flow, i18n } = window.__app;
      const found = [];
      for (const language of ['ja', 'en', 'zh-Hant'])
        for (const [screen, actions] of Object.entries(routes)) {
          while (flow.screen !== 'title') ['pause', 'toLevels', 'back'].forEach((action) => flow.send(action));
          i18n.set(language);
          actions.forEach((action) => flow.send(action));
          const where = `${language} ${screen}`;
          if (flow.screen !== screen) found.push(`${where} 到不了`);
          for (const element of document.querySelectorAll('#ui button, #ui h1, #ui h2, #ui .goal, #ui a, #ui p')) {
            const box = element.getBoundingClientRect();
            if (!box.width) continue;
            const name = `${where}「${element.textContent.trim()}」`;
            if (element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') found.push(`${name} 文字超出`);
            if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) found.push(`${name} 超出畫面`);
          }
          const parts = [...document.querySelectorAll('.hud > *')].map((element) => element.getBoundingClientRect()).filter(({ width }) => width);
          parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.push(`${where} HUD 重疊`);
          }));
        }
      return found;
    }, ROUTES);
    assert.deepEqual(problems, []);
  });

test('製作名單有模型來源的連結', { skip }, async (t) => {
  const { page } = await title(t);
  await click(page, 'openCredits');
  const { href, rel, target } = await page.$eval('.credits a', ({ href, rel, target }) => ({ href, rel, target }));
  assert.equal(href, 'https://www.deviantart.com/mmdblackcat/art/.%3AMMD-x-Love-Live%3A.-Rummy-Nijigasaki-DOWNLOAD-1003783615');
  assert.match(rel, /noopener/);
  assert.equal(target, '_blank');
});

for (const [screen, action] of [['cleared', 'clearShown'], ['downed', 'downShown']])
  test(`${screen}：射擊中的空白鍵、點擊不會按到剛跳出的選單，之後可以正常按`, { skip }, async (t) => {
    const { page } = await play(t);
    const show = () => page.evaluate((name) => window.__app.flow.send(name), action);
    // 一直按住空白鍵，跳出選單後才放開
    await page.keyboard.down('Space');
    await show();
    await page.keyboard.down('Space');
    await pause(700);
    await page.keyboard.up('Space');
    assert.equal(await screenOf(page), screen);
    // 選單跳出後馬上連點主按鈕與空白鍵
    await page.evaluate(() => { const { flow } = window.__app; flow.send('keepPlaying'); flow.send('restart'); });
    await page.waitForFunction(() => window.__app.flow.screen === 'playing');
    await show();
    await page.click('.screen .primary');
    await page.keyboard.press('Space');
    assert.equal(await screenOf(page), screen);
    await pause(600);
    await page.keyboard.press('Space');
    assert.notEqual(await screenOf(page), screen);
  });
});
