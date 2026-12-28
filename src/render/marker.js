// 腳邊的瞄準方向標記：小三角形與一段虛線。外加一圈圓弧，顯示衝鋒槍的熱度，或下一次攻擊還要等多久。
// 被殭屍包圍時，標記改成蓋在牠們上面，頭頂再多一個箭頭，才找得到自己。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const ARC = [0.4, 0.46]; // 圓弧的內外半徑
const SEGMENTS = 60;
const [WARM, HOT, WAIT] = ['#ff9d2e', '#e5262b', '#e8506f'];
const [CROWD, NEAR, LIFT] = [6, 2.2, 1.75]; // 身邊這麼近有幾隻就算被包圍；箭頭的高度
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

  // 白邊的倒三角形，永遠面向鏡頭
  const beacon = new THREE.Group();
  const arrow = (size, color, order) => {
    const down = new THREE.Shape([new THREE.Vector2(-size, size * 0.75), new THREE.Vector2(size, size * 0.75), new THREE.Vector2(0, -size)]);
    const mesh = new THREE.Mesh(new THREE.ShapeGeometry(down), new THREE.MeshBasicMaterial({ color, depthTest: false, transparent: true, toneMapped: false }));
    mesh.renderOrder = order;
    beacon.add(mesh);
    return mesh;
  };
  arrow(0.25, '#ffffff', 20);
  const heart = arrow(0.165, '#e8506f', 21);
  beacon.name = 'beacon';
  beacon.visible = false;
  let since = 0;

  return {
    group,
    beacon,
    setColor(color) {
      heart.material.color.set(color);
    },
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
    // camera 為鏡頭的方向。人很多時才顯示
    locate({ x, z, state }, zombies, camera, dt) {
      since += dt;
      const close = state === 'active' ? zombies.filter((zombie) => zombie.hp > 0 && !zombie.asleep && Math.hypot(zombie.x - x, zombie.z - z) < NEAR).length : 0;
      const lost = close >= CROWD || (beacon.visible && close >= CROWD - 2); // 數量在邊緣時不閃爍
      beacon.visible = lost;
      for (const { material } of group.children) material.depthTest = !lost;
      beacon.position.set(x, LIFT + 0.07 * Math.sin(since * 6), z);
      beacon.quaternion.copy(camera);
    },
  };
}
