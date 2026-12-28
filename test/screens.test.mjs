// 以正式打包的頁面測試畫面與流程。需要 Chrome 與已轉好的角色檔。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { click, countShots, pause, play, playerOf, press, screenOf, skip, title, until, winLevel } from './open-game.mjs';

// 這些測試不量時間，可以同時開幾個瀏覽器
describe('畫面', { concurrency: 3 }, () => {
test('標題 → 選關 → 達到目標 → 過關 → 重新載入後選關顯示已過關', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await click(page, 'start');
  await click(page, 'play');
  await click(page, 'choose');
  await click(page, 'depart');
  await page.waitForFunction(() => window.__app.game.player.state === 'active');
  assert.deepEqual(await winLevel(page), { done: 40, total: 40, stage: 1 });
  await until(page, 'cleared');
  await pause(600); // 剛跳出時不接受點擊
  await click(page, 'keepPlaying');
  assert.equal(await screenOf(page), 'playing');
  assert.equal((await playerOf(page)).state, 'active');
  await page.reload();
  await until(page, 'title');
  await click(page, 'start');
  assert.equal(await page.$eval('[data-level=trial]', (card) => card.classList.contains('done')), true);
  assert.equal(await page.$$eval('.level:disabled', (cards) => cards.length), 3);
  assert.deepEqual(errors, []);
});

test('受傷按五次後倒下，再試一次回到滿血與 0 隻', { skip }, async (t) => {
  const { page, errors } = await play(t);
  for (let i = 0; i < 5; i++) await click(page, 'hurt');
  assert.equal((await playerOf(page)).hp, 0);
  await until(page, 'downed');
  await pause(600);
  await click(page, 'restart');
  assert.equal(await screenOf(page), 'playing');
  const state = await page.evaluate(() => ({ hp: __app.game.player.hp, done: __app.game.progress.done, life: document.querySelector('.hp i').style.width }));
  assert.deepEqual(state, { hp: 100, done: 0, life: '100%' });
  assert.deepEqual(errors, []);
});

test('暫停期間完全停住；按住 W 暫停再繼續不會自己跑', { skip }, async (t) => {
  const { page } = await play(t);
  await page.keyboard.down('KeyW');
  await pause(200);
  await page.keyboard.press('Escape');
  assert.equal(await screenOf(page), 'paused');
  const read = () => page.evaluate(() => JSON.stringify([__app.game.player, __app.game.zombies]));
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

test('畫質：降低解析度立刻生效並記住，影子可以關掉', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 844, height: 390, scale: 2, touch: true });
  await page.evaluate(() => ['pause', 'openSettings'].forEach((action) => __app.flow.send(action)));
  const width = () => page.$eval('#stage', (canvas) => canvas.width);
  const seen = {};
  for (const level of ['high', 'medium', 'low', 'lowest']) {
    await page.click(`[data-resolution=${level}]`);
    seen[level] = await width();
  }
  assert.deepEqual(seen, { high: 1688, medium: 1266, low: 844, lowest: 590 });
  const calls = () => page.evaluate(() => (__app.stage.render(), __app.stage.renderer.info.render.calls));
  const shaded = await calls();
  await page.click('[data-shadow=off]');
  assert.ok((await calls()) < shaded);
  await page.reload();
  await until(page, 'title');
  assert.equal(await width(), 590);
  await page.evaluate(() => __app.flow.send('openSettings'));
  assert.equal(await page.$eval('[data-shadow=off]', (button) => button.ariaPressed), 'true');
  assert.deepEqual(errors, []);
});

test('手機可以從標題與設定進出全螢幕；電腦不顯示', { skip }, async (t) => {
  const { page, errors } = await title(t, { width: 844, height: 390, touch: true });
  const full = () => page.evaluate(() => Boolean(document.fullscreenElement));
  await page.tap('.titles [data-fullscreen=on]');
  await page.waitForFunction(() => document.fullscreenElement && document.querySelector('.titles [data-fullscreen=off]'));
  await page.tap('[data-action=openSettings]');
  await page.tap('[data-fullscreen=off]');
  await page.waitForFunction(() => !document.fullscreenElement && document.querySelector('[data-fullscreen=off]').ariaPressed === 'true');
  assert.equal(await full(), false);
  assert.deepEqual(errors, []);
  const desktop = await title(t);
  assert.equal(await desktop.page.$('[data-fullscreen]'), null);
});

test('不支援全螢幕的手機：設定裡說明可以加入主畫面', { skip }, async (t) => {
  const { page } = await title(t, {
    width: 844, height: 390, touch: true,
    prepare: (page) => page.evaluateOnNewDocument(() => delete Element.prototype.requestFullscreen),
  });
  assert.equal(await page.$('[data-fullscreen]'), null);
  await click(page, 'openSettings');
  assert.ok(await page.$('.hint'));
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
  title: [], levels: ['start'], settings: ['openSettings'], credits: ['openCredits'], characters: ['start', 'play'], weapons: ['start', 'play', 'choose'], playing: ['start', 'play', 'choose', 'depart'],
  paused: ['start', 'play', 'choose', 'depart', 'pause'], cleared: ['start', 'play', 'choose', 'depart', 'clearShown'], downed: ['start', 'play', 'choose', 'depart', 'downShown'],
};
for (const [width, height, touch = false] of [[844, 390], [1280, 720], [667, 375], [1024, 768], [820, 1180], [600, 900], [667, 375, true], [874, 292, true], [1024, 665, true]])
  test(`${width}×${height}${touch ? '（觸控）' : ''}：三種語言的每個畫面都放得下`, { skip }, async (t) => {
    const { page } = await title(t, { width, height, touch });
    const problems = await page.evaluate((routes) => {
      const { flow, i18n } = window.__app;
      const found = [];
      for (const language of ['ja', 'en', 'zh-Hant'])
        for (const [screen, actions] of Object.entries(routes)) {
          while (flow.screen !== 'title') ['pause', 'toLevels', 'back'].forEach((action) => flow.send(action));
          i18n.set(language);
          actions.forEach((action) => flow.send(action));
          for (const one of document.getAnimations()) if (one.effect.getTiming().iterations === 1) one.finish(); // 按鈕滑到定位再量
          const where = `${language} ${screen}`;
          if (flow.screen !== screen) found.push(`${where} 到不了`);
          for (const element of document.querySelectorAll('#ui button, #ui h1, #ui h2, #ui .goal, #ui a, #ui p')) {
            const scroller = element.closest('.rack, .about, .screen');
            if (scroller) scroller.scrollTop += Math.min(0, element.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 4) + Math.max(0, element.getBoundingClientRect().bottom - scroller.getBoundingClientRect().bottom + 4); // 捲得到就好
            const box = element.getBoundingClientRect();
            if (!box.width) continue;
            const name = `${where}「${element.textContent.trim()}」`;
            if (!element.matches('.super') && element.scrollWidth > element.clientWidth + 1 && getComputedStyle(element).display !== 'inline') found.push(`${name} 文字超出`);
            if (box.left < 0 || box.top < 0 || box.right > innerWidth || box.bottom > innerHeight) found.push(`${name} 超出畫面`);
          }
          const parts = [...document.querySelectorAll('.hud > *, .rack, .about, .leave')].map((element) => element.getBoundingClientRect()).filter(({ width }) => width);
          parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => {
            if (a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom) found.push(`${where} 區塊重疊`);
          }));
        }
      return found;
    }, ROUTES);
    assert.deepEqual(problems, []);
  });

test('選武器：展示的模型、名稱、說明都換掉；重新載入後預選上次的武器', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await page.evaluate(() => __app.i18n.set('ja'));
  await click(page, 'start');
  await click(page, 'play');
  await click(page, 'choose');
  const read = () => page.evaluate(() => [__app.preview.weapon, document.querySelector('.about h3').textContent, [...document.querySelectorAll('.about [role=meter]')].map((bar) => bar.ariaValueNow).join('/') + (document.querySelector('.about .note')?.textContent ?? ''), document.querySelector('[data-weapon][aria-pressed=true]').dataset.weapon]);
  const seen = [];
  for (const id of ['shotgun', 'smg', 'rifle', 'saber', 'bat', 'pistol', 'saber']) {
    await press(page, `[data-weapon=${id}]`);
    const now = await read();
    assert.deepEqual([now[0], now[3]], [id, id]);
    seen.push(now.join());
  }
  assert.equal(new Set(seen).size, 6);
  assert.deepEqual(seen.map((text) => text.split(',')[2].replace(/^[\d.]+\/[\d.]+\/[\d.]+\/[\d.]+/, '')), ['', '連続で撃つとオーバーヒート', '三点バースト', '三段攻撃', '三段攻撃', '連続で撃つとオーバーヒート', '三段攻撃']);
  await click(page, 'depart');
  assert.equal(await screenOf(page), 'playing');
  await page.reload();
  await until(page, 'title');
  await click(page, 'start');
  await click(page, 'play');
  await click(page, 'choose');
  assert.equal((await read())[0], 'saber');
  assert.deepEqual(errors, []);
});

test('展示武器時：拖曳旋轉、滾輪縮放，手機雙指不縮放網頁', { skip }, async (t) => {
  const { page } = await title(t, { width: 844, height: 390, touch: true });
  await page.evaluate(() => ['start', 'play', 'choose'].forEach((action) => __app.flow.send(action)));
  const read = () => page.evaluate(() => ({ turn: __app.preview.pivot.quaternion.toArray(), scale: __app.preview.scale, page: visualViewport.scale }));
  const before = await read();
  await page.mouse.move(480, 150);
  await page.mouse.down();
  await page.mouse.move(580, 190, { steps: 4 });
  await page.mouse.up();
  await page.mouse.wheel({ deltaY: -200 });
  await pause(100);
  const after = await read();
  assert.ok(after.turn.some((value, i) => Math.abs(value - before.turn[i]) > 0.1));
  assert.ok(after.scale > 1.05);
  const client = await page.createCDPSession();
  const touch = (type, ...xs) => client.send('Input.dispatchTouchEvent', { type, touchPoints: xs.map((x, id) => ({ x, y: 150, id })) });
  await touch('touchStart', 460, 500);
  await touch('touchMove', 400, 560);
  await touch('touchEnd');
  await pause(100);
  const pinched = await read();
  assert.ok(pinched.scale > after.scale);
  assert.equal(pinched.page, 1);
  // 手指落在文字或按鈕上也不會縮放網頁；說明可以捲動
  const styles = await page.evaluate(() => {
    const of = (selector) => getComputedStyle(document.querySelector(selector));
    return [of('[data-weapon]').touchAction, of('[data-action=depart]').touchAction, of('.about').pointerEvents];
  });
  assert.deepEqual(styles, ['pan-y', 'none', 'auto']);
});

test('從暫停進入選武器再返回，戰況不變；重新開始仍用原本的武器', { skip }, async (t) => {
  const { page } = await play(t, { weapon: 'smg' });
  await click(page, 'hurt');
  await click(page, 'pause');
  const read = () => page.evaluate(() => JSON.stringify(__app.game.player));
  const before = await read();
  await click(page, 'changeWeapon');
  assert.equal(await screenOf(page), 'weapons');
  await press(page, '[data-weapon=bat]');
  await pause(200);
  await click(page, 'back');
  assert.equal(await screenOf(page), 'paused');
  assert.equal(await read(), before);
  await click(page, 'restart');
  assert.equal(await page.evaluate(() => __app.weapon), 'smg');
  await click(page, 'pause');
  await click(page, 'changeWeapon');
  await press(page, '[data-weapon=bat]');
  await click(page, 'depart');
  assert.equal(await page.evaluate(() => __app.weapon), 'bat');
  assert.equal((await playerOf(page)).hp, 100);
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
