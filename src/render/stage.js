// 場景、鏡頭與光。鏡頭是固定角度的正交投影，只會跟著角色平移。
import * as THREE from 'three';
import { CAMERA } from '../config.js';
import { createShake } from './shake.js';

const RAD = Math.PI / 180;
const DISTANCE = 30; // 正交投影下只影響前後裁切
const MAX_PIXEL_RATIO = 2;
const SUN = new THREE.Vector3(-4, 9, 5);
const SHADOW = { size: 2048, half: 11 };

export function createStage(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#a9c4e2');
  const sun = new THREE.DirectionalLight('#ffffff', 1.7);
  sun.castShadow = true;
  sun.shadow.mapSize.set(SHADOW.size, SHADOW.size);
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.02;
  Object.assign(sun.shadow.camera, { left: -SHADOW.half, right: SHADOW.half, top: SHADOW.half, bottom: -SHADOW.half, near: 0.1, far: 40 });
  scene.add(new THREE.AmbientLight('#ffffff', 1.5), sun, sun.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, DISTANCE * 2);
  const [yaw, pitch] = [CAMERA.yawDeg * RAD, CAMERA.pitchDeg * RAD];
  const offset = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
  offset.multiplyScalar(DISTANCE);
  const center = new THREE.Vector3(0, CAMERA.lookY, 0);
  const shake = createShake();
  const nudge = new THREE.Vector3();
  let width = CAMERA.viewHeight;

  function place() {
    camera.position.copy(center).add(offset);
    camera.lookAt(center);
    // 光的位置對齊陰影貼圖的格子，鏡頭移動時影子邊緣才不會閃爍
    const texel = (SHADOW.half * 2) / SHADOW.size;
    const snapped = (value) => Math.round(value / texel) * texel;
    sun.target.position.set(snapped(center.x), 0, snapped(center.z));
    sun.position.copy(sun.target.position).add(SUN);
  }

  function resize() {
    const { clientWidth, clientHeight } = canvas;
    if (!clientWidth || !clientHeight) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO));
    renderer.setSize(clientWidth, clientHeight, false);
    width = (CAMERA.viewHeight * clientWidth) / clientHeight;
    Object.assign(camera, { left: -width / 2, right: width / 2, top: CAMERA.viewHeight / 2, bottom: -CAMERA.viewHeight / 2 });
    camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize);
  resize();
  place();

  return {
    renderer,
    scene,
    camera,
    resize,
    shake,
    // 震動只移動畫面，不影響 view()，瞄準才不會跟著晃
    render(dt = 0) {
      const { x, y } = shake.update(dt);
      nudge.set(x, y, 0).applyQuaternion(camera.quaternion);
      camera.position.add(nudge);
      renderer.render(scene, camera);
      camera.position.sub(nudge);
    },
    // 平順地跟著角色；快慢與幀率無關
    follow({ x, z }, dt) {
      const share = 1 - Math.exp(-CAMERA.follow * dt);
      center.x += (x - center.x) * share;
      center.z += (z - center.z) * share;
      place();
    },
    snap({ x, z }) {
      center.set(x, CAMERA.lookY, z);
      place();
    },
    // 畫面涵蓋的範圍，格式同 iso.js 的 view
    view: () => ({ width, height: CAMERA.viewHeight, center }),
  };
}
