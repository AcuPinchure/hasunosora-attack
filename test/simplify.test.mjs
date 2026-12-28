import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import { gzipSync } from 'node:zlib';
import { encodeChar } from '../src/char-format.js';
import { MORPHS } from '../src/config.js';
import { CHARACTERS_DIR, HASU, REQUIRED_BONES, readCharacter } from '../tools/convert.mjs';
import { decodeImage, encodePNG } from '../tools/image.mjs';
import { simplifyCharacter } from '../tools/simplify.mjs';

const skip = existsSync(CHARACTERS_DIR) ? false : '沒有角色模型';

// 每個像素顏色都不同的貼圖
function patchwork(width, height, blue, alpha = 255) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) data.set([x * 20, y * 20, blue, alpha], (y * width + x) * 4);
  return { width, height, data };
}

// 重複貼圖取樣，與 three.js 的 RepeatWrapping 相同
function sample({ width, height, data }, u, v) {
  const wrap = (value, size) => ((Math.floor(value * size) % size) + size) % size;
  const at = (wrap(v, height) * width + wrap(u, width)) * 4;
  return [...data.subarray(at, at + 4)];
}

// 三個互不相連的三角形：超出 0..1 的 UV、半透明貼圖、沒有貼圖
function small() {
  const px = (x, y) => [(x + 0.5) / 8, (y + 0.5) / 8];
  const uvs = [px(-9, 2), px(-4, 2), px(-9, 21), px(1, 1), px(6, 1), px(1, 6), [0, 0], [0, 0], [0, 0]];
  const bones = [
    ...['センター', '右手首', '右人指１', '右人指２', '右人指２先', '右足ＩＫ'].map((name, i) => ({ name, parent: i - 1, pos: [0, i, 0] })),
    { name: '頭', parent: 0, pos: [0, 9, 0] },
  ];
  return {
    images: [patchwork(8, 8, 40), patchwork(8, 8, 90, 128)],
    char: {
      positions: new Float32Array(Array.from({ length: 9 }, (_, i) => [i % 3, Math.floor(i / 3) * 4 + (i % 3 === 2 ? 1 : 0), 0]).flat()),
      normals: new Float32Array(Array.from({ length: 9 }, () => [0, 0, 1]).flat()),
      uvs: new Float32Array(uvs.flat()),
      colors: new Float32Array(27).fill(1),
      skinIndex: new Uint16Array([2, 3, 3, 0, 1, 2, 6, 0, 6, 0, 6, 0, 0, 0, 0, 0, 0, 0]),
      skinWeight: new Float32Array([0.5, 0.5, 0.7, 0.3, 0.6, 0.4, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0, 1, 0]),
      indices: new Uint32Array([0, 1, 2, 3, 4, 5, 6, 7, 8]),
      bones,
      morphs: { blink: { indices: new Uint32Array([4]), offsets: new Float32Array([0, 1, 2]) } },
      groups: [
        { start: 0, count: 3, texture: 0, transparent: false },
        { start: 6, count: 3, texture: -1, transparent: false },
        { start: 3, count: 3, texture: 1, transparent: true },
      ],
      textures: [],
    },
  };
}
const made = () => {
  const { images, char } = small();
  char.textures = images.map((image) => encodePNG(image));
  return { images, char, out: simplifyCharacter(char) };
};
// 以位置找回原本的頂點
const originals = ({ char, out }) =>
  Array.from({ length: out.positions.length / 3 }, (_, i) => {
    const [x, y] = out.positions.subarray(i * 3);
    return Array.from({ length: 9 }, (_, n) => n).find((n) => char.positions[n * 3] === x && char.positions[n * 3 + 1] === y);
  });

test('合成的小模型：超出 0..1 的 UV 合併到貼圖集後，取到的顏色不變', () => {
  const all = made();
  const { images, char, out } = all;
  assert.equal(out.textures.length, 1);
  assert.deepEqual(out.groups.map(({ count, texture, transparent }) => [count, texture, transparent]), [[6, 0, false], [3, 0, true]]);
  const atlas = decodeImage(Buffer.from(out.textures[0]), 'png');
  const from = originals(all);
  assert.equal(from.length, 9);
  from.forEach((n, i) => {
    const [u, v] = out.uvs.subarray(i * 2);
    assert.ok(u > 0 && u < 1 && v > 0 && v < 1);
    const [a, b] = char.uvs.subarray(n * 2);
    const expected = n < 3 ? sample(images[0], a, b) : n < 6 ? sample(images[1], a, b) : [255, 255, 255, 255];
    assert.deepEqual(sample(atlas, u, v), expected, `頂點 ${n}`);
  });
});

test('手指的權重併入手腕，總和仍為 1', () => {
  const all = made();
  const { out } = all;
  assert.deepEqual(out.bones.map(({ name }) => name), ['センター', '右手首', '頭']);
  assert.deepEqual(out.bones.map(({ parent }) => parent), [-1, 0, 0]);
  const weights = originals(all).map((n, i) => {
    const sum = {};
    for (const k of [0, 1]) {
      const name = out.bones[out.skinIndex[i * 2 + k]].name;
      const weight = out.skinWeight[i * 2 + k];
      if (weight) sum[name] = +((sum[name] ?? 0) + weight).toFixed(4);
    }
    return [n, sum];
  });
  assert.deepEqual(Object.fromEntries(weights), {
    0: { 右手首: 1 }, 1: { 右手首: 0.7, センター: 0.3 }, 2: { 右手首: 1 },
    3: { 頭: 1 }, 4: { 頭: 1 }, 5: { 頭: 1 }, 6: { センター: 1 }, 7: { センター: 1 }, 8: { センター: 1 },
  });
});

test('表情的位移跟著頂點走', () => {
  const all = made();
  const { blink } = all.out.morphs;
  assert.deepEqual([...blink.indices].map((i) => originals(all)[i]), [4]);
  assert.deepEqual([...blink.offsets], [0, 1, 2]);
});

// 跟著眼睛骨頭的面
function eyeFaces({ bones, skinIndex, skinWeight, indices }) {
  const onEye = (i) => /^[左右]目$/.test(bones[skinIndex[i * 2 + (skinWeight[i * 2] >= skinWeight[i * 2 + 1] ? 0 : 1)]].name);
  let count = 0;
  for (let i = 0; i < indices.length; i += 3) if (indices.subarray(i, i + 3).every(onEye)) count++;
  return count;
}

const top = (positions) => positions.reduce((high, value, i) => (i % 3 === 1 ? Math.max(high, value) : high), -Infinity);
let total = 0;
for (const entry of HASU)
  test(`${entry.id}：≤ ${entry.triangles} 三角形、≤ 2 組材質、骨頭與 11 種表情齊全、高度差 < 1%`, { skip }, () => {
    const { char, warnings } = readCharacter(entry, CHARACTERS_DIR);
    const out = simplifyCharacter(char, entry);
    assert.deepEqual(warnings, []);
    assert.ok(out.indices.length / 3 <= entry.triangles, `${out.indices.length / 3} 個三角形`);
    assert.ok(out.groups.length <= 2);
    const names = out.bones.map(({ name }) => name);
    assert.deepEqual(REQUIRED_BONES.filter((name) => !names.includes(name)), []);
    assert.ok(!names.some((name) => /指|ＩＫ/.test(name)));
    assert.deepEqual(Object.keys(out.morphs), Object.keys(MORPHS));
    // 會動的臉一個頂點都沒少，瞳孔也完整
    const moved = (model, key) => new Set([...model.morphs[key].indices].map((i) => model.positions.subarray(i * 3, i * 3 + 3).join())).size;
    for (const key of Object.keys(MORPHS)) assert.equal(moved(out, key), moved(char, key), key);
    assert.ok(eyeFaces(char) > 300);
    assert.equal(eyeFaces(out), eyeFaces(char));
    assert.ok(Math.abs(top(out.positions) / top(char.positions) - 1) < 0.01);
    const atlas = decodeImage(Buffer.from(out.textures[0]), 'png');
    assert.ok(atlas.width <= 1024 && atlas.height <= 1024);
    total += gzipSync(encodeChar(out)).length;
  });

test('10 個檔案壓縮後合計 ≤ 2.5 MB', { skip }, () => {
  assert.equal(HASU.length, 10);
  assert.ok(total > 0 && total <= 2.5 * 1024 * 1024, `${(total / 1024 / 1024).toFixed(2)} MB`);
});
