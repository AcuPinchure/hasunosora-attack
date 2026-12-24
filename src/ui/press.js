// 按鈕的按下。觸控時不能只靠 click：有另一根手指按著（例如移動搖桿）時，瀏覽器不會送出 click。
const REPEAT = 500; // 觸控放開後，瀏覽器會在這段時間內補發 click（毫秒）
let touched = -Infinity; // 上次以觸控按下按鈕的時間。所有選單共用，補發的 click 才不會落到剛換上的畫面

const buttonAt = (target) => target?.closest?.('button:not(:disabled)');

export function onPress(element, handler) {
  const pressed = new Map(); // 手指 → 按下時的按鈕
  element.addEventListener('pointerdown', (event) => {
    if (event.pointerType !== 'mouse') pressed.set(event.pointerId, buttonAt(event.target));
  });
  element.addEventListener('pointercancel', ({ pointerId }) => pressed.delete(pointerId));
  element.addEventListener('pointerup', ({ pointerId, clientX, clientY }) => {
    const button = pressed.get(pointerId);
    pressed.delete(pointerId);
    if (!button?.isConnected || buttonAt(document.elementFromPoint(clientX, clientY)) !== button) return;
    touched = performance.now();
    handler(button);
  });
  element.addEventListener('click', (event) => {
    const button = buttonAt(event.target);
    if (!button || (event.detail !== 0 && performance.now() - touched < REPEAT)) return; // detail 0 為鍵盤
    handler(button);
  });
}

// 射擊中突然跳出選單時，避免還在連點的手按到按鈕。
// open(delay) 之後，要過了 delay 毫秒才重新按下的才算數；在那之前就按著的，放開也不算
export function createGuard() {
  const down = new Set();
  let readyAt = 0;
  let stale = false;
  const press = (key) => {
    down.add(key);
    stale = performance.now() < readyAt;
  };
  const listen = (type, listener) => addEventListener(type, listener, { capture: true });
  listen('keydown', ({ code, repeat }) => repeat || press(code));
  listen('pointerdown', ({ pointerId }) => press(pointerId));
  listen('keyup', ({ code }) => down.delete(code));
  for (const type of ['pointerup', 'pointercancel']) listen(type, ({ pointerId }) => down.delete(pointerId));
  addEventListener('blur', () => down.clear());
  return {
    open(delay) {
      readyAt = performance.now() + delay;
      stale = down.size > 0;
    },
    accepts: () => !stale && performance.now() >= readyAt,
  };
}
