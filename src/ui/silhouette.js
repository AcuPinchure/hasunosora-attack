// 武器的側面輪廓，由 3D 模型的三角形直接投影成平面圖，槍口朝右。只算一次。
import { Vector3 } from 'three';
import { createWeaponModel } from '../render/weapons.js';

const [WIDE, TALL] = [340, 120]; // 圖裡武器最大的像素數
const THIN = 34; // 太細的（光劍）加粗到至少這麼高，填色才看得清楚
const [EDGE, HALO] = [7, 11]; // 深藍外框與最外面白邊的寬度
const [NAVY, WHITE] = ['#2d4379', '#ffffff'];
const made = new Map();

const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height }).getContext('2d');

// 每個三角形在側面的三個點 [z, y]
function sides(id) {
  const model = createWeaponModel(id, WHITE);
  model.group.updateMatrixWorld(true);
  const found = [];
  const at = new Vector3();
  for (const part of model.group.children) {
    if (!part.isMesh || part === model.flash || part.material.transparent) continue; // 閃光與光暈不算
    const { index, attributes: { position } } = part.geometry;
    const corner = (i) => {
      at.fromBufferAttribute(position, index ? index.getX(i) : i).applyMatrix4(part.matrixWorld);
      return [at.z, at.y];
    };
    for (let i = 0; i < (index ?? position).count; i += 3) found.push([corner(i), corner(i + 1), corner(i + 2)]);
  }
  model.dispose();
  return found;
}

// { fill, line, aspect }：填色用的形狀、含外框的圖，以及寬高比
export function silhouetteOf(id) {
  if (made.has(id)) return made.get(id);
  const triangles = sides(id);
  const points = triangles.flat();
  const [left, right, bottom, top] = [[0, Math.min], [0, Math.max], [1, Math.min], [1, Math.max]].map(([axis, pick]) => points.reduce((best, point) => pick(best, point[axis]), points[0][axis]));
  const scale = Math.min(WIDE / (right - left), TALL / (top - bottom));
  const rise = Math.max(scale, THIN / (top - bottom));
  const [width, height] = [Math.ceil((right - left) * scale) + 2 * HALO, Math.ceil((top - bottom) * rise) + 2 * HALO];

  const shape = canvas(width, height);
  shape.lineWidth = 1; // 補上三角形之間的細縫
  for (const triangle of triangles) {
    shape.beginPath();
    for (const [z, y] of triangle) shape.lineTo(HALO + (z - left) * scale, HALO + (top - y) * rise);
    shape.closePath();
    shape.fill();
    shape.stroke();
  }

  const line = canvas(width, height);
  const stamp = (color, radius) => {
    const tinted = canvas(width, height);
    tinted.drawImage(shape.canvas, 0, 0);
    tinted.globalCompositeOperation = 'source-in';
    tinted.fillStyle = color;
    tinted.fillRect(0, 0, width, height);
    const steps = radius ? 32 : 1;
    for (let i = 0; i < steps; i++) line.drawImage(tinted.canvas, Math.cos((i / steps) * 2 * Math.PI) * radius, Math.sin((i / steps) * 2 * Math.PI) * radius);
  };
  stamp(WHITE, HALO);
  stamp(NAVY, EDGE);
  stamp(WHITE, 0);

  const result = { fill: shape.canvas.toDataURL(), line: line.canvas.toDataURL(), aspect: width / height };
  made.set(id, result);
  return result;
}
