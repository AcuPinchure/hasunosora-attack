// 以真正的角色檔建立網格（不載入貼圖），用來檢查蒙皮後的頂點。沒有角色檔時 load 為 null。
// load(id) 的 id 為角色代號，預設步夢
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import * as THREE from 'three';
import { decodeChar } from '../src/char-format.js';
import { createCharacterMesh } from '../src/render/character.js';
import { DIST } from '../tools/build.mjs';

const assets = join(DIST, 'assets');
const find = (id) => existsSync(assets) && readdirSync(assets).find((name) => name.startsWith(`${id}.`) && name.endsWith('.bin'));

export const load =
  find('ayumu') &&
  ((id = 'ayumu') => {
    const bytes = readFileSync(join(assets, find(id)));
    const data = decodeChar(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength));
    return createCharacterMesh({ ...data, textures: [], groups: data.groups.map((group) => ({ ...group, texture: -1 })) });
  });

// 蒙皮後最低與最高的高度；each(name, point) 可取得每個頂點（世界座標）與它主要的骨頭
export function heights(mesh, each) {
  mesh.group.updateMatrixWorld(true);
  const skinned = mesh.group.children[0];
  const { position, skinIndex, skinWeight } = skinned.geometry.attributes;
  const point = new THREE.Vector3();
  let [low, high] = [Infinity, -Infinity];
  for (let i = 0; i < position.count; i++) {
    skinned.getVertexPosition(i, point).applyMatrix4(skinned.matrixWorld);
    low = Math.min(low, point.y);
    high = Math.max(high, point.y);
    each?.(skinned.skeleton.bones[skinWeight.getX(i) >= skinWeight.getY(i) ? skinIndex.getX(i) : skinIndex.getY(i)].name, point);
  }
  return { low, high };
}

// 裙子該蓋住的部分（下半身，以及大腿上半）從外面看得到多少。directions 為看過去的方向（單位向量，指向鏡頭）。
// 回傳露出的頂點比例，0 為完全蓋住
export function exposed(mesh, directions) {
  const skinned = mesh.group.children[0];
  const { position, skinIndex, skinWeight } = skinned.geometry.attributes;
  const { bones } = skinned.skeleton;
  const owner = (i) => bones[skinWeight.getX(i) >= skinWeight.getY(i) ? skinIndex.getX(i) : skinIndex.getY(i)].name;
  const names = Array.from({ length: position.count }, (_, i) => owner(i));
  const skirtY = names.flatMap((name, i) => (name.includes('ｽｶｰﾄ') ? [position.getY(i)] : []));
  const [hem, waist] = [Math.min(...skirtY), Math.max(...skirtY)];
  const hidden = names.map((name, i) => {
    const y = position.getY(i);
    return (/足$/.test(name) || name.startsWith('下半身')) && y > hem + (waist - hem) * 0.1 && y < waist - (waist - hem) * 0.3;
  });

  mesh.group.updateMatrixWorld(true);
  const points = names.map((_, i) => skinned.getVertexPosition(i, new THREE.Vector3()).applyMatrix4(skinned.matrixWorld));
  const { index } = skinned.geometry;
  const faces = [];
  for (let i = 0; i < index.count; i += 3) {
    const face = [index.getX(i), index.getX(i + 1), index.getX(i + 2)];
    if (face.some((n) => /ｽｶｰﾄ|足|ひざ|下半身|上半身/.test(names[n]))) faces.push(face);
  }
  const ray = new THREE.Ray();
  const at = new THREE.Vector3();
  let [seen, total] = [0, 0];
  const targets = hidden.flatMap((yes, i) => (yes ? [i] : [])).filter((_, i) => i % 3 === 0);
  for (const direction of directions)
    for (const i of targets) {
      ray.set(points[i].clone().addScaledVector(direction, 0.004), direction);
      total++;
      if (!faces.some((face) => !face.includes(i) && ray.intersectTriangle(points[face[0]], points[face[1]], points[face[2]], false, at))) seen++;
    }
  return seen / total;
}
