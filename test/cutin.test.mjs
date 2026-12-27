import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIJI } from '../tools/convert.mjs';
import { CUTIN, createCutin, timingOf } from '../src/render/cutin.js';
import { faceAt, pluckBun, slotOf } from '../src/render/cutin-ayumu.js';
import { load } from './real-mesh.mjs';

test('步夢的動畫 2.5–3 秒，各段依分鏡的順序；其他人維持原本的長度', () => {
  const { shut, open, hand, row, pose, seconds } = timingOf('ayumu');
  assert.ok(seconds >= 2.5 && seconds <= 3, `${seconds}`);
  const order = [0, shut, open, hand, row, pose, seconds];
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  for (const { id } of NIJI) if (id !== 'ayumu') assert.equal(timingOf(id).seconds, CUTIN.seconds, id);
});

test('步夢的表情：平靜 → 閉眼吸氣 → 自信的微笑 → 伸手時微微張嘴，之後定住，不是大笑', () => {
  const { shut, open, hand, seconds } = timingOf('ayumu');
  const calm = faceAt(0.1);
  assert.ok(['blink', 'grin', 'angry', 'mouthA', 'mouthO'].every((key) => calm[key] === 0));
  const breath = faceAt((shut + open) / 2 + 0.05);
  assert.ok(breath.blink === 1 && breath.mouthO > 0.2 && breath.grin === 0);
  const smile = faceAt(open + 0.2);
  assert.ok(smile.blink === 0 && smile.angry > 0.5 && smile.grin > 0.5 && smile.mouthA === 0 && smile.mouthO === 0);
  const still = faceAt(hand + 0.2);
  assert.ok(still.grin > 0.5 && still.mouthA > 0.1 && still.mouthA <= 0.5);
  assert.deepEqual(faceAt(seconds), still);
});

test('五顆髮髻排成等高、左右對稱的一排，彼此分開，在頭的後上方', () => {
  const slots = Array.from({ length: 5 }, (_, i) => slotOf(i));
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(slots[i].x + slots[4 - i].x) < 1e-9);
    assert.equal(slots[i].y, slots[0].y);
    assert.ok(slots[i].y > 1.3 && slots[i].z < 0);
  }
  assert.ok(slots[4].x - slots[0].x > 1.2);
});

test('髮髻取自步夢自己的模型：髮髻、一圈辮子與垂下的兩束頭髮，不含其他頭髮', { skip: !load && '沒有角色檔' }, async () => {
  const { geometry, center } = pluckBun(await load('ayumu'));
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  assert.equal(geometry.index.count / 3, 684 + 15 * 180);
  assert.ok(center.x < -2 && max.x + center.x < -1.5 && min.x + center.x > -3.3);
  assert.ok(max.y - min.y > 3.5); // 含垂下的頭髮
});

test('手掌推到鏡頭前之後，一直佔畫面高度的四成以上（較窄的螢幕依比例）；手指張開；五顆髮髻都在黑邊以內', { skip: !load && '沒有角色檔' }, async () => {
  for (const [width, height] of [[1280, 720], [844, 390], [1024, 768]]) {
    const mesh = await load('ayumu');
    const cutin = createCutin({ domElement: { clientWidth: width, clientHeight: height } }, mesh, { id: 'ayumu', color: '#ed7d95' });
    const { hand, row, seconds } = cutin.timing;
    const group = (node) => node.isGroup && node.visible && node.children.length === 2 && node.children.every(({ isMesh }) => isMesh);
    const on = (at) => at.clone().project(cutin.camera);
    cutin.start();
    while (cutin.time < seconds - 0.05) {
      cutin.update(1 / 60);
      if (cutin.time < hand + 0.3) continue;
      if (Math.abs(cutin.time - row - 0.03) < 0.02) for (const bun of cutin.scene.children.filter(group)) assert.ok(bun.position.z < -0.2 && Math.abs(bun.position.x) < 0.3 && bun.position.y < 1.35); // 從頭後面出來
      const bones = {};
      cutin.scene.traverse((node) => node.isBone && (bones[node.name] = node));
      const where = (name) => on(bones[name].getWorldPosition(cutin.camera.position.clone()));
      const [wrist, tip] = [where('右手首'), where('右中指３先')];
      const long = Math.hypot((tip.x - wrist.x) * (width / height), tip.y - wrist.y) / 2;
      assert.ok(long > 0.4 * Math.min(1, width / height / 1.7), `${width}×${height} ${cutin.time.toFixed(2)} 秒：${long.toFixed(2)}`);
      assert.ok(where('右小指３先').x < tip.x - 0.1 && where('右親指２先').x > tip.x + 0.1);
      assert.ok(tip.x > -1 && tip.y < 0.77);
    }
    const buns = cutin.scene.children.filter(group);
    assert.equal(buns.length, 5);
    for (const bun of buns) {
      const at = on(bun.position);
      assert.ok(Math.abs(at.x) < 0.9 && at.y < 0.7, `${at.x.toFixed(2)} ${at.y.toFixed(2)}`);
    }
    cutin.dispose();
  }
});
