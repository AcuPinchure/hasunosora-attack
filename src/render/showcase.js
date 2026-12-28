// 選角色的展示台：拿著武器站在圓台上，拖曳可以左右轉；選定時轉一圈，笑開來。
// 和遊戲共用同一個 renderer，但有自己的場景與鏡頭。
import * as THREE from 'three';
import { showMorphs } from '../anim/face.js';
import { createHero } from '../anim/hero.js';
import { ease } from '../anim/motion.js';
import { createConfirm } from './confirm.js';
import { createBackdrop } from './preview.js';
import { toon } from './toon.js';

const FOV = 24;
// 人物在畫面中的位置（-1..1）與大小。橫的畫面左側留給名單；直的畫面站在名單與說明之間
const WIDE = { x: 0.42, y: 0.04, zoom: 1 };
const TALL = { x: 0, y: -0.24, zoom: 0.58 };
const TURN = 0.01; // 拖曳 1px 轉多少弧度
const START = -0.25; // 一開始略微側身

export function createShowcase(renderer) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 40);
  camera.position.set(0, 1.12, 5.4);
  camera.lookAt(0, 0.78, 0);
  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.position.set(-1.5, 4, 3);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.normalBias = 0.02;
  sun.shadow.intensity = 0.45;
  Object.assign(sun.shadow.camera, { left: -1.8, right: 1.8, top: 1.8, bottom: -1.8, near: 1, far: 12 });
  const halo = new THREE.Mesh(new THREE.CircleGeometry(1.12, 64), new THREE.MeshBasicMaterial());
  const ring = new THREE.Mesh(new THREE.RingGeometry(1.18, 1.21, 64), new THREE.MeshBasicMaterial());
  for (const mesh of [halo, ring]) mesh.position.set(0, 0.86, -1.6);
  const table = new THREE.Mesh(new THREE.CylinderGeometry(0.72, 0.76, 0.1, 64).translate(0, -0.05, 0), toon({ color: '#ffffff' }));
  table.receiveShadow = true;
  const trim = new THREE.Mesh(new THREE.CylinderGeometry(0.79, 0.81, 0.05, 64).translate(0, -0.1, 0), toon({}));
  const backdrop = createBackdrop();
  scene.add(new THREE.AmbientLight('#ffffff', 1.5), sun, backdrop, halo, ring, table, trim);

  let hero = null;
  let shown = null;
  let time = 0;
  let yaw = START;
  const confirm = createConfirm();
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: 0, state: 'active', stateTime: 1, swing: null, air: 0, cast: null };

  return {
    scene,
    camera,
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
        scene.add(hero.group);
        shown = id;
        time = 0;
        yaw = START;
        confirm.reset();
        halo.material.color.set(color).lerp(new THREE.Color('#ffffff'), 0.62);
        for (const { material } of [ring, trim]) material.color.set(color);
      }
      hero.equip(weapon);
    },
    // 離開選角色後釋放
    clear() {
      hero?.dispose();
      hero = shown = null;
      confirm.reset();
    },
    rotate(dx) {
      yaw += dx * TURN;
    },
    zoom() {},

    // 選定：轉一圈。update 在演完的那一次回傳 true
    confirm: () => confirm.start(),
    get confirming() {
      return confirm.active;
    },

    update(dt) {
      const picked = confirm.active; // 演完的那一格還是笑著
      const done = confirm.update(dt);
      if (!hero) return done;
      time += dt;
      player.aim = yaw;
      player.spin = confirm.angle;
      player.face = showMorphs(time, picked);
      hero.update(player, dt);
      hero.group.scale.setScalar(0.1 * ease(-0.12, 0.16, time)); // 跳出來
      return done;
    },

    render() {
      const { clientWidth: width, clientHeight: height } = renderer.domElement;
      if (!width || !height) return;
      camera.aspect = width / height;
      const place = camera.aspect < 1.2 ? TALL : WIDE;
      camera.zoom = place.zoom;
      camera.setViewOffset(width, height, (-place.x * width) / 2, (place.y * height) / 2, width, height);
      camera.updateMatrixWorld();
      renderer.render(scene, camera);
    },
  };
}
