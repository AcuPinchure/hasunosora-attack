// 鏡頭震動：往隨機方向彈開，很快收回。結果是畫面上的位移（單位同場景）。
import { FEEL } from '../config.js';

export function createShake() {
  let strength = 0;
  let left = 0;
  let angle = 0;
  return {
    scale: 1, // 玩家的設定：0 為關
    kick(amount) {
      const wanted = amount * this.scale;
      if (wanted <= 0 || (left > 0 && strength * (left / FEEL.shakeSeconds) > wanted)) return;
      strength = wanted;
      left = FEEL.shakeSeconds;
      angle = Math.random() * Math.PI * 2;
    },
    update(dt) {
      if (left <= 0 || this.scale === 0) return { x: 0, y: 0 };
      const share = left / FEEL.shakeSeconds;
      left -= dt;
      const swing = strength * share * share * Math.cos((1 - share) * Math.PI * 3);
      return { x: Math.cos(angle) * swing, y: Math.sin(angle) * swing };
    },
  };
}
