// 每種武器平時與射擊時的拿法。雙槍以手臂的角度擺出來（parts.js 的 READY），其他武器指定握把的位置與方向。
import { FEEL, WEAPONS } from '../config.js';
import { ease } from './motion.js';
import { READY, lerpArms } from './parts.js';

// 掛在手上的大小，以及刀身相對於前臂抬起的角度（手腕才不會彎得太多）
export const CARRY = {
  pistol: { scale: 1, tilt: 0 },
  shotgun: { scale: 0.88, tilt: 0 },
  smg: { scale: 0.95, tilt: 0 },
  rifle: { scale: 0.88, tilt: 0 },
  saber: { scale: 1, tilt: 0.7 },
  bat: { scale: 1, tilt: 0.7 },
  minigun: { scale: 1, tilt: 0, low: 0.5 }, // low：往下移多少（骨頭的單位），槍管的軸心才會和前臂同一直線
};

export const DUAL = new Set(['pistol', 'minigun']); // 兩手各拿一把

const AIMING = [-1.57, 0, -0.93, 0, 0]; // 雙槍往前舉平
const LOWERED = [-1.05, 0, -0.93, 0, 0]; // 機槍很重，沒開火時提在腰前
const RELAXED = [-0.12, -0.25, -0.62, -0.35, 0]; // 沒有握著東西的手自然垂著

// 手臂的角度 [左, 右]。raised 為 0 時雙槍舉在肩旁，swing 為此時左手往前擺的角度，右手相反。
// lean 為上半身的前傾，手臂往回抬同樣的角度，槍才會保持水平
export function armsOf(id, { raised = 0, lean = 0, swing = 0 } = {}) {
  const rest = id === 'pistol' ? READY : id === 'minigun' ? LOWERED : RELAXED;
  const aiming = DUAL.has(id) ? [AIMING[0] - lean, ...AIMING.slice(1)] : RELAXED;
  const arm = (forward) => lerpArms([rest[0] - forward, ...rest.slice(1)], aiming, raised);
  return [arm(swing), arm(-swing)];
}

const chest = (at, dir, up, more) => ({ at, dir, up, ...more });

export const HOLDS = {
  // 低姿戒備：槍托靠在右胸，槍口朝左下，左手托著護木
  shotgun: { idle: chest([-0.09, 0.03, 0.14], [0.74, -0.46, 0.48], [0.35, 0.88, 0.3], { left: 1 }), aim: { at: [-0.06, 0.145, 0.11], left: 1 } },
  smg: { idle: chest([-0.08, 0.03, 0.15], [0.74, -0.46, 0.48], [0.35, 0.88, 0.3], { left: 1 }), aim: { at: [-0.055, 0.145, 0.13], left: 1 } },
  rifle: { idle: chest([-0.09, 0.03, 0.14], [0.74, -0.46, 0.48], [0.35, 0.88, 0.3], { left: 1 }), aim: { at: [-0.06, 0.15, 0.11], left: 1 } },
  // 握在右腰前，劍身斜過身前、指向左上；跑步時劍尖斜指右前方的地面
  saber: { idle: chest([-0.13, -0.09, 0.17], [0.72, 0.66, 0.26], [-0.5, 0.85, -0.1]), run: chest([-0.21, -0.1, 0.07], [-0.45, -0.36, 0.82], [0, 0.9, 0.4]) },
  // 橫扛在頸後的肩上，右手在肩旁握著；跑步時雙手橫握在腰前，棒頭朝左上
  bat: {
    idle: chest([-0.23, 0.13, -0.07], [0.97, 0.2, -0.17], [0, 0, 1], { pole: [-0.5, -0.85, 0.1] }),
    run: chest([-0.17, -0.1, 0.13], [0.93, 0.3, 0.2], [-0.3, 0.9, 0.2], { left: 1, along: 0.36 }),
  },
};

const LOWER = 0.5; // 雙手握的槍收回得慢一點
const LEVEL = { dir: [0, 0, 1], up: [0, 1, 0], space: 'aim' };
const HIGH = chest([-0.24, 0.3, 0.04], [-0.35, 0.93, 0.1], [0, 0, 1]); // 慶祝時高舉
const FLOOR = { space: 'body', at: [-0.26, 0.05, 0.12], dir: [-0.3, 0.02, 0.95], up: [-1, 0.2, 0] }; // 倒下時落在身旁的地板上

// 武器在這一刻的位置。raised 為舉槍的程度，running 為跑步的程度，sway 為步伐的擺動，kick 為後座力 0..1
export function holdWeapon(id, { state, stateTime, raised, running, sway, kick }) {
  const hold = HOLDS[id];
  if (!hold) return [];
  const idle = { ...hold.idle, at: hold.idle.at.map((value, i) => value + (i === 1 ? 0.012 * sway : 0)) };
  const list = [];
  const add = (target, weight) => weight > 0 && list.push({ ...target, weight });
  if (state === 'down') {
    // 先放到身前，再落到地板上，才不會穿過身體
    const lowered = hold.run ? ease(0, 0.5, stateTime) : 0;
    const fallen = ease(hold.run ? 0.4 : 0.3, 1.15, stateTime);
    add(idle, (1 - fallen) * (1 - lowered));
    if (hold.run) add({ ...hold.run, left: 0 }, (1 - fallen) * lowered);
    add(FLOOR, fallen);
    return list;
  }
  const high = state === 'cheer' ? ease(0.1, 0.46, stateTime) * (1 - ease(0.85, 1.35, stateTime)) : 0;
  const share = 1 - high;
  add(HIGH, high);
  const aimed = hold.aim ? raised : 0;
  add(idle, share * (1 - aimed) * (hold.run ? 1 - running : 1));
  if (hold.run) add(hold.run, share * running);
  if (aimed) {
    const { back, rise } = WEAPONS[id].feel.recoil;
    const [x, y, z] = hold.aim.at;
    add({ ...LEVEL, ...hold.aim, at: [x, y + 0.08 * rise * kick, z - back * kick], dir: [0, Math.sin(rise * kick), Math.cos(rise * kick)] }, share * aimed);
  }
  return list;
}

// 剛開火時很快退到底，再平順回來。結果為 0..1
export function recoilAt(t, seconds) {
  if (t < FEEL.recoilRise) return t / FEEL.recoilRise;
  const u = (t - FEEL.recoilRise) / (seconds - FEEL.recoilRise);
  return u < 1 ? (1 - u) ** 2 : 0;
}

// 停火多久之後，槍還舉著的程度
export function raisedAt(id, sinceShot) {
  const from = WEAPONS[id].raised ?? FEEL.raisedSeconds;
  return 1 - ease(from, from + (DUAL.has(id) ? FEEL.lowerSeconds : LOWER), sinceShot);
}
