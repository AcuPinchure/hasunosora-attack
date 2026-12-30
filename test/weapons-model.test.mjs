import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { COLORS, WEAPON_IDS } from '../src/config.js';
import { emblem } from '../src/render/emblem.js';
import { createWeaponModel } from '../src/render/weapons.js';

const GUNS = ['pistol', 'shotgun', 'smg', 'rifle'];
// 不含槍口閃光的所有網格
function solids({ group, flash }) {
  const meshes = [];
  group.traverse((node) => node.isMesh && node !== flash && meshes.push(node));
  return meshes;
}
function boundsOf(model) {
  const box = new THREE.Box3();
  model.group.updateMatrixWorld(true);
  for (const mesh of solids(model)) {
    mesh.geometry.computeBoundingBox();
    box.union(mesh.geometry.boundingBox.clone().applyMatrix4(mesh.matrixWorld));
  }
  return box;
}
// 模型上每種顏色各有幾個頂點，加上材質本身的顏色
function paint(model) {
  const found = new Map();
  const add = (key, n) => found.set(key, (found.get(key) ?? 0) + n);
  for (const { geometry, material } of solids(model)) {
    const { color, position } = geometry.attributes;
    if (!color) add(material.color.getHexString(), position.count);
    else for (let i = 0; i < color.count; i++) add(new THREE.Color().fromBufferAttribute(color, i).getHexString(), 1);
  }
  return found;
}
const hex = (color) => new THREE.Color(color).getHexString();

// 同一平面、同一朝向、顏色不同又互相重疊的三角形：畫面上會閃爍。回傳重疊處的中心
function clashes(model) {
  const planes = new Map();
  model.group.updateMatrixWorld(true);
  for (const { geometry, matrixWorld } of solids(model)) {
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    const { position, color } = flat.attributes;
    if (!color) continue;
    for (let i = 0; i < position.count; i += 3) {
      const points = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(position, i + k).applyMatrix4(matrixWorld));
      const normal = points[1].clone().sub(points[0]).cross(points[2].clone().sub(points[0]));
      if (normal.length() < 1e-7) continue;
      normal.normalize();
      const key = [...normal.toArray().map((n) => Math.round(n * 200)), Math.round(normal.dot(points[0]) * 1e4)].map((n) => n || 0).join();
      if (!planes.has(key)) planes.set(key, { normal, list: [] });
      planes.get(key).list.push({ points, tint: new THREE.Color().fromBufferAttribute(color, i).getHexString() });
    }
  }
  const found = [];
  for (const { normal, list } of planes.values()) {
    if (new Set(list.map(({ tint }) => tint)).size < 2) continue;
    const u = new THREE.Vector3(...(Math.abs(normal.x) > 0.7 ? [0, 1, 0] : [1, 0, 0])).cross(normal).normalize();
    const v = normal.clone().cross(u);
    const flat = list.map(({ points, tint }) => ({ tint, at: points.map((p) => [p.dot(u), p.dot(v)]), points }));
    const apart = (a, b) => a.some(([x, y], i) => { // 有一條邊能把兩個三角形分開
      const [nx, ny] = [a[(i + 1) % 3][1] - y, x - a[(i + 1) % 3][0]];
      const size = Math.hypot(nx, ny);
      const side = (list) => list.map(([px, py]) => ((px - x) * nx + (py - y) * ny) / size);
      const [own, other] = [side(a), side(b)];
      return Math.min(...other) > Math.max(...own) - 3e-4 || Math.max(...other) < Math.min(...own) + 3e-4;
    });
    flat.forEach((a, i) => flat.slice(i + 1).forEach((b) => {
      if (a.tint !== b.tint && !apart(a.at, b.at) && !apart(b.at, a.at)) found.push([...a.points, ...b.points].reduce((sum, p) => sum.add(p), new THREE.Vector3()).divideScalar(6).toArray().map((n) => n.toFixed(3)).join());
    }));
  }
  return found;
}

test('十二個代表色都不同，步夢是 #EE879D', () => {
  assert.equal(Object.keys(COLORS).length, 12);
  assert.equal(new Set(Object.values(COLORS)).size, 12);
  assert.equal(COLORS.ayumu, '#EE879D');
});

for (const id of WEAPON_IDS) {
  test(`${id}：依慣例擺放，數值正常，三角形不超過 6000`, () => {
    const model = createWeaponModel(id, COLORS.ayumu);
    const box = boundsOf(model);
    const size = box.getSize(new THREE.Vector3());
    assert.ok([...size].every((value) => Number.isFinite(value) && value > 0));
    assert.ok(size.z > size.x && size.z > size.y, '長的方向是 Z');
    assert.ok(box.containsPoint(new THREE.Vector3()), '握把在原點');
    const count = solids(model).reduce((sum, { geometry }) => sum + (geometry.index ?? geometry.attributes.position).count / 3, 0);
    assert.ok(count <= 6000, `${count} 個三角形`);
    assert.equal(Boolean(model.muzzle && model.flash), GUNS.includes(id));
    assert.equal(Boolean(model.blade), !GUNS.includes(id));
    assert.ok(box.containsPoint(model.grip.right.position));
  });

  test(`${id}：不同顏色的零件沒有重疊在同一個平面上，不會閃爍`, () => {
    for (const color of [COLORS.ayumu, COLORS.rina]) assert.deepEqual(clashes(createWeaponModel(id, color)), []);
  });

  test(`${id}：換成任何代表色，主色跟著變，其他顏色不變`, () => {
    const model = createWeaponModel(id, COLORS.ayumu);
    const fixed = ([, a], [, b]) => a.size === b.size;
    const counts = Object.values(COLORS).map((color) => {
      model.setColor(color);
      const painted = paint(model);
      assert.ok(painted.get(hex(color)) > 0, `沒有用到 ${color}`);
      assert.deepEqual(painted, paint(createWeaponModel(id, color)));
      return [color, painted];
    });
    // 每一種顏色都有出現的，就是不跟著變的部分
    const common = [...counts[0][1].keys()].filter((key) => counts.every(([, painted]) => painted.has(key)));
    assert.ok(common.length >= 2, '白色與深色的底');
    // 球棒上的標誌是白色的，形狀各不相同
    for (const key of common.filter((one) => id !== 'bat' || one !== hex('#f8f5f9'))) assert.ok(counts.every((entry) => entry[1].get(key) === counts[0][1].get(key)));
    assert.ok(counts.every((entry) => fixed(entry, counts[0])));
  });
}

test('長度比例', () => {
  const length = Object.fromEntries(WEAPON_IDS.map((id) => [id, boundsOf(createWeaponModel(id, COLORS.ayumu)).getSize(new THREE.Vector3()).z]));
  assert.ok(length.pistol < length.smg && length.smg < length.shotgun && length.smg < length.rifle, JSON.stringify(length));
  for (const id of ['saber', 'bat']) assert.ok(length[id] > 0.8 && length[id] < 1.15, `${id} ${length[id]}`);
});

test('光劍的劍身發光：中心接近白色，外圍為代表色', () => {
  const { group } = createWeaponModel('saber', COLORS.setsuna);
  const glowing = [];
  group.traverse((node) => node.isMesh && node.material.isMeshBasicMaterial && glowing.push(node.material));
  assert.ok(glowing.some(({ color }) => color.getHexString() === hex(COLORS.setsuna)));
  assert.ok(glowing.some(({ color }) => Math.min(color.r, color.g, color.b) > 0.9));
  assert.ok(glowing.every(({ toneMapped }) => toneMapped === false));
});

test('同一種武器同一種顏色共用幾何', () => {
  const [a, b] = [createWeaponModel('pistol', COLORS.ayumu), createWeaponModel('pistol', COLORS.ayumu)];
  assert.equal(solids(a)[0].geometry, solids(b)[0].geometry);
});

test('除了光劍，每種武器都有角色的標誌：兩側各一個，左右不相反', () => {
  for (const id of WEAPON_IDS.filter((one) => one !== 'saber'))
    for (const color of Object.values(COLORS)) {
      const count = (tint) => solids(createWeaponModel(id, tint)).reduce((sum, { geometry }) => sum + geometry.attributes.position.count, 0);
      assert.ok(count(color) > count('#ffffff') + 60, `${id} ${color}`); // 沒有對應角色的顏色就沒有標誌
    }
  // 栞子的書籤，蝴蝶結在右上角：由兩側看都要在右上
  for (const side of [1, -1]) {
    const box = new THREE.Box3().setFromBufferAttribute(emblem('shioriko', 1, side).attributes.position);
    const { position } = emblem('shioriko', 1, side).attributes;
    const top = Array.from({ length: position.count }, (_, i) => [position.getY(i), position.getZ(i)]).sort(([a], [b]) => b - a)[0];
    assert.ok(Math.abs(box.max.y - 0.5) < 0.01);
    assert.ok(top[1] * -side > 0.1, `${side} ${top}`);
  }
});
