import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { SOUNDS } from '../src/audio.js';
import { copySounds, SOUND_FILES } from '../tools/build.mjs';

test('打包音效：檔名含內容的雜湊；沒有檔案時不失敗', () => {
  const root = mkdtempSync(join(tmpdir(), 'sounds-'));
  const [from, to] = [join(root, 'sound'), join(root, 'assets')];
  mkdirSync(to);
  assert.deepEqual(copySounds(to, from), {});
  mkdirSync(from);
  assert.deepEqual(copySounds(to, from), {});
  writeFileSync(join(from, 'main_menu_select.mp3'), 'abc');
  writeFileSync(join(from, 'gun_shot.mp3'), 'xyz'); // 沒有用到的不帶
  const { select } = copySounds(to, from);
  assert.equal(select, 'assets/main_menu_select.ba7816bf.mp3');
  assert.deepEqual(readdirSync(to), ['main_menu_select.ba7816bf.mp3']);
  assert.equal(readFileSync(join(root, select), 'utf8'), 'abc');
});

test('每一種聲音都有對應的檔名，沒有重複', () => {
  assert.deepEqual(Object.keys(SOUND_FILES).sort(), Object.keys(SOUNDS).sort());
  assert.equal(new Set(Object.values(SOUND_FILES)).size, Object.keys(SOUND_FILES).length);
});
