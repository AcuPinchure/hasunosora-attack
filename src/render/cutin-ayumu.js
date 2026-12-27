// 步夢的發動動畫，依照分鏡：微笑 → 閉眼 → 睜眼大喊、手掌推到鏡頭前 → 髮髻分身 → 五顆在頭上排成一排。
import * as THREE from 'three';
import { ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';

// 閉眼、睜眼、開始分身、排成一排、招式名出現、結束
export const TIMING = { shut: 0.42, open: 0.92, copy: 1.36, row: 1.86, pose: 2.2, seconds: 2.9, sound: 'cutinAyumu' };
const COUNT = 5;
const REACH = 0.13; // 手掌推到鏡頭前要多久
const GROW = [2.1, 2.5]; // 推出去時、鏡頭拉遠之後，手臂各放大幾倍，手才一直很大
const { shut, open, copy, row } = TIMING;

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const back = (x) => 1 + 2.7 * (x - 1) ** 3 + 1.7 * (x - 1) ** 2; // 衝過頭一點再回來
const span = (from, seconds, t) => clamp01((t - from) / seconds);

export function faceAt(t) {
  const closed = ease(shut - 0.06, shut + 0.05, t) * (1 - ease(open - 0.01, open + 0.05, t));
  const shout = ease(open, open + 0.07, t);
  return {
    blink: closed,
    grin: 0.9 * (1 - ease(shut - 0.02, shut + 0.12, t)),
    smile: 0.3 * (1 - ease(shut - 0.1, shut + 0.02, t)),
    serious: ease(shut, shut + 0.15, t) * (1 - shout),
    angry: shout,
    mouthA: shout * (0.92 + 0.08 * Math.sin(t * 31)), // 喊的時候嘴微微顫動
  };
}

// 第 i 顆在頭上的位置，中間略高
export const slotOf = (i) => V((i - 2) * 0.222, 1.43 - 0.012 * (i - 2) ** 2, 0.08);

// 從模型取出她右邊的髮髻：完全在頭右側外面、彼此相連的頭髮。座標以髮髻的中心為原點，單位與模型相同
export function pluckBun(mesh) {
  const { geometry, materials, rig } = mesh.parts;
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
  const head = rig.rests[rig.bones.findIndex(({ name }) => name === '頭')];
  return { geometry: bun, center, local: center.clone().sub(V(...head)), material: materials[materialIndex] };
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

  const [at, turn, size] = [V(), new THREE.Quaternion(), V()];
  const [flat, outward] = [new THREE.Quaternion(), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), 1.12)]; // 有辮子的那一面朝鏡頭
  let landed = 0;
  let thrown = false;

  return {
    reset() {
      landed = 0;
      thrown = false;
      bone('右腕').scale.setScalar(1);
    },

    act(player, t) {
      player.aim = 0;
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t, dt) {
      const closed = ease(shut - 0.06, shut + 0.2, t) * (1 - ease(open - 0.03, open + 0.05, t));
      const shout = back(span(open, REACH, t));
      const tremble = t > open ? 0.006 * Math.sin(t * 47) : 0;
      bone('上半身').rotateX(0.16 * shout + 0.05 * closed);
      bone('上半身').rotateY(0.1 * shout);
      head.rotateX(0.13 * closed - 0.2 * shout + tremble);
      head.rotateZ(0.05 * (1 - ease(shut - 0.1, shut + 0.1, t)) - 0.05 * shout);
      bone('上半身').updateWorldMatrix(true, true);
      if (t > open - 0.08) {
        const spread = back(span(open + REACH * 0.45, 0.12, t));
        const far = ease(row - 0.12, row + 0.3, t);
        const wrist = V(-0.12, 0.6, 0.2).lerp(V(-0.205, 0.81 + tremble, 0.56).lerp(V(-0.25, 0.87 + tremble, 0.68), far), shout);
        // 掌心正對鏡頭
        const lens = V(-0.07, 1, lerp(0.97, 1.21, far)).sub(wrist).normalize();
        const up = V(-0.2, 1, lerp(-0.8, 0, clamp01(shout)));
        arm.reach(wrist, { up: up.addScaledVector(lens, -0.9 * up.dot(lens) * clamp01(shout)), side: up.clone().cross(lens), grow: lerp(1, lerp(...GROW, far), clamp01(shout)), spread });
      }

      // 掌心：衝擊波與往外飛的星形
      const ring = span(open + REACH * 0.7, 0.4, t);
      wave.visible = ring > 0 && ring < 1;
      if (wave.visible) {
        wave.position.copy(arm.palm()).setZ(0.5);
        wave.quaternion.copy(camera.quaternion);
        wave.scale.setScalar(0.06 + 0.75 * (1 - (1 - ring) ** 3));
        wave.material.opacity = 0.9 * (1 - ring);
      }
      if (!thrown && t > open + REACH * 0.7) {
        thrown = true;
        shapesOut(50, 1.3);
      }

      // 髮髻：一顆接一顆從原本的位置滑出來，再飛到頭上
      head.matrixWorld.decompose(at, turn, size);
      const home = bun.local.clone().applyMatrix4(head.matrixWorld);
      buns.forEach((one, i) => {
        const out = ease(0, 1, span(copy + i * 0.075, 0.22, t));
        const fly = span(row + i * 0.045, 0.3, t);
        const rise = back(fly);
        one.visible = t >= copy + i * 0.075;
        // 疊在一起往外排開；先飛走的是最外面的一顆
        const trail = home.clone().add(V(-0.052, 0.042, 0.03).multiplyScalar((COUNT - i) * out));
        const slot = slotOf(i);
        one.position.lerpVectors(trail, slot, rise).add(V(0, 0.16 * Math.sin(Math.PI * fly), 0));
        const settle = t - row - i * 0.045 - 0.3;
        if (settle > 0) one.position.y += 0.012 * Math.sin(settle * 9 + i * 0.8);
        one.quaternion.slerpQuaternions(turn, flat, clamp01(fly * 1.4)).multiply(new THREE.Quaternion().slerp(outward, clamp01(0.35 * out + fly)));
        const pop = fly < 1 ? 1 : 1 + 0.22 * Math.exp(-settle * 13);
        one.scale.setScalar(size.x * lerp(1 + 0.08 * out, 1.08, clamp01(fly)) * pop);
        if (fly >= 1 && landed === i) {
          landed++;
          front.burst(slot, 5, { out: 0.9, up: 0.5, ring: true, size: 0.045, life: 0.5, color: i % 2 ? '#ffffff' : '#ffd3dd', spin: 3 });
        }
      });
      material.emissiveIntensity = 0.12 + 0.25 * ease(TIMING.pose, TIMING.seconds, t);
    },

    // 睜眼之前是平靜的特寫；睜眼瞬間換成貼近的廣角，手掌就在鏡頭前。排成一排時往後、往上讓出空間
    look(t, aspect) {
      const wide = t >= open;
      const lift = ease(row - 0.12, row + 0.3, t);
      const kick = wide ? Math.exp(-(t - open - REACH) * 11) * (t > open + REACH * 0.6 ? 1 : 0) : 0;
      const shake = 0.014 * kick;
      const fov = wide ? 50 : 24;
      const z = wide ? lerp(0.97 - 0.05 * (t - open), 1.21, lift) - 0.03 * (t - row) * lift : 1.6 - 0.22 * t;
      const y = wide ? lerp(1.0, 1.12, lift) : 1.05;
      camera.position.set(lerp(wide ? -0.07 : -0.03, 0, lift) + shake * Math.sin(t * 90), y - (wide ? 0.05 : 0) + shake * Math.cos(t * 77), z);
      camera.lookAt(camera.position.x, lerp(y, y + 0.045, lift), 0);
      camera.rotateZ(wide ? lerp(0.05, 0, lift) : -0.03);
      // 畫面較窄時放寬視角，左右才放得下
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.max(1, 1.7 / aspect)));
    },

    dispose() {
      for (const one of buns) one.removeFromParent();
      for (const thing of [bun.geometry, edge, material, white]) thing.dispose();
    },
  };
}
