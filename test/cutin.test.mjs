import { test } from 'node:test';
import assert from 'node:assert/strict';
import { NIJI } from '../tools/convert.mjs';
import { CUTIN, createCutin, timingOf } from '../src/render/cutin.js';
import { faceAt as aiFace, handsAt, heartAt, smallAt, tipAt } from '../src/render/cutin-ai.js';
import { faceAt, pluckBun, slotOf } from '../src/render/cutin-ayumu.js';
import { GAZE } from '../src/render/cutin-gaze.js';
import { faceAt as kasumiFace, propAt } from '../src/render/cutin-kasumi.js';
import { FACE, gearAt, smokeAt } from '../src/render/cutin-rina.js';
import { faceAt as setsunaFace } from '../src/render/cutin-setsuna.js';
import { faceAt as shizukuFace, waveAt, yawAt } from '../src/render/cutin-shizuku.js';
import { load } from './real-mesh.mjs';

test('步夢、雪菜、愛、霞、雫與璃奈的動畫 2.5–3 秒，各段依分鏡的順序；其他人維持原本的長度', () => {
  const { shut, open, row, pose, seconds } = timingOf('ayumu');
  assert.ok(seconds >= 2.5 && seconds <= 3, `${seconds}`);
  const order = [0, shut, open, row, pose, seconds];
  assert.deepEqual(order, order.toSorted((a, b) => a - b));
  const fire = timingOf('setsuna');
  const beats = [0, fire.open, fire.push, fire.sweep, fire.pose, fire.seconds];
  assert.deepEqual(beats, beats.toSorted((a, b) => a - b));
  assert.ok(fire.seconds >= 2.5 && fire.seconds <= 3);
  const water = timingOf('shizuku');
  assert.deepEqual([water.reach, water.open, water.back, water.spread, water.pose, water.seconds], [0.75, 1.25, 1.42, 1.95, 2.25, 3]); // 使用者確認過的分鏡
  const sweet = timingOf('kasumi');
  assert.deepEqual([sweet.raise, sweet.open, sweet.pop, sweet.grow, sweet.lift, sweet.pose, sweet.seconds], [0.45, 0.85, 1.2, 1.55, 2, 2.3, 3]); // 使用者確認過的分鏡
  const love = timingOf('ai');
  assert.deepEqual([love.open, love.half, love.done, love.love, love.send, love.pose, love.gone, love.seconds], [0.3, 1, 1.35, 1.7, 1.82, 2.3, 2.45, 3]); // 使用者確認過的分鏡
  const robot = timingOf('rina');
  assert.deepEqual([robot.open, robot.raise, robot.chest, robot.skirt, robot.sleeves, robot.legs, robot.guns, robot.angry, robot.aim, robot.spin, robot.pose, robot.seconds], [0.38, 0.32, 0.56, 0.82, 1.08, 1.34, 1.7, 1.84, 2.1, 2.26, 2.34, 3]); // 先舉手，再彈出板子與胸甲；每一段裝甲都看得清楚
  for (const { id } of NIJI) if (!['ayumu', 'setsuna', 'ai', 'kasumi', 'shizuku', 'rina'].includes(id)) assert.equal(timingOf(id).seconds, CUTIN.seconds, id);
});

test('步夢的表情：平靜 → 閉眼吸氣 → 自信的微笑，嘴巴閉著，維持到最後', () => {
  const { shut, open, seconds } = timingOf('ayumu');
  const calm = faceAt(0.1);
  assert.ok(['blink', 'grin', 'angry', 'mouthO'].every((key) => calm[key] === 0));
  const breath = faceAt((shut + open) / 2 + 0.05);
  assert.ok(breath.blink === 1 && breath.mouthO > 0.2 && breath.grin === 0);
  const smile = faceAt(open + 0.2);
  assert.ok(smile.blink === 0 && smile.angry > 0.5 && smile.grin > 0.5 && !smile.mouthA && smile.mouthO === 0);
  for (let t = open + 0.2; t <= seconds; t += 0.05) assert.deepEqual(faceAt(t), smile, `${t}`);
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

test('手掌伸出去之後一直在黑邊以內；手臂維持原本的大小，手指張開；五顆髮髻都在黑邊以內', { skip: !load && '沒有角色檔' }, async () => {
  for (const [width, height] of [[1280, 720], [844, 390], [1024, 768]]) {
    const mesh = await load('ayumu');
    const cutin = createCutin({ domElement: { clientWidth: width, clientHeight: height } }, mesh, { id: 'ayumu', color: '#ed7d95' });
    const { open, row, seconds } = cutin.timing;
    const group = (node) => node.isGroup && node.visible && node.children.length === 2 && node.children.every(({ isMesh }) => isMesh);
    const on = (at) => at.clone().project(cutin.camera);
    cutin.start();
    while (cutin.time < seconds - 0.05) {
      cutin.update(1 / 60);
      if (cutin.time < open + 0.3) continue;
      if (Math.abs(cutin.time - row - 0.03) < 0.02) for (const bun of cutin.scene.children.filter(group)) assert.ok(bun.position.z < -0.2 && Math.abs(bun.position.x) < 0.3 && bun.position.y < 1.35); // 從頭後面出來
      const bones = {};
      cutin.scene.traverse((node) => node.isBone && (bones[node.name] = node));
      const where = (name) => on(bones[name].getWorldPosition(cutin.camera.position.clone()));
      const [wrist, tip] = [where('右手首'), where('右中指３先')];
      assert.ok(wrist.y > -0.77 && tip.y < 0.77 && tip.x > -1, `${width}×${height} ${cutin.time.toFixed(2)} 秒：${wrist.y.toFixed(2)}`);
      assert.deepEqual(bones.右腕.scale.toArray(), [1, 1, 1]);
      assert.ok(where('右小指３先').x < tip.x - 0.03 && where('右親指２先').x > tip.x + 0.05);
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

// 逐格播放，each(cutin, on) 的 on(骨頭名稱) 為它在畫面上的位置（-1..1）
async function playThrough(id, [width, height], each) {
  const cutin = createCutin({ domElement: { clientWidth: width, clientHeight: height } }, await load(id), { id, color: '#e94c53' });
  cutin.start();
  while (cutin.time < cutin.timing.seconds - 0.03) {
    cutin.update(1 / 60);
    each(cutin, (name) => {
      let bone;
      cutin.scene.traverse((node) => node.isBone && node.name === name && (bone = node));
      return bone.getWorldPosition(cutin.camera.position.clone()).project(cutin.camera);
    });
  }
  cutin.dispose();
}

test('有分鏡的動畫裡沒有圓圈與三角形，只有角色自己的圖案', { skip: !load && '沒有角色檔' }, async () => {
  for (const id of ['ayumu', 'setsuna', 'ai', 'kasumi', 'shizuku', 'rina']) {
    let seen = 0;
    await playThrough(id, [1280, 720], (cutin) => cutin.scene.traverse((node) => {
      if (!node.visible || !node.isMesh) return;
      if (node.name !== '槍管的殘影') assert.notEqual(node.geometry.type, 'RingGeometry');
      if (node.isInstancedMesh) {
        assert.notEqual(node.geometry.attributes.position.count, 6, '三角形');
        seen++;
      }
    }));
    assert.ok(seen > 0);
  }
});

test('雪菜：舉手在臉的左上方，揮到右邊，再揮回左邊；火浪最後橫過畫面下方', { skip: !load && '沒有角色檔' }, async () => {
  for (const size of [[1280, 720], [844, 390], [1024, 768]]) {
    const { open, push, sweep, seconds } = timingOf('setsuna');
    const seen = {};
    await playThrough('setsuna', size, (cutin, on) => {
      for (const [name, at] of Object.entries({ up: push - 0.05, right: sweep - 0.05, left: sweep + 0.62, end: seconds - 0.05 }))
        if (!seen[name] && cutin.time >= at) {
          const waves = [];
          cutin.scene.traverse((node) => node.material?.uniforms?.drawn && node.visible && waves.push(node));
          seen[name] = { hand: on('右中指１'), head: on('頭'), waves: waves.map((node) => node.position.distanceTo(cutin.camera.position)) };
        }
    });
    assert.ok(open < push);
    const { up, right, left, end } = seen;
    assert.ok(up.hand.x < up.head.x - 0.2 && up.hand.y > up.head.y + 0.12 && up.hand.y < 0.77);
    assert.ok(right.hand.x > right.head.x + 0.12 && right.hand.x < 0.9);
    assert.ok(left.hand.x < left.head.x - 0.3 && left.hand.x > -0.95);
    assert.deepEqual([up.waves.length, right.waves.length, end.waves.length], [0, 0, 3]);
    assert.ok(Math.max(...end.waves) < Math.min(...left.waves) * 0.65); // 越來越靠近鏡頭
  }
});

test('雪菜：眼睛全程轉向鏡頭，瞳孔不跑出眼眶', { skip: !load && '沒有角色檔' }, async () => {
  let side = 0;
  await playThrough('setsuna', [1280, 720], (cutin) => {
    let eye;
    cutin.scene.traverse((node) => node.isBone && node.name === '左目' && (eye = node));
    const to = eye.parent.worldToLocal(cutin.camera.position.clone()).sub(eye.position);
    const wanted = Math.atan2(to.x, to.z); // 鏡頭在臉的哪一邊
    const { sweep } = cutin.timing;
    if (cutin.time > sweep && cutin.time < sweep + 0.6 && Math.abs(wanted) > 0.85) return; // 轉圈時背對鏡頭的那一段
    side = Math.max(side, Math.abs(wanted));
    assert.ok(Math.abs(eye.rotation.y) <= GAZE.most);
    assert.ok(Math.abs(eye.rotation.y - wanted * GAZE.share) < 0.05, `${cutin.time.toFixed(2)}：${eye.rotation.y.toFixed(2)} / ${wanted.toFixed(2)}`);
  });
  assert.ok(side < 0.85, `${side.toFixed(2)}`); // 臉不能轉到看不見鏡頭
});

test('雪菜：揮回來時火浪同時開始逼近，揮完之後還在繼續；結尾頭不晃', { skip: !load && '沒有角色檔' }, async () => {
  const { sweep, seconds } = timingOf('setsuna');
  const near = [];
  const heads = [];
  await playThrough('setsuna', [1280, 720], (cutin, on) => {
    let wave;
    cutin.scene.traverse((node) => (wave ??= node.material?.uniforms?.drawn && node.visible ? node : undefined));
    if (wave) near.push([cutin.time, wave.position.distanceTo(cutin.camera.position)]);
    if (cutin.time > sweep + 0.68) heads.push(on('頭'));
  });
  assert.ok(near[0][0] - sweep < 0.04);
  for (let i = 1; i < near.length; i++) assert.ok(near[i][1] <= near[i - 1][1] + 1e-6);
  const at = (time) => near.find(([t]) => t >= time)[1];
  assert.ok(at(sweep + 0.3) < near[0][1] - 0.02 && at(seconds - 0.4) < at(sweep + 0.5) - 0.1);
  for (let i = 1; i < heads.length; i++) assert.ok(Math.hypot(heads[i].x - heads[i - 1].x, heads[i].y - heads[i - 1].y) < 0.003, `第 ${i} 格`);
});

test('雪菜：揮回時全身與手臂往同一個方向轉一整圈，轉完面向鏡頭', { skip: !load && '沒有角色檔' }, async () => {
  const { sweep } = timingOf('setsuna');
  const turned = { 下半身: 0, 上半身: 0, hand: 0 };
  const last = {};
  let facing;
  await playThrough('setsuna', [1280, 720], (cutin) => {
    if (cutin.time < sweep - 0.02 || cutin.time > sweep + 0.65) return;
    const find = (name) => cutin.scene.getObjectByName(name);
    const now = {};
    for (const name of ['下半身', '上半身']) {
      const ahead = cutin.camera.position.clone().set(0, 0, 1).transformDirection(find(name).matrixWorld);
      now[name] = Math.atan2(ahead.x, ahead.z);
    }
    const hand = find('右手首').getWorldPosition(cutin.camera.position.clone());
    now.hand = Math.atan2(hand.x, hand.z);
    for (const [name, at] of Object.entries(now)) {
      const step = at - (last[name] ?? at);
      turned[name] += Math.atan2(Math.sin(step), Math.cos(step));
      last[name] = at;
    }
    facing = now.上半身;
  });
  for (const [name, angle] of Object.entries(turned)) assert.ok(angle < -6 && angle > -8.6, `${name} ${angle.toFixed(2)}`);
  assert.ok(Math.abs(facing) < 0.35, `${facing}`);
});

test('雪菜：轉圈之前閉著嘴微笑，轉圈時才張嘴，一直到最後', () => {
  const { sweep, seconds } = timingOf('setsuna');
  for (let t = 0; t <= sweep; t += 0.05) assert.equal(setsunaFace(t).mouthA, 0, `${t}`);
  for (let t = sweep + 0.15; t <= seconds; t += 0.05) assert.ok(setsunaFace(t).mouthA > 0.8, `${t}`);
});

test('雫：先往反方向蓄力，再往同一邊轉剛好一圈，轉完就不動', () => {
  const { reach, open, back, spread, seconds } = timingOf('shizuku');
  assert.equal(yawAt(0), 0);
  assert.ok(yawAt(reach) < -0.4);
  assert.ok(Math.abs(yawAt(back) - Math.PI) < 0.05);
  // 慢起、中間快、慢停；一路加速到最快再減速，經過側面時不停頓
  const pace = (t) => (yawAt(t + 0.01) - yawAt(t - 0.01)) / 0.02;
  const from = reach + 0.1;
  const middle = (from + spread) / 2;
  for (let t = from + 0.02; t < middle - 0.02; t += 0.01) assert.ok(pace(t + 0.01) > pace(t), `${t.toFixed(2)}`);
  for (let t = middle + 0.02; t < spread - 0.03; t += 0.01) assert.ok(pace(t + 0.01) < pace(t), `${t.toFixed(2)}`);
  assert.ok(pace(open) > 0.7 * pace(middle));
  for (let t = reach + 0.12; t < seconds; t += 0.01) assert.ok(yawAt(t + 0.01) >= yawAt(t) - 1e-9, `${t}`);
  for (let t = spread; t <= seconds; t += 0.05) assert.ok(Math.abs(yawAt(t) - 2 * Math.PI) < 1e-6);
});

test('雫：水浪和彩色同時出現，背對鏡頭時最高，最後橫過整個畫面；轉完和步夢最後同一個表情', () => {
  const { reach, open, back, spread, seconds } = timingOf('shizuku');
  assert.equal(waveAt(reach).shown, false);
  assert.equal(waveAt(open).shown, true);
  assert.ok(waveAt(back).high > waveAt(open).high && waveAt(back).high > waveAt(spread).high);
  for (let t = spread; t <= seconds; t += 0.05) {
    const { from, to } = waveAt(t);
    assert.ok(from < 0 && to > 1);
    const ayumu = faceAt(timingOf('ayumu').seconds);
    const face = shizukuFace(t);
    for (const key of new Set([...Object.keys(ayumu), ...Object.keys(face)])) assert.ok(Math.abs((face[key] ?? 0) - (ayumu[key] ?? 0)) < 1e-9, `${key} ${t}`);
  }
});

test('雫：手臂維持模型原本的大小；手的動作連續，不會跳；最後雙手都在畫面內、左右張開', { skip: !load && '沒有角色檔' }, async () => {
  for (const size of [[1280, 720], [844, 390], [1024, 768]]) {
    const last = {};
    let end;
    await playThrough('shizuku', size, (cutin, on) => {
      for (const side of ['右', '左']) {
        const bone = cutin.scene.getObjectByName(`${side}腕`);
        assert.ok(Math.abs(bone.scale.x - 1) < 1e-9);
        for (const part of ['手首', '中指３先']) {
          const at = cutin.scene.getObjectByName(side + part).getWorldPosition(cutin.camera.position.clone());
          const from = last[side + part];
          if (from) assert.ok(at.distanceTo(from) < 0.15, `${side}${part} ${cutin.time.toFixed(2)}：${at.distanceTo(from).toFixed(3)}`);
          last[side + part] = at;
        }
      }
      end = [on('右手首'), on('左手首')];
    });
    const [right, left] = end;
    assert.ok(right.x < -0.15 && right.x > -0.9 && left.x > 0.15 && left.x < 0.9, `${size}`);
    assert.ok(Math.abs(right.y) < 0.75 && Math.abs(left.y) < 0.75);
  }
});

test('霞：先變出棒子，再冒出糖球，然後變大；舉起手到變大之間和步夢最後同一個表情，最後張嘴大喊', () => {
  const { raise, open, pop, grow, lift, seconds } = timingOf('kasumi');
  assert.ok(propAt(open - 0.06).ahead === 0 && propAt(open + 0.07).ahead > 0.2);
  assert.ok(propAt(pop - 0.11).ball === 0 && propAt(pop).ball > 0.05 && propAt(grow).ball > 0.18);
  assert.ok(propAt(grow).swing === 0 && Math.abs(propAt(lift + 0.1).swing - 1) < 1e-6);
  const ayumu = faceAt(timingOf('ayumu').seconds);
  for (let t = raise; t <= grow; t += 0.05) for (const [key, value] of Object.entries(kasumiFace(t))) assert.ok(Math.abs(value - (ayumu[key] ?? 0)) < 1e-9, `${key} ${t}`);
  for (let t = lift; t <= seconds; t += 0.05) assert.ok(kasumiFace(t).mouthA > 0.8 && kasumiFace(t).grin === 0, `${t}`);
});

test('霞：手的動作連續，不會跳；最後雙手一上一下握著棒子，手腕沒有折到；糖球在頭後面、黑邊以內', { skip: !load && '沒有角色檔' }, async () => {
  for (const size of [[1280, 720], [844, 390], [1024, 768]]) {
    const last = {};
    let end;
    await playThrough('kasumi', size, (cutin) => {
      const at = (name) => cutin.scene.getObjectByName(name).getWorldPosition(cutin.camera.position.clone());
      for (const name of ['右手首', '左手首', '右中指１', '左中指１']) {
        const now = at(name);
        if (last[name]) assert.ok(now.distanceTo(last[name]) < 0.09, `${name} ${cutin.time.toFixed(2)}：${now.distanceTo(last[name]).toFixed(3)}`);
        last[name] = now;
      }
      if (cutin.time < cutin.timing.pose) return;
      const bend = (side) => at(`${side}手首`).sub(at(`${side}ひじ`)).angleTo(at(`${side}中指１`).sub(at(`${side}手首`)));
      let [ball, rod] = [];
      cutin.scene.traverse((node) => {
        if (!node.isMesh || node.isInstancedMesh || !node.geometry.attributes.color || !node.visible) return;
        node.geometry.computeBoundingSphere();
        if (node.scale.x === 1) rod = node;
        else ball = node;
      });
      end = { bends: [bend('右'), bend('左')], hands: [at('右中指１'), at('左中指１')], head: at('頭'), ball, rod, top: ball.position.clone().setY(ball.position.y + ball.scale.x).project(cutin.camera) };
    });
    const { bends, hands: [right, left], head, ball, rod, top } = end;
    assert.ok(bends.every((angle) => angle < 0.5), `${bends}`);
    assert.ok(right.y > left.y + 0.03);
    const along = ball.position.clone().sub(rod.position).normalize();
    for (const hand of [right, left]) {
      const from = hand.clone().sub(rod.position);
      assert.ok(from.addScaledVector(along, -from.dot(along)).length() < 0.05); // 握在棒子上
    }
    assert.ok(ball.position.z < head.z - 0.05 && ball.position.y > head.y + 0.15);
    assert.ok(top.y < 0.77, `${size} ${top.y.toFixed(2)}`);
  }
});

test('愛：由下面的尖端開始，先畫畫面左邊再畫右邊，最後回到尖端；雙手比好、往前推之後才開始變大，一路變大到消失', () => {
  const { open, half, done, love, send, gone, seconds } = timingOf('ai');
  assert.equal(heartAt(open).drawn, 0);
  assert.ok(tipAt(heartAt(0.55).drawn).x < -0.4 && tipAt(heartAt(half).drawn).x > 0.4);
  assert.equal(heartAt(done).drawn, 1);
  assert.ok(Math.hypot(tipAt(1).x - tipAt(0).x, tipAt(1).y - tipAt(0).y) < 1e-6);
  assert.deepEqual({ ...heartAt(send), shown: 0 }, { ...heartAt(done), shown: 0 }); // 比愛心時停在原地
  for (let t = send + 0.06; t < gone - 0.03; t += 0.02) assert.ok(heartAt(t + 0.02).size > heartAt(t).size, `${t}`);
  assert.ok(handsAt(send).z < handsAt(love).z && handsAt(send + 0.16).z > handsAt(love).z + 0.08); // 往後收，再往前推
  assert.ok(heartAt(gone - 0.01).shown && !heartAt(gone).shown && !heartAt(seconds).shown);
  for (let t = 0; t <= done; t += 0.05) assert.ok(aiFace(t).happy === 0 && aiFace(t).mouthA > 0.3, `${t}`);
  for (let t = love; t <= seconds; t += 0.05) assert.ok(aiFace(t).happy === 1 && aiFace(t).mouthA > 0.8, `${t}`);
});

test('愛：小愛心在往前推時才出現，散開後不擋到臉', () => {
  const { send, seconds } = timingOf('ai');
  for (let i = 0; i < 10; i++) {
    assert.equal(smallAt(i, send), null);
    for (let t = send + 0.4; t <= seconds; t += 0.1) assert.ok(Math.abs(smallAt(i, t).at.x) > 0.39, `${i} ${t}`);
  }
});

test('愛：畫的時候食指指尖一直在線的末端；比愛心時雙手相碰；手的動作連續；推出去之前愛心都在黑邊以內，消失時整條線已經在畫面外', { skip: !load && '沒有角色檔' }, async () => {
  const { open, done, love, send, gone } = timingOf('ai');
  for (const size of [[1280, 720], [844, 390], [1024, 768]]) {
    const last = {};
    await playThrough('ai', size, (cutin) => {
      const { time, camera, scene } = cutin;
      const where = (name) => scene.getObjectByName(name).getWorldPosition(camera.position.clone());
      const heart = scene.getObjectByName('發光的愛心');
      const place = (drawn) => heart.localToWorld(camera.position.clone().set(tipAt(drawn).x, tipAt(drawn).y, 0));
      assert.equal(heart.visible, time > open && time < gone);
      heart.updateWorldMatrix(true, false);
      if (time > open && time < done) assert.ok(where('右人指３先').distanceTo(place(heartAt(time).drawn)) < 0.012, `${time.toFixed(2)}：${where('右人指３先').distanceTo(place(heartAt(time).drawn)).toFixed(3)}`);
      if (time > love) assert.ok(where('右中指３先').distanceTo(where('左中指３先')) < 0.02 && where('右親指２先').distanceTo(where('左親指２先')) < 0.03, `${time.toFixed(2)}`);
      for (let n = 0; n <= 1; n += 0.05) {
        const at = place(n).project(camera);
        const far = Math.max(Math.abs(at.x), Math.abs(at.y));
        if (time > gone - 0.02 && time < gone) assert.ok(far > 1.05, `${size} ${time.toFixed(2)}：${far.toFixed(2)}`);
        if (time > open && time < send) assert.ok(Math.abs(at.y) < 0.77 && Math.abs(at.x) < 0.95, `${size} ${time.toFixed(2)}：${at.y.toFixed(2)}`);
      }
      for (const side of ['右', '左']) {
        assert.ok(Math.abs(scene.getObjectByName(`${side}腕`).scale.x - 1) < 1e-9);
        const at = where(`${side}手首`);
        if (last[side]) assert.ok(at.distanceTo(last[side]) < 0.05, `${side} ${time.toFixed(2)}：${at.distanceTo(last[side]).toFixed(3)}`);
        last[side] = at;
      }
    });
  }
});

test('璃奈：板子和胸甲同時彈出來，裙、手臂、腿、機槍依序裝上，不會倒退；機槍裝好才換成生氣的臉', () => {
  const { open, chest, skirt, sleeves, legs, guns, angry, seconds } = timingOf('rina');
  assert.deepEqual([gearAt(open).mask, gearAt(open).step, gearAt(legs).gun], [0, 0, null]);
  for (let t = open; t < chest; t += 0.01) assert.equal(gearAt(t).chest, gearAt(t).mask);
  [chest, skirt, sleeves, legs].forEach((at, i) => assert.ok(Math.abs(gearAt(at).step - i - 1) < 1e-9, `${at}`));
  for (let t = 0; t < seconds; t += 0.01) assert.ok(gearAt(t + 0.01).step >= gearAt(t).step, `${t}`);
  assert.deepEqual(gearAt(guns).gun, { fold: 0, size: 1 });
  assert.ok(gearAt(1.53).gun.fold > 1.2 && gearAt(1.53).gun.fold < 2.2);
  assert.deepEqual([gearAt(angry - 0.01).face, gearAt(angry + 0.02).face, gearAt(angry + 0.06).face, gearAt(seconds).face], ['smile', 'blank', 'angry', 'angry']);
  assert.ok(smokeAt(open).length === 0 && smokeAt(0.45).length > 0 && smokeAt(0.8).length === 0);
});

test('璃奈：手的動作連續；全身入鏡時頭和腳都在黑邊以內；最後兩把機槍都正對鏡頭', { skip: !load && '沒有角色檔' }, async () => {
  const { raise, legs, angry, aim, pose } = timingOf('rina');
  for (const size of [[1280, 720], [844, 390], [1024, 768]]) {
    const last = {};
    await playThrough('rina', size, ({ time, camera, scene }) => {
      const where = (name) => scene.getObjectByName(name).getWorldPosition(camera.position.clone());
      assert.ok(Math.abs(camera.position.y - FACE) < 0.02); // 鏡頭和臉的中心同高
      for (const side of ['右', '左']) {
        assert.ok(Math.abs(scene.getObjectByName(`${side}腕`).scale.x - 1) < 1e-9);
        const at = where(`${side}手首`);
        if (last[side]) assert.ok(at.distanceTo(last[side]) < 0.06, `${side} ${time.toFixed(2)}：${at.distanceTo(last[side]).toFixed(3)}`);
        last[side] = at;
        if (time > raise + 0.02 && time < angry) assert.ok(Math.abs(at.y - where(`${side}腕`).y) < 0.03, `${time.toFixed(2)}`); // 平舉
        if (time > aim + 0.02) {
          const barrel = at.clone().sub(where(`${side}ひじ`)).normalize();
          assert.ok(barrel.dot(camera.position.clone().sub(at).normalize()) > 0.99, `${side} ${time.toFixed(2)}`);
        }
      }
      if (time > legs && time < angry) {
        const foot = where('右足首').setY(0).project(camera).y;
        const top = where('頭').setY(1.48).project(camera).y;
        assert.ok(foot > -0.77 && top < 0.77, `${size} ${time.toFixed(2)}：${foot.toFixed(2)} ${top.toFixed(2)}`);
      }
      if (time > pose) for (const side of ['右', '左']) assert.ok(Math.abs(where(`${side}手首`).project(camera).y) < 0.77);
    });
  }
});
