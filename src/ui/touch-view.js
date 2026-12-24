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
  const sticks = { move: element.querySelector('[data-side=move]'), aim: element.querySelector('[data-side=aim]') };

  return {
    superButton: element.querySelector('.super'),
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
