// 發動動畫共用：把一隻手（預設右手）伸到指定的位置，並控制掌心方向與手指張開的程度。
import * as THREE from 'three';
import { lerp } from '../math.js';

const V = (x, y, z) => new THREE.Vector3(x, y, z);
export const throwBack = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; // 衝過頭一點再回來

const matrix = new THREE.Matrix4();
const facing = (along, side, target = new THREE.Quaternion()) => {
  const y = along.clone().normalize();
  const x = side.clone().addScaledVector(y, -side.dot(y)).normalize();
  return target.setFromRotationMatrix(matrix.makeBasis(x, y, x.clone().cross(y)));
};
const FRONT = V(0, 0, 1); // 原始姿勢的拇指朝前

export function createArm(mesh, which = '右') {
  const flip = which === '右' ? 1 : -1; // 左手為鏡像
  const bone = (name) => mesh.bones.get(which + name);
  const [upper, fore, hand] = ['腕', 'ひじ', '手首'].map(bone);
  const scale = mesh.group.scale.x;
  const along = [fore.position, hand.position, bone('中指１').position].map((at) => at.clone().normalize());
  const rests = along.map((way) => facing(way, FRONT).invert());
  const lengths = [fore.position.length(), hand.position.length()].map((length) => length * scale);
  const palm = along[2].clone().cross(FRONT).multiplyScalar(-flip); // 掌心的方向
  const curl = along[2].clone().cross(palm).normalize();
  const fingers = ['人指', '中指', '薬指', '小指'].map((name, i) => ['１', '２', '３'].map((n) => ({ joint: bone(name + n), first: n === '１', fan: [-0.3, -0.05, 0.19, 0.44][i] })));
  const thumb = ['０', '１', '２'].map((n) => bone(`親指${n}`));
  const world = new THREE.Quaternion();
  const turn = (part, i, way, side) => {
    part.parent.getWorldQuaternion(world).invert();
    part.quaternion.copy(world.multiply(facing(way, side)).multiply(rests[i]));
    part.updateWorldMatrix(false, true);
  };
  const axis = new THREE.Quaternion();
  return {
    // wrist 為手腕的世界座標，up 為手指的方向，side 為拇指的方向，spread 為五指張開的程度，out 為身體轉了多少（手肘朝外的方向跟著轉）
    reach(wrist, { up, side, spread, out = 0 }) {
      upper.updateWorldMatrix(true, true);
      const from = upper.getWorldPosition(V());
      const [a, b] = lengths;
      const way = wrist.clone().sub(from);
      const far = Math.min(way.length(), (a + b) * 0.995);
      way.normalize();
      const near = (a * a - b * b + far * far) / (2 * far);
      const pole = V(-0.5 * flip * Math.cos(out), -1, 0.5 * flip * Math.sin(out));
      pole.addScaledVector(way, -pole.dot(way)).normalize(); // 手肘朝下、朝外
      const elbow = way.clone().multiplyScalar(near).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - near * near)));
      turn(upper, 0, elbow, side);
      turn(fore, 1, way.multiplyScalar(far).sub(elbow), side);
      turn(hand, 2, up, side);
      for (const { joint, first, fan } of fingers.flat()) {
        joint.quaternion.setFromAxisAngle(curl, lerp(1.35, first ? -0.1 : -0.04, spread));
        if (first) joint.quaternion.premultiply(axis.setFromAxisAngle(palm, flip * fan * spread));
      }
      thumb.forEach((joint, i) => joint.quaternion.setFromAxisAngle(palm, i ? 0 : -0.35 * flip * spread).multiply(axis.setFromAxisAngle(curl, 0.5 * (1 - spread))));
      upper.updateWorldMatrix(false, true);
    },
    // 手指指向的方向
    fingers: () => bone('中指１').getWorldPosition(V()).sub(hand.getWorldPosition(V())).normalize(),
    palm: () => hand.getWorldPosition(V()).lerp(bone('中指１').getWorldPosition(V()), 1),
  };
}
