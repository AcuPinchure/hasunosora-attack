// 身體各部位的擺法，供每個動作共用。
// 角度以左側為準，右側由 mirror 產生：左右對稱時 ry、rz 變號。

import { lerp } from '../math.js';

export const FEET_APART = 0.9; // 兩腳的間距，相對於原始姿勢

// 鞋子轉動 pitch 之後，最低點剛好離地 lift
export function foot(side, body, { x = body.ankle.x * FEET_APART, z = 0, lift = 0, pitch = 0, yaw = 0 } = {}) {
  let lowest = Infinity;
  for (const [y, along] of body.sole) lowest = Math.min(lowest, y * Math.cos(pitch) - along * Math.sin(pitch));
  return { x: side * x, y: lift - lowest, z, pitch, yaw };
}

const mirror = ([rx, ry, rz]) => [rx, -ry, -rz];

export function pair(bones, name, left, right = left) {
  bones[`左${name}`] = left;
  bones[`右${name}`] = mirror(right);
}

// 手臂的角度：[肩 x, y, z, 肘 y, z, x, 腕 x, y, z]，後面沒寫的為 0
export function setArms(bones, left, right = left) {
  const split = ([rx, ry, rz, ey = 0, ez = 0, ex = 0, wx = 0, wy = 0, wz = 0]) => [[rx, ry, rz], [ex, ey, ez], [wx, wy, wz]];
  const [l, r] = [split(left), split(right)];
  ['腕', 'ひじ', '手首'].forEach((name, i) => pair(bones, name, l[i], r[i]));
}
export const lerpArms = (a, b, t) => Array.from({ length: 9 }, (_, i) => lerp(a[i] ?? 0, b[i] ?? 0, t));

// 沒有射擊時：手肘彎著，雙槍舉在肩旁、槍口朝上。手比肩膀低並略往外，槍才不會碰到頭髮。
// 角度是以真實的模型搜尋出來的
export const READY = [-0.23, 0.13, -0.41, -0.25, -0.58, -2.04, -0.63, -0.28, -0.44];

// 裙骨由前面中央（１）排到後面中央（５）。front、side、back 為往外張開的角度，不含蓋住大腿所需的部分。
export function setSkirt(bones, { front = 0, side = 0, back = 0 }) {
  const panels = [
    [-front, 0, 0],
    [-front * 0.92, 0, side * 0.5],
    [-front * 0.25, 0, side],
    [back * 0.8, 0, side * 0.7],
    [back, 0, 0],
  ];
  ['１', '２', '３', '４', '５'].forEach((n, i) => pair(bones, `ｽｶｰﾄ${n}`, panels[i]));
}

const CHIN_UP = -0.27; // 鏡頭在斜上方，略微抬頭才看得清楚臉，也不會像在瞪人

// 頭的轉動分給脖子與頭
export function setHead(bones, [turnX, ry, rz], gaze = [0, 0, 0]) {
  const rx = CHIN_UP + turnX;
  bones.首 = [rx * 0.3, ry * 0.3, rz * 0.3];
  bones.頭 = [rx * 0.7, ry * 0.7, rz * 0.7];
  bones.両目 = gaze;
}
