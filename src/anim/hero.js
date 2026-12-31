// 玩家角色的演出：依規則中的狀態擺出姿勢。
import * as THREE from 'three';
import { COLORS, FEEL, MELEE, PUMP, WEAPONS } from '../config.js';
import { clamp, clamp01 } from '../math.js';
import { createWeaponModel } from '../render/weapons.js';
import { cheer, down, spawn, title } from './acts.js';
import { PALM } from './arms.js';
import { measureBody } from './body.js';
import { castPose } from './cast.js';
import { faceMorphs } from './face.js';
import { CARRY, DUAL, holdWeapon, raisedAt, recoilAt } from './hold.js';
import { createHips, ready, scurry } from './locomotion.js';
import { cutting, lengthOf, passing, recovered, swing } from './melee.js';
import { ease, wave } from './motion.js';
import { applyPose, blendPose, rigOf } from './pose.js';
import { createSway } from './sway.js';

const SETTLE = 0.1; // 站姿與跑姿之間過渡的秒數
const MOST_TWIST = 1.4; // 瞄準突然反轉時，等骨盆跟上之前上半身最多扭這麼多

const CHANGE = 0.14; // 換動作時，由目前的姿勢接過去的秒數
const STRIKE = 0.035; // 近戰出招要立刻看到
const HURRY = 0.6; // 站穩後邊跑邊收招時，收招加快多少
const HURT = { seconds: 0.25, lean: 0.26, flicker: 0.4, rate: 12 };
const ACT = { spawn, down, cheer, title };

export const FAT = 1.7;
const SWAP = 0.22; // 途中換武器時，手臂由原本的角度接過去的秒數
const ARM = ['腕', 'ひじ', '手首'].flatMap((part) => [`左${part}`, `右${part}`]);
const LEVEL = 5; // 放大的武器最低揮到幾度
const SIDES = { L: '左', R: '右' };

// 把武器掛在手腕的骨頭上：槍管沿著前臂，上方為舉槍時朝上的那一側。tilt 為再往上抬的角度
function attach(mesh, side, id, color, big = 1) {
  const wrist = mesh.bones.get(`${side}手首`);
  const weapon = createWeaponModel(id, color);
  const { scale, tilt, low = 0 } = CARRY[id];
  const barrel = wrist.position.clone().normalize(); // 相對於手肘，原始姿勢的骨頭都沒有旋轉
  const up = new THREE.Vector3(0, 0, 1).addScaledVector(barrel, -barrel.z).normalize();
  const across = new THREE.Vector3().crossVectors(up, barrel);
  weapon.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, barrel)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, 0, 0)));
  weapon.group.position.copy(barrel).multiplyScalar(PALM).addScaledVector(up, -low);
  // 放大的武器另外加粗，看起來才有份量
  weapon.group.scale.set(big > 1 ? FAT : 1, big > 1 ? FAT : 1, 1).multiplyScalar((scale * big) / mesh.group.scale.x);
  weapon.group.name = 'weapon';
  weapon.group.userData.dispose = weapon.dispose;
  wrist.add(weapon.group);
  return weapon;
}

function detach(mesh) {
  for (const side of Object.values(SIDES))
    for (const old of mesh.bones.get(`${side}手首`).children.filter(({ name }) => name === 'weapon')) old.userData.dispose();
}

export function createHero(mesh, { color = COLORS.ayumu } = {}) {
  const body = measureBody(mesh);
  const sway = createSway(mesh);
  const { group } = mesh;
  let hips = null;
  let aimed = 0;
  let clock = 0;
  let running = 0; // 0 為站著，1 為跑步
  let turning = 0;
  const guns = {}; // 雙槍與機槍為 L、R，其他武器只有 R
  let weapon = null;
  let size = 1; // 武器放大幾倍
  let swap = null; // 剛換武器：{ time, turns }，turns 為手臂原本的角度
  let state = null;
  let strike = null; // 近戰的一擊，收招也算在內：{ swing, time, lag, legs }。legs 為腳已經跑起來的程度
  let seen = null; // 已經開始演出的一擊
  let from = null; // 換動作之前的姿勢
  let since = 0; // 換動作之後過了多久
  let change = CHANGE;
  let hurtTime = Infinity;
  let stowed = 0; // 還要收起武器多久
  const skin = group.children[0];
  const fired = { L: Infinity, R: Infinity }; // 距離上次開火的時間

  // 讓開火的手臂往上抬，並更新槍口閃光與前護木
  function fire(pose, dt) {
    const { recoil } = WEAPONS[weapon].feel ?? {};
    for (const [hand, { flash, slide, barrels }] of Object.entries(guns)) {
      const t = fired[hand];
      if (DUAL.has(weapon)) {
        const [rx, ry, rz] = pose.bones[`${SIDES[hand]}腕`];
        pose.bones[`${SIDES[hand]}腕`] = [rx - recoil.rise * recoilAt(t, recoil.seconds), ry, rz];
      }
      if (flash) flash.visible = t < FEEL.flashSeconds;
      if (slide) slide.position.z = -PUMP.length * Math.sin(Math.PI * clamp01((t - PUMP.from) / PUMP.seconds)) ** 2;
      if (barrels) barrels.rotation.z += dt * (t < 0.2 ? 38 : 6); // 槍管一直轉，開火時更快
      fired[hand] += dt;
    }
  }

  // 受傷：上半身往後一仰，手臂往回補上同樣的角度，槍仍指向原本的方向；身體閃爍
  function flinch(pose, dt) {
    skin.visible = hurtTime >= HURT.flicker || Math.floor(hurtTime * HURT.rate * 2) % 2 === 1;
    const lean = HURT.lean * ease(0, 0.05, hurtTime) * (1 - ease(0.08, HURT.seconds, hurtTime));
    if (lean > 0)
      for (const [name, change] of [['上半身', -lean], ['頭', lean * 0.5], ['左腕', lean], ['右腕', lean]]) {
        const [rx, ry, rz] = pose.bones[name];
        pose.bones[name] = [rx + change, ry, rz];
      }
    hurtTime += dt;
  }

  // 近戰的姿勢，做完收招後回傳 null。plain 為平時的姿勢
  function attack(now, { swing: current }, dt, lag, share, context, plain) {
    const { step } = now.swing;
    if (current === now.swing) [now.time, now.lag] = [current.time, lag];
    else now.time += dt;
    // 站穩後就能走：腳立刻跑起來，上半身加快收招
    if (now.time > MELEE.lock) {
      now.hurry += HURRY * share * dt;
      now.legs = clamp01(now.legs + (share > 0.1 ? dt : -dt) / 0.12);
    }
    const t = Math.max(0, now.time - now.lag) + now.hurry;
    if (t >= lengthOf(weapon, step)) {
      strike = null;
      return null;
    }
    now.pose = t; // 姿勢演到哪裡
    const pose = swing(weapon, step, passing(step, t, now.legs), size > 1 ? { ...context, lowest: LEVEL } : context);
    const back = recovered(weapon, step, t);
    const { feet, y, z } = blendPose(pose, plain, Math.max(back, now.legs));
    return { ...blendPose(pose, plain, back), feet, y, z };
  }

  // 換成另一種武器，原本的模型一併移除
  function equip(id, big = 1) {
    if (id === weapon && big === size) return;
    const rig = rigOf(mesh);
    detach(mesh);
    weapon = id;
    size = big;
    if (strike) [from, change, since] = [api.pose, CHANGE, 0]; // 揮到一半換掉，由目前的姿勢接回去
    // 手臂的角度由武器的位置算出來，不在姿勢裡，要另外記住
    if (hips) swap = { time: 0, turns: ARM.map((name) => mesh.bones.get(name).quaternion.clone()) };
    strike = null;
    delete guns.L;
    guns.R = attach(mesh, '右', id, color, big);
    if (DUAL.has(id)) guns.L = attach(mesh, '左', id, color);
    const { group: held, grip } = guns.R;
    rig.mount = DUAL.has(id) ? null : { at: held.position, turn: held.quaternion, scale: held.scale.z, left: grip.left?.position ?? null };
  }
  const api = {
    guns,
    equip,
    group,
    mesh,
    body,
    // 上半身目前朝向哪裡
    facing: () => aimed,

    // 開火：下一次 update 就舉平雙槍，並看得到槍口閃光
    kick(hand) {
      if (!guns[hand]?.flash) return; // 大招剛結束的那一格，手上還沒換回來
      fired[hand] = 0;
      guns[hand].flash.rotation.z = Math.random() * Math.PI;
      guns[hand].flash.scale.setScalar(WEAPONS[weapon].feel.flash * (0.85 + Math.random() * 0.4));
    },

    // 受傷：疊加在目前的動作上，不影響腳步與瞄準
    hurt() {
      hurtTime = 0;
    },

    // 槍口（近戰為刀身末端）目前的世界座標
    muzzle: (hand) => ((guns[hand] ?? guns.R).muzzle ?? guns.R.blade.to).getWorldPosition(new THREE.Vector3()),

    // 連同模型一起釋放
    dispose() {
      detach(mesh);
      mesh.dispose();
    },

    // 骨頭目前的世界座標，給握在手上的道具與特效使用
    bone: (name) => mesh.bones.get(name).getWorldPosition(new THREE.Vector3()),

    // 移到新的位置重新開始，不從上一個姿勢接續
    reset() {
      hips = state = strike = from = swap = null;
      hurtTime = Infinity;
      stowed = 0;
      running = turning = 0;
      fired.L = fired.R = Infinity;
      sway.moved();
    },

    // 刀身兩端目前的世界座標，只有近戰武器有
    blade() {
      const [from, to] = [guns.R.blade.from, guns.R.blade.to].map((node) => node.getWorldPosition(new THREE.Vector3()));
      return { from, to, big: size };
    },

    // 正在揮出，要畫刀光
    get cutting() {
      return strike !== null && cutting(weapon, strike.swing.step, strike.pose);
    },

    // lag 為命中停頓累積的秒數：只有揮擊的姿勢晚一點，規則的時間照常走
    update(player, dt, lag = 0) {
      clock += dt;
      hips ??= createHips(player.aim);
      const step = hips.update(dt, player);
      const toward = (now, goal) => now + clamp(goal - now, dt / SETTLE);
      running = toward(running, clamp01(step.speed));
      turning = toward(turning, step.turning ? 1 : 0);
      const raised = raisedAt(weapon, Math.min(fired.L, fired.R));
      const context = { body, weapon, ...step, turning, raised, twist: clamp(step.twist, MOST_TWIST) };
      const share = running * running * (3 - 2 * running);
      since += dt;
      const { cast } = player;
      const doing = cast ? 'cast' : player.state;
      if (state !== doing) {
        from = state && this.pose;
        [change, since] = [CHANGE, Math.min(cast?.time ?? player.stateTime, dt)];
        state = doing;
        strike = null;
      }
      // 大招時收起武器，手回到定位後才拿出來
      stowed = cast ? CHANGE / 2 : stowed - dt;
      for (const { group: held } of Object.values(guns)) held.visible = stowed <= 0;
      if (player.swing && player.swing !== seen && guns.R.blade) { // 換武器的那一格手上可能還是槍，下一格再開始揮
        seen = player.swing;
        from = this.pose;
        [change, since] = [STRIKE, player.swing.time];
        strike = { swing: player.swing, time: 0, lag: 0, legs: 0, hurry: 0, pose: 0 };
      }
      let pose = (cast ? castPose(cast.id, cast.time, context, player.air) : ACT[state]?.(player.stateTime, context)) ?? blendPose(ready(clock, context), scurry(context), share);
      if (cast?.moves) pose.feet = blendPose(pose, scurry(context), share).feet; // 邊跳邊走
      pose.hands = cast ? [] : holdWeapon(weapon, {
        state, stateTime: player.stateTime, raised, running: share,
        sway: share * wave(step.phase, 0.5), kick: DUAL.has(weapon) ? 0 : recoilAt(fired.R, WEAPONS[weapon].feel?.recoil.seconds),
      });
      if (strike) pose = attack(strike, player, dt, lag, share, context, pose) ?? pose;
      if (from && since < change) pose = blendPose(from, pose, change === STRIKE ? since / change : ease(0, change, since));
      else from = null;
      pose = { ...pose, bones: { ...pose.bones } }; // 以下會修改

      aimed = player.aim;
      group.position.set(player.x, 0, player.z);
      group.rotation.y = step.hips + (pose.turn ?? 0) + (player.spin ?? 0); // spin：發動動畫裡全身的轉圈
      fire(pose, dt);
      flinch(pose, dt);
      const firing = strike !== null || Math.min(fired.L, fired.R) < (WEAPONS[weapon].raised ?? FEEL.raisedSeconds) + FEEL.lowerSeconds; // 手放下來之前都是生氣的表情
      pose.morphs = player.face ?? faceMorphs({ state, stateTime: player.stateTime, firing, hurtTime, clock });
      applyPose(mesh, pose);
      if (swap) {
        const at = ease(0, SWAP, (swap.time += dt));
        ARM.forEach((name, i) => mesh.bones.get(name).quaternion.slerpQuaternions(swap.turns[i], mesh.bones.get(name).quaternion.clone(), at));
        if (at >= 1) swap = null;
      }
      group.updateMatrixWorld(true);
      sway.update(dt, group);
      this.pose = pose;
    },
  };
  equip('pistol');
  return api;
}
