// 試煉的難度：打倒的數量 → 第幾階、殭屍多快、多久出現一隻、同時最多幾隻。
import { PLAYER, TRIAL, WAVE, ZOMBIE } from '../config.js';
import { lerp } from '../math.js';

export const LAST_STAGE = TRIAL.steps + 1;

export function stageOf(done) {
  const stage = Math.min(LAST_STAGE, Math.floor(done / TRIAL.kills) + 1);
  const share = (stage - 1) / TRIAL.steps;
  const crowd = lerp(1, TRIAL.crowd, share);
  return { stage, speed: lerp(ZOMBIE.speed, PLAYER.speed * TRIAL.speed, share), every: WAVE.every / crowd, most: Math.round(WAVE.most * crowd) };
}
