// 出場、倒下與慶祝。每個函式都是 (t, { body, twist }) → Pose，超過時長後停在最後的姿勢。
import { ACTS } from '../config.js';
import { lerp } from '../math.js';
import { armsOf } from './hold.js';
import { foot, lerpArms, setArms, setHead, setSkirt } from './parts.js';
import { curve, ease, wave } from './motion.js';

const RESTING = [-0.6, -0.55, 0.12, 0, 0]; // 跪坐著往前垂時，手往兩旁落在地板上
const UP = [-0.25, 0, 1.15, 0, 0]; // 往斜上方舉高

// 動作開始時手臂的位置：剛開過火時還舉著，否則為平時的拿法
const held = ({ weapon = 'pistol', raised = 0 }) => armsOf(weapon, { raised })[0];
const rest = (context) => held({ ...context, raised: 0 });

// 站著的姿勢，各動作由它調整
export function standing(context, { y = -0.022, lift = 0, lean = 0.03, head = 0, arms = rest(context), toes = 0, apart = 1.05, spread = 0.035, skirt = 0.02 }) {
  const { body, twist } = context;
  const bones = {};
  bones.上半身 = [lean, twist, 0];
  setHead(bones, [head - lean, 0, 0]);
  setArms(bones, arms);
  setSkirt(bones, { side: skirt });
  const x = body.ankle.x * apart;
  return {
    y, lift, bones, pitch: 0, roll: 0,
    feet: { L: foot(1, body, { x, z: spread, yaw: 0.12, pitch: toes }), R: foot(-1, body, { x, z: -spread, yaw: -0.22, pitch: toes }) },
  };
}

const LANDING = 0.24;
const crouch = curve([[LANDING - 0.02, 0], [LANDING + 0.09, 1], [ACTS.spawn - 0.04, 0]]);

// 由半空中落下，張開的手臂在屈膝緩衝時收到肩旁
export function spawn(at, context) {
  const t = Math.min(at, ACTS.spawn);
  const fall = Math.max(0, 1 - (t / LANDING) ** 2);
  const squat = crouch(t);
  return standing(context, {
    y: -0.022 - 0.12 * squat,
    lift: 0.5 * fall,
    lean: 0.03 + 0.22 * squat,
    toes: 0.55 * Math.min(1, fall * 3),
    arms: lerpArms([-0.35, 0, 0.1, 0, 0], rest(context), ease(LANDING - 0.08, ACTS.spawn - 0.08, t)),
    skirt: 0.02 + 0.1 * Math.min(1, fall * 2),
  });
}

const hop = curve([[0.12, 0], [0.24, 1], [0.32, 0]]); // 起跳前的蹲
const land = curve([[0.68, 0], [0.78, 1], [1.0, 0]]);
const [LEAP, LAND] = [0.32, 0.7];

// 放下槍，蹲一下再跳起來，雙手舉高
export function cheer(at, context) {
  const t = Math.min(at, ACTS.cheer);
  const air = (t - LEAP) / (LAND - LEAP);
  const flying = air > 0 && air < 1 ? 4 * air * (1 - air) : 0;
  const squat = Math.max(hop(t), 0.8 * land(t));
  const raised = ease(0.2, 0.42, t) * (1 - ease(0.85, 1.35, t));
  const arms = lerpArms(lerpArms(held(context), rest(context), ease(0, 0.24, t)), UP, raised);
  return standing({ ...context, twist: context.twist * (1 - ease(0, 0.3, t)) }, {
    y: -0.022 - 0.1 * squat,
    lift: 0.3 * flying,
    lean: 0.02 + 0.16 * squat - 0.08 * raised,
    head: -0.12 * raised,
    toes: 0.5 * Math.min(1, flying * 2),
    arms,
    skirt: 0.02 + 0.05 * flying,
  });
}

// 標題畫面：一手叉腰，一手把槍舉在肩旁
export function title(t, context) {
  const breath = wave(t, 3.4);
  const pose = standing({ ...context, twist: 0.12 }, { y: -0.012 + 0.003 * breath, lean: -0.02 + 0.01 * breath, head: 0.12, spread: 0.02 });
  setArms(pose.bones, [-0.75, 0.1, -0.75 + 0.015 * breath, -0.1, 1.9], [-0.1, 0, -0.55 + 0.015 * breath, 0, 0]);
  setHead(pose.bones, [0.14, 0.05 * wave(t, 7), 0.07 + 0.03 * wave(t, 5.2)]);
  return pose;
}

// ---- 倒下：膝蓋一軟跪坐下去，上半身往前垂 ----
// 骨盆始終保持直立，裙子才會自然蓋住腿。往前趴的話，鏡頭在腳的那一側時一定會看進裙擺。

const TUCKED = 1.4; // 踮起腳尖、膝蓋著地時鞋子的角度
const LAID = 2.6; // 坐定後腳背貼地
const KNEES_IN = 0.15; // 大腿往內收的角度
const SUNK = 0.95; // 坐到地板上的時間
const SLUMP = 0.62; // 最後上半身前傾的角度

// 進度（0..1）→ sink：0 站著、1 膝蓋剛著地、2 坐定；left、right：腳往後踮起；laid：腳尖往後放平
const sink = curve([[0, 0], [0.28, 0.55], [0.5, 0.78], [0.66, 1], [0.7, 1], [0.97, 2]]);
const right = curve([[0.06, 0], [0.34, 1]]);
const left = curve([[0.32, 0], [0.6, 1]]);
const laid = curve([[0.7, 0], [0.97, 1]]);

// 由身體尺寸推算跪坐的位置。膝蓋著地後固定在同一點
function kneeling({ hip, thigh, shin, knee, seat }) {
  const sitting = seat + 1.5 * knee; // 坐定時髖部的高度
  const upright = knee + 0.88 * thigh; // 膝蓋剛著地時髖部的高度
  const thighReach = (height) => Math.sqrt(Math.max(0, thigh ** 2 - (height - knee) ** 2));
  const kneeZ = hip.z + thighReach(sitting);
  return {
    sitY: sitting - hip.y,
    uprightY: upright - hip.y,
    x: hip.x - 0.4 * thigh * Math.sin(KNEES_IN),
    bodyZ: (y) => kneeZ - thighReach(hip.y + y) - hip.z,
    ankleZ: (ankleY) => kneeZ - Math.sqrt(shin ** 2 - (ankleY - knee) ** 2),
  };
}

export function down(at, context) {
  const { body, twist } = context;
  const t = Math.min(at, ACTS.down);
  const p = t / SUNK;
  const { sitY, uprightY, x, bodyZ, ankleZ } = kneeling(body);
  const sunk = sink(p);
  const seated = Math.max(0, sunk - 1);
  const y = sunk < 1 ? lerp(-0.022, uprightY, sunk) : lerp(uprightY, sitY, seated);
  const lean = lerp(0.03, 0.22, ease(0, 0.35, t)) + (SLUMP - 0.22) * ease(0.6, 1.25, t);

  const bones = {};
  bones.上半身 = [lean, twist * (1 - ease(0, 0.4, t)), 0.05 * ease(0.6, 1.3, t)];
  setHead(bones, [0.42 * ease(0.1, 1.3, t), 0, 0.16 * ease(0.7, 1.4, t)]);
  // 手先垂下，坐定後兩把槍落在身旁的地板上
  const hanging = lerpArms(held(context), [-0.3, -0.2, -0.3, 0, 0], ease(0, 0.4, t));
  setArms(bones, lerpArms(hanging, RESTING, ease(0.35, 1.2, t)));
  setSkirt(bones, { side: lerp(0.02, 0.05, seated), back: 0.1 * seated });

  const leg = (side, back) => {
    const pitch = lerp(TUCKED, LAID, laid(p));
    const end = foot(side, body, { x, pitch });
    end.z = ankleZ(end.y);
    if (back >= 1) return end;
    const start = foot(side, body, { z: side * 0.035 });
    const placed = foot(side, body, { pitch: pitch * back, lift: 0.02 * Math.sin(Math.PI * back) });
    return { ...placed, x: lerp(start.x, end.x, back), z: lerp(start.z, end.z, back) };
  };
  return {
    y, z: sunk < 1 ? bodyZ(uprightY) * ease(0, 1, sunk) : bodyZ(y), pitch: 0, roll: 0, bones,
    feet: { L: leg(1, left(p)), R: leg(-1, right(p)) },
  };
}
