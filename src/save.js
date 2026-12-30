// 進度與設定，存在瀏覽器裡。內容可能是舊版或壞掉的，逐欄檢查；不能存檔時只留在記憶體中。
import { CHARACTER_IDS, WEAPON_IDS } from './config.js';
import { STRINGS } from './ui/strings.js';

const KEY = 'hasunosora-attack';
export const SHAKES = { off: 0, weak: 0.5, normal: 1 };
export const RESOLUTIONS = { high: 1, medium: 0.75, low: 0.5, lowest: 0.35 }; // 佔裝置最高解析度的比例

const READ = {
  cleared: (value) => (Array.isArray(value) ? value.filter((id) => typeof id === 'string') : []),
  best: (value) => (Number.isSafeInteger(value) && value > 0 ? value : 0), // 試煉中最多打倒幾隻
  language: (value) => (Object.hasOwn(STRINGS, value) ? value : null),
  volume: (value) => (typeof value === 'number' && value >= 0 && value <= 1 ? value : 0.7),
  music: (value) => (typeof value === 'number' && value >= 0 && value <= 1 ? value : 0.8),
  shake: (value) => (Object.hasOwn(SHAKES, value) ? value : 'normal'),
  resolution: (value) => (Object.hasOwn(RESOLUTIONS, value) ? value : 'high'),
  shadow: (value) => (value === 'off' ? 'off' : 'on'),
  impact: (value) => (value === 'off' ? 'off' : 'on'), // 大招命中時的黑白畫面
  tutorial: (value) => (value === 'off' ? 'off' : 'on'), // 出擊時是否先教操作
  turn: (value) => (value === 'on' ? 'on' : 'off'), // 手機直向時把畫面轉 90 度
  character: (value) => (CHARACTER_IDS.includes(value) ? value : CHARACTER_IDS[0]),
  weapon: (value) => (WEAPON_IDS.includes(value) ? value : WEAPON_IDS[0]),
};

export function createSave(storage) {
  let stored = null;
  try {
    stored = JSON.parse(storage.getItem(KEY));
  } catch {}
  const data = { version: 1 };
  for (const key in READ) data[key] = READ[key](stored?.[key] ?? '');
  return {
    data,
    update(patch) {
      Object.assign(data, patch);
      try {
        storage.setItem(KEY, JSON.stringify(data));
      } catch {}
    },
  };
}
