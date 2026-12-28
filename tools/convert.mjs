// 把 game_assets/models/characters/ 的 PMD 轉成網頁用的角色檔，輸出到 dist/assets/<代號>.<hash>.bin。能操作的 12 位維持原樣，當殭屍的 10 位轉成精簡版。
// 用法：npm run convert。game_assets/ 不在專案裡時，以環境變數 GAME_ASSETS_DIR 指定
import { createHash } from 'node:crypto';
import { mkdirSync, readdirSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodeChar } from '../src/char-format.js';
import { MORPHS } from '../src/config.js';
import { decodeImage, encodePNG } from './image.mjs';
import { parsePMD } from './pmd.mjs';
import { simplifyCharacter } from './simplify.mjs';

export const GAME_ASSETS_DIR = process.env.GAME_ASSETS_DIR ?? fileURLToPath(new URL('../game_assets/', import.meta.url));
export const CHARACTERS_DIR = join(GAME_ASSETS_DIR, 'models/characters');
export const NIJI = Object.entries({
  ayumu: 'Uehara Ayumu', setsuna: 'Yuki Setsuna', ai: 'Miyashita Ai', kasumi: 'Nakasu Kasumi', shizuku: 'Osaka Shizuku', rina: 'Tennoji Rina',
  kanata: 'Konoe Kanata', emma: 'Verde Emma', karin: 'Asaka Karin', shioriko: 'Mifune Shioriko', mia: 'Taylor Mia', lanzhu: 'Zhong Lanzhu',
}).map(([id, name]) => ({ id, file: `D-Nijigasaki/${name}.pmd` }));
// 當殭屍的 10 位與精簡後的三角形上限。花帆與小鈴的頭髮很密，5000 會露出頭皮
const DENSE = { kaho: 6000, kosuzu: 6000 };
export const HASU = Object.entries({
  hime: 'Anyoji Hime', megumi: 'Fujishima Megumi', kaho: 'Hinoshita Kaho', kosuzu: 'Kachimachi Kosuzu', ginko: 'Momose Ginko',
  sayaka: 'Murano Sayaka', sachi: 'Oogami Sachi', rurino: 'Osawa Rurino', kozue: 'Otomune Kozue', tsuzuri: 'Yugiri Tsuzuri',
}).map(([id, name]) => ({ id, file: `D-Hasunosora/${name}.pmd`, triangles: DENSE[id] ?? 5000 }));

export const REQUIRED_BONES = [
  'センター', '上半身', '下半身', '首', '頭', '両目',
  ...['左', '右'].flatMap((side) =>
    ['腕', 'ひじ', '手首', '足', 'ひざ', '足首'].map((part) => side + part),
  ),
];

// UV 絕對值超過這個數就視為來源資料損壞
const UV_LIMIT = 100;

// 材質 alpha 達到這個值就當作 1。MMD 作者用 0.98–0.999 當自身陰影的旗標，
// 不是真的半透明；當成透明只會多出 draw call 和排序瑕疵。
const OPAQUE_ALPHA = 0.98;

// 讀進 PMD，整理成 encodeChar 的資料格式
export function readCharacter(entry, charactersDir) {
  const warnings = [];
  const warn = (message) => warnings.push(`${entry.id}: ${message}`);
  try {
    const file = join(charactersDir, entry.file);
    const pmd = parsePMD(readFileSync(file));
    checkBones(pmd.bones);
    const { textures, materials } = loadTextures(pmd.materials, dirname(file), warn);
    const { sources, colors, indices, groups } = mergeMaterials(pmd.indices, materials);
    const char = {
      positions: pick(pmd.positions, 3, sources),
      normals: pick(pmd.normals, 3, sources),
      uvs: pick(cleanUVs(pmd.uvs, warn), 2, sources),
      colors,
      skinIndex: pick(pmd.skinIndex, 2, sources),
      skinWeight: pick(pmd.skinWeight, 2, sources),
      indices,
      bones: pmd.bones,
      morphs: collectMorphs(pmd.morphs, sources),
      groups,
      textures,
    };
    return { char, warnings };
  } catch (error) {
    throw new Error(`${entry.id}: ${error.message}`, { cause: error });
  }
}

export function convertCharacter(entry, charactersDir) {
  const { char, warnings } = readCharacter(entry, charactersDir);
  return { bytes: encodeChar(entry.triangles ? simplifyCharacter(char, entry) : char), warnings };
}

function checkBones(bones) {
  const names = new Set(bones.map((bone) => bone.name));
  const missing = REQUIRED_BONES.filter((name) => !names.has(name));
  if (missing.length) throw new Error(`缺少必要骨頭 ${missing.join('、')}`);
}

// 讀進材質用到的貼圖，回傳 PNG 清單與每個材質用哪一張、是否需要透明。
// PMD 記的檔名大小寫不一定和實際檔案相同。
function loadTextures(materials, dir, warn) {
  const files = new Map(readdirSync(dir).map((name) => [name.toLowerCase(), name]));
  const textures = [];
  const loaded = new Map(); // 小寫檔名 → { texture, seeThrough }
  const none = { texture: -1, seeThrough: false };

  const load = (name) => {
    const file = files.get(name.toLowerCase());
    if (!file) {
      warn(`找不到貼圖 ${name}，改用純色`);
      return none;
    }
    const image = decodeImage(readFileSync(join(dir, file)), extname(file));
    textures.push(encodePNG(image));
    return { texture: textures.length - 1, seeThrough: hasSeeThrough(image.data) };
  };

  return {
    textures,
    materials: materials.map((material) => {
      const key = material.texture.toLowerCase();
      if (key && !loaded.has(key)) loaded.set(key, load(material.texture));
      const { texture, seeThrough } = loaded.get(key) ?? none;
      return { ...material, texture, transparent: material.alpha < OPAQUE_ALPHA || seeThrough };
    }),
  };
}

function hasSeeThrough(rgba) {
  for (let i = 3; i < rgba.length; i += 4) if (rgba[i] < 255) return true;
  return false;
}

// 依「貼圖＋是否透明」合併材質，材質顏色改存成頂點色；同一頂點被不同顏色用到時複製一份。
// sources[i] 是輸出的第 i 個頂點在原模型中的編號。
function mergeMaterials(pmdIndices, materials) {
  const total = materials.reduce((sum, m) => sum + m.count, 0);
  if (total !== pmdIndices.length) throw new Error('材質的索引數總和與三角形不符');

  const merged = new Map();
  let from = 0;
  for (const { texture, transparent, diffuse, ambient, count } of materials) {
    const key = `${texture} ${transparent}`;
    if (!merged.has(key)) merged.set(key, { texture, transparent, parts: [] });
    const color = ambient.map((a, i) => Math.min(1, a + 0.6 * diffuse[i]));
    merged.get(key).parts.push({ from, count, color });
    from += count;
  }
  // 不透明在前；排序是穩定的，各自維持首次出現的順序
  const ordered = [...merged.values()].sort((a, b) => a.transparent - b.transparent);

  const sources = [];
  const colors = [];
  const indices = new Uint32Array(total);
  const seen = new Map(); // 「頂點 顏色」→ 輸出頂點
  let at = 0;
  const groups = ordered.map(({ texture, transparent, parts }) => {
    const start = at;
    for (const { from, count, color } of parts)
      for (const vertex of pmdIndices.subarray(from, from + count)) {
        const key = `${vertex} ${color}`;
        if (!seen.has(key)) {
          seen.set(key, sources.length);
          sources.push(vertex);
          colors.push(...color);
        }
        indices[at++] = seen.get(key);
      }
    return { start, count: at - start, texture, transparent };
  });

  return { sources, colors: new Float32Array(colors), indices, groups };
}

// 依 sources 重排頂點屬性
function pick(array, size, sources) {
  const out = new array.constructor(sources.length * size);
  sources.forEach((vertex, i) => out.set(array.subarray(vertex * size, (vertex + 1) * size), i * size));
  return out;
}

function cleanUVs(uvs, warn) {
  let bad = 0;
  const clean = uvs.map((value) => {
    if (Math.abs(value) <= UV_LIMIT) return value; // NaN 不會通過這個比較
    bad++;
    return 0;
  });
  if (bad) warn(`UV 有 ${bad} 個無效值（非有限值或絕對值超過 ${UV_LIMIT}），已改為 0`);
  return clean;
}

// 只收 MORPHS 列出的表情；複製出來的頂點要跟著動
function collectMorphs(morphs, sources) {
  const copies = Map.groupBy(sources.keys(), (i) => sources[i]); // 原頂點 → 輸出頂點
  return Object.fromEntries(
    Object.entries(MORPHS).map(([key, names]) => {
      const morph = morphs.find(({ name }) => [names].flat().includes(name));
      if (!morph) throw new Error(`缺少表情 ${names}`);
      const indices = [];
      const offsets = [];
      morph.indices.forEach((vertex, i) => {
        // 沒被任何三角形用到的頂點沒有複本，略過
        for (const copy of copies.get(vertex) ?? []) {
          indices.push(copy);
          offsets.push(...morph.offsets.subarray(i * 3, i * 3 + 3));
        }
      });
      return [key, { indices: new Uint32Array(indices), offsets: new Float32Array(offsets) }];
    }),
  );
}

// 轉檔並寫入 outDir/assets/，刪掉同一位角色的舊檔
export function convert(entry, { charactersDir = CHARACTERS_DIR, outDir }) {
  const { bytes, warnings } = convertCharacter(entry, charactersDir);
  const hash = createHash('sha256').update(bytes).digest('hex').slice(0, 8);
  const dir = join(outDir, 'assets');
  const name = `${entry.id}.${hash}.bin`;
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, name), bytes);
  for (const other of readdirSync(dir))
    if (other.startsWith(`${entry.id}.`) && other !== name) rmSync(join(dir, other));
  return { file: `assets/${name}`, size: bytes.length, warnings };
}

if (process.argv[1] && realpathSync(process.argv[1]) === import.meta.filename) {
  const outDir = fileURLToPath(new URL('../dist/', import.meta.url));
  for (const entry of [...NIJI, ...HASU]) {
    const { file, size, warnings } = convert(entry, { outDir });
    for (const warning of warnings) console.warn(`警告 ${warning}`);
    console.log(`${entry.id} → dist/${file}（${Math.round(size / 1024)} KB）`);
  }
}
