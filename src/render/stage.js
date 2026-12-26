// 場景、鏡頭與光。鏡頭是固定角度的正交投影，只會跟著角色平移。
import * as THREE from 'three';
import { CAMERA } from '../config.js';
import { createShake } from './shake.js';

const RAD = Math.PI / 180;
const DISTANCE = 30; // 正交投影下只影響前後裁切
const MAX_PIXEL_RATIO = 2;
const MARGIN = 1.6; // 畫面外這麼遠的仍要畫：身體的大小、影子與鏡頭震動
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
  sun.shadow.intensity = 0.6;
  Object.assign(sun.shadow.camera, { left: -SHADOW.half, right: SHADOW.half, top: SHADOW.half, bottom: -SHADOW.half, near: 0.1, far: 40 });
  scene.add(new THREE.AmbientLight('#ffffff', 1.5), sun, sun.target);

  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, DISTANCE * 2);
  const offset = new THREE.Vector3();
  const center = new THREE.Vector3();
  let framing;
  const shake = createShake();
  const nudge = new THREE.Vector3();
  const spot = new THREE.Vector3();
  const back = new THREE.Quaternion();
  let width = 1;
  let resolution = 1;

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
    renderer.setPixelRatio(Math.min(devicePixelRatio, MAX_PIXEL_RATIO) * resolution);
    renderer.setSize(clientWidth, clientHeight, false);
    const { height, shift } = framing;
    width = (height * clientWidth) / clientHeight;
    const side = -width * shift;
    Object.assign(camera, { left: side - width / 2, right: side + width / 2, top: height / 2, bottom: -height / 2 });
    camera.updateProjectionMatrix();
  }
  // 取景：畫面高度、俯角、看向的高度，以及主角往畫面右方偏多少（寬度的比例）。不給就是戰鬥中的鏡頭
  function look({ height = CAMERA.viewHeight, pitchDeg = CAMERA.pitchDeg, lookY = CAMERA.lookY, shift = 0 } = {}) {
    framing = { height, lookY, shift };
    const [yaw, pitch] = [CAMERA.yawDeg * RAD, pitchDeg * RAD];
    offset.set(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch)).multiplyScalar(DISTANCE);
    center.y = lookY;
    resize();
    place();
  }
  addEventListener('resize', resize);
  look();

  return {
    renderer,
    scene,
    camera,
    look,
    shake,
    // 畫質：scale 為最高解析度的比例
    setResolution(scale) {
      resolution = scale;
      resize();
    },
    // 關掉後連著色器裡的影子計算也省掉，所以材質會重新編譯一次
    setShadow(on) {
      sun.castShadow = on;
    },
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
      center.set(x, framing.lookY, z);
      place();
    },
    // 站在這裡的人（或他的影子）是否可能出現在畫面上
    sees({ x, z }) {
      spot.set(x, 0.7, z).sub(camera.position).applyQuaternion(back.copy(camera.quaternion).invert());
      const { left, right, top, bottom } = camera;
      return spot.x > left - MARGIN && spot.x < right + MARGIN && spot.y > bottom - MARGIN && spot.y < top + MARGIN;
    },
    // 把目前的畫面存成小圖
    snapshot(w, h) {
      renderer.render(scene, camera);
      const copy = Object.assign(document.createElement('canvas'), { width: w, height: h });
      const { width: from, height: tall } = canvas;
      const scale = Math.max(w / from, h / tall);
      copy.getContext('2d').drawImage(canvas, (w - from * scale) / 2, (h - tall * scale) / 2, from * scale, tall * scale);
      return copy.toDataURL('image/jpeg', 0.85);
    },
    // 畫面涵蓋的範圍，格式同 iso.js 的 view
    view: () => ({ width, height: CAMERA.viewHeight, center }),
  };
}
