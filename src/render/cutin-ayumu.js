// 步夢的發動動畫，依照分鏡：平靜 → 閉眼吸氣 → 睜眼，自信地微笑，眼角一閃 → 手掌推到鏡頭前，定住 → 五顆髮髻從頭後面散開，排成一排。
import * as THREE from 'three';
import { ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import { star } from './powers/shapes.js';

// 閉眼、睜眼、伸手、髮髻散開、招式名出現、結束
export const TIMING = { shut: 0.4, open: 0.95, hand: 1.42, row: 1.84, pose: 2.24, seconds: 3, sound: 'cutinAyumu' };
const COUNT = 5;
const REACH = 0.13; // 手掌推到鏡頭前要多久
const GROW = [2.1, 2.5]; // 推出去時、鏡頭拉遠之後，手臂各放大幾倍，手才一直很大
const YAW = 0.5; // 臉朝畫面右邊轉多少
const { shut, open, hand, row } = TIMING;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const back = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; // 衝過頭一點再回來
const span = (from, seconds, t) => clamp01((t - from) / seconds);

export function faceAt(t) {
  const awake = ease(open - 0.02, open + 0.07, t);
  const breath = ease(shut + 0.08, shut + 0.28, t) * (1 - ease(open - 0.14, open - 0.03, t));
  return {
    blink: ease(shut - 0.06, shut + 0.06, t) * (1 - awake),
    mouthO: 0.4 * breath,
    serious: ease(shut, shut + 0.15, t) * (1 - awake),
    angry: 0.8 * awake,
    grin: awake,
    mouthA: 0.34 * ease(hand, hand + 0.08, t), // 只微微張開，不是大笑
  };
}

// 第 i 顆在頭後上方的位置
export const slotOf = (i) => V((i - 2) * 0.36, 1.5, -0.3);

// 從模型取出她右邊的髮髻：完全在頭右側外面、彼此相連的頭髮。座標以髮髻的中心為原點，單位與模型相同
export function pluckBun(mesh) {
  const { geometry, materials } = mesh.parts;
  const { position, normal, uv, color } = geometry.attributes;
  const parent = new Map();
  const root = (key) => {
    while (parent.get(key) !== key) key = parent.get(key);
    return key;
  };
  const keys = new Map();
  const keyOf = (v) => {
    if (!keys.has(v)) keys.set(v, [position.getX(v), position.getY(v), position.getZ(v)].map((n) => n.toFixed(3)).join());
    const key = keys.get(v);
    if (!parent.has(key)) parent.set(key, key);
    return key;
  };
  const { start, count, materialIndex } = geometry.groups[1]; // 瀏海與髮髻
  const faces = [];
  for (let i = start; i < start + count; i += 3) {
    const face = [0, 1, 2].map((k) => geometry.index.getX(i + k));
    const [a, b, c] = face.map((v) => root(keyOf(v)));
    parent.set(a, b);
    parent.set(root(c), root(b));
    faces.push(face);
  }
  const outside = new Map(); // 相連的一塊 → 是否都在頭的外側
  for (const v of keys.keys()) {
    const key = root(keyOf(v));
    outside.set(key, (outside.get(key) ?? true) && position.getX(v) < -1.5);
  }
  const kept = faces.filter(([v]) => outside.get(root(keyOf(v))));
  const old = [...new Set(kept.flat())];
  const renamed = new Map(old.map((v, i) => [v, i]));
  const box = new THREE.Box3();
  for (const v of old) if (position.getY(v) > 9.4) box.expandByPoint(V().fromBufferAttribute(position, v)); // 不算垂下的頭髮
  const center = box.getCenter(V());
  const pick = (attribute, size, shift = [0, 0, 0]) => new THREE.BufferAttribute(new Float32Array(old.flatMap((v) => Array.from({ length: size }, (_, k) => attribute.getComponent(v, k) - (shift[k] ?? 0)))), size);
  const bun = new THREE.BufferGeometry();
  bun.setAttribute('position', pick(position, 3, center.toArray()));
  bun.setAttribute('normal', pick(normal, 3));
  bun.setAttribute('uv', pick(uv, 2));
  bun.setAttribute('color', pick(color, 3));
  bun.setIndex(kept.flat().map((v) => renamed.get(v)));
  return { geometry: bun, center, material: materials[materialIndex] };
}

// ---- 手臂 ----
const matrix = new THREE.Matrix4();
const facing = (along, side, target = new THREE.Quaternion()) => {
  const y = along.clone().normalize();
  const x = side.clone().addScaledVector(y, -side.dot(y)).normalize();
  return target.setFromRotationMatrix(matrix.makeBasis(x, y, x.clone().cross(y)));
};
const FRONT = V(0, 0, 1); // 原始姿勢的拇指朝前

function createArm(mesh) {
  const bone = (name) => mesh.bones.get(`右${name}`);
  const [upper, fore, hand] = ['腕', 'ひじ', '手首'].map(bone);
  const scale = mesh.group.scale.x;
  const along = [fore.position, hand.position, bone('中指１').position].map((at) => at.clone().normalize());
  const rests = along.map((way) => facing(way, FRONT).invert());
  const lengths = [fore.position.length(), hand.position.length()].map((length) => length * scale);
  const palm = along[2].clone().cross(FRONT).negate(); // 掌心的方向
  const curl = along[2].clone().cross(palm).normalize();
  const fingers = ['人指', '中指', '薬指', '小指'].map((name, i) => ['１', '２', '３'].map((n) => ({ joint: bone(name + n), first: n === '１', fan: [-0.3, -0.05, 0.19, 0.44][i] })));
  const thumb = ['０', '１', '２'].map((n) => bone(`親指${n}`));
  const world = new THREE.Quaternion();
  const turn = (part, i, way, side) => {
    part.parent.getWorldQuaternion(world).invert();
    part.quaternion.copy(world.multiply(facing(way, side)).multiply(rests[i]));
    part.updateWorldMatrix(false, true);
  };
  const axis = new THREE.Quaternion();
  return {
    // wrist 為手腕的世界座標，up 為手指的方向，side 為拇指的方向，spread 為五指張開的程度
    reach(wrist, { up, side, grow, spread }) {
      upper.scale.setScalar(grow);
      upper.updateWorldMatrix(true, true);
      const from = upper.getWorldPosition(V());
      const [a, b] = lengths.map((length) => length * grow);
      const way = wrist.clone().sub(from);
      const far = Math.min(way.length(), (a + b) * 0.995);
      way.normalize();
      const near = (a * a - b * b + far * far) / (2 * far);
      const pole = V(-0.5, -1, 0);
      pole.addScaledVector(way, -pole.dot(way)).normalize(); // 手肘朝下、朝外
      const elbow = way.clone().multiplyScalar(near).addScaledVector(pole, Math.sqrt(Math.max(0, a * a - near * near)));
      turn(upper, 0, elbow, side);
      turn(fore, 1, way.multiplyScalar(far).sub(elbow), side);
      turn(hand, 2, up, side);
      for (const { joint, first, fan } of fingers.flat()) {
        joint.quaternion.setFromAxisAngle(curl, lerp(1.35, first ? -0.1 : -0.04, spread));
        if (first) joint.quaternion.premultiply(axis.setFromAxisAngle(palm, fan * spread));
      }
      thumb.forEach((joint, i) => joint.quaternion.setFromAxisAngle(palm, i ? 0 : -0.35 * spread).multiply(axis.setFromAxisAngle(curl, 0.5 * (1 - spread))));
      upper.updateWorldMatrix(false, true);
    },
    palm: () => hand.getWorldPosition(V()).lerp(bone('中指１').getWorldPosition(V()), 1),
  };
}

export function createAyumu({ scene, camera, hero, mesh, kit, front, shapesOut, color }) {
  const arm = createArm(mesh);
  const bone = (name) => mesh.bones.get(name);
  const head = bone('頭');
  const bun = pluckBun(mesh);

  // 每一顆外面包一層白邊，才不會和頭髮、背景混在一起
  const material = Object.assign(bun.material.clone(), { emissive: new THREE.Color(color), emissiveIntensity: 0 });
  const edge = bun.geometry.clone();
  for (let i = 0, { position, normal } = edge.attributes; i < position.count; i++) position.setXYZ(i, ...[0, 1, 2].map((k) => position.getComponent(i, k) + normal.getComponent(i, k) * 0.085));
  const white = new THREE.MeshBasicMaterial({ color: '#ffffff', side: THREE.BackSide, toneMapped: false });
  const buns = Array.from({ length: COUNT }, () => {
    const one = new THREE.Group();
    one.add(new THREE.Mesh(edge, white), new THREE.Mesh(bun.geometry, material));
    one.visible = false;
    scene.add(one);
    return one;
  });
  // 手掌推出去的那一圈衝擊波
  const wave = kit.add(new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 64), kit.glow({ color: '#ffffff' })), 5);
  // 眼角的閃光：細長的四角星，加上中心的光點
  const shine = kit.add(new THREE.Group(), 7);
  for (const [geometry, color] of [[star(4, 0.16), '#fff3b0'], [star(4, 0.12).scale(0.66, 0.66, 1), '#ffffff'], [new THREE.CircleGeometry(0.17, 24), '#ffffff']]) {
    const ray = new THREE.Mesh(geometry, kit.glow({ color, depthTest: false }));
    ray.renderOrder = 7;
    shine.add(ray);
  }

  const outward = new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 2.05); // 圓的一面朝鏡頭，辮子在左
  const aside = new THREE.Quaternion();
  let thrown = false;
  let landed = false;

  return {
    reset() {
      thrown = landed = false;
      bone('右腕').scale.setScalar(1);
    },

    act(player, t) {
      player.aim = YAW;
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t) {
      const breath = ease(shut, open - 0.15, t) * (1 - ease(open - 0.06, open + 0.08, t));
      const awake = ease(open - 0.02, open + 0.1, t);
      const push = back(span(hand, REACH, t));
      const far = ease(row - 0.12, row + 0.3, t);
      // 吸氣時胸口挺起、臉微微抬高；睜眼時收下巴，眼睛看向鏡頭
      bone('上半身').rotateX(-0.07 * breath + 0.1 * push);
      head.rotateX(-0.06 * breath + 0.05 * awake - 0.1 * push);
      head.rotateZ(0.05 * awake);
      for (const eye of ['右目', '左目']) bone(eye).rotateY(-0.14 * awake);
      bone('上半身').updateWorldMatrix(true, true);
      if (t > hand - 0.06) {
        const wrist = V(-0.12, 0.6, 0.25).lerp(V(-0.225, 0.8, 0.56).lerp(V(-0.27, 0.86, 0.68), far), push);
        // 掌心正對鏡頭
        const lens = V(-0.07, 1, lerp(0.97, 1.21, far)).sub(wrist).normalize();
        const up = V(-0.2, 1, lerp(-0.8, 0, clamp01(push)));
        up.addScaledVector(lens, -0.9 * up.dot(lens) * clamp01(push));
        arm.reach(wrist, { up, side: up.clone().cross(lens), grow: lerp(1, lerp(...GROW, far), clamp01(push)), spread: back(span(hand + REACH * 0.45, 0.12, t)) });
      }

      const glint = span(open + 0.1, 0.36, t);
      shine.visible = glint > 0 && glint < 1;
      if (shine.visible) {
        const [right, up, near] = [V(), V(), V()];
        camera.matrixWorld.extractBasis(right, up, near);
        shine.position.copy(bone('左目').getWorldPosition(V())).addScaledVector(right, 0.17).addScaledVector(up, 0.012).addScaledVector(near, 0.3);
        shine.quaternion.copy(camera.quaternion);
        shine.rotateZ(0.5 * (1 - glint));
        shine.scale.setScalar(0.08 * Math.sin(Math.PI * glint ** 0.6));
      }

      const ring = span(hand + REACH * 0.7, 0.4, t);
      wave.visible = ring > 0 && ring < 1;
      if (wave.visible) {
        wave.position.copy(arm.palm()).setZ(0.5);
        wave.quaternion.copy(camera.quaternion);
        wave.scale.setScalar(0.06 + 0.75 * (1 - (1 - ring) ** 3));
        wave.material.opacity = 0.9 * (1 - ring);
      }
      if (!thrown && t > hand + REACH * 0.7) {
        thrown = true;
        shapesOut(80, 1.5);
      }

      // 髮髻：躲在頭後面，往五個方向散開，到位後就不動
      const middle = head.getWorldPosition(V()).add(V(0, 0.2, -0.42));
      buns.forEach((one, i) => {
        const out = span(row + Math.abs(i - 2) * 0.025, 0.34, t);
        const slot = slotOf(i);
        one.visible = out > 0;
        one.position.lerpVectors(middle, slot, back(out));
        one.quaternion.setFromAxisAngle(V(0, 0, 1), (i - 2) * 0.35 * (1 - ease(0, 1, out))).multiply(outward);
        one.quaternion.premultiply(aside.setFromAxisAngle(V(0, 1, 0), -Math.atan2(one.position.x, 1.21 - one.position.z))); // 每一顆看起來都是同一面
        one.scale.setScalar(mesh.group.scale.x * lerp(0.7, 1.4, ease(0, 0.8, out)));
      });
      if (!landed && t > row + 0.36) {
        landed = true;
        for (let i = 0; i < COUNT; i++) front.burst(slotOf(i), 3, { out: 0.9, up: 0.5, ring: true, size: 0.045, life: 0.45, color: i % 2 ? '#ffffff' : '#ffd3dd', spin: 3 });
      }
      material.emissiveIntensity = 0.12 + 0.2 * ease(TIMING.pose, TIMING.seconds, t);
    },

    // 前三格是同一個平靜的特寫；伸手的瞬間換成貼近的廣角，手掌就在鏡頭前。髮髻散開時往後、往上讓出空間
    look(t, aspect) {
      const wide = t >= hand;
      const lift = ease(row - 0.12, row + 0.3, t);
      const kick = wide && t > hand + REACH * 0.6 ? 0.014 * Math.exp(-(t - hand - REACH) * 14) : 0;
      const near = 0.06 * ease(open, open + 0.12, t); // 睜眼時推近一步
      const z = wide ? lerp(0.97 - 0.04 * (t - hand), 1.21, lift) : 1.6 - 0.12 * t - near;
      const y = wide ? lerp(1.0, 1.12, lift) : 1.0;
      const x = wide ? lerp(-0.07, 0, lift) : 0.02;
      camera.position.set(x + kick * Math.sin(t * 90), y - (wide ? 0.05 : 0) + kick * Math.cos(t * 77), z);
      camera.lookAt(x, lerp(y, y + 0.045, lift), 0);
      camera.rotateZ(wide ? lerp(0.05, 0, lift) : 0);
      // 畫面較窄時放寬視角，左右才放得下
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad((wide ? 50 : 24) / 2)) * Math.max(1, 1.7 / aspect)));
    },

    dispose() {
      for (const one of buns) one.removeFromParent();
      for (const thing of [bun.geometry, edge, material, white]) thing.dispose();
    },
  };
}
