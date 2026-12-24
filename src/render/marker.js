// 腳邊的瞄準方向標記：小三角形與一段虛線。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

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
  return {
    group,
    update({ x, z, aim, state }) {
      group.visible = state === 'active';
      group.position.set(x, 0, z);
      group.rotation.y = aim;
    },
  };
}
