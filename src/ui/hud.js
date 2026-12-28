// 戰鬥中的資訊與按鈕。按鈕蓋在 canvas 上面，點它們不會射擊。
import { CHARGE, POWERS } from '../config.js';
import { LAST_STAGE } from '../sim/trial.js';
import { createGauge } from './gauge.js';
import { onPress } from './press.js';

// tools 為是否顯示測試按鈕
export function createHud(root, { i18n, tools = false }) {
  const element = document.createElement('div');
  element.className = 'hud';
  element.innerHTML = `
    <div class="status"><b class="name"></b><div class="bar hp"><i></i></div><div class="charge"><div class="bar sp"><i></i></div><kbd>E</kbd></div></div>
    <div class="goal"></div>
    <div class="banner" hidden><b></b><span></span></div>
    <div class="tools">
      <button type="button" class="sign square" data-action="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
      <div class="gauge"></div>
 ${tools ? `
      <button type="button" class="sign small" data-action="hurt" data-text="testHurt"></button>
      <button type="button" class="sign small" data-action="knockOut" data-text="testDown"></button>
      <button type="button" class="sign small" data-action="fill" data-text="testCharge"></button>
      <button type="button" class="sign small" data-action="skip" data-text="testSkip"></button>` : ''}
    </div>`;
  root.append(element);
  const [life, power, name, goal, pause] = ['.hp i', '.sp i', '.name', '.goal', '[data-action=pause]'].map((selector) => element.querySelector(selector));
  const banner = element.querySelector('.banner');
  banner.addEventListener('animationend', () => (banner.hidden = true));
  const gauge = createGauge(element.querySelector('.gauge'), { i18n });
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
    update({ player, progress, cleared, character, charge, power: active, held, status }) {
      // 持續型的大招進行中，藍色條顯示還剩多久
      const share = active ? (active.left === null ? 1 : active.left / (POWERS[active.id].seconds ?? 1)) : charge / CHARGE.full;
      const ready = !active && charge >= CHARGE.full && player.state === 'active';
      const next = `${player.hp} ${progress.done} ${cleared} ${character} ${share.toFixed(3)} ${Boolean(active)} ${ready} ${held} ${Math.max(status.heat, status.wait).toFixed(3)} ${status.overheated}`;
      if (next === shown) return;
      shown = next;
      gauge.update({ weapon: held, character, status });
      life.style.width = `${player.hp}%`;
      name.textContent = i18n.t(`name.${character}`);
      power.style.width = `${share * 100}%`;
      element.dataset.charge = active ? 'active' : ready ? 'ready' : '';
      goal.textContent = cleared ? i18n.t('goalDone') : i18n.t(progress.total === Infinity ? 'trialGoal' : 'goal', progress);
      goal.classList.toggle('done', cleared);
    },
    // 升階的提示；不給 stage 就收起來
    announce(stage) {
      banner.hidden = true;
      if (!stage) return;
      const [title, note] = banner.children;
      title.textContent = i18n.t(stage === LAST_STAGE ? 'stageFinal' : 'stageUp', { stage });
      note.textContent = i18n.t('stageNote');
      void banner.offsetWidth; // 讓動畫從頭開始
      banner.hidden = false;
    },
    // active 為 false 時仍看得到，但不能按
    setVisible(visible, active = visible) {
      element.hidden = !visible;
      element.inert = !active;
    },
    onPause: (listener) => (listeners.pause = listener),
    onHurt: (listener) => (listeners.hurt = listener),
    onSkip: (listener) => (listeners.skip = listener),
    onFill: (listener) => (listeners.fill = listener),
    onKnockOut: (listener) => (listeners.knockOut = listener),
  };
}
