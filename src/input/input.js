// 把瀏覽器的事件交給目前的操作方式，每格取一次輸入。
// 用鍵盤或滑鼠就是 desktop，碰螢幕就是 touch，隨時可以換。
import { TOUCH } from '../config.js';
import { rectOf, screenWidth, toLocal } from '../turn.js';
import { createDesktop } from './desktop.js';
import { createSticks } from './sticks.js';

const IDLE = { move: { x: 0, z: 0 }, aim: null, presses: 0, auto: false, power: false };

export function createInput({ canvas, getView, getPlayer }) {
  const desktop = createDesktop();
  const sticks = createSticks(TOUCH);
  const listeners = { pause: [], mode: [] };
  let mode = matchMedia('(pointer: coarse)').matches ? 'touch' : 'desktop';
  let enabled = true;
  let power = false; // 按了觸控的大招鈕

  const reset = () => {
    desktop.reset();
    sticks.reset();
    power = false;
  };
  const pause = () => {
    reset();
    for (const listener of listeners.pause) listener();
  };
  function use(next) {
    if (mode === next) return;
    (mode === 'touch' ? sticks : desktop).reset();
    mode = next;
    for (const listener of listeners.mode) listener(mode);
  }
  const place = (event) => {
    const { x, y } = toLocal(event);
    const { left, top, width, height } = rectOf(canvas);
    desktop.pointer({ x: ((x - left) / width) * 2 - 1, y: 1 - ((y - top) / height) * 2 });
  };
  const byMouse = ({ pointerType }) => pointerType === 'mouse';

  addEventListener('keydown', (event) => {
    if (event.key === 'Meta') desktop.key(event.code, true, false);
    if (!enabled || event.metaKey || event.ctrlKey || event.altKey) return;
    if (!desktop.key(event.code, true, event.repeat)) return;
    event.preventDefault();
    if (!event.repeat) use('desktop'); // 一直按著的鍵不算重新改用鍵盤
  });
  addEventListener('keyup', (event) => desktop.key(event.code, false, false));

  canvas.addEventListener('pointerdown', (event) => {
    if (byMouse(event)) {
      place(event);
      if (!enabled) return;
      use('desktop');
      if (event.button === 0) desktop.press();
      return;
    }
    if (!enabled) return;
    event.preventDefault();
    use('touch');
    const { x, y } = toLocal(event);
    sticks.down(event.pointerId, x < screenWidth() / 2 ? 'move' : 'aim', x, y);
  });
  addEventListener('pointermove', (event) => {
    if (byMouse(event)) {
      place(event);
      // 已經按著其他滑鼠鍵時，左鍵按下只會以 pointermove 通知
      if (enabled && event.button === 0 && event.buttons & 1 && event.target === canvas) {
        use('desktop');
        desktop.press();
      }
      // 放開的通知可能遺失（例如在視窗外放開），每次移動都確認
      if (!(event.buttons & 1)) desktop.release();
    }
    else {
      const { x, y } = toLocal(event);
      sticks.move(event.pointerId, x, y);
    }
  });
  addEventListener('pointerup', (event) => {
    if (byMouse(event)) desktop.release();
    sticks.up(event.pointerId);
  });
  addEventListener('pointercancel', (event) => sticks.cancel(event.pointerId));
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => document.hidden && pause());

  return {
    sample() {
      if (!enabled) return IDLE;
      if (mode !== 'touch') return desktop.sample({ view: getView(), player: getPlayer() });
      const sample = { ...sticks.sample(), power };
      power = false;
      return sample;
    },
    // 觸控的大招鈕
    pressPower() {
      if (enabled) power = true;
    },
    sticks: sticks.view,
    onPause: (listener) => listeners.pause.push(listener),
    onMode: (listener) => listeners.mode.push(listener),
    reset,
    get mode() {
      return mode;
    },
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      reset();
    },
  };
}
