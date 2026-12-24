// 測試場：取材自校舍三樓走廊的自製場景。遠側兩面是牆，近側只有矮緣，不擋視線。
// 靜態的東西依材質合併，整個場地只需要畫幾次。
import * as THREE from 'three';
import { ARENA } from '../config.js';
import { hash } from '../anim/motion.js';
import { merged, toon } from './toon.js';

const HALF = ARENA.size / 2;
const HEIGHT = 3;
const TILES = 10; // 地磚花色每幾塊重複一次
const TILE = ['#c5c9c9', '#cfb6be', '#a899c0', '#c7cbca', '#c9bcb7', '#b9afc8'];
const COLOR = {
  low: '#9db0dd', green: '#2f8a6d', high: '#a9b8d8', skirting: '#3d4b72', rail: '#7f95c4', frame: '#8d93a3',
  orange: '#f0803f', yellow: '#edc044', board: '#efe3e4', boardEdge: '#a6c65a', handle: '#dfe4ee', glass: '#6f9fe0',
  cabinet: '#e8dbaa', red: '#d8463f', ledge: '#b7c3e2',
};
const PAPER = ['#f3a86b', '#8ecfe0', '#f2d96a', '#b7a2dd', '#9fd38a', '#f4a3b4', '#ffffff'];

function paint(width, height, draw) {
  const canvas = Object.assign(document.createElement('canvas'), { width, height });
  draw(canvas.getContext('2d'));
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

// 地磚：每塊有些微的明暗變化與淡淡的反光，接縫是一深一淺的細線
function tiles() {
  const size = 128;
  const texture = paint(size * TILES, size * TILES, (g) => {
    for (let y = 0; y < TILES; y++)
      for (let x = 0; x < TILES; x++) {
        const [left, top, n] = [x * size, y * size, y * TILES + x];
        g.fillStyle = TILE[Math.floor(hash(3, n) * TILE.length)];
        g.fillRect(left, top, size, size);
        const shine = g.createLinearGradient(left, top, left + size, top + size);
        const strength = 0.06 + 0.12 * hash(5, n);
        shine.addColorStop(0, `rgb(255 255 255 / ${strength})`);
        shine.addColorStop(0.45, 'rgb(255 255 255 / 0.02)');
        shine.addColorStop(1, `rgb(60 50 100 / ${strength * 0.7})`);
        g.fillStyle = shine;
        g.fillRect(left, top, size, size);
        g.fillStyle = 'rgb(105 98 130 / 0.75)';
        g.fillRect(left, top, size, 2);
        g.fillRect(left, top, 2, size);
        g.fillStyle = 'rgb(255 255 255 / 0.3)';
        g.fillRect(left + 2, top + 2, size - 2, 1.5);
        g.fillRect(left + 2, top + 2, 1.5, size - 2);
      }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.setScalar(ARENA.size / TILES);
  return texture;
}

// 蓋在地磚上的光影：牆邊的陰影，以及窗戶照進來的斜光
function lighting() {
  const size = 512;
  return paint(size, size, (g) => {
    const unit = size / ARENA.size;
    // 先畫在很小的畫布再放大，邊緣就會柔和。Safari 不支援 canvas 的 filter
    const small = Object.assign(document.createElement('canvas'), { width: size / 8, height: size / 8 });
    const s = small.getContext('2d');
    s.scale(1 / 8, 1 / 8);
    s.fillStyle = 'rgb(255 247 225 / 0.2)';
    for (let i = -1; i < 5; i++)
      for (const part of [0, 1]) {
        const x = (i * 7 + 1 + part * 1.9) * unit;
        s.beginPath();
        for (const [dx, y] of [[0, 3], [1.6, 3], [8.6, 27], [7, 27]]) s.lineTo(x + dx * unit, y * unit);
        s.fill();
      }
    g.imageSmoothingQuality = 'high';
    g.drawImage(small, 0, 0, size, size);
    for (const [x, y] of [[1, 0], [0, 1]]) {
      const shade = g.createLinearGradient(0, 0, x * unit * 2.4, y * unit * 2.4);
      shade.addColorStop(0, 'rgb(48 42 92 / 0.42)');
      shade.addColorStop(0.35, 'rgb(48 42 92 / 0.14)');
      shade.addColorStop(1, 'rgb(48 42 92 / 0)');
      g.fillStyle = shade;
      g.fillRect(0, 0, size, size);
    }
  });
}

// 一面牆。u 沿著牆由 0 到 ARENA.size，out 為突出牆面多少，正面朝 +Z
function buildWall(numbers) {
  const parts = [];
  const signs = [];
  const box = (color, u, y, w, h, out, depth = 0.05) => parts.push([new THREE.BoxGeometry(w, h, depth).translate(u, y, out - depth / 2), color]);
  const middle = ARENA.size / 2;
  box(COLOR.low, middle, 0.5, ARENA.size, 1, 0, 0.3);
  box(COLOR.green, middle, 1.5, ARENA.size, 1, 0, 0.3);
  box(COLOR.high, middle, 2.5, ARENA.size, 1, 0, 0.3);
  box(COLOR.skirting, middle, 0.09, ARENA.size, 0.18, 0.03);
  box(COLOR.rail, middle, 1, ARENA.size, 0.05, 0.02);
  box(COLOR.rail, middle, 2.02, ARENA.size, 0.09, 0.03);
  box(COLOR.high, middle, HEIGHT + 0.03, ARENA.size + 0.3, 0.08, 0.06, 0.4);
  for (let u = 3; u < ARENA.size; u += 3) box('#8296c4', u, 0.6, 0.02, 0.8, 0.006, 0.02);

  // 每 7.5 單位一組：教室門、公佈欄，以及消防箱或置物櫃
  numbers.forEach((number, i) => {
    const start = i * 7.5;
    const door = start + 1.6;
    const color = i % 2 ? COLOR.yellow : COLOR.orange;
    box(COLOR.frame, door, 1.1, 1.42, 2.2, 0.05);
    box(color, door, 1.07, 1.2, 2.06, 0.07);
    parts.push([new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24).rotateX(Math.PI / 2).scale(1, 1.35, 1).translate(door, 1.55, 0.08), COLOR.frame]);
    parts.push([new THREE.CylinderGeometry(0.165, 0.165, 0.03, 24).rotateX(Math.PI / 2).scale(1, 1.35, 1).translate(door, 1.55, 0.09), COLOR.glass]);
    parts.push([new THREE.CapsuleGeometry(0.022, 0.6, 3, 8).translate(door + 0.47, 0.95, 0.13), COLOR.handle]);
    for (const y of [0.68, 1.22]) box(COLOR.handle, door + 0.47, y, 0.03, 0.03, 0.13, 0.08);
    box(COLOR.frame, door, 0.2, 0.7, 0.14, 0.08, 0.02);
    signs.push({ number, u: door + 1.02, y: 2.28 });

    const board = start + 4.4;
    box(COLOR.boardEdge, board, 1.52, 2.3, 0.94, 0.05);
    box(COLOR.board, board, 1.52, 2.2, 0.84, 0.06);
    for (let n = 0; n < 11; n++) {
      const [w, h] = [0.16 + 0.16 * hash(number, n), 0.16 + 0.12 * hash(number, n + 20)];
      const [x, y] = [-0.92 + (n % 6) * 0.36, n < 6 ? 0.2 : -0.2];
      box(PAPER[Math.floor(hash(number, n + 40) * PAPER.length)], board + x + 0.05 * hash(number, n + 60), 1.52 + y, w, h, 0.067, 0.02);
    }

    const extra = start + 6.45;
    if (i % 2) {
      box(COLOR.cabinet, extra, 0.72, 0.8, 1.44, 0.14, 0.2);
      box('#cbbd88', extra - 0.17, 0.72, 0.012, 1.36, 0.146, 0.02);
      parts.push([new THREE.SphereGeometry(0.07, 12, 8).translate(extra + 0.1, 1.22, 0.15), COLOR.red]);
    } else
      for (let n = 0; n < 6; n++) {
        const [x, y] = [extra - 0.3 + (n % 3) * 0.3, 0.36 + Math.floor(n / 3) * 0.6];
        box(COLOR.yellow, x, y, 0.28, 0.58, 0.18, 0.24);
        box('#b98f2a', x + 0.08, y + 0.05, 0.03, 0.12, 0.19, 0.03);
      }
  });
  return { geometry: merged(parts), signs };
}

// 教室號碼牌：所有號碼畫在同一張貼圖上
function buildSigns(signs) {
  const [w, h] = [128, 96];
  const map = paint(w, h * signs.length, (g) => {
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = '700 58px Huninn, sans-serif';
    signs.forEach(({ number }, i) => {
      g.fillStyle = '#e9fff8';
      g.fillRect(0, i * h, w, h);
      g.fillStyle = '#35b894';
      g.fillRect(6, i * h + 6, w - 12, h - 12);
      g.fillStyle = '#ffffff';
      g.fillText(number, w / 2, i * h + h / 2 + 3);
    });
  });
  const planes = signs.map(({ u, y }, i) => {
    const plane = new THREE.PlaneGeometry(0.44, 0.33).translate(u, y, 0.08);
    const { uv } = plane.attributes;
    for (let n = 0; n < uv.count; n++) uv.setY(n, 1 - (i + 1 - uv.getY(n)) / signs.length);
    return [plane, '#ffffff'];
  });
  return { geometry: merged(planes), material: new THREE.MeshBasicMaterial({ map }) };
}

export function createField() {
  const group = new THREE.Group();
  const plane = () => new THREE.PlaneGeometry(ARENA.size, ARENA.size).rotateX(-Math.PI / 2);
  const floor = new THREE.Mesh(plane(), new THREE.MeshLambertMaterial({ map: tiles() }));
  floor.receiveShadow = true;
  const light = new THREE.Mesh(plane(), new THREE.MeshBasicMaterial({ map: lighting(), transparent: true, depthWrite: false }));
  light.position.y = 0.004;
  group.add(floor, light);

  // 牆的正面朝 +Z；第二面轉 90 度後朝 +X
  const material = toon({ vertexColors: true });
  for (const [numbers, turn, x, z] of [[[301, 302, 303, 304], 0, -HALF, -HALF], [[305, 306, 307, 308], Math.PI / 2, -HALF, HALF]]) {
    const { geometry, signs } = buildWall(numbers);
    const wall = new THREE.Mesh(geometry, material);
    const plates = buildSigns(signs);
    wall.add(new THREE.Mesh(plates.geometry, plates.material));
    wall.rotation.y = turn;
    wall.position.set(x, 0, z);
    wall.castShadow = wall.receiveShadow = true;
    group.add(wall);
  }

  // 近側的矮緣，外側往下延伸並淡入背景，場地像浮在空中的平台
  const rim = [];
  for (const [w, d, x, z] of [[ARENA.size + 0.5, 0.25, 0.125, HALF + 0.125], [0.25, ARENA.size, HALF + 0.125, 0]]) {
    rim.push([new THREE.BoxGeometry(w, 0.16, d).translate(x, 0.08, z), COLOR.ledge]);
    rim.push([new THREE.BoxGeometry(w, 0.5, d).translate(x, -0.25, z), COLOR.skirting]);
    rim.push([new THREE.BoxGeometry(w - 0.02, 1.6, d - 0.02).translate(x, -1.2, z), '#7f95c4']);
  }
  const edge = new THREE.Mesh(merged(rim), material);
  edge.receiveShadow = true;
  group.add(edge);

  return {
    group,
    dispose() {
      group.traverse(({ geometry, material: used }) => {
        geometry?.dispose();
        used?.map?.dispose();
        used?.dispose();
      });
    },
  };
}
