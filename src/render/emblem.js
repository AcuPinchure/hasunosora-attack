// 把角色的個人標誌做成貼在武器側面的薄片。
import * as THREE from 'three';
import { TessellateModifier } from 'three/addons/modifiers/TessellateModifier.js';
import { EMBLEMS } from '../assets/emblems.js';
import { COLORS } from '../config.js';

const points = (line) => line.split(' ').map((pair) => new THREE.Vector2(...pair.split(',').map((value) => value / 1000)));

// 最長的一邊為 size。side 為 1 時貼在 +X 那一側、-1 為另一側，從外面看都是正的
export function emblem(id, size, side) {
  const shapes = EMBLEMS[id].map(([outline, ...holes]) => {
    const shape = new THREE.Shape(points(outline));
    shape.holes = holes.map((hole) => new THREE.Path(points(hole)));
    return shape;
  });
  return new THREE.ShapeGeometry(shapes).scale(size, size, 1).rotateY((side * Math.PI) / 2);
}

// 貼在沿著 Z 的圓柱上：先切細，再順著表面彎。radiusAt(z) 為那裡的半徑，z 為中心的位置
export function wrapped(id, size, side, z, radiusAt) {
  const geometry = new TessellateModifier(size / 5, 5).modify(emblem(id, size, side).translate(0, 0, z));
  const { position, normal } = geometry.attributes;
  for (let i = 0; i < position.count; i++) {
    const [r, along] = [radiusAt(position.getZ(i)) + 0.0012, position.getZ(i)];
    const angle = position.getY(i) / r;
    position.setXYZ(i, side * Math.cos(angle) * r, Math.sin(angle) * r, along);
    normal.setXYZ(i, side * Math.cos(angle), Math.sin(angle), 0);
  }
  return geometry;
}

// 代表色是哪一位的，沒有對應的為 undefined
export const ownerOf = (color) => Object.keys(COLORS).find((id) => COLORS[id] === color);
