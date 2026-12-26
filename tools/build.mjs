// 打包前端到 dist/。角色檔由 convert.mjs 產生，要先執行。
import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { HASU, NIJI } from './convert.mjs';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
export const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

// 每位角色的檔案與大小；還沒轉檔的 url 為 undefined
function findModels(assets) {
  const names = existsSync(assets) ? readdirSync(assets) : [];
  return [...NIJI, ...HASU].map(({ id }) => {
    const name = names.find((name) => name.startsWith(`${id}.`) && name.endsWith('.bin'));
    return name ? { id, url: `assets/${name}`, size: statSync(join(assets, name)).size } : { id };
  });
}

export async function build({ outDir = DIST } = {}) {
  const assets = join(outDir, 'assets');
  mkdirSync(assets, { recursive: true });
  const models = findModels(assets);
  const missing = models.filter(({ url }) => !url).map(({ id }) => id);
  if (missing.length) throw new Error(`dist/assets/ 缺少角色檔 ${missing.join('、')}，請先執行 npm run convert`);
  const heroes = Object.fromEntries(models.slice(0, NIJI.length).map((model) => [model.id, model]));
  const zombies = models.slice(NIJI.length);
  await esbuild.build({
    entryPoints: [join(SRC, 'main.js'), join(SRC, 'style.css')],
    outdir: outDir,
    bundle: true,
    format: 'esm',
    minify: true,
    target: ['es2022'],
    loader: { '.woff2': 'file' },
    assetNames: 'assets/[name].[hash]',
    define: { __MODELS__: JSON.stringify({ heroes, zombies }) },
  });
  copyFileSync(join(SRC, 'index.html'), join(outDir, 'index.html'));
  const license = join(SRC, 'assets/OFL.txt');
  if (existsSync(license)) copyFileSync(license, join(assets, 'OFL.txt'));
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  // npm test 用：沒有角色檔時略過，不需要畫面的測試仍可執行
  if (process.argv.includes('--if-converted') && findModels(join(DIST, 'assets')).some(({ url }) => !url)) console.log('角色檔不齊全，略過打包');
  else await build();
}
