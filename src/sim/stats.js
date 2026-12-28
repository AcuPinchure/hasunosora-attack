// 選武器畫面的屬性條。一律由規則算出來，調整 WEAPONS 之後會自己跟著變。
import { WEAPON_IDS, WEAPONS } from '../config.js';
import { createWeapon } from './weapon.js';

const SIGHT = 8; // 直線子彈打得到牆邊，以畫面看得到的範圍算滿格
const HELD = 300; // 模擬按住攻擊鍵幾秒，過熱與冷卻都算進去
const FRAME = 1 / 60;

// 按住不放時，平均每分鐘攻擊幾次
function rateOf(id) {
  const weapon = createWeapon(id);
  let count = 0;
  for (let i = 0; i < HELD / FRAME; i++) count += weapon.step(FRAME, { presses: 0, auto: true }).length;
  return (count / HELD) * 60;
}

function measure(id) {
  const { damage, bands, swings } = WEAPONS[id];
  const most = (key) => Math.max(0, ...(swings ?? []).map((swing) => swing[key] ?? 0));
  return {
    damage: damage ?? bands?.[0][1] ?? swings[0].damage,
    rate: rateOf(id),
    knock: Math.max(most('knock'), most('launch')),
    reach: bands?.at(-1)[0] ?? (swings ? most('reach') : SIGHT),
  };
}

let table = null;
// { damage, rate, knock, reach }，每一項為 { value, best, share }，best 為最好的那一把，share 為佔最好的那一把的比例
export function statsOf(id) {
  if (!table) {
    const all = Object.fromEntries(WEAPON_IDS.map((one) => [one, measure(one)]));
    const best = (key) => Math.max(...Object.values(all).map((one) => one[key]));
    table = Object.fromEntries(Object.entries(all).map(([one, values]) => [one, Object.fromEntries(Object.entries(values).map(([key, value]) => [key, { value, best: best(key), share: value / best(key) }]))]));
  }
  return table[id];
}
