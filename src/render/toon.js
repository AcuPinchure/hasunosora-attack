// 自製物件共用的卡通上色與合併工具。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const gradientMap = new THREE.DataTexture(new Uint8Array([150, 210, 255]), 3, 1, THREE.RedFormat);
gradientMap.needsUpdate = true;

export const toon = (options) => new THREE.MeshToonMaterial({ gradientMap, ...options });

// parts：[幾何, 顏色]。合成一份帶頂點色的幾何，只需要畫一次
export function merged(parts) {
  const pieces = parts.map(([geometry, color]) => {
    const piece = geometry.index ? geometry.toNonIndexed() : geometry;
    const { r, g, b } = new THREE.Color(color);
    const { count } = piece.attributes.position;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set([r, g, b], i * 3);
    piece.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    return piece;
  });
  return mergeGeometries(pieces);
}
