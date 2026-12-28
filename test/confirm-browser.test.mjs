// 選角色與選武器按下「下一步」的動畫。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, screenOf, settled, skip, title } from './open-game.mjs';

test('選角色、選武器：轉一圈後才換頁；其間連點、拖曳與 Esc 都沒有作用', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await page.evaluate(() => ['start', 'play'].forEach((action) => __app.flow.send(action)));
  await page.evaluate(() => {
    window.__went = [];
    __app.flow.onChange(({ screen }) => window.__went.push([screen, performance.now()]));
  });
  assert.equal(await page.evaluate(() => __app.showcase.confirming), false);
  for (const [action, view, next, seconds] of [['choose', 'showcase', 'weapons', 1], ['depart', 'preview', 'playing', 2]]) {
    await settled(page);
    const { x, y } = await page.$eval(`[data-action=${action}]`, (button) => { const box = button.getBoundingClientRect(); return { x: box.x + 20, y: box.y + 10 }; });
    await page.evaluate(() => { window.__went = []; addEventListener('pointerdown', () => (window.__at ??= performance.now()), true); window.__at = undefined; });
    await page.mouse.click(x, y);
    await page.mouse.click(x, y);
    await page.keyboard.press('Escape');
    await page.keyboard.press('Enter');
    assert.equal(await page.evaluate((name) => __app[name].confirming, view), true);
    if (action === 'depart') {
      const shade = () => page.$eval('.shade', ({ style }) => Number(style.opacity));
      await page.waitForFunction(() => document.querySelector('.shade').style.opacity === '1');
      assert.equal(await screenOf(page), 'weapons', '全黑之後才進入地圖');
      assert.equal(await shade(), 1);
    }
    await page.waitForFunction((name) => __app.flow.screen === name, {}, next);
    const [went, at] = await page.evaluate(() => [window.__went, window.__at]);
    assert.equal(went.length, 1, JSON.stringify(went));
    const took = went[0][1] - at;
    assert.ok(took > seconds * 1000 - 150 && took < seconds * 1000 + 500, `${took}`); // 按下的那一格最多多算 0.1 秒
  }
  await pause(100);
  assert.equal(await screenOf(page), 'playing');
  assert.equal(await page.$eval('.shade', ({ style }) => Number(style.opacity)), 0);
  assert.equal(await page.$eval('.screen', ({ inert }) => inert), false);
  assert.deepEqual(errors, []);
});

test('出擊的動畫途中 WebGL 中斷：留在原頁，恢復後可以再出擊', { skip }, async (t) => {
  const { page } = await title(t);
  await page.evaluate(() => ['start', 'play', 'choose'].forEach((action) => __app.flow.send(action)));
  await settled(page);
  await page.click('[data-action=depart]');
  await page.evaluate(() => (window.__lose = __app.stage.renderer.getContext().getExtension('WEBGL_lose_context')).loseContext());
  await page.waitForFunction(() => document.documentElement.classList.contains('lost'));
  await page.waitForFunction(() => !__app.preview.confirming);
  assert.equal(await screenOf(page), 'weapons');
  assert.equal(await page.$eval('.shade', ({ style }) => Number(style.opacity)), 0);
  await page.evaluate(() => window.__lose.restoreContext());
  await page.waitForFunction(() => !document.documentElement.classList.contains('lost'));
  await page.click('[data-action=depart]');
  await page.waitForFunction(() => __app.flow.screen === 'playing');
});

test('換人時直接站著，不擺大招的姿勢', { skip }, async (t) => {
  const { page } = await title(t);
  await page.evaluate(() => ['start', 'play'].forEach((action) => __app.flow.send(action)));
  await page.evaluate(() => __app.choose('setsuna'));
  const seen = await page.evaluate(async () => {
    const held = new Set();
    for (let i = 0; i < 40; i++) {
      await new Promise(requestAnimationFrame);
      let shown = 0;
      __app.set.scene.traverse((part) => part.name === 'weapon' && part.visible && shown++);
      held.add(shown);
    }
    return [...held];
  });
  assert.deepEqual(seen, [2]); // 大招會收起武器；雙槍一直拿著
});

test('換到選武器：角色往左滑出、武器由右邊滑入，滑完才釋放角色；返回時反過來', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await page.evaluate(() => ['start', 'play'].forEach((action) => __app.flow.send(action)));
  const watch = (screen) => page.evaluate(async (name) => {
    const { set, showcase, flow } = window.__app;
    while (flow.screen !== name) await new Promise(requestAnimationFrame);
    const seen = [];
    do {
      await new Promise(requestAnimationFrame);
      seen.push([set.places.characters.position.x, set.places.weapons.position.x, showcase.character]);
    } while (set.sliding);
    await new Promise(requestAnimationFrame);
    return { seen, end: [set.places.characters.visible, set.places.weapons.visible, showcase.character] };
  }, screen);
  await settled(page);
  await page.click('[data-action=choose]');
  const there = await watch('weapons');
  assert.ok(there.seen.length > 5);
  assert.ok(there.seen.slice(0, -1).every(([who, weapon, id]) => who <= 0 && weapon >= 0 && id === 'ayumu'), JSON.stringify(there.seen));
  assert.deepEqual(there.end, [false, true, null]);
  await page.evaluate(() => __app.flow.send('back'));
  const back = await watch('characters');
  assert.ok(back.seen[0][0] < -1);
  assert.deepEqual(back.end, [true, false, 'ayumu']);
  // 滑到一半就折返，不會卡住
  await page.evaluate(() => ['choose', 'back', 'choose'].forEach((action) => __app.flow.send(action)));
  assert.deepEqual((await watch('weapons')).end, [false, true, null]);
  assert.deepEqual(errors, []);
});
