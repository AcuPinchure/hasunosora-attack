// 畫面與地板之間的座標換算。鏡頭方向固定，所以只是線性的投影。
// 畫面座標：x 向右、y 向上。朝向 heading 為弧度，0 為 +Z，方向向量是 (sin h, cos h)。
import { CAMERA } from '../config.js';

const yaw = (CAMERA.yawDeg * Math.PI) / 180;
const pitch = (CAMERA.pitchDeg * Math.PI) / 180;
const [SIN, COS] = [Math.sin(pitch), Math.cos(pitch)];
const RIGHT = { x: Math.cos(yaw), z: -Math.sin(yaw) }; // 地板上往畫面右方
const AWAY = { x: -Math.sin(yaw), z: -Math.cos(yaw) }; // 地板上往畫面上方，也就是遠離鏡頭
const MIN_AIM = 0.35; // 準星離角色比這更近時，方向沒有意義

const onFloor = (right, away) => ({ x: right * RIGHT.x + away * AWAY.x, z: right * RIGHT.z + away * AWAY.z });

function unit({ x, z }) {
  const length = Math.hypot(x, z);
  return length > 1e-9 ? { x: x / length, z: z / length } : { x: 0, z: 0 };
}

export const headingOf = ({ x, z }) => Math.atan2(x, z);

// 鍵盤：right、up 為 -1、0、1。斜向剛好沿著地磚
export const keysToWorld = (right, up) => unit(onFloor(right, up));

// 搖桿：地板在畫面上被壓扁，要先還原，角色在畫面上移動的方向才會和手指一致
export const screenToWorld = (x, y) => unit(onFloor(x, y / SIN));

// view = { width, height, center }：畫面涵蓋的單位數，以及畫面正中央看向的位置。結果的 x、y 為 -1..1
export function projectToView({ x, y, z }, { width, height, center }) {
  const [dx, dy, dz] = [x - center.x, y - center.y, z - center.z];
  const right = dx * RIGHT.x + dz * RIGHT.z;
  const away = dx * AWAY.x + dz * AWAY.z;
  return { x: (2 * right) / width, y: (2 * (away * SIN + dy * COS)) / height };
}

// 由角色往準星的方向，以高度 planeY 的水平面計算；太靠近角色時為 null
export function pointerAim(ndc, { width, height, center }, player, planeY) {
  const right = (ndc.x * width) / 2;
  const away = ((ndc.y * height) / 2 - (planeY - center.y) * COS) / SIN;
  const at = onFloor(right, away);
  const to = { x: center.x + at.x - player.x, z: center.z + at.z - player.z };
  return Math.hypot(to.x, to.z) < MIN_AIM ? null : headingOf(to);
}
