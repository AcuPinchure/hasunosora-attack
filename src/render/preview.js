// 武器展示台：拖曳轉到任何角度、縮放，沒有操作時慢慢自轉。
// 和遊戲共用同一個 renderer，但有自己的場景與鏡頭。
import * as THREE from 'three';
import { clamp } from '../math.js';
import { createConfirm } from './confirm.js';
import { toon } from './toon.js';
import { createWeaponModel } from './weapons.js';

const FOV = 26;
const DISTANCE = 8;
const TILT = 0.2; // 鏡頭略微俯視的角度
const CENTER = { x: 0.2, y: 0.12 }; // 武器在畫面中的位置（-1..1），左側與下方留給介面
const FIT = 0.9; // 武器最多佔這塊區域的比例
const FACING = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.12, 1.0, 0, 'XYZ')); // 槍口朝右前方
const TURN = 0.008; // 拖曳 1px 轉多少弧度
const SPIN = 0.45; // 自轉的速度（弧度／秒）
const REST = 2; // 放開後多久才開始自轉
const [SMALLEST, NORMAL, LARGEST] = [1, 1.4, 3.2]; // 最小時轉到任何角度都看得完整；平時橫放，可以大一點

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

export function createBackdrop() {
  // 由上而下的漸層。不受光照影響
  const geometry = new THREE.PlaneGeometry(40, 16, 1, 1);
  const [top, bottom] = [new THREE.Color('#e9f2fc'), new THREE.Color('#9fbde0')];
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([top, top, bottom, bottom].flatMap((color) => color.toArray()), 3));
  const wall = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  wall.position.z = -6;
  return wall;
}

export function createPreview(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 40);
  camera.position.set(0, Math.sin(TILT) * DISTANCE, Math.cos(TILT) * DISTANCE);
  camera.lookAt(0, 0, 0);

  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.position.set(0.9, 5, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.02;
  sun.shadow.intensity = 0.45;
  Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 12 });

  // 武器後方的大圓與腳下的圓台，邊緣用代表色
  const halo = new THREE.Mesh(new THREE.CircleGeometry(1.06, 64), new THREE.MeshBasicMaterial());
  halo.quaternion.copy(camera.quaternion);
  halo.position.set(0, 0, -2).applyQuaternion(camera.quaternion);
  const ringed = new THREE.Mesh(new THREE.RingGeometry(1.12, 1.145, 64), new THREE.MeshBasicMaterial());
  ringed.quaternion.copy(halo.quaternion);
  ringed.position.copy(halo.position);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.86, 0.1, 64), toon({ color: '#ffffff' }));
  table.position.y = -1.08;
  table.receiveShadow = true;
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.89, 0.91, 0.05, 64), toon({}));
  trim.position.y = -1.13;
  const accents = [ringed.material, trim.material];

  // 武器放進半徑 1 的球裡：小的放大，長的縮小，轉到任何角度都看得完整
  const pivot = new THREE.Group();
  scene.add(new THREE.AmbientLight('#ffffff', 1.5), sun, createBackdrop(), halo, ringed, table, trim, pivot);

  const display = new THREE.Group();
  pivot.add(display);
  let models = [];
  let weapon = null;
  let scale = NORMAL;
  let rest = 0; // 還要停多久才自轉
  const confirm = createConfirm({ fade: 2, dark: 1 }); // 進入地圖前淡出
  const start = new THREE.Quaternion(); // 選定時的角度

  function reset() {
    pivot.quaternion.copy(FACING);
    scale = NORMAL;
    rest = 0;
    confirm.reset();
  }

  return {
    scene,
    camera,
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
        display.updateWorldMatrix(true, true);
        for (const { group, flash } of models) for (const part of group.children) if (part.isMesh && part !== flash) box.expandByObject(part);
        const center = box.getCenter(new THREE.Vector3());
        const size = 1 / box.getSize(new THREE.Vector3()).multiplyScalar(0.5).length();
        display.scale.setScalar(size);
        display.position.copy(center).multiplyScalar(-size);
        reset();
      }
      for (const material of accents) material.color.set(color);
      halo.material.color.set(color).lerp(new THREE.Color('#ffffff'), 0.72);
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

    render() {
      const { clientWidth: width, clientHeight: height } = renderer.domElement;
      if (!width || !height) return;
      camera.aspect = width / height;
      // 以鏡頭的縮放放大，鏡頭不靠近，就不會穿過武器
      const reach = Math.tan(Math.asin(1 / DISTANCE)) / Math.tan((FOV / 2) * (Math.PI / 180)); // 半徑 1 的球在畫面上的高度（zoom 為 1）
      const room = Math.min(1 - CENTER.y, (1 - CENTER.x) * camera.aspect) * FIT;
      camera.zoom = (room / reach) * scale;
      camera.setViewOffset(width, height, (-CENTER.x * width) / 2, (CENTER.y * height) / 2, width, height);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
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
