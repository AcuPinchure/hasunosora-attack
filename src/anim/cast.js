// 12 招大招的施放姿勢。每一招是幾個關鍵姿勢，時間（秒）與規則中的時刻對齊，之間平順接過去。
//
// 關鍵姿勢：[秒數, { l, r, lean, squat, head, tilt, twist, turn, lift, step }]，沒寫的沿用前一個
//   l、r   左、右手臂的角度，格式見 parts.js；只寫 l 時左右對稱
//   lean   上半身前傾　squat 蹲下的程度（world unit）　head 頭的俯仰，正值往下　tilt 頭歪向左側
//   twist  上半身扭轉　turn 整個人轉的角度　lift 離地的高度　step 左腳往前踏多遠
import { POWERS } from '../config.js';
import { lerp } from '../math.js';
import { standing } from './acts.js';
import { ease } from './motion.js';
import { setHead } from './parts.js';

const { PI } = Math;
// 手臂：z 為 -0.93 時垂下、0.54 時平舉、2.1 時朝上；垂下後 x 為 -PI/2 就往前舉平
const DOWN = [-0.12, -0.2, -0.65, -0.3, 0];
const FRONT = [-1.5, 0, -0.78, 0, 0]; // 雙手往前伸
const SKY = [-0.2, 0, 1.45, 0, 0]; // 高舉
const WIDE = [0, 0, 0.45, 0, 0]; // 往兩旁張開
const BACK = [0.75, 0, -0.62, 0, 0]; // 往後下方
const CHEST = [-0.75, 0.35, -0.75, -1.5, 0.25, -0.5]; // 雙手收在胸前
const HIP = [-0.1, 0.1, -0.45, -0.1, 1.75]; // 叉腰
const AKIMBO = [0.69, -0.4, 0.07, -1.67, 0.23, -0.42]; // 兩手一起叉腰，手肘往外撐開。角度是以真實的模型搜尋出來的

const { from: beam, to: beamEnd } = POWERS.ayumu;
const [leap, land] = POWERS.kasumi.leap;
const { from: dance, to: finale } = POWERS.shioriko;

const KEYS = {
  // 高舉雙手把ポム玉聚起來，往前一推，撐住整段光束
  ayumu: [[beam - 0.04, { l: SKY, lean: -0.1, head: -0.15 }], [beam + 0.06, { l: FRONT, lean: 0.16, head: 0.1, squat: 0.04, step: 0.1 }], [beamEnd - 0.06, { lean: 0.12 }]],
  // 蹲下把火聚在雙手，猛然張開
  setsuna: [[0.24, { l: CHEST, lean: 0.34, squat: 0.09, head: 0.2 }], [0.34, { l: [0.1, 0, 0.85, 0, 0], lean: -0.16, squat: 0, head: -0.25, lift: 0.04 }], [0.55, { lift: 0 }]],
  // 雙手在胸前收成愛心，往前送出
  ai: [[0.16, { l: CHEST, lean: -0.06, tilt: 0.12 }], [0.25, { l: [-1.45, 0, -0.62, 0, 0], lean: 0.1, step: 0.08 }], [0.4, {}]],
  // 舉槌過頭跳起來，落地時砸下
  kasumi: [[leap - 0.04, { l: [-0.5, 0, 1.3, 0, 0], lean: -0.14, squat: 0.09, head: -0.1 }], [land - 0.14, { l: [-0.6, 0, 1.55, 0, 0], lean: -0.22, squat: 0 }], [land, { l: [-1.05, 0, -0.82, 0, 0], lean: 0.42, squat: 0.11, head: 0 }], [land + 0.1, {}]],
  // 雙手由身後往前掃，水跟著捲出去
  shizuku: [[0.24, { l: BACK, lean: 0.08, squat: 0.05, turn: -0.3 }], [0.36, { l: [-1.35, 0, -0.3, 0, 0], lean: 0.1, squat: 0, turn: 0, head: -0.05, step: 0.08 }], [0.6, { l: [-1.2, 0, 0, 0, 0] }]],
  // 板子舉在臉前，往兩旁一放，線就連出去
  rina: [[0.26, { l: [-1.35, 0.25, -0.6, -1.0, 0.3, -0.6], head: 0.08 }], [0.38, { l: [-0.5, 0, 0.3, 0, 0], head: -0.1, lean: -0.04 }], [0.5, {}]],
  // 雙手合在臉旁打瞌睡，再輕輕往上送出泡泡
  kanata: [[0.3, { l: [-0.9, 0.4, -0.55, -1.7, 0.2, -0.6], tilt: 0.36, head: 0.12, lean: 0.04 }], [0.44, { l: [-0.9, 0, 0.35, 0, 0], tilt: 0.1, head: -0.12, lean: -0.05 }], [0.6, {}]],
  // 手放在胸口吸一口氣，張開雙手唱歌
  emma: [[0.32, { l: CHEST, lean: 0.06, head: 0.1 }], [0.48, { l: [-0.55, 0, 0.62, 0, 0], lean: -0.1, head: -0.22 }], [0.7, { l: [-0.5, 0, 0.75, 0, 0] }]],
  // 叉著腰，一手由上往前指
  karin: [[0.3, { l: HIP, r: [-0.3, 0, 1.4, 0, 0], twist: 0.16, tilt: -0.1, head: -0.08 }], [0.44, { r: FRONT, twist: 0.12, step: 0.08 }], [0.66, {}]],
  // 果林的分身：雙手叉腰，挺胸、微微抬起下巴
  decoy: [[0.2, { l: AKIMBO, twist: 0.12, tilt: 0.1, lean: -0.05, head: -0.12, step: 0.05 }], [1, {}]],
  // 展開扇子旋轉，最後高舉定格
  shioriko: [[dance - 0.02, { l: [0, 0, 0.3, 0, 0], r: [-0.5, 0, 0.75, 0, 0], squat: 0.03 }], [dance + 1, { l: [0, 0, 0.6, 0, 0], r: [0, 0, 0.45, 0, 0], turn: 2 * PI }], [finale - 0.06, { l: [-0.4, 0, 0.1, 0, 0], r: [-0.5, 0, 0.9, 0, 0], turn: 4 * PI, squat: 0.06, lean: 0.12 }], [finale + 0.05, { l: [0, 0, 0.2, 0, 0], r: [-0.2, 0, 1.45, 0, 0], squat: 0, lean: -0.08, head: -0.12 }], [finale + 0.12, {}]],
  // 蹲下握住球棒，單手高高舉起，像在預告全壘打
  mia: [[0.18, { l: HIP, r: [-0.7, -0.3, -0.5, -0.6, 0], squat: 0.09, lean: 0.2, head: 0.12, twist: -0.2 }], [0.36, { r: [-0.35, 0, 1.4, 0, 0], squat: 0, lean: -0.1, head: -0.14, twist: 0.1, step: 0.06 }], [0.5, {}]],
  // 抱住自己，再用力展開雙臂，羽翼跟著張開
  lanzhu: [[0.22, { l: CHEST, lean: 0.26, squat: 0.07, head: 0.25 }], [0.34, { l: [0.15, 0, 0.72, 0, 0], lean: -0.14, squat: 0, head: -0.26, lift: 0.07 }], [0.44, { lift: 0.03 }]],
};

const REST = { l: DOWN, lean: 0.03, squat: 0, head: 0, tilt: 0, twist: 0, turn: 0, lift: 0, step: 0 };
const FIELDS = Object.keys(REST).filter((key) => key !== 'l');

// 補上沒寫的欄位，前後各加上一般的站姿
const TRACKS = Object.fromEntries(
  Object.entries(KEYS).map(([id, keys]) => {
    let last = { ...REST, r: DOWN };
    const full = keys.map(([at, key]) => [at, (last = { ...last, ...key, r: key.r ?? (key.l && !key.r ? key.l : last.r) })]);
    return [id, [[0, { ...REST, r: DOWN }], ...full, [POWERS[id]?.cast ?? 1e6, { ...REST, r: DOWN, turn: Math.round(last.turn / (2 * PI)) * 2 * PI }]]];
  }),
);

const mixArm = (a, b, t) => Array.from({ length: 6 }, (_, i) => lerp(a[i] ?? 0, b[i] ?? 0, t));

// 第 t 秒的姿勢，air 為跳躍的進度
export function castPose(id, t, context, air = 0) {
  const track = TRACKS[id];
  let i = track.findIndex(([at]) => t < at);
  if (i < 0) i = track.length - 1;
  i = Math.max(1, i);
  const [[t0, a], [t1, b]] = [track[i - 1], track[i]];
  const share = ease(t0, t1, t);
  const now = Object.fromEntries(FIELDS.map((key) => [key, lerp(a[key], b[key], share)]));
  const [left, right] = [mixArm(a.l, b.l, share), mixArm(a.r, b.r, share)];
  const pose = standing({ ...context, twist: now.twist + context.twist * (1 - ease(0, 0.2, t)) }, {
    y: -0.022 - now.squat,
    lift: now.lift + 1.15 * 4 * air * (1 - air),
    lean: now.lean,
    toes: 0.5 * Math.min(1, 6 * air * (1 - air)),
    arms: left,
    spread: 0.035 + now.step,
    skirt: 0.02 + 0.03 * Math.min(1, 4 * air),
  });
  // standing 左右對稱，右手另外擺
  const mirrored = standing(context, { arms: right }).bones;
  for (const part of ['腕', 'ひじ', '手首']) pose.bones[`右${part}`] = mirrored[`右${part}`];
  setHead(pose.bones, [now.head - now.lean, 0, -now.tilt]);
  return { ...pose, turn: now.turn };
}
