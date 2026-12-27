import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIJI } from '../tools/convert.mjs';
import { CUTIN, createCutin, timingOf } from '../src/render/cutin.js';
import { faceAt, pluckBun, slotOf } from '../src/render/cutin-ayumu.js';
import { load } from './real-mesh.mjs';

test('步夢的動畫 2.5–3 秒，各段依分鏡的順序；其他人維持原本的長度', () => {
  const { shut, open, copy, row, pose, seconds } = timingOf('ayumu');
  assert.ok(seconds >= 2.5 && seconds <= 3, `${seconds}`);
  const order = [0, shut, open, copy, row, pose, seconds];
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  for (const { id } of NIJI) if (id !== 'ayumu') assert.equal(timingOf(id).seconds, CUTIN.seconds, id);
});

test('步夢的表情：微笑 → 閉眼 → 睜眼、怒眉、張嘴', () => {
  const { shut, open, seconds } = timingOf('ayumu');
  const calm = faceAt(0.1);
  assert.ok(calm.blink === 0 && calm.smile > 0 && calm.angry === 0 && calm.mouthA === 0);
  const closed = faceAt((shut + open) / 2);
  assert.ok(closed.blink === 1 && closed.smile === 0 && closed.mouthA === 0);
  for (const t of [open + 0.15, seconds]) {
    const shout = faceAt(t);
    assert.ok(shout.blink === 0 && shout.angry === 1 && shout.mouthA > 0.8, `${t}`);
  }
});

test('五顆髮髻排成左右對稱的一排，比頭還寬，而且在頭頂上方', () => {
  const slots = Array.from({ length: 5 }, (_, i) => slotOf(i));
  for (let i = 0; i < 5; i++) {
    assert.ok(Math.abs(slots[i].x + slots[4 - i].x) < 1e-9);
    assert.ok(slots[i].y > 1.3);
  }
  assert.ok(slots[4].x - slots[0].x > 0.6);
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
    const { open, seconds } = cutin.timing;
    const on = (at) => at.clone().project(cutin.camera);
    cutin.start();
    while (cutin.time < seconds - 0.05) {
      cutin.update(1 / 60);
      if (cutin.time < open + 0.3) continue;
      const bones = {};
      cutin.scene.traverse((node) => node.isBone && (bones[node.name] = node));
      const where = (name) => on(bones[name].getWorldPosition(cutin.camera.position.clone()));
      const [wrist, tip] = [where('右手首'), where('右中指３先')];
      const long = Math.hypot((tip.x - wrist.x) * (width / height), tip.y - wrist.y) / 2;
      assert.ok(long > 0.4 * Math.min(1, width / height / 1.7), `${width}×${height} ${cutin.time.toFixed(2)} 秒：${long.toFixed(2)}`);
      assert.ok(where('右小指３先').x < tip.x - 0.1 && where('右親指２先').x > tip.x + 0.1);
      assert.ok(tip.x > -1 && tip.y < 0.77);
    }
    const buns = cutin.scene.children.filter((node) => node.isGroup && node.visible && node.children.length === 2 && node.children.every(({ isMesh }) => isMesh));
    assert.equal(buns.length, 5);
    for (const bun of buns) {
      const at = on(bun.position);
      assert.ok(Math.abs(at.x) < 0.9 && at.y < 0.7, `${at.x.toFixed(2)} ${at.y.toFixed(2)}`);
    }
    cutin.dispose();
  }
});
