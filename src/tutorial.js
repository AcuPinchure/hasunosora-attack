// 操作教學的進度：現在教到哪一步、做到了沒有。不碰 DOM，也不改變規則。
import { WEAPONS } from './config.js';
import { wrap } from './math.js';

const STEPS = ['move', 'aim', 'health', 'power', 'effect', 'weapon', 'pause'];
const READING = new Set(['health', 'effect', 'weapon', 'pause']); // 只有說明，按下一步就過
const WALK = 2; // 要走多遠
const TURN = Math.PI / 4; // 瞄準的方向總共要轉多少
const ATTACKS = 3;
const REST = 0.5; // 做到之後停多久才換下一步

export function createTutorial({ weapon }) {
  const { burst = 1 } = WEAPONS[weapon];
  let index = 0;
  let met = false;
  let since; // 做到之後過了多久
  let walked;
  let turned;
  let attacks;
  let cast;
  let aim;

  function enter(next) {
    index = next;
    met = cast = false;
    since = walked = turned = attacks = 0;
    aim = null;
  }
  enter(0);

  const DONE = {
    move: () => walked >= WALK,
    aim: () => turned >= TURN && attacks >= ATTACKS - 1e-9,
    power: (busy) => cast && !busy,
  };

  return {
    count: STEPS.length,
    get index() {
      return index;
    },
    // 全部教完後為 undefined
    get step() {
      return STEPS[index];
    },
    get met() {
      return met;
    },
    get finished() {
      return index >= STEPS.length;
    },
    get reading() {
      return READING.has(STEPS[index]);
    },

    // events 為規則這一格發生的事；busy 為大招的動畫或施放還沒結束
    update(dt, { player, events, busy }) {
      if (this.finished || this.reading) return;
      if (met) {
        since += dt;
        if (since >= REST) enter(index + 1);
        return;
      }
      walked += Math.hypot(player.vx, player.vz) * dt;
      if (aim !== null) turned += Math.abs(wrap(player.aim - aim));
      aim = player.aim;
      for (const { type } of events) {
        if (type === 'swing') attacks++;
        if (type === 'shot') attacks += 1 / burst; // 三連發算一次
        if (type === 'power') cast = true;
      }
      met = DONE[this.step](busy);
    },

    // 測試用
    jump(step) {
      enter(STEPS.indexOf(step));
    },

    // 按了「下一步」。要實際操作的步驟不能按過去
    next() {
      if (this.reading) enter(index + 1);
    },
  };
}
