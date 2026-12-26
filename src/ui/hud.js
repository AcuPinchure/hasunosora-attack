// 戰鬥中的資訊與按鈕。按鈕蓋在 canvas 上面，點它們不會射擊。
import { CHARGE, POWERS } from '../config.js';
import { onPress } from './press.js';

export function createHud(root, { i18n }) {
  const element = document.createElement('div');
  element.className = 'hud';
  element.innerHTML = `
    <div class="status"><b class="name"></b><div class="bar hp"><i></i></div><div class="charge"><div class="bar sp"><i></i></div><kbd>E</kbd></div></div>
    <div class="goal"></div>
    <div class="tools">
      <button type="button" class="sign square" data-action="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
      <button type="button" class="sign small" data-action="hurt" data-text="testHurt"></button>
      <button type="button" class="sign small" data-action="knockOut" data-text="testDown"></button>
      <button type="button" class="sign small" data-action="fill" data-text="testCharge"></button>
    </div>`;
  root.append(element);
  const [life, power, name, goal, pause] = ['.hp i', '.sp i', '.name', '.goal', '[data-action=pause]'].map((selector) => element.querySelector(selector));
  const listeners = {};
  let shown = '';

  onPress(element, (button) => {
    button.blur(); // 之後按空白鍵才不會又按到它
    listeners[button.dataset.action]?.();
  });

  function translate() {
    for (const label of element.querySelectorAll('[data-text]')) label.textContent = i18n.t(label.dataset.text);
    pause.ariaLabel = i18n.t('paused');
    shown = '';
  }
  i18n.onChange(translate);
  translate();

  return {
    // 每格都會呼叫，內容有變才更新
    update({ player, progress, cleared, character, charge, power: active }) {
      // 持續型的大招進行中，藍色條顯示還剩多久
      const share = active ? (active.left === null ? 1 : active.left / (POWERS[active.id].seconds ?? 1)) : charge / CHARGE.full;
      const ready = !active && charge >= CHARGE.full && player.state === 'active';
      const next = `${player.hp} ${progress.done} ${cleared} ${character} ${share.toFixed(3)} ${Boolean(active)} ${ready}`;
      if (next === shown) return;
      shown = next;
      life.style.width = `${player.hp}%`;
      name.textContent = i18n.t(`name.${character}`);
      power.style.width = `${share * 100}%`;
      element.dataset.charge = active ? 'active' : ready ? 'ready' : '';
      goal.textContent = cleared ? i18n.t('goalDone') : i18n.t('goal', progress);
      goal.classList.toggle('done', cleared);
    },
    // active 為 false 時仍看得到，但不能按
    setVisible(visible, active = visible) {
      element.hidden = !visible;
      element.inert = !active;
    },
    onPause: (listener) => (listeners.pause = listener),
    onHurt: (listener) => (listeners.hurt = listener),
    onFill: (listener) => (listeners.fill = listener),
    onKnockOut: (listener) => (listeners.knockOut = listener),
  };
}
