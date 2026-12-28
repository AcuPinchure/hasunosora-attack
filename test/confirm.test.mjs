import { test } from 'node:test';
import assert from 'node:assert/strict';
import { showMorphs } from '../src/anim/face.js';
import { createConfirm } from '../src/render/confirm.js';

test('選定：0.5 秒轉一圈，再停 0.5 秒，完成只回報一次', () => {
  const confirm = createConfirm();
  assert.equal(confirm.update(5), false, '還沒開始');
  confirm.start();
  assert.deepEqual([confirm.active, confirm.angle], [true, 0]);
  assert.equal(confirm.update(0.25), false);
  assert.ok(Math.abs(confirm.angle - Math.PI) < 1e-6);
  assert.equal(confirm.update(0.25), false);
  assert.ok(Math.abs(confirm.angle - 2 * Math.PI) < 1e-6);
  assert.equal(confirm.update(0.49), false);
  assert.equal(confirm.active, true);
  assert.equal(confirm.update(0.02), true);
  assert.equal(confirm.active, false);
  assert.equal(confirm.update(1), false);
});

test('出發：轉完立刻淡出 1 秒、全黑 0.5 秒才完成；取消就不黑', () => {
  const confirm = createConfirm({ hold: 0, fade: 1, dark: 0.5 });
  confirm.start();
  confirm.update(0.5);
  assert.equal(confirm.shade, 0);
  confirm.update(0.5);
  assert.ok(Math.abs(confirm.shade - 0.5) < 1e-6);
  confirm.update(0.5);
  assert.equal(confirm.shade, 1);
  assert.equal(confirm.update(0.48), false);
  assert.equal(confirm.shade, 1);
  assert.equal(confirm.update(0.03), true);
  assert.equal(confirm.shade, 0);
  confirm.start();
  confirm.update(1.6);
  confirm.reset();
  assert.equal(confirm.shade, 0);
});

test('選定：一格很長也只完成一次；reset 就取消', () => {
  const confirm = createConfirm();
  confirm.start();
  assert.equal(confirm.update(3), true);
  assert.equal(confirm.update(3), false);
  confirm.start();
  confirm.update(0.3);
  confirm.reset();
  assert.deepEqual([confirm.active, confirm.angle, confirm.update(3)], [false, 0, false]);
});

test('選角色的表情：平常睜著眼、閉著嘴並會眨眼，選定後笑開', () => {
  const all = Array.from({ length: 800 }, (_, i) => showMorphs(i / 100, false));
  assert.ok(all.every(({ smile, blink, happy = 0, mouthA = 0 }) => smile + blink <= 1 + 1e-9 && !happy && !mouthA));
  assert.ok(all.some(({ blink }) => blink > 0.9) && all.filter(({ blink }) => blink === 0).length > 600);
  assert.ok(all.every(({ grin = 0 }) => !grin), '嘴角不上揚');
  const { happy, mouthA, blink } = showMorphs(1, true);
  assert.ok(happy > 0.9 && mouthA > 0.4 && happy + blink <= 1);
});

test('璃奈選定後也不笑，和平常一樣', () => {
  for (const clock of [0, 1, 2.5]) assert.deepEqual(showMorphs(clock, true, 'rina'), showMorphs(clock, false, 'rina'));
  assert.ok(showMorphs(1, true, 'ayumu').happy > 0.9);
});
