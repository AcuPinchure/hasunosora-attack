// 測試用的假角色：不需要瀏覽器與 ref/ 就能驗證動作
import * as THREE from 'three';
import { MORPHS } from '../src/config.js';
import { createCharacterMesh } from '../src/render/character.js';

// 與真實角色相同的身體骨架（22 位的數值都一樣），足以在 Node 內驗證動作
const LEFT_SIDE = [
  ['足', '下半身先', [0.62, 4.62, 0.21]],
  ['ひざ', '足', [0.71, 2.73, 0.04]],
  ['足首', 'ひざ', [0.75, 0.77, -0.23]],
  ['腕', '上半身', [0.79, 7.11, -0.09]],
  ['ひじ', '腕', [2.0, 6.38, -0.11]],
  ['手首', 'ひじ', [3.0, 5.52, -0.07]],
  ['目', '頭', [0.57, 9.56, 0.24]],
  ['後髪１', '頭', [1.8, 9.5, -1.8]],
  ['後髪２', '後髪１', [1.8, 6.5, -1.8]],
  ['後髪３', '後髪２', [1.8, 3.4, -1.8]],
  ['ｽｶｰﾄ１', '下半身先', [0.31, 5.43, 0.98]],
  ['ｽｶｰﾄ２', '下半身先', [0.85, 5.4, 0.74]],
  ['ｽｶｰﾄ３', '下半身先', [1.22, 5.32, 0.23]],
  ['ｽｶｰﾄ４', '下半身先', [0.95, 5.25, -0.38]],
  ['ｽｶｰﾄ５', '下半身先', [0.39, 5.22, -0.7]],
];

// 綁在各骨頭上的頂點（左側）：[骨頭, x, y, z]
const LEFT_SKIN = [
  ['左足首', 0.8, 0.02, -0.43], ['左足首', 0.8, 0.02, 0.67], ['左足首', 0.8, 0.15, 0.71], ['左足首', 0.8, 0.5, -0.5], ['左足首', 0.8, 0.4, 0.4],
  ['左ひざ', 0.7, 2.7, 0.37], ['左ひざ', 0.7, 1.5, -0.5],
  ['左後髪１', 1.8, 6.5, -2.2], ['左後髪２', 1.8, 2.4, -2.2], ['左後髪２', 1.5, 2.6, -1.4],
  ['左後髪３', 1.8, 2, -2.4], ['左後髪３', 1.6, 1.8, -1.2], ['左ｽｶｰﾄ４', 1.2, 3.3, -1.5], ['左ｽｶｰﾄ４', 0.6, 3.4, -1.8],
];

// size 為身體比例：頭以外都放大，用來確認長度是量出來的
// sleeve 為袖子比手腕長出多少（PMD 單位），0 為沒有
export function makeMesh(size = 1, { hair = true, sleeve = 0 } = {}) {
  const kept = ([name]) => hair || !name.includes('髪');
  const sideBones = LEFT_SIDE.filter(kept);
  const sideSkin = LEFT_SKIN.filter(kept);
  if (sleeve) sideSkin.push(['左手首', 3 + 0.76 * sleeve, 5.52 - 0.65 * sleeve, -0.07]); // 沿著前臂的方向
  const list = [
    ['センター', null, [0, 3.5, 0]],
    ['下半身', 'センター', [0, 5.65, 0.21]],
    ['下半身先', '下半身', [0, 4.69, 0.21]],
    ['上半身', 'センター', [0, 5.69, 0.21]],
    ['首', '上半身', [0, 7.76, 0]],
    ['頭', '首', [0, 8.02, 0.01]],
    ['両目', '頭', [0, 14.32, 0.12]],
  ];
  const paired = new Set(sideBones.map(([name]) => name));
  for (const [side, sign] of [['左', 1], ['右', -1]])
    for (const [name, parent, [x, y, z]] of sideBones)
      list.push([side + name, paired.has(parent) ? side + parent : parent, [sign * x, y, z]]);
  const names = list.map(([name]) => name);
  const skin = [
    ['下半身', 0, 4.18, 0],
    ['頭', 0, 14, 0],
    ...sideSkin,
    ...sideSkin.map(([name, x, y, z]) => [name.replace('左', '右'), -x, y, z]),
  ];
  const empty = () => ({ indices: new Uint32Array([0]), offsets: new Float32Array(3) });
  return createCharacterMesh({
    positions: new Float32Array(skin.flatMap(([, x, y, z]) => [x * size, y * size, z * size])),
    normals: new Float32Array(skin.length * 3),
    uvs: new Float32Array(skin.length * 2),
    colors: new Float32Array(skin.length * 3),
    skinIndex: new Uint16Array(skin.flatMap(([name]) => [names.indexOf(name), 0])),
    skinWeight: new Float32Array(skin.flatMap(() => [1, 0])),
    indices: new Uint32Array([0, 1, 2]),
    bones: list.map(([name, parent, pos]) => ({ name, parent: names.indexOf(parent), pos: pos.map((v) => v * size) })),
    morphs: Object.fromEntries(Object.keys(MORPHS).map((key) => [key, empty()])),
    groups: [{ start: 0, count: 3, texture: -1, transparent: false }],
    textures: [],
  });
}

// 綁在某些骨頭上的頂點目前的最低高度
export function lowest(mesh, pattern) {
  mesh.group.updateMatrixWorld(true);
  const skinned = mesh.group.children[0];
  const { position, skinIndex, skinWeight } = skinned.geometry.attributes;
  const wanted = skinned.skeleton.bones.map(({ name }) => pattern.test(name));
  let low = Infinity;
  for (let i = 0; i < position.count; i++)
    if (wanted[skinWeight.getX(i) >= skinWeight.getY(i) ? skinIndex.getX(i) : skinIndex.getY(i)])
      low = Math.min(low, skinned.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skinned.matrixWorld).y);
  return low;
}

export const worldPosition = (mesh, name) => mesh.bones.get(name).getWorldPosition(new THREE.Vector3());
export const worldRotation = (mesh, name) => mesh.bones.get(name).getWorldQuaternion(new THREE.Quaternion());
export const snapshot = (mesh) => new Map([...mesh.bones].map(([name, bone]) => [name, bone.quaternion.clone()]));

// 兩次 snapshot 之間轉動最多的骨頭轉了多少
export const largestTurn = (a, b) => Math.max(...[...a].map(([name, q]) => q.angleTo(b.get(name))));
