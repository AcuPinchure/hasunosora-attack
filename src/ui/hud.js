// 戰鬥中的資訊與按鈕。按鈕蓋在 canvas 上面，點它們不會射擊。
export function createHud(root, { i18n }) {
  const element = document.createElement('div');
  element.className = 'hud';
  element.innerHTML = `
    <div class="status"><b data-text="ayumu"></b><div class="bar hp"><i></i></div><div class="bar sp"><i></i></div></div>
    <div class="goal"></div>
    <div class="tools">
      <button type="button" class="sign square" data-action="pause"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z"/></svg></button>
      <button type="button" class="sign small" data-action="hurt" data-text="testHurt"></button>
      <button type="button" class="sign small" data-action="knockOut" data-text="testDown"></button>
    </div>`;
  root.append(element);
  const [life, goal, pause] = ['.hp i', '.goal', '[data-action=pause]'].map((selector) => element.querySelector(selector));
  const listeners = {};
  let shown = '';

  element.addEventListener('click', (event) => {
    const button = event.target.closest('button');
    if (!button) return;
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
    update({ player, progress, cleared }) {
      const next = `${player.hp} ${progress.done} ${cleared}`;
      if (next === shown) return;
      shown = next;
      life.style.width = `${player.hp}%`;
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
    onKnockOut: (listener) => (listeners.knockOut = listener),
  };
}
