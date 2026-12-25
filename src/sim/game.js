// 一局遊戲的規則。不碰畫面與聲音，只回報發生了什麼事。
//
// step(dt, input) 推進一格，回傳這一格的事件：
//   ready 可以開始操作　shot {hand}　blast {heading}　swing {step, heading}
//   hit {enemy, x, z, heading, killed, step}　wall {x, z}　overheat　cooled
//   appear {id, x, z}　windup {id}　die {id, heading, launched}　poof {x, z}　hurt {from}　down　clear
//   downShown、clearShown 倒下與慶祝的動作做完，介面可以跳出選單
import { ACTS, ARENA, FACING, PLAYER, WAVE, WEAPON_IDS, ZOMBIE } from '../config.js';
import { clamp, wrap } from '../math.js';
import { createArena } from './arena.js';
import { createAttacks } from './attack.js';
import { headingOf } from './iso.js';
import { createPlayer, movePlayer, splitFrame } from './player.js';
import { createWave } from './wave.js';
import { createWeapon } from './weapon.js';
import { createZombies } from './zombies.js';

const STILL = { x: 0, z: 0 };
const MODELS = 10; // 殭屍的模型數量

export function createGame({ weapon: id = WEAPON_IDS[0], random = Math.random, wave = createWave({ random }) } = {}) {
  const arena = createArena(ARENA);
  const player = createPlayer(ARENA.spawn);
  const weapon = createWeapon(id);
  let events = [];
  let pressed = 0; // 還沒處理的攻擊
  let hold = 0; // 還要保持目前面向多久
  let shown = false; // 倒下或慶祝的動作是否已經做完
  let hot = false;
  let mercy = 0; // 還有多久不會再被殭屍打中
  let done = 0; // 打倒了幾隻

  const emit = (type, details) => events.push({ type, ...details });
  const zombies = createZombies({ arena, random, models: MODELS, emit });
  const attacks = createAttacks({ id, arena, player, enemies: () => zombies.list, strike, emit });

  function enter(state) {
    Object.assign(player, { state, stateTime: 0 });
    shown = false;
    weapon.reset();
    attacks.cancel();
    pressed = 0;
    if (state !== 'active') player.vx = player.vz = 0;
  }

  function face(input, dt) {
    if (input.aim !== null) {
      player.aim = input.aim;
      hold = FACING.hold;
      return;
    }
    hold -= dt;
    if (hold > 0 || (input.move.x === 0 && input.move.z === 0)) return;
    player.aim = wrap(player.aim + clamp(wrap(headingOf(input.move) - player.aim), FACING.turnRate * dt));
  }

  function strike(zombie, blow) {
    const { heading, step, x = zombie.x - Math.sin(heading) * zombie.r, z = zombie.z - Math.cos(heading) * zombie.r } = blow;
    zombies.strike(zombie, blow);
    const killed = zombie.hp === 0;
    emit('hit', { enemy: zombie.id, x, z, heading, killed, step });
    if (!killed || game.cleared || player.state !== 'active') return;
    done++;
    if (done < WAVE.goal) return;
    game.cleared = true;
    zombies.clear();
    emit('clear');
    enter('cheer');
  }

  // from 為傷害從哪個方向來，測試按鈕沒有
  function hurt(amount = PLAYER.testDamage, from) {
    if (player.state !== 'active') return;
    player.hp = Math.max(0, player.hp - amount);
    mercy = PLAYER.mercy;
    emit('hurt', { from });
    if (player.hp > 0) return;
    enter('down');
    emit('down');
  }
  // 被圍住時不管幾隻，一段時間內只受傷一次
  function bite({ x, z }) {
    if (mercy <= 1e-9) hurt(ZOMBIE.damage, headingOf({ x: x - player.x, z: z - player.z }));
  }

  function advance(dt, input) {
    player.stateTime += dt;
    if (player.state === 'spawn' && player.stateTime >= ACTS.spawn) {
      enter('active');
      emit('ready');
    }
    const acting = player.state === 'down' || player.state === 'cheer';
    if (acting && !shown && player.stateTime >= ACTS[player.state]) {
      shown = true;
      emit(player.state === 'down' ? 'downShown' : 'clearShown');
    }

    const active = player.state === 'active';
    if (active && !attacks.locked) face(input, dt);
    if (active && attacks.locked) player.vx = player.vz = 0;
    else movePlayer(player, active ? input.move : STILL, dt, arena, zombies.list);
    const { presses, held, auto } = active ? { ...input, presses: pressed } : { presses: 0, held: false, auto: false };
    pressed = 0;
    for (const action of weapon.step(dt, { presses, held, auto })) {
      hold = FACING.hold;
      attacks.act(action);
    }
    const { overheated } = weapon.status;
    if (overheated !== hot) emit((hot = overheated) ? 'overheat' : 'cooled');
    attacks.step(dt);

    mercy -= dt;
    if (player.state === 'spawn' || player.state === 'active') {
      const alive = zombies.list.filter(({ hp }) => hp > 0).length;
      for (const at of wave.step(dt, { alive, player, arena })) zombies.add(at);
    }
    zombies.step(dt, { player, hunting: player.state === 'active', bite });
  }

  const game = {
    player,
    zombies: zombies.list,
    weapon: id,
    bullets: attacks.bullets,
    cleared: false,

    get status() {
      return weapon.status;
    },
    get progress() {
      return { done, total: WAVE.goal };
    },

    step(dt, input) {
      pressed += input.presses;
      for (const part of splitFrame(dt)) advance(part, input);
      if (!(dt > 0)) return [];
      const happened = events;
      events = [];
      return happened;
    },

    hurt,

    knockOut() {
      if (player.state !== 'active') return;
      player.hp = 0;
      enter('down');
      emit('down');
    },

    // 暫停時取消還沒打出的一發，繼續後才不會自己攻擊
    holdFire() {
      pressed = 0;
      weapon.holdFire();
    },

    // 過關後留下來繼續練習：血量補滿，殭屍重新來一群
    resume() {
      if (player.state !== 'cheer') return;
      enter('active');
      player.hp = PLAYER.hp;
      wave.restart();
    },
  };
  return game;
}
