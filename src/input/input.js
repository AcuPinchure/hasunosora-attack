// 把瀏覽器的事件交給目前的操作方式，每格取一次輸入。
import { createDesktop } from './desktop.js';

const IDLE = { move: { x: 0, z: 0 }, aim: null, presses: 0, auto: false };

export function createInput({ canvas, getView, getPlayer }) {
  const desktop = createDesktop();
  const pausing = [];
  let enabled = true;

  const reset = () => desktop.reset();
  const pause = () => {
    reset();
    for (const listener of pausing) listener();
  };
  const place = ({ clientX, clientY }) => {
    const { left, top, width, height } = canvas.getBoundingClientRect();
    desktop.pointer({ x: ((clientX - left) / width) * 2 - 1, y: 1 - ((clientY - top) / height) * 2 });
  };

  addEventListener('keydown', (event) => {
    if (!enabled || event.metaKey || event.ctrlKey || event.altKey) return;
    if (desktop.key(event.code, true, event.repeat)) event.preventDefault();
  });
  addEventListener('keyup', (event) => desktop.key(event.code, false, false));
  addEventListener('pointermove', place);
  canvas.addEventListener('pointerdown', (event) => {
    if (!enabled) return;
    place(event);
    if (event.button === 0) desktop.press();
  });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());
  addEventListener('blur', pause);
  document.addEventListener('visibilitychange', () => document.hidden && pause());

  return {
    sample: () => (enabled ? desktop.sample({ view: getView(), player: getPlayer() }) : IDLE),
    onPause: (listener) => pausing.push(listener),
    reset,
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      reset();
    },
  };
}
