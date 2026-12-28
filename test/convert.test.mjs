import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { decodeChar } from '../src/char-format.js';
import { MORPHS } from '../src/config.js';
import { CHARACTERS_DIR, HASU, NIJI, convertCharacter } from '../tools/convert.mjs';

const skip = existsSync(CHARACTERS_DIR) ? false : '沒有角色模型';

test('步夢轉檔後可解碼，骨架與表情齊全', { skip }, () => {
  const { bytes, warnings } = convertCharacter(NIJI[0], CHARACTERS_DIR);
  const data = decodeChar(bytes.buffer);
  assert.equal(data.indices.length / 3, 16372);
  assert.equal(data.bones.length, 121);
  assert.deepEqual(Object.keys(data.morphs), Object.keys(MORPHS));
  assert.deepEqual(warnings, []); // 貼圖大小寫不同也要找得到
});

test('22 位都有瞪眼與 XX 眼，兩種寫法都認得', { skip }, () => {
  for (const entry of [...NIJI, ...HASU]) {
    const { morphs } = decodeChar(convertCharacter(entry, CHARACTERS_DIR).bytes.buffer);
    for (const key of ['glare', 'cross']) assert.ok(morphs[key].indices.length > 0, `${entry.id} ${key}`);
  }
});
