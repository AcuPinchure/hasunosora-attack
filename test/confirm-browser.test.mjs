// 選角色與選武器按下「下一步」的動畫。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { pause, screenOf, skip, title } from './open-game.mjs';

test('選角色、選武器：轉一圈後才換頁；其間連點、拖曳與 Esc 都沒有作用', { skip }, async (t) => {
  const { page, errors } = await title(t);
  await page.evaluate(() => ['start', 'play'].forEach((action) => __app.flow.send(action)));
  await page.evaluate(() => {
    window.__went = [];
    __app.flow.onChange(({ screen }) => window.__went.push([screen, performance.now()]));
  });
  assert.equal(await page.evaluate(() => __app.showcase.confirming), false);
  for (const [action, view, next, seconds] of [['choose', 'showcase', 'weapons', 1.5], ['depart', 'preview', 'playing', 4.5]]) {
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
      __app.showcase.scene.traverse((part) => part.name === 'weapon' && part.visible && shown++);
      held.add(shown);
    }
    return [...held];
  });
  assert.deepEqual(seen, [2]); // 大招會收起武器；雙槍一直拿著
});

test('換頁的那一格不會畫出空的展示台', { skip }, async (t) => {
  const { page } = await title(t);
  await page.evaluate(() => ['start', 'play'].forEach((action) => __app.flow.send(action)));
  await page.evaluate(() => {
    window.__empty = 0;
    const { showcase } = __app;
    const { render } = showcase;
    showcase.render = () => { if (!showcase.character) window.__empty++; render(); };
  });
  await page.click('[data-action=choose]');
  await page.waitForFunction(() => __app.flow.screen === 'weapons');
  await pause(100);
  assert.equal(await page.evaluate(() => window.__empty), 0);
});
