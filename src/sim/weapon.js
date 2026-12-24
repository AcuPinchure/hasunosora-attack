// 雙槍的射擊節奏：左右輪流，沒有換彈，只限制最快的射速。
import { WEAPON } from '../config.js';

const CLICK_GAP = 1 / WEAPON.clickRate;
const AUTO_GAP = 1 / WEAPON.autoRate;
const EPSILON = 1e-9;

export function createWeapon() {
  let since = Infinity; // 距離上一發的時間
  let queued = false; // 間隔內又按了一下，等間隔結束立刻打出；最多記一發
  let next = 'L';

  function fire(gap, dt) {
    // 多出不到一格的時間留給下一發，實際射速才不會因幀率而變慢
    const extra = since - gap;
    since = extra <= dt ? Math.max(0, extra) : 0;
    const hand = next;
    next = hand === 'L' ? 'R' : 'L';
    return hand;
  }

  return {
    // 這一步要開火的手，沒有則為 null
    step(dt, { presses, auto }) {
      since += dt;
      const waiting = presses + queued;
      if (waiting > 0 && since >= CLICK_GAP - EPSILON) {
        queued = waiting > 1;
        return fire(CLICK_GAP, dt);
      }
      queued = waiting > 0;
      if (!queued && auto && since >= AUTO_GAP - EPSILON) return fire(AUTO_GAP, dt);
      return null;
    },
    reset() {
      queued = false;
    },
  };
}
