// 開發用：檢視六種武器與十二個代表色。用法：npm run weapons
// 頁面放在暫存資料夾，不會出現在 dist/。PORT 可改連接埠，預設 8082
import { mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { serve } from './serve.mjs';

const STYLE = `
  html, body { margin: 0; height: 100%; overflow: hidden; font: 600 15px/1.35 'Hiragino Maru Gothic ProN', 'PingFang TC', 'Microsoft JhengHei', sans-serif; color: #2d4379; background: #c3d6ee; }
  canvas#stage { display: block; width: 100%; height: 100%; touch-action: none; cursor: grab; }
  h1 { position: fixed; left: 16px; top: 10px; margin: 0; font-size: 22px; pointer-events: none; } small { margin-left: 8px; font-size: 12px; opacity: 0.8; }
  nav { position: fixed; display: grid; gap: 7px; } #weapons { left: 16px; top: 56px; width: 130px; }
  #colors { left: 16px; right: 16px; bottom: 14px; grid-template-columns: repeat(auto-fit, minmax(82px, 1fr)); }
  button { font: inherit; color: inherit; padding: 7px 10px; background: #fff; border: 2px solid #2d4379; border-radius: 9px; cursor: pointer; }
  button.on { background: #2d4379; color: #fff; } #colors button { display: grid; justify-items: center; gap: 2px; padding: 6px 2px; } #colors small { margin: 0; font-size: 10px; }
  i { width: 60%; height: 16px; border-radius: 5px; border: 1.5px solid #fff; box-shadow: 0 0 0 1px #2d437966; }
  #all { position: fixed; inset: 56px 16px 100px 162px; display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; overflow: auto; } #all[hidden] { display: none; }
  figure { margin: 0; position: relative; } img { width: 100%; border-radius: 10px; display: block; } figcaption { position: absolute; left: 10px; top: 6px; }`;

export async function openViewer(port = 0) {
  const root = mkdtempSync(join(tmpdir(), 'ha-weapons-'));
  const clean = () => rmSync(root, { recursive: true, force: true });
  try {
    await esbuild.build({ entryPoints: [fileURLToPath(new URL('weapons-page.js', import.meta.url))], outfile: join(root, 'page.js'), bundle: true, format: 'esm' });
    writeFileSync(join(root, 'index.html'), `<!doctype html><html lang="zh-Hant"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><link rel="icon" href="data:,"><title>武器檢視</title><style>${STYLE}</style><body></body><script type="module" src="page.js"></script></html>`);
    const server = await serve({ root, port });
    return { ...server, root, close: () => server.close().then(clean) };
  } catch (error) {
    clean();
    throw error;
  }
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const viewer = await openViewer(Number(process.env.PORT || 8082));
  console.log(`在這台電腦開啟 ${viewer.origin}（按 Ctrl+C 結束）`);
  for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => viewer.close().then(() => process.exit()));
}
