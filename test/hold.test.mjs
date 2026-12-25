import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { createHero } from '../src/anim/hero.js';
import { CAMERA, PLAYER, WEAPON, WEAPON_IDS, WEAPONS } from '../src/config.js';
import { largestTurn, makeMesh, snapshot, worldPosition } from './fake-mesh.mjs';
import { heights, load } from './real-mesh.mjs';

const FRAME = 1 / 60;
const DEG = Math.PI / 180;
const skip = !load && '沒有角色檔，先執行 npm run convert';
const OTHERS = WEAPON_IDS.filter((id) => id !== 'pistol'); // 雙槍見 hero.test.mjs
const GUNS = OTHERS.filter((id) => WEAPONS[id].kind !== 'melee');
const playerAt = (over) => ({ x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null, ...over });

function run(hero, player, seconds, each) {
  for (let i = 0; i < Math.round(seconds / FRAME); i++) {
    player.x += player.vx * FRAME;
    player.z += player.vz * FRAME;
    player.stateTime += FRAME;
    hero.update(player, FRAME);
    each?.(i);
  }
}
const place = (node) => node.getWorldPosition(new THREE.Vector3());
const barrelOf = (hero) => new THREE.Vector3(0, 0, 1).applyQuaternion(hero.guns.R.group.getWorldQuaternion(new THREE.Quaternion()));
const runs = [['站著', 0], ['跑步', PLAYER.speed]];
const [yaw, pitch] = [CAMERA.yawDeg * DEG, CAMERA.pitchDeg * DEG];
const TO_CAMERA = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));

for (const id of OTHERS)
  for (const [name, speed] of runs)
    test(`${id}：待機時不穿過頭髮，也不擋住臉，${name}`, { skip }, async () => {
      const mesh = await load();
      const hero = createHero(mesh);
      hero.equip(id);
      const { blade, muzzle, group } = hero.guns.R;
      const ends = blade ? [new THREE.Vector3(0, 0, -0.1), blade.to.position] : [new THREE.Vector3(0, 0.05, -0.2), muzzle.position];
      const ray = new THREE.Raycaster();
      let nearest = Infinity;
      let covered = 0;
      let eyes = 0;
      for (const turned of [-60, 0, 60]) {
        const aim = yaw + turned * DEG;
        const player = playerAt({ aim, vx: Math.sin(aim) * speed, vz: Math.cos(aim) * speed });
        hero.reset();
        run(hero, player, 0.7);
        for (let i = 0; i < 4; i++) {
          run(hero, player, 4 * FRAME);
          const axis = new THREE.Line3(...ends.map((end) => group.localToWorld(end.clone())));
          let n = 0;
          heights(mesh, (bone, point) => {
            // 球棒扛在頸後時，本來就靠著背、被頭髮蓋住；只要不穿過頭
            if ((id === 'bat' && speed === 0 ? /^頭$/ : /頭|髪/).test(bone)) nearest = Math.min(nearest, axis.closestPointToPoint(point, true, new THREE.Vector3()).distanceTo(point));
            if (!/目$/.test(bone) || n++ % 8) return;
            eyes++;
            ray.set(point, TO_CAMERA);
            if (ray.intersectObject(group.children[0]).length) covered++;
          });
        }
      }
      assert.ok(nearest > 0.03, `最近 ${nearest.toFixed(3)}`);
      assert.ok(eyes > 50 && covered === 0, `眼睛被擋住 ${covered}／${eyes}`);
    });

for (const id of GUNS) {
  test(`${id}：開火同一格就指向瞄準的方向，槍口高度與規則一致`, { skip }, async () => {
    const hero = createHero(await load());
    hero.equip(id);
    for (let m = 0; m < 9; m++)
      for (const a of [0, 2, 5]) {
        const [move, aim] = [(m * Math.PI) / 4, (a * Math.PI) / 4];
        const speed = m === 8 ? 0 : PLAYER.speed;
        const player = playerAt({ aim, vx: Math.sin(move) * speed, vz: Math.cos(move) * speed });
        hero.reset();
        run(hero, player, 0.7);
        const goal = new THREE.Vector3(Math.sin(aim), 0, Math.cos(aim));
        hero.kick('R');
        run(hero, player, FRAME);
        assert.ok(barrelOf(hero).angleTo(goal) < 2 * DEG, `偏了 ${barrelOf(hero).angleTo(goal) / DEG}`);
        run(hero, player, WEAPONS[id].feel.recoil.seconds);
        run(hero, player, 0.25, () => {
          assert.ok(barrelOf(hero).angleTo(goal) < 2 * DEG);
          const { x, y, z } = hero.muzzle('R');
          assert.ok(Math.abs(y - WEAPON.muzzleHeight) < 0.05, `高度 ${y.toFixed(3)}`);
          const ahead = (x - player.x) * goal.x + (z - player.z) * goal.z;
          const aside = (x - player.x) * goal.z - (z - player.z) * goal.x;
          assert.ok(Math.abs(aside) < 0.12, `左右 ${aside.toFixed(3)}`);
          assert.ok(Math.abs(ahead - WEAPONS[id].muzzleAhead) < 0.06, `前方 ${ahead.toFixed(3)}`);
        });
      }
  });

  test(`${id}：停火之後平順收回`, async () => {
    const mesh = await makeMesh();
    const hero = createHero(mesh);
    hero.equip(id);
    const player = playerAt();
    run(hero, player, 0.5);
    const idle = barrelOf(hero);
    hero.kick('R');
    run(hero, player, 0.6);
    assert.ok(Math.abs(barrelOf(hero).y) < 0.05);
    let last = snapshot(mesh);
    run(hero, player, 1.2, () => {
      const now = snapshot(mesh);
      const turn = largestTurn(last, now);
      assert.ok(turn < 0.5, `一格轉了 ${turn.toFixed(2)}`);
      last = now;
    });
    assert.ok(barrelOf(hero).angleTo(idle) < 3 * DEG);
  });

  test(`${id}：後座力往後退，很快回到原位`, async () => {
    const hero = createHero(await makeMesh());
    hero.equip(id);
    const player = playerAt();
    run(hero, player, 0.5);
    hero.kick('R');
    run(hero, player, 0.6);
    const { z } = hero.muzzle('R');
    hero.kick('R');
    let most = 0;
    run(hero, player, WEAPONS[id].feel.recoil.seconds + FRAME, () => (most = Math.max(most, z - hero.muzzle('R').z)));
    assert.ok(most > WEAPONS[id].feel.recoil.back * 0.5, `${most}`);
    assert.ok(Math.abs(hero.muzzle('R').z - z) < 0.004);
  });

  test(`${id}：左手一直握著前面的握把`, { skip }, async () => {
    const mesh = await load();
    const hero = createHero(mesh);
    hero.equip(id);
    for (const speed of [0, PLAYER.speed])
      for (const firing of [false, true]) {
        const player = playerAt({ vz: speed });
        hero.reset();
        run(hero, player, 0.5);
        if (firing) hero.kick('R');
        run(hero, player, 0.4, () => {
          const [elbow, wrist] = ['左ひじ', '左手首'].map((name) => worldPosition(mesh, name));
          const palm = wrist.clone().add(wrist.clone().sub(elbow).setLength(0.055));
          const off = palm.distanceTo(place(hero.guns.R.grip.left));
          assert.ok(off < 0.06, `離了 ${off.toFixed(3)}（速度 ${speed}、射擊 ${firing}）`);
        });
      }
  });
}

test('霰彈槍開火後前護木往後拉一下，再回到原位', async () => {
  const hero = createHero(await makeMesh());
  hero.equip('shotgun');
  const player = playerAt();
  hero.kick('R');
  let back = 0;
  run(hero, player, 0.7, () => (back = Math.min(back, hero.guns.R.slide.position.z)));
  assert.ok(back < -0.05);
  assert.ok(Math.abs(hero.guns.R.slide.position.z) < 1e-6);
});

test('equip 兩次後，手上只有一把新武器；換回雙槍時兩手各一把', async () => {
  const mesh = await makeMesh();
  const hero = createHero(mesh);
  const carried = () => ['左手首', '右手首'].map((name) => mesh.bones.get(name).children.filter((child) => child.name === 'weapon').length);
  assert.deepEqual(carried(), [1, 1]);
  hero.equip('rifle');
  hero.equip('bat');
  assert.deepEqual(carried(), [0, 1]);
  run(hero, playerAt(), 0.1);
  assert.ok(Number.isFinite(hero.muzzle('R').x)); // 近戰為刀身末端
  hero.equip('pistol');
  assert.deepEqual(carried(), [1, 1]);
});

test('每種武器的出場、倒下、慶祝都連續，倒下後武器落在地板上', { skip }, async () => {
  const mesh = await load();
  const hero = createHero(mesh);
  for (const id of OTHERS) {
    hero.equip(id);
    for (const state of ['spawn', 'down', 'cheer']) {
      hero.reset();
      const player = playerAt(state === 'spawn' ? { state, stateTime: 0 } : {});
      if (state !== 'spawn') run(hero, player, 0.4);
      Object.assign(player, { state, stateTime: 0 });
      let last = null;
      const check = () => {
        const now = snapshot(mesh);
        const turn = last ? largestTurn(last, now) : 0;
        assert.ok(turn < 0.6, `${id} ${state} ${player.stateTime.toFixed(2)} 轉了 ${turn.toFixed(2)}`);
        last = now;
      };
      run(hero, player, state === 'spawn' ? 0.6 : 1.7, check);
      if (state === 'down') {
        const { min, max } = new THREE.Box3().setFromObject(hero.guns.R.group.children[0], true);
        assert.ok(min.y > -0.04 && min.y < 0.12 && max.y < 0.4, `${id} 高度 ${min.y.toFixed(3)}～${max.y.toFixed(3)}`);
      } else {
        Object.assign(player, { state: 'active', stateTime: 0 });
        run(hero, player, 0.4, check);
      }
    }
  }
});
