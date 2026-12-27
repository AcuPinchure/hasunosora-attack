// 選角色與發動大招的流程。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARACTER_IDS } from '../src/config.js';
import { click, pause, play, screenOf, skip, title, until, winLevel } from './open-game.mjs';

test('選角色：下載時顯示百分比且不能按下一步，完成後換上並記住；重新載入後只下載那一位', { skip }, async (t) => {
  let release;
  const held = new Promise((done) => (release = done));
  const { page, errors, requests } = await title(t, {
    async prepare(page) {
      await page.setRequestInterception(true);
      page.on('request', async (request) => {
        if (/karin\./.test(request.url())) await held;
        request.continue();
      });
    },
  });
  const models = () => requests.filter((url) => /assets\/\w+\.\w+\.bin/.test(url)).map((url) => url.match(/assets\/(\w+)\./)[1]);
  assert.deepEqual(models().filter((id) => CHARACTER_IDS.includes(id)), ['ayumu']);
  await click(page, 'start');
  await click(page, 'play');
  await page.click('[data-character=karin]');
  assert.match(await page.$eval('.fetching', (text) => text.textContent), /0/);
  assert.equal(await page.$eval('[data-action=choose]', ({ disabled }) => disabled), true);
  assert.equal(await page.evaluate(() => __app.save.data.character), 'ayumu');
  await click(page, 'back'); // 途中離開就取消
  await click(page, 'play');
  assert.equal(await page.$('.fetching'), null);
  release();
  await page.click('[data-character=karin]');
  await page.waitForFunction(() => __app.save.data.character === 'karin');
  assert.equal(await page.evaluate(() => __app.showcase.character), 'karin');
  assert.equal(await page.$eval('.about .power span', (name) => name.textContent), 'スターライト・ランウェイ');
  await click(page, 'choose');
  assert.equal(await screenOf(page), 'weapons');
  requests.length = 0;
  await page.reload();
  await until(page, 'title');
  assert.equal(await page.evaluate(() => __app.character), 'karin');
  assert.deepEqual(models().filter((id) => CHARACTER_IDS.includes(id)), ['karin']);
  assert.deepEqual(errors, []);
});

test('角色下載失敗：說明原因、留在原本的角色，重試後成功', { skip }, async (t) => {
  let failures = 1;
  const { page } = await title(t, {
    async prepare(page) {
      await page.setRequestInterception(true);
      page.on('request', (request) => (/mia\./.test(request.url()) && failures-- > 0 ? request.respond({ status: 503, body: '' }) : request.continue()));
    },
  });
  await click(page, 'start');
  await click(page, 'play');
  await page.click('[data-character=mia]');
  await page.waitForSelector('.trouble');
  assert.match(await page.$eval('.trouble', (text) => text.textContent), /503/);
  assert.equal(await page.evaluate(() => __app.save.data.character), 'ayumu');
  await page.click('.about [data-character=mia]');
  await page.waitForFunction(() => __app.save.data.character === 'mia');
  assert.equal(await page.$('.trouble'), null);
});

test('暫停時換角色再返回：戰況與場上的角色不變；重新開始也是原本的角色；出擊才換人', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await click(page, 'pause');
  await click(page, 'changeCharacter');
  await page.evaluate(() => __app.choose('lanzhu'));
  const zombies = await page.evaluate(() => __app.game.zombies.length);
  await click(page, 'back');
  assert.equal(await screenOf(page), 'paused');
  assert.deepEqual(await page.evaluate(() => [__app.character, __app.game.zombies.length]), ['ayumu', zombies]);
  await click(page, 'restart');
  assert.equal(await page.evaluate(() => __app.game.character), 'ayumu');
  await click(page, 'pause');
  await click(page, 'changeCharacter');
  await click(page, 'choose');
  await click(page, 'depart');
  assert.deepEqual(await page.evaluate(() => [__app.character, __app.game.character]), ['lanzhu', 'lanzhu']);
  assert.deepEqual(errors, []);
});

test('輪流換過 12 位：留著的模型不超過 3 位，記憶體不一直增加', { skip }, async (t) => {
  const { page, errors } = await play(t);
  const tour = () => page.evaluate(async (ids) => {
    const { flow, choose, stage } = window.__app;
    for (const id of ids) {
      ['pause', 'changeCharacter'].forEach((action) => flow.send(action));
      await choose(id);
      ['choose', 'depart'].forEach((action) => flow.send(action));
    }
    const { geometries, textures } = stage.renderer.info.memory;
    return { models: __app.models.length, geometries, textures };
  }, CHARACTER_IDS);
  const first = await tour();
  const second = await tour();
  assert.ok(first.models <= 3 && second.models <= 3);
  assert.ok(second.geometries <= first.geometries + 2, JSON.stringify([first, second]));
  assert.ok(second.textures <= first.textures + 14, JSON.stringify([first, second]));
  assert.deepEqual(errors, []);
});

test('按 E 發動：動畫播放時遊戲停住、可以暫停，再按 E 跳過，之後大招才開始', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await click(page, 'fill');
  await page.waitForFunction(() => document.querySelector('.hud').dataset.charge === 'ready');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.cutin.active);
  await pause(100);
  const read = () => page.evaluate(() => ({ time: __app.game.power?.time, cut: __app.cutin.time, mark: document.documentElement.dataset.cutin ?? null }));
  const before = await read();
  await page.waitForFunction((cut) => __app.cutin.time > cut, {}, before.cut);
  assert.equal((await read()).time, before.time); // 規則停著
  await page.keyboard.press('Escape');
  await until(page, 'paused');
  assert.equal(await page.$eval('.cutin', ({ hidden }) => hidden), true);
  const stopped = await read();
  await pause(150);
  assert.equal((await read()).cut, stopped.cut);
  await click(page, 'resume');
  await page.waitForFunction(() => __app.cutin.time > __app.cutin.timing.open + 0.05);
  assert.equal((await read()).mark, 'neon');
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => !__app.cutin.active && __app.game.power?.time > 0.3);
  assert.equal((await read()).mark, null);
  assert.deepEqual(errors, []);
});

test('動畫自己播完會接回戰鬥；命中時黑白一次，設定關掉就沒有', { skip }, async (t) => {
  const { page, errors } = await play(t, { character: 'setsuna' });
  const flashes = async () => {
    await page.evaluate(() => {
      window.__flashes = 0;
      window.__watch?.disconnect();
      let on = false;
      window.__watch = new MutationObserver(() => {
        const now = document.documentElement.classList.contains('impact');
        if (now && !on) window.__flashes++;
        on = now;
      });
      window.__watch.observe(document.documentElement, { attributes: true, attributeFilter: ['class'] });
    });
    await page.evaluate(() => (__app.game.player.hp = 100));
    await click(page, 'fill');
    await page.keyboard.press('KeyE');
    await page.waitForFunction(() => __app.cutin.active);
    await page.waitForFunction(() => !__app.cutin.active && __app.game.power === null, { timeout: 8000 });
    await pause(150);
    return page.evaluate(() => window.__flashes);
  };
  assert.equal(await flashes(), 1);
  await page.evaluate(() => __app.save.update({ impact: 'off' }));
  assert.equal(await flashes(), 0);
  assert.deepEqual(errors, []);
});

test('觸控：左手按著移動時，右手按 ★ 發動；集滿前按了沒有作用', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 844, height: 390, touch: true });
  const at = await page.$eval('.super', (star) => {
    const { left, top, width, height } = star.getBoundingClientRect();
    return [left + width / 2, top + height / 2];
  });
  const stick = await page.touchscreen.touchStart(120, 300);
  const press = async () => {
    const finger = await page.touchscreen.touchStart(...at);
    await pause(60);
    await finger.end();
  };
  await press();
  await pause(60);
  assert.equal(await page.evaluate(() => __app.game.power), null);
  await page.evaluate(() => (__app.game.charge = 1000));
  await page.waitForFunction(() => !document.querySelector('.super').disabled);
  await press();
  await page.waitForFunction(() => __app.cutin.active);
  await stick.end();
  assert.deepEqual(errors, []);
});

test('大招進行中暫停、重新開始：動畫、特效與黑白都清掉', { skip }, async (t) => {
  const { page, errors } = await play(t, { character: 'emma' });
  await page.evaluate(() => (__app.game.charge = 1000));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.cutin.active);
  await click(page, 'pause');
  await click(page, 'restart');
  const clean = () => page.evaluate(() => ({ cutin: __app.cutin.active, mark: document.documentElement.dataset.cutin ?? null, view: document.querySelector('.cutin').hidden, power: __app.power.alive(), charge: __app.game.charge }));
  const none = { cutin: false, mark: null, view: true, power: false, charge: 0 };
  assert.deepEqual(await clean(), none);
  await page.waitForFunction(() => __app.game.player.state === 'active');
  await page.evaluate(() => (__app.game.charge = 1000));
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.cutin.time > 0.6);
  await page.keyboard.press('KeyE');
  await page.waitForFunction(() => __app.power.alive() && __app.game.power?.time > 1);
  await page.evaluate(() => ['pause', 'restart'].forEach((action) => __app.flow.send(action)));
  assert.deepEqual(await clean(), none);
  assert.deepEqual(errors, []);
});

test('過關後繼續練習：集滿時集氣條發亮、★ 可以按', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 844, height: 390, touch: true });
  await page.evaluate(() => (__app.game.player.safe = true));
  await winLevel(page);
  await until(page, 'cleared');
  await page.evaluate(() => {
    __app.flow.send('keepPlaying');
    __app.game.charge = 1000;
  });
  await page.waitForFunction(() => __app.game.player.state === 'active');
  await pause(150);
  assert.deepEqual(await page.evaluate(() => [document.querySelector('.super').disabled, document.querySelector('.hud').dataset.charge]), [false, 'ready']);
  assert.deepEqual(errors, []);
});

test('黑白的那一格：很慢的裝置也看得到，暫停時不會留在畫面上', { skip }, async (t) => {
  const { page } = await play(t, { character: 'setsuna' });
  const seen = await page.evaluate(() => {
    const { game, step, stage, cutin, flow } = window.__app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 0, z: 0 }, aim: 0, presses: 0, held: false, auto: false };
    const on = () => document.documentElement.classList.contains('impact');
    game.charge = 1000;
    step(0.1, { ...still, power: true });
    cutin.stop();
    let frames = 0;
    for (let i = 0; i < 10 && !on(); i++) step(0.1, still);
    if (on()) frames++;
    flow.send('pause');
    return { frames, paused: on() };
  });
  assert.deepEqual(seen, { frames: 1, paused: false });
});

test('發動的同一刻過關：大招已取消，不播動畫', { skip }, async (t) => {
  const { page, errors } = await play(t);
  const seen = await page.evaluate(() => {
    const { game, step, stage, cutin } = window.__app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 0, z: 0 }, aim: 0, presses: 0, held: false, auto: false };
    game.charge = 1000;
    const real = game.step;
    game.step = (...args) => {
      const events = real(...args);
      if (events.some(({ type }) => type === 'power')) game.knockOut(); // 同一格內大招就被取消
      return events;
    };
    step(1 / 60, { ...still, power: true });
    return { power: game.power, cutin: cutin.active };
  });
  assert.deepEqual(seen, { power: null, cutin: false });
  assert.deepEqual(errors, []);
});
