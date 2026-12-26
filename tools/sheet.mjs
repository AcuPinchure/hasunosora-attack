// 以遊戲的鏡頭角度畫出動作總表：每列一個瞄準方向，由左到右是時間。
// 用法：node tools/sheet.mjs <run|idle|spawn|hurt|down|cheer|swing|cast|zombie|power|cutin> <輸出.png> [JSON 選項]。選項 {"fire":true} 為連射中，{"weapon":"rifle"} 為武器；
// {"characters":["mia"]} 為角色（"all" 為全部），多位時每列一位、朝 {"aimDeg":20}；
// zombie 的選項為 {"model":"kaho"（省略為 10 位）,"state":"walk|idle|attack|stagger|dying|launched","headings":[45]}，每列一位與一個朝向。
// power 為大招的特效，用真正的規則跑：{"characters":[…],"times":[0.2,0.6]}，輸出為 .jpg；cutin 為發動動畫，選項相同；
// swing 另有 {"step":3} 為第幾擊、{"times":[0.02,0.08]} 為每一欄的秒數
import { mkdtempSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { DIST } from './build.mjs';
import { HASU, NIJI } from './convert.mjs';
import { openPage } from './shot.mjs';

const [action, output, options = '{}'] = process.argv.slice(2);
const root = mkdtempSync(join(tmpdir(), 'ha-sheet-'));
let opened;
try {
  symlinkSync(join(DIST, 'assets'), join(root, 'assets'));
  await esbuild.build({
    entryPoints: [fileURLToPath(new URL({ zombie: 'zombie-page.js', power: 'power-page.js', cutin: 'cutin-page.js' }[action] ?? 'sheet-page.js', import.meta.url))],
    outfile: join(root, 'page.js'), bundle: true, format: 'iife',
  });
  writeFileSync(join(root, 'index.html'), '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,"><script src="page.js"></script>');
  opened = await openPage({ root });
  const files = readdirSync(join(DIST, 'assets'));
  const pathOf = (id) => `assets/${files.find((name) => name.startsWith(`${id}.`) && name.endsWith('.bin'))}`;
  const { model, characters = ['ayumu'], ...rest } = JSON.parse(options);
  const heroes = (characters === 'all' ? NIJI.map(({ id }) => id) : characters).map((id) => ({ id, url: pathOf(id) }));
  const drawPowers = async () => {
    const { url, notes } = await opened.page.evaluate((m, z, o) => window.drawPowers(m, z, o), heroes, HASU.map(({ id }) => pathOf(id)), rest);
    console.log(notes.join('\n'));
    return url;
  };
  const url = action === 'cutin' ? await opened.page.evaluate((m, o) => window.drawCutins(m, o), heroes, rest) : action === 'power' ? await drawPowers() : action === 'zombie'
    ? await opened.page.evaluate((m, o) => window.drawZombies(m, o), (model ? [model] : HASU.map(({ id }) => id)).map(pathOf), rest)
    : await opened.page.evaluate((m, o) => window.drawSheet(m, o), heroes, { action, ...rest });
  writeFileSync(output, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
  if (opened.errors.length) console.error(opened.errors.join('\n'));
} finally {
  await opened?.close();
  rmSync(root, { recursive: true, force: true });
}
