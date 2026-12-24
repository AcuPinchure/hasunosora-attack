// 曳光彈、彈殼與命中的火花。全部事先建立並重複使用，射擊時不產生新物件。
import * as THREE from 'three';
import { FEEL, WEAPON } from '../config.js';
import { merged, toon } from './toon.js';

const POOL = { tracers: 16, shells: 24, stars: 12, bits: 72 };
const GRAVITY = 9;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

// 命中時靶子與特效短暫停住。take(dt) 回傳它們這一格該前進的時間
export function createHitStop() {
  let left = 0;
  return {
    hit() {
      left = FEEL.hitStop;
    },
    take(dt) {
      const held = Math.min(left, dt);
      left -= held;
      return dt - held;
    },
  };
}

// 一群同樣的小東西。animate(item, age 0..1, dt) 負責更新位置，回傳大小
function createSwarm(scene, geometry, material, count) {
  const mesh = new THREE.InstancedMesh(geometry, material, count);
  mesh.frustumCulled = false;
  const items = Array.from({ length: count }, (_, i) => {
    mesh.setMatrixAt(i, HIDDEN);
    return { life: 0, age: 0, at: new THREE.Vector3(), speed: new THREE.Vector3(), turn: new THREE.Quaternion(), spin: 0, size: 1 };
  });
  scene.add(mesh);
  let next = 0;
  return {
    add(settings) {
      const item = items[next];
      next = (next + 1) % count;
      Object.assign(item, { age: 0, spin: 0, size: 1 }, settings, { at: item.at.copy(settings.at), speed: item.speed.copy(settings.speed) });
    },
    update(dt, animate) {
      items.forEach((item, i) => {
        if (item.life <= 0) return;
        item.age += dt;
        if (item.age >= item.life) {
          item.life = 0;
          mesh.setMatrixAt(i, HIDDEN);
        } else {
          const scale = animate(item, item.age / item.life, dt);
          mesh.setMatrixAt(i, matrix.compose(item.at, item.turn, size.setScalar(scale)));
        }
        mesh.instanceMatrix.needsUpdate = true;
      });
    },
    alive: () => items.filter(({ life }) => life > 0).length,
  };
}

function starGeometry(points, inner) {
  const shape = new THREE.Shape();
  for (let i = 0; i < points * 2; i++) {
    const [r, a] = [i % 2 ? inner : 1, (i * Math.PI) / points];
    shape[i ? 'lineTo' : 'moveTo'](Math.sin(a) * r, Math.cos(a) * r);
  }
  return new THREE.ShapeGeometry(shape);
}

export function createEffects({ scene, camera }) {
  const glow = (options) => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...options });

  // 曳光彈：頭在原點，往 -Z 拖出長度 1
  const streak = merged([
    [new THREE.CylinderGeometry(0.026, 0.005, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5), '#ff9d2e'],
    [new THREE.SphereGeometry(0.034, 8, 6).scale(1, 1, 0.1), '#fff6c8'],
  ]);
  const tracers = new THREE.InstancedMesh(streak, glow({ vertexColors: true }), POOL.tracers);
  tracers.frustumCulled = false;
  tracers.count = 0;
  scene.add(tracers);

  const shells = createSwarm(scene, new THREE.CylinderGeometry(0.012, 0.012, 0.042, 6), toon({ color: '#f2c14b' }), POOL.shells);
  // 大星星分兩層，外圈橘色、內圈白色
  const burst = starGeometry(6, 0.42);
  const core = starGeometry(6, 0.42).scale(0.62, 0.62, 1).translate(0, 0, 0.02);
  const stars = createSwarm(scene, merged([[burst, '#ffb03b'], [core, '#ffffff']]), glow({ vertexColors: true, depthTest: false }), POOL.stars);
  const bits = createSwarm(scene, starGeometry(4, 0.35), glow({ color: '#ffd75e' }), POOL.bits);

  const known = new Map(); // 子彈 id → 離開槍口時的位置
  let shown = [];

  return {
    // 讓曳光彈和規則中的子彈一致。muzzle(hand) 為槍口目前的世界座標
    sync(bullets, muzzle) {
      for (const id of known.keys()) if (!bullets.some((bullet) => bullet.id === id)) known.delete(id);
      shown = bullets.slice(-POOL.tracers).map((bullet) => {
        const { x, z, heading, hand, travelled } = bullet;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        if (!known.has(bullet.id)) {
          const from = muzzle(hand);
          // 槍口離中線多遠；規則中的子彈一律在中線上，才會確實通過準星
          const [startX, startZ] = [x - sin * travelled, z - cos * travelled];
          known.set(bullet.id, { side: (from.x - startX) * cos - (from.z - startZ) * sin, y: from.y });
        }
        const { side, y } = known.get(bullet.id);
        const flown = travelled - WEAPON.muzzleAhead;
        const offset = side * Math.max(0, 1 - flown);
        return {
          head: new THREE.Vector3(x + offset * cos, y, z - offset * sin),
          heading,
          length: Math.max(0.01, Math.min(FEEL.tracer, flown)),
        };
      });
      tracers.count = shown.length;
      shown.forEach(({ head, heading, length }, i) =>
        tracers.setMatrixAt(i, matrix.compose(head, turn.setFromAxisAngle(UP, heading), size.set(1, 1, length))),
      );
      tracers.instanceMatrix.needsUpdate = true;
    },

    tracers: () => shown,

    // 彈殼往右後上方彈出
    shell(at, heading) {
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      const [side, back] = [-1.1 - Math.random() * 0.6, -0.5 - Math.random() * 0.5];
      const speed = size.set(side * cos + back * sin, 1.7 + Math.random() * 0.7, -side * sin + back * cos);
      const from = new THREE.Vector3(at.x - sin * 0.14, at.y, at.z - cos * 0.14);
      shells.add({ at: from, speed, life: 0.7, spin: 18 + Math.random() * 10 });
    },

    // 火花：一顆面向鏡頭的大星星與四散的小星星。strength 1 為打中靶子，較小的用在牆上
    spark(at, strength) {
      const still = new THREE.Vector3();
      stars.add({ at, speed: still, life: 0.13, size: 0.3 * strength, spin: Math.random() * Math.PI });
      const count = Math.round(6 * strength);
      for (let i = 0; i < count; i++) {
        const angle = ((i + Math.random() * 0.6) / count) * Math.PI * 2;
        const pace = (1.6 + Math.random() * 1.4) * strength;
        const speed = still.set(Math.cos(angle) * pace, 0.6 + Math.random() * 2, Math.sin(angle) * pace);
        bits.add({ at, speed, life: 0.3 + Math.random() * 0.15, size: 0.07, spin: Math.random() * Math.PI });
      }
    },

    update(dt) {
      shells.update(dt, (item, age, step) => {
        item.speed.y -= GRAVITY * step;
        item.at.addScaledVector(item.speed, step);
        if (item.at.y < 0.012) {
          item.at.y = 0.012;
          item.speed.set(item.speed.x * 0.5, Math.abs(item.speed.y) * 0.35, item.speed.z * 0.5);
        }
        item.turn.setFromEuler(euler.set(item.age * item.spin, item.spin, 0.6));
        return age > 0.8 ? (1 - age) / 0.2 : 1;
      });
      const faceCamera = (item) => item.turn.copy(camera.quaternion).multiply(turn.setFromEuler(euler.set(0, 0, item.spin)));
      stars.update(dt, (item, age) => {
        faceCamera(item);
        return item.size * (age < 0.25 ? 0.6 + 1.6 * age : 1 - (age - 0.25) / 0.75);
      });
      bits.update(dt, (item, age, step) => {
        item.speed.y -= GRAVITY * 0.6 * step;
        item.at.addScaledVector(item.speed, step);
        faceCamera(item);
        return item.size * (1 - age * age);
      });
    },

    // 立刻清掉所有特效
    reset() {
      this.sync([]);
      this.update(10);
    },

    alive: () => shells.alive() + stars.alive() + bits.alive(),
  };
}
