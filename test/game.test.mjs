import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, MELEE, PLAYER, WAVE, WEAPONS, ZOMBIE } from '../src/config.js';
import { wrap } from '../src/math.js';
import { sweep } from '../src/sim/attack.js';
import { createGame } from '../src/sim/game.js';
import { seeded } from './seeded.mjs';

const FRAME = 1 / 60;
const STILL = { x: 0, z: 0 };
const input = (over = {}) => ({ move: STILL, aim: null, presses: 0, held: false, auto: false, ...over });
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// 在指定的位置放殭屍；沒有指定就一隻也沒有
const placed = (spots = []) => ({ step: () => spots.splice(0).map(([x, z]) => ({ x, z })), restart() {} });
// 已經可以操作的遊戲
function playing({ spots, wave = placed(spots), ...options } = {}) {
  const game = createGame({ random: seeded(1), wave, ...options });
  for (let t = 0; t < ACTS.spawn + 0.1; t += FRAME) game.step(FRAME, input());
  assert.equal(game.player.state, 'active');
  return game;
}
function run(game, seconds, over = {}, dt = FRAME) {
  const events = [];
  for (let t = 0; t < seconds - 1e-9; t += dt) events.push(...game.step(dt, input(typeof over === 'function' ? over(t) : over)));
  return events;
}
const count = (events, type) => events.filter((event) => event.type === type).length;

test('sweep：線段最先碰到圓的位置', () => {
  const circle = { x: 0, z: 5, r: 1 };
  assert.ok(Math.abs(sweep({ x: 0, z: 0 }, { x: 0, z: 10 }, circle) - 0.4) < 1e-9);
  assert.equal(sweep({ x: 0, z: 0 }, { x: 0, z: 3 }, circle), null);
  assert.equal(sweep({ x: 2, z: 0 }, { x: 2, z: 10 }, circle), null);
  assert.equal(sweep({ x: 0, z: 10 }, { x: 0, z: 20 }, circle), null); // 往反方向離開
  assert.equal(sweep({ x: 0, z: 4.5 }, { x: 0, z: 9 }, circle), 0);
});

test('出場結束才能操作，期間按的不會留到之後', () => {
  const game = createGame();
  const early = run(game, ACTS.spawn - 0.05, { presses: 1, move: { x: 1, z: 0 } });
  assert.equal(count(early, 'shot'), 0);
  assert.equal(game.player.x, 0);
  const after = run(game, 0.5);
  assert.equal(count(after, 'ready'), 1);
  assert.equal(count(after, 'shot'), 0);
});

test('一格的時間是 0 時按下的射擊不會遺失', () => {
  const game = playing();
  assert.deepEqual(game.step(0, input({ presses: 1, aim: 0 })), []);
  assert.equal(count(game.step(FRAME, input({ aim: 0 })), 'shot'), 1);
});

test('按下的同一格就射擊，朝瞄準的方向', () => {
  const game = playing();
  const events = game.step(FRAME, input({ presses: 1, aim: 1 }));
  assert.equal(count(events, 'shot'), 1);
  assert.equal(game.bullets.length, 1);
  assert.equal(game.bullets[0].heading, 1);
  assert.ok(Math.abs(headingTo(game.player, game.bullets[0]) - 1) < 1e-9);
});

test('貼身的殭屍也打得到', () => {
  const game = playing({ spots: [[0, 0.65]] });
  assert.equal(count(game.step(FRAME, input({ presses: 1, aim: 0 })), 'hit'), 1);
});

test('幀率很低時子彈也不會穿過殭屍', () => {
  for (const dt of [1 / 5, 1 / 10, 1 / 30]) {
    const game = playing({ spots: [[0, 6]] });
    const events = [...game.step(dt, input({ presses: 1, aim: 0 })), ...run(game, 1, { aim: 0 }, dt)];
    assert.equal(count(events, 'hit'), 1, `dt=${dt}`);
    assert.equal(count(events, 'wall'), 0);
  }
});

test('子彈只打中第一隻碰到的，倒下的不擋子彈', () => {
  const game = playing({ spots: [[0, 4], [0, 6]] });
  const [near, far] = game.zombies;
  const shoot = () => [...game.step(FRAME, input({ presses: 1, aim: 0 })), ...run(game, 0.3, { aim: 0 })].filter(({ type }) => type === 'hit').map(({ enemy }) => enemy);
  assert.deepEqual([shoot(), shoot(), shoot(), shoot()].flat(), [near.id, near.id, near.id, far.id]);
});

test('沒打中時飛到牆才消失', () => {
  const game = playing();
  const events = [...game.step(FRAME, input({ presses: 1, aim: 0 })), ...run(game, 1, { aim: 0 })];
  const wall = events.find(({ type }) => type === 'wall');
  assert.ok(Math.abs(wall.z - 15) < 1e-6);
  assert.equal(game.bullets.length, 0);
});

// 站著不動，見一隻打一隻；不受傷
function clearAll(game, goal, seconds = 200) {
  const events = [];
  for (let t = 0; t < seconds && game.progress.done < goal; t += FRAME) {
    game.player.hp = PLAYER.hp;
    const near = game.zombies.filter(({ hp }) => hp > 0).sort((a, b) => Math.hypot(a.x - game.player.x, a.z - game.player.z) - Math.hypot(b.x - game.player.x, b.z - game.player.z))[0];
    events.push(...game.step(FRAME, input({ aim: near ? headingTo(game.player, near) : 0, held: true, auto: true })));
  }
  return events;
}

test('開場 6 隻，之後由場邊補，同時最多 12 隻，倒地的不算', () => {
  const game = createGame({ random: seeded(2) });
  game.step(FRAME, input());
  assert.equal(game.zombies.length, WAVE.first);
  const alive = () => game.zombies.filter(({ hp }) => hp > 0).length;
  for (let t = 0; t < 12; t += FRAME) {
    game.player.hp = PLAYER.hp;
    game.step(FRAME, input());
    assert.ok(alive() <= WAVE.most);
  }
  assert.equal(alive(), WAVE.most);
});

test('第 30 隻倒下時過關一次，其餘同時化煙；慶祝時不受傷', () => {
  const game = createGame({ weapon: 'rifle', random: seeded(4) });
  const events = clearAll(game, WAVE.goal);
  assert.deepEqual(game.progress, { done: 30, total: 30 });
  assert.equal(count(events, 'die'), 30);
  assert.equal(count(events, 'clear'), 1);
  assert.equal(game.cleared, true);
  assert.equal(game.player.state, 'cheer');
  assert.ok(game.zombies.every(({ hp }) => hp === 0));
  const { hp } = game.player;
  const after = run(game, ACTS.cheer + 1);
  assert.equal(count(after, 'clearShown'), 1);
  assert.equal(game.player.hp, hp);
  assert.equal(game.zombies.length, 0);
});

test('留下來練習：血量補滿，殭屍持續出現，不再過關', () => {
  const game = createGame({ weapon: 'rifle', random: seeded(4) });
  clearAll(game, WAVE.goal);
  run(game, ACTS.cheer + 0.5);
  game.player.hp = 10;
  game.resume();
  assert.deepEqual([game.player.state, game.player.hp], ['active', PLAYER.hp]);
  const events = [];
  for (let i = 0; i < 40; i++) events.push(...clearAll(game, 31, 1));
  assert.ok(count(events, 'die') > 3);
  assert.equal(count(events, 'clear'), 0);
  assert.deepEqual(game.progress, { done: 30, total: 30 });
});

test('殭屍打中扣 10，並回報從哪個方向來', () => {
  const game = playing({ spots: [[0.75, 0]] });
  const events = run(game, ZOMBIE.windup + 0.1, { aim: 0 });
  assert.equal(game.player.hp, PLAYER.hp - ZOMBIE.damage);
  const [hurt] = events.filter(({ type }) => type === 'hurt');
  assert.ok(Math.abs(wrap(hurt.from - Math.PI / 2)) < 0.1);
});

test('12 隻圍住時：受傷至少相隔 0.4 秒，滿血撐 ≥ 3.6 秒；測試按鈕不受限制', () => {
  const spots = Array.from({ length: 12 }, (_, i) => [Math.sin(i) * (i < 7 ? 0.8 : 1.5), Math.cos(i) * (i < 7 ? 0.8 : 1.5)]);
  const game = playing({ spots });
  const hurts = [];
  let time = 0;
  for (; game.player.state === 'active' && time < 30; time += FRAME) if (game.step(FRAME, input()).some(({ type }) => type === 'hurt')) hurts.push(time);
  assert.equal(game.player.state, 'down');
  assert.equal(hurts.length, 10);
  for (let i = 1; i < hurts.length; i++) assert.ok(hurts[i] - hurts[i - 1] >= PLAYER.mercy - 1e-6);
  assert.ok(hurts.at(-1) - hurts[0] >= 3.6 - 1e-6);
});

test('步夢倒下後殭屍停在原地，不再補', () => {
  const game = createGame({ random: seeded(3) });
  run(game, 3);
  game.knockOut();
  game.step(FRAME, input());
  const before = game.zombies.map(({ id, x, z }) => [id, x, z]);
  run(game, 2);
  assert.deepEqual(game.zombies.map(({ id, x, z }) => [id, x, z]), before);
  assert.ok(game.zombies.every(({ state }) => state === 'idle'));
});

test('受傷五次就倒下；倒下後不能動也不能射擊', () => {
  const game = playing();
  for (let i = 1; i <= 4; i++) {
    game.hurt();
    assert.equal(game.player.hp, 100 - 20 * i);
  }
  assert.deepEqual(game.step(FRAME, input()).map(({ type }) => type), ['hurt', 'hurt', 'hurt', 'hurt']);
  game.hurt();
  assert.equal(game.player.hp, 0);
  const { x, z } = game.player;
  const events = run(game, ACTS.down + 1, { presses: 1, auto: true, aim: 1, move: { x: 1, z: 0 } });
  assert.deepEqual(events.map(({ type }) => type), ['hurt', 'down', 'downShown']);
  assert.deepEqual([game.player.x, game.player.z], [x, z]);
  game.hurt();
  assert.deepEqual(game.step(FRAME, input()), []);
});

test('knockOut 直接倒下', () => {
  const game = playing();
  game.knockOut();
  assert.equal(game.player.hp, 0);
  assert.equal(game.player.state, 'down');
});

test('沒有瞄準時面向跟著移動，射擊後先保持 0.5 秒', () => {
  const game = playing();
  run(game, 0.3, { aim: 0 });
  const right = { move: { x: 1, z: 0 } };
  run(game, 0.45, right);
  assert.equal(game.player.aim, 0);
  run(game, 0.3, right);
  assert.ok(Math.abs(wrap(game.player.aim - Math.PI / 2)) < 1e-6);

  game.step(FRAME, input({ presses: 1 })); // 輕點：朝目前的面向
  assert.equal(game.bullets.at(-1).heading, game.player.aim);
  const down = { move: { x: 0, z: 1 } };
  run(game, 0.4, down);
  assert.ok(Math.abs(wrap(game.player.aim - Math.PI / 2)) < 1e-6);
  run(game, 1, down);
  assert.ok(Math.abs(game.player.aim) < 1e-6);
  run(game, 1); // 停下時維持最後的面向
  assert.ok(Math.abs(game.player.aim) < 1e-6);
});

test('近戰前兩擊的 0.35 秒內站定、面向不變，之後可以走', () => {
  const game = playing({ weapon: 'saber' });
  const go = { move: { x: 1, z: 0 }, aim: 0 };
  run(game, 0.3, go);
  assert.equal(count(game.step(FRAME, input({ ...go, presses: 1 })), 'swing'), 1);
  const { x } = game.player;
  run(game, MELEE.lock - 3 * FRAME, { ...go, aim: 2 });
  assert.deepEqual([game.player.x, game.player.aim], [x, 0]);
  run(game, 0.15, { ...go, aim: 2 });
  assert.ok(game.player.x > x + 0.1);
  assert.equal(game.player.aim, 2);
});

test('揮擊途中受傷不中斷，倒下就取消', () => {
  const game = playing({ weapon: 'bat' });
  game.step(FRAME, input({ presses: 1, aim: 0 }));
  game.hurt();
  assert.equal(game.player.swing.step, 1);
  game.knockOut();
  assert.equal(game.player.swing, null);
});

test('衝鋒槍按住連射；過熱與冷卻完各通知一次', () => {
  const game = playing({ weapon: 'smg' });
  const events = run(game, 5.5, { held: true, aim: 0.3 });
  assert.ok(count(events, 'shot') > 25);
  assert.deepEqual([count(events, 'overheat'), count(events, 'cooled')], [1, 1]);
  assert.ok(game.status.heat > 0);
});

test('每種武器都能用 createGame 開始', () => {
  for (const weapon of Object.keys(WEAPONS)) {
    const game = playing({ weapon });
    assert.equal(game.weapon, weapon);
    assert.ok(run(game, 0.2, { presses: 1, aim: 0 }).some(({ type }) => type === 'shot' || type === 'swing'));
  }
});

test('暫停時清掉排隊中的一發', () => {
  const game = playing();
  game.step(FRAME, input({ presses: 2, aim: 0 }));
  game.holdFire();
  assert.equal(count(run(game, 0.5), 'shot'), 0);
});

test('倒下之後才打死的不算過關', () => {
  const game = playing({ spots: [[0, 8]] });
  game.zombies[0].hp = 1;
  game.step(FRAME, input({ presses: 1, aim: 0 }));
  game.knockOut();
  const events = run(game, 1);
  assert.equal(count(events, 'die'), 1);
  assert.equal(count(events, 'clear'), 0);
  assert.equal(game.progress.done, 0);
  assert.equal(game.player.state, 'down');
});
