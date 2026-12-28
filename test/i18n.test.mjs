import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import { createI18n, pickLanguage } from '../src/ui/i18n.js';
import { LANGUAGES, STRINGS } from '../src/ui/strings.js';

const params = (text) => [...text.matchAll(/\{(\w+)\}/g)].map(([, name]) => name).sort();

test('三種語言的 key 與參數完全相同', () => {
  const { 'zh-Hant': zh, ...others } = STRINGS;
  assert.deepEqual(Object.keys(others).sort(), ['en', 'ja']);
  for (const [language, strings] of Object.entries(others)) {
    assert.deepEqual(Object.keys(strings).sort(), Object.keys(zh).sort(), language);
    for (const key in zh) assert.deepEqual(params(strings[key]), params(zh[key]), `${language} ${key}`);
  }
  assert.deepEqual(Object.keys(LANGUAGES).sort(), Object.keys(STRINGS).sort());
});

test('依瀏覽器的偏好順序選語言，都不支援時用英文', () => {
  assert.equal(pickLanguage(['fr', 'zh-TW']), 'zh-Hant');
  assert.equal(pickLanguage(['ja-JP', 'en']), 'ja');
  assert.equal(pickLanguage(['en-GB', 'ja']), 'en');
  assert.equal(pickLanguage(['ko']), 'en');
  assert.equal(pickLanguage([]), 'en');
});

test('t 會填入參數；換語言時通知', () => {
  const i18n = createI18n('ja');
  assert.equal(i18n.t('title'), '蓮ノ空の攻撃');
  let told = 0;
  i18n.onChange(() => told++);
  i18n.set('zh-Hant');
  assert.equal(told, 1);
  assert.equal(i18n.language, 'zh-Hant');
  assert.equal(i18n.t('title'), '蓮之空的攻擊');
  assert.equal(i18n.t('goal', { done: 1, total: 4 }), '打倒殭屍 1 / 4');
  assert.throws(() => i18n.t('沒有這個'));
});

test('介面用到的字都在內附的字型中，字型小於 140 KB', () => {
  const chars = new Set(readFileSync(new URL('../src/assets/huninn-chars.txt', import.meta.url), 'utf8'));
  const text = JSON.stringify([STRINGS, LANGUAGES]);
  assert.deepEqual([...new Set(text)].filter((char) => !chars.has(char)), []);
  const font = new URL('../src/assets/huninn-subset.woff2', import.meta.url);
  assert.ok(existsSync(font) && statSync(font).size < 140 * 1024);
});
