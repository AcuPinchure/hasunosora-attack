import { test } from 'node:test';
import assert from 'node:assert/strict';
import { open, skip } from './open-game.mjs';

test('/debug/play 才有測試按鈕，正式遊戲沒有；結尾有沒有斜線都能開', { skip }, async (t) => {
  for (const [path, shown] of [['', false], ['?debug', false], ['debug/play', true], ['debug/play/', true]]) {
    const { page, errors } = await open(t, { path });
    await page.waitForSelector('[data-action=start]', { timeout: 15000 });
    assert.equal((await page.$('[data-action=hurt]')) !== null, shown, path);
    assert.equal((await page.$('.hud [data-action=pause]')) !== null, true);
    assert.equal(await page.evaluate(() => typeof window.__app), 'undefined');
    assert.deepEqual(errors, []);
  }
});

test('/debug 列出每個工具，連結都打得開', { skip }, async (t) => {
  const { page, origin } = await open(t, { path: 'debug' });
  const links = await page.$$eval('.index li a', (all) => all.map(({ href }) => href));
  assert.deepEqual(links, ['play', 'cutin', 'weapons'].map((name) => `${origin}/debug/${name}`));
  for (const link of links) assert.equal((await fetch(link)).status, 200, link);
});

test('武器檢視打得開', { skip }, async (t) => {
  const { page, errors } = await open(t, { path: 'debug/weapons' });
  await page.click('[data-weapon=saber]');
  assert.equal(await page.$eval('[data-weapon=saber]', (button) => button.className), 'on');
  assert.deepEqual(errors, []);
});

test('動畫示範頁：12 位都能播、拖曳時間軸、逐格，同一秒的畫面每次相同', { skip }, async (t) => {
  const { page, errors } = await open(t, { path: 'debug/cutin#ayumu@1.60', width: 900, height: 600 });
  const time = () => page.$eval('output', ({ textContent }) => parseFloat(textContent));
  const ready = () => page.waitForFunction(() => document.querySelector('.note').textContent === '' && document.querySelector('output').textContent !== '', { timeout: 15000 });
  const drag = (value) => page.$eval('.track input', (input, to) => {
    input.value = to;
    input.dispatchEvent(new Event('input', { bubbles: true }));
    const canvas = document.querySelector('canvas');
    return crypto.subtle.digest('SHA-1', new TextEncoder().encode(canvas.toDataURL())).then((bytes) => new Uint8Array(bytes).join());
  }, value);
  await ready();
  assert.equal(await time(), 1.6);
  const first = await drag(2.5);
  assert.equal(await time(), 2.5);
  assert.equal(await page.$eval('.cutin', ({ classList }) => classList.contains('named')), true);
  const early = await drag(0.6);
  assert.equal(await page.evaluate(() => document.documentElement.dataset.cutin), 'grey');
  assert.notEqual(early, first);
  assert.equal(await drag(2.5), first);
  await page.click('[data-do=prev]');
  assert.ok(Math.abs((await time()) - 2.48) < 0.011);
  await page.keyboard.press('ArrowRight');
  assert.equal(await time(), 2.5);
  for (const who of await page.$$eval('[data-who]', (all) => all.map(({ dataset }) => dataset.who))) {
    await page.click(`[data-who=${who}]`);
    await ready();
    await page.waitForFunction((id) => location.hash === `#${id}` && parseFloat(document.querySelector('output').textContent) > 0.05, { timeout: 15000 }, who);
  }
  assert.deepEqual(errors, []);
});

test('步夢的招式名分成兩行，不蓋到臉', { skip }, async (t) => {
  for (const [width, height] of [[1280, 860], [844, 520], [900, 860]]) {
    const { page } = await open(t, { path: 'debug/cutin#ayumu@2.80', width, height });
    await page.waitForFunction(() => document.querySelector('.named .comma') && document.querySelector('.note').textContent === '', { timeout: 15000 });
    await new Promise((done) => setTimeout(done, 400));
    const { names, left, right } = await page.evaluate(() => {
      const [text, frame] = ['.shout p span', '.frame'].map((selector) => document.querySelector(selector).getBoundingClientRect());
      return { names: [...document.querySelectorAll('.shout p span')].map(({ textContent }) => textContent), left: (text.left - frame.left - frame.width / 2) / Math.min(frame.height, frame.width / 1.7), right: frame.right - text.right };
    });
    assert.deepEqual(names, ['ポム玉', '襲来']);
    assert.ok(left > 0.22 && right > 0, `${width}×${height} ${left.toFixed(2)}`); // 臉的右緣約在畫面中線右邊 0.22 個畫面高
  }
});
