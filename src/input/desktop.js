// 鍵盤與滑鼠的狀態。不碰 DOM，由 input.js 餵入事件。
// 一律用按鍵的位置（event.code）判斷，開著中文、日文輸入法或大寫鎖定時才不會失效。
import { WEAPON } from '../config.js';
import { keysToWorld, pointerAim } from '../sim/iso.js';

const MOVES = { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' };

export function createDesktop() {
  const held = new Set();
  const firing = new Set(); // 正按著的攻擊鍵
  let pointer = null; // 滑鼠在畫面上的位置，-1..1
  let aim = null;
  let presses = 0;
  let power = false; // 按了大招

  return {
    // 回傳是否為遊戲按鍵
    key(code, down, repeat) {
      // macOS 在按著 Cmd 時不會通知其他鍵放開，乾脆全部放開，免得角色自己一直跑
      if (code.startsWith('Meta')) {
        held.clear();
        firing.clear();
      }
      const move = MOVES[code];
      if (!move && code !== 'Space' && code !== 'KeyE') return false;
      // 系統自動重複的按鍵不算，否則按住空白鍵會連射，暫停後也會自己跑起來
      if (down && repeat) return true;
      if (code === 'KeyE') power ||= down;
      else if (move) {
        if (down) held.add(move);
        else held.delete(move);
      } else if (down) {
        presses++;
        firing.add(code);
      } else firing.delete(code);
      return true;
    },

    pointer(ndc) {
      pointer = ndc;
    },

    press() {
      presses++;
      firing.add('mouse');
    },
    release() {
      firing.delete('mouse');
    },

    sample({ view, player }) {
      const axis = (positive, negative) => held.has(positive) - held.has(negative);
      if (pointer) aim = pointerAim(pointer, view, player, WEAPON.muzzleHeight) ?? aim;
      const input = { move: keysToWorld(axis('right', 'left'), axis('up', 'down')), aim: aim ?? player.aim, presses, held: firing.size > 0, auto: false, power };
      presses = 0;
      power = false;
      return input;
    },

    reset() {
      held.clear();
      firing.clear();
      presses = 0;
      power = false;
    },
  };
}
