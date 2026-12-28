// 殭屍的演出：依規則中的狀態擺出姿勢。每一隻的節奏、歪頭與手的高度由 seed 決定。
import { PLAYER, TRIAL, ZOMBIE } from '../config.js';
import { clamp01, lerp, wrap } from '../math.js';
import { measureBody } from './body.js';
import { zombieMorphs } from './face.js';
import { FEET_APART, foot, lerpArms, setArms, setHead, setSkirt } from './parts.js';
import { curve, ease, hash, wave } from './motion.js';
import { applyPose, blendPose } from './pose.js';

const CYCLE = [0.62, 1.5]; // 左右各一步前進的距離：拖著走、最快時跑起來
const REACH = [0.16, 0.2]; // 著地的腳前後各伸多遠
const TOP = PLAYER.speed * TRIAL.speed; // 最快的速度
const rushOf = (speed) => clamp01((speed - ZOMBIE.speed * 1.15) / (TOP - ZOMBIE.speed * 1.15)); // 0 為拖著走，1 為全速衝過來
const CHANGE = 0.1; // 換動作時，由目前的姿勢接過去的秒數
const SETTLE = 0.15; // 走與停之間過渡的秒數

// 手臂往前伸：pitch 正值往下，open 為往外張開的角度，elbow 為手肘彎曲的程度
const reaching = (pitch, open = 0.12, elbow = 0.2) => [pitch, -1.45 + open, 0.55, -elbow, 0, 0, 0, 0, 0.35];

// 每一隻的個性：-1..1 的固定亂數
function characterOf(seed) {
  const pick = (n) => hash(Math.floor(seed * 1e6), n) * 2 - 1;
  const side = pick(0) < 0 ? -1 : 1;
  return {
    pace: 1 + 0.18 * pick(1), // 搖晃的快慢
    offset: pick(2),
    tilt: side * (0.2 + 0.14 * Math.abs(pick(3))), // 頭歪向哪一邊
    left: -0.02 + 0.2 * pick(4), // 兩手的高低
    right: -0.02 + 0.2 * pick(5),
    drag: side, // 拖著走的那隻腳
  };
}

// 上半身：搖晃、歪頭、雙手前伸。energy 為搖晃的幅度
function shamble(clock, { pace, offset, tilt, left, right }, { energy, lean, droop = 0 }) {
  const t = clock * pace + offset * 5;
  const roll = 0.1 * energy * wave(t, 1.9);
  const bones = {};
  bones.上半身 = [lean + 0.04 * energy * wave(t, 1.3), 0.12 * energy * wave(t, 1.9, 0.2), roll];
  setHead(bones, [0.1 - lean * 0.6 + 0.05 * wave(t, 1.7), 0.1 * wave(t, 3.1), tilt - roll * 0.5 + 0.05 * wave(t, 2.3)]);
  const bob = 0.09 * energy;
  setArms(bones, reaching(left + droop + bob * wave(t, 1.1)), reaching(right + droop + bob * wave(t, 1.1, 0.4)));
  setSkirt(bones, { front: 0.03, side: 0.04, back: 0.03 });
  return bones;
}

const still = (body) => ({ L: foot(1, body, { z: 0.03, yaw: 0.1 }), R: foot(-1, body, { z: -0.03, yaw: -0.15 }) });

function standing(clock, body, character, more) {
  return { y: -0.03, pitch: 0, roll: 0, bones: shamble(clock, character, { energy: 0.7, lean: 0.08, droop: 0.35, ...more }), feet: still(body) };
}

// 拖著腳走：著地的腳相對身體等速往後，所以在地板上不滑動。rush 越大步伐越長、越往前撲，最快時兩腳會騰空
// beat 為搖晃的進度，衝得越快走得越快
function walking(beat, body, character, phase, rush) {
  const [cycle, reach] = [lerp(...CYCLE, rush), lerp(...REACH, rush)];
  const duty = (2 * reach) / cycle;
  const step = (side, since) => {
    const at = ((since % 1) + 1) % 1;
    const dragged = side === character.drag;
    if (at < duty) return foot(side, body, { z: reach - cycle * at, yaw: side * 0.12 });
    const u = (at - duty) / (1 - duty);
    return foot(side, body, {
      z: lerp(-reach, reach, u * u * (3 - 2 * u)),
      lift: lerp(dragged ? 0.012 : 0.04, 0.12, rush) * Math.sin(Math.PI * u) ** 2,
      pitch: lerp(dragged ? 0.55 : 0.25, 0.7, rush) * Math.sin(Math.PI * u) ** 2,
      yaw: side * 0.12,
    });
  };
  const bones = shamble(beat, character, { energy: 1 + 0.5 * rush, lean: 0.14 + 0.2 * rush, droop: -0.12 * rush });
  const limp = wave(phase, 1);
  bones.上半身[2] += 0.07 * limp;
  return {
    y: -0.045 - 0.012 * Math.cos(4 * Math.PI * phase), x: 0.018 * limp, pitch: 0, roll: 0, bones,
    feet: { L: step(1, phase), R: step(-1, phase + 0.5) },
  };
}

const HIGH = 0.3; // 舉到最高的時間
const raise = curve([[0, 0], [HIGH, 1], [HIGH + 0.05, 1], [ZOMBIE.windup, 0]]);
const lunge = curve([[HIGH + 0.03, 0], [ZOMBIE.windup, 1], [ZOMBIE.windup + 0.08, 1], [ZOMBIE.claw, 0]]);

// 雙手舉高，再撲上去往前抓
function clawing(t, clock, body, character) {
  const [up, out] = [raise(t), lunge(t)];
  const bones = shamble(clock, character, { energy: 0.4, lean: 0.1 - 0.24 * up + 0.42 * out });
  setHead(bones, [0.05 + 0.12 * up - 0.42 * out, 0, character.tilt * (1 - 0.7 * out)]);
  const high = lerpArms(reaching(0.2), reaching(-1.2, 0.62, 0.35), up);
  setArms(bones, lerpArms(high, reaching(-0.32, 0.04, 0), out));
  return {
    y: -0.03 - 0.035 * out, z: 0.09 * out - 0.03 * up, pitch: 0, roll: 0, bones,
    feet: { L: foot(1, body, { z: 0.03 + 0.1 * ease(HIGH, ZOMBIE.windup - 0.06, t) * (1 - ease(0.68, ZOMBIE.claw, t)), yaw: 0.1 }), R: foot(-1, body, { z: -0.05, yaw: -0.15 }) },
  };
}

// 頓一下：往受力的方向仰。push 為受力方向相對於身體的角度
function reeling(t, clock, body, character, push) {
  const pose = standing(clock, body, character, { droop: -0.15, energy: 0.3 });
  const amount = 0.36 * ease(0, 0.05, t) * (1 - 0.35 * ease(0.09, ZOMBIE.stagger, t));
  const [ahead, aside] = [Math.cos(push) * amount, Math.sin(push) * amount];
  pose.bones.上半身 = [ahead, 0, -aside];
  setHead(pose.bones, [ahead * 0.5 - 0.05, 0, character.tilt * 0.4 - aside * 0.4]);
  return { ...pose, z: ahead * 0.12, x: aside * 0.12 };
}

// ---- 倒地 ----

const LYING = -1.2; // 後腦勺與臀部都貼著地板時，身體後仰的角度
const LAID = { y: -0.213, z: -0.12, hem: 1.4 };
const topple = curve([[0, 0], [0.12, 0.1], [0.38, 1.03], [0.47, 0.97], [0.55, 1]]);

// 躺平的姿勢。share 為 0 站著到 1 躺平
function lying(body, character, share, loose = 0) {
  const bones = {};
  bones.上半身 = [0.06 * share, 0, 0.05 * character.drag * share];
  setHead(bones, [0.3 * share, 0, character.tilt * 0.8]);
  setArms(bones, lerpArms(reaching(0.15), [-0.5, -0.35, 0.35 + 0.5 * loose, -0.2, 0, 0], share));
  // 兩腿併攏伸直，裙子貼著腿並略微拉長，才看不進裙底
  const flat = -LYING - Math.PI / 2;
  for (const [side, sign] of [['左', 1], ['右', -1]]) {
    bones[`${side}足`] = [(flat - 0.25 * loose) * share, 0, -0.07 * sign * share];
    bones[`${side}ひざ`] = [0.35 * loose * share, 0, 0];
    bones[`${side}足首`] = [0.35 * share, 0.12 * sign * share, 0];
  }
  setSkirt(bones, { front: 0.03 - 0.13 * share, side: 0.04 - 0.14 * share, back: 0.03 * (1 - share) });
  return { y: LAID.y * share, z: LAID.z * share, pitch: LYING * share, roll: 0, hem: 1 + (LAID.hem - 1) * ease(0.25, 0.85, share), bones, feet: null };
}

// 往後倒，落地時小小彈一下
function falling(t, body, character) {
  const share = topple(t);
  const pose = lying(body, character, share);
  const stand = { ...pose, feet: still(body) };
  return blendPose(stand, pose, ease(0.08, 0.3, t));
}

// 被打飛：往後騰空，落地再彈一下
function flying(t, body, character) {
  const { flight } = ZOMBIE;
  const u = clamp01(t / flight);
  const bounce = clamp01((t - flight) / 0.2);
  const pose = lying(body, character, Math.min(1, ease(-0.1, 0.32, t)), Math.sin(Math.PI * u) + 0.3 * Math.sin(Math.PI * bounce));
  return { ...pose, lift: 0.5 * 4 * u * (1 - u) + 0.09 * 4 * bounce * (1 - bounce) };
}

// ---- 被大招定住 ----

// 暈眩：搖搖晃晃；睡著：浮在泡泡裡，手腳放鬆；被捲起：雙手舉高、離地
const HELD = {
  dizzy(t, clock, body, character) {
    const pose = standing(clock * 1.5, body, character, { energy: 2.4, droop: 0.75, lean: 0.12 });
    return { ...pose, x: 0.03 * wave(t, 0.9) };
  },
  sleep(t, clock, body, character) {
    const pose = standing(clock * 0.4, body, character, { energy: 0.5, droop: 0.95, lean: 0.2 });
    setHead(pose.bones, [0.38, 0, character.tilt]);
    return { ...pose, lift: 0.34 * ease(0, 0.6, t) + 0.035 * wave(t, 2.1, character.offset) * ease(0.4, 0.9, t), roll: 0.08 * wave(t, 2.7) };
  },
  swirl(t, clock, body, character) {
    const pose = standing(clock * 2, body, character, { energy: 1.4, lean: -0.08 });
    setArms(pose.bones, lerpArms(reaching(0), [-0.3, 0, 1.1, 0, 0], ease(0, 0.25, t)));
    return { ...pose, lift: 0.2 * ease(0, 0.35, t) + 0.03 * wave(t, 0.5) };
  },
};

export function createZombieActor(mesh) {
  const body = measureBody(mesh);
  const { group } = mesh;
  let character = characterOf(0);
  let clock = 0;
  let phase = 0;
  let beat = 0; // 走路時搖晃的進度。每格累加，速度改變時才不會跳到別的角度而抖動
  let moving = 0; // 0 為站著，1 為走路
  let pace = 0; // 平順後的速度
  let push = Math.PI; // 受力的方向，相對於身體
  let last = null; // 上一格的位置
  let state = null;
  let entered = Infinity; // 上一格的 stateTime，變小就是重新開始
  let from = null;
  let since = 0;
  let pose = null;

  function poseOf(zombie) {
    const t = zombie.stateTime;
    if (state === 'dying') return zombie.launched ? flying(t, body, character) : falling(t, body, character);
    if (HELD[state]) return HELD[state](t, clock, body, character);
    if (state === 'attack') return clawing(t, clock, body, character);
    if (state === 'stagger') return reeling(t, clock, body, character, push);
    return blendPose(standing(clock, body, character), walking(beat, body, character, phase, rushOf(pace)), moving);
  }

  return {
    group,
    get phase() {
      return phase;
    },

    // 開始演另一隻，不從上一隻的姿勢接續
    bind(zombie) {
      character = characterOf(zombie.seed);
      clock = beat = zombie.seed * 40;
      phase = zombie.seed;
      moving = pace = 0;
      state = from = pose = last = null;
      entered = Infinity;
    },

    // 被打中，heading 為受力的世界方向
    hit(heading) {
      push = wrap(heading - group.rotation.y);
    },

    // show 為 pose 時擺好姿勢；keep 只移動，沿用上一次的姿勢；hide 看不到，之後也不必接續。回傳姿勢是否換過
    update(zombie, dt, show = 'pose') {
      group.position.set(zombie.x, 0, zombie.z);
      // 凍住：姿勢完全不變
      if (zombie.state === 'held' && zombie.hold?.kind === 'freeze' && pose) {
        entered = zombie.stateTime;
        last = { x: zombie.x, z: zombie.z };
        return false;
      }
      clock += dt;
      since += dt;
      const { sin, cos } = Math;
      const ahead = last && dt > 0 ? ((zombie.x - last.x) * sin(zombie.heading) + (zombie.z - last.z) * cos(zombie.heading)) / dt : 0;
      last = { x: zombie.x, z: zombie.z };
      const speed = Math.max(0, Math.min(ahead, 1.2 * TOP));
      pace += (speed - pace) * (1 - Math.exp(-8 * dt));
      phase += (speed * dt) / lerp(...CYCLE, rushOf(pace));
      beat += dt * (1 + 0.6 * rushOf(pace));
      const goal = ahead > 0.3 ? 1 : 0;
      moving += Math.max(-dt / SETTLE, Math.min(dt / SETTLE, goal - moving));

      const kind = zombie.state === 'appear' ? 'idle' : zombie.state === 'held' ? (zombie.hold?.kind ?? 'idle') : zombie.state;
      if (kind !== state || (zombie.stateTime < entered && kind === 'stagger')) {
        from = pose;
        since = Math.min(zombie.stateTime, dt);
        state = kind;
      }
      entered = zombie.stateTime;
      group.rotation.y = zombie.heading;
      if (show === 'hide') {
        pose = from = null;
        return false;
      }
      if (show === 'keep' && pose && !from) return false;
      pose = poseOf(zombie);
      if (from && since < CHANGE) pose = blendPose(from, pose, ease(0, CHANGE, since));
      else from = null;
      pose.morphs = zombieMorphs({ state, stateTime: zombie.stateTime, clock, seed: zombie.seed });

      applyPose(mesh, pose);
      return true;
    },
  };
}
