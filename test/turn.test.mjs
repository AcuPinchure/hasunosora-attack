// 手機直向又鎖定螢幕方向時，把畫面轉 90 度來玩。以正式打包的頁面測試。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { countShots, pause, play, playerOf, screenOf, skip, title } from './open-game.mjs';

const TALL = { width: 390, height: 844, touch: true };
const turnedOn = (page) => page.evaluate(() => 'turned' in document.documentElement.dataset);
const covered = (page) => page.$eval('.rotate', (element) => getComputedStyle(element).display !== 'none');
const view = (page, width, height) => page.setViewport({ width, height, isMobile: true, hasTouch: true });
// 遊戲畫面的座標 → 實體螢幕的座標
const at = (x, y, width = 390) => [width - y, x];
async function turn(page) {
  await page.tap('.rotate button');
  await page.waitForFunction(() => 'turned' in document.documentElement.dataset);
}
// 遊戲畫面座標中的方框
const boxOf = (page, selector) => page.$eval(selector, (element) => {
  const { left, top, right, width, height } = element.getBoundingClientRect();
  return 'turned' in document.documentElement.dataset ? { x: top, y: innerWidth - right, width: height, height: width } : { x: left, y: top, width, height };
});
async function drag(page, [x, y], [dx, dy], { steps = 8, hold = 100 } = {}) {
  const finger = await page.touchscreen.touchStart(...at(x, y));
  for (let i = 1; i <= steps; i++) await finger.move(...at(x + (dx * i) / steps, y + (dy * i) / steps));
  await pause(hold);
  await finger.end();
}

test('直向：提示上有按鈕，按了整個畫面轉 90 度並記住；真的轉成橫向就恢復原樣', { skip }, async (t) => {
  const { page, errors } = await title(t, TALL);
  assert.deepEqual([await covered(page), await turnedOn(page)], [true, false]);
  await turn(page);
  assert.equal(await covered(page), false);
  assert.equal(await screenOf(page), 'title'); // 按鈕後面的選單沒有被按到
  const size = await page.$eval('#stage', (canvas) => { const { left, top, width, height } = canvas.getBoundingClientRect(); return [left, top, width, height, canvas.clientWidth, canvas.clientHeight, canvas.width > canvas.height]; });
  assert.deepEqual(size.map((n) => (typeof n === 'number' ? Math.round(n) : n)), [0, 0, 390, 844, 844, 390, true]);
  await view(page, 844, 390);
  await page.waitForFunction(() => !('turned' in document.documentElement.dataset));
  assert.equal(await page.$eval('#stage', (canvas) => canvas.width > canvas.height && canvas.getBoundingClientRect().width === 844), true);
  await view(page, 390, 844);
  await page.waitForFunction(() => 'turned' in document.documentElement.dataset);
  await page.reload();
  await page.waitForFunction(() => window.__app?.flow.screen === 'title', { timeout: 15000 });
  assert.deepEqual([await turnedOn(page), await covered(page)], [true, false]);
  assert.deepEqual(errors, []);
});

test('遊玩中轉成直向會先暫停；轉過畫面之後可以繼續，不會再被暫停', { skip }, async (t) => {
  const { page } = await play(t, { width: 844, height: 390, touch: true });
  await view(page, 390, 844);
  await page.waitForFunction(() => window.__app.flow.screen === 'paused');
  await turn(page);
  await page.tap('[data-action=resume]');
  await pause(200);
  assert.equal(await screenOf(page), 'playing');
});

const ROUTES = {
  title: [], levels: ['start'], settings: ['openSettings'], credits: ['openCredits'], characters: ['start', 'play'], weapons: ['start', 'play', 'choose'], playing: ['start', 'play', 'choose', 'depart'],
  paused: ['start', 'play', 'choose', 'depart', 'pause'], cleared: ['start', 'play', 'choose', 'depart', 'clearShown'], downed: ['start', 'play', 'choose', 'depart', 'downShown'],
};
for (const [width, height] of [[844, 390], [568, 320], [1180, 820]])
  test(`${width}×${height}：轉過的畫面和真正的橫向，每個畫面的版面都相同`, { skip }, async (t) => {
    const { page } = await title(t, { width, height, touch: true });
    const measure = () => page.evaluate(async (routes) => {
      const { flow } = window.__app;
      const turned = 'turned' in document.documentElement.dataset;
      const seen = {};
      for (const [screen, actions] of Object.entries(routes)) {
        while (flow.screen !== 'title') ['pause', 'toLevels', 'back'].forEach((action) => flow.send(action));
        actions.forEach((action) => flow.send(action));
        if (flow.screen !== screen) throw new Error(`${screen} 到不了`);
        for (const one of document.getAnimations()) if (one.effect.getTiming().iterations === 1) one.finish();
        document.querySelectorAll('.screen, .rack, .about').forEach((box) => (box.scrollTop = 0));
        [...document.querySelectorAll('#ui *')].filter((element) => !element.closest('.rotate, .super, kbd')).forEach((element, i) => {
          const { left, top, right, width, height } = element.getBoundingClientRect();
          const box = turned ? [top, innerWidth - right, height, width] : [left, top, width, height];
          if (width && height) seen[`${screen} ${i} ${element.tagName}.${element.className}`] = box;
        });
      }
      while (flow.screen !== 'title') ['pause', 'toLevels', 'back'].forEach((action) => flow.send(action));
      return seen;
    }, ROUTES);
    const flat = await measure();
    await view(page, height, width);
    await turn(page);
    const tilted = await measure();
    assert.deepEqual(Object.keys(tilted), Object.keys(flat));
    assert.ok(Object.keys(flat).length > 150);
    for (const [name, box] of Object.entries(flat)) box.forEach((value, i) => assert.ok(Math.abs(value - tilted[name][i]) < 1, `${name}：${box.map(Math.round)} / ${tilted[name].map(Math.round)}`));
  });

test('轉過的畫面：左右搖桿的位置與方向都跟著轉', { skip }, async (t) => {
  const { page, errors } = await title(t, TALL);
  await turn(page);
  await page.evaluate(() => ['start', 'play', 'choose', 'depart'].forEach((action) => window.__app.flow.send(action)));
  await page.waitForFunction(() => window.__app.game.player.state === 'active');
  await countShots(page);
  const left = await page.touchscreen.touchStart(...at(150, 250));
  const right = await page.touchscreen.touchStart(...at(700, 250));
  await left.move(...at(150, 200));
  await right.move(...at(760, 250));
  await pause(700);
  const { x, z, aim } = await playerOf(page);
  assert.ok(x < -0.8 && z < -0.8, `${x}, ${z}`); // 往畫面上方
  assert.ok(Math.abs(aim - (3 * Math.PI) / 4) < 1e-6); // 朝畫面右方
  assert.ok((await page.evaluate(() => window.__shots)) >= 3);
  const base = await boxOf(page, '.stick[data-side=move]');
  assert.ok(Math.abs(base.x - 150) < 1 && Math.abs(base.y - 250) < 1, JSON.stringify(base)); // 搖桿畫在手指按下的地方
  await left.end();
  await right.end();
  assert.deepEqual(errors, []);
});

test('轉過的畫面：順著畫面捲動名單，不會誤按；輕點才會選', { skip }, async (t) => {
  const { page } = await title(t, TALL);
  await turn(page);
  await page.evaluate(() => ['start', 'play', 'choose'].forEach((action) => window.__app.flow.send(action)));
  await page.waitForFunction(() => document.getAnimations().every((one) => !/^from-/.test(one.animationName)));
  await page.$eval('.rack', (rack) => (rack.style.maxHeight = '90px'));
  const top = () => page.$eval('.rack', (rack) => rack.scrollTop);
  const weapon = () => page.evaluate(() => window.__app.save.data.weapon);
  const before = await weapon();
  const { x, y, height } = await boxOf(page, '.rack .sign:nth-child(2)');
  const middle = [x + 30, y + height / 2];
  await drag(page, middle, [0, -60]);
  await pause(100);
  const there = await top();
  assert.ok(there > 45 && there < 75, `${there}`); // 停住才放開，不會繼續滑
  await drag(page, middle, [60, 0]);
  assert.equal(await top(), there); // 橫著滑不捲
  assert.equal(await weapon(), before);
  await page.$eval('.rack', (rack) => (rack.scrollTop = 0));
  await pause(600);
  await page.touchscreen.tap(...at(...middle));
  assert.notEqual(await weapon(), before);
});

test('轉過的畫面：拖曳音量、旋轉武器都順著畫面的方向', { skip }, async (t) => {
  const { page } = await title(t, TALL);
  await turn(page);
  await page.tap('[data-action=openSettings]');
  await page.waitForFunction(() => window.__app.flow.screen === 'settings');
  const { x, y, width, height } = await boxOf(page, '#volume');
  const volume = () => page.evaluate(() => window.__app.save.data.volume);
  const from = await volume();
  await drag(page, [x + width * from, y + height / 2], [-width * 0.4, 0]);
  assert.ok(Math.abs((await volume()) - (from - 0.4)) < 0.11, `${from} → ${await volume()}`);
  await page.evaluate(() => {
    ['back', 'start', 'play', 'choose'].forEach((action) => window.__app.flow.send(action));
    const { preview } = window.__app;
    window.__turns = [];
    const { rotate } = preview;
    preview.rotate = (...by) => { window.__turns.push(by); rotate(...by); };
  });
  await pause(600);
  await drag(page, [420, 200], [80, 0]);
  const [dx, dy] = await page.evaluate(() => window.__turns.reduce((sum, by) => [sum[0] + by[0], sum[1] + by[1]], [0, 0]));
  assert.ok(dx > 60 && Math.abs(dy) < 1, `${dx}, ${dy}`);
});
