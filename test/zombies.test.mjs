import { test } from 'node:test';
import assert from 'node:assert/strict';
import { ARENA, PLAYER, ZOMBIE } from '../src/config.js';
import { createArena } from '../src/sim/arena.js';
import { createPlayer, movePlayer } from '../src/sim/player.js';
import { createZombies } from '../src/sim/zombies.js';
import { seeded } from './seeded.mjs';

const FRAME = 1 / 60;
const STILL = { x: 0, z: 0 };
const MODELS = 10;
const gap = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const TOUCH = PLAYER.radius + ZOMBIE.radius;

function world(spots, at = { x: 0, z: 0 }) {
  const events = [];
  const arena = createArena(ARENA);
  const player = createPlayer({ ...at, heading: 0 });
  const zombies = createZombies({ arena, random: seeded(5), models: MODELS, emit: (type, details) => events.push({ type, ...details }) });
  spots.forEach(([x, z]) => zombies.add({ x, z }));
  const bites = [];
  let time = 0;
  const run = (seconds, { move = STILL, hunting = true, each } = {}) => {
    for (let t = 0; t < seconds - 1e-9; t += FRAME) {
      time += FRAME;
      movePlayer(player, move, FRAME, arena, zombies.list);
      zombies.step(FRAME, { player, hunting, bite: (zombie) => bites.push({ id: zombie.id, time }) });
      each?.(time);
    }
    return events.splice(0);
  };
  return { arena, player, zombies, bites, run, list: zombies.list };
}
const ring = (count, radius, from = 0, to = 2 * Math.PI) =>
  Array.from({ length: count }, (_, i) => [Math.sin(from + ((to - from) * i) / count) * radius, Math.cos(from + ((to - from) * i) / count) * radius]);
// 一次走一格，回傳這一格發生的事
const stepper = (spots) => {
  const { run, ...rest } = world(spots);
  return { ...rest, step: () => run(FRAME) };
};
const types = (events) => events.map(({ type }) => type);
const inside = ({ arena, player, list }) => {
  for (const { x, z, r = PLAYER.radius } of [player, ...list]) {
    assert.ok(Number.isFinite(x) && Number.isFinite(z));
    assert.ok(Math.abs(x) <= arena.half - r + 1e-9 && Math.abs(z) <= arena.half - r + 1e-9);
  }
};

test('一隻殭屍走到身邊，舉手 0.5 秒後打中，之後每 1.2 秒一次', () => {
  const { run, bites, list, player } = world([[0, 3]]);
  let raised = null;
  run(8, { each: (time) => (raised ??= list[0].state === 'attack' ? time : null) });
  assert.ok(gap(list[0], player) >= TOUCH - 0.01);
  assert.ok(raised > (3 - 0.9) / ZOMBIE.speed && raised < 3);
  assert.ok(Math.abs(bites[0].time - raised - ZOMBIE.windup) < 0.03);
  for (let i = 1; i < bites.length; i++) assert.ok(Math.abs(bites[i].time - bites[i - 1].time - ZOMBIE.interval) < 0.03);
  assert.ok(bites.length >= 4);
});

test('舉手時跑開就打不到', () => {
  const { run, bites, list } = world([[0, 0.75]]);
  run(ZOMBIE.appear + 0.1);
  assert.equal(list[0].state, 'attack');
  run(1, { move: { x: 0, z: -1 } });
  assert.equal(bites.length, 0);
});

test('手開始往下揮時才發出 swipe，揮下之前被打中就沒有', () => {
  const { step, list, zombies } = stepper([[0, 0.75]]);
  const raise = () => { while (list[0].state !== 'attack') step(); };
  raise();
  let at = null;
  while (list[0].state === 'attack') if (types(step()).includes('swipe')) { assert.equal(at, null, '只有一次'); at = list[0].stateTime; }
  assert.ok(Math.abs(at - ZOMBIE.swipe) <= FRAME, `${at}`);
  assert.ok(ZOMBIE.swipe < ZOMBIE.windup);
  raise();
  while (list[0].stateTime < ZOMBIE.swipe - 2 * FRAME) step();
  zombies.strike(list[0], { damage: 50 });
  for (let time = 0; time < ZOMBIE.stagger; time += FRAME) assert.ok(!types(step()).includes('swipe'));
});

test('舉手時繞到背後也打不到', () => {
  const { run, bites, list, player } = world([[0, 0.75]]);
  run(ZOMBIE.appear + 0.1);
  assert.equal(list[0].state, 'attack');
  Object.assign(player, { x: list[0].x, z: list[0].z + 0.7 });
  run(0.45);
  assert.equal(bites.length, 0);
});

test('中彈會中斷舉手並頓 0.15 秒', () => {
  const { run, bites, list, zombies } = world([[0, 0.75]]);
  run(ZOMBIE.appear + 0.4);
  assert.equal(list[0].state, 'attack');
  zombies.strike(list[0], { damage: 34, heading: 0 });
  assert.deepEqual([list[0].state, list[0].hp], ['stagger', 66]);
  run(0.12);
  assert.deepEqual([list[0].state, bites.length], ['stagger', 0]);
  run(0.05);
  assert.notEqual(list[0].state, 'stagger');
  run(0.4);
  assert.equal(bites.length, 0);
});

test('8 隻從同一側來，10 秒後分布的角度超過 180 度，彼此不重疊', () => {
  const { run, list, player } = world(ring(8, 5, -0.5, 0.5));
  run(10);
  const angles = list.map(({ x, z }) => Math.atan2(x - player.x, z - player.z)).sort((a, b) => a - b);
  const widest = Math.max(...angles.map((angle, i) => (i ? angle - angles[i - 1] : angle + 2 * Math.PI - angles.at(-1))));
  assert.ok(2 * Math.PI - widest > Math.PI, `只分布 ${((360 - (widest * 180) / Math.PI)).toFixed(0)} 度`);
  list.forEach((a, i) => list.slice(0, i).forEach((b) => assert.ok(gap(a, b) > 2 * ZOMBIE.radius - 0.03)));
  for (const zombie of list) assert.ok(gap(zombie, player) > TOUCH - 0.03);
});

test('12 隻圍住時一直往外走，3 秒內擠出包圍', () => {
  for (const angle of [0, 0.4, 2, 4]) {
    const it = world([...ring(6, 0.8), ...ring(6, 1.5, 0.3, 0.3 + 2 * Math.PI)]);
    it.run(1);
    let out = null;
    const start = { x: it.player.x, z: it.player.z };
    it.run(3, { move: { x: Math.sin(angle), z: Math.cos(angle) }, each: () => inside(it) });
    out = it.list.filter((zombie) => gap(zombie, it.player) < TOUCH + 0.1).length;
    assert.ok(gap(it.player, start) > 2.5, `方向 ${angle} 只走了 ${gap(it.player, start).toFixed(2)}`);
    assert.ok(out <= 3, `還有 ${out} 隻貼著`);
  }
});

test('在牆角被圍：步夢與殭屍都在場內，仍能擠出', () => {
  const corner = ARENA.size / 2 - PLAYER.radius;
  const it = world(ring(12, 3, Math.PI, 1.5 * Math.PI).map(([x, z]) => [corner + x, corner + z]), { x: corner, z: corner });
  it.run(6, { each: () => inside(it) });
  it.run(1, { move: { x: Math.SQRT1_2, z: Math.SQRT1_2 }, each: () => inside(it) }); // 往角落裡推
  for (const zombie of it.list) assert.ok(gap(zombie, it.player) > TOUCH - 0.12);
  it.run(4, { move: { x: -Math.SQRT1_2, z: -Math.SQRT1_2 }, each: () => inside(it) });
  assert.ok(gap(it.player, { x: corner, z: corner }) > 3);
});

test('貼著牆被圍住時，沿著牆走也擠得出去', () => {
  const edge = ARENA.size / 2 - PLAYER.radius;
  const spots = {
    牆角: [{ x: edge, z: edge }, ring(12, 3, Math.PI, 1.5 * Math.PI), [[-1, 0], [0, -1], [-Math.cos(0.17), Math.sin(0.17)]]],
    牆邊: [{ x: edge, z: 0 }, ring(12, 3, Math.PI, 2 * Math.PI), [[0, 1], [0, -1]]],
  };
  for (const [name, [at, around, ways]] of Object.entries(spots))
    for (const [x, z] of ways) {
      const it = world(around.map(([dx, dz]) => [at.x + dx, at.z + dz]), at);
      it.run(6, { each: () => inside(it) });
      const start = { x: it.player.x, z: it.player.z };
      it.run(4, { move: { x, z }, each: () => inside(it) });
      assert.ok(gap(it.player, start) > 5, `${name} (${x.toFixed(1)}, ${z.toFixed(1)}) 只走了 ${gap(it.player, start).toFixed(2)}`);
    }
});

test('夾在牆角的殭屍與後面擠過來的殭屍之間：後面的讓開，步夢不會陷進去', () => {
  const edge = ARENA.size / 2 - PLAYER.radius;
  const it = world([[edge, edge], [edge - 0.9, edge]], { x: edge - 0.3, z: edge });
  it.run(2 * FRAME, { hunting: false });
  for (const zombie of it.list) assert.ok(gap(zombie, it.player) > TOUCH - 0.01, `${gap(zombie, it.player)}`);
});

test('沿著一隻殭屍斜走會滑過去，正面推則慢到三分之一', () => {
  const slide = world([[0, 1]]);
  slide.run(1.2, { move: { x: 0.5, z: Math.sqrt(0.75) }, hunting: false });
  assert.ok(slide.player.z > 1.5);

  const push = world([[0, TOUCH]]);
  push.run(0.2, { move: { x: 0, z: 1 }, hunting: false });
  const { z } = push.player;
  push.run(1, { move: { x: 0, z: 1 }, hunting: false });
  assert.ok(Math.abs(push.player.z - z - PLAYER.speed * PLAYER.shove) < 0.1);
});

test('血量歸零立刻不擋路、不攻擊；0.6 秒後 poof，再 0.3 秒移除', () => {
  const { run, list, zombies, player, bites } = world([[0, 0.75]]);
  run(ZOMBIE.appear + 0.3);
  zombies.strike(list[0], { damage: 100, heading: 0 });
  const [zombie] = list;
  assert.deepEqual([zombie.state, zombie.hp], ['dying', 0]);
  const events = run(ZOMBIE.fall - 0.05, { move: { x: 0, z: 1 } });
  assert.deepEqual(types(events).filter((type) => type !== 'appear' && type !== 'swipe'), ['die']);
  assert.ok(player.z > 1);
  assert.equal(bites.length, 0);
  const after = run(0.1);
  assert.deepEqual(after.map(({ type }) => type), ['poof']);
  // 往後躺，所以煙在身後一點的身體中間
  const [behind, aside] = [Math.sin(zombie.heading), Math.cos(zombie.heading)];
  const [dx, dz] = [after[0].x - zombie.x, after[0].z - zombie.z];
  assert.ok(Math.abs(dx * behind + dz * aside + 0.35) < 1e-9 && Math.abs(dx * aside - dz * behind) < 1e-9);
  assert.ok(zombie.vanishing > 0 && list.length === 1);
  run(ZOMBIE.vanish);
  assert.equal(list.length, 0);
});

test('球棒打退 0.8，不會退出牆外；第三擊打飛 3 單位，落地後才倒下化煙', () => {
  const free = world([[0, 5]]);
  free.run(ZOMBIE.appear, { hunting: false });
  free.zombies.strike(free.list[0], { damage: 50, heading: 0, knock: 0.8 });
  free.run(0.3, { hunting: false });
  assert.ok(Math.abs(free.list[0].z - 5.8) < 0.01);
  free.zombies.strike(free.list[0], { damage: 100, heading: 0, launch: 3 });
  assert.ok(free.list[0].launched);
  assert.ok(!types(free.run(ZOMBIE.fall + ZOMBIE.flight - 0.05, { hunting: false })).includes('poof'));
  assert.ok(Math.abs(free.list[0].z - 8.8) < 0.01);
  assert.ok(types(free.run(0.1, { hunting: false })).includes('poof'));

  const wall = world([[0, 14.5]], { x: 0, z: 13 });
  wall.run(ZOMBIE.appear, { hunting: false });
  wall.zombies.strike(wall.list[0], { damage: 50, heading: 0, knock: 0.8 });
  wall.run(0.3, { hunting: false, each: () => inside(wall) });
});

test('沒有擊退的攻擊只頓一下，不移動', () => {
  const { run, list, zombies } = world([[0, 5]]);
  run(ZOMBIE.appear, { hunting: false });
  zombies.strike(list[0], { damage: 50, heading: 0 });
  run(0.1);
  assert.equal(list[0].z, 5);
});

test('不再追趕時停在原地，舉到一半的手放下', () => {
  const { run, list, bites } = world([[0, 0.75], [0, 5]]);
  run(ZOMBIE.appear + 0.3);
  assert.equal(list[0].state, 'attack');
  run(FRAME, { hunting: false });
  const { z } = list[1];
  run(2, { hunting: false });
  assert.deepEqual(list.map(({ state }) => state), ['idle', 'idle']);
  assert.deepEqual([list[1].z, bites.length], [z, 0]);
});

test('clear：活著的同時化煙，不必先倒地', () => {
  const { run, list, zombies } = world([[0, 4], [2, 4], [4, 4]]);
  run(1);
  zombies.clear();
  assert.equal(types(run(FRAME)).filter((type) => type === 'poof').length, 3);
  run(ZOMBIE.vanish);
  assert.equal(list.length, 0);
});

test('10 種模型都會出現；場上有沒用到的模型時不重複', () => {
  const { list } = world(ring(12, 6));
  assert.equal(new Set(list.slice(0, 10).map(({ model }) => model)).size, MODELS);
  assert.ok(list.every(({ model }) => Number.isInteger(model) && model >= 0 && model < MODELS));
  const firsts = new Set(Array.from({ length: 60 }, (_, i) => {
    const zombies = createZombies({ arena: createArena(ARENA), random: seeded(i), models: MODELS, emit() {} });
    zombies.add({ x: 0, z: 0 });
    return zombies.list[0].model;
  }));
  assert.equal(firsts.size, MODELS);
});
