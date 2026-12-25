// 觸控的雙搖桿。不碰 DOM，座標為 CSS px、y 向下。
// 右搖桿就是攻擊：拖曳為瞄準並連射，輕點為朝目前的面向打一發。
// 拖出死區算按下一次，之後才靠連射；快速甩一下就放開時，也一定會朝那個方向打出一發。
import { headingOf, screenToWorld } from '../sim/iso.js';

export function createSticks({ radius, deadZone }) {
  const view = { move: null, aim: null };
  let taps = 0;
  let flick = null; // 上一格之後才放開的瞄準方向

  const sideOf = (id) => Object.keys(view).find((side) => view[side]?.id === id);
  function direction(stick) {
    if (!stick) return null;
    const [dx, dy] = [stick.x - stick.baseX, stick.y - stick.baseY];
    return Math.hypot(dx, dy) < radius * deadZone ? null : screenToWorld(dx, -dy);
  }

  return {
    // 目前按住的搖桿：{ baseX, baseY, x, y }，沒有按住則為 null
    view,

    // 每一側只認第一根手指
    down(id, side, x, y) {
      view[side] ??= { id, baseX: x, baseY: y, x, y, dragged: false };
    },

    move(id, x, y) {
      const stick = view[sideOf(id)];
      if (!stick) return;
      const [dx, dy] = [x - stick.baseX, y - stick.baseY];
      const share = Math.min(1, radius / (Math.hypot(dx, dy) || 1));
      Object.assign(stick, { x: stick.baseX + dx * share, y: stick.baseY + dy * share });
      if (stick.dragged || !direction(stick)) return;
      stick.dragged = true;
      if (stick === view.aim) taps++;
    },

    up(id) {
      const side = sideOf(id);
      if (!side) return;
      if (side === 'aim') {
        if (view.aim.dragged) flick = direction(view.aim);
        else taps++;
      }
      view[side] = null;
    },

    // 來電、切換程式等由系統中斷的觸控
    cancel(id) {
      const side = sideOf(id);
      if (side) view[side] = null;
    },

    sample() {
      const held = direction(view.aim);
      const aim = held ?? (taps > 0 ? flick : null);
      const input = { move: direction(view.move) ?? { x: 0, z: 0 }, aim: aim && headingOf(aim), presses: taps, held: false, auto: held !== null };
      taps = 0;
      flick = null;
      return input;
    },

    reset() {
      view.move = view.aim = flick = null;
      taps = 0;
    },
  };
}
