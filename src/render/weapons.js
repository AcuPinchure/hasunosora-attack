// 六種武器的模型：白與深灰的底，加上角色代表色。
// 握把在原點，槍管或刀身朝 +Z，上方為 +Y，單位為場景單位。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { emblem, ownerOf, wrapped } from './emblem.js';
import { merged, toon } from './toon.js';

const [WHITE, DARK, STEEL, BRASS] = ['#f8f5f9', '#4a4358', '#a9a4b8', '#f2c14b'];
const HALF = Math.PI / 2;
const TAU = Math.PI * 2;

// ---- 零件 ----

const box = (w, h, d, x, y, z, { tilt = 0, fine = false, round = 0.3 } = {}) =>
  // 細小的零件（fine）不磨圓角，看不出差別
  (fine ? new THREE.BoxGeometry(w, h, d) : new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * round)).rotateX(tilt).translate(x, y, z);
// 沿著 Z 的圓柱，由 from 到 to
const tube = (r, from, to, y = 0, { x = 0, end = r, sides = 16 } = {}) =>
  new THREE.CylinderGeometry(end, r, to - from, sides).rotateX(HALF).translate(x, y, (from + to) / 2);
const ring = (r, thick, z, y = 0, sides = 18) => new THREE.TorusGeometry(r, thick, 6, sides).translate(0, y, z);
const guard = (z, y, r = 0.026) => new THREE.TorusGeometry(r, 0.0055, 6, 16).rotateY(HALF).translate(0, y, z);
const trigger = (z, y) => box(0.01, 0.03, 0.009, 0, y, z, { tilt: -0.35, fine: true });
// 兩側各一個
const both = (make, color) => [1, -1].map((side) => [make(side), color]);
// 等距排列的小零件
const row = (count, make, color) => Array.from({ length: count }, (_, i) => [make(i), color]);
// 側面的圓形按鈕或銷釘
const stud = (r, side, x, y, z) => new THREE.CylinderGeometry(r, r, 0.006, 12).rotateZ(HALF).translate(side * x, y, z);

function star(r, inner, depth) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [length, angle] = [i % 2 ? inner : r, (i * Math.PI) / 5];
    shape[i ? 'lineTo' : 'moveTo'](Math.sin(angle) * length, Math.cos(angle) * length);
  }
  return new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false });
}

// ---- 每種武器：main 為代表色，pale 為淡色，deep 為深色。logo(size, side, x, y, z) 為角色的標誌 ----

const SHAPES = {
  pistol: ({ main, pale, deep, logo }) => ({
    body: [
      [box(0.048, 0.042, 0.24, 0, 0.03, 0.09), WHITE],
      [box(0.052, 0.036, 0.25, 0, 0.061, 0.09), main],
      ...row(5, (i) => box(0.0545, 0.026, 0.005, 0, 0.061, -0.024 + i * 0.011, { fine: true }), deep), // 滑套後方的防滑紋
      [box(0.03, 0.006, 0.06, 0.013, 0.074, 0.1, { fine: true }), DARK], // 拋殼口
      [box(0.034, 0.004, 0.15, 0, 0.0795, 0.1, { fine: true }), pale],
      [box(0.042, 0.105, 0.058, 0, -0.025, -0.008, { tilt: 0.2 }), main],
      ...both((side) => box(0.006, 0.07, 0.042, side * 0.0205, -0.026, -0.008, { tilt: 0.2, fine: true }), WHITE),
      ...both((side) => logo(0.037, side, 0.0242, -0.026, -0.008, 0.2), main),
      [box(0.046, 0.014, 0.064, 0, -0.079, -0.02, { tilt: 0.2 }), DARK],
      [box(0.01, 0.014, 0.014, 0, 0.085, 0.2, { fine: true }), DARK],
      ...both((side) => box(0.009, 0.013, 0.014, side * 0.012, 0.085, -0.022, { fine: true }), DARK),
      [tube(0.015, 0.2, 0.236, 0.056), DARK],
      [ring(0.0135, 0.004, 0.236, 0.056), STEEL],
      [box(0.03, 0.014, 0.09, 0, 0.008, 0.155, { fine: true }), STEEL], // 下方的導軌
      [guard(0.055, 0.008), DARK],
      [trigger(0.05, 0.006), main],
    ],
    muzzle: [0, 0.056, 0.24],
  }),

  shotgun: ({ main, pale, deep, logo }) => ({
    body: [
      [box(0.056, 0.085, 0.25, 0, 0.055, 0.045), WHITE],
      [box(0.05, 0.016, 0.24, 0, 0.1, 0.045), main],
      [box(0.006, 0.034, 0.085, -0.027, 0.066, 0.07, { fine: true }), DARK], // 拋殼口
      [tube(0.021, 0.16, 0.56, 0.078), STEEL],
      [ring(0.021, 0.006, 0.556, 0.078), DARK],
      [tube(0.0165, 0.545, 0.562, 0.078), DARK],
      [tube(0.0175, 0.16, 0.5, 0.036), DARK], // 彈倉管
      [ring(0.018, 0.005, 0.49, 0.036), STEEL],
      [box(0.03, 0.062, 0.022, 0, 0.057, 0.47, { fine: true }), DARK],
      [new THREE.SphereGeometry(0.009, 10, 8).translate(0, 0.106, 0.54), main],
      ...row(9, (i) => box(0.012, 0.007, 0.02, 0, 0.101, 0.19 + i * 0.038, { fine: true }), DARK), // 槍管上的散熱肋條
      [box(0.045, 0.1, 0.055, 0, -0.024, -0.02, { tilt: 0.35 }), main],
      ...both((side) => box(0.006, 0.066, 0.036, side * 0.0215, -0.024, -0.02, { tilt: 0.35, fine: true }), pale),
      [box(0.046, 0.07, 0.17, 0, 0.032, -0.155, { tilt: -0.16 }), main],
      [box(0.036, 0.026, 0.12, 0, 0.076, -0.15, { tilt: -0.1 }), pale], // 貼腮墊
      [box(0.05, 0.1, 0.028, 0, 0.018, -0.245, { tilt: -0.08 }), DARK],
      // 側面的備用彈
      [box(0.008, 0.05, 0.13, 0.031, 0.05, 0.035, { fine: true }), DARK],
      ...row(4, (i) => new THREE.CylinderGeometry(0.0125, 0.0125, 0.044, 10).translate(0.043, 0.06, -0.012 + i * 0.031), deep),
      ...row(4, (i) => new THREE.CylinderGeometry(0.0132, 0.0132, 0.014, 10).translate(0.043, 0.035, -0.012 + i * 0.031), BRASS),
      [logo(0.056, -1, 0.0288, 0.052, -0.026), main],
      [logo(0.052, 1, 0.0288, 0.054, 0.134), main], // 這一側的後面裝了備用彈
      [guard(0.03, 0.002, 0.029), DARK],
      [trigger(0.026, 0.002), STEEL],
    ],
    // 前護木：開火後往後拉一下
    slide: [
      [tube(0.034, 0.27, 0.42, 0.038, { sides: 18 }), main],
      ...row(6, (i) => ring(0.0335, 0.005, 0.284 + i * 0.0245, 0.038), deep),
      ...[0.268, 0.422].map((z) => [ring(0.03, 0.007, z, 0.038), WHITE]),
    ],
    muzzle: [0, 0.078, 0.565],
    left: [0, 0.005, 0.25],
  }),

  smg: ({ main, pale, deep, logo }) => ({
    body: [
      [box(0.058, 0.08, 0.27, 0, 0.055, 0.055), WHITE],
      [box(0.05, 0.024, 0.28, 0, 0.099, 0.055), main],
      ...row(9, (i) => box(0.03, 0.009, 0.013, 0, 0.114, -0.06 + i * 0.028, { fine: true }), DARK), // 上方導軌
      [box(0.053, 0.062, 0.1, 0, 0.06, 0.24), main],
      ...both((side) => [0, 1, 2].map((i) => box(0.006, 0.03, 0.013, side * 0.0265, 0.06, 0.21 + i * 0.028, { fine: true })), DARK)
        .flatMap(([list, color]) => list.map((piece) => [piece, color])), // 散熱孔
      [tube(0.017, 0.28, 0.37, 0.066), DARK],
      ...row(3, (i) => ring(0.018, 0.0045, 0.315 + i * 0.02, 0.066), STEEL),
      [box(0.006, 0.026, 0.07, -0.029, 0.072, 0.06, { fine: true }), DARK], // 拋殼口
      [box(0.022, 0.012, 0.02, 0.036, 0.085, 0.13, { fine: true }), STEEL], // 拉柄
      [box(0.04, 0.1, 0.052, 0, -0.024, -0.012, { tilt: 0.24 }), main],
      ...row(4, (i) => box(0.0425, 0.007, 0.05, 0, -0.054 + i * 0.018, -0.02 + i * 0.0045, { tilt: 0.24, fine: true }), deep),
      // 微彎的彈匣
      [box(0.038, 0.075, 0.052, 0, -0.005, 0.128, { tilt: -0.06 }), DARK],
      [box(0.036, 0.075, 0.049, 0, -0.068, 0.137, { tilt: -0.2 }), pale],
      [box(0.036, 0.055, 0.049, 0, -0.118, 0.153, { tilt: -0.36 }), pale],
      [box(0.041, 0.016, 0.056, 0, -0.146, 0.163, { tilt: -0.36 }), main],
      // 伸縮槍托。桿子要離槍身的圓角夠遠，才不會從邊緣穿出來
      ...both((side) => tube(0.0065, -0.2, -0.06, 0.07, { x: side * 0.015, sides: 8 }), STEEL),
      [box(0.056, 0.095, 0.022, 0, 0.055, -0.205), DARK],
      [box(0.054, 0.012, 0.016, 0, 0.1, -0.07, { fine: true }), DARK], // 比護木寬一點，兩個面不重疊
      // 紅點瞄準鏡
      [box(0.034, 0.016, 0.055, 0, 0.126, 0.04, { fine: true }), DARK],
      [ring(0.021, 0.006, 0.055, 0.15), DARK],
      [new THREE.CircleGeometry(0.019, 18).translate(0, 0.15, 0.053), pale],
      [new THREE.CircleGeometry(0.019, 18).rotateY(Math.PI).translate(0, 0.15, 0.053), pale],
      ...both((side) => stud(0.009, side, 0.0295, 0.036, 0.005), main),
      ...both((side) => logo(0.056, side, 0.0298, 0.05, 0.142), main),
      [guard(0.05, 0.002, 0.027), DARK],
      [trigger(0.046, 0.002), STEEL],
    ],
    muzzle: [0, 0.066, 0.375],
    left: [0, 0.028, 0.21],
  }),

  rifle: ({ main, pale, deep, logo }) => ({
    body: [
      [box(0.054, 0.052, 0.25, 0, 0.034, 0.05), WHITE],
      [box(0.052, 0.046, 0.27, 0, 0.078, 0.055), main],
      [box(0.006, 0.02, 0.065, -0.027, 0.076, 0.07, { fine: true }), DARK],
      // 護木與散熱孔
      [box(0.056, 0.066, 0.24, 0, 0.066, 0.3), main],
      ...both((side) => [0, 1, 2, 3].map((i) => box(0.006, 0.02, 0.034, side * 0.0278, 0.07, 0.225 + i * 0.05, { fine: true })), DARK)
        .flatMap(([list, color]) => list.map((piece) => [piece, color])),
      [box(0.058, 0.012, 0.2, 0, 0.037, 0.3, { fine: true }), WHITE],
      [box(0.022, 0.012, 0.47, 0, 0.106, 0.17, { fine: true }), DARK],
      ...row(14, (i) => box(0.026, 0.008, 0.014, 0, 0.113, -0.05 + i * 0.034, { fine: true }), DARK),
      [tube(0.013, 0.41, 0.56, 0.07), STEEL],
      [tube(0.019, 0.53, 0.595, 0.07), DARK], // 制退器
      ...row(3, (i) => ring(0.019, 0.0035, 0.543 + i * 0.018, 0.07), STEEL),
      [box(0.012, 0.045, 0.02, 0, 0.13, 0.395, { fine: true }), DARK],
      // 瞄準鏡
      [box(0.022, 0.024, 0.02, 0, 0.126, 0.02, { fine: true }), DARK],
      [box(0.022, 0.024, 0.02, 0, 0.126, 0.1, { fine: true }), DARK],
      [tube(0.021, -0.035, 0.15, 0.153), DARK],
      [tube(0.021, 0.14, 0.175, 0.153, { end: 0.029 }), DARK],
      [ring(0.028, 0.004, 0.176, 0.153), main],
      [new THREE.CircleGeometry(0.026, 20).translate(0, 0.153, 0.1765), pale],
      [new THREE.CircleGeometry(0.018, 18).rotateY(Math.PI).translate(0, 0.153, -0.036), pale],
      [new THREE.CylinderGeometry(0.011, 0.011, 0.018, 12).translate(0, 0.178, 0.06), STEEL],
      // 握把與彈匣
      [box(0.04, 0.1, 0.05, 0, -0.026, -0.02, { tilt: 0.34 }), DARK],
      ...both((side) => box(0.006, 0.06, 0.032, side * 0.019, -0.026, -0.02, { tilt: 0.34, fine: true }), main),
      [box(0.036, 0.075, 0.066, 0, -0.012, 0.125, { tilt: -0.08 }), pale],
      [box(0.036, 0.07, 0.065, 0, -0.067, 0.136, { tilt: -0.24 }), pale],
      [box(0.036, 0.05, 0.064, 0, -0.112, 0.153, { tilt: -0.42 }), pale],
      [box(0.041, 0.016, 0.07, 0, -0.139, 0.164, { tilt: -0.42 }), deep],
      // 槍托
      [tube(0.016, -0.2, -0.07, 0.064), DARK],
      [box(0.044, 0.075, 0.13, 0, 0.05, -0.185), WHITE],
      [box(0.046, 0.022, 0.12, 0, 0.087, -0.18), main],
      [box(0.048, 0.115, 0.024, 0, 0.034, -0.255), DARK],
      ...both((side) => logo(0.054, side, 0.0228, 0.044, -0.182), main),
      ...both((side) => stud(0.008, side, 0.0275, 0.03, -0.02), main),
      [guard(0.035, 0, 0.027), DARK],
      [trigger(0.031, 0), STEEL],
    ],
    muzzle: [0, 0.07, 0.6],
    left: [0, 0.025, 0.25],
  }),

  // 璃奈大招的機槍：六根槍管繞著軸心轉
  minigun: ({ main, pale, deep }) => ({
    body: [
      [box(0.1, 0.1, 0.2, 0, 0.05, 0.02), WHITE],
      [box(0.106, 0.034, 0.19, 0, 0.098, 0.02), main],
      [tube(0.052, 0.11, 0.17, 0.05, { sides: 24 }), DARK],
      [new THREE.CylinderGeometry(0.056, 0.056, 0.075, 24).rotateZ(HALF).translate(0, -0.02, 0.05), pale], // 彈鼓
      ...both((side) => stud(0.034, side, 0.0385, -0.02, 0.05), deep),
      ...both((side) => stud(0.016, side, 0.0535, 0.05, 0.02), '#ff5fb4'), // 發光的側燈
      ...row(4, (i) => box(0.05, 0.008, 0.014, 0, 0.118, -0.045 + i * 0.036, { fine: true }), DARK),
      [tube(0.034, -0.14, -0.075, 0.05, { sides: 18 }), STEEL],
      [box(0.04, 0.09, 0.05, 0, -0.025, -0.03, { tilt: 0.24 }), DARK],
    ],
    axis: 0.05,
    barrels: [
      ...row(6, (i) => tube(0.0125, 0.16, 0.6, 0, { sides: 10 }).translate(Math.cos((i / 6) * TAU) * 0.032, Math.sin((i / 6) * TAU) * 0.032, 0), STEEL),
      [tube(0.05, 0.31, 0.335, 0, { sides: 24 }), main],
      [tube(0.05, 0.54, 0.575, 0, { sides: 24 }), DARK],
      ...row(3, (i) => box(0.014, 0.014, 0.04, Math.cos((i / 3) * TAU) * 0.049, Math.sin((i / 3) * TAU) * 0.049, 0.557, { fine: true }), pale),
    ],
    muzzle: [0, 0.05, 0.62],
  }),

  // 演唱會的螢光棒：素面的深色握把，接一小段代表色，再來就是發光的棒身
  saber: ({ main }) => ({
    body: [
      [tube(0.0215, -0.145, 0.1, 0, { sides: 24 }), DARK],
      [tube(0.018, -0.151, -0.145, 0, { end: 0.0215, sides: 24 }), DARK], // 尾端收一點圓角
      [tube(0.0215, 0.1, 0.122, 0, { sides: 24 }), main],
    ],
    beam: { r: 0.0125, from: 0.115, to: 0.92 },
    blade: [0.13, 0.93],
    left: [0, 0, -0.085],
  }),

  bat: ({ main, pale, deep, logo }) => {
    const outline = [[0, -0.165], [0.026, -0.163], [0.031, -0.152], [0.027, -0.14], [0.0165, -0.13], [0.0155, 0.06], [0.019, 0.2], [0.028, 0.36], [0.039, 0.5], [0.0435, 0.6], [0.0435, 0.76]];
    const cap = [[0.0435, 0.755], [0.0425, 0.785], [0.036, 0.803], [0.02, 0.811], [0, 0.812]];
    const lathe = (points) => new THREE.LatheGeometry(points.map(([r, z]) => new THREE.Vector2(r, z)), 28).rotateX(HALF);
    const at = (z) => {
      const i = outline.findIndex(([, end]) => end >= z);
      const [[r0, z0], [r1, z1]] = [outline[i - 1], outline[i]];
      return r0 + ((r1 - r0) * (z - z0)) / (z1 - z0);
    };
    const band = (from, to) => tube(at(from) + 0.0008, from, to, 0, { end: at(to) + 0.0008, sides: 28 });
    // 握把纏帶：沿著握把繞的螺旋
    class Coil extends THREE.Curve {
      getPoint(t, out = new THREE.Vector3()) {
        const angle = t * TAU * 9;
        return out.set(Math.cos(angle) * 0.0155, Math.sin(angle) * 0.0155, -0.128 + 0.2 * t);
      }
    }
    return {
      body: [
        [lathe(outline), main],
        [lathe(cap), WHITE],
        [new THREE.TubeGeometry(new Coil(), 108, 0.0052, 4), DARK],
        [band(0.075, 0.09), WHITE],
        [band(0.3, 0.33), WHITE],
        [band(0.338, 0.346), deep],
        [band(0.7, 0.735), WHITE],
        [band(0.685, 0.693), deep],
        ...both((side) => logo.wrapped(0.074, side, 0.612, at), WHITE),
        ...both((side) => star(0.017, 0.008, 0.005).rotateY(side * HALF).translate(side * 0.0385, 0, 0.52), pale),
      ],
      blade: [0.3, 0.81],
      left: [0, 0, -0.08],
    };
  },
};

// ---- 組合 ----

const material = toon({ vertexColors: true });
const flashMaterial = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide });
const made = new Map(); // 「武器 顏色」→ 幾何。左右手、重新開始時共用
let flashShape = null;

function shapeOf(id, color) {
  const key = `${id} ${color}`;
  if (!made.has(key)) {
    const main = new THREE.Color(color);
    const mix = (other, share) => main.clone().lerp(new THREE.Color(other), share);
    const owner = ownerOf(color);
    const none = () => null;
    const logo = owner ? (size, side, x, y, z, tilt = 0) => emblem(owner, size, side).rotateX(tilt).translate(side * x, y, z) : none;
    logo.wrapped = owner ? (...where) => wrapped(owner, ...where) : none;
    const { body, slide, barrels, ...rest } = SHAPES[id]({ logo, main, pale: mix('#ffffff', 0.55), deep: mix('#2a2140', 0.35) });
    made.set(key, { ...rest, body: merged(body.filter(([piece]) => piece)), slide: slide && merged(slide), barrels: barrels && merged(barrels) });
  }
  return made.get(key);
}

// 槍口閃光：由側面看是星形的兩片交叉平面，加上中心的亮點
function buildFlash() {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [length, angle] = [i % 2 ? 0.035 : i === 0 ? 0.24 : 0.11, (i * Math.PI) / 5];
    shape[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * length, Math.sin(angle) * length);
  }
  const side = new THREE.ShapeGeometry(shape).rotateY(-HALF);
  return merged([
    [side.clone(), '#ffd75e'],
    [side.clone().rotateZ(HALF), '#ffd75e'],
    [new THREE.OctahedronGeometry(0.045), '#ffffff'],
  ]);
}

// 光劍的劍身：白色的芯，外面兩層代表色。
// 只畫外層的背面，芯就不會被蓋住，看起來像由裡往外發光；在明亮的場景裡也清楚
function createBeam({ r, from, to }) {
  const layer = (grow, options) => {
    const radius = r * grow;
    const geometry = new THREE.CapsuleGeometry(radius, to - from, 6, 14).rotateX(HALF).translate(0, 0, (from + to) / 2);
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ toneMapped: false, ...options }));
  };
  const core = layer(1, { color: '#fffafc' });
  const shell = layer(1.75, { side: THREE.BackSide });
  const halo = layer(3.1, { side: THREE.BackSide, transparent: true, opacity: 0.32, depthWrite: false });
  return { meshes: [core, shell, halo], setColor: (color) => [shell, halo].forEach((mesh) => mesh.material.color.set(color)) };
}

export function createWeaponModel(id, color) {
  const shape = shapeOf(id, color);
  const group = new THREE.Group();
  const mesh = (geometry) => {
    const part = new THREE.Mesh(geometry, material);
    part.castShadow = true;
    group.add(part);
    return part;
  };
  const point = ([x, y, z]) => {
    const node = new THREE.Object3D();
    node.position.set(x, y, z);
    group.add(node);
    return node;
  };
  const body = mesh(shape.body);
  const slide = shape.slide ? mesh(shape.slide) : null;
  const barrels = shape.barrels ? mesh(shape.barrels) : null;
  if (barrels) barrels.position.y = shape.axis;
  const beam = shape.beam ? createBeam(shape.beam) : null;
  if (beam) {
    beam.setColor(color);
    group.add(...beam.meshes);
  }
  let flash = null;
  if (shape.muzzle) {
    flashShape ??= buildFlash();
    flash = new THREE.Mesh(flashShape, flashMaterial);
    flash.position.set(...shape.muzzle);
    flash.visible = false;
    group.add(flash);
  }
  return {
    group,
    slide,
    barrels,
    flash,
    muzzle: shape.muzzle ? point(shape.muzzle) : null,
    blade: shape.blade ? { from: point([0, 0, shape.blade[0]]), to: point([0, 0, shape.blade[1]]) } : null,
    grip: { right: point([0, 0, 0]), left: shape.left ? point(shape.left) : null },

    setColor(next) {
      const other = shapeOf(id, next);
      body.geometry = other.body;
      if (slide) slide.geometry = other.slide;
      if (barrels) barrels.geometry = other.barrels;
      beam?.setColor(next);
    },

    // 幾何與主要材質是共用的，只釋放劍身自己的
    dispose() {
      group.removeFromParent();
      for (const { geometry, material: own } of beam?.meshes ?? []) {
        geometry.dispose();
        own.dispose();
      }
    },
  };
}
