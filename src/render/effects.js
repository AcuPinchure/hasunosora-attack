// 曳光彈、彈殼與命中的火花。全部事先建立並重複使用，射擊時不產生新物件。
import * as THREE from 'three';
import { ARENA, COLORS, WEAPONS } from '../config.js';
import { bulletGeometry, bulletMaterial, STYLES } from './bullets.js';
import { merged, toon } from './toon.js';

const POOL = { tracers: 16, pellets: 22, shells: 24, stars: 12, bits: 72, cuts: 16, rings: 4 };
const GRAVITY = 9;
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

const matrix = new THREE.Matrix4();
const turn = new THREE.Quaternion();
const size = new THREE.Vector3();
const euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

const CATCH_UP = 0.12; // 停頓結束後，追回進度的秒數

// 命中停頓：畫面短暫停住，規則的時間照走。lag 為畫面目前落後多少，停完後平順追回 0
export function createHitStop() {
  let left = 0;
  let budget = 0; // 這一擊還能再停多久
  let peak = 0;
  let lag = 0;
  return {
    // 新的一次攻擊，limit 為這次總共最多停多久
    renew(limit) {
      budget = limit;
    },
    hit(seconds) {
      const more = Math.min(Math.max(0, seconds - left), budget);
      left += more;
      budget -= more;
    },
    // 回傳畫面這一格該前進的時間
    update(dt) {
      const held = Math.min(left, dt);
      left -= held;
      lag += held;
      if (left > 0) return dt - held;
      if (held > 0) peak = lag;
      const back = Math.min(lag, ((dt - held) * peak) / CATCH_UP);
      lag = lag - back < 1e-9 ? 0 : lag - back;
      return dt - held + back;
    },
    get lag() {
      return lag;
    },
    reset() {
      left = budget = peak = lag = 0;
    },
  };
}

// 一群同樣的小東西。animate(item, age 0..1, dt) 負責更新位置，回傳大小
export function createSwarm(scene, geometry, material, count) {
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

const PELLETS = 11; // 霰彈槍一發畫幾顆彈丸
const PELLET_SPEED = 42;
const RING = 0.32; // 衝擊波的秒數
const ringGeometry = new THREE.RingGeometry(0.78, 1, 48).rotateX(-Math.PI / 2);

export function createEffects({ scene, camera, color = COLORS.ayumu }) {
  const glow = (options) => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, ...options });

  // 曳光彈：頭在原點，往 -Z 拖出長度 1
  const tail = () => new THREE.Color('#ff9d2e').lerp(new THREE.Color(color), 0.45); // 帶一點代表色
  const rod = new THREE.CylinderGeometry(0.026, 0.005, 1, 6).rotateX(Math.PI / 2).translate(0, 0, -0.5);
  const streak = merged([
    [rod, tail()],
    [new THREE.SphereGeometry(0.034, 8, 6).scale(1, 1, 0.1), '#fff6c8'],
  ]);
  const tracers = new THREE.InstancedMesh(streak, glow({ vertexColors: true }), POOL.tracers);
  const pellets = new THREE.InstancedMesh(streak, tracers.material, POOL.pellets);
  for (const mesh of [tracers, pellets]) {
    mesh.frustumCulled = false;
    mesh.count = 0;
    scene.add(mesh);
  }
  const plain = tracers.material;
  let fancy = null; // 樣品用的材質
  let style = 'now';
  // 換成另一種子彈樣式，或同一種樣式換代表色
  function dress() {
    const old = tracers.geometry;
    const geometry = style === 'now' ? streak : bulletGeometry(style, color);
    if (style !== 'now') fancy ??= bulletMaterial();
    for (const mesh of [tracers, pellets]) Object.assign(mesh, { geometry, material: style === 'now' ? plain : fancy, renderOrder: style === 'now' ? 0 : 4 });
    if (old !== streak) old.dispose();
  }
  let flying = []; // 霰彈槍的彈丸：{ from, heading, flown, reach }

  const shells = createSwarm(scene, new THREE.CylinderGeometry(0.012, 0.012, 0.042, 6), toon({ color: '#f2c14b' }), POOL.shells);
  // 大星星分兩層，外圈橘色、內圈白色
  const burst = starGeometry(6, 0.42);
  const core = starGeometry(6, 0.42).scale(0.62, 0.62, 1).translate(0, 0, 0.02);
  const stars = createSwarm(scene, merged([[burst, '#ffb03b'], [core, '#ffffff']]), glow({ vertexColors: true, depthTest: false }), POOL.stars);
  const bits = createSwarm(scene, starGeometry(4, 0.35), glow({ color: '#ffd75e' }), POOL.bits);

  // 劍的命中閃光：又細又長的四角星，外圈粉色、內圈白色
  const thin = (scale, z) => starGeometry(2, 0.09).scale(scale * 1.6, scale, 1).translate(0, 0, z);
  const outer = thin(1, 0);
  const cut = merged([[outer, color], [thin(0.72, 0.02), '#ffffff']]);
  const cuts = createSwarm(scene, cut, glow({ vertexColors: true, depthTest: false, toneMapped: false }), POOL.cuts);

  // 衝擊波：貼著地板往外擴大的圓環
  const rings = Array.from({ length: POOL.rings }, () => {
    const mesh = new THREE.Mesh(ringGeometry, glow({ transparent: true, depthWrite: false, toneMapped: false }));
    mesh.visible = false;
    mesh.renderOrder = 3;
    scene.add(mesh);
    return { mesh, age: 0, size: 1 };
  });
  let nextRing = 0;

  const known = new Map(); // 子彈 id → 離開槍口時的位置
  let shown = [];

  const draw = (mesh, list, more = 1) => {
    const thick = style === 'now' ? more : STYLES[style].thick; // 樣品本來就粗，彈丸不再加粗
    mesh.count = list.length;
    list.forEach(({ head, heading, length }, i) => mesh.setMatrixAt(i, matrix.compose(head, turn.setFromAxisAngle(UP, heading), size.set(thick, thick, length))));
    mesh.instanceMatrix.needsUpdate = true;
  };
  const start = WEAPONS.shotgun.muzzleAhead;
  // 彈丸現在的樣子，格式同曳光彈。from 為步夢的位置
  const pelletsNow = () =>
    flying.map(({ from, heading, flown }) => ({
      head: new THREE.Vector3(from.x + Math.sin(heading) * flown, from.y, from.z + Math.cos(heading) * flown),
      heading,
      length: Math.max(0.01, Math.min(WEAPONS.shotgun.feel.tracer, flown - start)),
    }));

  return {
    // 讓曳光彈和規則中的子彈一致。muzzle(hand) 為槍口目前的世界座標，longest 為曳光彈的長度
    sync(bullets, muzzle, tracer = WEAPONS.pistol.feel.tracer) {
      const longest = tracer * (STYLES[style].long ?? 1);
      for (const id of known.keys()) if (!bullets.some((bullet) => bullet.id === id)) known.delete(id);
      shown = bullets.slice(-POOL.tracers).map((bullet) => {
        const { x, z, heading, hand, travelled, ahead } = bullet;
        const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
        if (!known.has(bullet.id)) {
          const from = muzzle(hand);
          // 槍口離中線多遠；規則中的子彈一律在中線上，才會確實通過準星
          const [startX, startZ] = [x - sin * travelled, z - cos * travelled];
          known.set(bullet.id, { side: (from.x - startX) * cos - (from.z - startZ) * sin, y: from.y });
        }
        const { side, y } = known.get(bullet.id);
        const flown = travelled - ahead;
        const offset = side * Math.max(0, 1 - flown);
        return {
          head: new THREE.Vector3(x + offset * cos, y, z - offset * sin),
          heading,
          length: Math.max(0.01, Math.min(longest, flown)),
        };
      });
      draw(tracers, shown);
    },

    tracers: () => shown,

    // 換角色時，曳光彈與劍光跟著換成代表色
    setStyle(next) {
      style = next;
      dress();
    },

    setColor(next) {
      color = next;
      if (style !== 'now') dress();
      for (const [geometry, part, tint] of [[streak, rod, tail()], [cut, outer, new THREE.Color(color)]]) {
        const { color: colors } = geometry.attributes;
        const count = part.index?.count ?? part.attributes.position.count; // 合併時代表色的部分排在最前面
        for (let i = 0; i < count; i++) colors.setXYZ(i, tint.r, tint.g, tint.b);
        colors.needsUpdate = true;
      }
    },

    // 霰彈槍的彈丸：從步夢的位置往前鋪滿扇形，飛到射程或牆為止
    blast(from, heading) {
      const { arcDeg, bands } = WEAPONS.shotgun;
      const arc = (arcDeg * Math.PI) / 180;
      const wall = (at, way) => (Math.abs(way) < 1e-9 ? Infinity : (ARENA.size / 2 - Math.sign(way) * at) / Math.abs(way));
      for (let i = 0; i < PELLETS; i++) {
        const toward = heading + arc * (i / (PELLETS - 1) - 0.5);
        const reach = Math.min(bands.at(-1)[0], wall(from.x, Math.sin(toward)), wall(from.z, Math.cos(toward)));
        // 交錯著前後，看起來才是一片散開的彈丸而不是一道弧
        flying.push({ from: { ...from }, heading: toward, flown: start + (i % 3) * 0.16, reach });
      }
      flying = flying.slice(-POOL.pellets);
      draw(pellets, pelletsNow(), 1.5);
      const at = new THREE.Vector3(from.x + Math.sin(heading) * (start + 0.15), from.y, from.z + Math.cos(heading) * (start + 0.15));
      stars.add({ at, speed: new THREE.Vector3(), life: 0.12, size: 0.42, spin: Math.random() * Math.PI });
    },

    pellets: pelletsNow,

    // 彈殼往右後上方彈出，scale 為大小
    shell(at, heading, scale = 1) {
      const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
      const [side, back] = [-1.1 - Math.random() * 0.6, -0.5 - Math.random() * 0.5];
      const speed = size.set(side * cos + back * sin, 1.7 + Math.random() * 0.7, -side * sin + back * cos);
      const from = new THREE.Vector3(at.x - sin * 0.14, at.y, at.z - cos * 0.14);
      shells.add({ at: from, speed, size: scale, life: 0.7, spin: 18 + Math.random() * 10 });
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

    // 球棒的衝擊波
    ring({ x, z }, tint, strength) {
      const ring = rings[nextRing];
      nextRing = (nextRing + 1) % rings.length;
      Object.assign(ring, { age: 0, size: 1.1 * strength });
      ring.mesh.position.set(x, 0.03, z);
      ring.mesh.material.color.set(tint);
      ring.mesh.visible = true;
    },

    // 光劍砍中的閃光：一道斜斜的長光
    slash(at, strength) {
      const still = new THREE.Vector3();
      cuts.add({ at, speed: still, life: 0.16, size: 0.62 * strength, spin: Math.PI / 2 + (Math.random() - 0.5) * 1.6 });
    },

    // dt 為畫面的時間，real 為實際的時間：命中停頓時彈丸照樣飛，才不會卡在槍口
    update(dt, real = dt) {
      flying = flying.map((pellet) => ({ ...pellet, flown: pellet.flown + PELLET_SPEED * real })).filter(({ flown, reach }) => flown < reach);
      draw(pellets, pelletsNow(), 1.5);
      for (const ring of rings) {
        if (!ring.mesh.visible) continue;
        ring.age += dt;
        const share = Math.min(1, ring.age / RING);
        ring.mesh.visible = share < 1;
        ring.mesh.scale.setScalar(ring.size * (0.25 + 0.75 * (1 - (1 - share) ** 3)));
        ring.mesh.material.opacity = 0.85 * (1 - share) ** 1.5;
      }
      shells.update(dt, (item, age, step) => {
        item.speed.y -= GRAVITY * step;
        item.at.addScaledVector(item.speed, step);
        if (item.at.y < 0.012) {
          item.at.y = 0.012;
          item.speed.set(item.speed.x * 0.5, Math.abs(item.speed.y) * 0.35, item.speed.z * 0.5);
        }
        item.turn.setFromEuler(euler.set(item.age * item.spin, item.spin, 0.6));
        return item.size * (age > 0.8 ? (1 - age) / 0.2 : 1);
      });
      const faceCamera = (item) => item.turn.copy(camera.quaternion).multiply(turn.setFromEuler(euler.set(0, 0, item.spin)));
      stars.update(dt, (item, age) => {
        faceCamera(item);
        return item.size * (age < 0.25 ? 0.6 + 1.6 * age : 1 - (age - 0.25) / 0.75);
      });
      cuts.update(dt, (item, age) => {
        faceCamera(item);
        return item.size * (age < 0.3 ? 0.5 + age / 0.6 : (1 - age) / 0.7);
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

    alive: () => flying.length + shells.alive() + stars.alive() + bits.alive() + cuts.alive() + rings.filter(({ mesh }) => mesh.visible).length,
  };
}
