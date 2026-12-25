// 玩家角色的演出：依規則中的狀態擺出姿勢。
import * as THREE from 'three';
import { COLORS, FEEL, WEAPONS } from '../config.js';
import { clamp, clamp01 } from '../math.js';
import { createWeaponModel } from '../render/weapons.js';
import { cheer, down, spawn, title } from './acts.js';
import { PALM } from './arms.js';
import { measureBody } from './body.js';
import { faceMorphs } from './face.js';
import { CARRY, holdWeapon, raisedAt, recoilAt } from './hold.js';
import { createHips, ready, scurry } from './locomotion.js';
import { ease, wave } from './motion.js';
import { applyPose, blendPose, rigOf } from './pose.js';
import { createSway } from './sway.js';

const SETTLE = 0.1; // 站姿與跑姿之間過渡的秒數
const MOST_TWIST = 1.4; // 瞄準突然反轉時，等骨盆跟上之前上半身最多扭這麼多

const CHANGE = 0.14; // 換動作時，由目前的姿勢接過去的秒數
const FIRING = 0.6; // 開火後維持認真表情的秒數
const HURT = { seconds: 0.25, lean: 0.26, flicker: 0.4, rate: 12 };
const ACT = { spawn, down, cheer, title };

const SIDES = { L: '左', R: '右' };
const PUMP = { from: 0.14, seconds: 0.34, length: 0.085 }; // 霰彈槍開火後拉前護木

// 把武器掛在手腕的骨頭上：槍管沿著前臂，上方為舉槍時朝上的那一側。tilt 為再往上抬的角度
function attach(mesh, side, id, color) {
  const wrist = mesh.bones.get(`${side}手首`);
  const weapon = createWeaponModel(id, color);
  const { scale, tilt } = CARRY[id];
  const barrel = wrist.position.clone().normalize(); // 相對於手肘，原始姿勢的骨頭都沒有旋轉
  const up = new THREE.Vector3(0, 0, 1).addScaledVector(barrel, -barrel.z).normalize();
  const across = new THREE.Vector3().crossVectors(up, barrel);
  weapon.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, barrel)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-tilt, 0, 0)));
  weapon.group.position.copy(barrel).multiplyScalar(PALM);
  weapon.group.scale.setScalar(scale / mesh.group.scale.x);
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
  let clock = 0;
  let running = 0; // 0 為站著，1 為跑步
  let turning = 0;
  const guns = {}; // 雙槍為 L、R，其他武器只有 R
  let weapon = null;
  let state = null;
  let from = null; // 換動作之前的姿勢
  let hurtTime = Infinity;
  const skin = group.children[0];
  const fired = { L: Infinity, R: Infinity }; // 距離上次開火的時間

  // 讓開火的手臂往上抬，並更新槍口閃光與前護木
  function fire(pose, dt) {
    for (const [hand, { flash, slide }] of Object.entries(guns)) {
      const t = fired[hand];
      if (weapon === 'pistol') {
        const [rx, ry, rz] = pose.bones[`${SIDES[hand]}腕`];
        pose.bones[`${SIDES[hand]}腕`] = [rx - FEEL.recoil * recoilAt(t), ry, rz];
      }
      if (flash) flash.visible = t < FEEL.flashSeconds;
      if (slide) slide.position.z = -PUMP.length * Math.sin(Math.PI * clamp01((t - PUMP.from) / PUMP.seconds)) ** 2;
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

  // 換成另一種武器，原本的模型一併移除
  function equip(id) {
    if (id === weapon) return;
    const rig = rigOf(mesh);
    detach(mesh);
    weapon = id;
    delete guns.L;
    guns.R = attach(mesh, '右', id, color);
    if (id === 'pistol') guns.L = attach(mesh, '左', id, color);
    const { group: held, grip } = guns.R;
    rig.mount = id === 'pistol' ? null : { at: held.position, turn: held.quaternion, scale: held.scale.x, left: grip.left?.position ?? null };
  }
  equip('pistol');

  return {
    guns,
    equip,
    group,
    body,

    // 開火：下一次 update 就舉平雙槍，並看得到槍口閃光
    kick(hand) {
      fired[hand] = 0;
      guns[hand].flash.rotation.z = Math.random() * Math.PI;
      guns[hand].flash.scale.setScalar(guns[hand].flashSize * (0.85 + Math.random() * 0.4));
    },

    // 受傷：疊加在目前的動作上，不影響腳步與瞄準
    hurt() {
      hurtTime = 0;
    },

    // 槍口（近戰為刀身末端）目前的世界座標
    muzzle: (hand) => (guns[hand].muzzle ?? guns[hand].blade.to).getWorldPosition(new THREE.Vector3()),

    // 移到新的位置重新開始，不從上一個姿勢接續
    reset() {
      hips = state = from = null;
      hurtTime = Infinity;
      running = turning = 0;
      fired.L = fired.R = Infinity;
      sway.moved();
    },

    update(player, dt) {
      clock += dt;
      hips ??= createHips(player.aim);
      const step = hips.update(dt, player);
      const toward = (now, goal) => now + clamp(goal - now, dt / SETTLE);
      running = toward(running, clamp01(step.speed));
      turning = toward(turning, step.turning ? 1 : 0);
      const raised = raisedAt(weapon, Math.min(fired.L, fired.R));
      const context = { body, weapon, ...step, turning, raised, twist: clamp(step.twist, MOST_TWIST) };
      const share = running * running * (3 - 2 * running);
      if (state !== player.state) {
        from = state && this.pose;
        state = player.state;
      }
      let pose = ACT[state]?.(player.stateTime, context) ?? blendPose(ready(clock, context), scurry(context), share);
      pose.hands = holdWeapon(weapon, {
        state, stateTime: player.stateTime, raised, running: share,
        sway: share * wave(step.phase, 0.5), kick: weapon === 'pistol' ? 0 : recoilAt(fired.R, WEAPONS[weapon].recoil?.seconds),
      });
      if (from && player.stateTime < CHANGE) pose = blendPose(from, pose, ease(0, CHANGE, player.stateTime));
      else from = null;
      pose = { ...pose, bones: { ...pose.bones } }; // 以下會修改

      group.position.set(player.x, 0, player.z);
      group.rotation.y = step.hips;
      fire(pose, dt);
      flinch(pose, dt);
      const firing = Math.min(fired.L, fired.R) < FIRING;
      pose.morphs = faceMorphs({ state, stateTime: player.stateTime, firing, hurtTime, clock });
      applyPose(mesh, pose);
      group.updateMatrixWorld(true);
      sway.update(dt, group);
      this.pose = pose;
    },
  };
}
