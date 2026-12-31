// 霞的發動動畫，依照分鏡：平靜 → 轉向畫面左邊，握拳平舉 → 煙霧中變出棒子 → 前端冒出一顆糖球 → 變大 → 雙手握住，甩過肩膀舉到頭後面大喊。
// 世界座標：+X 為畫面右邊、+Z 朝鏡頭，她的右手在畫面左邊。
import * as THREE from 'three';
import { curve, ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import { createArm, throwBack } from './cutin-arm.js';
import { createGaze } from './cutin-gaze.js';
import { candy, candyStick } from './powers/props.js';
import { star } from './powers/shapes.js';
import { merged } from './toon.js';

// 舉起拳頭、變出棒子（同時轉成彩色）、糖球出現、變大、舉過肩膀、招式名出現、結束
export const TIMING = { raise: 0.45, open: 0.85, pop: 1.2, grow: 1.55, lift: 2, pose: 2.3, seconds: 3, burst: 2 };
const { raise, open, pop, grow, lift, pose, seconds } = TIMING;
const [START, WIND] = [0.16, 1.7]; // 開始轉身、往下蓄力到最低

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// 多個數字一起沿著時間平順變化：[[秒, [數字…]], …]
const track = (points) => {
  const parts = points[0][1].map((_, i) => curve(points.map(([at, values]) => [at, values[i]])));
  return (t) => parts.map((part) => part(t));
};

const YAW = -0.5;
const FORWARD = V(Math.sin(YAW), 0, Math.cos(YAW)); // 棒子和臉同一個方向，往前指
const BACK = V(-0.04, 0.78, -0.62).normalize(); // 往上、往頭的後面
const AXIS = FORWARD.clone().cross(BACK).normalize();
const SWEEP = FORWARD.angleTo(BACK);

const BODY = track([ // 身體轉的角度、往旁邊傾
  [START, [0.06, 0]], [raise, [YAW, 0.03]], [grow, [YAW, 0.03]], [WIND, [YAW + 0.06, 0.07]], [lift - 0.04, [-0.78, -0.12]], [lift + 0.1, [-0.75, -0.1]],
]);
const HEAD = track([[START, [0.04, 0, -0.05]], [raise, [0.04, 0, 0.04]], [grow, [0.04, 0, 0.04]], [WIND, [0.09, 0, 0.08]], [lift, [0, 0.42, -0.4]]]);
const FACE = track([ // grin, angry, mouthA。中間和步夢最後同一個表情，舉起來時大喊
  [START, [0, 0, 0]], [raise - 0.03, [1, 0.8, 0]], [WIND, [1, 0.8, 0]], [lift - 0.08, [0, 1, 0.9]],
]);
export const faceAt = (t) => {
  const [grin, angry, mouthA] = FACE(t);
  return { blink: 0, grin, angry, mouthA };
};
// 右拳的位置、指節的方向。straight 越接近 1，手背越順著前臂，手腕才不會折到
const FIST = track([
  [raise, [-0.33, 0.7, 0.12, -1, 0.05, -0.3, 0]], [pop + 0.1, [-0.33, 0.7, 0.12, -1, 0.05, -0.3, 0]], [grow, [-0.33, 0.75, 0.1, -1, 0.05, -0.3, 0]],
  [WIND, [-0.32, 0.71, 0.12, -1, 0.05, -0.1, 0.3]], [lift, [-0.172, 0.76, 0.15, -0.6, 0.1, 0.8, 1]],
]);
const REST = { at: V(0.19, 0.46, 0.08), up: V(0.15, -1, 0.05), side: V(0, 0, 1) }; // 垂著的左手，右手為鏡像
const LENS = track([ // 鏡頭看的位置 x、y，距離
  [0, [0, 1, 1.66]], [START, [0, 1, 1.62]], [raise, [-0.13, 0.96, 1.75]], [open, [-0.15, 0.94, 1.8]], [pop, [-0.18, 0.93, 1.85]], [grow, [-0.23, 0.88, 2.05]],
  [WIND, [-0.23, 0.88, 2.05]], [lift, [-0.1, 1.1, 2.2]], [pose, [-0.1, 1.1, 2.15]], [seconds, [-0.1, 1.1, 2.07]],
]);

const SWING = curve([[grow + 0.02, 0], [WIND, -0.12], [lift - 0.05, 1.05], [lift + 0.08, 1]]); // 棒子由往前（0）甩到頭後面（1）
const spring = (from, to, t) => (t <= from ? 0 : throwBack(clamp01((t - from) / (to - from)))); // 彈出來，衝過頭一點再回來
// 棒子在右拳前後伸出的長度、糖球的半徑、甩了多少
export const propAt = (t) => {
  const out = spring(open - 0.05, open + 0.07, t);
  const [big, up] = [spring(grow - 0.2, grow, t), ease(WIND, lift, t)];
  return {
    ahead: lerp(lerp(0.22, 0.15, clamp01(big)), 0.3, up) * out,
    behind: lerp(0.05, 0.17, up) * clamp01(out),
    ball: 0.07 * spring(pop - 0.1, pop, t) + 0.13 * big + 0.11 * up,
    swing: SWING(t),
  };
};
const GRIP = 0.025; // 棒子離掌骨的距離
const DEEP = 0.02; // 棒子在指節後面多少，手指才包得住
const APART = 0.075; // 兩個拳頭的距離

// 卡通煙霧：外面一圈淺紫的邊
export function puff() {
  const lumps = [[0, 0, 0.62], ...[0, 1, 2, 3, 4, 5].map((i) => [Math.cos(i * 1.047) * 0.58, Math.sin(i * 1.047) * 0.5, i % 2 ? 0.38 : 0.45])];
  const layer = (wide, z, color) => lumps.map(([x, y, r]) => [new THREE.CircleGeometry(r + wide, 24).translate(x, y, z), color]);
  return merged([...layer(0.07, 0, '#a78bd0'), ...layer(0, 0.01, '#ffffff')]);
}
// 以拳頭、糖球為中心散開的位置與大小
const PUFFS = [[-0.33, 0.1, 0.075], [-0.08, 0.15, 0.1], [-0.13, -0.095, 0.045], [0.03, -0.085, 0.04], [-0.31, -0.06, 0.045]];
const SPARKS = [[-0.16, 0.05, 0.035], [-0.13, -0.055, 0.025], [0.12, 0.13, 0.03], [-0.02, 0.17, 0.045], [0.1, -0.06, 0.03]];

export function createKasumi({ camera, hero, mesh, kit, shapesOut }) {
  const bone = (name) => mesh.bones.get(name);
  const hands = [['右', 1], ['左', -1]].map(([mark, flip]) => {
    const part = (name) => bone(mark + name);
    const along = part('中指１').position.clone().normalize();
    const outward = V(0, 0, 1).addScaledVector(along, -along.z).normalize();
    const palm = along.clone().cross(V(0, 0, 1)).multiplyScalar(-flip).normalize();
    const curl = along.clone().cross(palm).normalize();
    const goal = new THREE.Quaternion();
    return {
      arm: createArm(mesh, mark),
      flip,
      rest: { wrist: REST.at.clone().setX(REST.at.x * -flip), up: REST.up.clone().setX(REST.up.x * -flip).normalize(), side: REST.side },
      forearm: () => part('手首').getWorldPosition(V()).sub(part('ひじ').getWorldPosition(V())),
      // 握拳：手指捲緊，拇指收在手指前面，amount 為握了多少。每節拇指的方向為 [往指節, 往拇指側, 往掌心]
      clench(tight, amount) {
        for (const finger of ['人指', '中指', '薬指', '小指']) ['１', '２', '３'].forEach((n, i) => part(finger + n).quaternion.slerp(goal.setFromAxisAngle(curl, tight[i]), amount));
        const parent = new THREE.Quaternion();
        [[0.8, 0.15, 0.5], [0.6, -0.7, 0.25], [0.1, -1, -0.2]].forEach(([x, y, z], i) => {
          const way = V().addScaledVector(along, x).addScaledVector(outward, y).addScaledVector(palm, z).normalize().applyQuaternion(parent.clone().invert());
          goal.setFromUnitVectors(part(['親指１', '親指２', '親指２先'][i]).position.clone().normalize(), way);
          parent.multiply(goal);
          part(`親指${'０１２'[i]}`).quaternion.slerp(goal, amount);
        });
        part('手首').updateWorldMatrix(false, true);
      },
    };
  });
  const [right, left] = hands;
  // 握住通過 fist、方向為 way 的棒子時，手腕的位置與手的方向
  function holding({ arm, flip, forearm }, fist, way, knuckles, straight, yaw) {
    const up = knuckles.clone().normalize();
    const wrist = fist.clone().addScaledVector(up, -0.05);
    for (let i = 0; i < 12; i++) {
      arm.reach(wrist, { up, side: way, spread: 0, out: yaw });
      const natural = forearm();
      natural.addScaledVector(way, -natural.dot(way)).normalize();
      up.lerp(knuckles.clone().normalize().lerp(natural, straight), 0.5).normalize();
      const facing = way.clone().cross(up).normalize().multiplyScalar(flip);
      wrist.add(fist).sub(arm.palm().addScaledVector(facing, GRIP).addScaledVector(up, -DEEP * straight));
    }
    return { wrist, up, side: way };
  }
  // 由垂著的手移到握住的姿勢，amount 為移了多少
  function place(hand, grip, amount, yaw, tight) {
    const { wrist, up, side } = hand.rest;
    hand.arm.reach(wrist.clone().lerp(grip.wrist, amount), { up: up.clone().lerp(grip.up, amount).normalize(), side: side.clone().lerp(grip.side, amount), spread: lerp(0.3, 0, amount), out: yaw });
    hand.clench(tight, clamp01(amount * 1.6 - 0.6));
  }

  const watch = createGaze(mesh, camera);
  const ball = kit.add(candy(), 0);
  const rod = kit.add(candyStick(), 0);
  const smoke = kit.crowd(puff(), 8, kit.glow({ vertexColors: true, depthTest: false }), 6);
  const sparks = kit.crowd(star(5, 0.45), 8, kit.glow({ color: '#ffe41c', depthTest: false }), 6);
  const UP = V(0, 1, 0);
  let landed = false;

  return {
    reset() {
      landed = false;
    },

    act(player, t) {
      player.aim = BODY(t)[0];
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t) {
      const [yaw, lean] = BODY(t);
      bone('上半身').rotateZ(lean);
      bone('頭').rotation.set(...HEAD(t));
      hero.group.updateMatrixWorld(true);

      const { ahead, behind, ball: size, swing } = propAt(t);
      const way = FORWARD.clone().applyAxisAngle(AXIS, SWEEP * swing);
      const [x, y, z, ux, uy, uz, straight] = FIST(t);
      const fist = V(x, y, z);
      const tight = [1.5, 1.6, 1.1].map((bend, i) => lerp(bend, [1.35, 1.35, 1.2][i], ease(open - 0.05, open, t))); // 有棒子時留一點空間
      place(right, holding(right, fist, way, V(ux, uy, uz), straight, yaw), ease(START, raise, t), yaw, tight);
      const join = ease(WIND - 0.1, lift - 0.06, t); // 左手跟上來，握在右手下面
      place(left, holding(left, fist.clone().addScaledVector(way, -APART), way, V(-0.95, 0.1, 0.15), 1, yaw), join, yaw, tight);

      rod.visible = ahead > 0.001;
      rod.position.copy(fist).addScaledVector(way, -behind);
      rod.quaternion.setFromUnitVectors(UP, way);
      rod.scale.set(1, Math.max(0.001, ahead + behind), 1);
      ball.visible = size > 0.001;
      ball.scale.setScalar(Math.max(0.001, size));
      ball.position.copy(fist).addScaledVector(way, ahead + size * 0.92);
      ball.quaternion.copy(rod.quaternion);

      // 煙霧先包住拳頭，散開時棒子已經在手裡
      const [swell, gone] = [spring(open - 0.15, open, t), ease(open + 0.1, open + 0.33, t)];
      const cover = Math.sin(Math.PI * clamp01((t - open + 0.19) / 0.18));
      const cloud = (list, center, out, scale) => list.map(([dx, dy, big]) => ({ at: center.clone().add(V(dx * out, dy * out, 0.1)), size: Math.max(0.0001, big * scale) }));
      smoke.draw(swell > 0 && gone < 1 ? [...cloud(PUFFS, fist, swell + 0.18 * gone, swell * (1 - gone)), ...cloud([[-0.05, 0, 0.12]], fist, 1, cover)] : []);
      const [flash, fade] = [spring(pop - 0.1, pop, t), ease(pop + 0.08, pop + 0.26, t)];
      sparks.draw(flash > 0 && fade < 1 ? cloud(SPARKS, ball.position, flash + 0.4 * fade, flash * (1 - fade)) : []);
      if (!landed && t >= lift - 0.06) { // 舉到定位，星星往四面飛
        landed = true;
        shapesOut(18, 1.4);
      }
    },

    look(t, aspect) {
      const [x, y, z] = LENS(t);
      const beat = (at, power) => (t < at ? 0 : power * Math.exp(-(t - at) * 14));
      const kick = beat(open, 0.012) + beat(grow - 0.05, 0.01) + beat(lift - 0.06, 0.016); // 變出棒子、變大、舉到定位時震一下
      camera.position.set(x + kick * Math.sin(t * 83), y + kick * Math.cos(t * 71), z);
      camera.lookAt(x, y, 0);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * Math.max(1, 1.7 / aspect)));
      camera.updateMatrixWorld(true);
      watch();
    },

    dispose() {},
  };
}
