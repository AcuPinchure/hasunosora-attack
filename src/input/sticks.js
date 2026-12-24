// 觸控的雙搖桿。不碰 DOM，座標為 CSS px、y 向下。
// 右搖桿就是攻擊：拖曳為瞄準並連射，輕點為朝目前的面向打一發。
import { headingOf, screenToWorld } from '../sim/iso.js';

export function createSticks({ radius, deadZone }) {
  const view = { move: null, aim: null };
  let taps = 0;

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
      if (direction(stick)) stick.dragged = true;
    },

    up(id) {
      const side = sideOf(id);
      if (!side) return;
      if (side === 'aim' && !view.aim.dragged) taps++;
      view[side] = null;
    },

    // 來電、切換程式等由系統中斷的觸控
    cancel(id) {
      const side = sideOf(id);
      if (side) view[side] = null;
    },

    sample() {
      const aim = direction(view.aim);
      const input = { move: direction(view.move) ?? { x: 0, z: 0 }, aim: aim && headingOf(aim), presses: taps, auto: aim !== null };
      taps = 0;
      return input;
    },

    reset() {
      view.move = view.aim = null;
      taps = 0;
    },
  };
}
