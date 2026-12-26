// 近戰連段的動作。每一擊由關鍵姿勢組成，時間由按下的那一刻算起，中間平順通過。
// 收招（MELEE.shown 之後）也有關鍵姿勢，武器才會繞過身體回到平時的位置，不會直接穿過去。
// 沒有寫到的項目沿用前後的關鍵姿勢。角度以度表示，正值為她的左邊、往上。
//
//   blade [水平, 仰角]          刀身的方向
//   roll                        武器繞著自己的長軸轉多少，預設 0
//   hand  [水平, 仰角, 距離]    握把相對於胸口中央的位置
//   grip                        左手一起握住的程度
//   turn, twist, lean, side     整個人轉、腰轉、上半身前傾、側傾
//   y, z                        身體的高低與前後
//   left, right [x, z, 腳尖方向, 離地, 踮腳]   兩腳的位置
//   off [前後, 內轉, 張開]      沒有握武器時左手臂的角度（rad）
//   flare                       裙子張開的程度（rad）
import { MELEE } from '../config.js';
import { clamp } from '../math.js';
import { ease, curve } from './motion.js';
import { foot, setArms, setHead, setSkirt } from './parts.js';

const RAD = Math.PI / 180;

const SWINGS = {
  // ---- 光劍：快、俐落，劃出大圓弧 ----
  saber: [
    // 踏步沉身，由右上斜劈到左下
    [
      { t: -0.02, blade: [-125, 62], hand: [-70, 48, 0.27], twist: -40, lean: -6, side: -6, y: -0.02, z: -0.02, left: [0.075, 0.04, 10, 0, 0], right: [0.08, -0.08, -25, 0.02, 0.3], off: [-0.9, 0, -0.25], flare: 0.04 },
      { t: 0.03, blade: [-100, 50], hand: [-55, 42, 0.29], twist: -30 },
      { t: 0.08, blade: [0, 8], hand: [-8, 10, 0.33], twist: 8, lean: 10, y: -0.07, right: [0.09, 0.14, -12, 0.03, 0], left: [0.08, -0.08, 20, 0, 0.2], off: [-0.1, 0, -0.1] },
      { t: 0.125, blade: [100, -26], hand: [48, -22, 0.3], twist: 46, lean: 19, side: 6, y: -0.115, z: 0.05, right: [0.09, 0.2, -10, 0, 0], left: [0.1, -0.19, 28, 0, 0.55], off: [0.75, 0, 0.1], flare: 0.12 },
      { t: 0.2, blade: [122, -33], hand: [60, -28, 0.29], twist: 54, lean: 21, y: -0.125 },
      { t: 0.38, blade: [126, -35], hand: [62, -30, 0.28], twist: 55, lean: 20, y: -0.12, off: [0.7, 0, 0.05], flare: 0.05 },
      { t: 0.5, blade: [132, -30], hand: [64, -30, 0.26], twist: 58, y: -0.125 },
      { t: 0.66, blade: [104, 2], hand: [14, -26, 0.28], twist: 14, lean: 8, side: 0, y: -0.06, z: 0.02, off: [0.2, -0.2, -0.4] },
      { t: 0.8, blade: [72, 38], hand: [-30, -40, 0.26], twist: 0, lean: 3, y: -0.03, z: 0, right: [0.08, 0.02, -15, 0, 0], left: [0.08, 0, 10, 0, 0], off: [-0.1, -0.25, -0.6] },
    ],
    // 順著轉腰，由左下反撩到右上
    [
      { t: -0.02, blade: [130, -34], hand: [62, -32, 0.28], twist: 58, lean: 21, side: 6, y: -0.13, z: 0.05, right: [0.09, 0.2, -10, 0, 0], left: [0.1, -0.19, 28, 0.02, 0.5], off: [0.7, 0, 0.05], flare: 0.05 },
      { t: 0.03, blade: [98, -24], hand: [48, -22, 0.3], twist: 40 },
      { t: 0.08, blade: [-4, 10], hand: [0, 8, 0.33], twist: -4, lean: 8, y: -0.08, left: [0.09, 0.12, 10, 0.035, 0], right: [0.09, 0.02, -25, 0, 0.1], off: [-0.4, 0, -0.1] },
      { t: 0.13, blade: [-104, 46], hand: [-62, 38, 0.31], twist: -48, lean: -7, side: -9, y: -0.035, z: 0.03, left: [0.085, 0.19, 8, 0, 0], right: [0.1, -0.17, -38, 0, 0.45], off: [-1.1, 0, 0.15], flare: 0.13 },
      { t: 0.2, blade: [-128, 54], hand: [-74, 44, 0.31], twist: -58, lean: -9, y: -0.03 },
      { t: 0.38, blade: [-132, 52], hand: [-76, 42, 0.3], twist: -60, lean: -8, y: -0.035, off: [-1.05, 0, 0.1], flare: 0.05 },
      { t: 0.5, blade: [-138, 22], hand: [-80, 20, 0.28], twist: -62, lean: 6, y: -0.08 },
      { t: 0.66, blade: [-58, 0], hand: [-62, -12, 0.29], twist: -28, side: 0, y: -0.05, off: [-0.4, -0.1, -0.3] },
      { t: 0.8, blade: [62, 36], hand: [-36, -40, 0.26], twist: -6, lean: 3, y: -0.03, z: 0, left: [0.08, 0.03, 10, 0, 0], right: [0.08, -0.03, -20, 0, 0], off: [-0.1, -0.25, -0.6] },
    ],
    // 旋身一圈的橫斬，滑步停住，劍身甩一個劍花收招
    [
      { t: -0.02, turn: 0, blade: [-138, 14], hand: [-80, 12, 0.29], twist: -62, lean: 10, side: 0, y: -0.09, z: 0.02, left: [0.085, 0.17, 8, 0, 0], right: [0.1, -0.16, -38, 0, 0.45], off: [-1.1, 0, 0.1], flare: 0.05 },
      { t: 0.05, turn: 28, blade: [-112, 6], hand: [-66, 8, 0.31], twist: -45 },
      { t: 0.12, turn: 95, blade: [-92, 0], hand: [-48, 4, 0.33], twist: -30, lean: 12, y: -0.07, left: [0.05, 0.05, 0, 0, 0.55], right: [0.07, -0.08, -20, 0.09, 0.8], off: [-0.3, 0, 0.35], flare: 0.24 },
      { t: 0.2, turn: 228, blade: [-86, 0], hand: [-42, 4, 0.33], twist: -20, y: -0.06 },
      { t: 0.28, turn: 340, blade: [-20, -4], hand: [-8, 0, 0.33], twist: 18, lean: 14, y: -0.11, left: [0.1, -0.12, 25, 0.03, 0.3], right: [0.1, 0.14, -10, 0.02, 0], off: [0.5, 0, 0.3], flare: 0.2 },
      { t: 0.35, turn: 360, blade: [84, -8], hand: [46, -6, 0.31], twist: 48, lean: 20, side: 8, y: -0.155, z: 0.04, left: [0.12, -0.23, 35, 0, 0.6], right: [0.11, 0.2, -12, 0, 0], off: [0.85, 0, 0.35], flare: 0.12 },
      { t: 0.48, blade: [98, -10], hand: [52, -8, 0.31], twist: 54, lean: 21, y: -0.16, flare: 0.05 },
      { t: 0.58, blade: [-4, 14], hand: [-62, 2, 0.31], twist: 0, lean: 10, side: 0, y: -0.11, off: [0.4, 0, -0.1] },
      { t: 0.7, blade: [-10, 200], hand: [-74, 2, 0.32], twist: -12, lean: 5, y: -0.07 },
      { t: 0.82, blade: [-22, 338], hand: [-70, -16, 0.29], twist: -10, y: -0.05, left: [0.09, -0.1, 20, 0, 0.2], right: [0.09, 0.1, -15, 0, 0], off: [0, -0.2, -0.5] },
      { t: 1.1, blade: [70, 398], hand: [-34, -40, 0.26], twist: 0, lean: 3, y: -0.03, z: 0, left: [0.08, 0, 12, 0, 0], right: [0.08, 0, -18, 0, 0], off: [-0.1, -0.25, -0.6] },
    ],
  ],

  // ---- 球棒：雙手握、沉、收尾長 ----
  bat: [
    // 扛在肩上直接砸向左下，整個人跟著沉下去
    [
      { t: -0.02, blade: [-140, 58], hand: [-42, 22, 0.21], grip: 1, twist: -48, lean: -8, side: -8, y: -0.03, z: -0.04, left: [0.085, 0.08, 5, 0.03, 0], right: [0.1, -0.12, -40, 0, 0.1], off: [-0.9, 0, -0.5], flare: 0.04 },
      { t: 0.05, blade: [-108, 42], hand: [-36, 20, 0.26], twist: -36 },
      { t: 0.12, blade: [2, 0], hand: [2, -2, 0.3], twist: 10, lean: 16, y: -0.1, left: [0.1, 0.2, 15, 0, 0], right: [0.09, -0.14, -20, 0, 0.4], flare: 0.12 },
      { t: 0.175, blade: [98, -24], hand: [34, -16, 0.27], twist: 52, lean: 25, side: 9, y: -0.16, z: 0.06, right: [0.09, -0.2, 0, 0, 0.75] },
      { t: 0.27, blade: [124, -26], hand: [40, -18, 0.26], twist: 62, lean: 27, y: -0.17, flare: 0.05 },
      { t: 0.42, blade: [128, -27], hand: [41, -18, 0.25], twist: 63, y: -0.165 },
      { t: 0.5, blade: [132, -26], hand: [42, -18, 0.25], twist: 64 },
      { t: 0.66, blade: [0, 62], roll: 0, hand: [-40, 4, 0.27], twist: 6, lean: 7, side: 0, y: -0.07, grip: 0.3 },
      { t: 0.95, blade: [-80, 164], roll: -90, hand: [-112, 18, 0.25], twist: -6, lean: 3, y: -0.03, z: 0, left: [0.08, 0.04, 10, 0, 0], right: [0.08, -0.03, -20, 0, 0], off: [-0.1, -0.25, -0.6], grip: 0 },
    ],
    // 由左下反手掃回，身體撐起來
    [
      { t: -0.02, blade: [134, -27], hand: [42, -18, 0.25], grip: 1, twist: 64, lean: 27, side: 9, y: -0.17, z: 0.06, left: [0.1, 0.2, 15, 0, 0], right: [0.09, -0.2, 0, 0.02, 0.6], off: [-0.9, 0, -0.5], flare: 0.05 },
      { t: 0.05, blade: [94, -18], hand: [30, -12, 0.28], twist: 42 },
      { t: 0.12, blade: [-2, 4], hand: [-2, 4, 0.31], twist: -6, lean: 14, y: -0.12, right: [0.1, 0.16, -10, 0.02, 0], left: [0.1, -0.02, 30, 0, 0.1], flare: 0.13 },
      { t: 0.175, blade: [-98, 34], hand: [-40, 24, 0.27], twist: -50, lean: 2, side: -10, y: -0.09, z: 0.05, right: [0.1, 0.22, -12, 0, 0], left: [0.11, -0.17, 40, 0, 0.6] },
      { t: 0.27, blade: [-122, 42], hand: [-46, 28, 0.25], twist: -60, lean: 0, y: -0.085, flare: 0.05 },
      { t: 0.42, blade: [-126, 42], hand: [-46, 28, 0.24], twist: -61, y: -0.1 },
      { t: 0.5, blade: [-134, 20], hand: [-48, 12, 0.24], twist: -63, lean: 10, y: -0.15 },
      { t: 0.66, blade: [-35, 66], roll: 0, hand: [-56, 8, 0.27], twist: -26, lean: 5, side: 0, y: -0.07, grip: 0.35 },
      { t: 0.95, blade: [-80, 164], roll: -90, hand: [-112, 18, 0.25], twist: -8, lean: 3, y: -0.03, z: 0, left: [0.08, -0.02, 14, 0, 0], right: [0.08, 0.03, -16, 0, 0], off: [-0.1, -0.25, -0.6], grip: 0 },
    ],
    // 旋身蓄滿力，由下往上的全壘打，收在肩後看著球飛出去
    [
      { t: -0.02, turn: 0, blade: [-136, 6], hand: [-48, 6, 0.24], grip: 1, twist: -63, lean: 14, side: 0, y: -0.16, z: 0.02, right: [0.1, 0.2, -12, 0, 0], left: [0.11, -0.16, 40, 0, 0.6], off: [-0.9, 0, -0.5], flare: 0.05 },
      { t: 0.06, turn: 30, blade: [-114, -4], hand: [-38, 0, 0.27], twist: -46 },
      { t: 0.14, turn: 100, blade: [-88, -10], hand: [-26, -6, 0.31], twist: -26, lean: 18, y: -0.13, right: [0.07, 0.06, -10, 0, 0.5], left: [0.07, -0.08, 20, 0.08, 0.8], flare: 0.24 },
      { t: 0.21, turn: 225, blade: [-88, -14], hand: [-26, -10, 0.31], twist: -26, lean: 20, y: -0.16 },
      { t: 0.29, turn: 338, blade: [-22, -8], hand: [-4, -4, 0.31], twist: 14, lean: 14, side: -4, y: -0.19, left: [0.11, 0.2, 10, 0.02, 0], right: [0.1, -0.14, -20, 0, 0.4], flare: 0.2 },
      { t: 0.36, turn: 360, blade: [70, 34], hand: [32, 24, 0.29], twist: 50, lean: -4, side: -10, y: -0.1, z: 0.05, left: [0.1, 0.22, 12, 0, 0], right: [0.09, -0.21, 5, 0, 0.8], flare: 0.12 },
      { t: 0.46, blade: [112, 48], hand: [42, 34, 0.27], twist: 64, lean: -10, side: -12, y: -0.075, flare: 0.05 },
      { t: 0.72, blade: [118, 48], hand: [44, 34, 0.26], twist: 65, lean: -10, side: -12, y: -0.08, grip: 1 },
      { t: 0.92, blade: [0, 66], roll: 0, hand: [-36, 6, 0.27], twist: 10, lean: 0, side: 0, y: -0.06, grip: 0.3 },
      { t: 1.25, blade: [-80, 164], roll: -90, hand: [-112, 18, 0.25], twist: -6, lean: 3, y: -0.03, z: 0, left: [0.08, 0.04, 10, 0, 0], right: [0.08, -0.03, -20, 0, 0], off: [-0.1, -0.25, -0.6], grip: 0 },
    ],
  ],
};

// 每個項目各自成為一條曲線：{ 名稱: [第幾個數 → 曲線] }
function tracks(frames) {
  const out = {};
  for (const name of new Set(frames.flatMap(Object.keys)))
    if (name !== 't') {
      const keyed = frames.filter((frame) => name in frame);
      const read = (frame, i) => [frame[name]].flat()[i];
      out[name] = [keyed[0][name]].flat().map((_, i) => (keyed.length > 1 ? curve(keyed.map((frame) => [frame.t, read(frame, i)])) : () => read(keyed[0], i)));
    }
  return out;
}
const TRACKS = Object.fromEntries(Object.entries(SWINGS).map(([id, list]) => [id, list.map(tracks)]));

const CENTER = [-0.02, 0.09, 0.01]; // 胸口中央，相對於上半身的骨頭
const direction = (yaw, rise) => [Math.sin(yaw) * Math.cos(rise), Math.sin(rise), Math.cos(yaw) * Math.cos(rise)];
const above = (yaw, rise) => [-Math.sin(yaw) * Math.sin(rise), Math.cos(rise), -Math.cos(yaw) * Math.sin(rise)];
// 上方再繞著刀身轉 roll
function rolled(yaw, rise, roll) {
  const [up, [x, y, z]] = [above(yaw, rise), direction(yaw, rise)];
  const across = [y * up[2] - z * up[1], z * up[0] - x * up[2], x * up[1] - y * up[0]];
  return up.map((value, i) => value * Math.cos(roll) + across[i] * Math.sin(roll));
}

// 第 step 擊在按下 t 秒後的姿勢。lowest 為刀身最多往下斜幾度，太長的武器才不會陷進地板。turn 為整個人相對於瞄準方向轉的角度
export function swing(id, step, t, { body, twist: hips = 0, lowest = -90 }) {
  const track = TRACKS[id][step - 1];
  const at = (name) => track[name]?.map((read) => read(t)) ?? [0];
  const [twist, lean, side, turn] = ['twist', 'lean', 'side', 'turn'].map((name) => at(name)[0] * RAD);
  const [yaw, rise] = at('blade').map((value, i) => (i ? Math.max(lowest, value) : value) * RAD);
  const [handYaw, handRise, reach] = at('hand');
  const toHand = direction(handYaw * RAD, handRise * RAD);

  const bones = {};
  bones.下半身 = [0, twist * 0.25, 0];
  bones.上半身 = [lean, twist + hips, side];
  // 臉盡量朝著敵人，旋身時先轉頭
  setHead(bones, [-lean * 0.7, clamp(-twist * 0.75, 0.75), -side * 0.6]);
  const off = at('off');
  setArms(bones, [...off, -0.3, 0.2]);
  const [flare] = at('flare');
  setSkirt(bones, { front: flare * 0.6, side: flare, back: flare * 0.6 });
  const place = (sign, [x, z, yawDeg, lift, pitch]) => foot(sign, body, { x, z, yaw: yawDeg * RAD, lift: Math.max(0, lift), pitch });
  return {
    turn, y: at('y')[0], z: at('z')[0], pitch: 0, roll: 0, bones,
    feet: { L: place(1, at('left')), R: place(-1, at('right')) },
    hands: [{
      weight: 1, space: 'front', left: clamp(at('grip')[0], 1),
      at: CENTER.map((value, i) => value + toHand[i] * reach), dir: direction(yaw, rise), up: rolled(yaw, rise, at('roll')[0] * RAD),
    }],
  };
}

// 每一擊畫出刀光的時間：舉起武器之後到揮完
const CUTS = { saber: [[0.03, 0.17], [0.03, 0.17], [0.05, 0.4]], bat: [[0.05, 0.22], [0.05, 0.22], [0.06, 0.44]] };
export const cutting = (id, step, t) => t >= CUTS[id][step - 1][0] && t <= CUTS[id][step - 1][1];

const RECOVER = { saber: 0.3, bat: 0.45 }; // 演出結束後，回到平時姿勢的秒數。球棒要繞過頭頂扛回頸後
export const lengthOf = (id, step) => MELEE.shown[step - 1] + RECOVER[id];
// 邊跑邊收招時不必繞回站著的拿法，停在中途直接接到跑步的姿勢。running 為 0..1
export const passing = (step, t, running) => t - running * Math.max(0, t - MELEE.shown[step - 1] - 0.14);
// 回到平時姿勢的程度
export const recovered = (id, step, t) => ease(lengthOf(id, step) - 0.2, lengthOf(id, step), t);
