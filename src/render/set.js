// 選角色與選武器共用的舞台：背景、代表色的大圓與圓台，以及兩者之間的換場。
// 和遊戲共用同一個 renderer，但有自己的場景與鏡頭。
import * as THREE from 'three';
import { clamp01 } from '../math.js';
import { toon } from './toon.js';

const FOV = 24;
const DISTANCE = 5.4;
const HALF = Math.tan((FOV / 2) * (Math.PI / 180)) * DISTANCE; // 畫面高度的一半是幾個單位
const NEED = 1.02; // 中間的空位至少要容得下左右各這麼寬，不夠就縮小
const MARGIN = 1.4; // 滑出畫面時，中心要離畫面邊緣多遠
const SLIDE = 0.55; // 換場的秒數
const WHOLE = { left: 0, right: 1 };

function createBackdrop() {
  // 由上而下的漸層。不受光照影響
  const geometry = new THREE.PlaneGeometry(60, 20, 1, 1);
  const [top, bottom] = [new THREE.Color('#e9f2fc'), new THREE.Color('#9fbde0')];
  geometry.setAttribute('color', new THREE.Float32BufferAttribute([top, top, bottom, bottom].flatMap((color) => color.toArray()), 3));
  const wall = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ vertexColors: true }));
  wall.position.z = -6;
  return wall;
}

// room() 為選單中間的空位，left、right 是佔畫面寬度的比例
export function createSet(renderer, { room = () => WHOLE } = {}) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(FOV, 1, 0.5, 40);
  camera.position.set(0, 1.12, DISTANCE);
  camera.lookAt(0, 0.82, 0);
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
  // 角色往左離開，武器由右邊進來
  const places = { characters: new THREE.Group(), weapons: new THREE.Group() };
  scene.add(new THREE.AmbientLight('#ffffff', 1.5), sun, createBackdrop(), halo, ring, table, trim, ...Object.values(places));

  let goal = 0; // 0 為角色，1 為武器
  let time = 1; // 換場的進度 0..1
  let edge = 4;

  const share = () => {
    const eased = time < 0.5 ? 4 * time ** 3 : 1 - (2 - 2 * time) ** 3 / 2;
    return goal ? eased : 1 - eased;
  };
  function place() {
    const at = share();
    places.characters.position.x = -edge * at;
    places.weapons.position.x = edge * (1 - at);
    places.characters.visible = at < 1;
    places.weapons.visible = at > 0;
  }
  place();

  return {
    scene,
    camera,
    places,
    tint(color) {
      halo.material.color.set(color).lerp(new THREE.Color('#ffffff'), 0.62);
      for (const { material } of [ring, trim]) material.color.set(color);
    },

    // 換到 characters 或 weapons。slide 為是否滑過去，否則立刻就位
    go(name, slide = false) {
      const next = name === 'weapons' ? 1 : 0;
      if (next !== goal) time = 1 - time; // 換到一半又折返時，由目前的位置繼續
      goal = next;
      if (!slide) time = 1;
      place();
    },
    get sliding() {
      return time < 1;
    },
    update(dt) {
      time = clamp01(time + dt / SLIDE);
      place();
    },

    // zoom 為另外放大幾倍
    render(zoom = 1) {
      const { clientWidth: width, clientHeight: height } = renderer.domElement;
      if (!width || !height) return;
      const { left, right } = room();
      camera.aspect = width / height;
      const wide = HALF * camera.aspect; // 畫面寬度的一半是幾個單位
      const fit = Math.min(1, ((right - left) * wide) / NEED);
      camera.zoom = fit * zoom;
      const middle = (left + right) / 2 - 0.5;
      camera.setViewOffset(width, height, -middle * width, 0, width, height);
      camera.updateMatrixWorld();
      edge = (wide * (1 + 2 * Math.abs(middle))) / camera.zoom + MARGIN;
      place();
      renderer.render(scene, camera);
    },
  };
}
