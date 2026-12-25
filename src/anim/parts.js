// 身體各部位的擺法，供每個動作共用。
// 角度以左側為準，右側由 mirror 產生：左右對稱時 ry、rz 變號。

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

export function setArms(bones, left, right = left) {
  const split = ([rx, ry, rz, ey, ez]) => [[rx, ry, rz], [0, ey, ez]];
  const [[leftArm, leftElbow], [rightArm, rightElbow]] = [split(left), split(right)];
  pair(bones, '腕', leftArm, rightArm);
  pair(bones, 'ひじ', leftElbow, rightElbow);
}

// 手臂垂在身側，槍口朝下
export const RELAXED = [-0.12, 0, -0.62, 0, 0];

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
