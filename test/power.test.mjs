// 大招的規則：集氣、發動與 12 招各自的效果。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, CHARACTER_IDS, CHARGE, COLORS, PLAYER, POWERS, ZOMBIE } from '../src/config.js';
import { createGame } from '../src/sim/game.js';
import { seeded } from './seeded.mjs';

const FRAME = 1 / 60;
const STILL = { x: 0, z: 0 };
const input = (over = {}) => ({ move: STILL, aim: null, presses: 0, held: false, auto: false, power: false, ...over });
const placed = (spots) => ({ step: () => spots.splice(0).map(([x, z]) => ({ x, z })), restart() {} });

function playing(character, spots = [], options = {}) {
  const game = createGame({ character, random: seeded(1), wave: placed([...spots]), ...options });
  for (let t = 0; t < ACTS.spawn + 0.5; t += FRAME) game.step(FRAME, input());
  // 走近的殭屍放回原位
  game.zombies.forEach((zombie, i) => Object.assign(zombie, { x: spots[i][0], z: spots[i][1] }));
  return game;
}
function run(game, seconds, over = {}) {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += FRAME) events.push(...game.step(FRAME, input(typeof over === 'function' ? over(t) : over)));
  return events;
}
// 朝 aim 發動，再跑 seconds 秒
function cast(game, seconds, aim = 0, more = {}) {
  game.charge = CHARGE.full;
  return run(game, seconds, (t) => ({ aim, power: t === 0, ...more }));
}
const types = (events) => new Set(events.map(({ type }) => type));
const died = (events) => events.filter(({ type }) => type === 'die').length;
const hpOf = (game) => game.zombies.map(({ hp }) => Math.round(hp));

test('12 位角色都有代表色與大招', () => {
  assert.equal(CHARACTER_IDS.length, 12);
  for (const id of CHARACTER_IDS) assert.ok(COLORS[id] && POWERS[id].cast > 0, id);
});

describe('集氣', () => {
  test('造成的傷害 1 點算 1，只算實際扣掉的血；受傷 1 點算 5；最多到滿', () => {
    const game = playing('ayumu', [[0, 1.2]], { weapon: 'saber' });
    game.zombies[0].hp = 60;
    run(game, 0.3, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.equal(game.charge, 60);
    game.hurt(20);
    assert.equal(game.charge, 160);
    game.charge = CHARGE.full - 1;
    game.hurt(20);
    assert.equal(game.charge, CHARGE.full);
  });

  test('剛集滿時通知一次', () => {
    const game = playing('ayumu');
    game.charge = CHARGE.full - 50;
    game.hurt(20);
    assert.ok(types(run(game, FRAME)).has('charged'));
    game.hurt(20);
    assert.ok(!types(run(game, FRAME)).has('charged'));
  });

  test('沒有集滿、還沒出場完成、倒下之後都不能發動', () => {
    const game = playing('setsuna');
    game.charge = CHARGE.full - 1;
    assert.ok(!types(run(game, 0.1, { power: true })).has('power'));
    const early = createGame({ character: 'setsuna', wave: placed([]) });
    early.charge = CHARGE.full;
    assert.ok(!types(run(early, 0.1, { power: true })).has('power'));
    game.charge = CHARGE.full;
    game.knockOut();
    assert.ok(!types(run(game, 0.1, { power: true })).has('power'));
  });

  test('發動後歸零；進行中與大招造成的傷害都不集氣，結束後才恢復', () => {
    const game = playing('setsuna', [[0, 2], [2, 0]]);
    const events = cast(game, 0.8);
    assert.ok(types(events).has('power') && died(events) === 2);
    assert.equal(game.charge, 0);
    const long = playing('lanzhu');
    cast(long, 2);
    assert.equal(long.charge, 0);
    run(long, 5);
    assert.equal(long.power, null);
    long.hurt(20);
    assert.equal(long.charge, 100);
  });
});

describe('施放', () => {
  test('期間站在原地、方向鎖定、不能攻擊、不會受傷；結束後恢復', () => {
    const game = playing('setsuna');
    cast(game, 0.3, 1, { move: { x: 1, z: 0 }, presses: 1 });
    game.hurt(20);
    run(game, 0.1, { aim: 2 });
    assert.deepEqual([game.player.x, game.player.z, game.player.hp, game.player.aim], [0, 0, 100, 1]);
    assert.equal(game.bullets.length, 0);
    run(game, 0.6, { aim: 2, move: { x: 1, z: 0 } });
    assert.ok(game.player.x > 0.3 && game.player.aim === 2);
  });

  test('揮擊途中也能發動，原本的一擊取消', () => {
    const game = playing('setsuna', [], { weapon: 'saber' });
    run(game, 0.05, { presses: 1 });
    cast(game, 0.1);
    assert.equal(game.player.swing, null);
    assert.equal(game.power.id, 'setsuna');
  });

  test('倒下、過關、重新開始後，大招不再造成影響', () => {
    const game = playing('emma', [[0, 2]]);
    cast(game, 1);
    game.knockOut();
    assert.equal(game.power, null);
    const { hp } = game.zombies[0];
    run(game, 1);
    assert.equal(game.zombies[0].hp, hp);
    assert.equal(game.zombies[0].slow, 1);
  });
});

describe('12 招', () => {
  test('步夢：前方寬 5 的光束直到牆邊，兩旁與背後的不受影響', () => {
    const game = playing('ayumu', [[0, 3], [2.3, 8], [-2.3, 14], [4, 5], [0, -3]]);
    const events = cast(game, 2);
    assert.equal(died(events), 3);
    assert.deepEqual(hpOf(game), [100, 100]);
  });

  test('步夢：光束期間才走進來的也會被打倒', () => {
    const game = playing('ayumu', [[3.4, 4]]);
    cast(game, 0.8);
    game.zombies[0].x = 2;
    assert.equal(died(run(game, 0.4)), 1);
  });

  test('雪菜：半徑 4 之內全部倒下，近的先倒', () => {
    const game = playing('setsuna', [[0, 1.5], [-3.6, 0], [0, -4.8]]);
    const events = cast(game, 1);
    assert.equal(died(events), 2);
    assert.deepEqual(hpOf(game), [0, 0, 100]);
  });

  test('愛：8 顆愛心各自追殭屍，爆炸波及旁邊的', () => {
    const spots = Array.from({ length: 8 }, (_, i) => [Math.sin(i * 0.8) * 7, Math.cos(i * 0.8) * 7]);
    const game = playing('ai', [...spots, [spots[0][0] + 0.7, spots[0][1]]]);
    const events = cast(game, 5);
    assert.equal(events.filter(({ type }) => type === 'heart').length, 8);
    assert.ok(died(events) >= 8, `${died(events)}`);
    assert.equal(game.power, null);
  });

  test('愛：場上沒有殭屍時愛心自己爆開並結束', () => {
    const game = playing('ai');
    cast(game, 7);
    assert.equal(game.power, null);
  });

  test('霞：往前跳 4，落點半徑 3 內倒下，5 以內暈 2 秒', () => {
    const game = playing('kasumi', [[0, 6], [0, 8.4], [0, 1.5], [0, 10.5]]);
    cast(game, 1.1);
    assert.ok(Math.abs(game.player.z - 4) < 0.05, `${game.player.z}`);
    const alive = game.zombies.filter(({ hp }) => hp > 0);
    assert.equal(alive.length, 2);
    const [near, far] = alive;
    assert.equal(near.hold?.kind, 'dizzy');
    assert.equal(far.hold, null);
    const { z } = near;
    run(game, 1.2);
    assert.ok(Math.abs(near.z - z) < 0.01);
    run(game, 1.5);
    assert.ok(near.z < z - 0.3);
  });

  test('霞：跳到牆邊就停下，不會跳出場外', () => {
    const game = playing('kasumi');
    Object.assign(game.player, { z: 13 });
    cast(game, 1.1);
    assert.ok(game.player.z <= 15 - PLAYER.radius);
  });

  test('雫：前方 90 度、距離 6 以內', () => {
    const game = playing('shizuku', [[0, 5.5], [2, 2.6], [3, 0.5], [0, 7.4], [0, -2]]);
    assert.equal(died(cast(game, 0.9)), 2);
  });

  test('璃奈：連線後，一隻受傷時其他的受 30%；沒有連到的不受影響', () => {
    const game = playing('rina', [[0, 2], [5, 0], [0, 10]], { weapon: 'pistol' });
    cast(game, 0.7);
    const events = run(game, 0.3, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.deepEqual(hpOf(game), [66, 90, 100]);
    assert.ok(types(events).has('linked'));
    run(game, 8);
    assert.equal(game.power, null);
  });

  test('璃奈：傷害只傳一次，不會來回傳遞', () => {
    const game = playing('rina', [[0, 2], [2, 2], [-2, 2]]);
    cast(game, 0.7);
    run(game, 0.3, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.deepEqual(hpOf(game), [66, 90, 90]);
  });

  test('彼方：睡 5 秒，受傷 1.5 倍且不會醒，最後破掉 50 傷害', () => {
    const game = playing('kanata', [[0, 3], [4, 0], [0, 7.5]], { weapon: 'pistol' });
    cast(game, 0.8);
    assert.equal(game.zombies[0].hold.kind, 'sleep');
    run(game, 0.3, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.deepEqual(hpOf(game).slice(0, 2), [49, 100]);
    assert.equal(game.zombies[0].hold.kind, 'sleep');
    const events = run(game, 5);
    assert.equal(events.filter(({ type }) => type === 'pop').length, 2);
    assert.equal(died(events), 1);
    assert.equal(game.zombies.find(({ hp }) => hp > 0).hp, 50);
  });

  test('艾瑪：草地上每秒回 6，殭屍變慢並持續受傷，不會被打斷；離開後恢復', () => {
    const game = playing('emma', [[0, 3.4], [0, 9]]);
    game.player.hp = 50;
    cast(game, 0.9);
    const { hp } = game.player;
    const [inside] = game.zombies;
    const from = inside.z;
    run(game, 2);
    assert.ok(Math.abs(game.player.hp - hp - 12) < 0.3, `${game.player.hp - hp}`);
    assert.ok(from - inside.z < ZOMBIE.speed * 2 * 0.5, `${from - inside.z}`);
    assert.ok(Math.abs(inside.hp - (100 - 15 * 2.1)) < 9, `${inside.hp}`);
    inside.z = 6;
    run(game, 0.1);
    assert.equal(inside.slow, 1);
    game.player.hp = 99.9;
    run(game, 1);
    assert.equal(game.player.hp, 100);
  });

  test('果林：伸展台上的定住 4 秒、受傷 3 倍，最後 100 傷害；後來走上去的也定住', () => {
    const game = playing('karin', [[0, 3], [1.2, 9], [2.6, 5], [0, 11.5]], { weapon: 'pistol' });
    cast(game, 0.9);
    assert.deepEqual(game.zombies.map(({ hold }) => hold?.kind ?? null), ['freeze', 'freeze', null, null]);
    game.zombies[2].x = 1;
    const shot = run(game, 0.3, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.equal(died(shot), 1); // 34 × 3
    assert.equal(game.zombies.find(({ x }) => x > 0.9 && x < 1.1).hold.kind, 'freeze');
    assert.ok(died(run(game, 4.5)) >= 2);
  });

  test('栞子：吸到身邊且不能攻擊，然後全部倒下', () => {
    const game = playing('shioriko', [[0, 4.5], [-4, 0], [0, -1], [0, 9]]);
    const pulled = cast(game, 1.8);
    assert.equal(game.player.hp, 100);
    assert.equal(died(pulled), 0);
    const [a] = game.zombies;
    assert.ok(Math.hypot(a.x, a.z) < 2, `${Math.hypot(a.x, a.z)}`);
    assert.equal(died(run(game, 0.7)), 3);
  });

  test('米雅：球在殭屍之間彈，最多 10 次，不會離開場地', () => {
    const spots = Array.from({ length: 14 }, (_, i) => [((i % 5) - 2) * 1.6, 3 + Math.floor(i / 5) * 2]);
    const game = playing('mia', spots);
    const events = [];
    game.charge = CHARGE.full;
    for (let t = 0; t < 5.5; t += FRAME) {
      events.push(...game.step(FRAME, input({ aim: 0, power: t === 0 })));
      const ball = game.power?.ball;
      if (ball) assert.ok(Math.abs(ball.x) <= 15 && Math.abs(ball.z) <= 15);
    }
    assert.equal(died(events), 10);
    assert.equal(game.power, null);
  });

  test('米雅：沒有殭屍時碰牆反彈，4 秒後消失', () => {
    const game = playing('mia');
    const events = cast(game, 5);
    assert.ok(events.filter(({ type }) => type === 'bounce').length >= 2);
    assert.equal(game.power, null);
  });

  test('嵐珠：6 秒內無敵、速度 1.8 倍、碰到的倒下；結束後恢復', () => {
    const game = playing('lanzhu', [[0, 2.5], [0, 6]]);
    cast(game, 0.6);
    const { z } = game.player;
    const events = run(game, 1, { move: { x: 0, z: 1 } });
    assert.ok(Math.abs(game.player.z - z - PLAYER.speed * 1.8) < 0.5, `${game.player.z - z}`);
    assert.equal(died(events), 2);
    game.hurt(20);
    assert.equal(game.player.hp, 100);
    run(game, 6);
    game.hurt(20);
    assert.equal(game.player.hp, 80);
  });
});

test('大招打倒的也算在過關的數量裡', () => {
  const game = playing('setsuna', [[0, 2]]);
  cast(game, 1);
  assert.equal(game.progress.done, 1);
});

test('不論幀率，結果相同', () => {
  const spots = [[0, 2], [1, 3], [-2, 2], [3, 5]];
  for (const id of CHARACTER_IDS) {
    const results = [1 / 120, 1 / 20].map((dt) => {
      const game = playing(id, spots);
      game.charge = CHARGE.full;
      let killed = 0;
      for (let t = 0; t < 9; t += dt) killed += died(game.step(dt, input({ aim: 0, power: t === 0 })));
      return killed;
    });
    assert.ok(Math.abs(results[0] - results[1]) <= 1, `${id}：${results}`);
  }
});
