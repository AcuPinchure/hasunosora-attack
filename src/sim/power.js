// 12 招大招的規則。每一招是 (世界) → 每一小步要做的事；數值在 config.js 的 POWERS。
//
// view 給畫面讀取：{ id, time, x, z, heading } 與各招自己的內容：
//   front  衝擊波或光束目前到多遠（步夢、雪菜、雫）
//   hearts [{ id, x, z, heading, age }]（愛）　ball { x, z, heading, hits }（米雅）
//   landing { x, z }（霞）　left 持續效果剩下的秒數，還沒開始為 null
import { PLAYER, POWERS } from '../config.js';
import { clamp, wrap } from '../math.js';

const RAD = Math.PI / 180;
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);
const apart = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

// world：{ player, arena, zombies, strike(zombie, blow), emit, random }
export function createPower(id, world) {
  const spec = POWERS[id];
  const { player, zombies, emit } = world;
  const view = { id, time: 0, x: player.x, z: player.z, heading: player.aim, left: null };
  const struck = new Set();
  // 每一隻最多打一次
  const once = (zombie, blow) => {
    if (struck.has(zombie.id)) return;
    struck.add(zombie.id);
    world.strike(zombie, { heading: headingTo(view, zombie), ...blow });
  };
  // 時間剛好經過 at 的那一步
  const passing = (at, before) => before < at - 1e-9 && view.time >= at - 1e-9;
  const release = (more = {}) => emit('release', { id, x: view.x, z: view.z, heading: view.heading, ...more });
  const rules = RULES[id]({ ...world, spec, view, once, passing, release });

  player.cast = { id, time: 0, seconds: spec.cast };
  player.vx = player.vz = 0;
  let going = true; // 效果做完後，施放的動作可能還沒做完
  return {
    view,
    // 回傳是否還在進行
    step(dt) {
      const before = view.time;
      view.time += dt;
      if (player.cast) {
        player.cast.time = view.time;
        if (view.time >= spec.cast - 1e-9) player.cast = null;
      }
      if (going && !rules(dt, before)) {
        going = false;
        if (view.left !== null) zombies.release();
      }
      return going || player.cast !== null;
    },
  };
}

// 相對於大招的方向：往前多遠、往旁多遠
function placeIn({ x, z, heading }, at) {
  const [dx, dz] = [at.x - x, at.z - z];
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  return { along: dx * sin + dz * cos, across: dx * cos - dz * sin };
}

// 由中心往外擴散的衝擊波，arc 為左右各幾度
function shockwave({ spec, view, zombies, once, passing, release }, arc) {
  return (dt, before) => {
    if (passing(spec.from, before)) release();
    if (view.time < spec.from - 1e-9) return true;
    view.front = spec.reach * Math.min(1, (view.time - spec.from) / spec.spread);
    for (const zombie of zombies.living())
      if (apart(zombie, view) <= view.front && Math.abs(wrap(headingTo(view, zombie) - view.heading)) <= arc * RAD + 1e-9) once(zombie, { damage: spec.damage, launch: spec.launch });
    return view.time < spec.from + spec.spread - 1e-9;
  };
}

// 從 from 秒開始持續 seconds 秒。begin 開始、during 每一步、end 結束
function lasting({ spec, view, passing, release }, { begin, during, end }) {
  return (dt, before) => {
    if (passing(spec.from, before)) {
      view.left = spec.seconds;
      release();
      begin?.();
    } else if (view.left !== null) view.left = Math.max(0, view.left - dt);
    if (view.left === null) return true;
    if (view.left > 1e-9) {
      during?.(dt);
      return true;
    }
    end?.();
    return false;
  };
}

const RULES = {
  ayumu({ spec, view, zombies, once, passing, release }) {
    return (dt, before) => {
      if (passing(spec.from, before)) release();
      if (view.time < spec.from - 1e-9) return true;
      view.front = 45 * Math.min(1, (view.time - spec.from) / spec.sweep); // 比場地的對角線長，到牆為止都打得到
      for (const zombie of zombies.living()) {
        const { along, across } = placeIn(view, zombie);
        if (along > -0.2 && along <= view.front && Math.abs(across) <= spec.width / 2) once(zombie, { damage: spec.damage, heading: view.heading });
      }
      return view.time < spec.to - 1e-9;
    };
  },

  setsuna: (world) => shockwave(world, 180),
  shizuku: (world) => shockwave(world, world.spec.arcDeg / 2),

  ai({ spec, view, player, arena, zombies, strike, emit, release }) {
    view.hearts = [];
    let shot = 0;
    function burst(heart) {
      view.hearts.splice(view.hearts.indexOf(heart), 1);
      emit('heart', { x: heart.x, z: heart.z });
      for (const zombie of zombies.living()) if (apart(zombie, heart) <= spec.blast) strike(zombie, { damage: spec.damage, heading: headingTo(heart, zombie), launch: 1.2 });
    }
    // 最近的，優先找還沒有別顆愛心在追的
    function aim(heart) {
      const taken = new Set(view.hearts.filter((other) => other !== heart).map(({ target }) => target));
      const near = zombies.living().sort((a, b) => apart(a, heart) - apart(b, heart));
      return near.find((zombie) => !taken.has(zombie)) ?? near[0] ?? null;
    }
    return (dt) => {
      while (shot < spec.hearts && view.time >= spec.from + shot * spec.every - 1e-9) {
        if (shot === 0) release();
        // 左右交錯射出，再彎向目標
        const heading = player.aim + (shot % 2 ? 1 : -1) * 0.7;
        view.hearts.push({ id: shot++, x: player.x, z: player.z, heading, age: 0, target: null });
      }
      for (const heart of [...view.hearts]) {
        heart.age += dt;
        if (!heart.target || heart.target.hp <= 0) heart.target = aim(heart);
        if (heart.target) heart.heading = wrap(heart.heading + clamp(wrap(headingTo(heart, heart.target) - heart.heading), (4 + heart.age * 22) * dt));
        else heart.heading = wrap(heart.heading + 2.4 * dt); // 沒有目標時在空中繞圈
        Object.assign(heart, arena.confine(heart.x + Math.sin(heart.heading) * spec.speed * dt, heart.z + Math.cos(heart.heading) * spec.speed * dt, 0.2));
        if (heart.age >= spec.life || (heart.target && apart(heart, heart.target) < 0.45)) burst(heart);
      }
      return shot < spec.hearts || view.hearts.length > 0;
    };
  },

  kasumi({ spec, view, player, arena, zombies, once, passing, release }) {
    const [from, to] = spec.leap;
    const landing = arena.confine(view.x + Math.sin(view.heading) * spec.distance, view.z + Math.cos(view.heading) * spec.distance, PLAYER.radius);
    const start = { x: view.x, z: view.z };
    view.landing = { x: landing.x, z: landing.z };
    return (dt, before) => {
      const share = Math.min(1, Math.max(0, (view.time - from) / (to - from)));
      player.air = share < 1 ? share : 0;
      player.ghost = share > 0 && share < 1;
      if (share > 0 && before < to) Object.assign(player, { x: start.x + (landing.x - start.x) * share, z: start.z + (landing.z - start.z) * share });
      if (!passing(to, before)) return view.time < to;
      Object.assign(view, view.landing); // 之後以落點為中心
      release();
      for (const zombie of zombies.living()) {
        const distance = apart(zombie, view);
        if (distance <= spec.reach) once(zombie, { damage: spec.damage, launch: spec.launch });
        else if (distance <= spec.dizzy.reach) zombies.hold(zombie, 'dizzy', spec.dizzy.seconds);
      }
      return false;
    };
  },

  rina: ({ spec, zombies, ...world }) =>
    lasting({ spec, ...world }, {
      begin() {
        for (const zombie of zombies.living()) if (apart(zombie, world.view) <= spec.reach) zombie.linked = true;
      },
    }),

  kanata: ({ spec, zombies, strike, emit, ...world }) =>
    lasting({ spec, ...world }, {
      begin() {
        for (const zombie of zombies.living()) {
          if (apart(zombie, world.view) > spec.reach) continue;
          zombies.hold(zombie, 'sleep', spec.seconds + 1); // 由 end 結束
          zombie.frail = spec.frail;
        }
      },
      end() {
        for (const zombie of zombies.living()) {
          if (zombie.hold?.kind !== 'sleep') continue;
          zombie.hold = null;
          zombie.frail = 1;
          emit('pop', { x: zombie.x, z: zombie.z });
          strike(zombie, { damage: spec.damage });
        }
      },
    }),

  emma({ spec, player, zombies, strike, ...world }) {
    let wait = spec.tick;
    return lasting({ spec, ...world }, {
      during(dt) {
        if (apart(player, world.view) <= spec.reach) player.hp = Math.min(PLAYER.hp, player.hp + spec.heal * dt);
        const inside = zombies.living().filter((zombie) => {
          const yes = apart(zombie, world.view) <= spec.reach;
          zombie.slow = yes ? spec.slow : 1;
          return yes;
        });
        if ((wait -= dt) > 1e-9) return;
        wait += spec.tick;
        for (const zombie of inside) strike(zombie, { damage: spec.damage, quiet: true });
      },
    });
  },

  karin({ spec, zombies, strike, emit, ...world }) {
    const { view } = world;
    const on = (zombie) => {
      const { along, across } = placeIn(view, zombie);
      return along >= -0.2 && along <= spec.length && Math.abs(across) <= spec.width / 2;
    };
    const freeze = () => {
      for (const zombie of zombies.living()) {
        if (zombie.hold?.kind === 'freeze' || !on(zombie)) continue;
        zombies.hold(zombie, 'freeze', view.left + 1); // 由 end 結束
        zombie.frail = spec.frail;
      }
    };
    return lasting({ spec, ...world }, {
      begin: freeze,
      during: freeze,
      end() {
        emit('slashes', { x: view.x, z: view.z, heading: view.heading });
        for (const zombie of zombies.living()) {
          if (zombie.hold?.kind !== 'freeze') continue;
          zombie.hold = null;
          zombie.frail = 1;
          strike(zombie, { damage: spec.damage, heading: view.heading });
        }
      },
    });
  },

  shioriko({ spec, view, zombies, once, passing, release }) {
    return (dt, before) => {
      if (view.time < spec.from - 1e-9) return true;
      if (passing(spec.to, before)) {
        release();
        for (const zombie of zombies.living()) if (zombie.hold?.kind === 'swirl' || apart(zombie, view) <= spec.blast) once(zombie, { damage: spec.damage, launch: spec.launch });
        return false;
      }
      for (const zombie of zombies.living()) {
        const distance = apart(zombie, view);
        if (distance > spec.reach && zombie.hold?.kind !== 'swirl') continue;
        zombies.hold(zombie, 'swirl', 0.5);
        // 一邊靠近一邊繞著她轉，越近轉得越快
        const toward = headingTo(zombie, view);
        const inward = Math.min(Math.max(0, distance - spec.near), spec.pull * dt);
        const around = (spec.spin * dt * 1.5) / Math.max(1, distance);
        zombies.move(zombie, Math.sin(toward) * inward + Math.cos(toward) * around, Math.cos(toward) * inward - Math.sin(toward) * around);
        zombie.heading = wrap(zombie.heading + 5 * dt);
      }
      return true;
    };
  },

  mia({ spec, player, arena, zombies, strike, emit, random, ...world }) {
    const { view } = world;
    let last = null; // 剛打中的，離開之前不會再打一次
    const limit = arena.half - spec.radius;
    const bounce = (ball) => {
      const next = zombies.living().filter((zombie) => zombie !== last && apart(zombie, ball) <= spec.seek).sort((a, b) => apart(a, ball) - apart(b, ball))[0];
      ball.heading = next ? headingTo(ball, next) : wrap(ball.heading + Math.PI + (random() - 0.5) * 1.6);
    };
    return lasting({ spec, ...world }, {
      begin() {
        view.ball = { x: player.x, z: player.z, heading: view.heading, hits: 0 };
      },
      during(dt) {
        const { ball } = view;
        ball.x += Math.sin(ball.heading) * spec.speed * dt;
        ball.z += Math.cos(ball.heading) * spec.speed * dt;
        const [hitX, hitZ] = [Math.abs(ball.x) > limit, Math.abs(ball.z) > limit];
        if (hitX || hitZ) {
          const [vx, vz] = [Math.sin(ball.heading) * (hitX ? -1 : 1), Math.cos(ball.heading) * (hitZ ? -1 : 1)];
          ball.heading = Math.atan2(vx, vz);
          ball.x = Math.max(-limit, Math.min(limit, ball.x));
          ball.z = Math.max(-limit, Math.min(limit, ball.z));
          last = null;
          emit('bounce', { x: ball.x, z: ball.z });
        }
        for (const zombie of zombies.living()) {
          if (zombie === last || apart(zombie, ball) > spec.radius + zombie.r) continue;
          last = zombie;
          ball.hits++;
          strike(zombie, { damage: spec.damage, heading: ball.heading, launch: spec.launch });
          if (ball.hits >= spec.hits) view.left = 0;
          else bounce(ball);
          return;
        }
      },
      end: () => emit('bounce', { x: view.ball.x, z: view.ball.z }),
    });
  },

  lanzhu({ spec, player, zombies, strike, ...world }) {
    return lasting({ spec, ...world }, {
      begin: () => Object.assign(player, { haste: spec.haste, safe: true, ghost: true }),
      during() {
        for (const zombie of zombies.living()) if (apart(zombie, player) <= spec.touch) strike(zombie, { damage: spec.damage, heading: headingTo(player, zombie), launch: spec.launch });
      },
    });
  },
};
