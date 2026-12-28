// 從 game_assets/fonts/Huninn-Regular.ttf（或 $GAME_ASSETS_DIR）取出介面用到的字，做成內附的字型。改動 strings.js 之後執行。
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import subsetFont from 'subset-font';
import { LANGUAGES, STRINGS } from '../src/ui/strings.js';
import { GAME_ASSETS_DIR } from './convert.mjs';

const ASSETS = fileURLToPath(new URL('../src/assets/', import.meta.url));
const ascii = String.fromCharCode(...Array.from({ length: 95 }, (_, i) => 32 + i));

// 字型支援的字碼（cmap 的 format 4 或 12）
function charactersOf(font) {
  const table = Array.from({ length: font.readUInt16BE(4) }, (_, i) => 12 + i * 16).find((at) => font.toString('latin1', at, at + 4) === 'cmap');
  const cmap = font.readUInt32BE(table + 8);
  const found = new Set();
  for (let i = 0; i < font.readUInt16BE(cmap + 2); i++) {
    const at = cmap + font.readUInt32BE(cmap + 8 + i * 8);
    const format = font.readUInt16BE(at);
    if (format === 12) {
      for (let g = 0; g < font.readUInt32BE(at + 12); g++) {
        const group = at + 16 + g * 12;
        for (let code = font.readUInt32BE(group); code <= font.readUInt32BE(group + 4); code++) found.add(code);
      }
    } else if (format === 4) {
      const size = font.readUInt16BE(at + 6);
      for (let s = 0; s < size; s += 2) {
        const [end, start] = [font.readUInt16BE(at + 14 + s), font.readUInt16BE(at + 16 + size + s)];
        for (let code = start; code <= end && code < 0xffff; code++) found.add(code);
      }
    }
  }
  return found;
}

const source = readFileSync(join(GAME_ASSETS_DIR, 'fonts/Huninn-Regular.ttf'));
const chars = [...new Set(ascii + JSON.stringify([STRINGS, LANGUAGES]))].sort().join('');
const known = charactersOf(source);
const missing = [...chars].filter((char) => !known.has(char.codePointAt(0)));
if (missing.length) throw new Error(`字型沒有這些字：${missing.join(' ')}`);

const font = await subsetFont(source, chars, { targetFormat: 'woff2' });
writeFileSync(join(ASSETS, 'huninn-subset.woff2'), font);
writeFileSync(join(ASSETS, 'huninn-chars.txt'), chars);
console.log(`${[...chars].length} 個字，${(font.length / 1024).toFixed(0)} KB`);
