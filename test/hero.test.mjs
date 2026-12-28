import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { FEEL, PLAYER, WEAPON, WEAPONS } from '../src/config.js';
import { makeMesh } from './fake-mesh.mjs';
import { heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const DEG = Math.PI / 180;
const HANDS = ['L', 'R'];
const playerAt = (over) => ({ x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, ...over });

function step(hero, player) {
  player.x += player.vx * FRAME;
  player.z += player.vz * FRAME;
  hero.update(player, FRAME);
}
function axes(hero, hand) {
  const turn = hero.guns[hand].group.getWorldQuaternion(new THREE.Quaternion());
  return { barrel: new THREE.Vector3(0, 0, 1).applyQuaternion(turn), up: new THREE.Vector3(0, 1, 0).applyQuaternion(turn) };
}
const UP = new THREE.Vector3(0, 1, 0);
// 站穩後開一次火，等後座力結束，此時雙槍仍舉著
function raise(hero, player) {
  for (let i = 0; i < 40; i++) step(hero, player);
  HANDS.forEach((hand) => hero.kick(hand));
  for (let i = 0; i < 8; i++) step(hero, player);
}
const directionOf = (aim) => new THREE.Vector3(Math.sin(aim), 0, Math.cos(aim));

test('射擊時槍管指向瞄準方向，槍身保持直立', async () => {
  const mesh = await makeMesh();
  for (let m = 0; m <= 8; m++)
    for (let a = 0; a < 8; a++) {
      const hero = createHero(mesh);
      const [move, aim] = [(m * Math.PI) / 4, (a * Math.PI) / 4];
      const speed = m === 8 ? 0 : PLAYER.speed; // 第 9 組站著不動
      const player = playerAt({ aim, vx: Math.sin(move) * speed, vz: Math.cos(move) * speed });
      raise(hero, player);
      for (let i = 0; i < 36; i++) {
        step(hero, player);
        for (const hand of HANDS) {
          const { barrel, up } = axes(hero, hand);
          const off = barrel.angleTo(directionOf(aim)) / DEG;
          assert.ok(off < 6, `槍管偏了 ${off.toFixed(1)} 度（移動 ${m}、瞄準 ${a}、${hand}）`);
          assert.ok(up.angleTo(UP) / DEG < 15);
        }
      }
    }
});

test('槍口的高度與左右位置和規則使用的一致', async () => {
  const hero = createHero(await makeMesh());
  const player = playerAt({ aim: 0 });
  raise(hero, player);
  for (const [hand, side] of [['L', 1], ['R', -1]]) {
    const { x, y } = hero.muzzle(hand);
    assert.ok(Math.abs(y - WEAPON.muzzleHeight) < 0.03, `高度 ${y}`);
    assert.ok(Math.sign(x) === side && Math.abs(x) < 0.16, `左右 ${x}`);
  }
});

test('後座力會抬起槍口，很快回到原位，另一隻手不受影響', async () => {
  const [hero, still] = [createHero(await makeMesh()), createHero(await makeMesh())];
  const [player, other] = [playerAt(), playerAt()];
  raise(hero, player);
  raise(still, other);
  hero.kick('L');
  let most = 0;
  for (let i = 0; i < 8; i++) {
    step(hero, player);
    step(still, other);
    most = Math.max(most, axes(hero, 'L').barrel.y - axes(still, 'L').barrel.y);
    assert.ok(axes(hero, 'R').barrel.angleTo(axes(still, 'R').barrel) < 1e-6);
  }
  assert.ok(most > 0.15, `${most}`);
  assert.ok(8 * FRAME > WEAPONS.pistol.feel.recoil.seconds);
  assert.ok(axes(hero, 'L').barrel.angleTo(axes(still, 'L').barrel) < 1e-6);
});

test('射擊的同一格就有槍口閃光，之後很快消失', async () => {
  const hero = createHero(await makeMesh());
  const player = playerAt();
  step(hero, player);
  assert.equal(hero.guns.R.flash.visible, false);
  hero.kick('R');
  step(hero, player);
  assert.equal(hero.guns.R.flash.visible, true);
  assert.equal(hero.guns.L.flash.visible, false);
  for (let i = 0; i < 4; i++) step(hero, player);
  assert.equal(hero.guns.R.flash.visible, false);
});

const runs = [['站著', 0], ['跑步', PLAYER.speed]];
// 槍口朝上，準星朝自己，手不高過肩膀
const READY_Y = 0.85;
const atReady = (hero) => HANDS.every((hand) => axes(hero, hand).barrel.y > READY_Y);

for (const [name, speed] of runs)
  test(`沒有射擊時雙槍舉在肩旁、槍口朝上，${name}`, async () => {
    const hero = createHero(await makeMesh());
    const player = playerAt({ vz: speed });
    for (let i = 0; i < 90; i++) {
      step(hero, player);
      for (const hand of HANDS) {
        const { barrel, up } = axes(hero, hand);
        assert.ok(barrel.y > READY_Y, `${hand} ${barrel.y}`);
        assert.ok(up.z < -0.8, `${hand} 準星 ${up.z}`);
        assert.ok(hero.guns[hand].group.getWorldPosition(new THREE.Vector3()).y < WEAPON.muzzleHeight);
      }
    }
  });

for (const [name, speed] of runs)
  test(`${name}時開火，同一格就舉平；停火一會兒才平順收回`, async () => {
    const hero = createHero(await makeMesh());
    const player = playerAt({ vz: speed });
    for (let i = 0; i < 40; i++) step(hero, player);
    hero.kick('L');
    step(hero, player);
    for (const hand of HANDS) assert.ok(Math.abs(axes(hero, hand).barrel.y) < 0.1);
    assert.ok(Math.abs(hero.muzzle('L').y - WEAPON.muzzleHeight) < 0.12);
    // 比一般連點的間隔更久仍舉著
    for (let i = 0; i < 0.6 / FRAME; i++) step(hero, player);
    for (const hand of HANDS) assert.ok(Math.abs(axes(hero, hand).barrel.y) < 0.12);
    let last = axes(hero, 'L').barrel;
    let fastest = 0;
    for (let i = 0; i < 0.8 / FRAME; i++) {
      step(hero, player);
      const { barrel } = axes(hero, 'L');
      fastest = Math.max(fastest, barrel.angleTo(last));
      last = barrel;
    }
    assert.ok(atReady(hero));
    assert.ok(fastest < 0.25, `一格轉了 ${fastest}`);
  });

test('出場結束時雙槍已在肩旁，接著站立時不跳動', async () => {
  const hero = createHero(await makeMesh());
  const player = playerAt({ state: 'spawn', stateTime: 0 });
  const run = (seconds, check) => {
    for (let i = 0; i < seconds / FRAME; i++) {
      step(hero, player);
      player.stateTime += FRAME;
      check?.();
    }
  };
  run(0.6);
  assert.ok(atReady(hero));
  Object.assign(player, { state: 'active', stateTime: 0 });
  run(0.5, () => assert.ok(atReady(hero)));
});

for (const [name, speed] of runs)
  test(`槍舉在肩旁時不碰到頭髮，${name}`, { skip: !load && '沒有角色檔，先執行 npm run convert' }, async () => {
    const mesh = await load();
    const hero = createHero(mesh);
    const player = playerAt({ vz: speed });
    for (let i = 0; i < 60; i++) step(hero, player);
    let nearest = Infinity;
    for (let i = 0; i < 8; i++) {
      for (let n = 0; n < 4; n++) step(hero, player);
      const along = HANDS.flatMap((hand) => [0.05, 0.12, 0.18, 0.235].map((z) => hero.guns[hand].group.localToWorld(new THREE.Vector3(0, 0.05, z))));
      heights(mesh, (bone, point) => {
        if (/頭|髪/.test(bone)) for (const at of along) nearest = Math.min(nearest, at.distanceTo(point));
      });
    }
    assert.ok(nearest > 0.035, `最近 ${nearest.toFixed(3)}`); // 槍身寬度的一半約 0.026
  });

test('霰彈槍按住連射時，兩發之間一直是生氣的表情；放下槍後恢復', async () => {
  const hero = createHero(await makeMesh());
  hero.equip('shotgun');
  const player = playerAt();
  for (let i = 0; i < 30; i++) step(hero, player);
  assert.equal(hero.pose.morphs.angry ?? 0, 0);
  for (let i = 0; i < 180; i++) {
    if (i % 60 === 0) hero.kick('R');
    step(hero, player);
    assert.equal(hero.pose.morphs.angry, 1, `第 ${i} 格`);
  }
  for (let i = 0; i < 90; i++) step(hero, player);
  assert.equal(hero.pose.morphs.angry ?? 0, 0);
});
