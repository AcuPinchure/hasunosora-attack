// 大招動畫的黑邊與招式名，蓋在 canvas 上面。
import { timingOf } from '../render/cutin.js';

export function createCutinView(root, { i18n }) {
  const element = document.createElement('div');
  element.className = 'cutin';
  element.hidden = true;
  element.innerHTML = '<div class="shout"><small></small><p lang="ja"></p></div><i class="skip"></i>';
  root.append(element);
  const [who, name, skip] = ['small', 'p', '.skip'].map((selector) => element.querySelector(selector));
  const page = document.documentElement;
  let timing = null;

  return {
    show(id, color) {
      timing = timingOf(id);
      element.dataset.who = id;
      who.textContent = i18n.t(`name.${id}`);
      const lines = i18n.t(`power.${id}`).split(/(?<=、)/); // 有頓號的分成兩行
      name.replaceChildren(...lines.map((line) => Object.assign(document.createElement('span'), { textContent: line.replace('、', ''), className: line.endsWith('、') ? 'comma' : '' })));
      skip.textContent = i18n.t('skip');
      element.style.setProperty('--tint', color);
      element.style.setProperty('--letters', Math.max(8, ...lines.map(({ length }) => length))); // 名字越長，字越小
      element.classList.remove('named');
      element.hidden = false;
      page.dataset.cutin = 'grey';
    },
    // 暫停或換到別的畫面時先藏起來，動畫還沒結束
    setVisible(visible) {
      element.hidden = !visible;
      if (!visible) delete page.dataset.cutin;
    },
    // time 為動畫的秒數
    update(time) {
      page.dataset.cutin = time >= timing.open ? 'neon' : 'grey';
      element.classList.toggle('named', time >= timing.pose);
    },
    hide() {
      element.hidden = true;
      delete page.dataset.cutin;
    },
  };
}
