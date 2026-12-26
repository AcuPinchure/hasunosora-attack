// 試煉的畫面。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, open, pause, play, skip, until } from './open-game.mjs';

const goalOf = (page) => page.$eval('.goal', (goal) => goal.textContent);

test('升階：跳出提示，之後自己消失；數字跟著更新', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.evaluate(() => __app.i18n.set('zh-Hant'));
  await page.waitForFunction(() => document.querySelector('.goal').textContent.endsWith('第 1 階'));
  await click(page, 'skip');
  await page.waitForFunction(() => !document.querySelector('.banner').hidden);
  assert.equal(await page.$eval('.banner b', (text) => text.textContent), '第 2 階');
  assert.match(await goalOf(page), /^打倒 1\d\d 隻・第 2 階$/);
  await page.evaluate(() => (__app.game.player.safe = true));
  await page.waitForFunction(() => document.querySelector('.banner').hidden, { timeout: 5000 });
  for (let i = 0; i < 9; i++) await page.evaluate(() => __app.game.skipTo(__app.game.progress.done + 100));
  await page.waitForFunction(() => document.querySelector('.banner b').textContent === '最終階');
  assert.deepEqual(errors, []);
});

test('倒下後顯示成績與新紀錄；沒有超過就顯示最佳；選關畫面也看得到', { skip }, async (t) => {
  const { page, errors } = await play(t);
  await page.evaluate(() => __app.i18n.set('zh-Hant'));
  const fall = async (kills) => {
    await page.evaluate((count) => {
      __app.game.skipTo(count);
      __app.game.knockOut();
    }, kills);
    await until(page, 'downed');
    await pause(600);
    return page.$$eval('.result p', (lines) => lines.map(({ textContent }) => textContent));
  };
  assert.deepEqual(await fall(230), ['打倒 230 隻（第 3 階）', '新紀錄！']);
  await click(page, 'restart');
  await page.waitForFunction(() => __app.game.player.state === 'active');
  assert.deepEqual(await fall(120), ['打倒 120 隻（第 2 階）', '最佳紀錄 230 隻']);
  await click(page, 'changeWeapon');
  await click(page, 'back');
  await pause(600); // 剛跳出時不接受點擊
  assert.equal((await page.$$('.result p')).length, 2); // 看完武器回來，成績還在
  await click(page, 'toLevels');
  assert.equal(await page.$eval('[data-level=trial] small', (text) => text.textContent), '最佳紀錄 230 隻');
  await page.reload();
  await until(page, 'title');
  assert.equal(await page.evaluate(() => __app.save.data.best), 230);
  assert.deepEqual(errors, []);
});

test('中途離開也留下紀錄；用過測試按鈕的不算', { skip }, async (t) => {
  const { page } = await play(t);
  await page.evaluate(() => __app.game.skipTo(150));
  await click(page, 'pause');
  await click(page, 'restart');
  const best = await page.evaluate(() => __app.save.data.best);
  assert.ok(best >= 150 && best < 160, `${best}`);
  await page.waitForFunction(() => __app.game.player.state === 'active');
  await click(page, 'skip');
  await click(page, 'skip');
  await click(page, 'pause');
  await click(page, 'toLevels');
  assert.equal(await page.evaluate(() => __app.save.data.best), best);
});

test('測試按鈕平常看不到，網址加 ?debug 才有', { skip }, async (t) => {
  for (const [path, shown] of [['', false], ['?debug', true]]) {
    const { page } = await open(t, { path });
    await page.waitForSelector('[data-action=start]', { timeout: 15000 });
    assert.equal((await page.$('[data-action=hurt]')) !== null, shown, path);
    assert.equal((await page.$('.hud [data-action=pause]')) !== null, true);
    assert.equal(await page.evaluate(() => typeof window.__app), 'undefined');
  }
});

test('被包圍時頭頂出現箭頭，散開後消失', { skip }, async (t) => {
  const { page } = await play(t);
  const seen = await page.evaluate(() => {
    const { game, step, stage } = __app;
    stage.renderer.setAnimationLoop(null);
    const still = { move: { x: 0, z: 0 }, aim: 0, presses: 0, held: false, auto: false };
    const arrow = () => stage.scene.getObjectByName('beacon').visible;
    for (let i = 0; i < 40; i++) step(1 / 60, still);
    const before = arrow();
    game.player.safe = true;
    game.zombies.forEach((zombie, i) => Object.assign(zombie, { x: Math.sin(i) * 1.2, z: Math.cos(i) * 1.2 }));
    step(1 / 60, still);
    const during = arrow();
    for (const zombie of game.zombies) zombie.x = 12;
    step(1 / 60, still);
    return [before, during, arrow()];
  });
  assert.deepEqual(seen, [false, true, false]);
});
