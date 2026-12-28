// 選單的音效。需要 Chrome 與已轉好的角色檔。
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { click, pause, screenOf, settled, skip, title } from './open-game.mjs';

test('選單的每一種按鈕各響一次；設定裡的選項沒有聲音', { skip }, async (t) => {
  const { page, errors, requests } = await title(t, { width: 844, height: 390, touch: true, prepare: (page) => page.evaluateOnNewDocument(() => {
    Object.defineProperty(document, 'fullscreenEnabled', { value: true });
    Element.prototype.requestFullscreen = async () => {};
  }) });
  await page.evaluate(() => {
    window.__played = [];
    const { play } = __app.audio;
    __app.audio.play = (name) => (window.__played.push(name), play(name));
  });
  const heard = () => page.evaluate(() => window.__played.splice(0));
  const press = async (selector, expected) => {
    await settled(page);
    await page.click(selector);
    await pause(60);
    assert.deepEqual(await heard(), expected, selector);
  };
  await press('[data-action=openSettings]', ['select']);
  assert.ok(await page.$('[data-fullscreen]'));
  for (const selector of ['[data-language=en]', '[data-shake=weak]', '[data-resolution=low]', '[data-shadow=off]', '[data-impact=off]', '[data-fullscreen=on]']) await press(selector, []);
  await page.$eval('#volume', (input) => { input.value = 0.5; input.dispatchEvent(new Event('input', { bubbles: true })); });
  assert.deepEqual(await heard(), []);
  await press('[data-action=back]', ['select']);
  await press('[data-fullscreen]', ['select']);
  await press('[data-action=openCredits]', ['select']);
  await press('[data-action=back]', ['select']);
  await press('[data-action=start]', ['select']);
  await press('[data-action=play]', ['select']);
  await press('[data-character=setsuna]', ['select']);
  await page.waitForFunction(() => __app.save.data.character === 'setsuna');
  await press('[data-action=choose]', ['select']);
  await page.waitForFunction(() => __app.flow.screen === 'weapons');
  await press('[data-weapon=smg]', ['select']);
  await press('[data-action=depart]', ['select']);
  await page.waitForFunction(() => __app.flow.screen === 'playing');
  await page.evaluate(() => (window.__played = []));
  await click(page, 'pause');
  assert.ok((await heard()).includes('select'));
  assert.equal(await screenOf(page), 'paused');
  assert.equal(requests.filter((url) => /assets\/main_menu_select\.\w+\.mp3$/.test(url)).length, 1);
  assert.deepEqual(errors, []);
});
