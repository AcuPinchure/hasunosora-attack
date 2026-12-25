// 方形場地與其中的圓柱障礙物。

export function createArena({ size, blocks }) {
  const half = size / 2;
  // 只限制在牆內
  const confine = (x, z, r) => {
    const limit = half - r;
    return { x: Math.max(-limit, Math.min(limit, x)), z: Math.max(-limit, Math.min(limit, z)) };
  };
  return {
    half,
    blocks,
    confine,

    // 把半徑 r 的圓推到不碰牆、不碰障礙物的最近位置。
    // 牆最後處理，所以障礙物離牆要留得下一個人，才不會互相推擠
    resolve(x, z, r) {
      for (const block of blocks) {
        const [dx, dz] = [x - block.x, z - block.z];
        const distance = Math.hypot(dx, dz);
        const least = block.r + r;
        if (distance >= least) continue;
        const [nx, nz] = distance > 1e-9 ? [dx / distance, dz / distance] : [0, 1];
        x = block.x + nx * least;
        z = block.z + nz * least;
      }
      return confine(x, z, r);
    },
  };
}
