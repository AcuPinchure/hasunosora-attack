// 玩具風的小手槍：白色槍身、粉紅滑套與握把。槍管朝 +Z、上方為 +Y，握把在原點。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { merged, toon } from './toon.js';

const [WHITE, PINK, DARK] = ['#fbf3f4', '#ee7f98', '#4a4358'];
const MUZZLE = [0, 0.052, 0.235];

let shared = null; // 左右兩把共用

function build() {
  const box = (w, h, d, x, y, z, tilt = 0) =>
    new RoundedBoxGeometry(w, h, d, 2, Math.min(w, h, d) * 0.3).rotateX(tilt).translate(x, y, z);
  const barrel = new THREE.CylinderGeometry(0.014, 0.014, 0.03, 12).rotateX(Math.PI / 2).translate(0, 0.052, 0.222);
  const guard = new THREE.TorusGeometry(0.024, 0.006, 6, 14).rotateY(Math.PI / 2).translate(0, 0.012, 0.055);
  const gun = merged([
    [box(0.048, 0.042, 0.24, 0, 0.03, 0.09), WHITE],
    [box(0.052, 0.034, 0.25, 0, 0.06, 0.09), PINK],
    [box(0.042, 0.105, 0.058, 0, -0.025, -0.008, 0.2), PINK],
    [box(0.012, 0.014, 0.016, 0, 0.082, 0.2), DARK],
    [barrel, DARK],
    [guard, DARK],
  ]);
  // 槍口閃光：由側面看是星形的兩片交叉平面，加上中心的亮點
  const star = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const [length, angle] = [i % 2 ? 0.035 : i === 0 ? 0.24 : 0.11, (i * Math.PI) / 5];
    star[i ? 'lineTo' : 'moveTo'](Math.cos(angle) * length, Math.sin(angle) * length);
  }
  const side = new THREE.ShapeGeometry(star).rotateY(-Math.PI / 2);
  const flash = merged([
    [side.clone(), '#ffd75e'],
    [side.clone().rotateZ(Math.PI / 2), '#ffd75e'],
    [new THREE.OctahedronGeometry(0.045), '#ffffff'],
  ]);
  return {
    gun,
    flash,
    material: toon({ vertexColors: true }),
    flashMaterial: new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide }),
  };
}

export function createPistol() {
  shared ??= build();
  const group = new THREE.Group();
  const gun = new THREE.Mesh(shared.gun, shared.material);
  gun.castShadow = true;
  const flash = new THREE.Mesh(shared.flash, shared.flashMaterial);
  flash.position.set(...MUZZLE);
  flash.visible = false;
  const muzzle = new THREE.Object3D();
  muzzle.position.set(...MUZZLE);
  group.add(gun, flash, muzzle);
  return { group, flash, muzzle };
}
