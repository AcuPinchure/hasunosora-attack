// 六種武器的攻擊節奏：射速、三連發、過熱、近戰連段，以及預先輸入。只決定何時出手，不管打中誰。
import { BUFFER, MELEE, WEAPONS } from '../config.js';

const EPSILON = 1e-9;
const SHOWN = 0.5; // 比這更長的等待才顯示給玩家看

// spec.single：沒有連段，每次都是最後一擊的動作
export function createWeapon(id, spec = WEAPONS[id]) {
  const { kind, rate, holds = false, burst = 1, rest = 0, heat: heating, hands = ['R'], single } = spec;
  const opening = single ? MELEE.steps : 1;
  let left; // 還要多久才能再出手
  let whole; // 這次總共要等多久
  let queued; // 提早按下、等時間到就出手的一次
  let pending; // 三連發還剩幾發
  let nextShot; // 距離三連發的下一發
  let hand = 0;
  let step; // 近戰的下一擊
  let sinceSwing;
  let heat;
  let cooling; // 過熱，要完全冷卻才能再射
  let sinceShot;

  function reset() {
    left = whole = pending = nextShot = heat = 0;
    queued = cooling = false;
    step = opening;
    sinceSwing = sinceShot = Infinity;
  }
  reset();

  const shot = () => {
    sinceShot = 0;
    return { type: 'shot', hand: hands[hand++ % hands.length] };
  };

  // 出手一次。late 為比預定的時間晚了多少，留給下一次，實際的速度才不會因幀率而變慢
  function attack(late) {
    const wait = (seconds) => {
      whole = seconds;
      left = seconds - late;
    };
    if (kind === 'melee') {
      const swing = { type: 'swing', step };
      if (single) wait(1 / rate);
      else {
        wait(step === MELEE.steps ? MELEE.cooldown : MELEE.gap);
        step = (step % MELEE.steps) + 1;
      }
      sinceSwing = late;
      return swing;
    }
    pending = burst - 1;
    nextShot = 1 / rate - late;
    wait(burst > 1 ? pending / rate + rest : 1 / rate);
    return shot();
  }

  // 沒有在射擊時一律以 cooling 倍的速度冷卻
  function warm(dt) {
    if (!cooling && sinceShot < 1 / rate - EPSILON) heat += dt;
    else heat = Math.max(0, heat - heating.cooling * dt);
    if (heat >= heating.limit - EPSILON) {
      heat = heating.limit;
      cooling = true;
    } else if (heat < EPSILON) {
      heat = 0;
      cooling = false;
    }
  }

  return {
    // 這一步的動作：{ type: 'shot', hand } 或 { type: 'swing', step }
    step(dt, { presses, held, auto }) {
      const actions = [];
      if (heating) warm(dt);
      sinceShot += dt;
      sinceSwing += dt;
      left -= dt;
      if (sinceSwing > MELEE.cancel + EPSILON) step = opening;

      nextShot -= dt;
      for (; pending > 0 && nextShot <= EPSILON; pending--, nextShot += 1 / rate) actions.push(shot());

      const until = cooling ? heat / heating.cooling : left; // 還要多久
      const waiting = presses + queued;
      if (until > EPSILON) {
        queued = queued || (presses > 0 && until <= BUFFER);
        return actions;
      }
      const triggered = waiting > 0;
      if (triggered || auto || (holds && held)) {
        actions.push(attack(-left <= dt ? Math.max(0, -left) : 0));
        queued = triggered && waiting > 1 && left <= BUFFER;
      }
      return actions;
    },

    // 給瞄準標記旁的圓弧：heat 為熱度，wait 為剩餘的冷卻，都是 0..1
    get status() {
      return { heat: heating ? heat / heating.limit : 0, overheated: cooling, wait: whole > SHOWN ? Math.max(0, left / whole) : 0 };
    },

    // 暫停時取消還沒出手的一次
    holdFire() {
      queued = false;
    },
    reset,
  };
}
