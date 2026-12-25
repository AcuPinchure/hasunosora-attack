// 以遊戲的鏡頭角度畫出動作總表：每列一個瞄準方向，由左到右是時間。
// 用法：node tools/sheet.mjs <run|idle|spawn|hurt|down|cheer|swing> <輸出.png> [JSON 選項]。選項 {"fire":true} 為連射中，{"weapon":"rifle"} 為武器；
// swing 另有 {"step":3} 為第幾擊、{"times":[0.02,0.08]} 為每一欄的秒數
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { DIST } from './build.mjs';
import { openPage } from './shot.mjs';

const [action, output, options = '{}'] = process.argv.slice(2);
const root = mkdtempSync(join(tmpdir(), 'ha-sheet-'));
let opened;
try {
  symlinkSync(join(DIST, 'assets'), join(root, 'assets'));
  await esbuild.build({
    entryPoints: [fileURLToPath(new URL('sheet-page.js', import.meta.url))],
    outfile: join(root, 'page.js'), bundle: true, format: 'iife',
  });
  writeFileSync(join(root, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script src="page.js"></script>');
  opened = await openPage({ root });
  const model = readdirSync(join(DIST, 'assets')).find((name) => name.startsWith('ayumu.') && name.endsWith('.bin'));
  const url = await opened.page.evaluate((m, o) => window.drawSheet(m, o), `assets/${model}`, { action, ...JSON.parse(options) });
  writeFileSync(output, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  if (opened.errors.length) console.error(opened.errors.join('\n'));
} finally {
  await opened?.close();
  rmSync(root, { recursive: true, force: true });
}
