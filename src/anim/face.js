// 表情：由角色正在做的事決定，再加上自然的眨眼。
import { clamp01 } from '../math.js';
import { ease, hash } from './motion.js';

const SLOT = 4; // 每段時間眨一次，前後兩次相隔 2–6 秒
const HURT = 0.4;

function blinking(t, seed = 7) {
  const n = Math.floor(t / SLOT);
  const x = t - n * SLOT - 0.1 - hash(seed, n) * 1.9;
  return ease(0, 0.08, x) * (1 - ease(0.11, 0.24, x));
}

const FACE = {
  title: () => ({ smile: 0.5 }),
  spawn: (t) => ({ surprised: 0.4 * (1 - ease(0.2, 0.5, t)), mouthO: 0.25 * (1 - ease(0.2, 0.5, t)) }),
  cast: () => ({ pout: 0.2, mouthA: 0.35 }),
  active: (t, firing) => (firing ? { pout: 0.2 } : { smile: 0.4 }),
  down: (t) => ({ troubled: 0.8, mouthO: 0.4 * (1 - ease(0.8, 1.3, t)), blink: ease(0.4, 0.9, t) }),
  cheer: (t) => ({ happy: ease(0.05, 0.3, t), mouthA: 0.5 * ease(0.05, 0.3, t) }),
};

// 所有會閉眼的表情加起來不超過 1，眼皮才不會變形
export function faceMorphs({ state, stateTime, firing, hurtTime, clock }) {
  const morphs = FACE[state](stateTime, firing);
  if (state === 'active' && hurtTime < HURT) {
    const amount = 1 - ease(0.25, HURT, hurtTime);
    Object.assign(morphs, { troubled: 0.8 * amount, mouthO: 0.6 * amount, smile: 0, pout: 0 });
  }
  const shut = (morphs.blink ?? 0) + (morphs.happy ?? 0);
  const blink = state === 'cast' ? 0 : blinking(clock) * clamp01(1 - shut);
  morphs.blink = (morphs.blink ?? 0) + blink;
  if (morphs.smile) morphs.smile *= clamp01(1 - shut - blink); // 微笑會瞇眼，閉眼時要讓開
  return morphs;
}

// 選角色的展示台：微笑；done 為選定之後，笑瞇了眼
export function showMorphs(clock, done) {
  if (done) return { happy: 1, mouthA: 0.75, grin: 0.5, blink: 0 };
  const blink = blinking(clock);
  return { smile: 0.25 * (1 - blink), grin: 1, blink };
}

// 殭屍只有姿勢像殭屍，表情和平常一樣：放空、眨眼，攻擊張嘴，中彈驚訝，死亡閉眼
export function zombieMorphs({ state, stateTime: t, clock, seed }) {
  if (state === 'dying') return { blink: ease(0, 0.2, t), mouthO: 0.4 * (1 - ease(0.1, 0.4, t)) };
  if (state === 'stagger') return { surprised: 0.8, mouthO: 0.5 };
  if (state === 'sleep') return { blink: 1, mouthO: 0.2 };
  if (state === 'dizzy') return { hau: 1, mouthO: 0.4 };
  if (state === 'swirl') return { surprised: 1, mouthO: 0.8 };
  const open = state === 'attack' ? ease(0.1, 0.3, t) * (1 - ease(0.6, 0.85, t)) : 0;
  return { blink: blinking(clock, Math.floor(seed * 1e6)), mouthO: 0.15 * (1 - open), mouthA: 0.9 * open };
}
