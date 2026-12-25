// 裙子與頭髮配合身體：裙子蓋住大腿，頭髮垂下並落在地板上。
// 在骨頭都擺好之後才計算，所以和實際的腿、頭一致。單位為骨頭的單位，座標為角色區域座標。
//
// 每一片裙子、每一束頭髮是一個 strand。swing 為 sway.js 算出的擺動：
// 末端往 +X、+Z 偏的角度。擺動在落到地板之前加上，所以不會讓頭髮穿過地板。
import * as THREE from 'three';
import { verticesOf } from './body.js';

const UP = new THREE.Vector3(0, 1, 0);

const frame = new THREE.Matrix4();
const headTurn = new THREE.Quaternion();
const turn = new THREE.Quaternion();
const sideways = new THREE.Quaternion();
const world = new THREE.Quaternion();
const joint = new THREE.Vector3();
const vector = new THREE.Vector3();
const target = new THREE.Vector3();
const outward = new THREE.Vector3();
const axis = new THREE.Vector3();

// 骨頭在角色區域座標中的位置與方向
export function frameOf(bone, out) {
  out.identity();
  for (let at = bone; at.isBone; at = at.parent) {
    at.updateMatrix();
    out.premultiply(at.matrix);
  }
  return out;
}

// ---- 裙子 ----

const SLACK = 0.12; // 大腿轉超過這個角度才會碰到裙子
// 裙骨由前面中央（１）排到後面中央（５），各自跟隨大腿往前、往後的程度
const FOLLOW = { '１': [0.72, 0], '２': [0.74, 0], '３': [0.35, 0.2], '４': [0, 0.5], '５': [0, 0.6] };

export function findSkirt(mesh) {
  mesh.group.updateMatrixWorld(true);
  const strands = [];
  for (const [name, bone] of mesh.bones) if (name.includes('ｽｶｰﾄ')) strands.push(strandOf(mesh, bone));
  let low = Infinity;
  for (const { rest, bone, points } of strands)
    for (const { y } of points) low = Math.min(low, y + rest.y + restY(mesh, bone.parent));
  return { strands, low };
}

const restY = (mesh, bone) => mesh.group.worldToLocal(bone.getWorldPosition(vector)).y;

// hem 為裙襬拉長的倍數
export function drapeSkirt({ strands, low }, sunk, hem = 1) {
  for (const { bone } of strands) bone.scale.y = 1; // 計算時以原本的長度為準
  // 裙骨的父骨頭只有輕微轉動，直接以它的座標計算
  for (const { bone, swing } of strands) if (swing.x || swing.y) bone.quaternion.premultiply(swinging(swing, turn));
  settle(strands, low - sunk);
  // 只拉長最上面的裙骨，下面的會跟著
  if (hem !== 1) for (const { bone } of strands) if (!bone.parent.name.includes('ｽｶｰﾄ')) bone.scale.y = hem;
}

export function coverThigh({ bones }, side, leg) {
  vector.copy(leg.knee.position).applyQuaternion(leg.hip.quaternion);
  const forward = Math.atan2(vector.z, -vector.y);
  for (const [number, [front, back]] of Object.entries(FOLLOW)) {
    const bone = bones.get(`${side}ｽｶｰﾄ${number}`);
    if (bone) bone.rotation.x += back * Math.max(0, -forward - SLACK) - front * Math.max(0, forward - SLACK);
  }
}

// ---- 頭髮 ----

const HANG = 0.85; // 頭傾斜時，頭髮維持垂直的程度
const LONG = 1.3; // 比脖子低這麼多才算長髮

// 頭以下除了眼睛都視為頭髮：名稱含 髪 的，以及少數角色的編號骨頭和髮飾
export function findHair(mesh) {
  mesh.group.updateMatrixWorld(true);
  const neckY = mesh.group.worldToLocal(mesh.bones.get('首').getWorldPosition(vector)).y;
  const strands = [];
  const visit = (bone, parent) => {
    let low = Infinity; // 這根骨頭與其下最低的頂點
    const self = { ...strandOf(mesh, bone), parent, hangs: false, low };
    const at = strands.push(self);
    for (const { y } of verticesOf(mesh, bone.name)) low = Math.min(low, y);
    for (const child of bone.children) low = Math.min(low, visit(child, self));
    self.low = low;
    if (low === Infinity) strands.splice(at - 1);
    return low;
  };
  const roots = [];
  const search = (bone) => {
    for (const child of bone.children) {
      if (/目|ＩＫ/.test(child.name)) continue;
      if (child.name === '頭先') search(child);
      else roots.push(child);
    }
  };
  search(mesh.bones.get('頭'));
  for (const root of roots) {
    const first = strands.length;
    visit(root, null);
    // 長髮會垂在身上，短髮與瀏海則跟著頭轉動
    if (strands[first]) strands[first].hangs = strands[first].low < neckY - LONG;
  }
  return { strands, low: Math.min(...strands.map(({ low }) => low)), head: new THREE.Vector3() };
}

function strandOf(mesh, bone) {
  return {
    bone,
    rest: bone.position.clone(),
    points: relativePoints(mesh, bone),
    swing: new THREE.Vector2(), // (往 +X, 往 +Z)
    facing: new THREE.Quaternion(), // 計算用：這根骨頭目前的方向
  };
}

// 頂點相對於骨頭的位置，只留各方向最外側的
function relativePoints(mesh, bone) {
  const origin = mesh.group.worldToLocal(bone.getWorldPosition(new THREE.Vector3()));
  const points = verticesOf(mesh, bone.name).map((point) => point.clone().sub(origin));
  if (points.length === 0) return [];
  const kept = new Set();
  for (const y of [-1, -0.4])
    for (let i = 0; i < 8; i++) {
      const direction = new THREE.Vector3(Math.cos((i * Math.PI) / 4), y, Math.sin((i * Math.PI) / 4));
      kept.add(points.reduce((best, point) => (point.dot(direction) > best.dot(direction) ? point : best)));
    }
  return [...kept];
}

// hair.head 會更新為頭部目前的位置，供 sway.js 計算頭的移動
export function drapeHair(hair, { bones }, sunk) {
  const { strands, low, head } = hair;
  headTurn.setFromRotationMatrix(frameOf(bones.get('頭'), frame));
  head.setFromMatrixPosition(frame);
  if (strands.length === 0) return;
  // 垂直的方向取重力與背部的中間，彎腰時才不會穿過背
  target.copy(UP).applyQuaternion(world.setFromRotationMatrix(frameOf(bones.get('上半身'), frame)));
  target.add(UP).normalize();
  vector.copy(UP).applyQuaternion(headTurn);
  turn.setFromUnitVectors(vector, target);
  turn.slerp(world.identity(), 1 - HANG);
  world.copy(headTurn).invert().multiply(turn).multiply(headTurn);
  for (const { bone, parent, hangs, swing, facing } of strands) {
    if (hangs) bone.quaternion.premultiply(world);
    const base = parent ? parent.facing : headTurn;
    if (swing.x || swing.y) {
      // 擺動以角色區域座標表示，換成父骨頭的座標
      turn.copy(base).invert().multiply(swinging(swing, sideways)).multiply(base);
      bone.quaternion.premultiply(turn);
    }
    facing.copy(base).multiply(bone.quaternion);
  }
  settle(strands, low - sunk);
}

// 讓垂直向下的末端往 swing 的方向偏
function swinging({ x, y: z }, out) {
  const angle = Math.hypot(x, z);
  return out.setFromAxisAngle(axis.set(-z / angle, 0, x / angle), angle);
}

// ---- 地板 ----

const FLOOR = 0.03; // 髮梢與裙襬離地的高度
const CURL = 0.8; // 碰到地板時往外掀的程度
const MAX_CURL = 0.9;

const NEAR = 1; // 最低點離地板比這更遠時，不可能碰到，不必計算

function settle(strands, height) {
  if (height < NEAR) layOnFloor(strands);
  else for (const { bone, rest } of strands) bone.position.copy(rest);
}

// 會穿過地板的部分先往外掀，剩下的再往上收。
// 兩者都只由穿過的深度決定，深度連續變化時不會突然翻面。strands 的順序為先父後子。
function layOnFloor(strands) {
  for (const { bone, rest, points } of strands) {
    bone.position.copy(rest);
    if (points.length === 0) continue;
    const depth = depthOf(bone, points);
    if (depth <= 0) continue;

    outward.set(joint.x, 0, joint.z).normalize();
    axis.crossVectors(outward, UP); // 讓朝下的方向轉向外側
    turn.setFromAxisAngle(axis, Math.min(MAX_CURL, (CURL * depth) / reachOf(points)));
    turn.multiply(world);
    headTurn.setFromRotationMatrix(frameOf(bone.parent, frame)).invert();
    bone.quaternion.copy(headTurn).multiply(turn);

    const remaining = depthOf(bone, points);
    if (remaining > 0) bone.position.add(vector.set(0, remaining, 0).applyQuaternion(headTurn));
  }
}

const reachOf = (points) => Math.max(1, ...points.map((point) => point.length()));

// 最低的頂點穿過地板多深，同時把骨頭的位置與方向放進 joint、world
function depthOf(bone, points) {
  frameOf(bone, frame);
  joint.setFromMatrixPosition(frame);
  world.setFromRotationMatrix(frame);
  let lowest = Infinity;
  for (const point of points) lowest = Math.min(lowest, joint.y + vector.copy(point).applyQuaternion(world).y);
  return FLOOR - lowest;
}
