// 各處共用的小函式，不依賴任何東西，src/sim/ 也可以使用

export const lerp = (a, b, t) => a + (b - a) * t;
export const clamp01 = (value) => Math.min(1, Math.max(0, value));
// 限制在 -limit..limit
export const clamp = (value, limit) => Math.max(-limit, Math.min(limit, value));
// 角度換算到 -π..π
export const wrap = (angle) => angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
