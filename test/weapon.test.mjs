import { test } from 'node:test';
import assert from 'node:assert/strict';
import { WEAPON_IDS, WEAPONS } from '../src/config.js';
import { createWeapon } from '../src/sim/weapon.js';

const RATES = [30, 60, 144];
// 以固定的幀率執行 seconds 秒，回傳每個動作與發生的時間。input 為 (t, 第幾格) → 輸入
function run(weapon, seconds, input, fps = 60) {
  const found = [];
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    const t = i / fps;
    const actions = weapon.step(1 / fps, { presses: 0, auto: false, ...(typeof input === 'function' ? input(t, i) : input) });
    found.push(...actions.map((action) => ({ t, ...action })));
  }
  return found;
}
const mash = { presses: 1 };
const once = (t, i) => ({ presses: i === 0 ? 1 : 0 });
const near = (value, wanted, fps) => assert.ok(Math.abs(value - wanted) <= 1.01 / fps, `${value} 應為 ${wanted}（${fps} fps）`);
const times = (found, wanted, fps) => {
  assert.equal(found.length, wanted.length, JSON.stringify(found));
  found.forEach(({ t }, i) => near(t, wanted[i], fps));
};

for (const fps of RATES) {
  test(`${fps} fps：連點雙槍每秒 4 發，霰彈槍每秒 1 發；按住也一樣快`, () => {
    assert.ok(Math.abs(run(createWeapon('pistol'), 10, mash, fps).length - 40) <= 1);
    assert.ok(Math.abs(run(createWeapon('shotgun'), 10, mash, fps).length - 10) <= 1);
    assert.ok(Math.abs(run(createWeapon('pistol'), 10, { auto: true }, fps).length - 40) <= 1);
    // 每一把按住滑鼠的結果都和觸控拖曳相同；按一下就放開只有一次
    for (const id of WEAPON_IDS) {
      const held = run(createWeapon(id), 3, (t, i) => ({ presses: i === 0 ? 1 : 0, auto: true }), fps).length;
      assert.ok(Math.abs(held - run(createWeapon(id), 3, { auto: true }, fps).length) <= 1, id);
      assert.equal(run(createWeapon(id), 3, (t, i) => ({ presses: i === 0 ? 1 : 0, auto: t < 0.05 }), fps).length, id === 'rifle' ? 3 : 1, id);
    }
  });

  test(`${fps} fps：衝鋒槍按住每秒 10 發，3.125 秒過熱，再 2.5 秒後仍按著就繼續`, () => {
    const weapon = createWeapon('smg');
    const shots = run(weapon, 10, (t, i) => ({ presses: i === 0 ? 1 : 0, auto: true }), fps);
    const first = shots.filter(({ t }) => t < 3.17);
    assert.ok(Math.abs(first.length - 31) <= 1, `${first.length}`);
    assert.equal(shots.filter(({ t }) => t > 3.2 && t < 5.5).length, 0);
    near(shots[first.length].t, 5.625, fps / 3);
    assert.ok(shots.at(-1).t > 8.4 && shots.at(-1).t < 8.9);
  });

  test(`${fps} fps：步槍按一下三連發，放開也會打完，最後一發之後停 0.5 秒`, () => {
    times(run(createWeapon('rifle'), 3, once, fps), [0, 1 / 9.6, 2 / 9.6], fps);
    times(run(createWeapon('rifle'), 1.2, mash, fps), [0, 1, 2].map((n) => n / 9.6).flatMap((t, i, all) => [t, all[2] + 0.5 + t]).sort((a, b) => a - b), fps);
  });

  for (const id of ['saber', 'bat'])
    test(`${fps} fps：${id} 連點為 0、0.5、1 秒的三擊，3 秒才重新開始`, () => {
      const swings = run(createWeapon(id), 4.2, mash, fps);
      times(swings, [0, 0.5, 1, 3, 3.5, 4], fps);
      assert.deepEqual(swings.map(({ type, step }) => [type, step]), [1, 2, 3, 1, 2, 3].map((step) => ['swing', step]));
    });

  test(`${fps} fps：離上一擊超過 1 秒回到第一擊，而且立刻可以揮`, () => {
    const at = (wanted) => (t) => ({ presses: wanted.some((time) => Math.abs(t - time) < 0.5 / fps) ? 1 : 0 });
    const steps = (list) => run(createWeapon('saber'), 5, at(list.map((time) => Math.round(time * fps) / fps)), fps).map(({ step }) => step);
    assert.deepEqual(steps([0, 0.9, 1.8]), [1, 2, 3]);
    assert.deepEqual(steps([0, 1.2, 1.8, 3]), [1, 1, 2, 1]);
  });
}

test('衝鋒槍射 1 秒停 1.2 秒，熱度歸零；輕點一下只打一發', () => {
  const weapon = createWeapon('smg');
  run(weapon, 1, { auto: true });
  assert.ok(Math.abs(weapon.status.heat - 0.32) < 0.02, `${weapon.status.heat}`);
  run(weapon, 1.25, {}); // 最後一發之後的 0.1 秒仍算在射擊
  assert.equal(weapon.status.heat, 0);
  assert.equal(run(weapon, 1, once).length, 1);
});

test('過熱時 overheated 為 true，熱度降到 0 才解除', () => {
  const weapon = createWeapon('smg');
  run(weapon, 3.2, { auto: true });
  assert.equal(weapon.status.overheated, true);
  run(weapon, 2.2, {});
  assert.equal(weapon.status.overheated, true);
  run(weapon, 0.3, {});
  assert.deepEqual(weapon.status, { heat: 0, overheated: false, wait: 0 });
});

test('可以攻擊前 0.5 秒內按下會記住一次；更早按的不算', () => {
  const press = (...list) => (t) => ({ presses: list.includes(Math.round(t * 60)) ? 1 : 0 });
  assert.equal(run(createWeapon('shotgun'), 4, press(0, 20)).length, 1); // 還要 0.67 秒
  const shots = run(createWeapon('shotgun'), 4, press(0, 36, 40, 44));
  assert.equal(shots.length, 2);
  near(shots[1].t, 1, 60);
  assert.equal(run(createWeapon('saber'), 6, press(0, 30, 60, 90)).length, 3); // 冷卻中太早按
  assert.equal(run(createWeapon('saber'), 6, press(0, 30, 60, 160)).length, 4);
  const smg = createWeapon('smg');
  run(smg, 3.2, { auto: true });
  assert.equal(run(smg, 4, press(30)).length, 0);
});

test('同一格點兩下，雙槍打兩發', () => {
  assert.equal(run(createWeapon('pistol'), 1, (t, i) => ({ presses: i === 0 ? 2 : 0 })).length, 2);
});

test('按住時六種武器都照自己的節奏連續攻擊', () => {
  const count = (id) => run(createWeapon(id), 6, { auto: true }).length;
  const wanted = { pistol: 24, shotgun: 6, smg: 35, rifle: 27, saber: 6, bat: 6 };
  for (const id of WEAPON_IDS) assert.ok(Math.abs(count(id) - wanted[id]) <= 1, `${id} ${count(id)}`);
});

test('雙槍左右輪流，其他槍固定右手', () => {
  assert.deepEqual(run(createWeapon('pistol'), 0.9, mash).map(({ hand }) => hand), ['L', 'R', 'L', 'R']);
  assert.ok(run(createWeapon('rifle'), 1, mash).every(({ type, hand }) => type === 'shot' && hand === 'R'));
});

test('wait 顯示較長的冷卻，雙槍與連段之間不顯示', () => {
  const after = (id, seconds, input) => {
    const weapon = createWeapon(id);
    run(weapon, seconds, input);
    return weapon.status.wait;
  };
  assert.ok(Math.abs(after('shotgun', 0.5, once) - 0.5) < 0.03);
  assert.ok(Math.abs(after('saber', 2, (t) => ({ presses: t < 1.01 ? 1 : 0 })) - 0.5) < 0.03);
  assert.equal(after('saber', 0.2, once), 0);
  assert.equal(after('pistol', 0.05, once), 0);
});

test('holdFire 取消預先輸入，保留熱度與冷卻；reset 全部歸零', () => {
  const shotgun = createWeapon('shotgun');
  run(shotgun, 0.7, (t, i) => ({ presses: i === 0 || i === 40 ? 1 : 0 }));
  shotgun.holdFire();
  assert.ok(shotgun.status.wait > 0);
  assert.equal(run(shotgun, 2, {}).length, 0);
  run(shotgun, 0.1, once);
  shotgun.reset();
  assert.equal(shotgun.status.wait, 0);
  assert.equal(run(shotgun, 0.1, once).length, 1);
  const rifle = createWeapon('rifle');
  run(rifle, 0.05, once);
  rifle.reset();
  assert.equal(run(rifle, 1, {}).length, 0);
  const saber = createWeapon('saber');
  run(saber, 0.6, mash);
  saber.reset();
  assert.equal(run(saber, 0.1, once)[0].step, 1);
});

test('雙槍：連射 60 秒才過熱，冷卻條下降得和衝鋒槍一樣快；每秒幾格都相同', () => {
  for (const fps of [60, 144, 50]) {
    const weapon = createWeapon('pistol');
    const run = (auto, until) => {
      let t = 0;
      while (!until() && t < 100) {
        weapon.step(1 / fps, { presses: 0, auto });
        t += 1 / fps;
      }
      return t;
    };
    const hot = run(true, () => weapon.status.overheated);
    assert.ok(Math.abs(hot - 60) < 1, `${fps} 格：${hot}`);
    const cool = run(true, () => !weapon.status.overheated);
    const { limit, cooling } = WEAPONS.smg.heat;
    assert.ok(Math.abs(cool - limit / cooling) < 0.1, `${fps} 格：${cool}`);
  }
});
