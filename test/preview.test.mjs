import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { COLORS, WEAPON_IDS } from '../src/config.js';
import { createOrbitInput, createPreview } from '../src/render/preview.js';
import { createSet } from '../src/render/set.js';

const FRAME = 1 / 60;
const make = (width = 1280, height = 720) => {
  const set = createSet({ domElement: { clientWidth: width, clientHeight: height }, render() {} });
  set.go('weapons');
  const preview = createPreview(set);
  Object.assign(preview, { camera: set.camera, render: () => set.render(preview.scale) });
  preview.show('pistol', COLORS.ayumu);
  preview.render();
  return preview;
};
const run = (preview, seconds) => { for (let t = 0; t < seconds; t += FRAME) preview.update(FRAME); };
const facing = (preview) => preview.pivot.quaternion.clone();

test('拖曳可以轉到任何角度，包含正上方與底部', () => {
  const preview = make();
  const muzzle = () => new THREE.Vector3(0, 0, 1).applyQuaternion(preview.pivot.quaternion);
  const seen = { up: 0, down: 0 };
  preview.rotate(-125, 0); // 先把槍口轉向鏡頭
  for (let i = 0; i < 60; i++) {
    preview.rotate(0, 25);
    seen.up = Math.max(seen.up, muzzle().y);
    seen.down = Math.min(seen.down, muzzle().y);
  }
  assert.ok(seen.up > 0.8 && seen.down < -0.8, JSON.stringify(seen));
  assert.ok(Math.abs(preview.pivot.quaternion.length() - 1) < 1e-6);
});

test('沒有操作時慢慢自轉；拖曳後先停 2 秒，再由目前的角度繼續，不跳回', () => {
  const preview = make();
  const start = facing(preview);
  run(preview, 1);
  assert.ok(facing(preview).angleTo(start) > 0.1);
  preview.rotate(200, 80);
  const left = facing(preview);
  run(preview, 1.8);
  assert.ok(facing(preview).angleTo(left) < 1e-6);
  run(preview, 0.3);
  let last = facing(preview);
  assert.ok(last.angleTo(left) < 0.2);
  for (let i = 0; i < 60; i++) {
    preview.update(FRAME);
    assert.ok(facing(preview).angleTo(last) < 0.03);
    last = facing(preview);
  }
  assert.ok(last.angleTo(left) > 0.1);
});

for (const [width, height] of [[1280, 720], [667, 375], [1024, 768]])
  test(`${width}×${height}：任何角度都看得到完整的武器，放到最大也不穿過鏡頭`, () => {
    const preview = make(width, height);
    const point = new THREE.Vector3();
    for (const id of WEAPON_IDS) {
      preview.show(id, COLORS.ayumu);
      for (let i = 0; i < 24; i++) {
        preview.rotate(61, 37);
        for (const [factor, inside] of [[1e-3, true], [1e3, false]]) {
          preview.zoom(factor);
          preview.update(0);
          preview.render();
          preview.pivot.updateMatrixWorld(true);
          preview.pivot.traverse((node) => {
            if (!node.isMesh || !node.visible) return;
            const { position } = node.geometry.attributes;
            for (let n = 0; n < position.count; n += 7) {
              point.fromBufferAttribute(position, n).applyMatrix4(node.matrixWorld);
              assert.ok(point.clone().applyMatrix4(preview.camera.matrixWorldInverse).z < -preview.camera.near, `${id} 穿過鏡頭`);
              point.project(preview.camera);
              if (inside) assert.ok(Math.abs(point.x) <= 1 && Math.abs(point.y) <= 1, `${id} 超出畫面`);
            }
          });
        }
      }
    }
  });

test('換武器時只剩新的武器，角度與大小回到預設', () => {
  const preview = make();
  const [fresh, normal] = [facing(preview), preview.scale];
  preview.rotate(300, 100);
  preview.zoom(2);
  preview.show('bat', COLORS.emma);
  assert.equal(preview.pivot.children.length, 1);
  assert.equal(preview.scale, normal);
  assert.ok(facing(preview).angleTo(fresh) < 1e-6);
  preview.rotate(300, 100);
  const turned = facing(preview);
  preview.show('bat', COLORS.ayumu); // 只換顏色，角度不變
  assert.ok(facing(preview).angleTo(turned) < 1e-6);
});

// ---- 操作 ----

function orbit() {
  const element = new EventTarget();
  const calls = [];
  const fake = { rotate: (dx, dy) => calls.push(['rotate', dx, dy]), zoom: (factor) => calls.push(['zoom', factor]) };
  const input = createOrbitInput(element, fake);
  input.enabled = true;
  const send = (type, pointerId, clientX, clientY, more) => {
    const event = Object.assign(new Event(type, { cancelable: true }), { pointerId, clientX, clientY, ...more });
    element.dispatchEvent(event);
    return event;
  };
  return { input, calls, send };
}

test('一指拖曳為旋轉，沒按住時移動沒有作用', () => {
  const { calls, send } = orbit();
  send('pointermove', 1, 50, 50);
  send('pointerdown', 1, 100, 100);
  send('pointermove', 1, 110, 95);
  send('pointerup', 1, 110, 95);
  send('pointermove', 1, 200, 200);
  assert.deepEqual(calls, [['rotate', 10, -5]]);
});

test('雙指縮放；放開其中一指時不跳動，剩下的一指接著旋轉', () => {
  const { calls, send } = orbit();
  send('pointerdown', 1, 100, 100);
  send('pointerdown', 2, 200, 100);
  send('pointermove', 2, 300, 100);
  assert.deepEqual(calls.splice(0), [['rotate', 50, 0], ['zoom', 2]]);
  send('pointerup', 2, 300, 100);
  assert.deepEqual(calls, []);
  send('pointermove', 1, 103, 100);
  assert.deepEqual(calls, [['rotate', 3, 0]]);
});

test('停用後手指全部放開；滾輪縮放並阻止網頁縮放', () => {
  const { input, calls, send } = orbit();
  const wheel = send('wheel', 0, 0, 0, { deltaY: -100 });
  assert.ok(wheel.defaultPrevented && calls[0][0] === 'zoom' && calls.shift()[1] > 1);
  send('pointerdown', 1, 0, 0);
  input.enabled = false;
  send('pointermove', 1, 50, 0);
  assert.equal(send('wheel', 0, 0, 0, { deltaY: 9 }).defaultPrevented, false);
  input.enabled = true;
  send('pointermove', 1, 90, 0);
  assert.deepEqual(calls, []);
});

test('雙槍展示兩把，其他武器一把；兩把都換色，轉到任何角度都看得完整', () => {
  const preview = make();
  // 展示中的槍身（不含閃光）
  const bodies = () => {
    const found = [];
    preview.pivot.updateMatrixWorld(true);
    preview.pivot.traverse((part) => part.isMesh && part.castShadow && found.push(part));
    return found;
  };
  const guns = () => new Set(bodies().map(({ parent }) => parent));
  assert.equal(guns().size, 2);
  const [one, two] = [...guns()].map((group) => new THREE.Box3().setFromObject(group).getCenter(new THREE.Vector3()));
  assert.ok(one.distanceTo(two) > 0.3);
  const far = Math.max(...bodies().flatMap((part) => {
    const { position } = part.geometry.attributes;
    return Array.from({ length: position.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(position, i).applyMatrix4(part.matrixWorld).sub(preview.pivot.position).length());
  }));
  assert.ok(far <= 1.001, `離中心 ${far}`);

  const before = bodies().map(({ geometry }) => geometry);
  preview.show('pistol', COLORS.setsuna);
  assert.ok(bodies().every(({ geometry }, i) => geometry !== before[i]));
  preview.show('rifle', COLORS.ayumu);
  assert.equal(guns().size, 1);
  preview.show('pistol', COLORS.ayumu);
  assert.equal(guns().size, 2);
});

test('選定武器：轉一圈回到原本的角度，之後立刻淡出到全黑才完成', () => {
  const preview = make();
  preview.show('rifle', COLORS.ayumu);
  preview.rotate(40, 25);
  const before = preview.pivot.quaternion.clone();
  preview.confirm();
  let turned = 0;
  let done = 0;
  for (let i = 0; i < 2 * 60 - 1; i++) {
    done += preview.update(1 / 60);
    turned = Math.max(turned, preview.pivot.quaternion.angleTo(before));
  }
  assert.equal(done, 0);
  assert.ok(turned > 3, `${turned}`);
  assert.ok(preview.pivot.quaternion.angleTo(before) < 1e-3);
  assert.equal(preview.shade, 1);
  assert.equal(preview.update(1 / 30), true);
  assert.equal(preview.shade, 0);
});

test('舞台：太窄時整個縮小，空位偏一邊時主角移到空位的中間', () => {
  const at = (room, width = 1280) => {
    const set = createSet({ domElement: { clientWidth: width, clientHeight: 720 }, render() {} }, { room: () => room });
    set.go('characters');
    set.render();
    const point = (x) => (new THREE.Vector3(x, 0.8, 0).project(set.camera).x + 1) / 2;
    return [point(0), point(0.98) - point(-0.98)];
  };
  for (const room of [{ left: 0, right: 1 }, { left: 0.2, right: 0.7 }, { left: 0.4, right: 0.6 }]) {
    const [middle, wide] = at(room);
    assert.ok(Math.abs(middle - (room.left + room.right) / 2) < 0.01, `${middle}`);
    assert.ok(wide <= room.right - room.left + 0.01, `${wide}`);
  }
});
