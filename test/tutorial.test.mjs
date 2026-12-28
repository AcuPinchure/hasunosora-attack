import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CHARGE, WAVE } from '../src/config.js';
import { createGame } from '../src/sim/game.js';
import { createTutorial } from '../src/tutorial.js';

const FRAME = 1 / 60;
const IDLE = { move: { x: 0, z: 0 }, aim: 0, presses: 0, auto: false };
const run = (game, seconds, input = IDLE) => {
  const events = [];
  for (let i = 0; i < Math.round(seconds / FRAME); i++) events.push(...game.step(FRAME, input));
  return events;
};

test('教學中不出現殭屍也不會受傷；開始後以平常的方式出現', () => {
  const game = createGame({ training: true, character: 'rina' });
  assert.equal(run(game, 60).filter(({ type }) => type === 'appear').length, 0);
  game.hurt();
  assert.equal(game.player.hp, 100);
  game.charge = CHARGE.full;
  run(game, 1, { ...IDLE, power: true });
  assert.ok(game.power, '大招還在進行');
  game.charge = 300;
  game.player.hp = 40;
  game.begin();
  assert.deepEqual([game.training, game.power, game.charge, game.player.hp, game.player.cast], [false, null, 0, 100, null]);
  assert.equal(run(game, FRAME).filter(({ type }) => type === 'appear').length, WAVE.first);
  game.hurt();
  assert.equal(game.player.hp, 80);
});

// 連同規則一起推進；busy 為大招的動畫或施放中
function lesson(weapon = 'pistol') {
  const game = createGame({ training: true, weapon });
  run(game, 1);
  const tutorial = createTutorial({ weapon });
  const go = (seconds, more = {}) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      const events = game.step(FRAME, { ...IDLE, ...more });
      tutorial.update(FRAME, { player: game.player, events, busy: Boolean(game.player.cast) });
    }
  };
  return { game, tutorial, go };
}

test('移動：走滿 2 單位才算，達成後半秒才換到下一步', () => {
  const { tutorial, go } = lesson();
  assert.deepEqual([tutorial.step, tutorial.index, tutorial.count], ['move', 0, 7]);
  go(5);
  go(0.5, { move: { x: 1, z: 0 } }); // 約 1.4 單位
  tutorial.next(); // 要實際做到，不能按過去
  assert.deepEqual([tutorial.step, tutorial.met], ['move', false]);
  go(0.3, { move: { x: 0, z: 1 } });
  assert.deepEqual([tutorial.step, tutorial.met], ['move', true]);
  go(0.55);
  assert.deepEqual([tutorial.step, tutorial.met], ['aim', false]);
});

const toAim = (one) => {
  one.go(1.5, { move: { x: 1, z: 0 } });
  assert.equal(one.tutorial.step, 'aim');
};

test('瞄準與攻擊：轉 45 度與攻擊 3 次都要做到', () => {
  const one = lesson();
  toAim(one);
  one.go(2, { auto: true });
  assert.equal(one.tutorial.met, false, '沒有轉向');
  one.go(0.05, { aim: 0.5 });
  assert.equal(one.tutorial.met, false, '轉得不夠');
  one.go(0.05, { aim: 0 });
  assert.equal(one.tutorial.met, true, '來回也算');

  const other = lesson();
  toAim(other);
  other.go(1, { aim: 2 });
  assert.equal(other.tutorial.met, false, '沒有攻擊');
});

test('三連發算一次；近戰揮三下也算', () => {
  const rifle = lesson('rifle');
  toAim(rifle);
  rifle.go(0.05, { aim: 2 });
  rifle.go(0.5, { aim: 2, presses: 0, auto: true }); // 第一輪三發
  assert.equal(rifle.tutorial.met, false);
  rifle.go(1.6, { aim: 2, auto: true });
  assert.ok(rifle.tutorial.met || rifle.tutorial.step !== 'aim');
  const bat = lesson('bat');
  toAim(bat);
  bat.go(1.3, { aim: 2, auto: true });
  assert.ok(bat.tutorial.met || bat.tutorial.step !== 'aim');
});

test('說明的步驟按下一步；大招要真的放一次；最後一步結束', () => {
  const one = lesson();
  const { tutorial, game, go } = one;
  toAim(one);
  go(1.5, { aim: 2, auto: true });
  assert.equal(tutorial.step, 'health');
  go(5, { move: { x: 1, z: 0 }, aim: 1, auto: true });
  assert.equal(tutorial.step, 'health');
  tutorial.next();
  assert.equal(tutorial.step, 'power');
  tutorial.next();
  go(3);
  assert.equal(tutorial.step, 'power');
  game.charge = CHARGE.full;
  go(FRAME, { power: true });
  go(0.4);
  assert.equal(tutorial.met, false, '還在施放');
  go(1.2);
  assert.deepEqual([tutorial.step, tutorial.reading], ['effect', true]);
  tutorial.next();
  assert.equal(tutorial.step, 'weapon');
  tutorial.next();
  assert.deepEqual([tutorial.step, tutorial.index, tutorial.finished], ['pause', 6, false]);
  tutorial.next();
  assert.equal(tutorial.finished, true);
  tutorial.next();
  go(1);
  assert.equal(tutorial.finished, true);
});

test('教學中把槍打到過熱，正式開始時是冷的', () => {
  const game = createGame({ training: true, weapon: 'smg' });
  run(game, 1);
  run(game, 3.3, { ...IDLE, auto: true });
  assert.equal(game.status.overheated, true);
  game.begin();
  assert.deepEqual(game.status, { heat: 0, overheated: false, wait: 0 });
});
