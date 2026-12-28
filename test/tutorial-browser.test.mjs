// 操作教學的畫面。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, pause, play, screenOf, skip, title } from './open-game.mjs';

const PHONE = { width: 568, height: 320, touch: true };
const stepOf = (page) => page.evaluate(() => __app.tutorial?.step ?? null);
const reach = (page, step) => page.waitForFunction((name) => (__app.tutorial?.step ?? null) === name, { timeout: 8000 }, step);
const visible = (page) => page.$eval('.tutorial', (element) => !element.hidden);
const textOf = (page) => page.$eval('.tutorial .card p', (text) => text.textContent);
const holes = (page) => page.$$eval('.tutorial mask .hole', (all) => all.map((hole) => hole.getBoundingClientRect()).filter(({ width }) => width).map(({ left, top, right, bottom }) => ({ left, top, right, bottom })));
const boxOf = (page, selector) => page.$eval(selector, (element) => { const { left, top, right, bottom } = element.getBoundingClientRect(); return { left, top, right, bottom }; });
const contains = (outer, inner) => outer.left <= inner.left + 1 && outer.top <= inner.top + 1 && outer.right >= inner.right - 1 && outer.bottom >= inner.bottom - 1;
// 直接推進到某一步
const jump = (page, step) => page.evaluate((name) => __app.teachFrom(name), step);

test('鍵盤滑鼠：從移動教到暫停，結束後才出現殭屍，之後不再出現', { skip }, async (t) => {
  const { page, errors } = await play(t, { tutorial: 'on' });
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  assert.match(await textOf(page), /W/);
  assert.equal((await holes(page)).length, 1); // 只有角色
  await page.keyboard.down('KeyD');
  await reach(page, 'aim');
  await page.keyboard.up('KeyD');
  await page.mouse.move(900, 200);
  await pause(50);
  await page.mouse.move(300, 600);
  await page.mouse.down();
  await reach(page, 'health');
  await page.mouse.up();
  await pause(50);
  assert.ok(contains((await holes(page))[0], await boxOf(page, '.hp')));
  await page.keyboard.press('Space'); // 空白鍵是攻擊
  assert.equal(await stepOf(page), 'health');
  await page.click('.tutorial [data-act=next]');
  await reach(page, 'power');
  await page.keyboard.press('Space');
  await pause(100);
  assert.equal(await stepOf(page), 'power');
  assert.ok(contains((await holes(page))[0], await boxOf(page, '.sp')));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.cutin.active);
  await pause(50);
  assert.equal(await visible(page), false);
  await page.evaluate(() => __app.cutin.skip());
  await page.keyboard.press('KeyE');
  await reach(page, 'effect');
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  assert.equal(await textOf(page), await page.evaluate(() => __app.i18n.t('power.ayumu.note')));
  assert.equal((await holes(page)).length, 0);
  await page.click('.tutorial [data-act=next]');
  await reach(page, 'weapon');
  assert.ok(contains((await holes(page))[0], await boxOf(page, '.gauge')));
  await page.keyboard.press('Enter');
  await reach(page, 'pause');
  assert.match(await textOf(page), /Esc/);
  assert.ok(contains((await holes(page))[0], await boxOf(page, '.tools [data-action=pause]')));
  assert.equal(await page.evaluate(() => __app.game.zombies.length), 0);
  await page.click('.tutorial [data-act=next]');
  await reach(page, null);
  await page.waitForFunction(() => __app.game.zombies.length >= 12);
  assert.equal(await visible(page), false);
  assert.deepEqual(await page.evaluate(() => [__app.save.data.tutorial, __app.game.charge, __app.game.player.hp, __app.save.data.best]), ['off', 0, 100, 0]);
  assert.deepEqual(errors, []);
});

test('觸控：搖桿、★ 都挖空，照著做就能前進', { skip }, async (t) => {
  const { page, errors } = await play(t, { ...PHONE, tutorial: 'on' });
  const client = await page.createCDPSession();
  const touch = (type, ...points) => client.send('Input.dispatchTouchEvent', { type, touchPoints: points.map(([x, y]) => ({ x, y, id: 1 })) });
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  assert.equal((await holes(page)).length, 2);
  assert.doesNotMatch(await textOf(page), /W/);
  await touch('touchStart', [95, 230]);
  await touch('touchMove', [140, 230]);
  await reach(page, 'aim');
  await touch('touchEnd');
  assert.equal((await holes(page)).length, 2);
  await touch('touchStart', [473, 230]);
  await touch('touchMove', [473, 180]);
  await pause(100);
  await touch('touchMove', [520, 230]);
  await reach(page, 'health');
  await touch('touchEnd');
  const [x, y] = await page.$eval('.tutorial [data-act=next]', (button) => { const box = button.getBoundingClientRect(); return [box.x + box.width / 2, box.y + box.height / 2]; });
  await page.touchscreen.tap(x, y);
  await reach(page, 'power');
  await pause(100);
  const star = await boxOf(page, '.super');
  assert.ok((await holes(page)).some((hole) => contains(hole, star)));
  await page.touchscreen.tap((star.left + star.right) / 2, (star.top + star.bottom) / 2);
  await page.waitForFunction(() => __app.cutin.active);
  await page.evaluate(() => __app.input.pressPower());
  await reach(page, 'effect');
  assert.deepEqual(errors, []);
});

test('跳過：依勾選決定下次還要不要出現；再來一次與繼續不會出現', { skip }, async (t) => {
  const { page } = await play(t, { tutorial: 'on' });
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  assert.equal(await page.$eval('.tutorial [role=checkbox]', (box) => box.ariaChecked), 'true');
  await page.click('.tutorial [role=checkbox]');
  assert.equal(await page.$eval('.tutorial [role=checkbox]', (box) => box.ariaChecked), 'false');
  await page.click('.tutorial [data-act=skip]');
  await page.waitForFunction(() => __app.game.zombies.length >= 12);
  assert.equal(await page.evaluate(() => __app.save.data.tutorial), 'on');
  await page.evaluate(() => __app.game.knockOut());
  await page.waitForFunction(() => __app.flow.screen === 'downed');
  await page.evaluate(() => __app.flow.send('restart'));
  await page.waitForFunction(() => __app.game.player.state === 'active');
  assert.equal(await stepOf(page), null);
  await page.evaluate(() => ['pause', 'changeWeapon', 'depart'].forEach((action) => __app.flow.send(action)));
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden); // 重新出擊又出現，預設勾選
  assert.equal(await page.$eval('.tutorial [role=checkbox]', (box) => box.ariaChecked), 'true');
  await page.click('.tutorial [data-act=skip]');
  assert.equal(await page.evaluate(() => __app.save.data.tutorial), 'off');
});

test('途中暫停再繼續留在同一步；重新開始由第一步教起；離開後不留下遮罩', { skip }, async (t) => {
  const { page, errors } = await play(t, { tutorial: 'on' });
  await jump(page, 'weapon');
  await click(page, 'pause');
  assert.equal(await visible(page), false);
  await click(page, 'resume');
  await pause(100);
  assert.deepEqual([await stepOf(page), await visible(page)], ['weapon', true]);
  await jump(page, 'power');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.cutin.active);
  await page.keyboard.press('Escape');
  await page.evaluate(() => __app.flow.send('restart'));
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  assert.deepEqual(await page.evaluate(() => [__app.tutorial.step, __app.cutin.active, __app.game.power, __app.game.charge]), ['move', false, null, 0]);
  await page.evaluate(() => ['pause', 'toLevels'].forEach((action) => __app.flow.send(action)));
  await pause(100);
  assert.deepEqual([await visible(page), await stepOf(page), await screenOf(page)], [false, null, 'levels']);
  assert.equal(await page.evaluate(() => __app.save.data.tutorial), 'on');
  assert.equal(await page.evaluate(() => getComputedStyle(document.querySelector('.goal')).visibility), 'visible');
  assert.deepEqual(errors, []);
});

test('途中由鍵盤換成觸控：說明與挖空跟著換，進度保留', { skip }, async (t) => {
  const { page } = await play(t, { tutorial: 'on' });
  await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
  await page.keyboard.down('KeyD');
  await pause(350);
  await page.keyboard.up('KeyD');
  const before = await textOf(page);
  const client = await page.createCDPSession();
  await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: 200, y: 500 }] });
  await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await pause(100);
  assert.notEqual(await textOf(page), before);
  assert.deepEqual([await stepOf(page), (await holes(page)).length], ['move', 2]);
});

test('每一步在各種畫面、三種語言都放得下，不擋住要教的東西與按鈕', { skip }, async (t) => {
  for (const size of [PHONE, { width: 667, height: 375, touch: true }, { width: 844, height: 390, touch: true }, { width: 1280, height: 720 }, { width: 960, height: 950 }, { width: 800, height: 900 }, { width: 600, height: 800 }, { width: 1024, height: 768 }, { width: 1024, height: 768, touch: true }, { width: 1280, height: 1024 }]) {
    // 各為一個子測試，測完就關掉 Chrome；全部留到最後才關會拖垮同時在跑的測試
    await t.test(`${size.width}×${size.height}${size.touch ? ' 觸控' : ''}`, async (t) => {
      const { page } = await play(t, { ...size, tutorial: 'on', weapon: 'smg' });
      await page.waitForFunction(() => !document.querySelector('.tutorial').hidden);
      const problems = await page.evaluate(async () => {
        const found = [];
        const frame = () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
        for (const language of ['ja', 'en', 'zh-Hant'])
          for (const step of ['move', 'aim', 'health', 'power', 'effect', 'weapon', 'pause']) {
            __app.i18n.set(language);
            __app.teachFrom(step);
            await frame();
            const box = (one) => one.getBoundingClientRect();
            const meet = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
            const [card, foot] = ['.card', '.foot'].map((name) => box(document.querySelector(`.tutorial ${name}`)));
            const where = `${language} ${step}`;
            for (const [name, one] of [['卡片', card], ['底部', foot]]) if (one.left < 0 || one.top < 0 || one.right > innerWidth || one.bottom > innerHeight) found.push(`${where} ${name}超出畫面`);
            const words = box(document.querySelector('.tutorial .card p'));
            if (words.left < card.left || words.right > card.right || card.width < 180) found.push(`${where} 說明擠在一起`);
            const spot = innerHeight / 2 - box(document.querySelector('.tutorial')).top;
            if (['move', 'aim'].includes(step) && card.bottom > spot - (0.9 / 7.4) * innerHeight) found.push(`${where} 蓋住角色`);
            if (meet(card, foot)) found.push(`${where} 卡片與底部重疊`);
            const holes = [...document.querySelectorAll('.tutorial mask .hole')].map(box).filter(({ width }) => width);
            if (!holes.length && step !== 'effect') found.push(`${where} 沒有挖空`);
            for (const hole of holes) for (const [name, one] of [['卡片', card], ['底部', foot]]) if (meet(hole, one)) found.push(`${where} ${name}蓋住要教的`);
            for (const button of document.querySelectorAll('.super, .tools [data-action=pause]')) if (box(button).width && (meet(box(button), foot) || meet(box(button), card))) found.push(`${where} 蓋住 ${button.className}`);
            if (__app.input.mode === 'touch') {
              for (const stick of document.querySelectorAll('.stick')) {
                const { left: x, top: y } = box(stick);
                if (meet({ left: x - 56, right: x + 56, top: y - 56, bottom: y + 56 }, foot)) found.push(`${where} 底部蓋住搖桿`);
              }
            }
            for (const part of document.querySelectorAll('.tutorial :is(p, button)')) if (part.scrollWidth > part.clientWidth + 1) found.push(`${where} 文字超出`);
          }
        return found;
      });
      assert.deepEqual(problems, []);
    });
  }
});

test('設定裡可以重新打開教學，按了沒有聲音', { skip }, async (t) => {
  const { page } = await title(t);
  await click(page, 'openSettings');
  const read = () => page.$eval('[data-tutorial]', (box) => [box.getAttribute('role'), box.ariaChecked]);
  assert.deepEqual(await read(), ['checkbox', 'false']);
  await page.evaluate(() => { window.__played = 0; __app.audio.play = () => window.__played++; });
  await page.click('[data-tutorial]');
  assert.deepEqual(await read(), ['checkbox', 'true']);
  assert.deepEqual(await page.evaluate(() => [__app.save.data.tutorial, window.__played]), ['on', 0]);
  await page.click('[data-tutorial]');
  assert.deepEqual(await read(), ['checkbox', 'false']);
});

test('12 位的大招在沒有殭屍時都能完成教學', { skip }, async (t) => {
  const { page, errors } = await play(t, { tutorial: 'on' });
  const seen = await page.evaluate(async () => {
    const { flow, save, choose, step, stage } = __app;
    stage.renderer.setAnimationLoop(null);
    const input = { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false };
    const all = {};
    for (const id of ['ayumu', 'setsuna', 'ai', 'kasumi', 'shizuku', 'rina', 'kanata', 'emma', 'karin', 'shioriko', 'mia', 'lanzhu']) {
      save.update({ tutorial: 'on' }); // 上一位教完就關掉了
      flow.send('pause');
      flow.send('changeCharacter');
      await choose(id);
      ['choose', 'depart'].forEach((action) => flow.send(action));
      for (let i = 0; i < 45; i++) step(1 / 60, input);
      __app.teachFrom('power');
      step(1 / 60, { ...input, power: true });
      __app.cutin.stop();
      for (let i = 0; i < 60 * 4 && __app.tutorial.step === 'power'; i++) step(1 / 60, input);
      const { step: at } = __app.tutorial;
      __app.teachFrom('pause');
      document.querySelector('.tutorial [data-act=next]').click();
      for (let i = 0; i < 150; i++) step(1 / 60, input); // 收尾的粒子散完
      const { game, power } = __app;
      all[id] = [at, __app.tutorial, game.power, power.alive(), game.player.hp, game.charge, game.zombies.length >= 12, game.held];
    }
    return all;
  });
  for (const [id, values] of Object.entries(seen)) assert.deepEqual(values, ['effect', null, null, false, 100, 0, true, 'pistol'], id);
  assert.deepEqual(errors, []);
});

test('米雅的巨大球棒在說明武器輪廓之前收起來，輪廓與說明才是同一把', { skip }, async (t) => {
  const { page } = await play(t, { tutorial: 'on', weapon: 'smg', character: 'mia' });
  const seen = await page.evaluate(() => {
    const { step, stage, teachFrom } = __app;
    stage.renderer.setAnimationLoop(null);
    const input = { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false };
    teachFrom('power');
    step(1 / 60, { ...input, power: true });
    __app.cutin.stop();
    let big = false;
    for (let i = 0; i < 240 && __app.tutorial.step === 'power'; i++) {
      step(1 / 60, input);
      big ||= __app.game.held === 'bat';
    }
    document.querySelector('.tutorial [data-act=next]').click();
    step(1 / 60, input);
    return [big, __app.tutorial.step, __app.game.held, document.querySelector('.gauge').dataset.held];
  });
  assert.deepEqual(seen, [true, 'weapon', 'smg', 'smg']);
});

test('大招說明：12 位的文字在各種畫面、三種語言都放得下，不蓋住角色', { skip }, async (t) => {
  for (const size of [PHONE, { width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 600, height: 800 }])
    await t.test(`${size.width}×${size.height}`, async (t) => {
      const { page } = await play(t, { ...size, tutorial: 'on' });
      const problems = await page.evaluate(async () => {
        const found = [];
        const { i18n, teachFrom } = __app;
        for (const language of ['ja', 'en', 'zh-Hant']) {
          i18n.set(language);
          teachFrom('effect');
          await new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done)));
          const card = document.querySelector('.tutorial .card');
          const head = innerHeight * (0.475 - 0.6 / 7.4);
          for (const id of ['ayumu', 'setsuna', 'ai', 'kasumi', 'shizuku', 'rina', 'kanata', 'emma', 'karin', 'shioriko', 'mia', 'lanzhu']) {
            card.querySelector('p').textContent = i18n.t(`power.${id}.note`);
            const box = card.getBoundingClientRect();
            const feet = innerHeight * (0.475 + 0.68 / 7.4);
            if (box.top < feet && box.bottom > head) found.push(`${language} ${id} 蓋住 ${Math.round(box.bottom - head)}`);
            for (const part of card.querySelectorAll('p')) if (part.scrollWidth > part.clientWidth + 1) found.push(`${language} ${id} 超出`);
          }
        }
        return found;
      });
      assert.deepEqual(problems, []);
    });
});
