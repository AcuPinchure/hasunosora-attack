// 圓形靶子：中彈時往後晃，擊倒時往後躺平，再彈回來。
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { ease } from '../anim/motion.js';
import { wrap } from '../math.js';
import { merged, toon } from './toon.js';

const CENTER_Y = 0.78;
const RINGS = [[1, '#ffffff'], [0.76, '#f58a4b'], [0.5, '#ffffff'], [0.24, '#f58a4b']];
const FACING = Math.PI / 4; // 朝向鏡頭，才看得到靶面
const WOBBLE = { push: 5.5, stiffness: 260, damping: 13 };
const FALL = { down: 0.25, up: 0.35, angle: 1.48 };
const FLASH = 0.05;

let shared = null;

function build(radius) {
  const disc = (r, z, depth) => new THREE.CylinderGeometry(r, r, depth, 40).rotateX(Math.PI / 2).translate(0, CENTER_Y, z);
  return {
    board: merged([
      ...RINGS.map(([share, color], i) => [disc(radius * share, i * 0.006, 0.05 + i * 0.001), color]),
      ...RINGS.slice(1).map(([share, color], i) => [disc(radius * share, -(i + 1) * 0.006, 0.05), color]),
      [new RoundedBoxGeometry(0.07, CENTER_Y - 0.1, 0.05, 2, 0.015).translate(0, CENTER_Y / 2 - 0.05, -0.03), '#2d4379'],
    ]),
    base: merged([
      [new THREE.CylinderGeometry(radius * 0.72, radius * 0.8, 0.07, 24).translate(0, 0.035, 0), '#2d4379'],
      [new THREE.CylinderGeometry(radius * 0.5, radius * 0.5, 0.02, 24).translate(0, 0.08, 0), '#8fa6d6'],
    ]),
  };
}

export function createTargetView(first) {
  let target = first;
  shared ??= build(target.r);
  const material = toon({ vertexColors: true });
  const board = new THREE.Mesh(shared.board, material);
  board.rotation.y = FACING;
  const base = new THREE.Mesh(shared.base, toon({ vertexColors: true }));
  board.castShadow = base.castShadow = base.receiveShadow = true;
  const hinge = new THREE.Group();
  hinge.position.y = 0.06;
  hinge.add(board);
  const group = new THREE.Group();
  group.position.set(target.x, 0, target.z);
  group.add(base, hinge);

  const axis = new THREE.Vector3(1, 0, 0);
  let heading = FACING + Math.PI;
  let angle = 0; // 晃動的角度與速度
  let speed = 0;
  let flash = 0;

  return {
    group,
    hinge,
    // 重新開始時換成新的一局，不留下晃動
    bind(next) {
      target = next;
      angle = speed = flash = 0;
    },
    hit(from) {
      heading = from;
      speed += WOBBLE.push;
      flash = FLASH;
    },
    update(dt) {
      // 每次最多算 1/120 秒，彈簧才穩定
      const steps = Math.ceil(dt * 120);
      for (let i = 0; i < steps; i++) {
        speed += (-angle * WOBBLE.stiffness - speed * WOBBLE.damping) * (dt / steps);
        angle += speed * (dt / steps);
      }
      const { state, stateTime } = target;
      const fallen = state === 'down' ? ease(0, FALL.down, stateTime) : 1 - ease(0, FALL.up, stateTime);
      const total = Math.max(-0.5, Math.min(FALL.angle, fallen * FALL.angle + angle * (1 - 0.7 * fallen)));
      axis.set(Math.cos(heading), 0, -Math.sin(heading));
      hinge.quaternion.setFromAxisAngle(axis, total);
      // 倒下時靶面轉向倒下的方向（正面或背面，取較近的），才會平躺而不是側著插進地板
      const turn = wrap(heading - FACING);
      board.rotation.y = FACING + fallen * (Math.abs(turn) > Math.PI / 2 ? wrap(turn + Math.PI) : turn);
      flash = Math.max(0, flash - dt);
      material.emissive.setScalar(flash > 0 ? 0.35 : 0);
    },
  };
}
