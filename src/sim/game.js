// 一局遊戲的規則。不碰畫面與聲音，只回報發生了什麼事。
//
// step(dt, input) 推進一格，回傳這一格的事件：
//   ready 可以開始操作　shot {hand}　hit {target, x, z, heading}　wall {x, z}
//   targetDown {target}　targetUp {target}　hurt　down　clear
//   downShown、clearShown 倒下與慶祝的動作做完，介面可以跳出選單
import { ACTS, ARENA, FACING, PLAYER, TARGET, WEAPON } from '../config.js';
import { clamp, wrap } from '../math.js';
import { createArena } from './arena.js';
import { headingOf } from './iso.js';
import { createPlayer, movePlayer, splitFrame } from './player.js';
import { createWeapon } from './weapon.js';

const STILL = { x: 0, z: 0 };

// 線段 from → to 最先碰到圓的比例 0..1，沒有碰到則為 null
export function sweep(from, to, { x, z, r }) {
  const [dx, dz] = [to.x - from.x, to.z - from.z];
  const [fx, fz] = [from.x - x, from.z - z];
  const c = fx * fx + fz * fz - r * r;
  if (c <= 0) return 0;
  const a = dx * dx + dz * dz;
  const b = fx * dx + fz * dz;
  const inside = b * b - a * c;
  if (a === 0 || b >= 0 || inside < 0) return null;
  const t = (-b - Math.sqrt(inside)) / a;
  return t <= 1 ? t : null;
}

export function createGame() {
  const targets = TARGET.at.map(([x, z]) => ({ x, z, r: TARGET.radius, hits: 0, state: 'up', stateTime: 0, done: false }));
  const arena = createArena({ size: ARENA.size, blocks: targets });
  const player = createPlayer(ARENA.spawn);
  const weapon = createWeapon('pistol');
  const bullets = [];
  let events = [];
  let pressed = 0; // 還沒處理的射擊
  let hold = 0; // 還要保持目前面向多久
  let shown = false; // 倒下或慶祝的動作是否已經做完
  let nextId = 0;

  const emit = (type, details) => events.push({ type, ...details });

  function enter(state) {
    Object.assign(player, { state, stateTime: 0 });
    shown = false;
    weapon.reset();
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

  function shoot(hand) {
    hold = FACING.hold;
    bullets.push({ id: nextId++, x: player.x, z: player.z, heading: player.aim, hand, travelled: 0 });
    emit('shot', { hand });
  }

  function hit(i, bullet) {
    const target = targets[i];
    emit('hit', { target: i, x: bullet.x, z: bullet.z, heading: bullet.heading });
    if (++target.hits < TARGET.hits) return;
    Object.assign(target, { state: 'down', stateTime: 0, done: true });
    emit('targetDown', { target: i });
    if (game.cleared || player.state !== 'active' || !targets.every(({ done }) => done)) return;
    game.cleared = true;
    emit('clear');
    enter('cheer');
  }

  // 每一步都檢查整段路徑，再快也不會穿過靶子。回傳子彈是否還在飛
  function fly(bullet, dt) {
    // 從角色中心算起，第一步補上到槍口的距離，貼身的靶子才打得到
    const reach = WEAPON.bulletSpeed * dt + (bullet.travelled === 0 ? WEAPON.muzzleAhead : 0);
    const [dx, dz] = [Math.sin(bullet.heading) * reach, Math.cos(bullet.heading) * reach];
    const to = { x: bullet.x + dx, z: bullet.z + dz };
    let first = 1;
    let struck = -1;
    targets.forEach((target, i) => {
      const t = target.state === 'up' ? sweep(bullet, to, target) : null;
      if (t === null || t > first || (t === first && struck >= 0)) return;
      first = t;
      struck = i;
    });
    let wall = false;
    for (const [from, delta] of [[bullet.x, dx], [bullet.z, dz]]) {
      if (delta === 0) continue;
      const t = (Math.sign(delta) * arena.half - from) / delta;
      if (t > first) continue;
      first = Math.max(0, t);
      struck = -1;
      wall = true;
    }
    bullet.x += dx * first;
    bullet.z += dz * first;
    bullet.travelled += reach * first;
    if (struck >= 0) hit(struck, bullet);
    else if (wall) emit('wall', { x: bullet.x, z: bullet.z });
    return struck < 0 && !wall;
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

    if (player.state === 'active') {
      face(input, dt);
      movePlayer(player, input.move, dt, arena);
      const [shot] = weapon.step(dt, { presses: pressed, held: false, auto: input.auto });
      pressed = 0;
      if (shot) shoot(shot.hand);
    } else {
      movePlayer(player, STILL, dt, arena);
      weapon.step(dt, { presses: 0, held: false, auto: false });
      pressed = 0;
    }

    for (let i = bullets.length - 1; i >= 0; i--) if (!fly(bullets[i], dt)) bullets.splice(i, 1);

    targets.forEach((target, i) => {
      target.stateTime += dt;
      if (target.state !== 'down' || target.stateTime < TARGET.downSeconds) return;
      Object.assign(target, { state: 'up', stateTime: 0, hits: 0 });
      emit('targetUp', { target: i });
    });
  }

  const game = {
    player,
    targets,
    bullets,
    cleared: false,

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

    // 暫停時取消還沒打出的一發，繼續後才不會自己開槍
    holdFire() {
      pressed = 0;
      weapon.reset();
    },

    // 過關後留下來繼續練習
    resume() {
      if (player.state === 'cheer') enter('active');
    },
  };
  return game;
}
