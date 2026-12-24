import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAMERA } from '../src/config.js';
import { wrap } from '../src/math.js';
import { keysToWorld, pointerAim, projectToView, screenToWorld } from '../src/sim/iso.js';

const near = (a, b) => assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-9, `${JSON.stringify(a)} ≠ ${JSON.stringify(b)}`);
const H = Math.SQRT1_2;

test('W 往畫面正上方，D 往畫面右方，斜向沿著地磚', () => {
  near(keysToWorld(0, 1), { x: -H, z: -H });
  near(keysToWorld(1, 0), { x: H, z: -H });
  near(keysToWorld(1, 1), { x: 0, z: -1 });
  near(keysToWorld(0, 0), { x: 0, z: 0 });
});

const view = { width: 13, height: CAMERA.viewHeight, center: { x: 2, y: CAMERA.lookY, z: -1 } };

test('搖桿的方向和畫面上看到的方向一致', () => {
  for (let i = 0; i < 16; i++) {
    const angle = (i / 16) * Math.PI * 2;
    const { x, z } = screenToWorld(Math.cos(angle), Math.sin(angle));
    assert.ok(Math.abs(Math.hypot(x, z) - 1) < 1e-9);
    const from = projectToView({ x: 2, y: 0, z: -1 }, view);
    const to = projectToView({ x: 2 + x, y: 0, z: -1 + z }, view);
    const seen = Math.atan2((to.y - from.y) * view.height, (to.x - from.x) * view.width);
    assert.ok(Math.abs(wrap(seen - angle)) < 1e-9);
  }
  near(screenToWorld(0, 0), { x: 0, z: 0 });
});

test('準星在畫面上的位置還原成瞄準方向', () => {
  const player = { x: 1, z: 0.5 };
  for (let i = 0; i < 16; i++) {
    const heading = wrap((i / 16) * Math.PI * 2);
    const point = { x: player.x + 3 * Math.sin(heading), y: 0.55, z: player.z + 3 * Math.cos(heading) };
    const aim = pointerAim(projectToView(point, view), view, player, 0.55);
    assert.ok(Math.abs(wrap(aim - heading)) < 1e-6);
  }
});

test('準星太靠近角色時沒有方向', () => {
  const player = { x: 1, z: 0.5 };
  assert.equal(pointerAim(projectToView({ x: 1, y: 0.55, z: 0.5 }, view), view, player, 0.55), null);
  assert.equal(pointerAim(projectToView({ x: 1.3, y: 0.55, z: 0.5 }, view), view, player, 0.55), null);
  assert.notEqual(pointerAim(projectToView({ x: 1.4, y: 0.55, z: 0.5 }, view), view, player, 0.55), null);
});
