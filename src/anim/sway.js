// 頭髮與裙子的擺動：身體移動或轉身時，末端慢一拍跟上，停下後輕輕晃幾下。
// 每一束是一個阻尼彈簧，被拉往與移動相反的方向。
// 結果寫進 strand.swing，下一次 applyPose 時生效。
import { clamp, wrap } from '../math.js';
import { rigOf } from './pose.js';

const HAIR = { gain: 0.24, limit: 0.32, inward: 0.03 }; // 整束頭髮的末端；gain 為每 1 world unit／秒偏多少
const BANGS = { gain: 0.05, limit: 0.06, inward: 0.01 }; // 瀏海與短髮
const SKIRT = { gain: 0.07, limit: 0.07 };
const STIFFNESS = 90; // 約每秒 1.5 下
const DAMPING = 6.5;
const STEP = 1 / 60; // 每次最多計算這麼久，切得夠細才穩定
const MAX_DT = 1;
const JUMP = 12; // 比這更快（world unit／秒）就是瞬間移動，不算在內。全速跑是 3
const SPIN = 6; // 轉身的影響最多算到這麼快（rad／秒），瞄準甩動時頭髮才不會亂飛

export function createSway(mesh) {
  const { hair, skirt } = rigOf(mesh);
  const scale = mesh.group.scale.x;
  const springs = [
    ...hair.strands.map((strand, i) => hairSpring(strand, i, scale)),
    ...skirt.strands.map((strand) => skirtSpring(strand, scale)),
  ];
  let last = null; // 上一次的位置、方向與頭的位置

  // (vx, vz) 為身體、(headX, headZ) 為頭相對於身體的速度，以角色的左右與前後表示
  function step(dt, vx, vz, spin, headX, headZ) {
    for (const spring of springs) {
      const { x, z, gain, stiffness, onHead } = spring;
      // 轉身時離中心越遠移動越快
      const targetX = -gain * (vx + (onHead ? headX : 0) + spin * z);
      const targetZ = -gain * (vz + (onHead ? headZ : 0) - spin * x);
      spring.speedX += ((targetX - spring.atX) * stiffness - spring.speedX * DAMPING) * dt;
      spring.speedZ += ((targetZ - spring.atZ) * stiffness - spring.speedZ * DAMPING) * dt;
      spring.atX += spring.speedX * dt;
      spring.atZ += spring.speedZ * dt;
    }
  }

  return {
    // 身體被直接換到別處，下一次 update 不把這段距離當成移動
    moved() {
      last = null;
    },

    // 在 applyPose 之後呼叫。group 為角色目前的位置與方向，頭的位置取自剛套用的姿勢
    update(dt, group) {
      if (!(dt > 0)) return;
      const { x, z } = group.position;
      const heading = group.rotation.y;
      const now = { x, z, heading, headX: hair.head.x * scale, headZ: hair.head.z * scale };
      const from = last ?? now;
      last = now;

      let vx = 0;
      let vz = 0;
      const [dx, dz] = [(x - from.x) / dt, (z - from.z) / dt];
      let spin = 0;
      if (Math.hypot(dx, dz) < JUMP) {
        spin = clamp(wrap(heading - from.heading) / dt, SPIN);
        vx = dx * Math.cos(heading) - dz * Math.sin(heading);
        vz = dx * Math.sin(heading) + dz * Math.cos(heading);
      }
      const nod = (axis) => clamp((now[axis] - from[axis]) / dt, 1);

      const [headVx, headVz] = [nod('headX'), nod('headZ')];
      // 平均分成幾次，擺動的快慢才不會隨畫面更新率改變
      const time = Math.min(dt, MAX_DT);
      const steps = Math.ceil(time / STEP - 1e-6);
      for (let i = 0; i < steps; i++) step(time / steps, vx, vz, spin, headVx, headVz);
      for (const spring of springs) release(spring);
    },
  };
}

function hairSpring(strand, index, scale) {
  let chain = 1; // 這一束由幾根骨頭接成，擺動平均分給每一根
  let depth = 0;
  for (let at = strand; at.parent; at = at.parent) depth++;
  for (let at = strand.bone; at.children.length > 0; at = at.children[0]) chain++;
  let root = strand;
  while (root.parent) root = root.parent;
  const kind = root.hangs ? HAIR : BANGS;
  const share = 1 / (chain + depth);
  return {
    ...springAt(strand, root.bone.position, scale),
    onHead: true,
    tangential: false,
    gain: kind.gain * share,
    limit: kind.limit * share,
    inward: kind.inward * share,
    // 越靠近末端越慢，每束也略有不同，才不會整齊劃一
    stiffness: STIFFNESS * (1 - 0.12 * depth) * (1 + 0.12 * Math.sin(index * 2.4)),
  };
}

function skirtSpring(strand, scale) {
  return { ...springAt(strand, strand.bone.position, scale), onHead: false, tangential: true, stiffness: STIFFNESS, ...SKIRT };
}

function springAt(strand, position, scale) {
  const distance = Math.hypot(position.x, position.z) || 1;
  return {
    strand,
    x: position.x * scale,
    z: position.z * scale,
    outX: position.x / distance,
    outZ: position.z / distance,
    atX: 0,
    atZ: 0,
    speedX: 0,
    speedZ: 0,
  };
}

// 把彈簧的位置限制在合理範圍後寫入 strand。
// 頭髮不往身體裡擺；裙子只往左右偏，不往外掀，也不貼進大腿。
function release({ strand, atX, atZ, outX, outZ, tangential, limit, inward }) {
  const out = atX * outX + atZ * outZ;
  const along = atX * -outZ + atZ * outX;
  const keptOut = tangential ? 0 : Math.max(-inward, Math.min(limit, out));
  const keptAlong = clamp(along, limit);
  const x = keptOut * outX - keptAlong * outZ;
  const z = keptOut * outZ + keptAlong * outX;
  if (Math.abs(x) + Math.abs(z) < 1e-5) strand.swing.set(0, 0);
  else strand.swing.set(x, z);
}
