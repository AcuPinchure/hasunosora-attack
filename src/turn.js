// 手機直向、又鎖定了螢幕方向時，把整個遊戲順時針轉 90 度（樣式在 style.css 的 [data-turned]）。
// 瀏覽器給的座標永遠以實體螢幕為準；這裡換算成遊戲畫面自己的座標：左上角為原點，x 向右、y 向下。
let turned = false;

export const toLocal = ({ clientX, clientY }) => (turned ? { x: clientY, y: innerWidth - clientX } : { x: clientX, y: clientY });
export const screenWidth = () => (turned ? innerHeight : innerWidth);
export function rectOf(element) {
  const { left, top, right, width, height } = element.getBoundingClientRect();
  return turned ? { left: top, top: innerWidth - right, width: height, height: width } : { left, top, width, height };
}

// wanted 為上次選擇了轉畫面。只在直向時轉；手機真的轉成橫向後就恢復原樣
export function createTurn({ wanted, onPortrait }) {
  const portrait = matchMedia('(orientation: portrait) and (pointer: coarse)');
  function apply() {
    const next = wanted && portrait.matches;
    if (next === turned) return;
    turned = next;
    document.documentElement.toggleAttribute('data-turned', turned);
    dispatchEvent(new Event('resize')); // 畫布的長寬對調了
  }
  portrait.addEventListener('change', () => {
    apply();
    if (portrait.matches) onPortrait();
  });
  apply();
  scrollByHand();
  return {
    // 直向而且沒有轉畫面，遊戲被提示蓋住
    get covered() {
      return portrait.matches && !turned;
    },
    use() {
      wanted = true;
      apply();
    },
  };
}

// 轉過的畫面，瀏覽器內建的滑桿與捲動仍然看實體螢幕的方向，所以都關掉，自己來
const SLOP = 8; // 移動多少才算捲動（px）
const QUIET = 500; // 捲動後，瀏覽器補發的 click 在這段時間內不算（毫秒）
function scrollByHand() {
  let drag = null;
  let ended = -Infinity;
  const listen = (type, listener) => addEventListener(type, listener, { capture: true });
  const scrollable = (element) => element.scrollHeight > element.clientHeight && getComputedStyle(element).overflowY === 'auto';

  function coast(box, speed, before) {
    requestAnimationFrame((now) => {
      if (drag || !turned || Math.abs(speed) < 0.03) return;
      const dt = Math.min(50, Math.max(0, now - before));
      box.scrollTop += speed * dt;
      coast(box, speed * Math.exp(-dt / 325), now);
    });
  }
  let slider = null; // 正在拖曳的滑桿：{ id, input }
  function slide(event) {
    const { input } = slider;
    const { left, width } = rectOf(input);
    const thumb = Math.min(width, 16); // 圓鈕的寬，兩端各留一半
    const share = Math.min(1, Math.max(0, (toLocal(event).x - left - thumb / 2) / (width - thumb)));
    const before = input.value;
    input.value = Number(input.min) + share * (input.max - input.min); // 瀏覽器會對齊 step
    if (input.value !== before) input.dispatchEvent(new Event('input', { bubbles: true }));
  }
  for (const type of ['touchstart', 'mousedown']) // 不讓內建的滑桿也跟著動
    addEventListener(type, (event) => turned && event.target.matches?.('input[type=range]') && event.preventDefault(), { capture: true, passive: false });
  listen('pointerdown', (event) => {
    if (!turned || drag || slider) return;
    if (event.target.matches?.('input[type=range]')) {
      slider = { id: event.pointerId, input: event.target };
      return slide(event);
    }
    if (event.pointerType === 'mouse') return;
    let box = event.target;
    while (box instanceof Element && !scrollable(box)) box = box.parentElement;
    if (box) drag = { id: event.pointerId, target: event.target, box, from: toLocal(event), top: box.scrollTop, y: toLocal(event).y, time: event.timeStamp, speed: 0, moved: false };
  });
  listen('pointermove', (event) => {
    if (slider?.id === event.pointerId) return slide(event);
    if (drag?.id !== event.pointerId) return;
    const { x, y } = toLocal(event);
    const [dx, dy] = [x - drag.from.x, y - drag.from.y];
    if (!drag.moved) {
      if (Math.abs(dy) < SLOP || Math.abs(dy) < Math.abs(dx)) return;
      drag.moved = true;
      drag.target.dispatchEvent(new PointerEvent('pointercancel', { pointerId: drag.id, pointerType: event.pointerType, bubbles: true })); // 和內建的捲動一樣，按到一半的按鈕不算
    }
    drag.box.scrollTop = drag.top - dy;
    const dt = event.timeStamp - drag.time;
    if (dt > 0) Object.assign(drag, { speed: 0.6 * ((drag.y - y) / dt) + 0.4 * drag.speed, y, time: event.timeStamp });
  });
  const end = (event) => {
    if (slider?.id === event.pointerId) slider = null;
    if (drag?.id !== event.pointerId || !event.isTrusted) return;
    const { moved, box, speed, time } = drag;
    drag = null;
    if (!moved) return;
    ended = performance.now();
    if (event.type === 'pointerup' && event.timeStamp - time < 60) coast(box, speed, performance.now());
  };
  listen('pointerup', end);
  listen('pointercancel', end);
  listen('click', (event) => {
    if (event.detail === 0 || performance.now() - ended > QUIET) return;
    event.stopPropagation();
    event.preventDefault();
  });
}
