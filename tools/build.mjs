// 打包前端到 dist/。角色檔由 convert.mjs 產生，要先執行。
import { copyFileSync, existsSync, mkdirSync, readdirSync, realpathSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';

const SRC = fileURLToPath(new URL('../src/', import.meta.url));
export const DIST = fileURLToPath(new URL('../dist/', import.meta.url));

const findModel = (assets) => existsSync(assets) && readdirSync(assets).find((name) => /^ayumu\..*\.bin$/.test(name));

export async function build({ outDir = DIST } = {}) {
  const assets = join(outDir, 'assets');
  mkdirSync(assets, { recursive: true });
  const model = findModel(assets);
  if (!model) throw new Error('dist/assets/ 沒有角色檔，請先執行 npm run convert');
  await esbuild.build({
    entryPoints: [join(SRC, 'main.js'), join(SRC, 'style.css')],
    outdir: outDir,
    bundle: true,
    format: 'esm',
    minify: true,
    target: ['es2022'],
    loader: { '.woff2': 'file' },
    assetNames: 'assets/[name].[hash]',
    define: { __MODEL__: JSON.stringify({ url: `assets/${model}`, size: statSync(join(assets, model)).size }) },
  });
  copyFileSync(join(SRC, 'index.html'), join(outDir, 'index.html'));
  const license = join(SRC, 'assets/OFL.txt');
  if (existsSync(license)) copyFileSync(license, join(assets, 'OFL.txt'));
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  // npm test 用：沒有角色檔時略過，不需要畫面的測試仍可執行
  if (process.argv.includes('--if-converted') && !findModel(join(DIST, 'assets'))) console.log('沒有角色檔，略過打包');
  else await build();
}
