// 玩家角色的狀態與移動。
import { MAX_FRAME, MAX_STEP, PLAYER } from '../config.js';

export const createPlayer = ({ x, z, heading }) => ({
  x, z,
  vx: 0, vz: 0,
  aim: heading,
  hp: PLAYER.hp,
  state: 'spawn', // spawn → active → down 或 cheer
  stateTime: 0,
  swing: null, // 近戰進行中的一擊：{ step, time, heading }
});

// move 為單位向量或零
export function movePlayer(player, move, dt, arena) {
  const [dx, dz] = [move.x * PLAYER.speed - player.vx, move.z * PLAYER.speed - player.vz];
  const gap = Math.hypot(dx, dz);
  const change = (PLAYER.speed / PLAYER.accelTime) * dt;
  const share = gap > change ? change / gap : 1;
  player.vx += dx * share;
  player.vz += dz * share;

  const to = { x: player.x + player.vx * dt, z: player.z + player.vz * dt };
  const at = arena.resolve(to.x, to.z, PLAYER.radius);
  // 被推開時，去掉往障礙物裡面的速度，只留下沿著邊緣的部分
  const [px, pz] = [at.x - to.x, at.z - to.z];
  const pushed = Math.hypot(px, pz);
  if (pushed > 1e-12) {
    const into = Math.min(0, (player.vx * px + player.vz * pz) / pushed);
    player.vx -= (into * px) / pushed;
    player.vz -= (into * pz) / pushed;
  }
  player.x = at.x;
  player.z = at.z;
}

// 把一格的時間切成規則可以安全計算的小步
export function splitFrame(dt) {
  if (!(dt > 0)) return [];
  const total = Math.min(dt, MAX_FRAME);
  const count = Math.ceil(total / MAX_STEP - 1e-9);
  return new Array(count).fill(total / count);
}
