// 操作教學的畫面：半透明的遮罩只挖空要教的東西，上面是說明，下面可以跳過。
// 遮罩與卡片都不接收點擊，操作照常傳給遊戲；只有按鈕可以按。
import { WEAPONS } from '../config.js';
import { onPress } from './press.js';

const HOLES = 3; // 同時最多挖空幾個
const TEXT = { move: 'mode', aim: 'mode', health: '', power: 'mode', weapon: 'weapon', pause: 'mode' }; // 說明依什麼而不同

// 這把武器會過熱、要冷卻，還是都不用等
const waiting = (weapon) => {
  const { kind, heat, burst, rate } = WEAPONS[weapon];
  if (heat) return 'heat';
  return kind === 'melee' ? 'melee' : burst || rate <= 1 ? 'wait' : 'none';
};

export function createTutorialView(root, { i18n, onNext, onSkip, onCheck }) {
  const element = document.createElement('div');
  element.className = 'tutorial';
  element.hidden = true;
  element.innerHTML = `
    <svg aria-hidden="true"><mask id="tutorial-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="100%" height="100%"><rect width="100%" height="100%" fill="#fff"/>${'<rect class="hole" fill="#000"/>'.repeat(HOLES)}</mask><rect class="veil" width="100%" height="100%" mask="url(#tutorial-mask)"/></svg>
    <div class="card" role="status"><small></small><p></p><button type="button" class="sign primary" data-act="next"></button></div>
    <div class="foot"><button type="button" class="sign" data-act="skip"></button><button type="button" class="check" role="checkbox" data-act="never"></button></div>`;
  root.append(element);
  const [card, count, text, next, skip, box] = ['.card', 'small', 'p', '[data-act=next]', '[data-act=skip]', '[data-act=never]'].map((selector) => element.querySelector(selector));
  const holes = [...element.querySelectorAll('.hole')];
  let never = true;
  let shown = '';
  const check = (value) => box.setAttribute('aria-checked', String((never = value)));

  onPress(element, (button) => {
    button.blur(); // 之後按空白鍵才不會又按到它
    const { act } = button.dataset;
    if (act === 'next') onNext();
    else if (act === 'skip') onSkip();
    else {
      check(!never);
      onCheck();
    }
  });
  addEventListener('keydown', (event) => {
    if (event.code !== 'Enter' || event.repeat || element.hidden || next.hidden || event.target.closest?.('button')) return;
    onNext();
  });

  return {
    // 不再顯示
    get never() {
      return never;
    },
    // 重新開始教，預設勾選不再顯示
    open() {
      check(true);
    },
    // rects 為要挖空的範圍 { x, y, width, height, round }，每格都可以不同
    show({ step, index, count: total, met, reading }, { mode, weapon, character }, rects) {
      const key = [i18n.language, step, met, mode, weapon, character].join();
      if (key !== shown) {
        shown = key;
        const kind = { mode, weapon: waiting(weapon) }[TEXT[step]];
        element.dataset.step = step;
        count.textContent = `${index + 1} / ${total}`;
        // 大招的說明和選角色時相同
        text.textContent = i18n.t(step === 'effect' ? `power.${character}.note` : `tutorial.${step}${kind ? `.${kind}` : ''}`);
        next.textContent = i18n.t(index === total - 1 ? 'tutorial.start' : 'tutorial.next');
        next.hidden = !reading;
        skip.textContent = i18n.t('tutorial.skip');
        box.textContent = i18n.t('tutorial.never');
        card.classList.toggle('met', met);
      }
      holes.forEach((hole, i) => {
        const { x = 0, y = 0, width = 0, height = 0, round = 0 } = rects[i] ?? {};
        for (const [key, value] of Object.entries({ x, y, width, height, rx: round })) hole.setAttribute(key, value.toFixed(1));
      });
      element.hidden = false;
    },
    hide() {
      element.hidden = true;
    },
  };
}
