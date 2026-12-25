// 腳邊的瞄準方向標記：小三角形與一段虛線。外加一圈圓弧，顯示衝鋒槍的熱度，或下一次攻擊還要等多久。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ARC = [0.4, 0.46]; // 圓弧的內外半徑
const SEGMENTS = 60;
const [WARM, HOT, WAIT] = ['#ff9d2e', '#e5262b', '#e8506f'];
const [START, DASHES, STEP] = [0.62, 6, 0.21];

export function createMarker() {
  const shape = new THREE.Shape([new THREE.Vector2(-0.13, 0), new THREE.Vector2(0.13, 0), new THREE.Vector2(0, 0.22)]);
  const parts = [new THREE.ShapeGeometry(shape).translate(0, START, 0)];
  for (let i = 0; i < DASHES; i++) {
    const dash = new THREE.PlaneGeometry(0.045, 0.11).toNonIndexed();
    parts.push(dash.translate(0, START + 0.36 + i * STEP, 0));
  }
  // 平面圖形的 +Y 轉到地板的 +Z
  const geometry = mergeGeometries(parts.map((part) => (part.index ? part.toNonIndexed() : part))).rotateX(Math.PI / 2);
  const layer = (color, y, order) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, depthWrite: false, transparent: true }));
    mesh.position.y = y;
    mesh.renderOrder = order;
    return mesh;
  };
  const group = new THREE.Group();
  group.add(layer('#e8506f', 0.02, 1));

  // 淡色的底圈，上面是由正前方開始的圓弧
  const round = (color, opacity, y, order) => {
    const ring = new THREE.RingGeometry(...ARC, SEGMENTS, 1, Math.PI / 2).rotateX(Math.PI / 2);
    const mesh = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color, opacity, side: THREE.DoubleSide, depthWrite: false, transparent: true }));
    mesh.position.y = y;
    mesh.renderOrder = order;
    return mesh;
  };
  const track = round('#ffffff', 0.45, 0.018, 1);
  const arc = round(WAIT, 1, 0.022, 2);
  group.add(track, arc);
  let share = 0;

  return {
    group,
    get arc() {
      return { share, visible: arc.visible, color: arc.material.color.getHexString() };
    },
    update({ x, z, aim, state }, { heat = 0, overheated = false, wait = 0 } = {}) {
      share = Math.max(heat, wait);
      track.visible = arc.visible = share > 0;
      arc.geometry.setDrawRange(0, Math.ceil(share * SEGMENTS) * 6);
      arc.material.color.set(overheated ? HOT : heat > 0 ? WARM : WAIT);
      group.visible = state === 'active';
      group.position.set(x, 0, z);
      group.rotation.y = aim;
    },
  };
}
