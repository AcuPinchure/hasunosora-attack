import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { swing } from '../src/anim/melee.js';
import { measureBody } from '../src/anim/body.js';
import { MELEE, PLAYER, WEAPONS } from '../src/config.js';
import { wrap } from '../src/math.js';
import { largestTurn, makeMesh, snapshot, worldRotation } from './fake-mesh.mjs';
import { exposed, heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const DEG = Math.PI / 180;
const skip = !load && '沒有角色檔，先執行 npm run convert';
const EACH = ['saber', 'bat'].flatMap((id) => [1, 2, 3].map((step) => [id, step]));

// 依規則的時間推進：揮擊時站定，第三擊前衝
function stage(mesh, id) {
  const hero = createHero(mesh);
  hero.equip(id);
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null };
  const run = (seconds, each) => {
    for (let i = 0; i < Math.round(seconds / FRAME); i++) {
      player.x += player.vx * FRAME;
      player.z += player.vz * FRAME;
      if (player.swing && (player.swing.time += FRAME) >= MELEE.shown[player.swing.step - 1]) player.swing = null;
      hero.update(player, FRAME);
      each?.(player.swing?.time ?? null);
    }
  };
  const start = (step) => Object.assign(player, { vx: 0, vz: 0, swing: { step, time: 0, heading: 0 } });
  // 由待機開始，一路打到第 step 擊即將出手
  const lead = (step) => {
    run(0.5);
    for (let n = 1; n < step; n++) {
      start(n);
      run(MELEE.gap - FRAME);
    }
  };
  // 刀身相對於玩家的水平方向，0 為正前方
  const angle = () => {
    const { from, to } = hero.blade();
    return Math.atan2((from.x + to.x) / 2 - player.x, (from.z + to.z) / 2 - player.z);
  };
  return { hero, player, run, start, lead, angle };
}

for (const [id, step] of EACH) {
  test(`${id} 第 ${step} 擊：按下後第一格刀身末端就明顯移動`, async () => {
    const { hero, run, start, lead } = stage(await makeMesh(), id);
    lead(step);
    const before = hero.blade().to;
    start(step);
    run(FRAME);
    assert.ok(hero.blade().to.distanceTo(before) > 0.05, `${hero.blade().to.distanceTo(before).toFixed(3)}`);
  });

  test(`${id} 第 ${step} 擊：命中時刀身在前方，掃過整個判定範圍`, async () => {
    const { hero, run, start, lead, angle } = stage(await makeMesh(), id);
    lead(step);
    start(step);
    const { hitAt, arcDeg } = WEAPONS[id].swings[step - 1];
    let [last, total, low, high, atHit, reach] = [angle(), 0, 0, 0, null, 0];
    run(0.36, (time) => {
      const now = angle();
      total += wrap(now - last);
      last = now;
      [low, high] = [Math.min(low, total), Math.max(high, total)];
      if (atHit === null && time >= hitAt) atHit = now;
      reach = Math.max(reach, Math.hypot(hero.blade().to.x, hero.blade().to.z));
    });
    assert.ok(Math.abs(atHit) < 50 * DEG, `命中時在 ${(atHit / DEG).toFixed(0)} 度`);
    assert.ok(high - low >= arcDeg * 0.8 * DEG, `掃過 ${((high - low) / DEG).toFixed(0)} 度`);
    assert.ok(reach > 0.95, `只伸到 ${reach.toFixed(2)}`);
  });

  test(`${id} 第 ${step} 擊：接入與收招都不突然跳動`, async () => {
    const mesh = await makeMesh();
    for (const running of [false, true]) {
      const { player, run, start, lead } = stage(mesh, id);
      if (running) player.vz = PLAYER.speed;
      lead(step);
      let last = snapshot(mesh);
      let most = 0;
      const check = (limit) => () => {
        const now = snapshot(mesh);
        const turn = largestTurn(last, now);
        most = Math.max(most, turn);
        assert.ok(turn < limit, `一格轉了 ${turn.toFixed(2)}，時間 ${player.swing?.time.toFixed(2)}`);
        last = now;
      };
      start(step);
      run(0.2, check(2.8)); // 揮出的瞬間本來就極快，球棒的左手也在第一格就握上去
      run(0.15, check(1));
      if (running) player.vz = PLAYER.speed; // 可以走之後立刻跑
      run(1, check(id === 'saber' && step === 3 ? 1.3 : 0.9)); // 劍花本來就轉得快
      assert.ok(most > 0.3);
    }
  });

  test(`${id} 第 ${step} 擊：裙子蓋得住，武器不穿過頭與身體，鞋子不陷進地板`, { skip }, async () => {
    const mesh = await load();
    const { hero, run, start, lead } = stage(mesh, id);
    lead(step);
    start(step);
    const directions = Array.from({ length: 8 }, (_, i) => new THREE.Vector3(Math.sin((i * Math.PI) / 4) * 0.866, 0.5, Math.cos((i * Math.PI) / 4) * 0.866));
    // 球棒平時就靠在背上、被頭髮蓋住，剛離開與扛回去的時候必然貼著身體，不檢查
    const rest = (time) => (id === 'bat' && (time === null || time < 0.03) ? 0 : 0.03);
    const problems = [];
    let n = 0;
    run(MELEE.shown[step - 1] + 0.45, (time) => {
      if (n++ % 3) return;
      const { from, to } = hero.blade();
      const blade = new THREE.Line3(from, to);
      let nearest = Infinity;
      const { low } = heights(mesh, (bone, point) => {
        if (/^(頭|上半身|首|下半身)$/.test(bone)) nearest = Math.min(nearest, blade.closestPointToPoint(point, true, new THREE.Vector3()).distanceTo(point));
      });
      const share = exposed(mesh, directions);
      if (share > 0.02 || low < -0.05 || nearest < rest(time)) problems.push(`${time?.toFixed(2)} 露出 ${(share * 100).toFixed(1)}% 最低 ${low.toFixed(3)} 刀離身體 ${nearest.toFixed(3)}`);
    });
    assert.deepEqual(problems, []);
  });
}

test('第一擊由右上到左下，第二擊由左下到右上，第三擊整個人轉滿一圈', async () => {
  for (const id of ['saber', 'bat']) {
    const mesh = await makeMesh();
    const { hero, player, run, start, lead, angle } = stage(mesh, id);
    lead(1);
    const ends = [];
    for (const step of [1, 2]) {
      start(step);
      run(3 * FRAME);
      const before = { angle: angle(), y: hero.blade().to.y };
      run(9 * FRAME);
      ends.push([angle() - before.angle, hero.blade().to.y - before.y]);
      run(MELEE.gap - 13 * FRAME);
    }
    assert.ok(ends[0][0] > 0 && ends[0][1] < -0.1, `${id} ${ends[0]}`); // 她的左邊為正
    assert.ok(ends[1][0] < 0 && ends[1][1] > 0.1, `${id} ${ends[1]}`);
    start(3);
    let [last, total] = [0, 0];
    run(0.7, () => {
      total += wrap(hero.group.rotation.y - last);
      last = hero.group.rotation.y;
    });
    assert.ok(Math.abs(total - 2 * Math.PI) < 0.05, `${total}`);
    run(1);
    assert.ok(Math.abs(wrap(hero.group.rotation.y - player.aim)) < 0.02);
  }
});

test('全身都有參與：腰、頭、兩腳、身體高度都有變化', async () => {
  const context = { body: measureBody(await makeMesh()) };
  for (const [id, step] of EACH) {
    const poses = Array.from({ length: 30 }, (_, i) => swing(id, step, i / 60, context));
    const range = (read) => Math.max(...poses.map(read)) - Math.min(...poses.map(read));
    assert.ok(range(({ bones, turn }) => bones.上半身[1] + turn) > 0.8, `${id}${step} 腰`);
    assert.ok(range(({ bones }) => bones.頭[1]) > 0.2, `${id}${step} 頭`);
    assert.ok(range(({ y }) => y) > 0.03, `${id}${step} 高度`);
    for (const foot of ['L', 'R']) assert.ok(range(({ feet }) => feet[foot].z) > 0.05, `${id}${step} 腳 ${foot}`);
  }
});

test('球棒比光劍沉：身體壓得更低，前兩擊揮得較慢', async () => {
  const context = { body: measureBody(await makeMesh()) };
  for (const step of [1, 2, 3]) {
    const lowest = (id) => Math.min(...Array.from({ length: 48 }, (_, i) => swing(id, step, i / 60, context).y));
    assert.ok(lowest('bat') < lowest('saber') - 0.01, `第 ${step} 擊`);
  }
});

test('命中停頓：lag 讓姿勢晚一點，時間照常走', async () => {
  const [a, b] = [await makeMesh(), await makeMesh()];
  const [one, two] = [stage(a, 'saber'), stage(b, 'saber')];
  for (const { lead, start } of [one, two]) lead(1), start(1);
  one.run(5 * FRAME);
  two.run(5 * FRAME);
  two.player.swing.time += 3 * FRAME;
  two.hero.update(two.player, 0, 3 * FRAME);
  assert.ok(worldRotation(a, '右手首').angleTo(worldRotation(b, '右手首')) < 0.01);
});
