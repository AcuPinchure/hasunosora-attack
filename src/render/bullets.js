// 子彈的樣式。目前為比較用的樣品，選定之後只留一種。
//
// 每一種由幾層旋轉體疊成，頭在原點、往 -Z 拖出長度 1：
//   points  [[z, 半徑, 顏色, 不透明度 = 1], …] 由頭到尾
//   edge    只畫背面，當作外圍的描邊，不會蓋住裡面
// long、thick 為長度與粗細相對於原本的倍數；顏色 tint 為角色代表色（加深、加濃）
import * as THREE from 'three';

const NAVY = '#17204d';
const SIDES = 10;

export const STYLES = {
  now: { name: '現在' },
  // 漫畫的描邊：深藍外框、鮮黃彈身、白色彈頭
  A: {
    name: 'A 漫畫描邊', long: 1, thick: 1,
    layers: [
      { edge: true, points: [[0.09, 0, NAVY], [0.06, 0.07, NAVY], [-0.1, 0.085, NAVY], [-1.05, 0.02, NAVY], [-1.08, 0, NAVY]] },
      { points: [[0.03, 0, '#ffffff'], [0, 0.045, '#ffffff'], [-0.22, 0.05, '#ffffff'], [-0.24, 0.05, '#ffd21f'], [-0.6, 0.032, '#ffb300'], [-1, 0.006, '#ff8a00']] },
    ],
  },
  // 雷射：白熱的芯，外面包著濃濃的代表色
  B: {
    name: 'B 代表色雷射', long: 1.7, thick: 1,
    layers: [
      { edge: true, points: [[0.05, 0, 'tint'], [0.02, 0.085, 'tint'], [-0.12, 0.1, 'tint'], [-0.7, 0.075, 'tint'], [-1, 0, 'tint']] },
      { points: [[0.01, 0, '#ffffff'], [-0.01, 0.042, '#ffffff'], [-0.5, 0.04, '#ffffff'], [-0.85, 0, '#ffffff']] },
    ],
  },
  // 墨線：深色的彈道，前端是燒紅的彈頭
  C: {
    name: 'C 墨色彈道', long: 1.9, thick: 1,
    layers: [
      { points: [[-0.12, 0, NAVY], [-0.13, 0.05, NAVY], [-0.5, 0.034, NAVY, 0.95], [-1, 0.006, NAVY, 0.25]] },
      { edge: true, points: [[0.05, 0, NAVY], [0.03, 0.075, NAVY], [-0.18, 0.075, NAVY], [-0.2, 0, NAVY]] },
      { points: [[0.02, 0, '#fff3c4'], [0.01, 0.045, '#fff3c4'], [-0.05, 0.052, '#ff7a1a'], [-0.16, 0.05, '#ff3d1f'], [-0.17, 0, '#ff3d1f']] },
    ],
  },
  // 能量彈：又圓又大的光球，拖著短短的尾巴
  D: {
    name: 'D 能量光球', long: 0.75, thick: 1,
    layers: [
      { points: [[-0.25, 0.1, 'tint', 0.75], [-1, 0.01, 'tint', 0]] },
      { edge: true, points: [[0.2, 0, NAVY], [0.13, 0.105, NAVY], [0, 0.15, NAVY], [-0.13, 0.105, NAVY], [-0.2, 0, NAVY]] },
      { edge: true, points: [[0.16, 0, 'tint'], [0.105, 0.085, 'tint'], [0, 0.118, 'tint'], [-0.105, 0.085, 'tint'], [-0.16, 0, 'tint']] },
      { points: [[0.09, 0, '#ffffff'], [0.06, 0.05, '#ffffff'], [0, 0.068, '#ffffff'], [-0.06, 0.05, '#ffffff'], [-0.09, 0, '#ffffff']] },
    ],
  },
  // 赤紅曳光：長長的紅色尾焰，慢慢變淡
  E: {
    name: 'E 赤紅曳光', long: 2.8, thick: 1,
    layers: [
      { edge: true, points: [[0.03, 0, '#d3122e'], [0.015, 0.075, '#d3122e'], [-0.08, 0.09, '#d3122e'], [-0.4, 0.06, '#e0243a', 0.85], [-1, 0.01, '#e0243a', 0]] },
      { points: [[0.01, 0, '#ffffff'], [0, 0.04, '#ffffff'], [-0.08, 0.044, '#fff0a0'], [-0.25, 0.03, '#ffb02e'], [-0.5, 0, '#ff7a1a', 0.6]] },
    ],
  },
};

// 地板很亮，代表色要深一點、濃一點才看得清楚
function deep(color) {
  const tint = new THREE.Color(color);
  const { h, s, l } = tint.getHSL({});
  return s < 0.12 ? tint.setHSL(h, s, 0.24) : tint.setHSL(h, Math.min(1, s + 0.25), Math.min(l, 0.45)); // 灰色系的再深一些
}

export function bulletGeometry(id, color) {
  const [positions, colors] = [[], []];
  const tint = deep(color);
  for (const { points, edge } of STYLES[id].layers) {
    const rings = points.map(([z, r, shade, alpha = 1]) => {
      const { r: red, g, b } = shade === 'tint' ? tint : new THREE.Color(shade);
      return Array.from({ length: SIDES }, (_, i) => {
        const a = (i / SIDES) * Math.PI * 2;
        return [[Math.sin(a) * r, Math.cos(a) * r, z], [red, g, b, alpha]];
      });
    });
    for (let n = 1; n < rings.length; n++)
      for (let i = 0; i < SIDES; i++) {
        const j = (i + 1) % SIDES;
        const [a, b, c, d] = [rings[n - 1][i], rings[n - 1][j], rings[n][i], rings[n][j]];
        const faces = [a, b, c, b, d, c]; // 由外面看為正面
        for (const [at, shade] of edge ? faces.reverse() : faces) {
          positions.push(...at);
          colors.push(...shade);
        }
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 4));
  return geometry;
}

export const bulletMaterial = () => new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, side: THREE.FrontSide, toneMapped: false });
