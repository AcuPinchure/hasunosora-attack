// 動作共用的數學：曲線、週期與固定的亂數。全部是純函式。
import { clamp01, lerp } from '../math.js';

const TAU = Math.PI * 2;

export const lerpAll = (a, b, t) => a.map((value, i) => lerp(value, b[i], t));
export const wave = (t, period, phase = 0) => Math.sin(TAU * (t / period + phase));

// x 由 low 到 high 時，由 0 平順升到 1
export function ease(low, high, x) {
  const t = clamp01((x - low) / (high - low));
  return t * t * t * (t * (6 * t - 15) + 10);
}

// 固定的 0..1 亂數
export function hash(seed, n) {
  let h = Math.imul(Math.floor(seed) ^ 0x9e3779b9, 0x85ebca6b) ^ Math.imul(n + 1, 0xc2b2ae35);
  h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d);
  h = Math.imul(h ^ (h >>> 12), 0x297a2d39);
  return ((h ^ (h >>> 15)) >>> 0) / 2 ** 32;
}

// 平順通過每個 [x, y] 的曲線，不會超出相鄰兩點的範圍；頭尾的速度為 0
export function curve(points) {
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const tangent = points.map((_, i) => {
    const [before, after] = [slope[i - 1] ?? 0, slope[i] ?? 0];
    return before * after > 0 ? (2 * before * after) / (before + after) : 0;
  });
  return (x) => {
    if (x <= points[0][0]) return points[0][1];
    const i = points.findIndex(([end]) => x < end) - 1;
    if (i < 0) return points.at(-1)[1];
    const [[x0, y0], [x1, y1]] = [points[i], points[i + 1]];
    const width = x1 - x0;
    const t = (x - x0) / width;
    const u = 1 - t;
    const y =
      y0 * u * u * (1 + 2 * t) + y1 * t * t * (3 - 2 * t) + width * t * u * (tangent[i] * u - tangent[i + 1] * t);
    return Math.min(Math.max(y0, y1), Math.max(Math.min(y0, y1), y));
  };
}

