// 璃奈的發動動畫，依照分鏡：平靜 → 璃奈板冒煙彈出來 → 雙手平舉 → 裝甲由胸口開始，裙、手臂、腿依序長出來 → 機槍由手臂下方甩出來 → 換成生氣的臉，槍口轉向鏡頭 → 槍管轉動。
// 世界座標：+X 為畫面右邊、+Z 朝鏡頭，她的右手在畫面左邊。
import * as THREE from 'three';
import { PALM } from '../anim/arms.js';
import { CARRY } from '../anim/hold.js';
import { curve, ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import { createArm, throwBack } from './cutin-arm.js';
import { createGaze } from './cutin-gaze.js';
import { puff } from './cutin-kasumi.js';
import { createSuit } from './rina-suit.js';
import { createWeaponModel } from './weapons.js';

// 板子彈出來（同時轉成彩色）、雙手平舉、胸甲、裙甲、手臂、腿、機槍裝好、換表情並開始往前轉、槍口對準鏡頭、轉到看不清楚、招式名出現、結束
export const TIMING = { open: 0.35, raise: 0.88, chest: 1.02, skirt: 1.13, sleeves: 1.24, legs: 1.35, guns: 1.52, angry: 1.72, aim: 2.02, spin: 2.2, pose: 2.3, seconds: 3, burst: 9 }; // burst：不用共用的飛散圖案
const { open, raise, chest, skirt, sleeves, legs, guns: armed, angry, aim: aimed, spin, pose, seconds } = TIMING;
const POP = chest - 0.06; // 胸甲開始彈出來
const FOLD = legs + 0.02; // 機槍開始甩
export const FACE = 1.035; // 臉部中心的高度。鏡頭一直在這個高度，前面的板子才不會看起來偏高

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const track = (points) => {
  const parts = points[0][1].map((_, i) => curve(points.map(([at, values]) => [at, values[i]])));
  return (t) => parts.map((part) => part(t));
};
// 看向的高度、距離。裝甲往下長時跟著往後拉，看得到全身；槍口轉過來時再推近
const LENS = track([[0, [1.035, 1.9]], [open - 0.03, [1.035, 1.86]], [0.42, [1.035, 2.05]], [raise, [1.035, 2.15]], [chest, [1, 2.35]], [skirt, [0.92, 2.75]], [legs, [0.735, 3.4]], [angry, [0.735, 3.36]], [aimed, [1, 2.5]], [seconds, [1, 2.36]]]);
const BODY = track([[0, [0]], [raise, [0]], [POP, [0.03]], [chest, [-0.05]], [legs, [0]], [FOLD, [0.03]], [armed, [-0.04]], [angry, [0]], [aimed, [0.05]], [seconds, [0.04]]]); // 往前傾
const NOD = track([[0, [0]], [open - 0.02, [0.06]], [open + 0.07, [-0.07]], [0.55, [0]], [angry, [0.02]], [aimed, [0.05]]]);

// 機槍甩了多少：先慢後快，甩過頭一點再回來
const SWING = curve([[FOLD, 0], [1.43, 0.4], [1.495, 1.05], [armed, 1]]);
// 彈出來：衝過頭一點再縮回來
const spring = (from, to, t) => (t <= from ? 0 : t >= to ? 1 : throwBack((t - from) / (to - from)));
// 每一刻裝甲穿到哪裡（胸 1、裙 2、手臂 3、腿 4）、板子與胸甲的大小、表情，以及機槍折起來的角度與大小
export function gearAt(t) {
  const part = (from, to) => clamp01((t - from) / (to - from));
  const swing = SWING(t);
  return {
    mask: spring(open, open + 0.16, t),
    face: t < angry ? 'smile' : t < angry + 0.05 ? 'blank' : 'angry',
    step: t <= POP ? 0 : 1 + part(chest, skirt) + part(skirt, sleeves) + part(sleeves, legs),
    chest: spring(POP, POP + 0.13, t),
    gun: swing > 0 ? { fold: 2.9 * (1 - swing), size: lerp(0.35, 1, Math.min(1, swing * 1.6)) } : null,
    blur: ease(spin - 0.1, spin, t),
  };
}

// 左手的姿勢，右手為鏡像。upper、fore 為上臂與前臂的方向，手腕打直，槍管才會和前臂同一直線
const ARMS = [
  { at: [0.19, 0.46, 0.08], up: [0.15, -1, 0.05], side: [0, 0, 1] }, // 自然垂下
  { at: [0.3, 0.56, 0.08], up: [0.85, -0.5, 0.1], side: [0.4, 0.6, 0.6] },
  { at: [0.42, 0.711, -0.01], up: [1, 0, 0], side: [0, 1, 0], upper: [1, 0, 0], fore: [1, 0, 0] }, // 平舉
  { at: [0.31, 0.711, 0.2], up: [0.72, 0, 0.7], side: [0, 1, 0], upper: [1, 0, 0.25], fore: [0.72, 0, 0.7] },
  { at: [0.2, 0.711, 0.24], up: [0, 0, 1], side: [0, 1, 0], upper: [0.85, -0.05, 0.5], fore: [-0.085, 0.144, 1] }, // 槍口對準鏡頭
];
const stage = (t) => 2 * ease(0.46, raise, t) + 2 * ease(angry, aimed, t); // 在第幾個姿勢

const SMOKE = [ // 什麼時候、中心的高度、每一團的 [x, y, z, 大小]
  { from: open, middle: 1, puffs: [[-0.4, 1.2, 0.2, 0.12], [0.4, 1.2, 0.2, 0.12], [-0.47, 0.98, 0.15, 0.07], [0.46, 0.96, 0.15, 0.08], [-0.26, 0.77, 0.3, 0.06], [0.27, 0.76, 0.3, 0.05]] },
  { from: POP, middle: 0.66, puffs: [[-0.2, 0.68, 0.18, 0.07], [0.21, 0.67, 0.18, 0.075], [0.11, 0.55, 0.2, 0.065], [-0.12, 0.56, 0.2, 0.045]] },
];
// 先冒出來，再一邊往外飄一邊縮小
export const smokeAt = (t) => SMOKE.flatMap(({ from, middle, puffs }) => {
  const [swell, gone] = [ease(from, from + 0.07, t), ease(from + 0.1, from + 0.34, t)];
  if (swell === 0 || gone === 1) return [];
  const out = lerp(0.6, 1, swell) + 0.25 * gone;
  return puffs.map(([x, y, z, size]) => ({ at: V(x * out, middle + (y - middle) * out, z), size: size * swell * (1 - gone) }));
});

// 轉得很快的槍管變成一圈一圈的殘影
function whirl() {
  const disk = new THREE.Mesh(new THREE.RingGeometry(0.012, 0.0475, 40), new THREE.ShaderMaterial({
    uniforms: { show: { value: 0 } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform float show; varying vec2 at;
      void main() {
        float r = length(at); float streak = smoothstep(0.55, 1.0, fract(atan(at.y, at.x) / 6.2832 * 3.0));
        vec3 c = mix(vec3(0.42, 0.4, 0.5), vec3(0.09, 0.08, 0.13), smoothstep(0.011, 0.004, abs(r - 0.032)) * (0.72 + 0.28 * streak));
        gl_FragColor = vec4(mix(c, vec3(0.95), streak * smoothstep(0.004, 0.001, abs(r - 0.0435))), show);
        #include <colorspace_fragment>
      }`,
    transparent: true, depthWrite: false,
  }));
  disk.name = '槍管的殘影';
  disk.position.z = 0.606;
  return disk;
}

export const faceAt = () => ({ blink: 0 }); // 璃奈一直面無表情，之後被板子擋住

export function createRina({ camera, hero, mesh, kit, color }) {
  const bone = (name) => mesh.bones.get(name);
  const where = (name) => bone(name).getWorldPosition(V());
  const [swing, parent, world] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Quaternion()];
  // 把一節骨頭轉到讓它的下一節朝世界座標的 way
  function point(name, next, way) {
    const part = bone(name);
    swing.setFromUnitVectors(where(next).sub(where(name)).normalize(), way.normalize());
    part.quaternion.copy(part.parent.getWorldQuaternion(parent).invert().multiply(swing).multiply(part.getWorldQuaternion(world)));
    part.updateWorldMatrix(false, true);
  }
  const suit = createSuit(mesh);
  const sides = [['左', 1], ['右', -1]].map(([mark, flip]) => {
    const arm = createArm(mesh, mark);
    const joints = ['腕', 'ひじ', '手首'].map((name) => bone(mark + name));
    // 機槍和遊戲裡一樣掛在手腕上，多一層用來折起來
    const weapon = createWeaponModel('minigun', color);
    const barrel = joints[2].position.clone().normalize();
    const up = V(0, 0, 1).addScaledVector(barrel, -barrel.z).normalize();
    const hinge = new THREE.Group();
    hinge.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(barrel), up, barrel));
    hinge.position.copy(barrel).multiplyScalar(PALM);
    hinge.translateY(-CARRY.minigun.low);
    hinge.add(weapon.group);
    joints[2].add(hinge);
    const blur = whirl();
    blur.position.y = weapon.barrels.position.y;
    weapon.group.add(blur);

    function take(index) {
      const M = ([x, y, z]) => V(x * flip, y, z);
      const { at, up: fingers, side, upper, fore } = ARMS[index];
      arm.reach(M(at), { up: M(fingers).normalize(), side: M(side), spread: 0.3 });
      if (upper) {
        point(`${mark}腕`, `${mark}ひじ`, M(upper));
        point(`${mark}ひじ`, `${mark}手首`, M(fore));
        joints[2].quaternion.identity();
      }
      return joints.map(({ quaternion }) => quaternion.clone());
    }
    return {
      weapon, hinge, blur,
      // 在兩個姿勢之間，每個關節各自轉過去
      hold(at) {
        const index = Math.min(ARMS.length - 2, Math.floor(at));
        const part = at - index;
        const from = take(index);
        if (part <= 0) return;
        const to = take(index + 1);
        joints.forEach((joint, i) => joint.quaternion.slerpQuaternions(from[i], to[i], part));
        joints[0].updateWorldMatrix(false, true);
      },
    };
  });
  const smoke = kit.crowd(puff(), 12, kit.glow({ vertexColors: true, depthTest: false }), 6);
  const watch = createGaze(mesh, camera);

  return {
    reset() {},

    act(player, t) {
      player.aim = 0;
      player.cast.time = 0;
      player.face = faceAt(t);
    },

    // 在 hero.update 之後疊上去
    move(t) {
      const { step, gun, blur, ...rest } = gearAt(t);
      bone('上半身').rotateX(BODY(t)[0]);
      bone('頭').rotation.set(NOD(t)[0] - BODY(t)[0], 0, 0);
      hero.group.updateMatrixWorld(true);
      suit.wear(step, rest);
      // 越轉越快，之後保持同樣的速度
      const turned = 60 * (t < spin ? Math.max(0, t - armed) ** 2 / (2 * (spin - armed)) : (spin - armed) / 2 + t - spin);
      for (const side of sides) {
        side.hold(stage(t));
        side.hinge.visible = Boolean(gun);
        if (!gun) continue;
        side.hinge.scale.setScalar(gun.size / mesh.group.scale.x);
        side.weapon.group.rotation.x = gun.fold;
        side.weapon.barrels.rotation.z = turned;
        side.blur.visible = blur > 0;
        side.blur.material.uniforms.show.value = blur;
        side.blur.rotation.z = turned * 0.23; // 殘影慢慢轉，看得出方向
      }
      smoke.draw(smokeAt(t));
      hero.group.updateMatrixWorld(true);
    },

    look(t, aspect) {
      const [height, distance] = LENS(t);
      const beat = (at, power) => (t < at ? 0 : power * Math.exp(-(t - at) * 14));
      const kick = beat(open + 0.05, 0.012) + beat(chest - 0.02, 0.01) + beat(armed - 0.03, 0.016) + beat(aimed - 0.02, 0.014) + 0.0016 * ease(aimed, spin, t); // 每裝上一件震一下，槍管轉動時微微抖動
      camera.position.set(kick * Math.sin(t * 83), FACE + kick * Math.cos(t * 71), distance);
      camera.lookAt(0, height, 0);
      camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(17)) * Math.max(1, 1.7 / aspect)));
      camera.updateMatrixWorld(true);
      watch();
    },

    dispose() {
      suit.dispose();
      for (const { weapon, blur } of sides) {
        blur.geometry.dispose();
        blur.material.dispose();
        weapon.dispose();
      }
    },
  };
}
