// 站立與八方向跑步：腳配合移動方向，上半身朝瞄準方向，骨盆停在兩者之間。
import { GAIT, PLAYER } from '../config.js';
import { clamp, clamp01, lerp, wrap } from '../math.js';
import { FEET_APART, READY, foot, lerpArms, setArms, setHead, setSkirt } from './parts.js';
import { wave } from './motion.js';

const TURN_STEPS = 3; // 原地轉身時每秒幾個循環
const ARM_SWING = 0.14; // 沒有射擊時，跑步擺動手臂的角度。太大槍會碰到頭髮
const MOVING = 0.3; // 比這更慢就當作站著

export const cycleLength = (speed) => lerp(...GAIT.cycle, clamp01(speed / PLAYER.speed));

// 決定骨盆朝哪裡、腳往哪個方向跨。hips 為骨盆的世界朝向，twist 為上半身相對骨盆的角度，
// dir 為移動方向相對骨盆的角度，phase 為步伐的進度（1 為左右各一步）
export function createHips(aim) {
  let hips = aim;
  let move = aim;
  let phase = 0;
  let backward = false;
  let turning = false;
  let still = 0; // 已經停了多久

  return {
    update(dt, { aim, vx, vz }) {
      const speed = Math.hypot(vx, vz);
      let target = hips;
      if (speed > MOVING) {
        move = Math.atan2(vx, vz);
        const away = wrap(move - aim);
        if (Math.abs(away) > GAIT.flip[0]) backward = true;
        else if (Math.abs(away) < GAIT.flip[1]) backward = false;
        const lean = backward ? wrap(away - Math.PI) : away;
        target = aim + clamp(lean / 2, GAIT.maxTwist);
        turning = false;
        still = 0;
        phase += (speed * dt) / cycleLength(speed);
      } else {
        const twist = Math.abs(wrap(aim - hips));
        if (twist > GAIT.turnAt) turning = true;
        else if (twist < 0.02) turning = false;
        if (turning) {
          target = aim;
          phase += TURN_STEPS * dt;
        } else if ((still += dt) > 0.2) phase = 0; // 等腳放回原位才重設。起步時一腳在身體正下方，另一腳正要經過
      }
      hips = wrap(hips + clamp(wrap(target - hips), GAIT.hipRate * dt));
      return { hips, twist: wrap(aim - hips), dir: wrap(move - hips), speed, phase, turning, backward };
    },
  };
}

// 雙手往前舉著槍。lean 為上半身的前傾，手臂往回抬同樣的角度，槍才會保持水平
// raised 為 0 時雙槍舉在肩旁，swing 為此時左手往前擺的角度，右手相反
function holdGuns(bones, { lean, raised, swing = 0 }) {
  const aiming = [-1.57 - lean, 0, -0.93, 0, 0];
  const arm = (forward) => lerpArms([READY[0] - forward, ...READY.slice(1)], aiming, raised);
  setArms(bones, arm(swing), arm(-swing));
}

// 一隻腳在循環中的位置。since 為離「這隻腳在身體正下方」多久
function stride(side, body, since, { speed, dir }) {
  const cycle = cycleLength(speed);
  const duty = (2 * GAIT.reach) / cycle;
  const phase = (((since + duty / 2) % 1) + 1) % 1;
  const forward = Math.cos(dir);
  let along; // 沿移動方向超前身體多少
  let options = {};
  if (phase < duty) along = GAIT.reach - cycle * phase;
  else {
    // 騰空：由後面盪到前面。頭尾保留一部分往後的速度，接觸地板才柔和
    const u = (phase - duty) / (1 - duty);
    const slope = -0.45 * cycle * (1 - duty);
    const s = u * u * (3 - 2 * u);
    along = lerp(-GAIT.reach, GAIT.reach, s) + slope * (u * (1 - u) ** 2 - u * u * (1 - u));
    const up = Math.sin(Math.PI * u) ** 2;
    const share = clamp01(speed / PLAYER.speed);
    options = {
      lift: lerp(...GAIT.lift, share) * up,
      pitch: lerp(0.3, 0.75, share) * Math.max(0, forward) * Math.sin(Math.PI * Math.min(1, u / 0.7)) ** 2,
    };
  }
  const placed = foot(side, body, { ...options, yaw: clamp(dir * 0.4, 0.35) });
  return { ...placed, x: side * body.ankle.x * FEET_APART + along * Math.sin(dir), z: along * forward };
}

export function scurry({ body, phase, speed, dir, twist, raised = 0 }) {
  const run = clamp01(speed / PLAYER.speed);
  const swing = wave(phase, 1, 0); // 左腳往後時為正
  const forward = Math.cos(dir);
  const lean = 0.09 * run * Math.cos(dir - twist); // 往移動的方向傾，倒退時略往後
  const bones = {};
  bones.下半身 = [0, 0.1 * swing * forward, 0];
  bones.上半身 = [lean, twist, -0.04 * wave(phase, 1, 0.25)];
  setHead(bones, [-lean, 0, 0.02 * wave(phase, 1, 0.19)]);
  holdGuns(bones, { lean, raised, swing: ARM_SWING * run * swing * forward });
  setSkirt(bones, { front: 0.05, side: 0.07, back: 0.05 });
  return {
    // 腳著地時身體最低，騰空時最高。整體壓低，腿才不會打直；打直的瞬間膝蓋會突然鎖住
    y: lerp(-0.05, -0.08, run) - 0.014 * run * Math.cos(4 * Math.PI * phase),
    pitch: 0,
    roll: 0,
    bones,
    feet: { L: stride(1, body, phase, { speed, dir }), R: stride(-1, body, phase + 0.5, { speed, dir }) },
  };
}

// 持槍站著。turning 為 0..1，原地轉身時兩腳輪流抬起
export function ready(t, { body, twist, phase = 0, turning = 0, raised = 0 }) {
  const breath = wave(t, 2.6);
  const bones = {};
  bones.上半身 = [0.03 + 0.012 * breath, twist, 0];
  setHead(bones, [-0.03 + 0.01 * breath, 0, 0.012 * wave(t, 5.2)]);
  holdGuns(bones, { lean: 0.03 - 0.012 * breath, raised });
  setSkirt(bones, { side: 0.02 });
  const lift = (offset) => 0.045 * turning * Math.max(0, wave(phase, 1, offset)) ** 2;
  return {
    y: -0.022 + 0.003 * breath,
    pitch: 0,
    roll: 0,
    bones,
    feet: {
      L: foot(1, body, { x: body.ankle.x * 1.05, z: 0.035, yaw: 0.12, lift: lift(0) }),
      R: foot(-1, body, { x: body.ankle.x * 1.05, z: -0.035, yaw: -0.22, lift: lift(0.5) }),
    },
  };
}
