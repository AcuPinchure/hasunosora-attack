// 選武器：拖曳轉到任何角度、縮放，沒有操作時慢慢自轉。
import * as THREE from 'three';
import { clamp } from '../math.js';
import { createConfirm } from './confirm.js';
import { createWeaponModel } from './weapons.js';

const MIDDLE = 0.93; // 武器的中心離圓台多高
const SIZE = 0.98; // 武器放進這個半徑的球裡：小的放大，長的縮小
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 1.0, 0, 'XYZ')); // 槍口朝右前方
const TURN = 0.008; // 拖曳 1px 轉多少弧度
const SPIN = 0.45; // 自轉的速度（弧度／秒）
const REST = 2; // 放開後多久才開始自轉
const [SMALLEST, NORMAL, LARGEST] = [0.7, 1, 2.3]; // 縮放的範圍，以鏡頭放大，武器不會靠近鏡頭

// 每種武器展示幾把、怎麼擺（位置與水平轉角）；沒列出的只有一把。雙槍一前一後，槍口微微張開
const SETS = {
  pistol: [
    { at: [0.1, 0.075, 0.06], yaw: 0.16 },
    { at: [-0.1, -0.075, -0.06], yaw: -0.16 },
  ],
};
const ALONE = [{ at: [0, 0, 0], yaw: 0 }];

const RIGHT = new THREE.Vector3(1, 0, 0);
const UP = new THREE.Vector3(0, 1, 0);
const turn = new THREE.Quaternion();

// set 為共用的舞台，見 set.js
export function createPreview({ places: { weapons: place }, tint }) {
  const pivot = new THREE.Group();
  pivot.position.y = MIDDLE;
  place.add(pivot);
  const display = new THREE.Group();
  pivot.add(display);
  let models = [];
  let weapon = null;
  let scale = NORMAL;
  let rest = 0; // 還要停多久才自轉
  const confirm = createConfirm({ hold: 0, fade: 1, dark: 0.5 }); // 進入地圖前淡出
  const start = new THREE.Quaternion(); // 選定時的角度

  function reset() {
    pivot.quaternion.copy(FACING);
    scale = NORMAL;
    rest = 0;
    confirm.reset();
  }

  return {
    pivot,
    get weapon() {
      return weapon;
    },
    get scale() {
      return scale;
    },

    // 展示一種武器。只換顏色時保留目前的角度
    show(id, color) {
      if (id === weapon) for (const model of models) model.setColor(color);
      else {
        for (const model of models) model.dispose();
        weapon = id;
        // 先放在原點，才能量出原本的大小
        pivot.quaternion.identity();
        display.position.set(0, 0, 0);
        display.scale.setScalar(1);
        models = (SETS[id] ?? ALONE).map(({ at, yaw }) => {
          const model = createWeaponModel(id, color);
          model.group.position.set(...at);
          model.group.rotation.y = yaw;
          display.add(model.group);
          return model;
        });
        // 看不見的槍口閃光不算在內
        const box = new THREE.Box3();
        const [x, y] = [place.position.x, pivot.position.y];
        place.position.x = pivot.position.y = 0;
        display.updateWorldMatrix(true, true);
        for (const { group, flash } of models) for (const part of group.children) if (part.isMesh && part !== flash) box.expandByObject(part);
        place.position.x = x;
        pivot.position.y = y;
        const center = box.getCenter(new THREE.Vector3());
        const size = SIZE / box.getSize(new THREE.Vector3()).multiplyScalar(0.5).length();
        display.scale.setScalar(size);
        display.position.copy(center).multiplyScalar(-size);
        reset();
      }
      tint(color);
    },

    // 拖曳：以畫面的左右與上下為軸，才能轉到任何角度
    rotate(dx, dy) {
      pivot.quaternion.premultiply(turn.setFromAxisAngle(UP, dx * TURN)).premultiply(turn.setFromAxisAngle(RIGHT, dy * TURN)).normalize();
      rest = REST;
    },
    zoom(factor) {
      scale = Math.max(SMALLEST, Math.min(LARGEST, scale * factor));
      rest = REST;
    },
    reset,

    // 選定：轉一圈。update 在演完的那一次回傳 true
    confirm() {
      start.copy(pivot.quaternion);
      confirm.start();
    },
    get shade() {
      return confirm.shade;
    },
    get confirming() {
      return confirm.active;
    },

    update(dt) {
      if (confirm.active) {
        const done = confirm.update(dt);
        pivot.quaternion.copy(start).premultiply(turn.setFromAxisAngle(UP, confirm.angle));
        return done;
      }
      const spinning = Math.max(0, dt - rest);
      rest = Math.max(0, rest - dt);
      if (spinning > 0) pivot.quaternion.premultiply(turn.setFromAxisAngle(UP, clamp(spinning, 0.1) * SPIN)).normalize();
      return false;
    },
  };
}

// 一指（或滑鼠）拖曳旋轉，雙指縮放，滾輪縮放
export function createOrbitInput(element, preview) {
  const fingers = new Map(); // 手指 → 目前的位置
  let enabled = false;

  // 所有手指的中心，以及離中心的平均距離
  function gather() {
    const all = [...fingers.values()];
    const [x, y] = ['x', 'y'].map((axis) => all.reduce((sum, at) => sum + at[axis], 0) / all.length);
    return { x, y, spread: all.reduce((sum, at) => sum + Math.hypot(at.x - x, at.y - y), 0) / all.length };
  }

  element.addEventListener('pointerdown', ({ pointerId, clientX, clientY }) => {
    if (!enabled) return;
    fingers.set(pointerId, { x: clientX, y: clientY });
    element.setPointerCapture?.(pointerId); // 拖到按鈕上面也不中斷
  });
  element.addEventListener('pointermove', ({ pointerId, clientX, clientY }) => {
    if (!fingers.has(pointerId)) return;
    const before = gather();
    fingers.set(pointerId, { x: clientX, y: clientY });
    const after = gather();
    preview.rotate(after.x - before.x, after.y - before.y);
    if (before.spread > 1 && after.spread > 1) preview.zoom(after.spread / before.spread);
  });
  for (const type of ['pointerup', 'pointercancel']) element.addEventListener(type, ({ pointerId }) => fingers.delete(pointerId));
  element.addEventListener('wheel', (event) => {
    if (!enabled) return;
    event.preventDefault();
    preview.zoom(Math.exp(-event.deltaY * 0.002));
  }, { passive: false });

  return {
    get enabled() {
      return enabled;
    },
    set enabled(value) {
      enabled = value;
      fingers.clear();
    },
  };
}
