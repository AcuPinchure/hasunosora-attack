// 玩家角色的狀態與移動。
import { MAX_FRAME, MAX_STEP, PLAYER } from '../config.js';

const TOUCHING = 0.02; // 空隙小於這個距離就算碰到

export const createPlayer = ({ x, z, heading }) => ({
  x, z,
  vx: 0, vz: 0,
  aim: heading,
  hp: PLAYER.hp,
  state: 'spawn', // spawn → active → down 或 cheer
  stateTime: 0,
  swing: null, // 近戰進行中的一擊：{ step, time, heading }
  cast: null, // 正在施放大招：{ id, time, seconds }
  haste: 1, // 速度的倍數
  safe: false, // 不會受傷
  ghost: false, // 不會被殭屍擋住
  air: 0, // 跳躍的進度 0..1，0 為在地上
});

// move 為單位向量或零。crowd 為殭屍，活著的會擋路：正面推著走比較慢，斜的會沿著邊滑開
export function movePlayer(player, move, dt, arena, crowd = []) {
  const speed = PLAYER.speed * player.haste;
  const want = { x: move.x * speed, z: move.z * speed };
  const [dx, dz] = [want.x - player.vx, want.z - player.vz];
  const gap = Math.hypot(dx, dz);
  const change = (speed / PLAYER.accelTime) * dt;
  const share = gap > change ? change / gap : 1;
  player.vx += dx * share;
  player.vz += dz * share;

  for (const { x, z, r, hp } of player.ghost ? [] : crowd) {
    const [ax, az] = [x - player.x, z - player.z];
    const distance = Math.hypot(ax, az);
    if (hp <= 0 || distance > PLAYER.radius + r + TOUCHING || distance < 1e-9) continue;
    const [nx, nz] = [ax / distance, az / distance];
    const most = Math.max(0, want.x * nx + want.z * nz) * PLAYER.shove;
    const extra = Math.max(0, player.vx * nx + player.vz * nz - most);
    player.vx -= nx * extra;
    player.vz -= nz * extra;
  }

  const to = { x: player.x + player.vx * dt, z: player.z + player.vz * dt };
  const at = arena.confine(to.x, to.z, PLAYER.radius);
  // 撞牆時去掉往牆裡的速度，只留下沿著牆的部分
  if (at.x !== to.x) player.vx = 0;
  if (at.z !== to.z) player.vz = 0;
  Object.assign(player, at);
}

// 把一格的時間切成規則可以安全計算的小步
export function splitFrame(dt) {
  if (!(dt > 0)) return [];
  const total = Math.min(dt, MAX_FRAME);
  const count = Math.ceil(total / MAX_STEP - 1e-9);
  return new Array(count).fill(total / count);
}
