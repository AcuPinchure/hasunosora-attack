// 選單的排版與捲動。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, settled, skip, title } from './open-game.mjs';

const PHONE = { width: 568, height: 320, touch: true };
const SHORT = { ...PHONE, height: 230 }; // 瀏覽器的網址列與工具列都還在時
const go = (page, ...actions) => page.evaluate((all) => {
  const { flow } = window.__app;
  while (flow.screen !== 'title') ['pause', 'toLevels', 'back'].forEach((action) => flow.send(action));
  all.forEach((action) => flow.send(action));
}, actions);

test('關卡：上排三關、下排同寬的試煉', { skip }, async (t) => {
  for (const size of [{ width: 1280, height: 720 }, PHONE]) {
    const { page } = await title(t, size);
    await go(page, 'start');
    const box = await page.evaluate(() => Object.fromEntries([...document.querySelectorAll('[data-level]')].map((card) => {
      const { left, right, top, bottom } = card.getBoundingClientRect();
      return [card.dataset.level, { left, right, top, bottom }];
    })));
    const near = (a, b) => assert.ok(Math.abs(a - b) <= 1, `${a} ${b}`);
    near(box['3f'].top, box['2f'].top);
    near(box['2f'].top, box['1f'].top);
    assert.ok(box['3f'].left < box['2f'].left && box['2f'].left < box['1f'].left);
    assert.ok(box.trial.top >= box['3f'].bottom);
    near(box.trial.left, box['3f'].left);
    near(box.trial.right, box['1f'].right);
  }
});

test('很矮的手機：每一頁都捲得到最上與最下，三種語言都是', { skip }, async (t) => {
  const { page } = await title(t, SHORT);
  const routes = {
    title: [], levels: ['start'], settings: ['openSettings'], credits: ['openCredits'],
    paused: ['start', 'play', 'choose', 'depart', 'pause'], downed: ['start', 'play', 'choose', 'depart', 'downShown'], cleared: ['start', 'play', 'choose', 'depart', 'clearShown'],
  };
  for (const language of ['ja', 'en', 'zh-Hant'])
    for (const [screen, actions] of Object.entries(routes)) {
      await page.evaluate((id) => __app.i18n.set(id), language);
      await go(page, ...actions);
      const problems = await page.evaluate(() => {
        const element = document.querySelector('.screen');
        const parts = [...element.querySelectorAll('h1, h2, p, button, input, a')].filter((part) => part.getClientRects().length);
        const edge = (side) => Math[side === 'top' ? 'min' : 'max'](...parts.map((part) => part.getBoundingClientRect()[side]));
        const found = [];
        element.scrollTop = 0;
        if (edge('top') < 0) found.push(`最上面 ${edge('top')}`);
        element.scrollTop = 1e6;
        if (edge('bottom') > innerHeight) found.push(`最下面 ${edge('bottom')}`);
        if (element.scrollWidth > element.clientWidth) found.push('左右超出');
        return found;
      });
      assert.deepEqual(problems, [], `${language} ${screen}`);
    }
});

test('換畫面回到頂端；同一頁改設定時留在原本捲到的位置', { skip }, async (t) => {
  const { page } = await title(t, SHORT);
  await go(page, 'openSettings');
  const top = () => page.$eval('.screen', (element) => element.scrollTop);
  const most = await page.$eval('.screen', (element) => { element.scrollTop = 1e6; return element.scrollTop; });
  assert.ok(most > 0, '設定頁要捲得動');
  await page.evaluate(() => document.querySelector('[data-impact=off]').click());
  assert.ok(Math.abs((await top()) - most) <= 2, `${await top()} ${most}`);
  await go(page, 'openCredits');
  assert.equal(await top(), 0);
});

test('選角與選武器：下一步不必捲就按得到；從按鈕上拖曳是捲動，不會按下', { skip }, async (t) => {
  const { page } = await title(t, PHONE);
  const client = await page.createCDPSession();
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });
  for (const [name, actions, saved] of [['characters', ['start', 'play'], 'character'], ['weapons', ['start', 'play', 'choose'], 'weapon']]) {
    await go(page, ...actions);
    await settled(page);
    const buttons = await page.$$eval('.leave button', (all) => all.map((one) => { const { top, bottom, left, right } = one.getBoundingClientRect(); return top >= 0 && left >= 0 && bottom <= innerHeight && right <= innerWidth; }));
    assert.deepEqual(buttons, [true, true], name);
    const last = await page.evaluate(() => {
      const rack = document.querySelector('.rack');
      rack.scrollTop = 1e6;
      const [button, box] = [rack.lastElementChild.getBoundingClientRect(), rack.getBoundingClientRect()];
      rack.scrollTop = 0;
      return button.bottom <= Math.min(box.bottom, innerHeight) + 1;
    });
    assert.ok(last, `${name} 的最後一項捲不到`);
    // 名單放得下就不必捲，縮短後再試
    await page.$eval('.rack', (rack) => (rack.style.maxHeight = '90px'));
    const before = await page.evaluate((key) => __app.save.data[key], saved);
    const [x, y] = await page.$eval('.rack', (rack) => { const box = rack.children[1].getBoundingClientRect(); return [box.x + 30, box.y + box.height / 2]; });
    await touch('touchStart', [x, y]);
    for (let i = 1; i <= 8; i++) await touch('touchMove', [x, y - i * 8]);
    await touch('touchEnd');
    await pause(200);
    assert.ok((await page.$eval('.rack', (rack) => rack.scrollTop)) > 10, `${name} 沒有捲動`);
    assert.equal(await page.evaluate((key) => __app.save.data[key], saved), before, name);
  }
});

test('很矮的手機：武器的說明可以用手指捲到最後一行', { skip }, async (t) => {
  const { page } = await title(t, SHORT);
  await go(page, 'start', 'play', 'choose');
  await settled(page);
  await page.click('[data-weapon=smg]');
  await page.$eval('.about', (about) => (about.style.maxHeight = '70px')); // 放得下就不必捲，縮短後再試
  const [x, y, hidden] = await page.$eval('.about', (about) => { const box = about.getBoundingClientRect(); return [box.x + 40, box.bottom - 15, about.scrollHeight - about.clientHeight]; });
  assert.ok(hidden > 0, '要放不下才試得出捲動');
  const client = await page.createCDPSession();
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([px, py]) => ({ x: px, y: py, id: 1 })) });
  await touch('touchStart', [x, y]);
  for (let i = 1; i <= 8; i++) await touch('touchMove', [x, y - i * 9]);
  await touch('touchEnd');
  await pause(200);
  assert.ok(await page.evaluate(() => document.querySelector('.about .note').getBoundingClientRect().bottom <= document.querySelector('.about').getBoundingClientRect().bottom));
});

test('568×320 的設定頁不必捲就看得到返回', { skip }, async (t) => {
  const { page } = await title(t, PHONE);
  await go(page, 'openSettings');
  for (const language of ['ja', 'en', 'zh-Hant']) {
    await page.evaluate((id) => __app.i18n.set(id), language);
    assert.ok(await page.$eval('.screen [data-action=back]', (button) => button.getBoundingClientRect().bottom <= innerHeight), language);
  }
});

test('選角與選武器：左邊一欄選項、中間舞台、右邊說明與按鈕，三種語言都不重疊', { skip }, async (t) => {
  for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 844, height: 390, touch: true }, PHONE]) {
    const { page } = await title(t, size);
    for (const language of ['ja', 'en', 'zh-Hant'])
      for (const actions of [['start', 'play'], ['start', 'play', 'choose']]) {
        await page.evaluate((id) => __app.i18n.set(id), language);
        await go(page, ...actions);
        await settled(page);
        const problems = await page.evaluate(() => {
          const box = (selector) => document.querySelector(selector).getBoundingClientRect();
          const [rack, room, about, leave] = ['.rack', '.space', '.about', '.leave'].map(box);
          const found = [];
          const options = [...document.querySelectorAll('.rack .sign')].map((one) => one.getBoundingClientRect());
          if (options.some(({ left }) => Math.abs(left - options[0].left) > 1)) found.push('選項不是一欄');
          if (rack.right > room.left + 8 || room.right > about.left || room.right > leave.left) found.push('重疊');
          if (about.bottom > leave.top || leave.bottom > innerHeight || leave.right > innerWidth) found.push('按鈕');
          if (room.width < innerWidth * 0.25) found.push(`舞台太窄 ${room.width}`);
          for (const one of document.querySelectorAll('.rack .sign, .leave .sign, .about')) if (one.scrollWidth > one.clientWidth) found.push(`文字超出 ${one.textContent}`);
          return found;
        });
        assert.deepEqual(problems, [], `${size.width} ${language} ${actions.at(-1)}`);
      }
  }
});
