// 量出一位角色的身體尺寸，是 clips、applyPose、頭髮與裙子共用的唯一來源。
// 以原始姿勢的骨頭與頂點計算；同一位角色的複本共用幾何，結果也共用。
//
// Body（world unit）= {
//   hip, ankle   左側髖部與腳踝的位置 { x, y, z }，右側左右對稱
//   thigh, shin  腿長
//   seat         髖部到臀部最低點的距離
//   knee         膝蓋與小腿前緣離腿骨最遠的距離，也就是跪著時膝蓋中心的高度
//   reach        手（含過長的袖子）從手腕伸出的長度，佔手臂長度的比例
//   height       由地板到最高點的高度，含頭髮
//   sole         鞋子的輪廓：以腳踝為原點的 [y, z]
// }
import * as THREE from 'three';

const DIRECTIONS = 24;
const cache = new WeakMap(); // 幾何 → 量測結果

export function measureBody(mesh) {
  return measure(mesh).body;
}

// 綁在各骨頭上的頂點（骨頭的單位，原始姿勢的絕對座標）
export function verticesOf(mesh, name) {
  return measure(mesh).vertices.get(name) ?? [];
}

// 手與袖口的頂點，side 為 左 或 右
export const handVertices = (mesh, side) => handOf(measure(mesh).vertices, side);

function handOf(vertices, side) {
  const names = new RegExp(`^${side}(手首|.指)`);
  return [...vertices].flatMap(([name, points]) => (names.test(name) ? points : []));
}

function measure(mesh) {
  const skinned = mesh.group.children[0];
  if (!cache.has(skinned.geometry)) {
    const vertices = groupVertices(skinned);
    cache.set(skinned.geometry, { vertices, body: measureLimbs(skinned.skeleton, vertices, mesh.group.scale.x) });
  }
  return cache.get(skinned.geometry);
}

function groupVertices({ geometry, skeleton }) {
  const { position, skinIndex, skinWeight } = geometry.attributes;
  const vertices = new Map();
  for (let i = 0; i < position.count; i++) {
    const heaviest = skinWeight.getX(i) >= skinWeight.getY(i) ? skinIndex.getX(i) : skinIndex.getY(i);
    const { name } = skeleton.bones[heaviest];
    if (!vertices.has(name)) vertices.set(name, []);
    vertices.get(name).push(new THREE.Vector3().fromBufferAttribute(position, i));
  }
  return vertices;
}

function measureLimbs(skeleton, vertices, scale) {
  // 目前的姿勢可能已經改變，由反矩陣取得原始位置
  const rest = (name) => {
    const index = skeleton.bones.findIndex((bone) => bone.name === name);
    return new THREE.Vector3().setFromMatrixPosition(skeleton.boneInverses[index].clone().invert());
  };
  const [hip, knee, ankle] = ['左足', '左ひざ', '左足首'].map(rest);
  const [shoulder, elbow, wrist] = ['左腕', '左ひじ', '左手首'].map(rest);
  const hand = handOf(vertices, '左');
  const lowest = Math.min(...vertices.get('下半身').map(({ y }) => y));
  const down = ankle.clone().sub(knee).normalize();
  // 只看左右方向以外的距離，前方為正
  const inFront = ({ y, z }) => (y - knee.y) * down.z - (z - knee.z) * down.y;
  const scaled = ({ x, y, z }) => ({ x: x * scale, y: y * scale, z: z * scale });
  return {
    hip: scaled(hip),
    ankle: scaled(ankle),
    thigh: hip.distanceTo(knee) * scale,
    shin: knee.distanceTo(ankle) * scale,
    seat: (hip.y - lowest) * scale,
    knee: Math.max(...vertices.get('左ひざ').map(inFront)) * scale,
    reach:
      Math.max(0, ...hand.map((point) => point.distanceTo(wrist))) /
      (shoulder.distanceTo(elbow) + elbow.distanceTo(wrist)),
    height: Math.max(...[...vertices.values()].map((points) => Math.max(...points.map(({ y }) => y)))) * scale,
    sole: outline(vertices.get('左足首').map(({ y, z }) => [(y - ankle.y) * scale, (z - ankle.z) * scale])),
  };
}

// 只留下各方向最外側的點，足以求出任何角度的最低點
function outline(points) {
  const kept = new Set();
  for (let i = 0; i < DIRECTIONS; i++) {
    const angle = (i / DIRECTIONS) * Math.PI * 2;
    const reach = ([y, z]) => y * Math.cos(angle) + z * Math.sin(angle);
    kept.add(points.reduce((best, point) => (reach(point) > reach(best) ? point : best)));
  }
  return [...kept];
}
