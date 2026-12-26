// 12 招的特效。每一招是 (kit) → { update(dt, now), on(event, now) }：
//   now 為 { view, hero, player, zombies }；view 是規則中的大招（power.js），結束後為 null，特效自己淡出。
import * as THREE from 'three';
import { ARENA, POWERS } from '../../config.js';
import { clamp01, lerp } from '../../math.js';
import { ease } from '../../anim/motion.js';
import { createWeaponModel } from '../weapons.js';
import { ARC, createShocks, diskGeometry, wallGeometry } from './kit.js';
import { baseball, board, bun, fan, goat, hammer, heart, wings } from './props.js';
import { SHAPES } from './shapes.js';

const HALF = ARENA.size / 2;
const UP = new THREE.Vector3(0, 1, 0);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (low, high) => low + Math.random() * (high - low);
const ahead = (heading, forward, side = 0) => V(Math.sin(heading) * forward + Math.cos(heading) * side, 0, Math.cos(heading) * forward - Math.sin(heading) * side);
const from = ({ x, z }, y = 0) => V(x, y, z);
// 每秒固定數量，與幀率無關
const every = (rate) => {
  let owed = 0;
  return (dt, make) => {
    for (owed += dt * rate; owed >= 1; owed--) make();
  };
};
// 沿著 heading 到牆還有多遠
const toWall = ({ x, z }, heading) => {
  const [sin, cos] = [Math.sin(heading), Math.cos(heading)];
  const reach = (at, way) => (Math.abs(way) < 1e-9 ? Infinity : (HALF - Math.sign(way) * at) / Math.abs(way));
  return Math.max(0.1, Math.min(reach(x, sin), reach(z, cos)));
};
// 把長條形的道具握在手上，沿著右前臂的方向
const grip = new THREE.Quaternion();
const twist = new THREE.Quaternion();
// lowest：道具最多往下斜多少，太長的道具才不會陷進地板
function hold(object, hero, heading, lowest = -1) {
  const [elbow, wrist] = [hero.bone('右ひじ'), hero.bone('右手首')];
  const along = wrist.clone().sub(elbow).normalize();
  if (along.y < lowest) along.setY(lowest).normalize();
  object.position.copy(wrist).addScaledVector(along, 0.04);
  object.quaternion.copy(grip.setFromUnitVectors(UP, along)).multiply(twist.setFromAxisAngle(UP, heading));
}

// 火焰與水的衝擊波：往外擴大的一道牆
function createWall(kit, { height, colors, arc = Math.PI }) {
  const uniforms = { arc: { value: arc }, one: { value: new THREE.Color(colors[0]) }, two: { value: new THREE.Color(colors[1]) }, three: { value: new THREE.Color(colors[2]) } };
  const wall = kit.add(new THREE.Mesh(wallGeometry(), kit.shader(`${ARC}
    float n = cloud(vec2(angle * 7.0, vUv.y * 2.2 - time * 4.5)) + 0.35 * cloud(vec2(angle * 15.0 + 9.0, vUv.y * 4.0 - time * 7.0));
    float body = smoothstep(vUv.y * 1.15 - 0.08, vUv.y * 1.15 + 0.12, n * (1.15 - 0.25 * vUv.y));
    float heat = clamp(n * 1.25 - vUv.y * 0.85, 0.0, 1.0);
    vec3 shade = mix(one, two, smoothstep(0.08, 0.4, heat)); shade = mix(shade, three, smoothstep(0.42, 0.66, heat)); shade = mix(shade, vec3(1.0), smoothstep(0.7, 0.9, heat));
    c = vec4(shade, body * side * show * 0.95);`, uniforms)), 5);
  const floor = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`${ARC}
    float r = length(vAt.xz); float n = cloud(vAt.xz * 5.0 + time);
    float glow = smoothstep(0.35, 1.0, r) * (0.55 + 0.6 * n);
    c = vec4(mix(one, three, smoothstep(0.8, 1.0, r) * n), glow * side * show * 0.75);`, uniforms)), 2);
  wall.visible = floor.visible = false;
  const level = kit.level(0.05, 0.3);
  let reach = 0;
  let tall = 0;
  return {
    update(dt, view) {
      const on = view?.front > 0 && view.front < POWERS[view.id].reach;
      if (on) {
        reach = view.front;
        for (const mesh of [wall, floor]) {
          mesh.position.set(view.x, 0.03, view.z);
          mesh.rotation.y = view.heading;
        }
      }
      const show = level.to(on, dt);
      if (!on) reach += dt * 1.6;
      tall = on ? height * Math.min(1, 0.45 + reach / POWERS[view.id].reach) : tall * Math.exp(-3 * dt);
      wall.visible = floor.visible = show > 0;
      wall.scale.set(reach, Math.max(0.01, tall), reach);
      floor.scale.setScalar(Math.max(0.01, reach));
      wall.material.uniforms.show.value = floor.material.uniforms.show.value = show;
    },
  };
}

// 電光：一段一段抖動的折線，由面向鏡頭的細長方形組成
function createBolts(kit, count, camera) {
  const steps = 7;
  const mesh = kit.add(new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), kit.shader(`float d = abs(vUv.y - 0.5) * 2.0; c = vec4(mix(pale, vec3(1.0), smoothstep(0.6, 0.0, d)), smoothstep(1.0, 0.35, d) * show);`, {}, { depthTest: false }), count * steps), 6);
  const matrix = new THREE.Matrix4();
  const [along, across, out, eye, middle] = [V(), V(), V(), V(), V()];
  return {
    mesh,
    // links：[{ from, to, wide }]
    draw(links) {
      camera.getWorldDirection(eye);
      let n = 0;
      for (const { from: a, to: b, wide } of links.slice(0, count)) {
        let last = a.clone();
        const jag = Math.min(0.22, a.distanceTo(b) * 0.09);
        for (let i = 1; i <= steps; i++) {
          const next = i === steps ? b.clone() : a.clone().lerp(b, i / steps).add(middle.set(rand(-jag, jag), rand(-jag, jag), rand(-jag, jag)));
          along.subVectors(next, last);
          const length = along.length();
          across.crossVectors(along, eye).setLength(wide);
          out.crossVectors(along, across).normalize();
          middle.addVectors(last, next).multiplyScalar(0.5);
          along.multiplyScalar(1 + 0.03 / Math.max(0.05, length));
          matrix.makeBasis(along, across, out).setPosition(middle);
          mesh.setMatrixAt(n++, matrix);
          last = next;
        }
      }
      mesh.count = n;
      mesh.visible = n > 0;
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

const alive = ({ hp }) => hp > 0;

export const EFFECTS = {
  // 5 顆丸子浮起來排成一列，各射出一道光束；打中的地方開滿花
  ayumu(kit) {
    const spec = POWERS.ayumu;
    const lanes = Array.from({ length: spec.hearts ?? 5 }, (_, i) => ((i + 0.5) / 5 - 0.5) * spec.width);
    const buns = lanes.map(() => kit.add(bun(), 0));
    const tube = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
    const outer = kit.crowd(tube, 5, kit.shader(`
      float flow = cloud(vec2(vUv.x * 9.0 + vSeed * 3.0, vAt.z * 9.0 - time * 9.0));
      float facing = abs(normalize(vNormalView).z);
      vec3 shade = mix(tint, pale, flow); shade = mix(shade, vec3(1.0), smoothstep(0.55, 1.0, facing) * 0.85);
      c = vec4(shade, (0.35 + 0.65 * facing) * (0.72 + 0.4 * flow) * show);`), 5);
    const pool = kit.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, -0.5), kit.shader(`
      float x = abs(vUv.x - 0.5) * 2.0; float n = cloud(vec2(vUv.x * 7.0, vUv.y * 24.0 + time * 6.0));
      c = vec4(mix(tint, vec3(1.0), n * 0.6), smoothstep(1.0, 0.82, x) * (0.35 + 0.35 * n) * show);`)), 2);
    const flowers = kit.swarm(SHAPES.flower(), 160);
    const petals = kit.swarm(SHAPES.leaf(), 70);
    const flash = kit.swarm(SHAPES.spark(), 24, { depth: false });
    const [beams, floating] = [kit.level(0.06, 0.18), kit.level(0.22, 0.3)];
    const [bloom, scatter] = [every(70), every(40)];
    const TINTS = ['#ff9fb8', '#ffffff', '#ffd1dc', '#ee879d', '#ffe9a8'];
    let origin = { x: 0, z: 0, heading: 0 };
    let clock = 0;
    const flowerAt = (at, big = 1) => flowers.add({ at, size: rand(0.16, 0.3) * big, life: rand(0.9, 1.6), color: TINTS[Math.floor(Math.random() * 5)], grow: 'pop', spin: rand(-0.5, 0.5) });
    return {
      update(dt, { view }) {
        clock += dt;
        if (view) origin = view;
        const firing = view && view.time >= spec.from && view.time < spec.to;
        const show = beams.to(firing, dt);
        const rise = floating.to(view && view.time < spec.to + 0.05, dt);
        const reach = view?.front ? Math.min(40, view.front) : 40;
        const list = [];
        buns.forEach((mesh, i) => {
          const at = from(origin).add(ahead(origin.heading, 0.55 + 0.25 * Math.cos(lanes[i]), lanes[i] * ease(0, 1, rise)));
          at.y = 0.25 + 0.5 * ease(0, 1, rise) + 0.03 * Math.sin(clock * 9 + i * 2);
          mesh.position.copy(at);
          mesh.visible = rise > 0.01;
          mesh.rotation.set(clock * 3, origin.heading, clock * 2 + i);
          mesh.scale.setScalar(ease(0, 1, rise) * (1 + 0.12 * Math.sin(clock * 40 + i) * show));
          if (show <= 0) return;
          const length = Math.min(reach, toWall(at, origin.heading));
          const thick = (0.36 + 0.03 * Math.sin(clock * 50 + i * 1.7)) * show;
          list.push({ at, scale: V(thick, thick, length), quaternion: new THREE.Quaternion().setFromAxisAngle(UP, origin.heading) });
          if (firing && Math.random() < dt * 14) {
            const end = at.clone().add(ahead(origin.heading, length - 0.1));
            flash.add({ at: end, size: rand(0.4, 0.7), life: 0.14, color: '#ffffff' });
            flowerAt(end.add(V(rand(-0.4, 0.4), rand(-0.4, 0.7), rand(-0.4, 0.4))), 1.3);
          }
        });
        outer.draw(list);
        outer.mesh.material.uniforms.show.value = show;
        pool.visible = show > 0;
        pool.material.uniforms.show.value = show;
        pool.position.set(origin.x, 0.04, origin.z).add(ahead(origin.heading, 0.6));
        pool.rotation.y = origin.heading + Math.PI;
        pool.scale.set(spec.width * 1.02, 1, Math.min(reach, toWall(origin, origin.heading)));
        if (!firing) return;
        const spot = () => from(origin).add(ahead(origin.heading, rand(1, Math.min(reach, 13)), rand(-0.5, 0.5) * spec.width));
        bloom(dt, () => flowerAt(spot().setY(rand(0.05, 0.4)), 0.8));
        scatter(dt, () => petals.add({ at: spot().setY(rand(0.3, 1)), speed: ahead(origin.heading, rand(3, 7)).setY(rand(0, 1.5)), size: rand(0.05, 0.09), life: 0.7, color: '#ffc2d0', spin: 6, face: 'free' }));
      },
      on({ type, x, z }) {
        if (type === 'hit') for (let i = 0; i < 9; i++) flowerAt(V(x + rand(-0.6, 0.6), rand(0.1, 1.2), z + rand(-0.6, 0.6)), 1);
      },
    };
  },

  // 雙手聚火，一道火牆往外捲
  setsuna(kit) {
    const spec = POWERS.setsuna;
    const wall = createWall(kit, { height: 1.7, colors: ['#c4122e', '#ff4a1c', '#ffc02e'] });
    const shocks = createShocks(kit);
    const flames = kit.swarm(SHAPES.flame(), 110);
    const embers = kit.swarm(SHAPES.spark(), 90);
    const [gather, trail] = [every(90), every(120)];
    const HOT = ['#ff5a2b', '#ffb02e', '#e94c53', '#ffd75e'];
    const hot = () => HOT[Math.floor(Math.random() * 4)];
    return {
      update(dt, { view, hero }) {
        shocks.update(dt);
        wall.update(dt, view);
        if (!view) return;
        if (view.time < spec.from)
          gather(dt, () => {
            const hand = hero.bone(Math.random() < 0.5 ? '左手首' : '右手首');
            const off = V(rand(-1, 1), rand(-0.3, 1), rand(-1, 1)).multiplyScalar(0.5);
            flames.add({ at: hand.clone().add(off), speed: off.multiplyScalar(-3.2), size: rand(0.1, 0.2) * (1 + view.time * 3), life: 0.28, color: hot(), turn: rand(-0.4, 0.4), grow: 'pop' });
          });
        if (view.front && view.front < spec.reach)
          trail(dt, () => {
            const a = rand(0, Math.PI * 2);
            flames.add({ at: V(view.x + Math.sin(a) * view.front * rand(0.7, 1), rand(0, 0.5), view.z + Math.cos(a) * view.front * rand(0.7, 1)), speed: V(Math.sin(a) * 3, rand(1.2, 3), Math.cos(a) * 3), drag: 3, size: rand(0.16, 0.36), life: rand(0.4, 0.75), color: hot(), turn: rand(-0.3, 0.3) });
          });
      },
      on({ type, x, z }) {
        if (type !== 'release') return;
        shocks.add({ x, z }, spec.reach * 1.15, '#ff5a2b', 0.5);
        shocks.add({ x, z }, spec.reach * 0.7, '#ffd75e', 0.35);
        embers.burst(V(x, 0.6, z), 70, { out: 9, up: 6, gravity: 8, drag: 1.2, size: 0.09, life: 1, color: '#ffc24a' });
      },
      alive: () => shocks.alive(),
      reset: () => shocks.reset(),
    };
  },

  // 發光的黃色愛心拖著小心心追上去，爆成一圈
  ai(kit) {
    const { geometry, material } = heart();
    const hearts = kit.crowd(geometry, 8, material, 0);
    const halo = kit.crowd(new THREE.CircleGeometry(1, 24), 8, kit.shader('float r = length(vAt.xy); c = vec4(mix(tint, vec3(1.0, 0.9, 0.45), 0.5), pow(max(0.0, 1.0 - r), 1.6) * 0.75);'), 2);
    const small = kit.swarm(SHAPES.heart(), 150);
    const sparks = kit.swarm(SHAPES.spark(), 60, { depth: false });
    const shocks = createShocks(kit, 6);
    const trail = every(26);
    const TINTS = ['#ffd23f', '#f18f3d', '#fff0a8', '#ff9fb0'];
    let clock = 0;
    return {
      update(dt, { view }) {
        clock += dt;
        shocks.update(dt);
        const list = view?.hearts ?? [];
        const at = (one) => V(one.x, 0.72 + 0.35 * Math.sin(Math.min(1, one.age * 1.6) * Math.PI) + 0.05 * Math.sin(clock * 8 + one.id), one.z);
        hearts.draw(list.map((one) => ({ at: at(one), size: (1 + 0.14 * Math.sin(clock * 16 + one.id)) * Math.min(1, one.age * 9), quaternion: new THREE.Quaternion().setFromAxisAngle(UP, clock * 5 + one.id) })));
        halo.draw(list.map((one) => ({ at: at(one), size: 0.62 })));
        for (const one of list) trail(dt, () => small.add({ at: at(one), speed: V(rand(-0.4, 0.4), rand(0.1, 0.6), rand(-0.4, 0.4)), size: rand(0.05, 0.11), life: 0.55, color: TINTS[Math.floor(Math.random() * 4)], turn: rand(-0.4, 0.4) }));
      },
      on({ type, x, z }) {
        if (type !== 'heart') return;
        shocks.add({ x, z }, 1.25, '#ffb52b', 0.4);
        small.burst(V(x, 0.6, z), 16, { out: 4.2, up: 3.2, gravity: 5, size: 0.14, life: 0.7, color: '#ffc93c', turn: 0 });
        small.add({ at: V(x, 0.75, z), size: 0.55, life: 0.24, color: '#ffd95e', turn: 0, grow: 'pop' });
        sparks.burst(V(x, 0.6, z), 7, { out: 5, up: 3, size: 0.13, life: 0.35, color: '#ffffff' });
      },
      alive: () => shocks.alive(),
      reset() {
        shocks.reset();
        hearts.draw([]);
        halo.draw([]);
      },
    };
  },

  // 舉著棒棒糖槌跳起來砸下去；暈眩的頭上繞著星星
  kasumi(kit) {
    const spec = POWERS.kasumi;
    const tool = kit.add(hammer(), 0);
    const stars = kit.swarm(SHAPES.star(), 130);
    const mark = kit.add(new THREE.Mesh(SHAPES.star().rotateX(-Math.PI / 2), kit.glow({ color: '#ffe41c' })), 2);
    mark.visible = false;
    const shocks = createShocks(kit, 5);
    const dizzy = kit.crowd(SHAPES.star(), 360, kit.glow({ color: '#ffd400' }), 6);
    const trail = every(80);
    const TINTS = ['#ffe41c', '#ffffff', '#ff8fb0', '#ffd400'];
    const [size, fade] = [kit.level(0.18, 0.12), kit.level(0.02, 0.7)];
    let clock = 0;
    let hits = 0;
    return {
      update(dt, { view, hero, zombies, player }) {
        clock += dt;
        shocks.update(dt);
        const big = size.to(view && player.cast, dt);
        tool.visible = big > 0.01;
        if (tool.visible && view) hold(tool, hero, 0, -0.12);
        tool.scale.setScalar(Math.max(0.001, ease(0, 1, big) * 1.25));
        if (view && player.air > 0) trail(dt, () => stars.add({ at: V(player.x + rand(-0.4, 0.4), rand(0.6, 2.2), player.z + rand(-0.4, 0.4)), size: rand(0.07, 0.15), life: 0.6, color: TINTS[Math.floor(Math.random() * 4)], spin: 5 }));
        hits = Math.max(0, hits - dt);
        const left = fade.to(hits > 0, dt);
        mark.visible = left > 0;
        mark.material.opacity = 0.75 * left;
        mark.scale.setScalar(spec.reach * (1.12 - 0.12 * left));
        dizzy.draw(zombies.filter((zombie) => alive(zombie) && zombie.hold?.kind === 'dizzy').flatMap(({ x, z, id }) => [0, 1, 2].map((i) => {
          const a = clock * 4.5 + id + (i * Math.PI * 2) / 3;
          return { at: V(x + Math.sin(a) * 0.36, 1.52 + 0.05 * Math.sin(a * 2), z + Math.cos(a) * 0.36), size: 0.12 };
        })));
      },
      on({ type, x, z }) {
        if (type !== 'release') return;
        hits = 0.12;
        mark.position.set(x, 0.05, z);
        mark.rotation.y = rand(0, 1);
        shocks.add({ x, z }, spec.reach, '#ffd400', 0.4);
        shocks.add({ x, z }, spec.dizzy.reach, '#ff8fb0', 0.65);
        shocks.add({ x, z }, spec.reach * 0.6, '#ffffff', 0.3);
        for (const [tint, count] of [['#ffe41c', 34], ['#ffffff', 14], ['#ff8fb0', 14]]) stars.burst(V(x, 0.2, z), count, { out: 9, up: 8, gravity: 13, size: 0.21, life: 1.1, color: tint, spin: 7 });
      },
      alive: () => shocks.alive(),
      reset() {
        shocks.reset();
        hits = 0;
        dizzy.draw([]);
      },
    };
  },

  // 腳邊的水環聚起來，往前方捲出一道浪
  shizuku(kit) {
    const spec = POWERS.shizuku;
    const arc = (spec.arcDeg / 2) * (Math.PI / 180);
    const wall = createWall(kit, { height: 1.9, colors: ['#1f7fd6', '#4db9f2', '#c9f1ff'], arc: arc + 0.05 });
    const ring = kit.add(new THREE.Mesh(new THREE.TorusGeometry(1, 0.13, 12, 60).rotateX(Math.PI / 2), kit.shader(`
      float n = cloud(vec2(vUv.x * 26.0 - time * 7.0, vUv.y * 4.0));
      c = vec4(mix(deep, vec3(1.0), smoothstep(0.35, 0.8, n)), 0.9 * show);`)), 4);
    const drops = kit.swarm(SHAPES.drop(), 170);
    const foam = kit.swarm(SHAPES.bubble(), 60);
    const shocks = createShocks(kit, 2);
    const gather = kit.level(0.2, 0.12);
    const [spray, orbit] = [every(170), every(60)];
    const TINTS = ['#73c9f3', '#ffffff', '#2f95e0', '#c9f1ff'];
    const tint = () => TINTS[Math.floor(Math.random() * 4)];
    return {
      update(dt, { view, player }) {
        shocks.update(dt);
        wall.update(dt, view);
        const show = gather.to(view && view.time < spec.from, dt);
        ring.visible = show > 0;
        ring.material.uniforms.show.value = show;
        ring.position.set(player.x, 0.16 + 0.3 * show, player.z);
        ring.scale.setScalar(1.35 - 0.75 * ease(0, 1, show));
        if (!view) return;
        if (view.time < spec.from)
          orbit(dt, () => {
            const a = rand(0, Math.PI * 2);
            drops.add({ at: V(view.x + Math.sin(a) * 1.1, 0.1, view.z + Math.cos(a) * 1.1), speed: V(Math.cos(a) * 3 - Math.sin(a) * 1.5, rand(0.5, 2), -Math.sin(a) * 3 - Math.cos(a) * 1.5), size: rand(0.06, 0.11), life: 0.4, color: tint(), turn: 0 });
          });
        if (view.front && view.front < spec.reach)
          spray(dt, () => {
            const a = view.heading + rand(-arc, arc);
            const r = view.front * rand(0.8, 1.02);
            drops.add({ at: V(view.x + Math.sin(a) * r, rand(0.2, 1.3), view.z + Math.cos(a) * r), speed: V(Math.sin(a) * rand(3, 7), rand(1, 4.5), Math.cos(a) * rand(3, 7)), gravity: 10, size: rand(0.07, 0.16), life: rand(0.5, 0.9), color: tint(), turn: 0 });
            if (Math.random() < 0.3) foam.add({ at: V(view.x + Math.sin(a) * r, 0.1, view.z + Math.cos(a) * r), speed: V(0, rand(0.3, 1), 0), size: rand(0.06, 0.13), life: 0.9, color: '#ffffff', turn: 0 });
          });
      },
      on({ type, x, z }) {
        if (type === 'release') shocks.add({ x, z }, 1.8, '#73c9f3', 0.4);
        if (type === 'hit') drops.burst(V(x, 0.7, z), 9, { out: 4, up: 4, gravity: 10, size: 0.13, life: 0.6, color: '#c9f1ff', turn: 0 });
      },
      alive: () => shocks.alive(),
      reset: () => shocks.reset(),
    };
  },

  // 地板展開數位方格，殭屍之間以電光相連；受傷時電光變粗
  rina(kit, camera) {
    const spec = POWERS.rina;
    const grid = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`
      vec2 p = vAt.xz * ${spec.reach.toFixed(1)}; float r = length(p); vec2 cell = floor(p / 0.5); vec2 f = abs(fract(p / 0.5) - 0.5);
      float line = smoothstep(0.44, 0.49, max(f.x, f.y)); float lit = step(0.86, hash(cell + floor(time * 3.0)));
      float wave = smoothstep(0.5, 0.0, abs(r - mod(time * 4.0, 9.0)));
      float inside = smoothstep(grown, grown - 0.25, r); float rim = smoothstep(0.16, 0.0, abs(r - grown));
      vec3 neon = mix(vec3(1.0, 0.25, 0.62), vec3(0.2, 0.75, 1.0), 0.5 + 0.5 * sin(r * 0.9 - time * 2.0));
      float bright = clamp(line * (0.65 + 0.35 * wave) + lit * 0.5, 0.0, 1.0);
      c = vec4(mix(mix(vec3(0.05, 0.03, 0.2), neon, bright), vec3(1.0), rim * 0.7), (inside * 0.62 + rim) * show);`, { grown: { value: 0 } })), 2);
    const bolts = createBolts(kit, 150, camera);
    bolts.mesh.material.uniforms.pale = { value: new THREE.Color('#ff5fb4') };
    const pixels = kit.swarm(SHAPES.pixel(), 90);
    const sign = kit.add(board(), 7);
    sign.userData.set('smile');
    const [show, up] = [kit.level(0.15, 0.4), kit.level(0.15, 0.2)];
    const rise = every(16);
    let pulses = [];
    let [clock, redraw] = [0, 0];
    return {
      update(dt, { view, zombies, player }) {
        clock += dt;
        const on = Boolean(view && view.left !== null);
        const level = show.to(on, dt);
        grid.visible = level > 0;
        grid.material.uniforms.show.value = level;
        if (view) {
          grid.position.set(view.x, 0.04, view.z);
          grid.scale.setScalar(spec.reach);
          grid.material.uniforms.grown.value = spec.reach * ease(0, 0.45, view.time - spec.from) * 0.985;
        }
        const high = up.to(Boolean(view), dt);
        sign.visible = high > 0;
        sign.quaternion.copy(camera.quaternion);
        sign.position.set(player.x, 1.95 + 0.05 * Math.sin(clock * 3), player.z);
        sign.scale.setScalar(Math.max(0.001, ease(0, 1, high)));
        const linked = zombies.filter((zombie) => alive(zombie) && zombie.linked);
        if (on) for (const zombie of linked) if (Math.random() < 0.12) rise(dt * 6, () => pixels.add({ at: V(zombie.x + rand(-0.3, 0.3), rand(0.2, 1.3), zombie.z + rand(-0.3, 0.3)), speed: V(0, 0.9, 0), size: rand(0.025, 0.05), life: 0.6, color: Math.random() < 0.5 ? '#ff5fb4' : '#58d3ff', turn: 0 }));
        pulses = pulses.filter((pulse) => (pulse.left -= dt) > 0);
        if ((redraw -= dt) > 0 && on) return;
        redraw = 0.05; // 每秒抖動 20 次
        // 依序連到最近的下一隻，再加上受傷時傳出去的
        const links = [];
        const rest = [...linked];
        for (let now = rest.shift(); rest.length; ) {
          let [best, least] = [0, Infinity];
          rest.forEach(({ x, z }, i) => {
            const far = (x - now.x) ** 2 + (z - now.z) ** 2;
            if (far < least) [best, least] = [i, far];
          });
          const [next] = rest.splice(best, 1);
          links.push({ from: from(now, 0.75), to: from(next, 0.75), wide: 0.085 });
          now = next;
        }
        for (const { a, b } of pulses) links.push({ from: a, to: b, wide: 0.2 });
        bolts.draw(links);
      },
      on({ type, x, z, from: a, to }) {
        if (type === 'release') pixels.burst(V(x, 0.3, z), 46, { out: 10, up: 3, drag: 2.5, size: 0.09, life: 0.9, color: '#ff5fb4', turn: 0 });
        if (type !== 'linked') return;
        redraw = 0;
        pulses.push(...to.map((b) => ({ a: from(a, 0.75), b: from(b, 0.75), left: 0.13 })));
        for (const b of to) for (let i = 0; i < 2; i++) pixels.add({ at: V(b.x, 0.8, b.z), speed: V(rand(-2, 2), rand(1, 3), rand(-2, 2)), size: 0.06, life: 0.35, color: i ? '#58d3ff' : '#ffffff', turn: 0 });
      },
      reset() {
        pulses = [];
        bolts.draw([]);
      },
      dispose: () => sign.userData.dispose(),
    };
  },

  // 大泡泡包住殭屍，裡面冒出 Z；最後啵的一聲破掉
  kanata(kit) {
    const spec = POWERS.kanata;
    const film = kit.shader(`
      float rim = pow(1.0 - abs(normalize(vNormalView).z), 2.2);
      vec3 rainbow = 0.5 + 0.5 * cos(6.28 * (vec3(0.0, 0.33, 0.67) + vUv.y * 1.4 + rim + time * 0.25 + vSeed * 0.2));
      vec3 n = normalize(vNormalView); float shine = 0.85 * smoothstep(0.978, 0.988, dot(n, normalize(vec3(-0.5, 0.55, 0.62))));
      c = vec4(mix(mix(tint, rainbow, 0.45), vec3(1.0), shine + rim * 0.35), 0.2 + rim * 0.9 + shine);`, {}, { side: THREE.FrontSide });
    const bubbles = kit.crowd(new THREE.SphereGeometry(1, 20, 14), 120, film, 6);
    const haze = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`float r = length(vAt.xz); float n = cloud(vAt.xz * 4.0 + vec2(time * 0.3, -time * 0.2));
      c = vec4(mix(tint, vec3(0.95, 0.8, 1.0), n), smoothstep(1.0, 0.7, r) * (0.15 + 0.45 * n) * show);`)), 2);
    const letters = kit.swarm(SHAPES.zed(), 50);
    const small = kit.swarm(SHAPES.bubble(), 150);
    const shocks = createShocks(kit, 6);
    const show = kit.level(0.4, 0.5);
    const [snore, float] = [every(1), every(26)];
    let clock = 0;
    const grown = new Map();
    return {
      update(dt, { view, zombies }) {
        clock += dt;
        shocks.update(dt);
        const level = show.to(Boolean(view && view.left !== null), dt);
        haze.visible = level > 0;
        haze.material.uniforms.show.value = level;
        if (view) {
          haze.position.set(view.x, 0.04, view.z);
          haze.scale.setScalar(spec.reach * ease(0, 0.5, view.time - spec.from + 0.1));
          float(dt, () => {
            const [a, r] = [rand(0, 6.28), Math.sqrt(Math.random()) * spec.reach];
            if (view.left !== null) small.add({ at: V(view.x + Math.sin(a) * r, 0.05, view.z + Math.cos(a) * r), speed: V(rand(-0.2, 0.2), rand(0.4, 1), rand(-0.2, 0.2)), size: rand(0.04, 0.12), life: rand(1, 1.8), color: '#ffffff', turn: 0, grow: 'pop' });
          });
        }
        const asleep = zombies.filter((zombie) => alive(zombie) && zombie.hold?.kind === 'sleep');
        for (const id of grown.keys()) if (!asleep.some((zombie) => zombie.id === id)) grown.delete(id);
        bubbles.draw(asleep.map(({ id, x, z }) => {
          const age = (grown.get(id) ?? 0) + dt;
          grown.set(id, age);
          const wobble = 0.03 * Math.sin(clock * 3 + id);
          const big = 0.86 * ease(-0.05, 0.4, age);
          snore(dt * 1.1, () => letters.add({ at: V(x + 0.3, 1.5, z), speed: V(0.25, 0.5, -0.1), size: 0.13, life: 1.5, color: '#fff0fb', turn: 0.2, spin: -0.3, grow: 'pop' }));
          return { at: V(x, 1.0 + 0.035 * Math.sin((clock / 2.1) * 6.28 + id), z), scale: V(big * (1 + wobble), big * (1 - wobble), big * (1 + wobble)) };
        }));
      },
      on({ type, x, z }) {
        if (type === 'release') shocks.add({ x, z }, spec.reach, '#e6a6dc', 0.7);
        if (type !== 'pop') return;
        shocks.add({ x, z }, 1.3, '#f3c9ec', 0.35);
        small.burst(V(x, 0.95, z), 15, { out: 4.6, up: 3, gravity: 4, size: 0.13, life: 0.5, color: '#ffffff', turn: 0 });
      },
      alive: () => shocks.alive(),
      reset() {
        shocks.reset();
        grown.clear();
        bubbles.draw([]);
      },
    };
  },

  // 草地從腳下長出來，山羊坐在後面，音符飄起
  emma(kit) {
    const spec = POWERS.emma;
    const meadow = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`
      float r = length(vAt.xz); float n = cloud(vAt.xz * 6.0); float rim = 0.93 + 0.06 * sin(atan(vAt.x, vAt.z) * 17.0) * n;
      vec3 grass = mix(vec3(0.16, 0.42, 0.06), vec3(0.45, 0.7, 0.12), smoothstep(0.25, 0.75, n)); float sun = 0.5 + 0.5 * sin(time * 1.6 + r * 5.0);
      c = vec4(mix(grass, vec3(0.95, 0.95, 0.4), smoothstep(rim - 0.09, rim, r) * 0.6 + 0.12 * sun * (1.0 - r)), step(r, rim) * 0.93 * show);`)), 1);
    const blade = new THREE.ConeGeometry(0.035, 0.3, 4).translate(0, 0.15, 0);
    const lawn = kit.crowd(blade, 170, new THREE.MeshToonMaterial({ color: '#7fbf2a', emissive: '#5a9a14', emissiveIntensity: 0.35 }), 0);
    const blossoms = kit.crowd(SHAPES.daisy(), 60, kit.glow({ vertexColors: true, depthWrite: true }), 2);
    const plants = Array.from({ length: 230 }, (_, i) => {
      const [a, r] = [i * 2.39996, Math.sqrt((i + 0.5) / 230) * spec.reach * 0.95];
      return { x: Math.sin(a) * r, z: Math.cos(a) * r, r, tall: rand(0.6, 1.3), lean: rand(-0.35, 0.35), turn: rand(0, 6), flower: i % 4 === 1 };
    });
    const blades = plants.filter(({ flower }) => !flower).slice(0, 170);
    const heads = plants.filter(({ flower }) => flower);
    const pet = kit.add(goat(), 0);
    const notes = kit.swarm(SHAPES.note(), 40);
    const sparkle = kit.swarm(SHAPES.spark(), 60);
    const shocks = createShocks(kit, 2);
    const grow = kit.level(0.7, 0.5);
    const [sing, shine] = [every(4.5), every(18)];
    const spin = new THREE.Quaternion();
    const euler = new THREE.Euler();
    let place = { x: 0, z: 0 };
    let clock = 0;
    let settled = false; // 長好之後就不必每一格重算
    return {
      update(dt, { view, player }) {
        clock += dt;
        shocks.update(dt);
        const on = Boolean(view && view.left !== null);
        if (view) place = view;
        const level = grow.to(on, dt);
        for (const { mesh } of [lawn, blossoms]) mesh.visible = level > 0;
        meadow.visible = pet.visible = level > 0;
        if (!level) {
          settled = false;
          return;
        }
        meadow.position.set(place.x, 0.03, place.z);
        meadow.scale.setScalar(spec.reach * ease(0, 0.8, level));
        // 坐在草地的後方（遠離鏡頭的那一側），不擋住戰鬥
        pet.position.set(place.x - 1.75, 0.02 - 1.9 * (1 - ease(0.2, 1, level)), place.z - 1.75);
        pet.rotation.set(0, Math.PI / 4, 0.03 * Math.sin(clock * 2.2));
        pet.scale.set(1.12, 1.12 * (1 + 0.025 * Math.sin(clock * 2.2)), 1.12);
        if (!settled) {
          const size = ({ r }) => ease(0, 0.35, level * 1.35 - (r / spec.reach) * 0.95);
          lawn.draw(blades.map((plant) => ({ at: V(place.x + plant.x, 0.02, place.z + plant.z), scale: V(1, plant.tall, 1).multiplyScalar(Math.max(0.001, size(plant))), quaternion: spin.clone().setFromEuler(euler.set(plant.lean, plant.turn, plant.lean * 0.7)) })));
          blossoms.draw(heads.map((plant) => ({ at: V(place.x + plant.x, 0.2 * plant.tall, place.z + plant.z), size: Math.max(0.001, 0.13 * plant.tall * size(plant)) })));
          settled = level === 1;
        } else if (!on) settled = false;
        if (!on) return;
        sing(dt, () => notes.add({ at: V(player.x + rand(-0.4, 0.4), 1.3, player.z + rand(-0.4, 0.4)), speed: V(rand(-0.4, 0.4), 0.7, rand(-0.4, 0.4)), size: rand(0.11, 0.17), life: 1.5, color: Math.random() < 0.5 ? '#ffffff' : '#ffe27a', turn: rand(-0.3, 0.3), grow: 'pop' }));
        shine(dt, () => {
          const [a, r] = [rand(0, 6.28), Math.sqrt(Math.random()) * spec.reach];
          sparkle.add({ at: V(place.x + Math.sin(a) * r, 0.2, place.z + Math.cos(a) * r), speed: V(0, rand(0.4, 1), 0), size: rand(0.04, 0.08), life: 1.1, color: '#fff7a0', grow: 'pop' });
        });
      },
      on({ type, x, z }) {
        if (type === 'release') shocks.add({ x, z }, spec.reach * 1.1, '#c9f06a', 0.7);
      },
      alive: () => shocks.alive(),
      reset() {
        shocks.reset();
        settled = false;
      },
    };
  },

  // 伸展台往前鋪開，兩側打著燈；最後藍光交錯斬過
  karin(kit) {
    const spec = POWERS.karin;
    const strip = kit.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), kit.shader(`
      float x = abs(vUv.x - 0.5) * 2.0; float y = 1.0 - vUv.y; float along = y * ${spec.length.toFixed(1)};
      float edge = smoothstep(0.9, 0.94, x); float bulb = smoothstep(0.42, 0.15, length(vec2((x - 0.95) * 12.0, fract(along * 1.6) - 0.5))); float run = 0.5 + 0.5 * sin(along * 3.0 - time * 12.0);
      vec2 cell = floor(vec2(vUv.x * 18.0, along * 6.0)); float glitter = step(0.93, hash(cell)) * pow(0.5 + 0.5 * sin(time * 5.0 + hash(cell + 3.0) * 30.0), 6.0);
      vec3 carpet = mix(vec3(0.035, 0.04, 0.17), vec3(0.12, 0.14, 0.45), smoothstep(0.8, 0.0, x) * (0.5 + 0.5 * cloud(vec2(vUv.x * 4.0, along))));
      float cut = step(y, grown); float tip = smoothstep(0.03, 0.0, abs(y - grown)) * step(grown, 0.995);
      vec3 shade = mix(carpet + glitter * 0.9, mix(tint, vec3(0.7, 0.85, 1.0), run), edge * 0.7) + bulb * (0.4 + run);
      c = vec4(mix(shade, vec3(1.0), tip), (0.94 * cut + tip) * show);`, { grown: { value: 0 } })), 1);
    // 兩側往上打的燈，略微朝內
    const cone = new THREE.ConeGeometry(0.62, 3.2, 24, 1, true).rotateX(Math.PI).translate(0, 1.6, 0);
    const lights = kit.crowd(cone, 10, kit.shader('float facing = abs(normalize(vNormalView).z); c = vec4(mix(pale, vec3(1.0), 1.0 - vUv.y), pow(vUv.y, 1.7) * facing * 0.5 * show);'), 6);
    const lamps = kit.crowd(new THREE.CylinderGeometry(0.12, 0.16, 0.16, 12).translate(0, 0.08, 0), 10, new THREE.MeshBasicMaterial({ color: '#f4f7ff', toneMapped: false }), 0);
    const ice = kit.crowd(SHAPES.spark(), 120, kit.glow({ color: '#ffffff' }), 6);
    const stars = kit.swarm(SHAPES.spark(), 110);
    const slash = kit.swarm(new THREE.CircleGeometry(1, 4).scale(1, 0.07, 1), 28, { order: 7, depth: false });
    const [show, twinkle] = [kit.level(0.1, 0.45), every(30)];
    let place = { x: 0, z: 0, heading: 0 };
    let clock = 0;
    const spin = new THREE.Quaternion();
    const tilt = new THREE.Quaternion();
    return {
      update(dt, { view, zombies }) {
        clock += dt;
        const on = Boolean(view && view.left !== null);
        if (view) place = view;
        const level = show.to(on, dt);
        strip.visible = lights.mesh.visible = lamps.mesh.visible = level > 0;
        ice.draw(zombies.filter((zombie) => alive(zombie) && zombie.hold?.kind === 'freeze').map(({ x, z, id }) => ({ at: V(x + 0.28, 1.35, z), size: 0.17 * (0.6 + 0.4 * Math.sin(clock * 7 + id)) })));
        if (!level) return;
        const grown = view ? ease(0, 0.4, view.time - spec.from) * 0.999 : 1;
        strip.position.set(place.x, 0.035, place.z);
        strip.rotation.y = place.heading;
        strip.scale.set(spec.width, 1, spec.length);
        strip.material.uniforms.grown.value = grown;
        strip.material.uniforms.show.value = lights.mesh.material.uniforms.show.value = level;
        spin.setFromAxisAngle(UP, place.heading);
        const list = [];
        for (let i = 0; i < 5; i++)
          for (const side of [-1, 1]) {
            const along = 1 + i * 2;
            if (along > grown * spec.length) continue;
            const sway = side * (0.16 + 0.2 * Math.sin(clock * 1.7 + i * 1.3));
            list.push({ at: from(place).add(ahead(place.heading, along, side * (spec.width / 2 + 0.18))), quaternion: spin.clone().multiply(tilt.setFromAxisAngle(V(0, 0, 1), sway)), size: level });
          }
        lights.draw(list);
        lamps.draw(list.map((item) => ({ ...item, quaternion: spin })));
        if (on) twinkle(dt, () => stars.add({ at: from(place).add(ahead(place.heading, rand(0, spec.length * grown), rand(-1.4, 1.4))).setY(rand(0.1, 2)), speed: V(0, rand(-0.2, 0.3), 0), size: rand(0.04, 0.11), life: 0.9, color: Math.random() < 0.4 ? '#8fa2ff' : '#ffffff', grow: 'pop' }));
      },
      on({ type, x, z, heading }) {
        if (type !== 'slashes') return;
        for (let i = 0; i < 9; i++) {
          const at = V(x, 0, z).add(ahead(heading, 0.6 + i * 1.1, rand(-0.4, 0.4))).setY(rand(0.5, 1.1));
          for (const [tint, size] of [['#4a63ff', 2.7], ['#ffffff', 2.1]]) slash.add({ at, size, life: 0.3 + i * 0.03, color: tint, turn: (i % 2 ? 0.5 : -0.5) + rand(-0.2, 0.2), grow: 'pop' });
          stars.burst(at, 7, { out: 6, up: 4, gravity: 6, size: 0.12, life: 0.7, color: i % 2 ? '#9fb0ff' : '#ffffff' });
        }
      },
      reset() {
        ice.draw([]);
      },
    };
  },

  // 轉動的翠綠旋風捲著葉子，最後往外炸開
  shioriko(kit) {
    const spec = POWERS.shioriko;
    const leaves = kit.swarm(SHAPES.leaf(), 150);
    const shocks = createShocks(kit, 4);
    const funnel = (top, bottom) => new THREE.CylinderGeometry(top, bottom, 1, 48, 6, true).translate(0, 0.5, 0);
    const wind = (speed, tilt) => kit.shader(`
      float n = cloud(vec2((vUv.x + vUv.y * ${tilt.toFixed(1)}) * 7.0 - time * ${speed.toFixed(1)}, vUv.y * 5.0 - time)); float streak = smoothstep(0.5, 0.72, n);
      c = vec4(mix(mix(deep, tint, smoothstep(0.5, 0.62, n)), vec3(0.85, 1.0, 0.92), smoothstep(0.66, 0.8, n)), streak * smoothstep(0.0, 0.12, vUv.y) * smoothstep(1.0, 0.55, vUv.y) * show);`);
    const layers = [[funnel(1.5, 0.75), wind(2.2, 0.5), 2.5], [funnel(2.6, 1.6), wind(1.6, 0.4), 1.7], [funnel(4.2, 3.0), wind(1.1, 0.3), 0.8]].map(([geometry, material, height]) => ({ mesh: kit.add(new THREE.Mesh(geometry, material), 5), height }));
    const swirl = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`
      float r = length(vAt.xz); float a = atan(vAt.x, vAt.z); float n = cloud(vec2(a * 1.6 + r * 7.0 - time * 5.0, r * 4.0)); n = mix(n, cloud(vec2((a + 6.283) * 1.6 + r * 7.0 - time * 5.0, r * 4.0)), smoothstep(-2.4, -3.14, a));
      c = vec4(mix(deep, pale, smoothstep(0.4, 0.8, n)), smoothstep(1.0, 0.8, r) * smoothstep(0.42, 0.62, n) * 0.85 * show);`)), 2);
    const tool = kit.add(fan(), 0);
    const [show, held, whirl] = [kit.level(0.3, 0.25), kit.level(0.15, 0.15), every(75)];
    let clock = 0;
    let orbiting = [];
    return {
      update(dt, { view, hero, player }) {
        clock += dt;
        shocks.update(dt);
        const spinning = view && view.time >= spec.from && view.time < spec.to;
        const level = show.to(spinning, dt);
        for (const { mesh, height } of layers) {
          mesh.visible = level > 0;
          mesh.material.uniforms.show.value = level;
          mesh.position.set(player.x, 0.02, player.z);
          mesh.scale.set(0.7 + 0.3 * level, height * ease(0, 1, level), 0.7 + 0.3 * level);
        }
        swirl.visible = level > 0;
        swirl.material.uniforms.show.value = level;
        swirl.position.set(player.x, 0.04, player.z);
        swirl.scale.setScalar(spec.reach);
        const open = held.to(view && player.cast, dt);
        tool.visible = open > 0.01;
        if (view) hold(tool, hero, 0);
        tool.scale.setScalar(Math.max(0.001, 1.25 * ease(0, 1, open)));
        if (spinning)
          whirl(dt, () => {
            const item = { a: rand(0, 6.28), r: rand(1.2, spec.reach), y: rand(0.05, 0.6), age: 0, size: rand(0.08, 0.15), tint: ['#39b184', '#8ff0c8', '#ffffff', '#f7a8c0'][Math.floor(Math.random() * 4)] };
            orbiting.push(item);
          });
        // 葉子繞著她往內、往上捲
        orbiting = orbiting.filter((item) => (item.age += dt) < 0.9 && spinning);
        for (const item of orbiting) {
          const speed = 7 / Math.max(0.8, item.r);
          item.a += speed * dt;
          item.r = lerp(item.r, 0.9, 1 - Math.exp(-1.8 * dt));
          item.y += 1.3 * dt;
          leaves.add({ at: V(player.x + Math.sin(item.a) * item.r, item.y, player.z + Math.cos(item.a) * item.r), size: item.size * Math.sin(Math.PI * clamp01(item.age / 0.9)), life: 0.05, color: item.tint, turn: item.a * 2, face: 'free', grow: 'hold' });
        }
      },
      on({ type, x, z }) {
        if (type !== 'release') return;
        shocks.add({ x, z }, spec.blast * 1.5, '#39b184', 0.5);
        shocks.add({ x, z }, spec.blast, '#d8ffe9', 0.35);
        for (const tint of ['#39b184', '#8ff0c8', '#ffffff']) leaves.burst(V(x, 0.7, z), 24, { out: 10, up: 5, drag: 2, gravity: 3, size: 0.17, life: 1, color: tint, spin: 9, face: 'free' });
      },
      alive: () => shocks.alive(),
      reset() {
        shocks.reset();
        orbiting = [];
      },
    };
  },

  // 揮棒打出發光的大棒球，到處彈
  mia(kit) {
    const spec = POWERS.mia;
    const bat = createWeaponModel('bat', '#969788');
    const club = kit.add(new THREE.Group(), 0);
    bat.group.rotation.x = -Math.PI / 2; // 武器的長邊沿 +Z，握在手上時要沿 +Y
    club.add(bat.group);
    const ball = kit.add(baseball(spec.radius), 0);
    const halo = kit.crowd(new THREE.CircleGeometry(1, 28), 1, kit.shader('float r = length(vAt.xy); c = vec4(mix(vec3(1.0, 0.75, 0.25), vec3(1.0), 1.0 - r), pow(max(0.0, 1.0 - r), 1.4) * 0.8);'), 2);
    const tail = kit.swarm(new THREE.CircleGeometry(1, 20), 60, { order: 2 });
    const stars = kit.swarm(SHAPES.star(), 90);
    const flash = kit.swarm(SHAPES.spark(), 20, { depth: false });
    const shocks = createShocks(kit, 5);
    const [held, trail] = [kit.level(0.1, 0.12), every(60)];
    return {
      update(dt, { view, hero, player }) {
        shocks.update(dt);
        const open = held.to(view && player.cast, dt);
        club.visible = open > 0.01;
        if (view) hold(club, hero, 0);
        club.scale.setScalar(Math.max(0.001, open * 1.1));
        const at = view?.ball;
        ball.visible = Boolean(at);
        halo.draw(at ? [{ at: V(at.x, 0.6, at.z), size: 1 }] : []);
        if (!at) return;
        ball.position.set(at.x, 0.6, at.z);
        ball.rotateOnWorldAxis(ahead(at.heading, 0, 1), 16 * dt);
        trail(dt, () => tail.add({ at: V(at.x + rand(-0.1, 0.1), 0.6 + rand(-0.1, 0.1), at.z + rand(-0.1, 0.1)), size: rand(0.25, 0.4), life: 0.32, color: Math.random() < 0.5 ? '#ffd35c' : '#fff6d8' }));
      },
      on({ type, x, z, heading }) {
        if (type === 'release') {
          const at = V(x, 0.7, z).add(ahead(heading, 0.6));
          flash.add({ at, size: 0.95, life: 0.16, color: '#ffffff' });
          stars.burst(at, 16, { out: 7, up: 4, gravity: 7, size: 0.16, life: 0.7, color: '#ffd35c', spin: 6 });
        }
        if (type === 'hit') {
          flash.add({ at: V(x, 0.7, z), size: 0.7, life: 0.14, color: '#fff3b0' });
          stars.burst(V(x, 0.6, z), 9, { out: 6, up: 5, gravity: 10, size: 0.18, life: 0.7, color: '#ffd35c', spin: 6 });
          shocks.add({ x, z }, 1.3, '#ffcf5a', 0.35);
        }
        if (type === 'bounce') {
          flash.add({ at: V(x, 0.6, z), size: 0.8, life: 0.14, color: '#ffffff' });
          shocks.add({ x, z }, 0.9, '#ffffff', 0.3);
        }
      },
      alive: () => shocks.alive(),
      reset: () => shocks.reset(),
      dispose: () => bat.dispose(),
    };
  },

  // 背後張開粉金色的羽翼，跑過的地方飄著羽毛
  lanzhu(kit) {
    const spec = POWERS.lanzhu;
    const pair = wings();
    kit.add(pair.group, 5);
    const plumes = kit.swarm(SHAPES.feather(), 120);
    const glitter = kit.swarm(SHAPES.spark(), 90);
    const shocks = createShocks(kit, 3);
    const aura = kit.add(new THREE.Mesh(diskGeometry(), kit.shader(`
      float r = length(vAt.xz); float a = atan(vAt.x, vAt.z); float ray = 0.5 + 0.5 * sin(a * 12.0 + time * 3.0);
      c = vec4(mix(tint, vec3(1.0, 0.86, 0.55), ray), (smoothstep(1.0, 0.86, r) * smoothstep(0.7, 0.95, r) * 0.9 + (1.0 - r) * 0.5 * ray) * show);`)), 2);
    const open = kit.level(0.28, 0.35);
    const [shed, shine] = [every(20), every(34)];
    const TINTS = ['#ffc2ca', '#ffffff', '#ffe0a3', '#f59aa6'];
    let clock = 0;
    return {
      update(dt, { view, hero, player }) {
        clock += dt;
        shocks.update(dt);
        const on = Boolean(view && view.left !== null && view.left > 0.3);
        const level = open.to(on, dt);
        pair.group.visible = aura.visible = level > 0;
        if (!level) return;
        const running = Math.hypot(player.vx, player.vz) > 1;
        const spine = hero.bone('上半身');
        const facing = hero.group.rotation.y;
        pair.group.position.set(spine.x, spine.y + 0.1, spine.z).add(ahead(facing, -0.16));
        pair.group.rotation.set(running ? 0.3 : 0.08, facing, 0, 'YXZ');
        pair.flap(0.38 * Math.sin(clock * (running ? 13 : 6)), ease(0, 1, level) * (level < 1 && on ? 1.12 : 1));
        pair.material.opacity = Math.min(1, level * 2);
        // 快結束時閃爍提醒
        if (view?.left < 1.2) pair.material.opacity *= 0.55 + 0.45 * Math.cos(view.left * 18);
        aura.position.set(player.x, 0.045, player.z);
        aura.scale.setScalar(spec.touch * 1.1 * ease(0, 1, level));
        aura.material.uniforms.show.value = level;
        if (!on) return;
        const behind = () => V(player.x, rand(0.4, 1.3), player.z).add(ahead(facing, -0.35, rand(-0.8, 0.8)));
        shed(dt, () => plumes.add({ at: behind(), speed: V(rand(-0.5, 0.5), rand(-0.1, 0.6), rand(-0.5, 0.5)), gravity: 0.7, drag: 1, size: rand(0.1, 0.2), life: rand(1, 1.7), color: TINTS[Math.floor(Math.random() * 4)], spin: rand(-3, 3), face: 'free' }));
        shine(dt, () => glitter.add({ at: behind(), speed: V(0, 0.4, 0), size: rand(0.04, 0.09), life: 0.6, color: '#ffe7ad', grow: 'pop' }));
      },
      on({ type, x, z }) {
        if (type === 'release') {
          shocks.add({ x, z }, 3, '#f59aa6', 0.5);
          plumes.burst(V(x, 0.8, z), 40, { out: 7, up: 4, drag: 2.4, gravity: 1.2, size: 0.2, life: 1.4, color: '#ffc2ca', spin: 4, face: 'free' });
        }
        if (type === 'hit') {
          plumes.burst(V(x, 0.7, z), 10, { out: 4.5, up: 4, drag: 2, gravity: 2, size: 0.17, life: 1, color: '#ffe0a3', spin: 5, face: 'free' });
          shocks.add({ x, z }, 1.1, '#ffd98a', 0.3);
        }
      },
      alive: () => shocks.alive(),
      reset: () => shocks.reset(),
    };
  },
};
