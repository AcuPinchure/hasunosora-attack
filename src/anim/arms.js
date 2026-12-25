// 手臂的反向運動：指定武器握把的位置與方向，右手（握著武器）與左手自動跟上。
//
// pose.hands = [{ weight, at, dir, up, space, left, pole }]，依 weight 混合；總和不到 1 的部分用 bones 裡手臂的角度。
//   at        握把的位置（world unit），以 space 決定的座標表示
//   dir, up   槍管或刀身的方向，以及它的上方
//   space     chest：跟著上半身轉與彎（預設）；aim：只跟著上半身左右轉，前傾時槍仍保持水平；
//             front：位置跟著上半身，方向以角色的正面為準；body：角色區域座標，原點在兩腳之間的地板
//   along     左手握在武器的哪裡（沿著槍管或刀身的距離），預設為武器本身的左手握把
//   left      左手扶著武器的程度 0..1，其餘用 bones 的角度
//   pole      右手肘往哪個方向彎，預設往外往下
import * as THREE from 'three';
import { frameOf } from './drape.js';

const FRONT = new THREE.Vector3(0, 0, 1);
const UP = new THREE.Vector3(0, 1, 0);
const POLE = { 左: new THREE.Vector3(0.75, -0.65, -0.1).normalize(), 右: new THREE.Vector3(-0.75, -0.65, -0.1).normalize() };
export const PALM = 0.55; // 手掌中心離手腕多遠（骨頭的單位）

const chest = new THREE.Matrix4();
const parent = new THREE.Matrix4();
const chestTurn = new THREE.Quaternion();
const yaw = new THREE.Quaternion();
const goal = new THREE.Vector3();
const goalTurn = new THREE.Quaternion();
const point = new THREE.Vector3();
const turn = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const [x, y, z] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
const [upperTurn, foreTurn, handTurn] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
const palm = new THREE.Vector3();
const pole = new THREE.Vector3();
const axis = new THREE.Vector3();

// 朝 dir、上方盡量朝 up 的方向
export function orient(dir, up, out) {
  z.fromArray(dir).normalize();
  x.fromArray(up).cross(z).normalize();
  y.crossVectors(z, x);
  return out.setFromRotationMatrix(matrix.makeBasis(x, y, z));
}

// 讓 along 為長軸、hinge 為手肘彎曲的轉軸（與 along 垂直）。
// 上臂與前臂共用同一個轉軸，手肘彎得再多也不會突然翻面
function limbTurn(along, hinge, out) {
  z.copy(along).normalize();
  y.copy(hinge).addScaledVector(z, -hinge.dot(z)).normalize();
  x.crossVectors(y, z);
  return out.setFromRotationMatrix(matrix.makeBasis(x, y, z));
}

export function measureArms({ bones }) {
  const arms = {};
  for (const side of ['左', '右']) {
    const [shoulder, elbow, wrist] = ['腕', 'ひじ', '手首'].map((part) => bones.get(side + part));
    const restOf = (bone) => limbTurn(bone.position, new THREE.Vector3().crossVectors(bone.position, FRONT), new THREE.Quaternion()).invert();
    arms[side] = { side, shoulder, elbow, wrist, upper: elbow.position.length(), fore: wrist.position.length(), upperRest: restOf(elbow), foreRest: restOf(wrist) };
  }
  return arms;
}

// 肩膀到目標（角色區域座標、骨頭的單位）的兩節手臂。length 為下半截的長度。結果為兩節的方向
function solve({ shoulder, upper, upperRest, foreRest }, target, length, toward) {
  frameOf(shoulder.parent, parent);
  const from = point.copy(shoulder.position).applyMatrix4(parent);
  const reach = goal.copy(target).sub(from);
  const far = Math.min(Math.max(reach.length(), Math.abs(upper - length) + 1e-3), (upper + length) * 0.999);
  reach.normalize();
  const bend = pole.copy(toward).addScaledVector(reach, -toward.dot(reach)).normalize();
  const along = (upper * upper + far * far - length * length) / (2 * far);
  const out = Math.sqrt(Math.max(0, upper * upper - along * along));
  const hinge = axis.crossVectors(bend, reach);
  const elbow = palm.copy(reach).multiplyScalar(along).addScaledVector(bend, out);
  const rest = reach.multiplyScalar(far).sub(elbow);
  limbTurn(elbow, hinge, upperTurn).multiply(upperRest);
  limbTurn(rest, hinge, foreTurn).multiply(foreRest);
}

// 把算好的世界方向換成各骨頭的角度，依 weight 蓋過原本的角度
function bendTo({ shoulder, elbow, wrist }, weight, hand) {
  turn.setFromRotationMatrix(parent);
  shoulder.quaternion.slerp(turn.invert().multiply(upperTurn), weight);
  elbow.quaternion.slerp(upperTurn.clone().invert().multiply(foreTurn), weight);
  wrist.quaternion.slerp(hand ? turn.copy(foreTurn).invert().multiply(hand) : turn.identity(), weight);
}

// mount：武器相對於右手腕的 { at, turn, scale }，left 為左手該握的位置（武器的座標）
export function placeHands({ bones }, arms, mount, hands, scale) {
  const total = hands.reduce((sum, { weight }) => sum + weight, 0);
  if (!(total > 1e-6)) return;
  frameOf(bones.get('上半身'), chest);
  chestTurn.setFromRotationMatrix(chest);
  yaw.setFromAxisAngle(UP, bones.get('上半身').rotation.y);

  const at = new THREE.Vector3();
  const elbowOut = new THREE.Vector3();
  let left = 0;
  let along = 0;
  let sum = 0;
  for (const hand of hands) {
    if (!(hand.weight > 0)) continue;
    const share = hand.weight / total;
    point.fromArray(hand.at).divideScalar(scale);
    orient(hand.dir, hand.up, turn);
    if (hand.space !== 'body') {
      if (hand.space !== 'front') {
        const base = hand.space === 'aim' ? yaw : chestTurn;
        point.applyQuaternion(base);
        turn.premultiply(base);
      }
      point.add(goal.setFromMatrixPosition(chest));
    }
    at.addScaledVector(point, share);
    if (sum === 0) goalTurn.copy(turn);
    else goalTurn.slerp(turn, share / (sum + share));
    elbowOut.addScaledVector(hand.pole ? point.fromArray(hand.pole) : point.copy(POLE.右).applyQuaternion(chestTurn), share);
    left += share * (hand.left ?? 0);
    along += share * (hand.left ?? 0) * (hand.along ?? mount.left?.z ?? 0);
    sum += share;
  }

  // 右手：手腕的方向由武器決定，再往回推出手腕的位置
  handTurn.copy(goalTurn).multiply(turn.copy(mount.turn).invert());
  const wrist = at.clone().sub(point.copy(mount.at).applyQuaternion(handTurn));
  solve(arms.右, wrist, arms.右.fore, elbowOut.normalize());
  bendTo(arms.右, Math.min(1, total), handTurn);
  if (!mount.left || left <= 0) return;

  // 左手：握住實際的武器（手伸不到時武器會比目標近）
  frameOf(arms.右.wrist, matrix);
  const grip = mount.left.clone().setZ(along / left).multiplyScalar(mount.scale).applyQuaternion(mount.turn).add(mount.at).applyMatrix4(matrix);
  // 放開的途中，手由握把平順移到原本姿勢的位置；直接混合角度的話手臂會翻轉
  frameOf(arms.左.wrist, matrix);
  const free = arms.左.wrist.position.clone().setLength(PALM).applyMatrix4(matrix);
  const share = Math.min(1, total) * left;
  solve(arms.左, free.lerp(grip, share), arms.左.fore + PALM, point.copy(POLE.左).applyQuaternion(chestTurn));
  bendTo(arms.左, Math.min(1, share * 2), null);
}
