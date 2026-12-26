// 觸控搖桿與大招鈕的外觀。搖桿本身不接收觸控，由 canvas 統一處理。
import { TOUCH } from '../config.js';

export function createTouchView(root) {
  const element = document.createElement('div');
  element.className = 'sticks';
  element.style.setProperty('--radius', `${TOUCH.radius}px`);
  element.innerHTML = `
    <div class="stick" data-side="move"><i></i></div>
    <div class="stick" data-side="aim"><i></i></div>
    <button class="super" type="button" disabled>★</button>`;
  root.append(element);
  const star = element.querySelector('.super');
  let shown = '';
  const sticks = { move: element.querySelector('[data-side=move]'), aim: element.querySelector('[data-side=aim]') };

  return {
    // 用 pointerdown：另一手按著搖桿時也要能按
    onSuper: (listener) => star.addEventListener('pointerdown', (event) => {
      event.preventDefault();
      if (!star.disabled) listener();
    }),
    // share 為集氣的進度；usable 為現在按了有作用
    charge(share, usable) {
      const next = `${share.toFixed(3)} ${usable}`;
      if (next === shown) return;
      shown = next;
      star.style.setProperty('--share', share);
      star.disabled = !usable;
    },
    // view 同 sticks.js；沒有按住的搖桿回到樣式表中的固定位置
    update(view) {
      for (const [side, stick] of Object.entries(sticks)) {
        const held = view[side];
        stick.classList.toggle('held', held !== null);
        stick.style.translate = held ? `${held.baseX}px ${held.baseY}px` : '';
        stick.firstElementChild.style.translate = held ? `${held.x - held.baseX}px ${held.y - held.baseY}px` : '';
      }
    },
    setVisible(visible) {
      element.hidden = !visible;
    },
  };
}
