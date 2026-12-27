// 大招特效的共用工具：一群小圖案、貼著地板或直立的著色器、慢慢出現與消失。
// 每一招有自己的 kit，換角色時整組一起釋放。
import * as THREE from 'three';
import { clamp01, lerp } from '../../math.js';

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);
const matrix = new THREE.Matrix4();
const size = new THREE.Vector3();
const turn = new THREE.Quaternion();
const euler = new THREE.Euler();
const FLAT = new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0));

const VERTEX = `
  varying vec2 vUv; varying vec3 vAt; varying vec3 vNormalView; varying float vSeed;
  void main() {
    vUv = uv; vAt = position; vSeed = 0.0;
    vec4 local = vec4(position, 1.0); vec3 n = normal;
    #ifdef USE_INSTANCING
      local = instanceMatrix * local; n = mat3(instanceMatrix) * n; vSeed = float(gl_InstanceID);
    #endif
    vNormalView = normalize(normalMatrix * n);
    gl_Position = projectionMatrix * modelViewMatrix * local;
  }`;
const COMMON = `
  uniform float time; uniform float show; uniform vec3 tint; uniform vec3 deep; uniform vec3 pale;
  varying vec2 vUv; varying vec3 vAt; varying vec3 vNormalView; varying float vSeed;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float cloud(vec2 p) { return noise(p) * 0.6 + noise(p * 2.1 + 7.0) * 0.3 + noise(p * 4.3 + 3.0) * 0.1; }`;

export function createKit(scene, camera, color) {
  const group = new THREE.Group();
  group.name = 'power';
  scene.add(group);
  const base = new THREE.Color(color);
  const palette = {
    base,
    deep: base.clone().offsetHSL(0, 0.15, -0.16),
    pale: base.clone().lerp(new THREE.Color('#ffffff'), 0.62),
    white: new THREE.Color('#ffffff'),
  };
  const swarms = [];
  const levels = [];
  const clock = { value: 0 }; // 所有著色器共用

  const kit = {
    group,
    color,
    palette,

    add(object, order = 3) {
      object.renderOrder = order;
      object.frustumCulled = false;
      group.add(object);
      return object;
    },

    glow: (options) => new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false, toneMapped: false, ...options }),

    // fragment 要設定 vec4 c（顏色為線性空間）
    shader: (fragment, uniforms = {}, options = {}) =>
      new THREE.ShaderMaterial({
        uniforms: { time: clock, show: { value: 1 }, tint: { value: palette.base }, deep: { value: palette.deep }, pale: { value: palette.pale }, ...uniforms },
        vertexShader: VERTEX,
        fragmentShader: `${COMMON}
          ${Object.entries(uniforms).map(([name, { value }]) => `uniform ${typeof value === 'number' ? 'float' : value.isColor ? 'vec3' : `vec${value.toArray().length}`} ${name};`).join('\n')}
          void main() { vec4 c = vec4(0.0); ${fragment}
            if (c.a < 0.004) discard;
            gl_FragColor = c;
            #include <colorspace_fragment>
          }`,
        transparent: true, depthWrite: false, side: THREE.DoubleSide, ...options,
      }),

    // 一群同樣形狀、各自有顏色的小東西。face：camera 面向鏡頭、flat 平貼地板、free 自由翻轉
    // 每一個：{ at, speed, life, size, color, gravity, drag, spin, turn, grow, face }；grow 為 pop（彈出來）、shrink、hold
    swarm(geometry, count, { order = 4, material, depth = true } = {}) {
      const mesh = new THREE.InstancedMesh(geometry, material ?? kit.glow({ vertexColors: Boolean(geometry.attributes.color), depthTest: depth }), count);
      const items = Array.from({ length: count }, (_, i) => {
        mesh.setMatrixAt(i, HIDDEN);
        mesh.setColorAt(i, palette.white);
        return { life: 0, age: 0, at: new THREE.Vector3(), speed: new THREE.Vector3() };
      });
      kit.add(mesh, order);
      let next = 0;
      const shade = new THREE.Color();
      const swarm = {
        add({ at, speed, color: own = palette.base, ...more }) {
          const item = items[next];
          Object.assign(item, { age: 0, life: 1, size: 0.1, gravity: 0, drag: 0, spin: 0, turn: Math.random() * 6.28, grow: 'shrink', face: 'camera' }, more);
          item.at.copy(at);
          if (speed) item.speed.copy(speed);
          else item.speed.set(0, 0, 0);
          mesh.setColorAt(next, shade.set(own));
          mesh.instanceColor.needsUpdate = true;
          next = (next + 1) % count;
        },
        // 往四面八方噴出 amount 個
        burst(at, amount, { out = 3, up = 2, ring = false, ...more }) {
          for (let i = 0; i < amount; i++) {
            const a = ((i + Math.random() * 0.7) / amount) * Math.PI * 2;
            const pace = out * (ring ? 1 : 0.35 + Math.random() * 0.65);
            swarm.add({ at, speed: { x: Math.sin(a) * pace, y: up * (0.4 + Math.random() * 0.6), z: Math.cos(a) * pace }, ...more, size: more.size * (0.7 + Math.random() * 0.6), life: more.life * (0.7 + Math.random() * 0.5) });
          }
        },
        update(dt) {
          let changed = false;
          items.forEach((item, i) => {
            if (item.life <= 0) return;
            changed = true;
            item.age += dt;
            const age = item.age / item.life;
            if (age >= 1) {
              item.life = 0;
              mesh.setMatrixAt(i, HIDDEN);
              return;
            }
            item.speed.y -= item.gravity * dt;
            if (item.drag) item.speed.multiplyScalar(Math.exp(-item.drag * dt));
            item.at.addScaledVector(item.speed, dt);
            if (item.gravity && item.at.y < 0.03) {
              item.at.y = 0.03;
              item.speed.set(item.speed.x * 0.4, -item.speed.y * 0.3, item.speed.z * 0.4);
            }
            const angle = item.turn + item.spin * item.age;
            if (item.face === 'free') turn.setFromEuler(euler.set(angle, angle * 0.7, item.turn));
            else turn.setFromEuler(euler.set(0, 0, angle)).premultiply(item.face === 'flat' ? FLAT : camera.quaternion);
            const opening = Math.min(1, age / 0.18);
            const scale = item.grow === 'pop' ? (opening < 1 ? 1.25 * opening * (2 - opening) : 1 + 0.25 * Math.max(0, 1 - (age - 0.18) * 10)) * (age > 0.75 ? (1 - age) / 0.25 : 1) : item.grow === 'hold' ? (age > 0.7 ? (1 - age) / 0.3 : 1) : 1 - age * age;
            mesh.setMatrixAt(i, matrix.compose(item.at, turn, size.setScalar(Math.max(0, item.size * scale))));
          });
          if (changed) mesh.instanceMatrix.needsUpdate = true;
          mesh.visible = changed;
        },
        clear() {
          swarm.update(1000);
          next = 0; // 疊放的順序也從頭開始
        },
        alive: () => items.filter(({ life }) => life > 0).length,
        items,
        mesh,
      };
      swarms.push(swarm);
      return swarm;
    },

    // 固定數量、每一格自己擺位置的物件。draw(清單)：[{ at, size | scale, quaternion }]
    crowd(geometry, count, material, order = 3) {
      const mesh = kit.add(new THREE.InstancedMesh(geometry, material, count), order);
      mesh.count = 0;
      return {
        mesh,
        draw(list) {
          mesh.count = Math.min(count, list.length);
          mesh.visible = mesh.count > 0;
          for (let i = 0; i < mesh.count; i++) {
            const { at, size: big = 1, scale, quaternion } = list[i];
            mesh.setMatrixAt(i, matrix.compose(at, quaternion ?? camera.quaternion, scale ?? size.setScalar(big)));
          }
          mesh.instanceMatrix.needsUpdate = true;
        },
      };
    },

    // 0..1 之間慢慢靠近目標的值
    level(rise, fall) {
      const level = { value: 0, to(on, dt) {
        level.value = clamp01(level.value + (on ? dt / rise : -dt / fall));
        return level.value;
      } };
      levels.push(level);
      return level;
    },

    tick(dt) {
      clock.value += dt;
      for (const swarm of swarms) swarm.update(dt);
    },
    alive: () => swarms.some((swarm) => swarm.alive()) || levels.some(({ value }) => value > 0),
    reset() {
      for (const swarm of swarms) swarm.clear();
      for (const level of levels) level.value = 0;
    },
    dispose() {
      group.removeFromParent();
      group.traverse((object) => {
        const { geometry, material } = object;
        geometry?.dispose();
        for (const one of [material ?? []].flat()) {
          one.map?.dispose();
          one.dispose();
        }
        if (object.isInstancedMesh) object.dispose();
      });
    },
  };
  return kit;
}

// ---- 常用的著色器 ----

// 直立的圓筒，由程式縮放半徑與高度。arc 為左右各幾度（弧度），看不到的部分不畫。往 +Z 為角度 0
export const wallGeometry = () => new THREE.CylinderGeometry(1, 1, 1, 96, 1, true).translate(0, 0.5, 0);
export const diskGeometry = () => new THREE.CircleGeometry(1, 72).rotateX(-Math.PI / 2);

export const ARC = 'float angle = atan(vAt.x, vAt.z); float side = smoothstep(arc, arc - 0.12, abs(angle)); if (arc > 3.1) side = 1.0;';

export const flatRing = `float r = length(vAt.xz);
  float edge = smoothstep(1.0, 0.94, r) * smoothstep(0.55, 0.95, r);
  c = vec4(mix(tint, vec3(1.0), smoothstep(0.86, 0.97, r)), (edge * 0.85 + 0.16 * step(r, 0.95)) * show);`;

// 貼地往外擴大的圓環，用在各種爆發
export function createShocks(kit, count = 4) {
  const list = Array.from({ length: count }, () => {
    const material = kit.shader(`${flatRing}`);
    material.uniforms.tint = { value: new THREE.Color() };
    const mesh = kit.add(new THREE.Mesh(diskGeometry(), material), 2);
    mesh.visible = false;
    return { mesh, age: 0, life: 0, reach: 1 };
  });
  let next = 0;
  return {
    add({ x, z }, reach, tint, life = 0.45) {
      const ring = list[next];
      next = (next + 1) % count;
      Object.assign(ring, { age: 0, life, reach });
      ring.mesh.position.set(x, 0.045 + next * 0.003, z);
      ring.mesh.material.uniforms.tint.value.set(tint);
      ring.mesh.visible = true;
    },
    update(dt) {
      for (const ring of list) {
        if (!ring.mesh.visible) continue;
        ring.age += dt;
        const t = ring.age / ring.life;
        ring.mesh.visible = t < 1;
        ring.mesh.scale.setScalar(ring.reach * lerp(0.15, 1, 1 - (1 - Math.min(1, t)) ** 3));
        ring.mesh.material.uniforms.show.value = Math.max(0, 1 - t) ** 1.2;
      }
    },
    reset() {
      for (const { mesh } of list) mesh.visible = false;
    },
    alive: () => list.some(({ mesh }) => mesh.visible),
  };
}
