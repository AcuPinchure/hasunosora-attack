import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ACTS, MELEE, PLAYER, WEAPONS } from '../src/config.js';
import { wrap } from '../src/math.js';
import { sweep } from '../src/sim/attack.js';
import { createGame } from '../src/sim/game.js';

const FRAME = 1 / 60;
const STILL = { x: 0, z: 0 };
const input = (over = {}) => ({ move: STILL, aim: null, presses: 0, held: false, auto: false, ...over });
const headingTo = (from, to) => Math.atan2(to.x - from.x, to.z - from.z);

// 已經可以操作的遊戲
function playing(options) {
  const game = createGame(options);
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
const shootAt = (game, i, seconds = 0.8) => run(game, seconds, () => ({ aim: headingTo(game.player, game.targets[i]), auto: true }));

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

test('貼身的靶子也打得到', () => {
  const game = playing();
  const target = game.targets[0];
  Object.assign(game.player, { x: target.x - target.r - PLAYER.radius - 0.01, z: target.z });
  assert.equal(count(game.step(FRAME, input({ presses: 1, aim: Math.PI / 2 })), 'hit'), 1);
});

test('幀率很低時子彈也不會穿過靶子', () => {
  for (const dt of [1 / 5, 1 / 10, 1 / 30]) {
    const game = playing();
    const aim = headingTo(game.player, game.targets[2]);
    const events = [...game.step(dt, input({ presses: 1, aim })), ...run(game, 2, { aim }, dt)];
    assert.equal(count(events, 'hit'), 1, `dt=${dt}`);
    assert.equal(count(events, 'wall'), 0);
  }
});

test('子彈只打中第一個碰到的靶子', () => {
  const game = playing();
  Object.assign(game.targets[1], { x: 0, z: 3 });
  Object.assign(game.targets[2], { x: 0, z: 5 });
  const events = [...game.step(FRAME, input({ presses: 1, aim: 0 })), ...run(game, 1, { aim: 0 })];
  assert.deepEqual(events.filter(({ type }) => type === 'hit').map(({ enemy }) => enemy), [1]);
});

test('沒打中時飛到牆才消失', () => {
  const game = playing();
  const events = [...game.step(FRAME, input({ presses: 1, aim: 0 })), ...run(game, 1, { aim: 0 })];
  const wall = events.find(({ type }) => type === 'wall');
  assert.ok(Math.abs(wall.z - 15) < 1e-6);
  assert.equal(game.bullets.length, 0);
});

test('三發擊倒，倒下時子彈穿過、角色仍被擋住，2 秒後恢復', () => {
  const game = playing();
  const events = shootAt(game, 0);
  assert.equal(count(events, 'hit'), 3);
  assert.equal(count(events, 'targetDown'), 1);
  const target = game.targets[0];
  assert.equal(target.state, 'down');
  assert.equal(count(shootAt(game, 0, 0.5), 'hit'), 0);

  Object.assign(game.player, { x: target.x - 2, z: target.z });
  run(game, 0.6, { move: { x: 1, z: 0 }, aim: 0 });
  assert.ok(Math.hypot(game.player.x - target.x, game.player.z - target.z) >= target.r + PLAYER.radius - 1e-6);

  assert.equal(count(run(game, 2, { aim: 0 }), 'targetUp'), 1);
  assert.deepEqual([target.state, target.hp, target.done], ['up', 100, true]);
});

test('四個靶子都倒過一次才過關，只發出一次', () => {
  const game = playing();
  const events = [];
  for (const i of [0, 0, 1, 2]) events.push(...shootAt(game, i), ...run(game, 2.2, { aim: 0 }));
  assert.deepEqual(game.progress, { done: 3, total: 4 });
  assert.equal(count(events, 'clear'), 0);

  const last = shootAt(game, 3);
  assert.equal(count(last, 'clear'), 1);
  assert.equal(game.cleared, true);
  assert.equal(game.player.state, 'cheer');
  assert.equal(count(run(game, ACTS.cheer + 1), 'clearShown'), 1);

  game.resume();
  assert.equal(game.player.state, 'active');
  const more = [...shootAt(game, 1), ...shootAt(game, 2)];
  assert.ok(count(more, 'targetDown') >= 1);
  assert.equal(count(more, 'clear'), 0);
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

test('倒下之後，還在飛的子彈打倒最後一個靶子也不算過關', () => {
  const game = playing();
  for (const i of [1, 2, 3]) game.targets[i].done = true;
  game.targets[0].hp = 1;
  game.step(FRAME, input({ presses: 1, aim: headingTo(game.player, game.targets[0]) }));
  game.knockOut();
  const events = run(game, 1);
  assert.equal(count(events, 'targetDown'), 1);
  assert.equal(count(events, 'clear'), 0);
  assert.equal(game.player.state, 'down');
});
