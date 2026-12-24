import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { FEEL, PLAYER, WEAPON } from '../src/config.js';
import { makeMesh } from './fake-mesh.mjs';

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
const directionOf = (aim) => new THREE.Vector3(Math.sin(aim), 0, Math.cos(aim));

test('舉槍時槍管指向瞄準方向，槍身保持直立', async () => {
  const mesh = await makeMesh();
  for (let m = 0; m <= 8; m++)
    for (let a = 0; a < 8; a++) {
      const hero = createHero(mesh);
      const [move, aim] = [(m * Math.PI) / 4, (a * Math.PI) / 4];
      const speed = m === 8 ? 0 : PLAYER.speed; // 第 9 組站著不動
      const player = playerAt({ aim, vx: Math.sin(move) * speed, vz: Math.cos(move) * speed });
      for (let i = 0; i < 80; i++) {
        step(hero, player);
        if (i < 40) continue;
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
  for (let i = 0; i < 30; i++) step(hero, player);
  for (const [hand, side] of [['L', 1], ['R', -1]]) {
    const { x, y } = hero.muzzle(hand);
    assert.ok(Math.abs(y - WEAPON.muzzleHeight) < 0.03, `高度 ${y}`);
    assert.ok(Math.sign(x) === side && Math.abs(x) < 0.16, `左右 ${x}`);
  }
});

test('後座力會抬起槍口，很快回到原位，另一隻手不受影響', async () => {
  const [hero, still] = [createHero(await makeMesh()), createHero(await makeMesh())];
  const [player, other] = [playerAt(), playerAt()];
  for (let i = 0; i < 30; i++) step(hero, player), step(still, other);
  hero.kick('L');
  let most = 0;
  for (let i = 0; i < 8; i++) {
    step(hero, player);
    step(still, other);
    most = Math.max(most, axes(hero, 'L').barrel.y - axes(still, 'L').barrel.y);
    assert.ok(axes(hero, 'R').barrel.angleTo(axes(still, 'R').barrel) < 1e-6);
  }
  assert.ok(most > 0.15, `${most}`);
  assert.ok(8 * FRAME > FEEL.recoilSeconds);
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
