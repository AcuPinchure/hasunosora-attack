// 玩家角色的演出：依規則中的狀態擺出姿勢。
import { clamp, clamp01 } from '../math.js';
import { measureBody } from './body.js';
import { createHips, ready, scurry } from './locomotion.js';
import { applyPose, blendPose } from './pose.js';
import { createSway } from './sway.js';

const SETTLE = 0.1; // 站姿與跑姿之間過渡的秒數
const MOST_TWIST = 1.4; // 瞄準突然反轉時，等骨盆跟上之前上半身最多扭這麼多

export function createHero(mesh) {
  const body = measureBody(mesh);
  const sway = createSway(mesh);
  const { group } = mesh;
  let hips = null;
  let clock = 0;
  let running = 0; // 0 為站著，1 為跑步
  let turning = 0;

  return {
    group,
    body,

    // 移到新的位置重新開始，不從上一個姿勢接續
    reset() {
      hips = null;
      running = turning = 0;
      sway.moved();
    },

    update(player, dt) {
      clock += dt;
      hips ??= createHips(player.aim);
      const step = hips.update(dt, player);
      const toward = (now, goal) => now + clamp(goal - now, dt / SETTLE);
      running = toward(running, clamp01(step.speed));
      turning = toward(turning, step.turning ? 1 : 0);
      const context = { body, ...step, turning, twist: clamp(step.twist, MOST_TWIST) };
      const share = running * running * (3 - 2 * running);
      const pose = blendPose(ready(clock, context), scurry(context), share);

      group.position.set(player.x, 0, player.z);
      group.rotation.y = step.hips;
      applyPose(mesh, pose);
      sway.update(dt, group);
      this.pose = pose;
    },
  };
}
