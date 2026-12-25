// 姿勢的混合與套用。
//
// Pose = { turn, x, y, z, lift, pitch, roll, bones, feet, morphs }
//   turn         整個人相對於骨盆原本的朝向轉的角度，由 hero.js 套用，可省略
//   x            身體左右移動，正值為她的左邊，可省略
//   y            身體升降（world unit），0 為站直
//   z            身體前後移動，可省略
//   lift         整個人離地的高度，腳也跟著離地，可省略
//   pitch, roll  整個身體以センター為軸的前傾與側傾
//   bones        骨頭名稱 → [rx, ry, rz]；沒有提到的骨頭回到原始姿勢
//   feet         { L, R }：腳踝在角色區域座標的位置（world unit）。可加 pitch 表示鞋尖下壓的角度，
//                0 為鞋底水平；yaw 表示鞋尖向左轉的角度。null 代表腿直接用 bones 的角度。
//                混合有、無 feet 的姿勢時另有 weight（0..1），表示 feet 佔的比例。
//   hem          裙襬拉長的倍數，躺下時蓋住腿用，預設 1，可省略
//   hands        右手武器的位置與方向，見 arms.js，可省略
//   morphs       表情代號 → 0..1，可省略
//
// 裙骨的角度是額外的掀起量：蓋住大腿所需的角度由 applyPose 依實際的腿加上。頭髮也由 applyPose 處理。
import * as THREE from 'three';
import { MORPHS } from '../config.js';
import { lerp, wrap } from '../math.js';
import { measureArms, placeHands } from './arms.js';
import { measureBody } from './body.js';
import { coverThigh, drapeHair, drapeSkirt, findHair, findSkirt, frameOf } from './drape.js';
import { solveLeg } from './legs.js';

const SIDES = [['L', '左'], ['R', '右']];
const LEG_BONES = new Set(SIDES.flatMap(([, side]) => [`${side}足`, `${side}ひざ`, `${side}足首`]));
const MORPH_KEYS = Object.keys(MORPHS);
const ZERO = [0, 0, 0];
const DOWN = new THREE.Vector3(0, -1, 0);

const keysOf = (a, b) => new Set([...Object.keys(a), ...Object.keys(b)]);
const feetWeight = ({ feet }) => (feet ? (feet.weight ?? 1) : 0);

export function blendPose(a, b, t) {
  if (t <= 0) return a;
  if (t >= 1) return b;
  const weight = lerp(feetWeight(a), feetWeight(b), t);
  // 腿的角度與腳的目標各自只在有使用它的一方之間混合，兩者的比例由 weight 決定
  const angleShare = weight < 1 ? (t * (1 - feetWeight(b))) / (1 - weight) : t;
  const targetShare = weight > 0 ? (t * feetWeight(b)) / weight : t;

  const bones = {};
  for (const name of keysOf(a.bones, b.bones)) {
    const [from, to] = [a.bones[name] ?? ZERO, b.bones[name] ?? ZERO];
    const share = LEG_BONES.has(name) ? angleShare : t;
    bones[name] = from.map((value, i) => lerp(value, to[i], share));
  }
  const morphs = {};
  const [before, after] = [a.morphs ?? {}, b.morphs ?? {}];
  for (const key of keysOf(before, after)) morphs[key] = lerp(before[key] ?? 0, after[key] ?? 0, t);

  const hands = [...weighted(a.hands, 1 - t), ...weighted(b.hands, t)];
  const y = lerp(a.y, b.y, t);
  return {
    turn: (a.turn ?? 0) + wrap((b.turn ?? 0) - (a.turn ?? 0)) * t,
    x: lerp(a.x ?? 0, b.x ?? 0, t),
    y,
    z: lerp(a.z ?? 0, b.z ?? 0, t),
    lift: lerp(a.lift ?? 0, b.lift ?? 0, t),
    pitch: lerp(a.pitch, b.pitch, t),
    roll: lerp(a.roll, b.roll, t),
    hem: lerp(a.hem ?? 1, b.hem ?? 1, t),
    bones,
    feet: weight > 0 ? blendFeet(feetAt(a, b, y), feetAt(b, a, y), targetShare, weight) : null,
    hands,
    morphs,
  };
}

const weighted = (hands = [], share) => hands.map((hand) => ({ ...hand, weight: hand.weight * share }));

// 沒有 feet 的一方借用對方的目標，並跟著身體升降，腿才會保持對方原本的彎曲程度
function feetAt(pose, other, y) {
  if (pose.feet && other.feet) return pose.feet;
  const { feet, y: bodyY } = pose.feet ? pose : other;
  const move = (foot) => ({ ...foot, y: foot.y + y - bodyY });
  return { L: move(feet.L), R: move(feet.R) };
}

function blendFeet(a, b, t, weight) {
  const blend = (from, to) => ({
    x: lerp(from.x, to.x, t),
    y: lerp(from.y, to.y, t),
    z: lerp(from.z, to.z, t),
    pitch: lerp(from.pitch ?? 0, to.pitch ?? 0, t),
    yaw: lerp(from.yaw ?? 0, to.yaw ?? 0, t),
  });
  return { L: blend(a.L, b.L), R: blend(a.R, b.R), weight };
}

const rigs = new WeakMap();

// 由骨頭量出來的長度與方向，以及會擺動的裙子與頭髮。第一次取得時必須仍是原始姿勢。
export function rigOf(mesh) {
  if (!rigs.has(mesh)) rigs.set(mesh, measure(mesh));
  return rigs.get(mesh);
}

// 只擺好身體與各骨頭的角度，不處理腳的目標、裙子與頭髮
export function poseBones(mesh, pose) {
  const { root, restX, restY, restZ } = rigOf(mesh);
  const scale = mesh.group.scale.x;
  for (const [name, bone] of mesh.bones) bone.rotation.fromArray(pose.bones[name] ?? ZERO);
  root.position.x = restX + (pose.x ?? 0) / scale;
  root.position.y = restY + (pose.y + (pose.lift ?? 0)) / scale;
  root.position.z = restZ + (pose.z ?? 0) / scale;
  root.rotation.x += pose.pitch;
  root.rotation.z += pose.roll;
}

export function applyPose(mesh, pose) {
  const { legs, arms, mount, skirt, hair } = rigOf(mesh);
  const lift = pose.lift ?? 0;
  const scale = mesh.group.scale.x;
  poseBones(mesh, pose);

  // 両目 只是控制用的骨頭，眼睛並不接在它下面
  const gaze = pose.bones.両目;
  if (gaze) for (const [, side] of SIDES) mesh.bones.get(`${side}目`).rotation.fromArray(gaze);

  if (pose.feet) for (const [key] of SIDES) placeFoot(legs[key], pose.feet[key], lift, feetWeight(pose), scale);
  if (pose.hands?.length && mount) placeHands(mesh, arms, mount, pose.hands, scale);
  for (const [key, side] of SIDES) coverThigh(mesh, side, legs[key]);
  // 身體比站著時低多少。躺下時頭髮與裙子哪裡都可能碰到地板，一律檢查
  const sunk = Math.abs(pose.pitch) > 0.3 ? Infinity : -(pose.y + lift) / scale;
  drapeSkirt(skirt, sunk, pose.hem);
  drapeHair(hair, mesh, sunk);
  for (const key of MORPH_KEYS) mesh.setMorph(key, pose.morphs?.[key] ?? 0);
}

function measure(mesh) {
  const { bones } = mesh;
  const { thigh, shin } = measureBody(mesh);
  const scale = mesh.group.scale.x;
  const root = bones.get('センター');
  const legs = {};
  for (const [key, side] of SIDES) {
    const [hip, knee, ankle] = ['足', 'ひざ', '足首'].map((part) => bones.get(side + part));
    // 原始姿勢的腿略微傾斜，先轉到垂直向下，才能套用 solveLeg 的角度
    const straighten = ({ position }) =>
      new THREE.Quaternion().setFromUnitVectors(position.clone().normalize(), DOWN);
    legs[key] = {
      hip, knee, ankle,
      thigh: thigh / scale,
      shin: shin / scale,
      thighToDown: straighten(knee),
      shinToDown: straighten(ankle),
    };
  }
  return { root, restX: root.position.x, restY: root.position.y, restZ: root.position.z, legs, arms: measureArms(mesh), mount: null, skirt: findSkirt(mesh), hair: findHair(mesh) };
}

const frame = new THREE.Matrix4();
const pelvis = new THREE.Quaternion();
const target = new THREE.Vector3();
const euler = new THREE.Euler();
const thighTurn = new THREE.Quaternion();
const shinTurn = new THREE.Quaternion();
const footTurn = new THREE.Quaternion();
const local = new THREE.Quaternion();

// 把腳踝移到目標（以角色區域座標表示），鞋底角度以地板為準
function placeFoot(leg, foot, lift, weight, scale) {
  // 腿的父骨頭在角色區域座標中的位置與方向（骨頭的單位）
  frameOf(leg.hip.parent, frame);
  pelvis.setFromRotationMatrix(frame);
  target.set(foot.x, foot.y + lift, foot.z).divideScalar(scale).applyMatrix4(frame.invert());

  const { hipPitch, hipRoll, knee } = solveLeg({
    hip: leg.hip.position,
    foot: target,
    thigh: leg.thigh,
    shin: leg.shin,
  });
  const bend = (bone, rotation) => bone.quaternion.slerp(rotation, weight);

  thighTurn.setFromEuler(euler.set(hipPitch, 0, hipRoll));
  shinTurn.setFromEuler(euler.set(knee, 0, 0)).premultiply(thighTurn).multiply(leg.shinToDown);
  thighTurn.multiply(leg.thighToDown);
  bend(leg.hip, thighTurn);
  bend(leg.knee, local.copy(thighTurn).invert().multiply(shinTurn));
  footTurn.setFromEuler(euler.set(foot.pitch ?? 0, foot.yaw ?? 0, 0, 'YXZ'));
  bend(leg.ankle, local.copy(pelvis).multiply(shinTurn).invert().multiply(footTurn));
}
