// 兩節腿的反向運動：由髖部與腳踝的位置求出角度。
// 大腿與小腿在 0 度時垂直向下；大腿轉 Rx(hipPitch)·Rz(hipRoll)，小腿再轉 Rx(knee)，knee >= 0 為往後彎。
// 髖部沒有扭轉的自由度。腿幾乎折到底時，左右方向改為近似，膝蓋才不會突然甩開。

const FOLDED = 0.3; // 腳踝到髖部的長度低於大腿的這個比例，視為折到底

const clamp = (value, low, high) => Math.min(high, Math.max(low, value));

export function solveLeg({ hip, foot, thigh, shin }) {
  const dx = foot.x - hip.x;
  const dy = foot.y - hip.y;
  const dz = foot.z - hip.z;
  const wanted = Math.hypot(dx, dy, dz);
  // 太遠時伸直、朝向目標；太近時折到底
  const reach = clamp(wanted, Math.abs(thigh - shin) + 1e-6, thigh + shin);
  const cosInside = (thigh ** 2 + shin ** 2 - reach ** 2) / (2 * thigh * shin);
  const knee = Math.PI - Math.acos(clamp(cosInside, -1, 1));

  // 腳踝在大腿座標中的位置是 (0, -down, -back)，再找出把它轉到目標的兩個角度
  const down = thigh + shin * Math.cos(knee);
  const back = shin * Math.sin(knee);
  const side = wanted > 0 ? (dx * reach) / wanted : 0;
  const hipRoll = Math.asin(clamp(side / Math.max(down, thigh * FOLDED), -1, 1));
  const hipPitch = Math.atan2(dz, dy) - Math.atan2(-back, -down * Math.cos(hipRoll));
  return { hipPitch: Math.atan2(Math.sin(hipPitch), Math.cos(hipPitch)), hipRoll, knee };
}
