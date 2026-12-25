// 一局遊戲的規則。不碰畫面與聲音，只回報發生了什麼事。
//
// step(dt, input) 推進一格，回傳這一格的事件：
//   ready 可以開始操作　shot {hand}　blast {heading}　swing {step, heading}
//   hit {enemy, x, z, heading, killed, step}　wall {x, z}　overheat　cooled
//   targetDown {target}　targetUp {target}　hurt　down　clear
//   downShown、clearShown 倒下與慶祝的動作做完，介面可以跳出選單
import { ACTS, ARENA, FACING, PLAYER, TARGET, WEAPON_IDS } from '../config.js';
import { clamp, wrap } from '../math.js';
import { createArena } from './arena.js';
import { createAttacks } from './attack.js';
import { headingOf } from './iso.js';
import { createPlayer, movePlayer, splitFrame } from './player.js';
import { createWeapon } from './weapon.js';

const STILL = { x: 0, z: 0 };

export function createGame({ weapon: id = WEAPON_IDS[0] } = {}) {
  const targets = TARGET.at.map(([x, z], i) => ({ id: i, x, z, r: TARGET.radius, hp: TARGET.hp, state: 'up', stateTime: 0, done: false }));
  const arena = createArena({ size: ARENA.size, blocks: targets });
  const player = createPlayer(ARENA.spawn);
  const weapon = createWeapon(id);
  let events = [];
  let pressed = 0; // 還沒處理的攻擊
  let hold = 0; // 還要保持目前面向多久
  let shown = false; // 倒下或慶祝的動作是否已經做完
  let hot = false;

  const emit = (type, details) => events.push({ type, ...details });
  const attacks = createAttacks({ id, arena, player, enemies: () => targets, strike, emit });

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

  function strike(target, { damage, heading, step, x = target.x - Math.sin(heading) * target.r, z = target.z - Math.cos(heading) * target.r }) {
    target.hp = Math.max(0, target.hp - damage);
    const killed = target.hp === 0;
    emit('hit', { enemy: target.id, x, z, heading, killed, step });
    if (!killed) return;
    Object.assign(target, { state: 'down', stateTime: 0, done: true });
    emit('targetDown', { target: target.id });
    if (game.cleared || player.state !== 'active' || !targets.every(({ done }) => done)) return;
    game.cleared = true;
    emit('clear');
    enter('cheer');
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
    else movePlayer(player, active ? input.move : STILL, dt, arena);
    const { presses, held, auto } = active ? { ...input, presses: pressed } : { presses: 0, held: false, auto: false };
    pressed = 0;
    for (const action of weapon.step(dt, { presses, held, auto })) {
      hold = FACING.hold;
      attacks.act(action);
    }
    const { overheated } = weapon.status;
    if (overheated !== hot) emit((hot = overheated) ? 'overheat' : 'cooled');
    attacks.step(dt);

    targets.forEach((target, i) => {
      target.stateTime += dt;
      if (target.state !== 'down' || target.stateTime < TARGET.downSeconds) return;
      Object.assign(target, { state: 'up', stateTime: 0, hp: TARGET.hp });
      emit('targetUp', { target: i });
    });
  }

  const game = {
    player,
    targets,
    weapon: id,
    bullets: attacks.bullets,
    cleared: false,

    get status() {
      return weapon.status;
    },
    get progress() {
      return { done: targets.filter(({ done }) => done).length, total: targets.length };
    },

    step(dt, input) {
      pressed += input.presses;
      for (const part of splitFrame(dt)) advance(part, input);
      if (!(dt > 0)) return [];
      const happened = events;
      events = [];
      return happened;
    },

    hurt(amount = PLAYER.testDamage) {
      if (player.state !== 'active') return;
      player.hp = Math.max(0, player.hp - amount);
      emit('hurt');
      if (player.hp > 0) return;
      enter('down');
      emit('down');
    },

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

    // 過關後留下來繼續練習
    resume() {
      if (player.state === 'cheer') enter('active');
    },
  };
  return game;
}
