// 雪菜的發動動畫，依照分鏡：舉手召喚小火 → 往畫面右邊揮，火跟著手 → 全身轉一圈揮回左邊，火繞成火環、拖成一道火焰波 → 火浪撲向鏡頭。
import * as THREE from 'three';
import { ease } from '../anim/motion.js';
import { clamp, clamp01, lerp } from '../math.js';
import { createArm, throwBack } from './cutin-arm.js';
import { SHAPES } from './powers/shapes.js';

// 火點燃（同時轉成彩色）、往右揮、轉一圈揮回左邊（火浪同時開始撲向鏡頭，到快結束才停）、招式名出現、結束
export const TIMING = { open: 0.55, push: 1, sweep: 1.5, pose: 2.25, seconds: 3, sound: 'cutinSetsuna' };
const { open, push, sweep, seconds } = TIMING;
const GROW = 1.9; // 手臂放大幾倍
const SWING = 0.24; // 往右揮要多久
const SPIN = 0.6; // 轉一圈揮回來要多久
const ROUND = 2 * Math.PI;
// 眼睛的骨頭以頭的中心為軸，轉一點瞳孔就移動很多：實際只要轉視線角度的這個比例，再多瞳孔會跑出眼眶
export const GAZE = { share: 0.28, most: 0.2 };

const V = (x, y, z) => new THREE.Vector3(x, y, z);
const HOT = ['#ff5a2b', '#ffb02e', '#e94c53', '#ffe08a'];
const hot = () => HOT[Math.floor(Math.random() * HOT.length)];
const span = (from, length, t) => clamp01((t - from) / length);
const swing = (from, t) => throwBack(span(from, SWING, t));
// 轉圈的進度：一開始就很快，最後平順停下，不衝過頭
const roundAt = (t) => { const x = span(sweep, SPIN, t) ** 0.8; return x * x * (3 - 2 * x); };
const middle = (x) => 4 * x * (1 - x); // 中途最大，頭尾是 0

// 一直是充滿熱情的笑臉，揮出火焰波時喊得更大聲
export const faceAt = (t) => ({
  blink: 0,
  grin: 0.7,
  serious: 0.5 * ease(push, push + 0.1, t),
  mouthA: lerp(0.45, 0.6, ease(open, open + 0.08, t)) + 0.3 * ease(sweep, sweep + 0.12, t),
});

// 手腕的位置，由三個定點之間的弧線揮過去。揮動時經過身體前方
const HANDS = { up: V(-0.4, 1.0, 0.2), right: V(0.36, 0.78, 0.34), left: V(-0.5, 0.79, 0.24) };
const arc = (from, by, to, x) => V().addScaledVector(from, (1 - x) ** 2).addScaledVector(by, 2 * x * (1 - x)).addScaledVector(to, x * x);
export function handAt(t) {
  if (t < push) return arc(V(-0.2, 0.55, 0.25), V(-0.42, 0.75, 0.35), HANDS.up, throwBack(span(0.08, 0.3, t)));
  if (t < sweep) return arc(HANDS.up, V(-0.15, 0.8, 0.62), HANDS.right, swing(push, t));
  // 手臂伸直，繞著身體轉一圈：經過前面時低、經過背後時高，不擋臉
  const x = roundAt(t);
  const [from, to] = [HANDS.right, HANDS.left];
  const angle = lerp(Math.atan2(from.x, from.z), Math.atan2(to.x, to.z) - ROUND, x);
  const far = lerp(Math.hypot(from.x, from.z), Math.hypot(to.x, to.z), x) + 0.08 * middle(x);
  return V(far * Math.sin(angle), lerp(from.y, to.y, x) - (Math.cos(angle) > 0 ? 0.2 : 0.13) * Math.cos(angle) * Math.min(1, 2 * middle(x)), far * Math.cos(angle));
}
// 身體面向的角度：正面偏右 → 側面 → 正面
export const yawAt = (t) => lerp(lerp(0.3, 1, swing(push - 0.03, t)), -0.12, roundAt(t));
// 揮回來時，全身再多轉這麼多
export const spinAt = (t) => -ROUND * roundAt(t);
// 火焰波畫出來的比例，以及撲到鏡頭前的程度
export const waveAt = (t) => ({ drawn: 1 - (1 - span(sweep, 0.5, t)) ** 2, near: ease(sweep, seconds - 0.2, t) });

// 一格一格的卡通火焰：外圈紅、中間橘、裡面黃
const BANDS = `vec3 fire = heat > 0.74 ? vec3(1.0, 0.93, 0.62) : heat > 0.5 ? vec3(1.0, 0.62, 0.07) : heat > 0.24 ? vec3(1.0, 0.2, 0.02) : vec3(0.72, 0.02, 0.05);`;
const SMALL = `
  vec2 p = vUv * 2.0 - 1.0; float y = vUv.y;
  float x = p.x + (noise(vec2(p.x * 1.4 + 3.0, p.y * 1.5 - time * 3.4)) - 0.5) * 1.0 * y * y + 0.1 * sin(time * 9.0 + y * 5.0) * y;
  float wide = 0.62 * sqrt(clamp(y * 4.5, 0.0, 1.0)) * pow(1.0 - y, 0.8);
  wide += 0.2 * y * (1.0 - y) * step(0.5, noise(vec2(p.x * 3.0, y * 4.0 - time * 5.0)));
  float inside = 1.0 - abs(x) / max(wide, 0.001);
  float heat = inside * (1.15 - y);
  ${BANDS}
  c = vec4(fire, step(0.0, inside) * show);`;
// u 由右（0）到左（1）。火舌往左邊捲，越左邊越高
const WAVE = `
  float u = vUv.x; float y = vUv.y;
  float lean = u - y * 0.16;
  float beat = fract(lean * tongues - time * 1.1 + seed);
  float cell = floor(lean * tongues - time * 1.1 + seed);
  float lick = pow(beat, 1.7) * (0.65 + 0.35 * hash(vec2(cell, seed)));
  float ragged = (noise(vec2(u * 9.0 - time * 2.0, y * 5.0 - time * 4.0 + seed)) - 0.5) * 0.16;
  float body = mix(0.13, 0.44, smoothstep(0.25, 1.0, u));
  float high = (body + lick * mix(0.2, 0.6, smoothstep(0.3, 0.95, u)) + ragged) * smoothstep(0.0, 0.1, u) * smoothstep(1.0, 0.93, u);
  high *= smoothstep(drawn + 0.02, drawn - 0.16, u);
  float inside = high > 0.02 ? 1.0 - y / high : -1.0;
  float heat = inside * 0.95 + (noise(vec2(u * 12.0, y * 7.0 - time * 5.0)) - 0.5) * 0.28;
  ${BANDS}
  c = vec4(fire, step(0.0, inside) * show);`;

export function createSetsuna({ scene, camera, mesh, kit, shapesOut }) {
  const arm = createArm(mesh);
  const bone = (name) => mesh.bones.get(name);
  const small = kit.add(new THREE.Mesh(new THREE.PlaneGeometry(1, 1.5).translate(0, 0.62, 0), kit.shader(SMALL)), 5);
  // 三層火浪，前面的一層撲得最近
  const waves = [[7, 0.2, 0.82, 4], [6, 0.6, 1, 5], [4.4, 0.1, 1.2, 6]].map(([tongues, seed, size, order]) => {
    const plane = kit.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 1).rotateY(Math.PI).translate(0, 0.5, 0), kit.shader(WAVE, { tongues: { value: tongues }, seed: { value: seed }, drawn: { value: 0 } }, { depthTest: false })), order);
    return { plane, size };
  });
  const flames = kit.swarm(SHAPES.flame(), 110, { order: 4 });
  const sparks = kit.swarm(SHAPES.spark(), 90, { order: 7, depth: false });
  const light = new THREE.PointLight('#ff7a2e', 0, 3, 1.2);
  scene.add(light);
  // 眼睛轉向鏡頭。原始姿勢的眼睛朝正前方
  const gaze = V();
  function watch() {
    for (const name of ['右目', '左目']) {
      const eye = bone(name);
      eye.parent.worldToLocal(gaze.copy(camera.position)).sub(eye.position);
      eye.rotation.set(clamp(-Math.atan2(gaze.y, Math.hypot(gaze.x, gaze.z)) * GAZE.share, GAZE.most / 2), clamp(Math.atan2(gaze.x, gaze.z) * GAZE.share, GAZE.most), 0, 'YXZ');
      eye.updateWorldMatrix(false, true);
    }
  }
  let stage = 0;
  let owed = 0;
  const last = V();

  // 在指尖上方；往右推的時候移到手的前面；揮回來時壓低到胸口，不從臉前面經過
  const fireAt = (forward, low) => arm.palm().addScaledVector(arm.fingers(), lerp(lerp(0.13, 0.02, forward), 0.03, low)).add(V(0.17 * forward, -0.06 * low, 0));

  return {
    reset() {
      stage = 0;
      owed = 0;
      bone('右腕').scale.setScalar(1);
      handAt(0).toArray().forEach((n, i) => last.setComponent(i, n));
    },

    act(player, t) {
      player.aim = yawAt(t);
      player.spin = spinAt(t);
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    move(t, dt) {
      const [right, left] = [swing(push, t), roundAt(t)];
      bone('上半身').rotateX(0.1 * right * (1 - left) + 0.12 * left);
      bone('上半身').rotateZ(-0.06 * right * (1 - left) + 0.1 * left);
      bone('頭').rotateY(-0.42 * right * (1 - left) + 0.1 * left - 0.5 * Math.sin(yawAt(t) + spinAt(t)) * middle(left)); // 臉轉回來一點，眼睛才看得到鏡頭
      bone('頭').rotateZ(0.07 * (1 - right) - 0.07 * left);
      bone('頭').rotateX(-0.08 * (1 - right) - 0.06 * left);
      bone('上半身').updateWorldMatrix(true, true);

      // 掌心：朝鏡頭 → 往右推 → 經過身體前方翻過去，手背朝鏡頭
      const angle = lerp(lerp(0.15, 1.25, right), 3.5 - ROUND, left);
      const palm = V(Math.sin(angle), 0, Math.cos(angle));
      const up = V(-0.18, 1, 0).lerp(V(0.55, 0.8, 0.15), right); // 手指的方向
      if (left > 0) {
        const out = lerp(1.3, -1.45 - ROUND, left);
        const long = lerp(0.57, 0.86, left) + 0.3 * middle(left);
        up.set(long * Math.sin(out), lerp(0.8, 0.55, left), long * Math.cos(out));
      }
      up.addScaledVector(palm, -up.dot(palm));
      arm.reach(handAt(t), { up, side: up.clone().cross(palm), grow: lerp(1.2, GROW, ease(0.05, 0.35, t)), spread: throwBack(span(0.24, 0.16, t)), out: spinAt(t) });

      // 小火：在手的上方點燃，跟著手揮，揮回來時化成火焰波
      const at = fireAt(clamp01(right * (1 - left)), clamp01(left * 3));
      const lit = throwBack(span(open - 0.02, 0.2, t));
      const spent = ease(sweep + SPIN * 0.7, sweep + SPIN + 0.1, t);
      small.visible = t > open - 0.02 && spent < 1;
      small.position.copy(at);
      small.quaternion.copy(camera.quaternion);
      small.rotateZ(-0.35 * right * (1 - left) + 0.5 * left);
      small.scale.setScalar(Math.max(0.001, lerp(0.2, 0.23, right) * lit * (1 - spent)));
      small.material.uniforms.show.value = 1;
      light.position.copy(at).add(V(0, 0, 0.15));
      light.intensity = (t > open ? 1 : 0) * (0.9 + 0.12 * Math.sin(t * 40) + 0.5 * ease(sweep, seconds, t));

      // 火花與火舌：揮得越快噴得越多
      if (t > open) {
        const pace = Math.min(6, at.distanceTo(last) / Math.max(dt, 1e-3));
        owed += dt * (25 + 45 * pace) * (spent < 1 ? 1 : 0);
        for (; owed >= 1; owed--) {
          const spot = last.clone().lerp(at, Math.random()).add(V((Math.random() - 0.5) * 0.1, Math.random() * 0.12, right > 0 && left < 0.05 ? -0.75 : 0)); // 往右揮時，火舌留在頭後面，不擋臉
          flames.add({ at: spot, speed: V((Math.random() - 0.5) * 0.4, (0.3 + Math.random() * 0.5) * (left > 0 ? 0.25 : 1), 0), size: 0.03 + Math.random() * 0.055, life: 0.25 + Math.random() * 0.3 + (left > 0 ? 0.15 : 0), color: hot(), turn: (Math.random() - 0.5) * 0.7 });
          if (Math.random() < 0.4) sparks.add({ at: spot, speed: V((Math.random() - 0.5) * 1.4, Math.random() * 1.6, Math.random() * 0.5), drag: 1.5, size: 0.012 + Math.random() * 0.016, life: 0.6, color: '#ffd75e', spin: 4 });
        }
      }
      last.copy(at);
      if (stage === 0 && t >= open) {
        stage = 1;
        sparks.burst(at, 22, { out: 1.3, up: 1.2, drag: 1.5, size: 0.028, life: 0.6, color: '#ffd75e', spin: 5 });
      }
      if (stage === 1 && t >= sweep + 0.1) {
        stage = 2;
        shapesOut(14, 1.4);
      }
      // 火浪上飛散的火星，避開臉
      if (t > sweep + SPIN && Math.random() < dt * 40) sparks.add({ at: V((Math.random() < 0.5 ? -1 : 1) * (0.28 + Math.random() * 0.4), 0.72, 0.55 + Math.random() * 0.2), speed: V(-0.1 - Math.random() * 0.3, 0.7 + Math.random(), 0.2), size: 0.012 + Math.random() * 0.02, life: 0.7, color: hot(), spin: 5 });
    },

    // 鏡頭跟著手左右甩，轉圈時拉遠讓火環入鏡，最後慢慢推近，不晃動
    look(t, aspect) {
      const [right, left] = [swing(push, t), roundAt(t)];
      const { drawn, near } = waveAt(t);
      const fov = 34;
      const x = lerp(lerp(-0.12, 0.24, right), -0.07, left);
      const y = lerp(lerp(1.13, 1.0, right), 0.97, left);
      const z = lerp(lerp(1.85 - 0.1 * t, 1.55, right), 1.62 - 0.14 * near, left) + 0.5 * middle(left);
      const shake = t < push ? 0.012 * Math.exp(-Math.abs(t - open - 0.03) * 16) : 0; // 只在點火的瞬間震一下
      camera.position.set(x + shake * Math.sin(t * 83), y - 0.03 + shake * Math.cos(t * 71), z);
      camera.lookAt(x, y, 0);
      camera.rotateZ(lerp(lerp(0.04, -0.09, right), 0.05, left));
      const spread = Math.tan(THREE.MathUtils.degToRad(fov / 2)) * Math.max(1, 1.7 / aspect);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(spread));

      watch();

      // 火浪固定在鏡頭前，才能不論螢幕比例都剛好橫過畫面下方
      waves.forEach(({ plane, size }, i) => {
        plane.visible = drawn > 0;
        const depth = lerp(1.0, 0.42, near) - i * 0.04;
        const half = depth * spread; // 這個距離下，畫面高度的一半
        const grown = lerp(0.42, 1, near) * (i === 1 ? 1 : ease(sweep, sweep + 0.7, t)) * size;
        plane.position.set(lerp(-0.12, 0, near) * half * aspect, -half * (0.84 + 0.05 * i), -depth).applyMatrix4(camera.matrix.compose(camera.position, camera.quaternion, camera.scale));
        plane.quaternion.copy(camera.quaternion);
        plane.scale.set(Math.max(0.001, half * aspect * lerp(0.72, 1.12, near)), Math.max(0.001, half * 1.35 * grown), 1);
        plane.material.uniforms.drawn.value = 0.1 + drawn * 1.1;
      });
    },

    dispose: () => light.removeFromParent(),
  };
}
