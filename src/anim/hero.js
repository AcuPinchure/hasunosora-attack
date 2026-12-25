// 玩家角色的演出：依規則中的狀態擺出姿勢。
import * as THREE from 'three';
import { COLORS, FEEL } from '../config.js';
import { clamp, clamp01 } from '../math.js';
import { createWeaponModel } from '../render/weapons.js';
import { cheer, down, spawn, title } from './acts.js';
import { measureBody } from './body.js';
import { faceMorphs } from './face.js';
import { createHips, ready, scurry } from './locomotion.js';
import { ease } from './motion.js';
import { applyPose, blendPose } from './pose.js';
import { createSway } from './sway.js';

const SETTLE = 0.1; // 站姿與跑姿之間過渡的秒數
const MOST_TWIST = 1.4; // 瞄準突然反轉時，等骨盆跟上之前上半身最多扭這麼多

const CHANGE = 0.14; // 換動作時，由目前的姿勢接過去的秒數
const FIRING = 0.6; // 開火後維持認真表情的秒數
const HURT = { seconds: 0.25, lean: 0.26, flicker: 0.4, rate: 12 };
const ACT = { spawn, down, cheer, title };

const SIDES = { L: '左', R: '右' };
const GRIP = 0.55; // 握把離手腕多遠（PMD 單位）

// 把槍掛在手腕的骨頭上：槍管沿著前臂，上方為舉槍時朝上的那一側
function holdPistol(mesh, side) {
  const wrist = mesh.bones.get(`${side}手首`);
  for (const old of wrist.children.filter(({ name }) => name === 'pistol')) wrist.remove(old);
  const pistol = createWeaponModel('pistol', COLORS.ayumu);
  const barrel = wrist.position.clone().normalize(); // 相對於手肘，原始姿勢的骨頭都沒有旋轉
  const up = new THREE.Vector3(0, 0, 1).addScaledVector(barrel, -barrel.z).normalize();
  const across = new THREE.Vector3().crossVectors(up, barrel);
  pistol.group.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, barrel));
  pistol.group.position.copy(barrel).multiplyScalar(GRIP);
  pistol.group.scale.setScalar(1 / mesh.group.scale.x);
  pistol.group.name = 'pistol';
  wrist.add(pistol.group);
  return pistol;
}

// 剛開火時很快抬起，再平順放下。結果為 0..1
function recoilAt(t) {
  if (t < FEEL.recoilRise) return t / FEEL.recoilRise;
  const u = (t - FEEL.recoilRise) / (FEEL.recoilSeconds - FEEL.recoilRise);
  return u < 1 ? (1 - u) ** 2 : 0;
}

export function createHero(mesh) {
  const body = measureBody(mesh);
  const sway = createSway(mesh);
  const { group } = mesh;
  let hips = null;
  let clock = 0;
  let running = 0; // 0 為站著，1 為跑步
  let turning = 0;
  const guns = { L: holdPistol(mesh, '左'), R: holdPistol(mesh, '右') };
  let state = null;
  let from = null; // 換動作之前的姿勢
  let hurtTime = Infinity;
  const skin = group.children[0];
  const fired = { L: Infinity, R: Infinity }; // 距離上次開火的時間

  // 讓開火的手臂往上抬，並更新槍口閃光
  function fire(pose, dt) {
    for (const [hand, side] of Object.entries(SIDES)) {
      const t = fired[hand];
      const [rx, ry, rz] = pose.bones[`${side}腕`];
      pose.bones[`${side}腕`] = [rx - FEEL.recoil * recoilAt(t), ry, rz];
      guns[hand].flash.visible = t < FEEL.flashSeconds;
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

  return {
    guns,
    group,
    body,

    // 開火：下一次 update 就舉平雙槍，並看得到槍口閃光
    kick(hand) {
      fired[hand] = 0;
      guns[hand].flash.rotation.z = Math.random() * Math.PI;
      guns[hand].flash.scale.setScalar(0.85 + Math.random() * 0.4);
    },

    // 受傷：疊加在目前的動作上，不影響腳步與瞄準
    hurt() {
      hurtTime = 0;
    },

    // 槍口目前的世界座標
    muzzle: (hand) => guns[hand].muzzle.getWorldPosition(new THREE.Vector3()),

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
      const raised = 1 - ease(FEEL.raisedSeconds, FEEL.raisedSeconds + FEEL.lowerSeconds, Math.min(fired.L, fired.R));
      const context = { body, ...step, turning, raised, twist: clamp(step.twist, MOST_TWIST) };
      const share = running * running * (3 - 2 * running);
      if (state !== player.state) {
        from = state && this.pose;
        state = player.state;
      }
      let pose = ACT[state]?.(player.stateTime, context) ?? blendPose(ready(clock, context), scurry(context), share);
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
