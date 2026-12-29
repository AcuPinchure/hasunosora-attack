// 殭屍：走過來、散開包圍、舉手攻擊、受擊、死亡。
//
// 每隻為 { id, model, seed, x, z, r, heading, hp, state, stateTime, launched, vanishing }
//   state  appear 淡入 → walk ⇄ attack，被打中 stagger，死亡 dying；沒有人可以追時 idle
//   hold   大招讓牠動不了：{ kind, left }，此時 state 為 held；kind 為 dizzy、sleep、swirl。平時為 null
//   asleep 被彼方催眠，永遠不會醒：不擋路，但打得倒，也算在場上的數量
//   reach  多大的範圍算打中：平時和身體的 r 相同，在泡泡裡是整顆泡泡
//   slow   速度的倍數
//   vanishing  化煙後過了幾秒，還沒化煙為 null
// 血量大於 0 而且醒著的才擋路、會攻擊、會被打中。
import { BUBBLE, PLAYER, ZOMBIE } from '../config.js';
import { clamp, wrap } from '../math.js';
import { headingOf } from './iso.js';

const RAD = Math.PI / 180;
const TOUCH = ZOMBIE.radius + PLAYER.radius;
const NEAR = TOUCH + 0.15; // 走到這麼近就開始攻擊
const TURN = 7; // 轉向的速度（rad/s）
const AHEAD = 0.85; // 前方這個距離內有同伴就繞開
const BODY = 0.35; // 躺下時，身體中間離腳邊多遠
const ASIDE = 2.5; // 沿牆被推時，往場內閃開的程度
const ROUNDS = 6; // 每一步互相推開幾輪
const BESIDE = 0.4; // 相隔這麼近的，推擠之後才可能碰到

export function createZombies({ arena, random, models, emit }) {
  const list = [];
  let nextId = 0;

  const living = () => list.filter(({ hp }) => hp > 0);
  const awake = () => list.filter(({ hp, asleep }) => hp > 0 && !asleep); // 會擋路的
  const enter = (zombie, state) => Object.assign(zombie, { state, stateTime: 0 });

  function pickModel() {
    // 由場上最少的幾種裡面挑，同一張臉才不會擠在一起
    const counts = new Array(models).fill(0);
    for (const { model } of list) counts[model]++;
    const least = Math.min(...counts);
    const from = counts.flatMap((count, i) => (count === least ? i : []));
    return from[Math.floor(random() * from.length)];
  }

  function add({ x, z }) {
    const zombie = {
      id: nextId++, model: pickModel(), seed: random(), x, z, r: ZOMBIE.radius, heading: headingOf({ x: -x, z: -z }), hp: ZOMBIE.hp,
      state: 'appear', stateTime: 0, launched: false, vanishing: null,
      wait: 0, // 還要多久才能再攻擊
      side: 0, // 正在往哪一側繞：1、-1，沒有在繞為 0
      hold: null, asleep: false, reach: ZOMBIE.radius, slow: 1,
      slide: null, // 被打退或打飛：{ heading, speed, left }
    };
    list.push(zombie);
    emit('appear', { id: zombie.id, x, z });
  }

  function vanish(zombie) {
    zombie.vanishing = 0;
    // 倒在地上的往後躺，煙要在身體的中間，不是腳邊
    const back = zombie.state === 'dying' ? BODY : 0;
    emit('poof', { x: zombie.x - Math.sin(zombie.heading) * back, z: zombie.z - Math.cos(zombie.heading) * back });
  }

  // heading 為受力的方向。quiet 的傷害不會讓牠頓一下
  function strike(zombie, { damage, heading = zombie.heading, knock = 0, launch = 0, quiet = false }) {
    zombie.hp = Math.max(0, zombie.hp - damage);
    if (zombie.hp < 1e-6) zombie.hp = 0;
    const killed = zombie.hp === 0;
    const flying = killed && launch > 0;
    const [distance, seconds] = flying ? [launch, ZOMBIE.flight] : [knock, ZOMBIE.stagger];
    if (!killed && (quiet || zombie.hold)) return;
    if (distance > 0) zombie.slide = { heading, speed: distance / seconds, left: seconds };
    if (zombie.asleep) emit('pop', { x: zombie.x, z: zombie.z });
    Object.assign(zombie, { wait: 0, hold: null, asleep: false, reach: zombie.r });
    enter(zombie, killed ? 'dying' : 'stagger');
    if (!killed) return;
    zombie.launched = flying;
    if (flying) zombie.heading = wrap(heading + Math.PI); // 面向打飛牠的人，往後飛
    emit('die', { id: zombie.id, heading, launched: flying });
  }

  // 往步夢走的方向；前面被同伴擋住時，往比較空的一側繞
  function route(zombie, player, crowd) {
    const straight = headingOf({ x: player.x - zombie.x, z: player.z - zombie.z });
    const mine = Math.hypot(player.x - zombie.x, player.z - zombie.z);
    let blocked = false;
    let lean = 0; // 正數表示同伴多半在左側（角度較大的一側）
    for (const other of crowd) {
      if (other === zombie) continue;
      const [dx, dz] = [other.x - zombie.x, other.z - zombie.z];
      if (dx * dx + dz * dz > 4) continue;
      const distance = Math.hypot(dx, dz);
      const off = wrap(headingOf({ x: dx, z: dz }) - straight);
      lean += Math.sign(off) / (0.3 + distance);
      const closer = Math.hypot(player.x - other.x, player.z - other.z) < mine - 0.05;
      if (closer && distance < AHEAD && Math.abs(off) < 65 * RAD) blocked = true;
    }
    if (!blocked) {
      zombie.side = 0;
      return straight;
    }
    zombie.side ||= lean > 0 || (lean === 0 && zombie.id % 2) ? -1 : 1;
    return wrap(straight + zombie.side * 80 * RAD);
  }

  // 讓牠 seconds 秒動不了，手上的攻擊也中斷
  function hold(zombie, kind, seconds) {
    if (zombie.hp <= 0) return;
    if (zombie.hold?.kind !== kind) enter(zombie, 'held');
    zombie.hold = { kind, left: seconds };
    zombie.slide = null;
  }

  // 催眠，不會再醒
  function sleep(zombie) {
    hold(zombie, 'sleep', Infinity);
    zombie.asleep = true;
    zombie.reach = BUBBLE;
  }

  // prey 為要追的對象：玩家，或果林的分身
  function think(zombie, dt, { player: prey, crowd, hunting, bite, speed }) {
    if (zombie.hold) {
      if ((zombie.hold.left -= dt) > 1e-9) return;
      zombie.hold = null;
    }
    if (zombie.state === 'appear' && zombie.stateTime < ZOMBIE.appear) return;
    if (zombie.state === 'stagger' && zombie.stateTime < ZOMBIE.stagger - 1e-9) return;
    if (!hunting) {
      if (zombie.state !== 'idle') enter(zombie, 'idle');
      return;
    }
    const [dx, dz] = [prey.x - zombie.x, prey.z - zombie.z];
    const distance = Math.hypot(dx, dz);
    const toward = headingOf({ x: dx, z: dz });

    if (zombie.state === 'attack') {
      const { stateTime } = zombie;
      const reached = (time) => stateTime >= time - 1e-9 && stateTime - dt < time - 1e-9;
      if (reached(ZOMBIE.swipe)) emit('swipe', { id: zombie.id });
      const facing = Math.abs(wrap(toward - zombie.heading)) <= (ZOMBIE.arcDeg / 2) * RAD;
      if (reached(ZOMBIE.windup) && distance <= ZOMBIE.reach && facing) bite(zombie);
      if (stateTime < ZOMBIE.claw) return;
    }
    if (zombie.state !== 'walk') enter(zombie, 'walk');

    const close = distance <= NEAR;
    const way = close ? toward : route(zombie, prey, crowd);
    zombie.heading = wrap(zombie.heading + clamp(wrap(way - zombie.heading), TURN * dt));
    if (!close) shift(zombie, Math.sin(way) * speed * zombie.slow * dt, Math.cos(way) * speed * zombie.slow * dt, zombie.r);
    else if (zombie.wait <= 1e-9 && Math.abs(wrap(toward - zombie.heading)) < 30 * RAD) {
      enter(zombie, 'attack');
      zombie.wait = ZOMBIE.interval;
    }
  }

  // 兩個圓太近時的方向與重疊的長度，沒有重疊為 null。位置完全相同時依編號決定方向
  function overlap(a, b, least, id) {
    const [dx, dz] = [b.x - a.x, b.z - a.z];
    const distance = Math.hypot(dx, dz);
    if (distance >= least) return null;
    const [nx, nz] = distance > 1e-9 ? [dx / distance, dz / distance] : [Math.sin(id), Math.cos(id)];
    return { nx, nz, depth: least - distance };
  }
  const shift = (body, x, z, r) => Object.assign(body, arena.confine(body.x + x, body.z + z, r));

  const against = (value) => (Math.abs(value) > arena.half - PLAYER.radius - 0.02 ? Math.sign(value) : 0);

  // 步夢沿著牆推殭屍時，兩者都貼著牆、正面相對，只往前推永遠過不去。讓殭屍往場內閃開
  function yieldInward(player, zombie, { nx, nz, depth }) {
    if (player.vx * nx + player.vz * nz <= 0.1) return;
    const [sx, sz] = [against(player.x), against(player.z)];
    // 沿著 z 走時往 x 的場內讓，反之亦然
    if (sx && Math.abs(nz) > Math.abs(nx)) shift(zombie, -sx * depth * ASIDE, 0, zombie.r);
    if (sz && Math.abs(nx) > Math.abs(nz)) shift(zombie, 0, -sz * depth * ASIDE, zombie.r);
  }

  // 彼此推開，並讓出步夢站的位置；被牆擋住讓不開時，才反過來推步夢
  function settle(player, crowd) {
    // 先挑出附近的，每一輪不必全部兩兩比較
    const pairs = [];
    for (let i = 0; i < crowd.length; i++)
      for (let j = i + 1; j < crowd.length; j++) {
        const [a, b] = [crowd[i], crowd[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        if (dx * dx + dz * dz < (a.r + b.r + BESIDE) ** 2) pairs.push([a, b]);
      }
    for (let round = 0; round < ROUNDS; round++) {
      for (const [a, b] of pairs) {
        const hit = overlap(a, b, a.r + b.r, b.id);
        if (!hit) continue;
        shift(a, (-hit.nx * hit.depth) / 2, (-hit.nz * hit.depth) / 2, a.r);
        shift(b, (hit.nx * hit.depth) / 2, (hit.nz * hit.depth) / 2, b.r);
      }
      if (player.ghost) continue;
      for (const zombie of crowd) {
        const hit = overlap(player, zombie, TOUCH, zombie.id);
        if (!hit) continue;
        shift(zombie, hit.nx * hit.depth, hit.nz * hit.depth, zombie.r);
        yieldInward(player, zombie, hit);
      }
    }
    if (player.ghost) return;
    const stuck = crowd.filter((zombie) => overlap(player, zombie, TOUCH, zombie.id)?.depth > 1e-6); // 剛好貼著的不算
    for (const zombie of stuck) {
      const hit = overlap(player, zombie, TOUCH, zombie.id);
      if (hit) shift(player, -hit.nx * hit.depth, -hit.nz * hit.depth, PLAYER.radius);
    }
    // 步夢讓開後可能碰到另一側的，那一隻還能退
    for (const zombie of crowd) {
      const hit = overlap(player, zombie, TOUCH, zombie.id);
      if (hit) shift(zombie, hit.nx * hit.depth, hit.nz * hit.depth, zombie.r);
    }
  }

  return {
    list,
    add,
    strike,
    hold,
    sleep,
    move: (zombie, x, z) => shift(zombie, x, z, zombie.r),
    living,
    awake,

    // 大招中斷：全部恢復正常
    release() {
      for (const zombie of list) Object.assign(zombie, { hold: zombie.asleep ? zombie.hold : null, slow: 1 });
    },

    // hunting 為是否可以追趕；speed 為走路的速度；bite(zombie) 在抓到步夢的那一刻呼叫
    // lure 為引開牠們的分身，有的時候全部改追它
    step(dt, { player, lure = null, hunting, bite, speed = ZOMBIE.speed }) {
      const crowd = awake();
      for (const zombie of [...list]) {
        zombie.stateTime += dt;
        zombie.wait = Math.max(0, zombie.wait - dt);
        const { slide } = zombie;
        if (slide) {
          const length = slide.speed * Math.min(dt, slide.left);
          shift(zombie, Math.sin(slide.heading) * length, Math.cos(slide.heading) * length, zombie.r);
          if ((slide.left -= dt) <= 1e-9) zombie.slide = null;
        }
        if (zombie.vanishing !== null) {
          if ((zombie.vanishing += dt) >= ZOMBIE.vanish) list.splice(list.indexOf(zombie), 1);
        } else if (zombie.state === 'dying') {
          if (zombie.stateTime >= ZOMBIE.fall + (zombie.launched ? ZOMBIE.flight : 0)) vanish(zombie);
        } else think(zombie, dt, { player: lure ?? player, crowd, hunting, bite: lure ? () => {} : bite, speed });
      }
      settle(player, awake());
      if (!lure) return;
      for (const zombie of awake()) {
        const hit = overlap(lure, zombie, TOUCH, zombie.id);
        if (hit) shift(zombie, hit.nx * hit.depth, hit.nz * hit.depth, zombie.r);
      }
    },

    // 活著的全部化成煙
    clear() {
      for (const zombie of list.filter(({ hp }) => hp > 0)) {
        zombie.hp = 0;
        enter(zombie, 'idle');
        vanish(zombie);
      }
    },
  };
}
