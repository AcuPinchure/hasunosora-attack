// 暫停按鈕下面的武器輪廓：以角色的代表色填滿，顯示過熱或冷卻，和地上的圓環相同。
import { COLORS } from '../config.js';
import { silhouetteOf } from './silhouette.js';

export function createGauge(element, { i18n }) {
  element.innerHTML = '<i></i><b></b>';
  const label = element.lastElementChild;
  const translate = () => (label.textContent = i18n.t('overheat'));
  i18n.onChange(translate);
  translate();

  return {
    // weapon 為現在拿在手上的
    update({ weapon, character, status: { heat, wait, overheated } }) {
      if (element.dataset.weapon !== weapon) {
        element.dataset.weapon = weapon;
        const { fill, line, aspect } = silhouetteOf(weapon);
        element.style.backgroundImage = `url(${line})`;
        element.style.setProperty('--shape', `url(${fill})`);
        element.style.setProperty('--aspect', aspect);
      }
      element.style.setProperty('--tint', COLORS[character]);
      element.style.setProperty('--share', Math.max(heat, wait).toFixed(3));
      element.classList.toggle('hot', overheated);
    },
  };
}
