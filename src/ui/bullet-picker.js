// 比較子彈樣式用的面板，網址加 ?bullets 才會出現。選定之後就會移除。
import { STYLES } from '../render/bullets.js';
import { onPress } from './press.js';

export function createBulletPicker(root, { first, onPick, onSlow }) {
  const element = document.createElement('div');
  element.className = 'picker';
  element.innerHTML = `${Object.entries(STYLES).map(([id, { name }]) => `<button type="button" class="sign small" data-style="${id}">${name}</button>`).join('')}<button type="button" class="sign small" data-slow>慢動作</button>`;
  root.append(element);
  const ids = Object.keys(STYLES);
  let slow = false;
  function pick(id) {
    for (const button of element.querySelectorAll('[data-style]')) button.classList.toggle('primary', button.dataset.style === id);
    onPick(id);
  }
  function toggle() {
    slow = !slow;
    element.querySelector('[data-slow]').classList.toggle('primary', slow);
    onSlow(slow);
  }
  onPress(element, (button) => {
    button.blur();
    if (button.dataset.style) pick(button.dataset.style);
    else toggle();
  });
  addEventListener('keydown', ({ code, repeat }) => {
    if (repeat) return;
    const id = ids[Number(/^Digit(\d)$/.exec(code)?.[1]) - 1];
    if (id) pick(id);
    if (code === 'Digit0') toggle();
  });
  pick(ids.includes(first) ? first : 'A');
  return { setVisible: (visible) => (element.hidden = !visible) };
}
