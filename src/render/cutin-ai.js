// 愛的發動動畫，依照分鏡：舉起食指，在胸前畫一個發光的愛心 → 瞇眼大笑，雙手比愛心 → 雙手往前推，發光的愛心往鏡頭飛，一路變大到飛出畫面，跟著飛出實心的小愛心。
// 世界座標：+X 為畫面右邊、+Z 朝鏡頭，她的右手在畫面左邊。
import * as THREE from 'three';
import { curve, ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import { createArm } from './cutin-arm.js';
import { createGaze } from './cutin-gaze.js';
import { heart } from './powers/props.js';
import { heartShape } from './powers/shapes.js';

// 開始畫（同時轉成彩色）、畫到右半邊、畫完、雙手比出愛心、往前推、招式名出現、大愛心飛出畫面、結束
export const TIMING = { open: 0.3, half: 1, done: 1.35, love: 1.7, send: 1.82, pose: 2.3, gone: 2.45, seconds: 3, burst: 9 }; // burst：不用共用的飛散圖案，只有自己的小愛心
const { open, half, done, love, send, pose, gone, seconds } = TIMING;
const PUSHED = send + 0.16; // 雙手推到底
const SENT = send + 0.4; // 小愛心散開到定位

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
// 多個數字一起沿著時間平順變化：[[秒, [數字…]], …]
const track = (points) => {
  const parts = points[0][1].map((_, i) => curve(points.map(([at, values]) => [at, values[i]])));
  return (t) => parts.map((part) => part(t));
};

// 身體轉的角度、往前傾。畫到右半邊時轉過去，手才伸得到
const BODY = track([[0.05, [0, 0]], [open, [0, 0.14]], [0.55, [0, 0.14]], [half, [0.35, 0.14]], [done, [0, 0.14]], [love, [0, 0]], [send, [0, -0.05]], [PUSHED, [0, 0.15]], [PUSHED + 0.25, [0, 0.1]]]);
const HEAD = track([[0.05, [0, 0.03]], [open, [-0.1, 0.03]], [done, [-0.1, 0.03]], [love, [-0.02, -0.09]], [send, [0.03, -0.09]], [PUSHED, [-0.12, -0.09]]]); // 抬頭、歪頭
const LENS = track([ // 鏡頭的高度、距離
  [0, [0.94, 1.62]], [0.1, [0.94, 1.6]], [open, [0.885, 1.64]], [done, [0.885, 1.6]], [love, [0.885, 1.56]], [send, [0.885, 1.56]], [SENT, [0.915, 1.72]], [seconds, [0.915, 1.66]],
]);
const REST = { at: V(0.19, 0.46, 0.08), up: V(0.15, -1, 0.05), side: V(0, 0, 1) }; // 垂著的左手，右手為鏡像
// 比愛心時，雙手指尖相碰的高度、前後：先在胸前比好，往後收一點，再往前推
const HANDS = track([[love, [0.745, 0.2]], [send, [0.735, 0.17]], [PUSHED, [0.765, 0.3]], [PUSHED + 0.25, [0.76, 0.285]]]);
export const handsAt = (t) => V(0, ...HANDS(t));

export function faceAt(t) {
  const joy = ease(done + 0.06, love - 0.08, t);
  return { blink: 0, smile: 0.25 * (1 - joy), mouthA: lerp(0.45, 0.9, joy), happy: joy, grin: 0.4 * joy };
}

const DRAWN = curve([[open, 0], [0.55, 0.2], [half, 0.7], [done, 1]]);
// 發光的愛心：中心的高度與前後、半徑、線的粗細，以及畫了多少。雙手推出去之前停在原地，之後越來越大，直到整條線都在畫面外
export function heartAt(t) {
  const flown = clamp01((t - send - 0.04) / (gone - send - 0.04));
  const size = 0.1 * 18 ** (flown ** 0.9);
  return { shown: t > open && flown < 1, drawn: DRAWN(t), y: lerp(0.728, 0.915, ease(0, 0.6, flown)), z: lerp(0.29, 0.42, ease(0, 0.4, flown)), size, wide: 0.007 * (size / 0.1) ** 0.65 };
}

const STEPS = 160;
const OUTLINE = heartShape().getSpacedPoints(STEPS).map(({ x, y }) => ({ x: x * 1.12, y })); // 由尖端開始，先往畫面左邊。照手稿，比遊戲裡的愛心寬一點
// 畫到 drawn 時，線的末端（半徑 1）
export function tipAt(drawn) {
  const i = Math.min(STEPS - 1, Math.floor(clamp01(drawn) * STEPS));
  const [a, b, part] = [OUTLINE[i], OUTLINE[i + 1], clamp01(drawn) * STEPS - i];
  return { x: lerp(a.x, b.x, part), y: lerp(a.y, b.y, part) };
}

// 發光的線：貼圖記錄每一點離愛心的線多遠（R）、最近的地方是畫到幾成（G），由著色器決定顏色與光暈，畫到一半也適用
const [CELLS, SPAN] = [256, 1.7]; // 貼圖的邊長、涵蓋的範圍（愛心的半徑為 1）
function glowing() {
  const data = new Uint16Array(CELLS * CELLS * 4);
  const place = (n) => (((n + 0.5) / CELLS) * 2 - 1) * SPAN;
  for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS / 2; i++) { // 左右對稱，只算左半邊
    const [x, y] = [place(i), place(j)];
    let [near, where] = [Infinity, 0];
    for (let k = 1; k <= STEPS / 2; k++) {
      const [a, b] = [OUTLINE[k - 1], OUTLINE[k]];
      const [dx, dy] = [b.x - a.x, b.y - a.y];
      const u = clamp01(((x - a.x) * dx + (y - a.y) * dy) / (dx * dx + dy * dy));
      const far = Math.hypot(x - a.x - dx * u, y - a.y - dy * u);
      if (far < near) [near, where] = [far, (k - 1 + u) / STEPS];
    }
    for (const [column, at] of [[i, where], [CELLS - 1 - i, 1 - where]]) data.set([near, at, 0, 1].map(THREE.DataUtils.toHalfFloat), (j * CELLS + column) * 4);
  }
  const map = new THREE.DataTexture(data, CELLS, CELLS, THREE.RGBAFormat, THREE.HalfFloatType);
  map.magFilter = map.minFilter = THREE.LinearFilter;
  map.needsUpdate = true;
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2 * SPAN, 2 * SPAN), new THREE.ShaderMaterial({
    uniforms: { map: { value: map }, traced: { value: 0 }, wide: { value: 0.07 }, halo: { value: 0.3 }, start: { value: new THREE.Vector2(OUTLINE[0].x, OUTLINE[0].y) }, tip: { value: new THREE.Vector2() } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform sampler2D map; uniform float traced; uniform float wide; uniform float halo; uniform vec2 start; uniform vec2 tip; varying vec2 at;
      void main() {
        vec4 near = texture2D(map, at / ${(2 * SPAN).toFixed(2)} + 0.5);
        float far = near.g <= traced ? near.r : min(distance(at, start), distance(at, tip)); // 還沒畫到的地方，只算到兩端的距離
        float soft = fwidth(at.x) * 1.2;
        float line = 1.0 - smoothstep(wide - soft, wide + soft, far);
        float core = 1.0 - smoothstep(wide * 0.15, wide * 0.85, far);
        float away = max(0.0, far - wide * 0.7);
        float edge = 1.0 - smoothstep(1.2, ${SPAN.toFixed(2)}, max(abs(at.x), abs(at.y)));
        float light = (0.85 * exp(-away / (halo * 0.22)) + 0.4 * exp(-away / (halo * 0.75))) * edge;
        vec3 body = mix(vec3(1.0, 0.86, 0.2), vec3(1.0, 1.0, 0.9), core);
        // 預乘的透明度：線是實的，光暈大多用加的，周圍才會亮起來
        gl_FragColor = vec4(mix(vec3(1.0, 0.72, 0.12) * light, body, line), max(line, light * 0.55));
      }`,
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, toneMapped: false,
  }));
  mesh.name = '發光的愛心';
  mesh.userData.dispose = () => map.dispose();
  return mesh;
}

// 跟著飛出去的實心小愛心，散開到定位時的位置：[x, y, z, 大小, 傾斜]。避開臉與左下的招式名
const SMALL = [
  [-0.5, 1.1, 0.2, 0.28, 0.35], [0.5, 1.13, 0.2, 0.24, -0.3], [-0.62, 0.92, 0.1, 0.2, 0.2], [0.58, 0.9, 0.35, 0.3, -0.35], [0.4, 0.75, 0.4, 0.18, -0.15],
  [-0.82, 0.92, 0, 0.22, 0.25], [0.74, 1.03, 0, 0.2, 0.15], [-0.74, 1.07, -0.1, 0.18, -0.2], [0.6, 0.73, 0.2, 0.15, 0.25], [-0.66, 1.24, -0.1, 0.16, -0.15],
];
const FAR = curve([[SENT, 1], [pose, 1.06], [seconds, 1.17]]); // 到定位後繼續慢慢往外、往鏡頭飄
export function smallAt(i, t) {
  const [x, y, z, size, tilt] = SMALL[i];
  const out = clamp01((t - PUSHED + 0.06 - 0.012 * (i % 4)) / (SENT - PUSHED + 0.024));
  if (out === 0) return null;
  const far = FAR(t);
  const at = handsAt(t).lerp(V(x * far, 0.95 + (y - 0.95) * far, z + (far - 1) * 0.5), 1 - (1 - out) ** 3);
  const sway = 0.12 * Math.sin(t * 5 + i * 2);
  return { at, size: size * ease(0, 0.6, out), quaternion: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, (tilt + sway) * 1.2, tilt + sway)) };
}

const FINGERS = ['人指', '中指', '薬指', '小指'];

export function createAi({ camera, hero, mesh, kit }) {
  const bone = (name) => mesh.bones.get(name);
  const where = (name) => bone(name).getWorldPosition(V());
  // 把一節骨頭轉到讓它的下一節朝世界座標的 way
  const [world, swing, parent] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  function aim(name, next, way) {
    const part = bone(name);
    const now = where(next).sub(where(name)).normalize();
    part.getWorldQuaternion(world).premultiply(swing.setFromUnitVectors(now, way.normalize()));
    part.quaternion.copy(part.parent.getWorldQuaternion(parent).invert().multiply(world));
    part.updateWorldMatrix(false, true);
  }
  // 由指根開始，每一節的方向
  function bend(name, ways) {
    const joints = (name.includes('親指') ? ['０', '１', '２', '２先'] : ['１', '２', '３', '３先']).map((n) => name + n);
    ways.forEach((way, i) => aim(joints[i], joints[i + 1], way));
  }
  const [right, left] = [['右', 1], ['左', -1]].map(([mark, flip]) => ({
    mark, flip, arm: createArm(mesh, mark),
    joints: [...FINGERS.flatMap((name) => ['１', '２', '３'].map((n) => name + n)), ...['０', '１', '２'].map((n) => `親指${n}`)].map((name) => bone(mark + name)),
    rest: { wrist: REST.at.clone().setX(REST.at.x * -flip), up: REST.up.clone().setX(REST.up.x * -flip).normalize(), side: REST.side },
  }));

  // 以下的姿勢都回傳手腕的位置、手指與拇指的方向
  function relax({ arm, rest }, yaw) {
    arm.reach(rest.wrist, { up: rest.up, side: rest.side, spread: 0.3, out: yaw });
    return rest;
  }
  // 食指伸直，其餘的手指握起來，掌心朝鏡頭，指尖對準 tip
  function point({ mark, arm }, tip, up) {
    const along = up.clone().normalize();
    const side = V(1, 0, 0).addScaledVector(along, -along.x).normalize();
    const palm = side.clone().cross(along);
    const way = ([a, p, s = 0]) => V().addScaledVector(along, a).addScaledVector(palm, p).addScaledVector(side, s);
    const wrist = tip.clone().addScaledVector(along, -0.1);
    for (let i = 0; i < 6; i++) {
      arm.reach(wrist, { up: along, side, spread: 0 });
      bend(`${mark}人指`, [[1, 0], [1, 0], [1, 0]].map(way));
      for (const name of FINGERS.slice(1)) bend(mark + name, [[0.55, 1], [-1, 0.35], [-0.6, -1]].map(way));
      bend(`${mark}親指`, [[0.8, 0.3, 0.5], [0.5, 0.8, -0.4], [0.1, 0.3, -1]].map(way));
      wrist.add(tip).sub(where(`${mark}人指３先`));
    }
    return { wrist, up: along, side };
  }
  // 比愛心的半邊：手指往上彎過來，在中間往下相碰；拇指在下面相碰
  function cup({ mark, flip, arm }, hands) {
    const W = (x, y, z = 0) => V(x * flip, y, z);
    const wrist = hands.clone().add(W(-0.075, -0.05));
    const [up, side] = [W(-0.4, 1).normalize(), V(0, 0, 1)];
    for (let i = 0; i < 8; i++) {
      arm.reach(wrist, { up, side, spread: 0 });
      for (const name of FINGERS) bend(mark + name, [W(0.35, 0.9), W(1, 0.2), W(0.75, -0.75)]);
      bend(`${mark}親指`, [W(0.75, -0.25, 0.45), W(0.6, -0.8), W(0.45, -0.9)]);
      wrist.add(hands).sub(where(`${mark}中指３先`)).add(W(-0.004, 0));
    }
    return { wrist, up, side };
  }
  // 由一個姿勢換到另一個：手腕走直線，手指的方向經過身體前面轉過去，每個指節各自彎過去
  function blend({ arm, flip, joints }, from, to, amount) {
    if (amount <= 0) return from();
    if (amount >= 1) return to();
    const start = from();
    const before = joints.map(({ quaternion }) => quaternion.clone());
    const goal = to();
    const after = joints.map(({ quaternion }) => quaternion.clone());
    const turning = Math.sin(Math.PI * amount) * (start.up.y < 0 ? 0.8 : 0);
    const grip = {
      wrist: start.wrist.clone().lerp(goal.wrist, amount).add(V(0, 0, 0.12 * turning)),
      up: start.up.clone().lerp(goal.up, amount).add(V(flip * turning, 0, 0.5 * turning)).normalize(),
      side: start.side.clone().lerp(goal.side, amount),
    };
    arm.reach(grip.wrist, { up: grip.up, side: grip.side, spread: 0 });
    joints.forEach((joint, i) => joint.quaternion.slerpQuaternions(before[i], after[i], amount));
    joints[0].parent.updateWorldMatrix(false, true);
    return grip;
  }

  const watch = createGaze(mesh, camera);
  const line = kit.add(glowing(), 5);
  const solid = heart();
  const small = kit.crowd(solid.geometry, SMALL.length, solid.material, 0);

  return {
    reset() {},

    act(player, t) {
      player.aim = BODY(t)[0];
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t) {
      const [yaw, lean] = BODY(t);
      bone('上半身').rotateX(lean);
      const [nod, tilt] = HEAD(t);
      bone('頭').rotation.set(nod, -yaw, tilt); // 身體轉的時候，臉還是朝鏡頭
      hero.group.updateMatrixWorld(true);

      const { shown, drawn, y, z, size, wide } = heartAt(t);
      const end = tipAt(drawn);
      line.visible = shown;
      line.position.set(0, y, z);
      line.scale.setScalar(size);
      const { uniforms } = line.material;
      uniforms.traced.value = drawn;
      uniforms.tip.value.set(end.x, end.y);
      uniforms.wide.value = wide / size;
      uniforms.halo.value = (0.03 + wide * 1.6) / size;

      const joined = ease(done + 0.03, love - 0.02, t);
      const hands = handsAt(t);
      const tip = V(end.x * size, y + end.y * size, z + 0.004);
      // 畫到低處時手指往前傾，手臂才夠長
      const raised = ease(0.05, open - 0.01, t);
      const drawing = () => blend(right, () => relax(right, yaw), () => point(right, tip, V(0.25 + 0.2 * Math.sin(Math.PI * clamp01((drawn - 0.4) / 0.6)), 1, lerp(0.3, 1.1, clamp01(-end.y)))), raised);
      blend(right, drawing, () => cup(right, hands), joined);
      blend(left, () => relax(left, yaw), () => cup(left, hands), joined);

      small.draw(SMALL.map((_, i) => smallAt(i, t)).filter(Boolean));
    },

    look(t, aspect) {
      const [y, z] = LENS(t);
      const beat = (at, power) => (t < at ? 0 : power * Math.exp(-(t - at) * 14));
      const kick = beat(love - 0.04, 0.005) + beat(PUSHED - 0.05, 0.016); // 比出愛心、雙手推到底時震一下
      camera.position.set(kick * Math.sin(t * 83), y + kick * Math.cos(t * 71), z);
      camera.lookAt(0, y, 0);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * Math.max(1, 1.7 / aspect)));
      camera.updateMatrixWorld(true);
      watch();
    },

    dispose() {},
  };
}
