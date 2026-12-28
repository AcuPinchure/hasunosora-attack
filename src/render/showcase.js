// 選角色：拿著武器站在舞台上，拖曳可以左右轉；選定時轉一圈，笑開來。
import { showMorphs } from '../anim/face.js';
import { createHero } from '../anim/hero.js';
import { ease } from '../anim/motion.js';
import { createConfirm } from './confirm.js';

const TURN = 0.01; // 拖曳 1px 轉多少弧度
const START = 0; // 一開始面向正前方

// set 為共用的舞台，見 set.js
export function createShowcase({ places: { characters: place }, tint }) {
  let hero = null;
  let shown = null;
  let time = 0;
  let yaw = START;
  let glad = false; // 選定之後一直笑著，直到離開
  const confirm = createConfirm();
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null, air: 0, cast: null };

  return {
    get character() {
      return shown;
    },
    get yaw() {
      return yaw;
    },
    // mesh 為角色的模型，這裡用自己的複本
    show(id, mesh, { color, weapon }) {
      if (shown !== id) {
        hero?.dispose();
        const own = mesh.clone();
        own.group.children[0].castShadow = true;
        hero = createHero(own, { color });
        place.add(hero.group);
        shown = id;
        time = 0;
        yaw = START;
        confirm.reset();
      }
      tint(color);
      glad = false;
      hero.equip(weapon);
    },
    // 滑出畫面後釋放
    clear() {
      hero?.dispose();
      hero = shown = null;
      glad = false;
      confirm.reset();
    },
    rotate(dx) {
      yaw += dx * TURN;
    },
    zoom() {},

    // 選定：轉一圈。update 在演完的那一次回傳 true
    confirm() {
      confirm.start();
      glad = true;
    },
    get confirming() {
      return confirm.active;
    },

    update(dt) {
      const done = confirm.update(dt);
      if (!hero) return done;
      time += dt;
      player.aim = yaw;
      player.spin = confirm.angle;
      player.face = showMorphs(time, glad, shown);
      hero.update(player, dt);
      hero.group.scale.setScalar(0.1 * ease(-0.12, 0.16, time)); // 跳出來
      return done;
    },
  };
}
