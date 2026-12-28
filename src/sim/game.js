// 一局遊戲的規則。不碰畫面與聲音，只回報發生了什麼事。
//
// step(dt, input) 推進一格，回傳這一格的事件：
//   ready 可以開始操作　shot {hand}　blast {heading}　swing {step, heading}
//   hit {enemy, x, z, heading, killed, step}　wall {x, z}　overheat　cooled
//   appear {id, x, z}　windup {id}　die {id, heading, launched}　poof {x, z}　hurt {from}　down　clear
//   charged 集滿　power {id, heading} 發動　release {id, x, z, heading} 大招主要命中的那一刻　powerEnd {id}
//   heart、pop、linked、slashes 等各招自己的事件見 power.js
//   stage {stage} 試煉升到第幾階
//   downShown、clearShown 倒下與慶祝的動作做完，介面可以跳出選單
import { ACTS, ARENA, CHARACTER_IDS, CHARGE, FACING, PLAYER, POWERS, WEAPON_IDS, ZOMBIE } from '../config.js';
import { clamp, wrap } from '../math.js';
import { createArena } from './arena.js';
import { createAttacks } from './attack.js';
import { headingOf } from './iso.js';
import { createPlayer, movePlayer, splitFrame } from './player.js';
import { createPower } from './power.js';
import { stageOf } from './trial.js';
import { createWave } from './wave.js';
import { createWeapon } from './weapon.js';
import { createZombies } from './zombies.js';

const STILL = { x: 0, z: 0 };
const MODELS = 10; // 殭屍的模型數量

// goal 為打倒幾隻過關，不給就沒有終點。training 為教學中：沒有殭屍，也不會受傷，直到 begin()
export function createGame({ goal = Infinity, character = CHARACTER_IDS[0], weapon: id = WEAPON_IDS[0], random = Math.random, training = false, wave = createWave({ random }) } = {}) {
  const arena = createArena(ARENA);
  const player = createPlayer(ARENA.spawn);
  const weapon = createWeapon(id);
  let events = [];
  let pressed = 0; // 還沒處理的攻擊
  let hold = 0; // 還要保持目前面向多久
  let shown = false; // 倒下或慶祝的動作是否已經做完
  let hot = false;
  let done = 0; // 打倒了幾隻
  let pace = stageOf(0); // 目前這一階的難度
  let charge = 0;
  let wanted = false; // 按了大招，還沒處理
  let power = null; // 進行中的大招，見 power.js

  const emit = (type, details) => events.push({ type, ...details });
  const zombies = createZombies({ arena, random, models: MODELS, emit });
  const attacks = createAttacks({ id, arena, player, enemies: () => zombies.list, strike, emit });

  // 米雅的大招期間代替原本的武器
  const { bat } = POWERS[character];
  const giant = bat && {
    weapon: createWeapon('bat', bat),
    attacks: createAttacks({ id: 'bat', spec: bat, arena, player, enemies: () => zombies.list, strike: (zombie, blow) => strike(zombie, { ...blow, power: true }), emit }),
  };
  const armed = () => power?.view.armed === true;

  function endPower() {
    if (!power) return;
    const { id: ended } = power.view;
    power = null;
    giant?.attacks.cancel();
    Object.assign(player, { cast: null, haste: 1, safe: false, ghost: false, air: 0 });
    emit('powerEnd', { id: ended });
  }

  // 大招進行中不集氣
  function gain(points) {
    if (power || charge >= CHARGE.full) return;
    charge = Math.min(CHARGE.full, charge + points);
    if (charge >= CHARGE.full) emit('charged');
  }

  function enter(state) {
    Object.assign(player, { state, stateTime: 0 });
    endPower();
    zombies.release();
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

  // power 為大招造成的傷害；quiet 為持續的小傷害，不算一次命中；shared 為連線傳來的，不再往外傳
  function strike(zombie, blow) {
    const { heading = zombie.heading, step, power: special = false, quiet = false, shared = false, x = zombie.x - Math.sin(heading) * zombie.r, z = zombie.z - Math.cos(heading) * zombie.r } = blow;
    const { hp, frail, linked } = zombie;
    zombies.strike(zombie, blow);
    const killed = zombie.hp === 0;
    if (!special) gain(hp - zombie.hp);
    if (!quiet) emit('hit', { enemy: zombie.id, x, z, heading, killed, step, power: special });
    if (linked && !shared) {
      const others = zombies.living().filter((other) => other.linked && other !== zombie);
      if (others.length) emit('linked', { from: { x: zombie.x, z: zombie.z }, to: others.map((other) => ({ x: other.x, z: other.z })) });
      for (const other of others) strike(other, { damage: blow.damage * frail * POWERS.rina.share, power: true, quiet: true, shared: true });
    }
    if (!killed || game.cleared || player.state !== 'active') return;
    done++;
    const { stage } = pace;
    pace = stageOf(done);
    if (pace.stage > stage) emit('stage', { stage: pace.stage });
    if (done < game.goal) return;
    game.cleared = true;
    zombies.clear();
    emit('clear');
    enter('cheer');
  }

  // from 為傷害從哪個方向來，測試按鈕沒有
  function hurt(amount = PLAYER.testDamage, from) {
    if (game.training || player.state !== 'active' || player.cast || player.safe) return;
    const before = player.hp;
    player.hp = Math.max(0, player.hp - amount);
    gain((before - player.hp) * CHARGE.perHurt);
    emit('hurt', { from });
    if (player.hp > 0) return;
    enter('down');
    emit('down');
  }
  function bite({ x, z }) {
    hurt(ZOMBIE.damage, headingOf({ x: x - player.x, z: z - player.z }));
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

    if (wanted && player.state === 'active' && !power && charge >= CHARGE.full) {
      if (input.aim !== null) player.aim = input.aim;
      attacks.cancel();
      weapon.reset();
      giant?.weapon.reset();
      charge = 0;
      power = createPower(character, { player, arena, zombies, emit, strike: (zombie, blow) => strike(zombie, { ...blow, power: true }) });
      emit('power', { id: character, heading: player.aim });
    }
    wanted = false;

    const active = player.state === 'active' && !player.cast;
    if (active && !attacks.locked) face(input, dt);
    if (active && attacks.locked) player.vx = player.vz = 0;
    else movePlayer(player, active || player.cast?.moves ? input.move : STILL, dt, arena, zombies.list);
    const ending = armed() && power.view.ending === true;
    if (ending) giant.weapon.holdFire();
    const { presses, auto } = active && !ending ? { ...input, presses: pressed } : { presses: 0, auto: false };
    pressed = 0;
    const using = armed() ? giant : { weapon, attacks };
    for (const action of using.weapon.step(dt, { presses, auto })) {
      hold = FACING.hold;
      using.attacks.act(action);
    }
    if (using === giant) weapon.step(dt, { presses: 0, auto: false }); // 收著的槍繼續冷卻
    const { overheated } = weapon.status;
    if (overheated !== hot) emit((hot = overheated) ? 'overheat' : 'cooled');
    attacks.step(dt);
    giant?.attacks.step(dt);
    if (power && !power.step(dt)) endPower();

    if (!game.training && (player.state === 'spawn' || player.state === 'active')) {
      const alive = zombies.list.filter(({ hp }) => hp > 0).length;
      for (const at of wave.step(dt, { alive, player, arena, every: pace.every, most: pace.most })) zombies.add(at);
    }
    zombies.step(dt, { player, hunting: player.state === 'active', bite, speed: pace.speed });
  }

  const game = {
    player,
    zombies: zombies.list,
    weapon: id,
    bullets: attacks.bullets,
    character,
    cleared: false,
    goal,
    training,

    get charge() {
      return charge;
    },
    set charge(value) {
      charge = value;
    },
    // 進行中的大招，畫面只讀取
    get power() {
      return power?.view ?? null;
    },
    // 測試用：直接從打倒 value 隻之後開始
    skipTo(value) {
      const { stage } = pace;
      done = value;
      pace = stageOf(done);
      if (pace.stage > stage) emit('stage', { stage: pace.stage });
    },
    // 現在拿在手上的武器
    get held() {
      return armed() ? 'bat' : id;
    },
    get status() {
      return (armed() ? giant.weapon : weapon).status;
    },
    get progress() {
      return { done, total: game.goal, stage: pace.stage };
    },

    step(dt, input) {
      pressed += input.presses;
      wanted ||= input.power === true;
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
      wanted = false;
      weapon.holdFire();
      giant?.weapon.holdFire();
    },

    // 大招提早結束
    endPower,

    // 教學結束，正式開始：把教學中用掉的都還原，站在原地等殭屍出現
    begin() {
      if (!game.training) return;
      game.training = false;
      endPower();
      weapon.reset();
      attacks.cancel();
      hot = false;
      charge = 0;
      wanted = false;
      player.hp = PLAYER.hp;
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
