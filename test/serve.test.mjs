import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gunzipSync } from 'node:zlib';
import { serve } from '../tools/serve.mjs';

const TEXT = 'zombie '.repeat(500);
async function open(t) {
  const root = mkdtempSync(join(tmpdir(), 'serve-'));
  mkdirSync(join(root, 'assets'));
  for (const name of ['main.js', 'assets/ayumu.7943b808.bin', 'assets/font.2UO4UYRM.woff2']) writeFileSync(join(root, name), TEXT);
  const { origin, close } = await serve({ root });
  t.after(async () => {
    await close();
    rmSync(root, { recursive: true });
  });
  return (path, headers = {}) =>
    new Promise((done, fail) =>
      http.get(`${origin}/${path}`, { headers }, async (res) => {
        const parts = [];
        for await (const part of res) parts.push(part);
        done({ headers: res.headers, body: Buffer.concat(parts) });
      }).on('error', fail));
}

test('瀏覽器支援時以 gzip 傳送，內容不變；字型已經壓縮過，不再壓', async (t) => {
  const get = await open(t);
  for (const path of ['main.js', 'assets/ayumu.7943b808.bin']) {
    const { headers, body } = await get(path, { 'accept-encoding': 'gzip, deflate' });
    assert.equal(headers['content-encoding'], 'gzip');
    assert.equal(Number(headers['content-length']), body.length);
    assert.ok(body.length < TEXT.length / 3);
    assert.equal(String(gunzipSync(body)), TEXT);
  }
  const plain = await get('main.js');
  assert.deepEqual([plain.headers['content-encoding'], String(plain.body)], [undefined, TEXT]);
  assert.equal((await get('assets/font.2UO4UYRM.woff2', { 'accept-encoding': 'gzip' })).headers['content-encoding'], undefined);
});

test('檔名含雜湊的素材可以一直重用，其他檔案每次都重新確認', async (t) => {
  const get = await open(t);
  const cache = async (path) => (await get(path)).headers['cache-control'];
  assert.match(await cache('assets/ayumu.7943b808.bin'), /max-age=31536000, immutable/);
  assert.match(await cache('assets/font.2UO4UYRM.woff2'), /immutable/);
  assert.equal(await cache('main.js'), 'no-cache');
});
