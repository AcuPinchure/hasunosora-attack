// 姿勢的套用與混合、腿部計算、頭髮與裙子的擺動。多數沿用舊專案的測試
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { measureBody } from '../src/anim/body.js';
import { solveLeg } from '../src/anim/legs.js';
import { ready } from '../src/anim/locomotion.js';
import { applyPose, blendPose, rigOf } from '../src/anim/pose.js';
import { createSway } from '../src/anim/sway.js';
import { largestTurn, makeMesh, snapshot, worldPosition } from './fake-mesh.mjs';

const FRAME = 1 / 60;
const DOWN = new THREE.Vector3(0, -1, 0);
const BODY = measureBody(await makeMesh());
const STANDING = ready(0, { body: BODY, twist: 0 });
const morphsOf = (mesh) => mesh.group.children[0].morphTargetInfluences;
const pose = (overrides) => ({ y: 0, pitch: 0, roll: 0, bones: {}, feet: null, morphs: {}, ...overrides });

// 由角度算回腳踝位置：大腿與小腿在 0 度時垂直向下
function ankleFrom(hip, { hipPitch, hipRoll, knee }, thigh, shin) {
  const upper = new THREE.Quaternion().setFromEuler(new THREE.Euler(hipPitch, 0, hipRoll));
  const lower = upper.clone().multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(knee, 0, 0)));
  return new THREE.Vector3()
    .copy(hip)
    .addScaledVector(DOWN.clone().applyQuaternion(upper), thigh)
    .addScaledVector(DOWN.clone().applyQuaternion(lower), shin);
}

test('solveLeg 到得了時腳踝誤差 < 1e-3；太遠時伸直且無 NaN', () => {
  const hip = { x: 0.06, y: 0.46, z: 0.02 };
  const [thigh, shin] = [0.19, 0.2];
  for (const x of [0.01, 0.06, 0.12])
    for (const y of [0.05, 0.12, 0.3])
      for (const z of [-0.15, 0, 0.1, 0.25]) {
        const foot = { x, y, z };
        const reach = Math.hypot(x - hip.x, y - hip.y, z - hip.z);
        if (reach > thigh + shin) continue;
        const angles = solveLeg({ hip, foot, thigh, shin });
        assert.ok(ankleFrom(hip, angles, thigh, shin).distanceTo(foot) < 1e-3, JSON.stringify(foot));
        assert.ok(angles.knee >= 0, '膝蓋只能往後彎');
      }

  const far = { x: 0.3, y: -1, z: 0.5 };
  const angles = solveLeg({ hip, foot: far, thigh, shin });
  assert.ok(angles.knee < 1e-3, `${angles.knee}`);
  const reached = ankleFrom(hip, angles, thigh, shin).sub(hip).normalize();
  const wanted = new THREE.Vector3().copy(far).sub(hip).normalize();
  assert.ok(reached.distanceTo(wanted) < 1e-3, '朝向目標');
  for (const foot of [hip, { ...hip, y: hip.y - 0.001 }])
    assert.ok(Object.values(solveLeg({ hip, foot, thigh, shin })).every(Number.isFinite), '腳踝貼近髖部');
});

test('blendPose(a,b,0) 等於 a，t=1 等於 b；中間值介於兩者之間', () => {
  const a = pose({ y: 1, bones: { 頭: [0.2, 0, 0] }, morphs: { blink: 1 } });
  const b = pose({ pitch: 2, bones: { 首: [0, 0.4, 0] } });
  assert.deepEqual(blendPose(a, b, 0), a);
  assert.deepEqual(blendPose(a, b, 1), b);
  const half = blendPose(a, b, 0.5);
  assert.deepEqual([half.y, half.pitch, half.morphs.blink], [0.5, 1, 0.5]);
  assert.deepEqual([half.bones.頭, half.bones.首], [[0.1, 0, 0], [0, 0.2, 0]]);
});

test('applyPose 會還原姿勢沒有提到的骨頭、高度與表情；忽略這位角色沒有的骨頭', async () => {
  const mesh = await makeMesh();
  const rest = snapshot(mesh);
  const height = mesh.bones.get('センター').position.y;
  applyPose(mesh, { ...STANDING, y: -0.1, morphs: { blink: 1 } });
  assert.ok(largestTurn(rest, snapshot(mesh)) > 0.5);
  applyPose(mesh, pose({ bones: { 沒有這根: [1, 1, 1] } }));
  assert.ok(largestTurn(rest, snapshot(mesh)) < 1e-6);
  assert.equal(mesh.bones.get('センター').position.y, height);
  assert.ok(morphsOf(mesh).every((value) => value === 0));
});

test('両目 帶動左右眼', async () => {
  const mesh = await makeMesh();
  applyPose(mesh, pose({ bones: { 両目: [0, 0.1, 0] } }));
  for (const name of ['左目', '右目']) assert.ok(Math.abs(mesh.bones.get(name).rotation.y - 0.1) < 1e-9);
});

// 兩個一樣的角色，只有第一個會擺動；回傳兩者的差距
async function swayPair() {
  const [mesh, still] = [await makeMesh(), await makeMesh()];
  const sway = createSway(mesh);
  const update = (dt) => {
    applyPose(mesh, STANDING);
    sway.update(dt, mesh.group);
    applyPose(mesh, STANDING);
    applyPose(still, STANDING);
    return largestTurn(snapshot(mesh), snapshot(still));
  };
  return { mesh, still, update };
}

test('sway：移動時頭髮落在後面，靜止 3 秒後 < 0.01 rad', async () => {
  const { mesh, still, update } = await swayPair();
  let moving = 0;
  for (let i = 0; i < 90; i++) {
    mesh.group.position.z += 0.9 * FRAME;
    moving = update(FRAME);
  }
  assert.ok(moving > 0.03 && moving < 0.3, `${moving}`);
  still.group.position.copy(mesh.group.position);
  const [tip, plain] = [worldPosition(mesh, '左後髪３'), worldPosition(still, '左後髪３')];
  assert.ok(tip.z < plain.z - 0.02, '往前走時髮梢在後面');
  for (let i = 0; i < 180; i++) moving = update(FRAME);
  assert.ok(moving < 0.01, `${moving}`);
});

// 等速走 1 秒後停下，回傳其後一束後髮每 0.05 秒的前後擺動。每一格的長度依序取自 frames
async function swingAfterStop(frames) {
  const mesh = await makeMesh();
  const sway = createSway(mesh);
  const strand = rigOf(mesh).hair.strands.find(({ bone }) => bone.name === '左後髪１');
  const trace = [];
  let [t, last] = [0, 0];
  for (let i = 0; trace.length < 30; i++) {
    const dt = frames[i % frames.length];
    mesh.group.position.z += 0.9 * Math.max(0, Math.min(dt, 1 - t));
    applyPose(mesh, STANDING);
    sway.update(dt, mesh.group);
    const now = strand.swing.y;
    for (let next = 1 + trace.length * 0.05; next <= t + dt && trace.length < 30; next += 0.05)
      trace.push(last + ((now - last) * (next - t)) / dt);
    [t, last] = [t + dt, now];
  }
  return trace;
}

test('sway：擺動的快慢與畫面更新率無關', async () => {
  const tuned = await swingAfterStop([1 / 60]);
  const reach = Math.max(...tuned.map(Math.abs));
  assert.ok(reach > 0.01);
  const RATES = { '30 Hz': [1 / 30], '90 Hz': [1 / 90], '120 Hz': [1 / 120], '16.7 ms': [0.0167], '16.6/16.7 ms': [0.0166, 0.0167], 不穩定: [0.008, 0.025, 0.017] };
  const off = {};
  for (const [name, frames] of Object.entries(RATES)) {
    const trace = await swingAfterStop(frames);
    off[name] = Math.max(...trace.map((value, i) => Math.abs(value - tuned[i]))) / reach;
  }
  assert.ok(Math.max(...Object.values(off)) < 0.12, JSON.stringify(off));
});

test('sway：dt=1 時仍有限且 < 0.8 rad；瞬間移動不會甩動', async () => {
  const { mesh, update } = await swayPair();
  update(FRAME);
  for (let i = 0; i < 20; i++) {
    mesh.group.position.x += i % 2 ? 1.5 : -1.5;
    mesh.group.rotation.y += 2;
    const change = update(1);
    assert.ok(Number.isFinite(change) && change < 0.8, `${change}`);
  }
  const calm = await swayPair();
  calm.update(FRAME);
  calm.mesh.group.position.set(2, 0, -3);
  calm.mesh.group.rotation.y = 3;
  assert.ok(calm.update(FRAME) < 1e-6);
});

test('sway：裙子只往左右偏，不往外掀', async () => {
  const { mesh, still, update } = await swayPair();
  for (let i = 0; i < 60; i++) {
    mesh.group.position.x += 0.6 * FRAME;
    mesh.group.position.z += 0.6 * FRAME;
    mesh.group.rotation.y += 1.5 * FRAME;
    update(FRAME);
  }
  let moved = 0;
  for (const [name, bone] of mesh.bones) {
    if (!name.includes('ｽｶｰﾄ')) continue;
    const out = new THREE.Vector3(bone.position.x, 0, bone.position.z).normalize();
    const hem = (at) => new THREE.Vector3(0, -1, 0).applyQuaternion(at.quaternion);
    const change = hem(bone).sub(hem(still.bones.get(name)));
    moved = Math.max(moved, change.length());
    assert.ok(change.dot(out) < 0.004, `${name} 往外 ${change.dot(out)}`);
  }
  assert.ok(moved > 0.01 && moved < 0.08, `${moved}`);
});

test('sway：沒有頭髮骨頭時不出錯', async () => {
  const mesh = await makeMesh(1, { hair: false });
  const sway = createSway(mesh);
  for (let i = 0; i < 10; i++) {
    mesh.group.position.z += 0.01;
    applyPose(mesh, STANDING);
    sway.update(FRAME, mesh.group);
  }
  assert.ok([...snapshot(mesh).values()].every((q) => q.toArray().every(Number.isFinite)));
});

