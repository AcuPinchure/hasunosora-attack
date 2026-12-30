import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createSave } from '../src/save.js';

const DEFAULTS = { version: 1, cleared: [], best: 0, language: null, volume: 0.7, music: 0.8, shake: 'normal', resolution: 'high', shadow: 'on', weapon: 'pistol', character: 'ayumu', impact: 'on', tutorial: 'on', turn: 'off' };
function memory(text = null) {
  return { text, getItem: () => text, setItem(key, value) { this.key = key; text = this.text = value; } };
}

test('存檔後重新讀取會還原', () => {
  const storage = memory();
  const save = createSave(storage);
  assert.deepEqual(save.data, DEFAULTS);
  save.update({ cleared: ['test'], volume: 0.3 });
  assert.equal(storage.key, 'hasunosora-attack');
  assert.deepEqual(createSave(storage).data, { ...DEFAULTS, cleared: ['test'], volume: 0.3 });
});

test('記住武器；不認得的武器回到雙槍', () => {
  const storage = memory();
  createSave(storage).update({ weapon: 'saber' });
  assert.equal(createSave(storage).data.weapon, 'saber');
  assert.equal(createSave(memory(JSON.stringify({ weapon: 'banana' }))).data.weapon, 'pistol');
});

test('記住畫質；不認得的回到預設', () => {
  const storage = memory();
  createSave(storage).update({ resolution: 'low', shadow: 'off' });
  const { resolution, shadow } = createSave(storage).data;
  assert.deepEqual([resolution, shadow], ['low', 'off']);
  assert.deepEqual(createSave(memory(JSON.stringify({ resolution: 'ultra', shadow: 1 }))).data, DEFAULTS);
});

test('壞掉的 JSON 使用預設值', () => {
  for (const text of ['{', 'null', '3', '[]']) assert.deepEqual(createSave(memory(text)).data, DEFAULTS, text);
});

test('只有壞掉的欄位回到預設值', () => {
  const text = JSON.stringify({ version: 1, cleared: ['test', 3], language: 'xx', volume: 'x', shake: 'earthquake' });
  assert.deepEqual(createSave(memory(text)).data, { ...DEFAULTS, cleared: ['test'] });
  assert.equal(createSave(memory(JSON.stringify({ volume: 7, shake: 'off' }))).data.volume, 0.7);
  for (const music of [-1, 2, 'x']) assert.equal(createSave(memory(JSON.stringify({ music }))).data.music, 0.8);
  assert.equal(createSave(memory(JSON.stringify({ music: 0 }))).data.music, 0);
  assert.equal(createSave(memory(JSON.stringify({ volume: 7, shake: 'off' }))).data.shake, 'off');
});

test('不能存檔時仍可使用', () => {
  const broken = { getItem() { throw new Error('denied'); }, setItem() { throw new Error('full'); } };
  for (const storage of [null, broken]) {
    const save = createSave(storage);
    save.update({ cleared: ['test'] });
    assert.deepEqual(save.data.cleared, ['test']);
  }
});

test('記住角色與黑白畫面的設定；不認得的回到預設', () => {
  const storage = memory();
  createSave(storage).update({ character: 'mia', impact: 'off' });
  const { character, impact } = createSave(storage).data;
  assert.deepEqual([character, impact], ['mia', 'off']);
  assert.deepEqual(createSave(memory(JSON.stringify({ character: 'yu', impact: 3 }))).data, DEFAULTS);
});

test('教學預設開啟，關掉會記住；不認得的回到預設', () => {
  const storage = memory();
  createSave(storage).update({ tutorial: 'off' });
  assert.equal(createSave(storage).data.tutorial, 'off');
  assert.equal(createSave(memory(JSON.stringify({ tutorial: false }))).data.tutorial, 'on');
});

test('記住把畫面轉 90 度；不認得的回到不轉', () => {
  const storage = memory();
  createSave(storage).update({ turn: 'on' });
  assert.equal(createSave(storage).data.turn, 'on');
  assert.equal(createSave(memory(JSON.stringify({ turn: 90 }))).data.turn, 'off');
});
