// 雫的發動動畫，依照分鏡：雙手平舉 → 一手伸向鏡頭、一手往後甩 → 轉向側面，後面的手往前撈出水浪 → 背對鏡頭，水浪變高 → 轉完一圈，張開雙手，水浪橫過畫面。
import * as THREE from 'three';
import { curve, ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import { createArm, throwBack } from './cutin-arm.js';
import { createGaze } from './cutin-gaze.js';
import { SHAPES } from './powers/shapes.js';

// 伸手、水浪出現（同時轉成彩色）、背對鏡頭、張開雙手、招式名出現、結束
export const TIMING = { reach: 0.75, open: 1.25, back: 1.42, spread: 1.95, pose: 2.25, seconds: 3, burst: 1.95 };
const { reach, open, back, spread, pose, seconds } = TIMING;
const RISE = 0.13; // 水浪由畫面下方升起來要多久
const PI = Math.PI;

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TINTS = ['#ffffff', '#c9f1ff', '#73c9f3', '#3aa0ea'];
const pick = () => TINTS[Math.floor(Math.random() * TINTS.length)];
const hold = [reach - 0.03, reach + 0.1]; // 伸手的姿勢停一下，再甩出去
// 從伸手到張開雙手是一口氣甩過去的一條曲線：慢慢起步、中間最快、平順停下，經過側面時不會停頓。
// 手、頭髮、水浪、鏡頭都照同一個進度，才不會各走各的
const WOUND = -0.47; // 蓄力時的角度
const eased = (t) => (t > hold[1] && t < spread ? lerp(hold[1], spread, ease(hold[1], spread, t)) : t);
const turning = (yaw) => lerp(hold[1], spread, (yaw - WOUND) / (2 * PI - WOUND)); // 轉到這個角度時的進度，用在下面的時間表
const SIDE = eased(open);
const BEHIND = turning(PI);

// 多個數字一起沿著時間平順變化：[[秒, [數字…]], …]
const track = (points) => {
  const parts = points[0][1].map((_, i) => curve(points.map(([at, values]) => [at, values[i]])));
  return (t) => parts.map((part) => part(eased(t)));
};

// 全身轉的角度：先往反方向蓄力，再往畫面右邊轉一整圈
const windUp = curve([[0.05, 0], [hold[0], -0.45], [hold[1], WOUND]]);
export const yawAt = (t) => (t < hold[1] ? windUp(t) : lerp(WOUND, 2 * PI, ease(hold[1], spread, t)));

// 以下以身體為準（+X 為她的左邊，+Z 為她的正面），跟著身體一起轉
// 手：手腕的位置、手指的方向、掌心的方向。碰不到的位置會往同一個方向伸直
const HANDS = {
  左: track([
    [0.05, [0.5, 0.72, 0.1, 1, 0.15, 0, 0, 0, 1]],
    [hold[0], [0.56, 0.88, 0.34, 0.36, 1, -0.06, 0.25, 0, 0.98]],
    [hold[1], [0.56, 0.89, 0.36, 0.36, 1, -0.06, 0.25, 0, 0.98]],
    [SIDE, [0.41, 0.6, 0.09, 1, 0.1, 0, 0, 0, 1]],
    [BEHIND, [0.45, 0.62, -0.05, 1, 0.1, 0, 0, 0, 1]],
    [spread, [0.5, 0.76, 0.24, 1, 0.1, 0.2, 0, 0, 1]],
    [pose, [0.52, 0.79, 0.28, 1, 0.15, 0.2, 0, 0, 1]],
  ]),
  右: track([
    [0.05, [-0.5, 0.72, 0.1, -1, 0.15, 0, 0, 0, 1]],
    [hold[0], [-0.58, 0.56, 0.0, -0.9, 0.3, 0.43, 0.52, 0, 0.86]],
    [hold[1], [-0.57, 0.55, -0.03, -0.9, 0.25, 0.43, 0.52, 0, 0.86]],
    [SIDE, [-0.14, 0.69, 0.45, -0.41, 0.5, -0.45, -0.7, 0, 0.75]],
    [BEHIND, [-0.42, 0.98, -0.08, -0.6, 0.8, 0, 0, 0, 1]],
    [spread, [-0.5, 0.76, 0.24, -1, 0.1, 0.2, 0, 0, 1]],
    [pose, [-0.52, 0.79, 0.28, -1, 0.15, 0.2, 0, 0, 1]],
  ]),
};
// 上半身往前、往旁邊傾
const LEAN = track([[0.05, [0, 0]], [hold[0], [0.1, 0.14]], [hold[1], [0.11, 0.15]], [SIDE, [0.08, 0]], [BEHIND, [0, 0]], [spread, [0.1, 0]], [pose, [0.12, 0]]]);
// 頭的角度。轉回正面時臉先轉過來
const HEAD = track([[0.05, [0, 0, 0]], [hold[0], [-0.08, 0.38, 0.1]], [hold[1], [-0.08, 0.38, 0.1]], [SIDE, [-0.24, -0.12, -0.03]], [BEHIND, [0, 0, 0.04]], [turning(1.55 * PI), [0.08, 0.4, 0]], [spread, [0.08, 0, 0]]]);
// 頭髮往哪個方向飄、飄多高（弧度）：一直拖在轉動的後面，停下來之後晃回去
const HAIR = track([[0.1, [0, 0]], [hold[0], [-0.13, 0.07]], [hold[1], [-0.1, 0.05]], [SIDE, [-0.17, -0.27]], [BEHIND, [0.85, -0.12]], [spread, [1, 0]], [pose, [0.6, 0]], [2.55, [-0.12, 0]], [2.8, [0.04, 0]], [seconds, [0, 0]]]);
const FACE = track([
  // serious, smile, grin, angry, mouthA
  [0.05, [0.6, 0, 0, 0, 0.5]], [hold[0], [0, 0.3, 0, 0, 1]], [hold[1], [0, 0.3, 0, 0, 1]], [SIDE, [0, 0, 0.5, 0, 0.5]], [BEHIND, [0, 0, 0.3, 0, 0.3]], [turning(1.7 * PI), [0, 0, 0.7, 0, 0.6]], [spread, [0, 0, 0.7, 0, 0.9]], // 最後和雪菜看起來是同一個表情。她的 serious 眉毛壓得比較低，會顯得兇，所以不用
]);
export const faceAt = (t) => {
  const [serious, smile, grin, angry, mouthA] = FACE(t);
  return { blink: 0, serious, smile, grin, angry, mouthA };
};
// 鏡頭：看的位置 x、y，距離，往上抬多少
const LENS = track([[0.05, [0, 0.93, 2.15, 0]], [hold[0], [0, 0.93, 1.85, 0]], [hold[1], [0, 0.93, 1.83, 0]], [SIDE, [0.03, 0.95, 1.8, 0]], [BEHIND, [0.02, 0.98, 2.2, 0]], [spread, [0, 0.97, 2, 0.14]], [pose, [0, 0.97, 1.92, 0.14]], [seconds, [0, 0.97, 1.86, 0.14]]]);
// 水浪：左右的範圍（0 為畫面左邊）、最低與最高的浪尖（畫面高度的比例）、浪尖的數量、往右越來越高的程度
const WAVES = track([
  [eased(open - RISE), [0.1, 0.5, 0.02, 0.06, 2, 1]], [SIDE, [0.14, 0.8, 0.1, 0.36, 2, 1]], [BEHIND, [0.05, 0.86, 0.1, 0.55, 3, 1]], [turning(1.5 * PI), [-0.02, 1.05, 0.16, 0.5, 4, 0.5]],
  [spread, [-0.02, 1.02, 0.2, 0.36, 5, 0]], [pose, [-0.04, 1.04, 0.22, 0.32, 4.6, 0]], [seconds, [-0.04, 1.04, 0.22, 0.31, 4.4, 0]],
]);
export const waveAt = (t) => {
  const [from, to, low, high, teeth, ramp] = WAVES(t);
  return { shown: t > open - RISE, from, to, low, high, teeth, ramp };
};

// 卡通水浪：浪尖往右捲的鋸齒。邊緣是白色的浪花，裡面一層一層由淺到深。flow 讓浪尖往右前進
const WAVE = `
  float x = vUv.x; float y = vUv.y * 0.8;
  float s = (x - 0.16 * y * y / max(high, 0.05) - from) / (to - from);
  float k = s * teeth - flow; float cell = floor(k); float beat = k - cell;
  float rise = mix(mix(0.35, 1.0, hash(vec2(cell, seed))), clamp((cell + 1.0 + flow) / teeth, 0.0, 1.0), ramp);
  float line = mix(low, high, rise) * mix(mix(0.42, 0.55, beat), 1.0, pow(beat, 1.9)) * smoothstep(0.0, 0.3, s + 0.3 * (1.0 - ramp)) * smoothstep(1.0, 0.985, s);
  float inner = line - y;
  float d = inner + (noise(vec2(x * 16.0 + seed - time * 1.5, y * 12.0 + time * 2.0)) - 0.5) * 0.05;
  float foam = 0.018 + 0.03 * noise(vec2(x * 34.0 - time * 3.0, y * 26.0 + seed)) * step(0.5, beat);
  vec3 water = d > 0.2 ? vec3(0.02, 0.16, 0.55) : d > 0.11 ? vec3(0.03, 0.32, 0.78) : d > 0.05 ? vec3(0.1, 0.52, 0.93) : vec3(0.35, 0.78, 1.0);
  water = mix(water, vec3(0.62, 0.9, 1.0), step(abs(fract(d * 9.0 + 0.3) - 0.5), 0.05) * step(0.06, d) * 0.7);
  water = mix(water, vec3(1.0), step(inner, foam));
  c = vec4(mix(water, vec3(0.5, 0.8, 1.0), haze), step(0.0, inner) * step(0.0, s) * step(s, 1.0) * 0.95);`;
const FOV = 34;
const HALF = Math.tan(THREE.MathUtils.degToRad(FOV / 2));

export function createShizuku({ scene, camera, hero, mesh, kit, shapesOut }) {
  const arms = Object.entries(HANDS).map(([side, at]) => ({ arm: createArm(mesh, side), at, left: side === '左' }));
  const bone = (name) => mesh.bones.get(name);
  const watch = createGaze(mesh, camera);
  // 一層在身後（depth 為 null），兩層在身前
  const layers = [
    { seed: 3.7, haze: 0.45, order: 1, depth: null, shift: -0.05, tall: 1.12, pace: 0.7 },
    { seed: 1.3, haze: 0.12, order: 5, depth: 0.8, shift: 0.025, tall: 1, pace: 1 },
    { seed: 8.1, haze: 0, order: 6, depth: 0.7, shift: -0.06, tall: 0.66, pace: 1.4 },
  ].map((layer) => {
    const uniforms = Object.fromEntries(Object.entries({ from: 0, to: 1, low: 0, high: 0, teeth: 1, ramp: 1, flow: 0, seed: layer.seed, haze: layer.haze }).map(([name, value]) => [name, { value }]));
    const plane = kit.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), kit.shader(WAVE, uniforms, { depthTest: layer.depth === null })), layer.order);
    return { ...layer, plane };
  });
  const drops = kit.swarm(SHAPES.drop(), 160, { order: 7, depth: false });
  const bubbles = kit.swarm(SHAPES.bubble(), 50, { order: 7, depth: false });
  const light = new THREE.PointLight('#5fc4ff', 0, 3, 1.2);
  light.position.set(0.3, 0.45, 0.6);
  scene.add(light);

  const turned = V();
  const UP = V(0, 1, 0);
  const around = (x, y, z, yaw) => V(x, y, z).applyAxisAngle(UP, yaw);
  const [spin, base, parent] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  const LOCKS = [...['右', '中', '左'].flatMap((side) => [[`${side}後髪１`, 0.55], [`${side}後髪２`, 1]]), ...['左髪２', '左髪３', '左髪４', '左髪５'].map((name, i) => [name, 1.1 + 0.3 * i])];
  function blow(t, yaw) {
    const [x, z] = HAIR(t);
    const angle = Math.hypot(x, z);
    turned.set(x, 0, z).applyAxisAngle(UP, yaw);
    const axis = angle > 1e-4 ? V(-turned.z, 0, turned.x).normalize() : V(0, 0, 1);
    bone('頭').getWorldQuaternion(base);
    for (const [name, share] of LOCKS) { // 越末端偏越多
      const lock = bone(name);
      lock.parent.updateWorldMatrix(true, false);
      lock.parent.getWorldQuaternion(parent).invert();
      lock.quaternion.copy(parent).multiply(spin.setFromAxisAngle(axis, Math.min(2.1, angle * share))).multiply(base);
      lock.updateWorldMatrix(false, true);
    }
  }

  let stage = 0;
  let owed = 0;
  let aspect = 16 / 9;
  let wide = 1; // 畫面較窄時，視角放寬幾倍
  // 畫面上的位置（0..1，左下為原點）換成鏡頭前 depth 的世界座標
  const onScreen = (x, y, depth) => V((x * 2 - 1) * depth * HALF * wide * aspect, (y * 2 - 1) * depth * HALF * wide, -depth).applyMatrix4(camera.matrixWorld);
  // 依螢幕比例調整，水浪和身體的相對位置才會一樣
  function fitted(t) {
    const wave = waveAt(t);
    const tall = (y) => Math.max(0.01, 0.5 - (0.5 - y) / wide);
    const share = lerp(1, Math.min(1, 1.78 / aspect), wave.ramp);
    const across = (x) => 0.5 + (x - 0.5) * share;
    return { ...wave, from: across(wave.from), to: across(wave.to), low: tall(wave.low), high: tall(wave.high) };
  }
  function splash(wave, power) {
    const s = Math.random() ** lerp(1, 0.6, wave.ramp);
    const x = lerp(wave.from, wave.to, s);
    const y = lerp(wave.high * 0.85, lerp(wave.low, wave.high, s) * 0.95, wave.ramp);
    const middle = Math.abs(x - 0.5) * aspect < 0.36; // 臉在中間，不要噴到臉上
    if (middle && wave.ramp < 0.8) return;
    const away = wave.ramp < 0.8 && x < 0.5 ? -1 : 1; // 正面時往兩旁飛
    const near = Math.random() ** 2;
    const one = {
      at: onScreen(x, y, 0.75), speed: V(away * (0.15 + Math.random() * 0.35 * power), (middle ? 0.12 : 0.35 + Math.random() * 0.5) * power, 0), gravity: 1.6,
      size: 0.004 + near * 0.012, life: 0.45 + Math.random() * 0.45, color: pick(), turn: (Math.random() - 0.5) * 1.2, grow: 'hold',
    };
    (Math.random() < 0.8 ? drops : bubbles).add(one);
  }

  return {
    reset() {
      stage = owed = 0;
    },

    act(player, t) {
      player.aim = 0;
      player.spin = yawAt(t);
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t, dt) {
      const yaw = yawAt(t);
      const [forward, side] = LEAN(t);
      bone('上半身').rotateX(forward);
      bone('上半身').rotateZ(side);
      bone('頭').rotation.set(...HEAD(t));
      hero.group.updateMatrixWorld(true);
      for (const { arm, at, left } of arms) {
        const [x, y, z, ux, uy, uz, px, py, pz] = at(t);
        const palm = around(px, py, pz, yaw).normalize();
        const up = around(ux, uy, uz, yaw);
        up.addScaledVector(palm, -up.dot(palm)).normalize();
        const thumb = left ? palm.clone().cross(up) : up.clone().cross(palm);
        arm.reach(around(x, y, z, yaw), { up, side: thumb, spread: 1, out: yaw });
      }
      blow(t, yaw);

      const wave = fitted(t);
      light.intensity = 0.8 * clamp01((t - open + 0.05) / 0.1);
      if (!wave.shown) return;
      owed += dt * lerp(75, 45, clamp01((t - spread) / 0.5));
      for (; owed >= 1; owed--) splash(wave, 1);
      if (stage === 0 && t >= open - 0.03) {
        stage = 1;
        for (let i = 0; i < 26; i++) splash(wave, 1.2);
      }
      if (stage === 1 && t >= spread - 0.12) { // 雙手張開，水花往上濺
        stage = 2;
        for (let i = 0; i < 44; i++) splash(wave, 1.35);
        shapesOut(14, 1.4);
      }
    },

    look(t, ratio) {
      aspect = ratio;
      wide = Math.max(1, 1.7 / aspect);
      const [x, y, z, lift] = LENS(t);
      const kick = 0.012 * (Math.exp(-Math.abs(t - open - 0.02) * 16) + Math.exp(-Math.abs(t - spread + 0.06) * 16)); // 水浪出現、雙手張開的瞬間震一下
      camera.position.set(x + kick * Math.sin(t * 83), y - 0.03 + lift + kick * Math.cos(t * 71), z);
      camera.lookAt(x, y, 0);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(HALF * wide));
      camera.updateMatrixWorld(true);
      watch();

      const wave = fitted(t);
      const rise = throwBack(clamp01((t - open + RISE) / RISE));
      for (const { plane, depth, shift, tall, pace } of layers) {
        plane.visible = wave.shown;
        const far = depth ?? z + 0.75;
        plane.position.copy(onScreen(0.5, 0.5, far));
        plane.quaternion.copy(camera.quaternion);
        plane.scale.set(far * HALF * wide * aspect, far * HALF * wide, 1);
        const edge = Math.abs(shift) * (1 - wave.ramp); // 橫過整個畫面時，兩邊不能露出空隙
        const set = { from: wave.from + shift - edge, to: wave.to + shift + edge, low: wave.low * tall * 0.8 * rise, high: wave.high * tall * 0.8 * rise, teeth: wave.teeth, ramp: wave.ramp, flow: Math.max(0, t - back) * 0.9 * pace };
        for (const [name, value] of Object.entries(set)) plane.material.uniforms[name].value = value;
      }
    },

    dispose: () => light.removeFromParent(),
  };
}
