// 大招與發動動畫用的平面圖案，大小約為半徑 1，面向 +Z。
import * as THREE from 'three';
import { merged } from '../toon.js';

const TAU = Math.PI * 2;
const polygon = (points) => {
  const shape = new THREE.Shape();
  points.forEach(([x, y], i) => shape[i ? 'lineTo' : 'moveTo'](x, y));
  return new THREE.ShapeGeometry(shape);
};
// 由角度決定半徑的封閉圖形
const petals = (count, radius, steps = 72) => polygon(Array.from({ length: steps }, (_, i) => {
  const a = (i / steps) * TAU;
  const r = radius(a, count);
  return [Math.sin(a) * r, Math.cos(a) * r];
}));
const at = (geometry, x, y, z = 0.01) => geometry.translate(x, y, z);

export const star = (points = 5, inner = 0.45) => polygon(Array.from({ length: points * 2 }, (_, i) => {
  const [r, a] = [i % 2 ? inner : 1, (i * Math.PI) / points];
  return [Math.sin(a) * r, Math.cos(a) * r];
}));

export function heartShape() {
  const shape = new THREE.Shape();
  shape.moveTo(0, -0.9);
  shape.bezierCurveTo(-1.35, 0.05, -0.95, 1.0, -0.42, 0.9);
  shape.bezierCurveTo(-0.15, 0.86, 0, 0.62, 0, 0.45);
  shape.bezierCurveTo(0, 0.62, 0.15, 0.86, 0.42, 0.9);
  shape.bezierCurveTo(0.95, 1.0, 1.35, 0.05, 0, -0.9);
  return shape;
}

const flower = (count, tint) => merged([
  [petals(count, (a, n) => 0.62 + 0.38 * Math.abs(Math.cos((a * n) / 2)) ** 0.6), '#ffffff'],
  [at(new THREE.CircleGeometry(0.24, 16), 0, 0), tint],
]);
const drop = () => polygon(Array.from({ length: 32 }, (_, i) => {
  const a = (i / 32) * TAU;
  return [Math.sin(a) * 0.62 * Math.sin(a / 2) ** 0.9, 0.1 + Math.cos(a) * 0.95];
}));
const flame = () => {
  const make = (scale) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 1);
    shape.bezierCurveTo(0.15, 0.45, 0.75, 0.1, 0.55, -0.5);
    shape.bezierCurveTo(0.4, -1, -0.4, -1, -0.55, -0.5);
    shape.bezierCurveTo(-0.7, 0, -0.25, 0.1, -0.3, 0.55);
    shape.bezierCurveTo(-0.1, 0.4, 0, 0.6, 0, 1);
    return new THREE.ShapeGeometry(shape, 8).scale(scale, scale, 1);
  };
  return merged([[make(1), '#ffffff'], [at(make(0.55), 0, -0.3), '#fff3a8']]);
};
const feather = () => {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1);
  shape.bezierCurveTo(0.42, -0.5, 0.42, 0.45, 0, 1);
  shape.bezierCurveTo(-0.3, 0.5, -0.36, -0.4, 0, -1);
  return merged([[new THREE.ShapeGeometry(shape, 10), '#ffffff'], [at(new THREE.PlaneGeometry(0.05, 1.7), 0, -0.05), '#ffd98a']]);
};
const leaf = () => {
  const shape = new THREE.Shape();
  shape.moveTo(0, -1);
  shape.quadraticCurveTo(0.75, 0, 0, 1);
  shape.quadraticCurveTo(-0.75, 0, 0, -1);
  return merged([[new THREE.ShapeGeometry(shape, 10), '#ffffff'], [at(new THREE.PlaneGeometry(0.06, 1.7), 0, 0), '#d8ffe9']]);
};
const note = () => merged([
  [new THREE.CircleGeometry(0.34, 18).scale(1.15, 0.9, 1).translate(-0.28, -0.62, 0), '#ffffff'],
  [new THREE.PlaneGeometry(0.13, 1.35).translate(0.05, 0.05, 0), '#ffffff'],
  [polygon([[0, 0.75], [0.62, 0.35], [0.58, 0.02], [0, 0.4]]), '#ffffff'],
]);
const zed = () => polygon([[-0.7, 0.8], [0.7, 0.8], [0.7, 0.5], [-0.2, -0.5], [0.7, -0.5], [0.7, -0.8], [-0.7, -0.8], [-0.7, -0.5], [0.2, 0.5], [-0.7, 0.5]]);
const ball = () => {
  const seam = (side) => new THREE.TorusGeometry(0.75, 0.05, 6, 20, 1.7).rotateZ(side > 0 ? Math.PI - 0.85 : -0.85).translate(side * 1.15, 0, 0.01);
  return merged([[new THREE.CircleGeometry(1, 32), '#ffffff'], [seam(1), '#e8506f'], [seam(-1), '#e8506f']]);
};
const pixel = () => merged([[new THREE.PlaneGeometry(1.5, 1.5), '#ffffff']]);
const spot = () => polygon([[-0.16, 1], [0.16, 1], [0.85, -1], [-0.85, -1]]);
const bubble = () => merged([[new THREE.RingGeometry(0.88, 1, 32), '#ffffff'], [new THREE.CircleGeometry(0.16, 12).translate(-0.42, 0.42, 0), '#ffffff']]);

export const SHAPES = {
  star: () => star(), spark: () => star(4, 0.3), heart: () => new THREE.ShapeGeometry(heartShape(), 10), flower: () => flower(5, '#ffd23f'), daisy: () => flower(8, '#ffc93c'),
  drop, flame, feather, leaf, note, zed, ball, pixel, spot, bubble,
  triangle: () => star(3, 0.5), circle: () => new THREE.RingGeometry(0.78, 1, 40),
};

// 代表每位角色的圖案，發動動畫中會飛出來
export const MOTIFS = {
  ayumu: 'flower', setsuna: 'flame', ai: 'heart', kasumi: 'star', shizuku: 'drop', rina: 'pixel',
  kanata: 'bubble', emma: 'note', karin: 'spot', shioriko: 'leaf', mia: 'ball', lanzhu: 'feather',
};
