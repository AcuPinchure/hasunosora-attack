// 子彈：白熱的芯，外面包著濃濃的代表色。頭在原點，往 -Z 拖出長度 1。
import * as THREE from 'three';

const SIDES = 10;
// 每一層由頭到尾的 [z, 半徑]。外層只畫背面，才不會蓋住裡面的芯
const SHELL = [[0.05, 0], [0.02, 0.085], [-0.12, 0.1], [-0.7, 0.075], [-1, 0]];
const CORE = [[0.01, 0], [-0.01, 0.042], [-0.5, 0.04], [-0.85, 0]];

// 地板很亮，代表色要深一點、濃一點才看得清楚；灰色系的再深一些
function deep(color) {
  const tint = new THREE.Color(color);
  const { h, s, l } = tint.getHSL({});
  return s < 0.12 ? tint.setHSL(h, s, 0.24) : tint.setHSL(h, Math.min(1, s + 0.25), Math.min(l, 0.45));
}

export function bulletGeometry(color) {
  const [positions, colors] = [[], []];
  for (const { points, shade, inside } of [{ points: SHELL, shade: deep(color), inside: true }, { points: CORE, shade: new THREE.Color('#ffffff') }]) {
    const at = (n, i) => {
      const [z, r] = points[n];
      const a = (i / SIDES) * Math.PI * 2;
      return [Math.sin(a) * r, Math.cos(a) * r, z];
    };
    for (let n = 1; n < points.length; n++)
      for (let i = 0; i < SIDES; i++) {
        const [a, b, c, d] = [at(n - 1, i), at(n - 1, i + 1), at(n, i), at(n, i + 1)];
        const faces = [a, b, c, b, d, c]; // 由外面看為正面
        for (const corner of inside ? faces.reverse() : faces) {
          positions.push(...corner);
          colors.push(shade.r, shade.g, shade.b);
        }
      }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  return geometry;
}
