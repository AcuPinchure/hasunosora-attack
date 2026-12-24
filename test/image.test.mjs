import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { decodeImage, encodePNG } from '../tools/image.mjs';

const REF = process.env.REF_DIR ?? fileURLToPath(new URL('../ref/', import.meta.url));
const skip = existsSync(REF) ? false : 'ref/ 不存在';

// 2×2 的 24-bit BMP：由下而上、BGR、每列補到 4 bytes（補位塞垃圾值）
function buildBMP() {
  const header = Buffer.alloc(54);
  header.write('BM');
  header.writeUInt32LE(70, 2);
  header.writeUInt32LE(54, 10);
  header.writeUInt32LE(40, 14);
  header.writeInt32LE(2, 18);
  header.writeInt32LE(2, 22);
  header.writeUInt16LE(1, 26);
  header.writeUInt16LE(24, 28);
  const rows = Buffer.from([
    9, 8, 7, 12, 11, 10, 0xee, 0xee, // 下列
    3, 2, 1, 6, 5, 4, 0xee, 0xee, // 上列
  ]);
  return Buffer.concat([header, rows]);
}

// 2×2 的 32-bit TGA：type 2、descriptor 8、由下而上、BGRA
function buildTGA() {
  const header = Buffer.alloc(18);
  header[2] = 2;
  header.writeUInt16LE(2, 12);
  header.writeUInt16LE(2, 14);
  header[16] = 32;
  header[17] = 8;
  const rows = Buffer.from([
    9, 8, 7, 70, 12, 11, 10, 100, // 下列
    3, 2, 1, 10, 6, 5, 4, 40, // 上列
  ]);
  return Buffer.concat([header, rows]);
}

const patched = (buf, offset, value) => {
  buf[offset] = value;
  return buf;
};

test('BMP 解碼成由上而下的 RGBA', () => {
  const img = decodeImage(buildBMP(), 'bmp');
  assert.equal(img.width, 2);
  assert.equal(img.height, 2);
  assert.deepEqual([...img.data], [1, 2, 3, 255, 4, 5, 6, 255, 7, 8, 9, 255, 10, 11, 12, 255]);
});

test('TGA 解碼保留透明度', () => {
  const img = decodeImage(buildTGA(), 'tga');
  assert.equal(img.width, 2);
  assert.equal(img.height, 2);
  assert.deepEqual([...img.data], [1, 2, 3, 10, 4, 5, 6, 40, 7, 8, 9, 70, 10, 11, 12, 100]);
});

test('副檔名不分大小寫，可帶點', () => {
  assert.equal(decodeImage(buildBMP(), '.BMP').width, 2);
});

test('encodePNG 的結果能原樣解回', () => {
  const data = new Uint8Array([1, 2, 3, 0, 4, 5, 6, 128, 7, 8, 9, 255, 10, 11, 12, 1]);
  const png = encodePNG({ width: 2, height: 2, data });
  assert.equal(png.toString('latin1', 1, 4), 'PNG');
  const img = decodeImage(png, 'png');
  assert.equal(img.width, 2);
  assert.equal(img.height, 2);
  assert.deepEqual([...img.data], [...data]);
});

test('不支援的格式直接拋錯', () => {
  assert.throws(() => decodeImage(Buffer.alloc(64), 'jpg'), /jpg/);
  assert.throws(() => decodeImage(patched(buildBMP(), 28, 32), 'bmp'), /BMP/);
  assert.throws(() => decodeImage(patched(buildTGA(), 2, 10), 'tga'), /TGA/); // RLE 壓縮
  assert.throws(() => decodeImage(patched(buildTGA(), 17, 0x28), 'tga'), /TGA/); // 由上而下
});

test('像素資料不足時拋錯', () => {
  assert.throws(() => decodeImage(buildBMP().subarray(0, 62), 'bmp'), /截斷/);
  assert.throws(() => decodeImage(buildTGA().subarray(0, 26), 'tga'), /截斷/);
});

test('ref/ 裡的貼圖全部能解碼', { skip }, () => {
  for (const dir of ['D-Hasunosora', 'D-Nijigasaki'])
    for (const name of readdirSync(join(REF, dir))) {
      const ext = extname(name).toLowerCase();
      if (!['.bmp', '.tga', '.png'].includes(ext)) continue;
      const img = decodeImage(readFileSync(join(REF, dir, name)), ext);
      assert.equal(img.data.length, img.width * img.height * 4, name);
    }
});
