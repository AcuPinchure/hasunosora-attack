// 大招用到的立體道具。遊戲中與發動動畫共用，單位為 world unit。
import * as THREE from 'three';
import { merged, toon } from '../toon.js';
import { heartShape, star } from './shapes.js';

const colored = (parts, options) => new THREE.Mesh(merged(parts), toon({ vertexColors: true, side: THREE.DoubleSide, ...options }));
const V = (x, y, z) => new THREE.Vector3(x, y, z);

// 步夢頭上的丸子：毛茸茸的一顆，外面繞著髮絲與緞帶
export function bun() {
  const parts = [[new THREE.IcosahedronGeometry(0.26, 3), '#e8837b']];
  for (let i = 0; i < 3; i++) parts.push([new THREE.TorusGeometry(0.235 - i * 0.02, 0.05, 8, 24).rotateX(Math.PI / 2 + 0.25).translate(0, -0.08 + i * 0.1, 0), i % 2 ? '#f0958c' : '#dd766f']);
  parts.push([new THREE.SphereGeometry(0.08, 12, 8).translate(0, 0.22, 0), '#f0958c']);
  return colored(parts, { emissive: '#ff9fb0', emissiveIntensity: 0.25 });
}

// 霞的棒棒糖槌：握把沿 +Y，糖果面朝 ±X
export function hammer() {
  const candy = (r, w, color) => [new THREE.CylinderGeometry(r, r, w, 40).rotateZ(Math.PI / 2).translate(0, 1.15, 0), color];
  const face = (side) => star(5, 0.48).scale(0.34, 0.34, 1).rotateY((side * Math.PI) / 2).translate(side * 0.262, 1.15, 0);
  const swirl = (side, from) => new THREE.RingGeometry(0.4, 0.47, 20, 1, from, 1.1).rotateY((side * Math.PI) / 2).translate(side * 0.258, 1.15, 0);
  return colored([
    [new THREE.CylinderGeometry(0.035, 0.035, 0.95, 10).translate(0, 0.32, 0), '#ffffff'],
    ...[0, 1, 2, 3].map((i) => [new THREE.CylinderGeometry(0.0375, 0.0375, 0.07, 10).translate(0, 0.02 + i * 0.18, 0), '#ff8fb0']),
    candy(0.52, 0.42, '#ffe41c'), candy(0.5, 0.5, '#ffd400'), candy(0.55, 0.12, '#fff6b0'),
    ...[1, -1].flatMap((side) => [[face(side), '#ffffff'], ...[0, 2.1, 4.2].map((from) => [swirl(side, from), '#ff8fb0'])]),
    // 糖果紙的蝴蝶結
    ...[1, -1].map((side) => [new THREE.ConeGeometry(0.13, 0.24, 8).rotateX((side * Math.PI) / 2).translate(0, 0.62, side * 0.13), '#ff6f9c']),
  ], { emissive: '#ffd000', emissiveIntensity: 0.18 });
}

// 栞子的扇子：展開的扇面在 XY 平面，握把在原點
export function fan() {
  const parts = [];
  const [from, span, blades] = [-1.15, 2.3, 9];
  for (let i = 0; i < blades; i++) {
    const a = from + (span * (i + 0.5)) / blades;
    const paper = new THREE.RingGeometry(0.17, 0.44, 3, 1, Math.PI / 2 - (from + (span * (i + 1)) / blades), span / blades);
    parts.push([paper.translate(0, 0, i % 2 ? 0.006 : -0.006), i % 2 ? '#39b184' : '#7fe0bb']);
    parts.push([new THREE.PlaneGeometry(0.014, 0.46).translate(0, 0.23, 0.012).rotateZ(-a), '#5a3b2c']);
  }
  parts.push([new THREE.RingGeometry(0.41, 0.445, 24, 1, Math.PI / 2 - from - span, span).translate(0, 0, 0.014), '#ffd76a']);
  return colored(parts, { emissive: '#39b184', emissiveIntensity: 0.2 });
}

// 米雅的大棒球
export function baseball(radius = 0.45) {
  const parts = [[new THREE.SphereGeometry(radius, 28, 20), '#ffffff']];
  const points = Array.from({ length: 65 }, (_, i) => {
    const t = (i / 64) * Math.PI * 2;
    return V(Math.cos(t) + 0.42 * Math.cos(3 * t), Math.sin(t) - 0.42 * Math.sin(3 * t), 1.05 * Math.sin(2 * t)).setLength(radius * 1.005);
  });
  parts.push([new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, true), 96, radius * 0.045, 6, true), '#e0344c']);
  return colored(parts, { emissive: '#fff3c4', emissiveIntensity: 0.35 });
}

// 愛的愛心：圓潤的立體心形，尖端朝 -Y
export function heart() {
  const make = (scale, depth) => new THREE.ExtrudeGeometry(heartShape(), { depth, bevelEnabled: true, bevelThickness: 0.22, bevelSize: 0.18, bevelSegments: 4, curveSegments: 10 }).translate(0, 0, -depth / 2).scale(scale, scale, scale);
  return { geometry: merged([[make(0.2, 0.25), '#ffb52b'], [make(0.11, 0.62).translate(-0.045, 0.06, 0), '#fff2b8']]), material: toon({ vertexColors: true, emissive: '#ffb020', emissiveIntensity: 0.45 }) };
}

// 艾瑪的山羊ネーヴェ：坐著，白色長毛、彎彎的角、脖子掛鈴鐺。面向 +Z，坐高約 1.6
export function goat() {
  const wool = '#fbf8ef';
  const shade = '#e9e2d2';
  const ball = (r, x, y, z, color = wool, sx = 1, sy = 1, sz = 1) => [new THREE.SphereGeometry(r, 18, 14).scale(sx, sy, sz).translate(x, y, z), color];
  const parts = [
    ball(0.52, 0, 0.44, -0.15, wool, 1.05, 0.85, 1.2), ball(0.42, 0, 0.72, 0.12, wool, 0.95, 1.05, 0.9),
    ...[[-0.35, 0.3, 0.05], [0.35, 0.3, 0.05], [-0.38, 0.32, -0.45], [0.38, 0.32, -0.45], [0, 0.55, -0.6]].map(([x, y, z]) => ball(0.3, x, y, z)),
    ...Array.from({ length: 7 }, (_, i) => ball(0.13, Math.sin((i / 7) * 6.28) * 0.34, 0.86 + 0.06 * Math.cos(i * 2.4), 0.2 + Math.cos((i / 7) * 6.28) * 0.28, shade)),
    ball(0.33, 0, 1.22, 0.32, wool, 0.95, 1, 1), ball(0.2, 0, 1.12, 0.6, '#fff3e4', 1, 0.8, 0.9), ball(0.13, 0, 1.5, 0.36, wool, 1.5, 0.7, 1),
    ball(0.05, 0, 1.17, 0.77, '#f0a6a0', 1.3, 0.8, 0.6), // 鼻子
    [new THREE.ConeGeometry(0.075, 0.24, 8).rotateX(Math.PI).translate(0, 0.9, 0.62), shade], // 鬍子
  ];
  for (const side of [-1, 1]) {
    parts.push(ball(0.045, side * 0.15, 1.27, 0.605, '#38302e', 1, 1.25, 0.6), ball(0.016, side * 0.138, 1.292, 0.635, '#ffffff'));
    parts.push(ball(0.055, side * 0.22, 1.14, 0.57, '#ffc6bd', 1.2, 0.7, 0.5));
    parts.push([new THREE.SphereGeometry(0.12, 12, 8).scale(1.7, 0.45, 0.8).rotateZ(side * -0.35).translate(side * 0.42, 1.22, 0.26), wool]);
    const horn = new THREE.CatmullRomCurve3([V(side * 0.12, 1.48, 0.3), V(side * 0.2, 1.72, 0.2), V(side * 0.3, 1.8, 0), V(side * 0.36, 1.68, -0.16)]);
    parts.push([new THREE.TubeGeometry(horn, 14, 0.055, 8), '#cdb48c']);
    parts.push([new THREE.CapsuleGeometry(0.1, 0.35, 4, 10).rotateX(1.25).translate(side * 0.24, 0.12, 0.5), wool], ball(0.1, side * 0.24, 0.09, 0.74, '#6b5a4e'));
  }
  parts.push([new THREE.TorusGeometry(0.29, 0.035, 8, 28).rotateX(1.95).translate(0, 0.95, 0.3), '#c23b4a'], ball(0.085, 0, 0.78, 0.58, '#ffcf4a'));
  const mesh = colored(parts);
  mesh.castShadow = true;
  return mesh;
}

// 嵐珠的羽翼：左右各一組羽毛，根部在原點，張開時往 ±X。回傳 { group, flap(角度, 張開程度) }
export function wings() {
  const material = toon({ vertexColors: true, side: THREE.DoubleSide, transparent: true, emissive: '#ff8fa0', emissiveIntensity: 0.12 });
  const quill = new THREE.Shape();
  quill.moveTo(0, 0);
  quill.bezierCurveTo(0.16, 0.25, 0.2, 0.86, 0.03, 1);
  quill.bezierCurveTo(-0.15, 0.88, -0.14, 0.25, 0, 0);
  const shaft = (z) => [new THREE.PlaneGeometry(0.018, 0.84).translate(0, 0.45, z), '#fff1d0'];
  const plume = merged([[new THREE.ShapeGeometry(quill, 10), '#ffffff'], shaft(0.003), shaft(-0.003)]);
  const group = new THREE.Group();
  const sides = [1, -1].map((side) => {
    const wing = new THREE.Group();
    const parts = [];
    // 三層：外側的長羽、中間、靠近根部的短羽。上面的最長，越往下越短
    const layers = [
      { count: 8, length: 1.3, from: 0.35, to: 2.15, root: '#ff9dab', tip: '#d9485f' },
      { count: 7, length: 0.86, from: 0.42, to: 2.05, root: '#ffd0d4', tip: '#f58c9a' },
      { count: 5, length: 0.5, from: 0.5, to: 1.9, root: '#fff3d6', tip: '#ffcf8a' },
    ];
    layers.forEach(({ count, length, from, to, root, tip }, layer) => {
      for (let i = 0; i < count; i++) {
        const t = i / (count - 1);
        const long = length * (1.02 - 0.55 * t ** 1.3) * (i === 0 ? 0.88 : 1);
        for (const face of [1, -1]) { // 正反兩面都看得到前面的那幾層
          if (layer === 0 && face < 0) continue;
          const piece = plume.clone().scale(length * 0.95, long, 1).translate(0, 0.08, face * (layer * 0.05 + i * 0.005)).rotateZ(-(from + (to - from) * t));
          const { position, color } = piece.attributes;
          const [near, far] = [new THREE.Color(root), new THREE.Color(tip)];
          for (let v = 0; v < position.count; v++) {
            const shade = near.clone().lerp(far, Math.min(1, Math.hypot(position.getX(v), position.getY(v)) / long) ** 1.5);
            color.setXYZ(v, color.getX(v) * shade.r, color.getY(v) * shade.g, color.getZ(v) * shade.b);
          }
          parts.push(piece);
        }
      }
    });
    const geometry = mergeAll(parts);
    if (side < 0) geometry.scale(-1, 1, 1);
    wing.add(new THREE.Mesh(geometry, material));
    wing.position.x = side * 0.05;
    group.add(wing);
    return { wing, side };
  });
  return {
    group,
    material,
    flap(angle, open) {
      for (const { wing, side } of sides) {
        wing.rotation.set(0, side * (0.45 - angle), side * (1 - open) * -1.1);
        wing.scale.setScalar(Math.max(0.001, open));
      }
    },
  };
}
const mergeAll = (parts) => {
  const total = parts.reduce((sum, { attributes }) => sum + attributes.position.count, 0);
  const geometry = new THREE.BufferGeometry();
  for (const [name, width] of [['position', 3], ['normal', 3], ['color', 3]]) {
    const data = new Float32Array(total * width);
    let at = 0;
    for (const { attributes } of parts) {
      data.set(attributes[name].array, at);
      at += attributes[name].array.length;
    }
    geometry.setAttribute(name, new THREE.BufferAttribute(data, width));
  }
  return geometry;
};

// 璃奈的板子：一片面向 +Z 的畫板。face 為 blank、smile
export function board() {
  const draw = (face) => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 256, height: 192 });
    const g = canvas.getContext('2d');
    g.fillStyle = '#ffffff';
    g.fillRect(0, 0, 256, 192);
    g.strokeStyle = '#ff7fc0';
    g.lineWidth = 12;
    g.strokeRect(6, 6, 244, 180);
    g.strokeStyle = g.fillStyle = '#3a3550';
    g.lineCap = 'round';
    g.lineWidth = 11;
    const arc = (x, y, r, from, to) => {
      g.beginPath();
      g.arc(x, y, r, from, to);
      g.stroke();
    };
    if (face === 'smile') {
      arc(74, 92, 24, Math.PI * 1.1, Math.PI * 1.9);
      arc(182, 92, 24, Math.PI * 1.1, Math.PI * 1.9);
      arc(128, 104, 34, Math.PI * 0.1, Math.PI * 0.9);
      g.fillStyle = '#ff9fcb';
      for (const x of [44, 212]) g.fillRect(x - 15, 112, 30, 13);
    } else {
      for (const x of [74, 182]) {
        g.beginPath();
        g.moveTo(x - 20, 88);
        g.lineTo(x + 20, 88);
        g.stroke();
      }
      g.beginPath();
      g.moveTo(108, 130);
      g.lineTo(148, 130);
      g.stroke();
    }
    const texture = new THREE.CanvasTexture(canvas);
    texture.colorSpace = THREE.SRGBColorSpace;
    return texture;
  };
  const faces = { blank: draw('blank'), smile: draw('smile') };
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(0.72, 0.54), new THREE.MeshBasicMaterial({ map: faces.blank, side: THREE.DoubleSide, transparent: true, toneMapped: false }));
  mesh.userData = {
    set(face) {
      mesh.material.map = faces[face];
    },
    dispose: () => Object.values(faces).forEach((texture) => texture.dispose()),
  };
  return mesh;
}

// 雫的白色面具，分成左右兩半，裂開後各自飛走。面向 +Z
export function mask() {
  const half = (side) => {
    const shape = new THREE.Shape();
    shape.moveTo(0, 0.42);
    shape.bezierCurveTo(0.3, 0.46, 0.44, 0.25, 0.42, 0.02);
    shape.bezierCurveTo(0.4, -0.25, 0.18, -0.42, 0, -0.44);
    for (const [x, y] of [[0.03, -0.3], [-0.03, -0.16], [0.04, -0.02], [-0.03, 0.14], [0.03, 0.28]]) shape.lineTo(side * x, y); // 兩半的裂縫剛好相合
    const eye = new THREE.Path();
    eye.moveTo(0.1, 0.02);
    eye.quadraticCurveTo(0.21, 0.12, 0.33, 0.02);
    eye.quadraticCurveTo(0.21, -0.02, 0.1, 0.02);
    shape.holes.push(eye);
    const geometry = new THREE.ShapeGeometry(shape, 12);
    const { position } = geometry.attributes;
    for (let i = 0; i < position.count; i++) position.setZ(i, -0.55 * position.getX(i) ** 2 - 0.2 * position.getY(i) ** 2);
    if (side < 0) geometry.scale(-1, 1, 1);
    geometry.computeVertexNormals();
    return new THREE.Mesh(geometry, new THREE.MeshBasicMaterial({ color: '#f7fbff', side: THREE.DoubleSide, transparent: true, toneMapped: false }));
  };
  const group = new THREE.Group();
  group.add(half(1), half(-1));
  return group;
}
