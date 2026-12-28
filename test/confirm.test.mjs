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
  assert.ok(all.every(({ grin }) => grin > 0), '嘴角要上揚');
  const { happy, mouthA, blink } = showMorphs(1, true);
  assert.ok(happy > 0.9 && mouthA > 0.4 && happy + blink <= 1);
});
