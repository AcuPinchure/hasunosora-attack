import { test } from 'node:test';
import assert from 'node:assert/strict';
import { MELEE, PLAYER, WEAPONS } from '../src/config.js';
import { splitFrame } from '../src/sim/player.js';
import { createArena } from '../src/sim/arena.js';
import { createAttacks } from '../src/sim/attack.js';
import { createWeapon } from '../src/sim/weapon.js';

const DEG = Math.PI / 180;
const FRAME = 1 / 60;
let next = 0;
const enemy = (x, z, hp = 100) => ({ id: next++, x, z, r: 0.3, hp });
const polar = (distance, degrees, hp) => enemy(Math.sin(degrees * DEG) * distance, Math.cos(degrees * DEG) * distance, hp);

// 只有武器與站著不動的敵人。步夢在原點、面向 +Z；球棒的擊退照規則移動敵人
function range(id, enemies, { x = 0, z = 0, aim = 0 } = {}) {
  const player = { x, z, vx: 0, vz: 0, aim, swing: null };
  const log = [];
  let time = 0;
  const weapon = createWeapon(id);
  const arena = createArena({ size: 30, blocks: [] });
  const attacks = createAttacks({
    id, arena, player,
    enemies: () => enemies,
    strike(target, blow) {
      target.hp = Math.max(0, target.hp - blow.damage);
      if (blow.knock) {
        target.x += Math.sin(blow.heading) * blow.knock;
        target.z += Math.cos(blow.heading) * blow.knock;
      }
      log.push({ type: 'struck', time, id: target.id, killed: target.hp === 0, ...blow });
    },
    emit: (type, details) => log.push({ type, time, ...details }),
  });
  return {
    player, log, attacks,
    run(seconds, over = {}, dt = FRAME) {
      for (let t = 0; t < seconds - 1e-9; t += dt) {
        let input = { presses: 0, held: false, auto: false, ...(typeof over === 'function' ? over(t) : over) };
        for (const part of splitFrame(dt)) {
          time += part;
          for (const action of weapon.step(part, input)) attacks.act(action);
          attacks.step(part);
          input = { ...input, presses: 0 };
        }
      }
      return this;
    },
    struck: () => log.filter(({ type }) => type === 'struck'),
  };
}
const first = (t) => ({ presses: t === 0 ? 1 : 0 });
const mash = { presses: 1, held: true };

test('TTK：從第一下命中到血量歸零', () => {
  for (const [id, distance, wanted] of [['pistol', 3, 1 / 3], ['shotgun', 2, 0], ['shotgun', 4, 1], ['smg', 3, 0.2], ['rifle', 3, 0.125], ['saber', 1, 0], ['bat', 0.9, 0.5]]) {
    const target = enemy(0, distance);
    const hits = range(id, [target]).run(2, mash).struck();
    const last = hits.find(({ killed }) => killed);
    assert.ok(last, `${id} 沒有打倒`);
    assert.ok(Math.abs(last.time - hits[0].time - wanted) <= FRAME + 1e-9, `${id} ${distance}：${last.time - hits[0].time}`);
  }
});

test('霰彈槍：45 度與 4.5 單位以內全中，不互相遮擋', () => {
  const inside = [polar(2, 0), polar(3, 0), polar(4.4, 22), polar(4.4, -22)];
  const outside = [polar(4, 23.5), polar(4, -23.5), polar(4.6, 0), polar(2, 180)];
  const shot = range('shotgun', [...inside, ...outside]).run(0.1, first);
  assert.deepEqual(shot.struck().map(({ id, damage }) => [id, damage]), inside.map(({ id }, i) => [id, i ? 50 : 100]));
  assert.equal(shot.log.filter(({ type }) => type === 'blast').length, 1);
  assert.equal(shot.attacks.bullets.length, 0);
});

test('子彈打死前面的，下一發飛向後面的', () => {
  const [front, back] = [enemy(0, 2, 50), enemy(0, 4)];
  const hits = range('rifle', [front, back]).run(0.6, first).struck();
  assert.deepEqual(hits.map(({ id }) => id), [front.id, back.id, back.id]);
});

for (const id of ['saber', 'bat']) {
  test(`${id}：範圍內全部命中，每一擊每人只受傷一次`, () => {
    const inside = [polar(0.65, 0, 999), polar(1.5, 55, 999), polar(1.5, -55, 999)];
    const outside = [polar(1.5, 85, 999), polar(2.3, 0, 999), polar(0.8, 180, 999)];
    const hits = range(id, [...inside, ...outside]).run(0.45, first).struck();
    assert.deepEqual(hits.map((hit) => hit.id).sort(), inside.map((target) => target.id).sort());
    const { hitAt } = WEAPONS[id].swings[0];
    assert.ok(hitAt <= (id === 'saber' ? 0.1 : 0.13) && hits.every(({ time }) => Math.abs(time - hitAt) <= FRAME));
  });

  for (const dt of [1 / 60, 1 / 10])
    test(`${id}：一格 ${dt.toFixed(3)} 秒時，第三擊前衝 1.5 單位，路上的全部命中一次`, () => {
      const path = [enemy(0.4, 2.2, 9999), enemy(-0.4, 3, 9999), enemy(0, 4.1, 9999)];
      const swing = range(id, path);
      swing.run(1.0, mash, dt);
      const before = swing.struck().length;
      swing.run(0.5, mash, dt);
      assert.ok(Math.abs(swing.player.z - 2.7) < 1e-6 && Math.abs(swing.player.x) < 1e-9, `${swing.player.z}`);
      const finisher = swing.struck().slice(before).filter(({ step }) => step === 3);
      assert.equal(finisher.length, 3);
      assert.equal(new Set(finisher.map((hit) => hit.id)).size, 3);
    });

  test(`${id}：前兩擊各往前踏 0.6 單位，都比第三擊短，不受幀率影響`, () => {
    for (const dt of [1 / 60, 1 / 10]) {
      const swing = range(id, []);
      swing.run(0.5, mash, dt);
      assert.ok(Math.abs(swing.player.z - 0.6) < 1e-6, `${swing.player.z}`);
      swing.run(0.5, mash, dt);
      assert.ok(Math.abs(swing.player.z - 1.2) < 1e-6);
      swing.run(0.5, mash, dt);
      assert.ok(Math.abs(swing.player.z - 2.7) < 1e-6);
    }
  });

  test(`${id}：前衝撞牆時停在場內`, () => {
    const swing = range(id, [], { z: 14.3 }).run(1.6, mash);
    assert.ok(Math.abs(swing.player.z - (15 - PLAYER.radius)) < 1e-9);
  });
}

test('光劍第三擊打得到背後，球棒第三擊打不到', () => {
  const behind = (id) => {
    const swing = range(id, [enemy(0, 0, 9999)]).run(1.4, mash);
    return swing.struck().filter(({ step }) => step === 3).length;
  };
  assert.equal(behind('saber'), 1);
  assert.equal(behind('bat'), 0);
});

test('球棒：打退 0.8 之後，第二擊仍打得到；第三擊打死並打飛', () => {
  const edge = enemy(0, 1.25);
  const hits = range('bat', [edge]).run(0.9, mash).struck();
  assert.deepEqual(hits.map(({ damage, knock }) => [damage, knock]), [[50, 0.8], [50, 0.8]]);
  const fresh = enemy(0, 4);
  const [last] = range('bat', [fresh]).run(1.5, mash).struck();
  assert.ok(last.damage === 100 && last.launch > 0 && last.killed);
});

test('光劍沒有擊退', () => {
  const [hit] = range('saber', [enemy(0, 1)]).run(0.2, first).struck();
  assert.ok(!hit.knock && !hit.launch);
});

test('揮擊的進度：立刻開始，方向固定，結束後清掉', () => {
  const swing = range('saber', [], { aim: 1 }).run(FRAME, first);
  assert.deepEqual([swing.player.swing.step, swing.player.swing.heading], [1, 1]);
  assert.ok(swing.player.swing.time > 0);
  assert.equal(swing.attacks.locked, true);
  swing.run(MELEE.lock);
  assert.equal(swing.attacks.locked, false);
  swing.run(0.3);
  assert.equal(swing.player.swing, null);
});

test('cancel 後不再命中，也不再前衝；子彈繼續飛', () => {
  const swing = range('bat', [enemy(0, 1)]).run(FRAME, first);
  swing.attacks.cancel();
  swing.run(0.5);
  assert.equal(swing.struck().length, 0);
  assert.equal(swing.player.swing, null);
});
