// 按下「下一步」之後的演出：轉一圈，停一下，才換到下一頁；出發時轉完就淡出到全黑。
import { clamp01 } from '../math.js';

const SPIN = 0.5; // 轉一圈的秒數

// hold 為轉完之後停住的秒數，fade、dark 為再之後淡出與全黑的秒數
export function createConfirm({ hold = 0.5, fade = 0, dark = 0 } = {}) {
  let time = null;
  return {
    get active() {
      return time !== null;
    },
    // 轉到幾弧度，頭尾平順
    get angle() {
      const t = clamp01((time ?? 0) / SPIN);
      return 2 * Math.PI * t * t * (3 - 2 * t);
    },
    // 畫面多黑，0 到 1
    get shade() {
      return fade && time !== null ? clamp01((time - SPIN - hold) / fade) : 0;
    },
    start() {
      time = 0;
    },
    reset() {
      time = null;
    },
    // 只在演完的那一次回傳 true
    update(dt) {
      if (time === null) return false;
      time += dt;
      if (time < SPIN + hold + fade + dark - 1e-9) return false;
      time = null;
      return true;
    },
  };
}
