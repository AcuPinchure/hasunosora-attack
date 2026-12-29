// 打包前端到 dist/。角色檔由 convert.mjs 產生，要先執行。
import { createHash } from 'node:crypto';
import { copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as esbuild from 'esbuild';
import { POWERS } from '../src/config.js';
import { GAME_ASSETS_DIR, HASU, NIJI } from './convert.mjs';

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

// 用檔案的音效：程式用的名稱 → 檔名。檔案不進 git，沒有的由 src/audio.js 合成的代替
export const SOUND_FILES = {
  select: 'main_menu_select.mp3',
  shot: 'pistol_shot.mp3', shotgunShot: 'shotgun_shot.mp3', pump: 'shotgun_pump.mp3', smgShot: 'smg_shot.mp3', rifleShot: 'rifle_shot.mp3',
  overheat: 'overheat.mp3', saberSwing: 'light_saber_swing.mp3', saberHit: 'light_saber_hit.mp3', batSwing: 'bat_swing.mp3', batHit: 'bat_hit.mp3', finisher: 'combo_finisher.mp3',
  zombieHit: 'zombie_hit.mp3', claw: 'zombie_swing.mp3', poof: 'poof.mp3',
  hurt: 'player_hurt.mp3', down: 'game_over.mp3', clear: 'level_clear.mp3', stage: 'trial_stage_up.mp3',
  charged: 'superpower_charged.mp3', heartPop: 'heart_explosion.mp3', bubblePop: 'bubble_pop.mp3', burst: 'decoy_explosion.mp3', wind: 'elemental_spell_impact_wind.mp3',
  ...Object.fromEntries(Object.keys(POWERS).map((id) => [`power_${id}`, `superpower_${id}.mp3`])),
  power_kasumi: 'decoy_explosion.mp3', power_mia: 'superpower_shioriko.mp3', // 與別的共用
};
// 背景音樂，沒有檔案就不播
export const MUSIC_FILES = { menu: 'main_menu.mp3', select: 'character_select.mp3' };
export function copySounds(assets, from = join(GAME_ASSETS_DIR, 'sound'), files = SOUND_FILES) {
  const urls = {};
  for (const [key, file] of Object.entries(files)) {
    if (!existsSync(join(from, file))) continue;
    const hash = createHash('sha256').update(readFileSync(join(from, file))).digest('hex').slice(0, 8);
    const name = file.replace(/(\.\w+)$/, `.${hash}$1`);
    copyFileSync(join(from, file), join(assets, name));
    urls[key] = `assets/${name}`;
  }
  return urls;
}

// 開發用的頁面，放在 /debug/ 底下，不會從遊戲連過去
const DEBUG = { '': '開發工具', cutin: '大招動畫', weapons: '武器檢視' };
function writeDebug(outDir) {
  const write = (name, html) => {
    mkdirSync(join(outDir, 'debug', name), { recursive: true });
    writeFileSync(join(outDir, 'debug', name, 'index.html'), html);
  };
  const base = (name) => `<base href="${name ? '../../' : '../'}">`; // 素材與主程式都在最上層
  for (const [name, title] of Object.entries(DEBUG))
    write(name, `<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
${base(name)}
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<link rel="icon" href="data:,">
<title>${title}</title>
<link rel="stylesheet" href="debug/debug.css">
</head>
<body>
${name ? '' : readFileSync(join(SRC, 'debug/index.html'), 'utf8')}</body>${name ? `\n<script type="module" src="debug/${name}.js"></script>` : ''}
</html>
`);
  // 與正式遊戲相同，多了測試按鈕
  const game = readFileSync(join(SRC, 'index.html'), 'utf8');
  write('play', game.replace('<html ', '<html data-debug ').replace('<meta charset="utf-8">', `$&\n${base('play')}`));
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
    entryPoints: ['main.js', 'style.css', 'debug/cutin.js', 'debug/weapons.js', 'debug/debug.css'].map((name) => join(SRC, name)),
    outbase: SRC,
    outdir: outDir,
    bundle: true,
    format: 'esm',
    minify: true,
    target: ['es2022'],
    loader: { '.woff2': 'file' },
    assetNames: 'assets/[name].[hash]',
    define: { __MODELS__: JSON.stringify({ heroes, zombies }), __SOUNDS__: JSON.stringify(copySounds(assets)), __MUSIC__: JSON.stringify(copySounds(assets, join(GAME_ASSETS_DIR, 'bgm'), MUSIC_FILES)) },
  });
  copyFileSync(join(SRC, 'index.html'), join(outDir, 'index.html'));
  writeDebug(outDir);
  const license = join(SRC, 'assets/OFL.txt');
  if (existsSync(license)) copyFileSync(license, join(assets, 'OFL.txt'));
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  // npm test 用：沒有角色檔時略過，不需要畫面的測試仍可執行
  if (process.argv.includes('--if-converted') && findModels(join(DIST, 'assets')).some(({ url }) => !url)) console.log('角色檔不齊全，略過打包');
  else await build();
}
