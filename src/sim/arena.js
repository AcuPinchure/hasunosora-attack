// 方形場地。

export function createArena({ size }) {
  const half = size / 2;
  return {
    half,
    // 把半徑 r 的圓限制在牆內
    confine(x, z, r) {
      const limit = half - r;
      return { x: Math.max(-limit, Math.min(limit, x)), z: Math.max(-limit, Math.min(limit, z)) };
    },
  };
}
