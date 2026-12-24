import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePMD } from '../tools/pmd.mjs';

const REF = process.env.REF_DIR ?? fileURLToPath(new URL('../ref/', import.meta.url));
const AYUMU = 'D-Nijigasaki/Uehara Ayumu.pmd';
const skip = existsSync(REF) ? false : 'ref/ 不存在';
const load = (file) => parsePMD(readFileSync(join(REF, file)));

// Shift_JIS 位元組；Node 只能解碼 Shift_JIS，不能編碼
const HEAD = [0x93, 0xaa]; // 頭
const BLINK = [0x82, 0xdc, 0x82, 0xce, 0x82, 0xbd, 0x82, 0xab]; // まばたき
const WINK = [0xb3, 0xa8, 0xdd, 0xb8]; // ｳｨﾝｸ（半形片假名）

// 組出最小的 PMD：3 個頂點、1 個三角形、1 個材質、2 根骨頭、1 筆 IK、base 與 2 個表情
function buildPMD({ blinkIndex = 0 } = {}) {
  const parts = [];
  const alloc = (size, fill) => {
    const part = Buffer.alloc(size, fill);
    parts.push(part);
    return part;
  };
  const u8 = (...values) => values.forEach((v) => alloc(1).writeUInt8(v));
  const u16 = (...values) => values.forEach((v) => alloc(2).writeUInt16LE(v));
  const u32 = (...values) => values.forEach((v) => alloc(4).writeUInt32LE(v));
  const f32 = (...values) => values.forEach((v) => alloc(4).writeFloatLE(v));
  // 固定長度字串：結束字元之後塞垃圾值，模擬真實檔案
  const str = (bytes, size) => {
    const field = alloc(size, 0xfd);
    field.set([...bytes, 0]);
  };
  const vertex = (pos, uv, bones, weight) => {
    f32(...pos, 0, 0, -1, ...uv);
    u16(...bones);
    u8(weight, 0);
  };

  alloc(3).write('Pmd');
  f32(1);
  str([], 20);
  str([], 256);

  u32(3);
  vertex([0, 0, 1], [0, 0], [0, 1], 100);
  vertex([1, 0, 1], [1, 0], [0, 1], 30);
  vertex([0, 1, 1], [0, 1], [1, 0], 0);

  u32(3);
  u16(0, 2, 1);

  u32(1);
  f32(0.5, 0.25, 1, 0.75); // diffuse、alpha
  f32(5, 1, 1, 1); // 高光
  f32(0.25, 0.5, 0.125); // ambient
  u8(0, 1);
  u32(3);
  str(Buffer.from('a.bmp'), 20);

  u16(2);
  str([], 20);
  u16(0xffff, 1);
  u8(0);
  u16(0);
  f32(0, 0, 2);
  str(HEAD, 20);
  u16(0, 0);
  u8(0);
  u16(0);
  f32(1, 2, 3);

  u16(1); // IK：鏈長 2
  u16(0, 1);
  u8(2);
  u16(10);
  f32(0.5);
  u16(0, 1);

  u16(3);
  str(Buffer.from('base'), 20);
  u32(2);
  u8(0);
  u32(2);
  f32(0, 1, 1);
  u32(1);
  f32(1, 0, 1);
  str(BLINK, 20);
  u32(2);
  u8(2);
  u32(blinkIndex); // 預設指向 base 的第 0 筆，即頂點 2
  f32(0.5, -0.5, 0.25);
  u32(1); // base 的第 1 筆，即頂點 1
  f32(0.25, 0.5, -0.5);
  str(WINK, 20);
  u32(0);
  u8(2);

  return Buffer.concat(parts);
}

test('頂點與三角形轉成右手座標', () => {
  const m = parsePMD(buildPMD());
  assert.deepEqual(m.positions, new Float32Array([0, 0, -1, 1, 0, -1, 0, 1, -1]));
  assert.deepEqual(m.normals, new Float32Array([0, 0, 1, 0, 0, 1, 0, 0, 1]));
  assert.deepEqual(m.uvs, new Float32Array([0, 0, 1, 0, 0, 1]));
  assert.deepEqual(m.indices, new Uint32Array([0, 1, 2]));
});

test('蒙皮權重分給兩根骨頭，合計為 1', () => {
  const m = parsePMD(buildPMD());
  assert.deepEqual(m.skinIndex, new Uint16Array([0, 1, 0, 1, 1, 0]));
  assert.deepEqual(m.skinWeight, new Float32Array([1, 0, 0.3, 0.7, 0, 1]));
});

test('材質與骨頭', () => {
  const m = parsePMD(buildPMD());
  assert.deepEqual(m.materials, [
    { diffuse: [0.5, 0.25, 1], alpha: 0.75, ambient: [0.25, 0.5, 0.125], count: 3, texture: 'a.bmp' },
  ]);
  assert.deepEqual(m.bones, [
    { name: '', parent: -1, pos: [0, 0, -2] },
    { name: '頭', parent: 0, pos: [1, 2, -3] },
  ]);
});

test('表情索引經 base 對應回頂點，base 本身不輸出', () => {
  const m = parsePMD(buildPMD());
  assert.deepEqual(m.morphs, [
    {
      name: 'まばたき',
      indices: new Uint32Array([2, 1]),
      offsets: new Float32Array([0.5, -0.5, -0.25, 0.25, 0.5, 0.5]),
    },
    { name: 'ｳｨﾝｸ', indices: new Uint32Array(), offsets: new Float32Array() },
  ]);
});

test('表情索引超出 base 會拋出錯誤', () => {
  assert.throws(() => parsePMD(buildPMD({ blinkIndex: 2 })), /PMD/);
});

test('截斷的檔案會拋出錯誤，訊息含 PMD', () => {
  const full = buildPMD();
  for (let length = 0; length < full.length; length++)
    assert.throws(() => parsePMD(full.subarray(0, length)), /PMD/, `長度 ${length}`);
});

test('不是 PMD 的檔案會拋出錯誤', () => {
  const buf = buildPMD();
  buf.write('Pmx');
  assert.throws(() => parsePMD(buf), /PMD/);
});

test('Osaka Shizuku 的解析結果', { skip }, () => {
  const m = load('D-Nijigasaki/Osaka Shizuku.pmd');
  assert.equal(m.positions.length / 3, 9394);
  assert.equal(m.indices.length / 3, 13018);
  assert.equal(m.materials.length, 27);
  assert.equal(m.bones.length, 129);
  const head = m.bones.find((b) => b.name === '頭');
  assert.ok(Math.abs(head.pos[1] - 8.0) < 0.1);
  assert.ok(m.morphs.some((x) => x.name === 'まばたき'));
  assert.ok(m.morphs.every((x) => x.indices.every((i) => i < 9394)));
  assert.equal(
    m.materials.reduce((sum, x) => sum + x.count, 0),
    m.indices.length,
  );
});

test('座標轉換後，三角形面法線與頂點法線同向', { skip }, () => {
  const { positions, normals, indices } = load('D-Nijigasaki/Osaka Shizuku.pmd');
  const at = (array, i) => [array[i * 3], array[i * 3 + 1], array[i * 3 + 2]];
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  let agree = 0;
  for (let t = 0; t < indices.length; t += 3) {
    const [i, j, k] = indices.subarray(t, t + 3);
    const u = sub(at(positions, j), at(positions, i));
    const v = sub(at(positions, k), at(positions, i));
    const face = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const n = [i, j, k].map((x) => at(normals, x));
    const dot = face.reduce((sum, f, axis) => sum + f * (n[0][axis] + n[1][axis] + n[2][axis]), 0);
    if (dot > 0) agree++;
  }
  const ratio = agree / (indices.length / 3);
  assert.ok(ratio > 0.95, `同向比例 ${ratio}`);
});

test('角色面向 +Z，左半身在 +X', { skip }, () => {
  const { bones } = load('D-Nijigasaki/Osaka Shizuku.pmd');
  const pos = (name) => bones.find((b) => b.name === name).pos;
  assert.ok(pos('左足首')[0] > 0);
  assert.ok(pos('右足首')[0] < 0);
  assert.ok(pos('左つま先ＩＫ')[2] > pos('左足首')[2]);
});

test('步夢的來源檔有需要的表情與骨頭', { skip }, () => {
  const morphs = [
    'まばたき', '笑い', '微笑', 'なごみ', 'びっくり', 'はぅ', '困る', 'ぷう', 'あ', 'お', '頬（広）',
  ];
  const bones = [
    'センター', '上半身', '下半身', '首', '頭', '両目',
    ...['左', '右'].flatMap((side) =>
      ['腕', 'ひじ', '手首', '足', 'ひざ', '足首'].map((part) => side + part),
    ),
  ];
  const m = load(AYUMU);
  const has = (list) => new Set(list.map((x) => x.name));
  assert.deepEqual(morphs.filter((x) => !has(m.morphs).has(x)), [], '缺少表情');
  assert.deepEqual(bones.filter((x) => !has(m.bones).has(x)), [], '缺少骨頭');
});
