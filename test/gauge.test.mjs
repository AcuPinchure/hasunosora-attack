// 右上角的武器輪廓。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_IDS } from '../src/config.js';
import { play, skip } from './open-game.mjs';

const start = (page) => page.evaluate(() => {
  const app = window.__app;
  app.stage.renderer.setAnimationLoop(null);
  window.__run = (seconds, more) => {
    for (let i = 0; i < seconds * 60; i++) {
      app.game.zombies.length = 0;
      app.step(1 / 60, { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false, ...more });
    }
    const gauge = document.querySelector('.gauge');
    const label = gauge.querySelector('b');
    return { share: Number(gauge.style.getPropertyValue('--share')), hot: getComputedStyle(label).visibility === 'visible', text: label.textContent, weapon: gauge.dataset.weapon, arc: app.marker.arc.share };
  };
});

test('輪廓的填色與地上的圓環一致；過熱時顯示文字，冷卻完消失', { skip }, async (t) => {
  const { page, errors } = await play(t, { weapon: 'smg' });
  await start(page);
  await page.evaluate(() => __app.i18n.set('zh-Hant'));
  const run = (...args) => page.evaluate((...all) => window.__run(...all), ...args);
  const same = ({ share, arc }) => assert.ok(Math.abs(share - arc) < 0.002, `${share} ${arc}`);
  const idle = await run(0.1);
  assert.deepEqual([idle.share, idle.hot], [0, false]);
  const half = await run(1.5, { auto: true });
  same(half);
  assert.ok(half.share > 0.4 && half.share < 0.6 && !half.hot, JSON.stringify(half));
  const hot = await run(1.7, { auto: true });
  same(hot);
  assert.ok(hot.share > 0.95 && hot.hot, JSON.stringify(hot));
  assert.equal(hot.text, '過熱');
  const cooling = await run(1.2);
  assert.ok(cooling.hot && cooling.share < 0.7);
  const cool = await run(2);
  assert.deepEqual([cool.share, cool.hot], [0, false]);
  assert.deepEqual(errors, []);
});

test('有冷卻的武器：出手後填滿再退回；雙槍不填色', { skip }, async (t) => {
  for (const [weapon, filled] of [['shotgun', true], ['pistol', false]]) {
    const { page } = await play(t, { weapon });
    await start(page);
    const after = await page.evaluate(() => window.__run(0.05, { presses: 1 }));
    assert.equal(after.share > 0.8, filled, JSON.stringify(after));
    assert.equal(after.hot, false);
    assert.equal((await page.evaluate(() => window.__run(1.5))).share, 0);
  }
});

test('六種武器各有自己的輪廓，在暫停按鈕下方；顏色跟著角色；米雅大招時是球棒', { skip }, async (t) => {
  const { page, errors } = await play(t, { width: 568, height: 320, touch: true, character: 'mia' });
  await start(page);
  const seen = await page.evaluate((ids) => ids.map((id) => {
    const { flow, save } = __app;
    ['pause', 'changeWeapon'].forEach((action) => flow.send(action));
    save.update({ weapon: id });
    flow.send('depart');
    const { weapon } = window.__run(0.7);
    const gauge = document.querySelector('.gauge');
    const [box, button] = [gauge, document.querySelector('.tools [data-action=pause]')].map((one) => one.getBoundingClientRect());
    return { weapon, below: box.top >= button.bottom, inside: box.right <= innerWidth && box.width > 40 && box.height > 12 && box.bottom < 150, image: getComputedStyle(gauge).backgroundImage, color: getComputedStyle(gauge.querySelector('i')).backgroundColor };
  }), WEAPON_IDS);
  assert.deepEqual(seen.map(({ weapon }) => weapon), WEAPON_IDS);
  assert.ok(seen.every(({ below, inside }) => below && inside), JSON.stringify(seen.map(({ image, ...rest }) => rest)));
  assert.equal(new Set(seen.map(({ image }) => image)).size, 6);
  assert.ok(seen.every(({ image }) => image.startsWith('url("data:image/png')));
  assert.equal(seen[0].color, 'rgb(150, 151, 136)');
  const power = await page.evaluate(() => {
    const { flow, save, game, cutin } = __app;
    ['pause', 'changeWeapon'].forEach((action) => flow.send(action));
    save.update({ weapon: 'rifle' });
    flow.send('depart');
    window.__run(0.7);
    __app.game.charge = 1000;
    window.__run(0.02, { power: true });
    return window.__run(1.5).weapon;
  });
  assert.equal(power, 'bat');
  assert.deepEqual(errors, []);
});
