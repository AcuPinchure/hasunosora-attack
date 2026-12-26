// 殭屍的畫面：把規則中的每一隻對應到一個模型複本，消失後留著給下一隻用。
// 模型本身不放進場景，只用來擺姿勢；由 crowd.js 把同一位成員一次畫完，淡入淡出中的是另外一批。
import { ease } from '../anim/motion.js';
import { createZombieActor } from '../anim/zombie.js';
import { ZOMBIE } from '../config.js';
import { clamp, clamp01, wrap } from '../math.js';
import { createCrowd } from './crowd.js';

const MOST = 160; // 複本的上限：試煉最後一階同時 120 隻，加上正在倒下、消失的
const BUSY = 40; // 畫面上超過這麼多隻時，每隻的姿勢隔一格更新一次，位置仍然每格都動
const FROST = { amount: 0.42, color: '#3d5cff' }; // 凍結時染成藍色
const FLASH = { seconds: 0.09, amount: 0.75 };
const TURN = 20; // 被打飛時轉身的速度（rad/s）

// meshes 依 model 編號排列，第一隻直接用原本的模型
// sees(位置) 為是否可能出現在畫面上，看不到的不擺姿勢也不畫
export function createZombieViews(scene, meshes, { sees = () => true } = {}) {
  const crowds = meshes.map((mesh) => createCrowd(scene, mesh));
  const fading = meshes.map((mesh) => createCrowd(scene, mesh, { fading: true }));
  const batches = [...crowds, ...fading];
  const free = meshes.map(() => []);
  const views = new Map(); // 殭屍的 id → 畫面
  let count = 0;
  let behind = 0; // 上一格畫面落後規則多少
  let busy = false;
  let tick = 0;

  function build(model, mesh) {
    count++;
    return { model, mesh, actor: createZombieActor(mesh), shown: null, flash: 0, row: crowds[model].createRow(), posed: false };
  }
  meshes.forEach((mesh, model) => free[model].push(build(model, mesh)));

  function acquire(zombie) {
    let view = free[zombie.model].pop();
    if (!view) {
      if (count >= MOST) discard();
      view = build(zombie.model, meshes[zombie.model].clone());
    }
    view.shown = { ...zombie };
    view.flash = 0;
    view.mesh.setFlash(0);
    view.posed = false;
    view.actor.bind(zombie);
    views.set(zombie.id, view);
    return view;
  }

  // 釋放一個閒置的複本；每種模型的本尊都要留著，之後才能再複製
  function discard() {
    for (const spares of free) {
      const at = spares.findIndex(({ mesh }) => !meshes.includes(mesh));
      if (at < 0) continue;
      spares.splice(at, 1)[0].mesh.dispose();
      count--;
      return;
    }
  }

  function release(id, view) {
    free[view.model].push(view);
    views.delete(id);
  }

  // 畫面上的樣子往規則前進。停頓時 step 為 0，完全不動；停完後一段一段追上
  function follow({ shown }, zombie, step, lag) {
    const share = step + lag > 0 ? step / (step + lag) : 1;
    shown.x += (zombie.x - shown.x) * share;
    shown.z += (zombie.z - shown.z) * share;
    if (lag === 0) [shown.x, shown.z] = [zombie.x, zombie.z];
    shown.heading = wrap(shown.heading + clamp(wrap(zombie.heading - shown.heading), TURN * step));
    // 規則已經換了動作，但畫面還沒追到那一刻時，繼續演原本的
    if (zombie.stateTime >= lag) {
      const { state, stateTime, launched } = zombie;
      Object.assign(shown, { state, launched, stateTime: stateTime - lag });
    } else shown.stateTime += step;
    shown.hold = zombie.hold;
    shown.vanishing = zombie.vanishing === null ? null : Math.max(0, zombie.vanishing - lag);
  }

  const draw = ({ model, mesh, row }) => (mesh.opacity < 1 ? fading : crowds)[model].add(mesh, row);

  return {
    crowds,
    // 這一格畫了幾隻
    get drawn() {
      return batches.reduce((sum, batch) => sum + batch.count, 0);
    },
    get count() {
      return count;
    },

    // dt 為規則前進的時間，lag 為命中停頓讓畫面落後多少
    sync(list, dt, lag) {
      const step = Math.max(0, dt + behind - lag);
      behind = lag;
      tick++;
      let near = 0;
      for (const batch of batches) batch.begin();
      const alive = new Set(list.map(({ id }) => id));
      for (const [id, view] of views) if (!alive.has(id)) release(id, view);
      for (const zombie of list) {
        const view = views.get(zombie.id) ?? acquire(zombie);
        follow(view, zombie, step, lag);
        const { mesh, actor, shown } = view;
        const visible = sees(shown);
        if (visible) near++;
        const rest = busy && view.posed && (zombie.id + tick) % 2 === 0;
        if (actor.update(shown, step, visible ? (rest ? 'keep' : 'pose') : 'hide')) {
          crowds[view.model].pose(mesh, view.row);
          view.posed = true;
        }
        if (!visible) view.posed = false;
        const seen = shown.state === 'appear' ? ease(0, ZOMBIE.appear, shown.stateTime) : 1;
        const opacity = seen * (shown.vanishing === null ? 1 : clamp01(1 - shown.vanishing / ZOMBIE.vanish));
        mesh.setOpacity(opacity);
        if (view.flash <= 0 && zombie.hold?.kind === 'freeze') mesh.setFlash(FROST.amount, FROST.color);
        else mesh.setFlash(FLASH.amount * clamp01(view.flash / FLASH.seconds));
        view.flash = Math.max(0, view.flash - dt); // 停頓時也會退掉
        if (visible && opacity > 0) draw(view);
      }
      for (const batch of batches) batch.end();
      busy = near > BUSY;
    },

    // 被打中：閃白，並往受力的方向仰
    hit(id, heading) {
      const view = views.get(id);
      if (!view) return;
      view.flash = FLASH.seconds;
      view.actor.hit(heading);
    },

    // 先畫一次全部的模型，貼圖與著色器才不會等到遊戲中第一次出現時才準備而卡頓
    warm(render) {
      // 戰鬥中改設定時也會呼叫：只借用閒置的，加在場上的後面，畫完就拿掉
      const spares = free.flatMap(([view]) => view ?? []);
      const before = batches.map(({ count: shown }) => shown);
      for (const view of spares) {
        crowds[view.model].pose(view.mesh, view.row);
        for (const opacity of [0.6, 1]) {
          view.mesh.setOpacity(opacity);
          draw(view);
        }
      }
      for (const batch of batches) batch.end();
      render();
      batches.forEach((batch, i) => batch.trim(before[i]));
    },

    reset() {
      for (const [id, view] of [...views]) release(id, view);
      for (const batch of batches) batch.trim(0);
      behind = 0;
    },
  };
}
