// 玩家角色的演出：依規則中的狀態擺出姿勢。
import * as THREE from 'three';
import { FEEL } from '../config.js';
import { clamp, clamp01 } from '../math.js';
import { createPistol } from '../render/pistol.js';
import { measureBody } from './body.js';
import { createHips, ready, scurry } from './locomotion.js';
import { applyPose, blendPose } from './pose.js';
import { createSway } from './sway.js';

const SETTLE = 0.1; // 站姿與跑姿之間過渡的秒數
const MOST_TWIST = 1.4; // 瞄準突然反轉時，等骨盆跟上之前上半身最多扭這麼多

const SIDES = { L: '左', R: '右' };
const GRIP = 0.55; // 握把離手腕多遠（PMD 單位）

// 把槍掛在手腕的骨頭上：槍管沿著前臂，上方為舉槍時朝上的那一側
function holdPistol(mesh, side) {
  const wrist = mesh.bones.get(`${side}手首`);
  for (const old of wrist.children.filter(({ name }) => name === 'pistol')) wrist.remove(old);
  const pistol = createPistol();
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

  return {
    guns,
    group,
    body,

    // 開火：下一次 update 就看得到槍口閃光
    kick(hand) {
      fired[hand] = 0;
      guns[hand].flash.rotation.z = Math.random() * Math.PI;
      guns[hand].flash.scale.setScalar(0.85 + Math.random() * 0.4);
    },

    // 槍口目前的世界座標
    muzzle: (hand) => guns[hand].muzzle.getWorldPosition(new THREE.Vector3()),

    // 移到新的位置重新開始，不從上一個姿勢接續
    reset() {
      hips = null;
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
      const context = { body, ...step, turning, twist: clamp(step.twist, MOST_TWIST) };
      const share = running * running * (3 - 2 * running);
      const pose = blendPose(ready(clock, context), scurry(context), share);

      group.position.set(player.x, 0, player.z);
      group.rotation.y = step.hips;
      fire(pose, dt);
      applyPose(mesh, pose);
      group.updateMatrixWorld(true);
      sway.update(dt, group);
      this.pose = pose;
    },
  };
}
