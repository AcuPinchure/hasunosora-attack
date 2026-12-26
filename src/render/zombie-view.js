// 殭屍的畫面：把規則中的每一隻對應到一個模型複本，消失後留著給下一隻用。
import { ease } from '../anim/motion.js';
import { createZombieActor } from '../anim/zombie.js';
import { ZOMBIE } from '../config.js';
import { clamp, clamp01, wrap } from '../math.js';

const MOST = 44; // 複本的上限：場上最多 24 隻，加上同時倒下、正在消失的
const FROST = { amount: 0.42, color: '#3d5cff' }; // 凍結時染成藍色
const FLASH = { seconds: 0.09, amount: 0.75 };
const TURN = 20; // 被打飛時轉身的速度（rad/s）

// meshes 依 model 編號排列，第一隻直接用原本的模型
export function createZombieViews(scene, meshes) {
  const free = meshes.map(() => []);
  const views = new Map(); // 殭屍的 id → 畫面
  let count = 0;
  let behind = 0; // 上一格畫面落後規則多少

  function build(model, mesh) {
    mesh.group.visible = false;
    mesh.group.children[0].castShadow = true;
    scene.add(mesh.group);
    count++;
    return { model, mesh, actor: createZombieActor(mesh), shown: null, flash: 0 };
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
    view.mesh.group.visible = true;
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
    view.mesh.group.visible = false;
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

  return {
    get count() {
      return count;
    },

    // dt 為規則前進的時間，lag 為命中停頓讓畫面落後多少
    sync(list, dt, lag) {
      const step = Math.max(0, dt + behind - lag);
      behind = lag;
      const alive = new Set(list.map(({ id }) => id));
      for (const [id, view] of views) if (!alive.has(id)) release(id, view);
      for (const zombie of list) {
        const view = views.get(zombie.id) ?? acquire(zombie);
        follow(view, zombie, step, lag);
        const { mesh, actor, shown } = view;
        actor.update(shown, step);
        const seen = shown.state === 'appear' ? ease(0, ZOMBIE.appear, shown.stateTime) : 1;
        const opacity = seen * (shown.vanishing === null ? 1 : clamp01(1 - shown.vanishing / ZOMBIE.vanish));
        mesh.setOpacity(opacity);
        mesh.group.children[0].castShadow = opacity > 0.5;
        if (view.flash <= 0 && zombie.hold?.kind === 'freeze') mesh.setFlash(FROST.amount, FROST.color);
        else mesh.setFlash(FLASH.amount * clamp01(view.flash / FLASH.seconds));
        view.flash = Math.max(0, view.flash - dt); // 停頓時也會退掉
      }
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
      const all = free.flat();
      for (const opacity of [0.5, 1]) {
        for (const { mesh } of all) {
          mesh.group.visible = true;
          mesh.setOpacity(opacity);
        }
        render();
      }
      for (const { mesh } of all) mesh.group.visible = false;
    },

    reset() {
      for (const [id, view] of [...views]) release(id, view);
      behind = 0;
    },
  };
}
