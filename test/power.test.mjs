// 大招的規則：集氣、發動與 12 招各自的效果。
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, BUBBLE, CHARACTER_IDS, CHARGE, COLORS, PLAYER, POWERS, WEAPONS, WEAPON_IDS, ZOMBIE } from '../src/config.js';
import { createGame } from '../src/sim/game.js';
import { seeded } from './seeded.mjs';

const FRAME = 1 / 60;
const STILL = { x: 0, z: 0 };
const input = (over = {}) => ({ move: STILL, aim: null, presses: 0, auto: false, power: false, ...over });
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

  test('步夢：光束只有 0.5 秒。期間走進來的也會被打倒，之後的不會', () => {
    const game = playing('ayumu', [[3.4, 4], [-3.4, 4]]);
    cast(game, 0.5);
    game.zombies[0].x = 2;
    assert.equal(died(run(game, 0.15)), 1);
    run(game, 0.1);
    game.zombies.find(({ hp }) => hp > 0).x = -2;
    assert.equal(died(run(game, 1)), 0);
  });

  test('雪菜：半徑 4 之內全部倒下，近的先倒', () => {
    const game = playing('setsuna', [[0, 1.5], [-3.6, 0], [0, -4.8]]);
    const events = cast(game, 1);
    assert.equal(died(events), 2);
    assert.deepEqual(hpOf(game), [0, 0, 100]);
  });

  test('愛：8 顆愛心沿著瞄準的方向直飛，碰到殭屍就爆炸，波及半徑 3 內的', () => {
    const game = playing('ai', [[0, 5], [2.4, 6], [6, 0]]);
    const events = cast(game, 4);
    const hearts = events.filter(({ type }) => type === 'heart');
    assert.equal(hearts.length, 8);
    assert.ok(hearts.every(({ x }) => Math.abs(x) < 0.01), '不會轉彎');
    assert.ok(hearts[0].z < 5 && hearts.at(-1).z > 14, '沒有碰到殭屍的飛到牆邊才爆');
    assert.equal(died(events), 2);
    assert.equal(game.power, null);
  });

  test('愛：射出的途中可以改變瞄準的方向', () => {
    const game = playing('ai', [[5, 0]]);
    cast(game, 0.6);
    assert.equal(died(run(game, 1.5, { aim: Math.PI / 2 })), 1);
  });

  test('愛：愛心射完之前任何武器都不能攻擊，射完就可以；按著或連點都一樣', () => {
    const { from, hearts, every } = POWERS.ai;
    const last = from + (hearts - 1) * every;
    for (const weapon of WEAPON_IDS)
      for (const attack of [{ auto: true }, { presses: 1 }]) {
        const game = playing('ai', [], { weapon });
        const during = cast(game, last - 0.05, 0, attack);
        assert.ok(!['shot', 'swing'].some((type) => types(during).has(type)), weapon);
        assert.equal(game.power.busy, true);
        const after = run(game, 0.3, { aim: 0, ...attack });
        assert.ok(['shot', 'swing'].some((type) => types(after).has(type)), weapon);
      }
  });

  test('愛：場上沒有殭屍時愛心自己爆開並結束', () => {
    const game = playing('ai');
    cast(game, 7);
    assert.equal(game.power, null);
  });

  test('霞：往前跳 4，落點半徑 3 內倒下；6 以內受 80 傷害、大幅擊退並暈 2 秒', () => {
    const game = playing('kasumi', [[0, 6], [0, 9.8], [0, 1.5], [0, 11.8]]);
    const landed = [];
    game.charge = CHARGE.full;
    for (let t = 0; t < 1.1; t += FRAME) {
      const before = game.zombies.map(({ z }) => z);
      if (game.step(FRAME, input({ aim: 0, power: t === 0 })).some(({ type }) => type === 'release')) landed.push(...before);
    }
    assert.ok(Math.abs(game.player.z - 4) < 0.05, `${game.player.z}`);
    const alive = game.zombies.filter(({ hp }) => hp > 0);
    assert.deepEqual(alive.map(({ hp }) => hp), [20, 100]);
    const [near, far] = alive;
    assert.ok(near.z - landed[1] > 2.4, `退了 ${near.z - landed[1]}`);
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

  test('璃奈：7 秒內雙手機槍各每秒 15 發，不過熱也不集氣；結束後換回原本的武器', () => {
    const game = playing('rina', [], { weapon: 'bat' });
    cast(game, POWERS.rina.from + 0.05);
    assert.equal(game.held, 'minigun');
    run(game, 0.3);
    const shots = run(game, 2, { aim: 0, auto: true }).filter(({ type }) => type === 'shot');
    for (const side of ['L', 'R']) assert.ok(Math.abs(shots.filter(({ hand }) => hand === side).length - 30) <= 1, `${side} ${shots.length}`);
    assert.equal(game.status.overheated, false);
    assert.equal(new Set(game.bullets.map(({ id }) => id)).size, game.bullets.length);
    assert.ok(game.bullets.length > 0);
    const rest = run(game, 7 - 2.3 - 0.05 - 0.1, { aim: 0, auto: true });
    assert.ok(!types(rest).has('powerEnd'));
    assert.ok(types(run(game, 0.3, { aim: 0, auto: true })).has('powerEnd'));
    assert.equal(game.held, 'bat');
    assert.equal(game.charge, 0);
  });

  test('攻擊的事件帶著用哪把武器：大招在同一格結束也不會認錯', () => {
    const rina = playing('rina', [], { weapon: 'saber' });
    cast(rina, 0.62);
    const shots = run(rina, 7, { aim: 0, auto: true }).filter(({ type }) => type === 'shot');
    assert.equal(rina.held, 'saber');
    assert.ok(shots.length > 100 && shots.every(({ weapon }) => weapon === 'minigun'));
    const mia = playing('mia', [[0, 1.2]], { weapon: 'pistol' });
    cast(mia, POWERS.mia.from + 0.05);
    const events = run(mia, 0.6, { aim: 0, auto: true });
    for (const type of ['swing', 'hit']) assert.equal(events.find((one) => one.type === type)?.weapon, 'bat', type);
  });

  test('璃奈：變身的 0.6 秒可以走動、不會受傷，在她走到的地方完成', () => {
    const game = playing('rina');
    const from = game.player.x;
    const events = cast(game, 0.5, 0, { move: { x: 1, z: 0 } });
    assert.ok(game.player.cast);
    assert.ok(game.player.x - from > 1, `${game.player.x - from}`);
    game.hurt(20);
    assert.equal(game.player.hp, PLAYER.hp);
    assert.ok(events.find(({ type }) => type === 'release').x - from > 0.6);
  });

  test('璃奈：每一發在 20 度的範圍內隨機散開', () => {
    const game = playing('rina', []);
    cast(game, 0.62);
    const headings = new Map();
    run(game, 3, () => (game.bullets.forEach(({ id, heading }) => headings.set(id, heading)), { aim: 0, auto: true }));
    const degrees = [...headings.values()].map((heading) => (heading * 180) / Math.PI);
    assert.ok(degrees.length > 60 && degrees.every((one) => Math.abs(one) <= 10 + 1e-9));
    assert.ok(Math.max(...degrees) > 7 && Math.min(...degrees) < -7);
  });

  test('璃奈：機槍一發 50，打中兩次就倒；邊走邊打，打倒的算數', () => {
    const game = playing('rina', [[0, 4]]);
    cast(game, 0.62);
    const [zombie] = game.zombies;
    const events = [];
    const hits = () => events.filter(({ type }) => type === 'hit').length;
    while (hits() < 1) events.push(...run(game, FRAME, { aim: 0, auto: true }));
    assert.equal(zombie.hp, 50);
    while (hits() < 2) events.push(...run(game, FRAME, { aim: 0, auto: true }));
    assert.equal(zombie.hp, 0);
    run(game, 0.5, { aim: 0, auto: true, move: { x: 1, z: 0 } });
    assert.ok(game.player.x > 0.5);
    assert.equal(game.progress.done, 1);
    assert.equal(game.charge, 0);
  });

  test('彼方：6 單位內永遠睡著，算活著的、不擋路；外面的照常過來', () => {
    const game = playing('kanata', [[0, 3], [5.8, 0], [0, 9]]);
    const events = cast(game, 0.8);
    const [near, , far] = game.zombies;
    const { x, z } = near;
    assert.deepEqual(game.zombies.map(({ hold }) => hold?.kind ?? null), ['sleep', 'sleep', null]);
    assert.equal(game.progress.done, 0);
    assert.equal(died(events), 0);
    assert.equal(game.power, null);
    game.player.safe = true;
    run(game, 20);
    assert.equal(near.hold.kind, 'sleep');
    Object.assign(far, { x: 14, z: -14 });
    game.player.x = game.player.z = 0;
    run(game, 1.5, { move: { x: 0, z: 1 } });
    assert.ok(game.player.z > 4, `${game.player.z}`);
    assert.ok(Math.hypot(near.x - x, near.z - z) < 1e-9, '不會被推開');
  });

  test('彼方：子彈碰到泡泡的邊緣就算打中，不會醒，打倒時泡泡破掉；醒著的仍以身體判定', () => {
    const side = BUBBLE - 0.08; // 身體碰不到、泡泡碰得到
    assert.ok(side > ZOMBIE.radius);
    const awake = playing('ayumu', [[side, 5]], { weapon: 'rifle' });
    Object.assign(awake.zombies[0], { hold: { kind: 'dizzy', left: 9 } });
    assert.ok(!types(run(awake, 1, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }))).has('hit'));

    const game = playing('kanata', [[side, 5], [side, 5.9]], { weapon: 'pistol' });
    cast(game, 0.8);
    const [near, behind] = game.zombies;
    const shot = run(game, 0.6, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }));
    assert.ok(types(shot).has('hit'));
    assert.deepEqual([near.hp, behind.hp, near.hold.kind], [66, 100, 'sleep']);
    const rest = run(game, 0.8, { aim: 0, auto: true });
    assert.equal(died(rest), 1);
    assert.equal(rest.filter(({ type }) => type === 'pop').length, 1);
    assert.equal(game.progress.done, 1);
    assert.ok(game.charge > 0);
  });

  test('彼方：霰彈槍與近戰也打得到泡泡的邊緣', () => {
    for (const [weapon, reach] of [['shotgun', WEAPONS.shotgun.bands.at(-1)[0]], ['bat', WEAPONS.bat.swings[0].reach]]) {
      const game = playing('kanata', [[0, reach + 0.3]], { weapon });
      cast(game, 0.8);
      assert.ok(types(run(game, 0.5, (t) => ({ aim: 0, presses: t === 0 ? 1 : 0 }))).has('hit'), weapon);
    }
  });

  test('彼方：睡著的佔場上的名額，多放幾次可以讓全部睡著', () => {
    const asked = [];
    let queue = Array.from({ length: 40 }, (_, i) => ({ x: Math.sin(i) * 4, z: Math.cos(i) * 4 }));
    const game = createGame({ character: 'kanata', random: seeded(1), wave: { step: (dt, { alive }) => (asked.push(alive), queue.splice(0)), restart() {} } });
    run(game, ACTS.spawn + 0.5);
    cast(game, 0.8);
    queue = Array.from({ length: 40 }, (_, i) => ({ x: Math.sin(i) * 4, z: Math.cos(i) * 4 }));
    run(game, 0.5);
    cast(game, 0.8);
    assert.equal(asked.at(-1), 80);
    assert.ok(game.zombies.length === 80 && game.zombies.every(({ hold }) => hold?.kind === 'sleep'));
    assert.equal(game.progress.done, 0);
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

  test('果林：分身引開所有殭屍 5 秒，圍上來的打不到本人，最後炸倒 3 單位內的', () => {
    const game = playing('karin', [[0, 5], [-3.5, -3.5], [1, -1]], { weapon: 'pistol' });
    cast(game, 0.5);
    const { decoy } = game.power;
    assert.ok(Math.abs(Math.hypot(decoy.x, decoy.z) - POWERS.karin.ahead) < 1e-6 && decoy.z > 0);
    const events = run(game, 4.7, { move: { x: 0, z: -1 } }); // 走到遠處
    assert.equal(game.player.hp, 100);
    assert.ok(!types(events).has('hurt'));
    assert.equal(died(events), 0);
    for (const zombie of game.zombies) assert.ok(Math.hypot(zombie.x - decoy.x, zombie.z - decoy.z) < 1.5, JSON.stringify(zombie));
    const last = run(game, 0.5);
    assert.ok(types(last).has('burst'));
    assert.equal(died(last), 3);
    assert.equal(game.power, null);
  });

  test('果林：分身附近以外的不受爆炸影響，之後改回追本人；分身不會放到牆外', () => {
    const game = playing('karin', [[0, 5]]);
    Object.assign(game.player, { z: 14, x: 0 });
    cast(game, 0.5);
    assert.ok(game.power.decoy.z <= 15);
    const [zombie] = game.zombies;
    run(game, 4.6);
    Object.assign(zombie, { x: 0, z: 5 });
    Object.assign(game.player, { x: 0, z: 0 });
    run(game, 0.6);
    assert.equal(zombie.hp, 100);
    const before = zombie.z;
    run(game, 0.5);
    assert.ok(zombie.z < before);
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

  test('栞子：起舞時可以走動，吸進來的跟著走；不會受傷，也不能攻擊', () => {
    const game = playing('shioriko', [[0, 4], [9, 0]]);
    const events = cast(game, 2.4, 0, { move: { x: 1, z: 0 }, auto: true });
    assert.ok(game.player.x > 5, `${game.player.x}`);
    assert.equal(died(events), 2, '一開始吸不到的，走過去就吸得到');
    const { x } = events.find(({ type }) => type === 'release');
    assert.ok(Math.abs(x - game.player.x) < 1, '在走到的地方爆開');
    assert.ok(!types(events).has('shot') && game.player.hp === 100);
    run(game, 0.2);
    assert.equal(game.player.ghost, false);
  });

  const click = (at) => (t) => ({ aim: 0, presses: Math.abs(t - at) < FRAME / 2 ? 1 : 0 });
  for (const weapon of ['pistol', 'saber', 'bat'])
    test(`米雅：不管原本拿 ${weapon}，5 秒內改用巨大球棒；按一下揮一次，範圍內全部打飛`, () => {
      const game = playing('mia', [[0, 2.6], [2.4, 0.8], [0, -2.6], [0, 7]], { weapon });
      cast(game, 0.7);
      assert.equal(game.held, 'bat');
      assert.equal(died(run(game, 0.3, { aim: 0 })), 0, '不會自己揮');
      const events = run(game, 0.5, click(0));
      assert.equal(events.filter(({ type }) => type === 'swing').length, 1);
      assert.ok(!types(events).has('shot'));
      const dead = events.filter(({ type }) => type === 'die');
      assert.equal(dead.length, 2);
      assert.ok(dead.every(({ launched }) => launched));
      assert.equal(game.zombies.filter(({ hp }) => hp === 100).length, 2);
      run(game, 5.5);
      assert.deepEqual([game.power, game.held, game.player.swing], [null, weapon, null]);
      assert.equal(run(game, 0.2, click(0)).filter(({ type }) => type === (weapon === 'pistol' ? 'shot' : 'swing')).length, 1);
    });

  test('米雅：連點時每秒揮 1 次，沒有連段；最後一擊會揮完', () => {
    const game = playing('mia');
    cast(game, 0.65);
    const events = run(game, 5.3, (t) => ({ aim: 0, presses: Math.round(t / FRAME) % 6 === 0 ? 1 : 0 }));
    const swings = events.filter(({ type }) => type === 'swing');
    assert.equal(swings.length, 5); // 5 秒，每秒一次
    assert.equal(new Set(swings.map(({ step }) => step)).size, 1);
    const late = playing('mia', [[0, 2.4]]);
    cast(late, 5.5);
    Object.assign(late.zombies[0], { x: late.player.x, z: late.player.z + 2.4 });
    assert.equal(died(run(late, 0.5, click(0))), 1);
  });

  for (const [name, input] of [['連點', { aim: 0, presses: 1 }], ['按住', { aim: 0, auto: true }]])
    test(`米雅：一直${name}也會準時結束，時間到之後不再揮`, () => {
      const game = playing('mia');
      const { from, seconds } = POWERS.mia;
      cast(game, from + 0.05);
      run(game, seconds - 0.1, input);
      assert.ok(game.power);
      run(game, 0.9, input); // 最後一擊最多再揮 0.8 秒
      assert.equal(game.power, null);
    });

  test('米雅：揮到一半倒下，球棒跟著收起來', () => {
    const game = playing('mia');
    cast(game, 0.8);
    run(game, 0.05, click(0));
    game.knockOut();
    assert.deepEqual([game.player.swing, game.held], [null, 'pistol']);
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
