// 發動大招時的動畫。用同一個 3D 模型在自己的場景裡演出，期間遊戲暫停。
// 灰色的臉部特寫，閉眼 → 睜眼的瞬間轉成洋紅與藍紫，圖形飛散 → 擺出招式的姿勢，招式名出現。
// 黑邊與招式名在 ui/cutin-view.js。
import * as THREE from 'three';
import { createHero } from '../anim/hero.js';
import { ease } from '../anim/motion.js';
import { clamp01, lerp } from '../math.js';
import * as ayumu from './cutin-ayumu.js';
import * as setsuna from './cutin-setsuna.js';
import { createWeaponModel } from './weapons.js';
import { createKit } from './powers/kit.js';
import { board, fan, goat, hammer, mask, wings } from './powers/props.js';
import { MOTIFS, SHAPES } from './powers/shapes.js';

export const CUTIN = { open: 0.62, pose: 0.98, seconds: 2.25, skip: 0.5 }; // 睜眼、換到全身、結束、多久之後可以跳過
// 有自己分鏡的角色
const SCRIPTS = { ayumu: { timing: ayumu.TIMING, create: ayumu.createAyumu }, setsuna: { timing: setsuna.TIMING, create: setsuna.createSetsuna } };
export const timingOf = (id) => ({ ...CUTIN, sound: 'cutin', ...SCRIPTS[id]?.timing });
const UP = new THREE.Vector3(0, 1, 0);

// 每位的姿勢停在施放動作的第幾秒，身體轉的角度（弧度），以及道具
const SHOTS = {
  ai: { at: 0.32, yaw: 0.4 }, kasumi: { at: 0.6, yaw: 0.5 },
  shizuku: { at: 0.5, yaw: -0.35 }, rina: { at: 0.27, yaw: 0.15 }, kanata: { at: 0.3, yaw: -0.2 }, emma: { at: 0.6, yaw: 0.2 },
  karin: { at: 0.55, yaw: 0.4 }, shioriko: { at: 2.37, yaw: -0.3 }, mia: { at: 0.44, yaw: -0.45 }, lanzhu: { at: 0.4, yaw: 0.2 },
};

// 握在右手的道具
const HELD = {
  kasumi: () => ({ object: hammer(), size: 0.8, spin: Math.PI / 2 }), // 星星朝鏡頭
  shioriko: () => ({ object: fan(), size: 1.05 }),
  mia() {
    const bat = createWeaponModel('bat', '#969788');
    bat.group.rotation.x = -Math.PI / 2;
    const object = new THREE.Group();
    object.add(bat.group);
    return { object, size: 1.1, along: new THREE.Vector3(0.3, 0.95, 0.15).normalize(), dispose: () => bat.dispose() }; // 球棒直直舉著，像在預告全壘打
  },
};

export function createCutin(renderer, mesh, { id, color }) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(24, 1, 0.1, 60);
  const actorMesh = mesh.clone();
  const hero = createHero(actorMesh, { color });
  scene.add(hero.group);
  const kit = createKit(scene, camera, color);
  const { at: peak, yaw } = SHOTS[id] ?? { at: 0, yaw: 0 };
  const timing = timingOf(id);

  // 正面偏暖的主光，陰影的部分由藍紫色的環境光填滿
  const sun = new THREE.DirectionalLight('#ffffff', 2);
  sun.position.set(-1.6, 1.5, 2.2);
  const rim = new THREE.DirectionalLight('#ff4fb8', 0);
  rim.position.set(2.5, 0.8, -1.5);
  const fill = new THREE.AmbientLight('#ffffff', 1.2);
  scene.add(sun, rim, fill);

  // 背景：灰色 → 霓虹。放在鏡頭前方固定的距離，永遠填滿畫面
  const neon = { value: 0 };
  const backdrop = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
    uniforms: { time: { value: 0 }, neon, aspect: { value: 1 }, rings: { value: SCRIPTS[id] ? 0 : 1 }, tint: { value: new THREE.Color(color) } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.9999, 1.0); }',
    fragmentShader: `uniform float time; uniform float neon; uniform float aspect; uniform float rings; uniform vec3 tint; varying vec2 at;
      float hash(float n) { return fract(sin(n * 91.7) * 43758.5); }
      void main() {
        vec2 p = vec2(at.x * aspect, at.y) - vec2(0.0, 0.05); float r = length(p); float a = atan(p.y, p.x);
        vec3 grey = vec3(mix(0.42, 0.1, smoothstep(0.0, 1.7, r)));
        // 由中心往外的集中線，一條一條忽長忽短
        float slot = floor((a + 3.1416) * 22.0); float beat = floor(time * 14.0);
        float ray = step(0.62, hash(slot + beat * 3.0)) * smoothstep(0.55 + 0.7 * hash(slot * 1.7 + beat), 1.9, r) * step(0.12, abs(fract((a + 3.1416) * 22.0) - 0.5) );
        vec3 deep = mix(vec3(0.62, 0.02, 0.36), vec3(0.09, 0.02, 0.34), smoothstep(0.1, 1.35, r));
        float ring = smoothstep(0.03, 0.0, abs(r - fract(time * 0.9) * 2.6)) + smoothstep(0.02, 0.0, abs(r - fract(time * 0.9 + 0.45) * 2.6));
        vec2 dots = fract(vec2(p.x + p.y, p.x - p.y) * 9.0) - 0.5;
        float halftone = step(length(dots), 0.42 * smoothstep(0.35, 1.5, r));
        vec3 color = deep + vec3(0.95, 0.1, 0.55) * exp(-r * 2.4) * 0.9 + tint * ring * 0.55 * rings;
        color = mix(color, vec3(0.16, 0.05, 0.62), halftone * 0.55) + ray * mix(vec3(1.0, 0.35, 0.8), vec3(0.4, 0.5, 1.0), hash(slot)) * 0.6;
        gl_FragColor = vec4(mix(grey, color, neon), 1.0);
        #include <colorspace_fragment>
      }`,
    depthTest: false, depthWrite: false, toneMapped: false,
  }));
  backdrop.frustumCulled = false;
  backdrop.renderOrder = -10;
  scene.add(backdrop);

  const triangles = kit.swarm(SHAPES.triangle(), 34, { order: -2 });
  const circles = kit.swarm(SHAPES.circle(), 34, { order: -2 });
  const motifs = kit.swarm(SHAPES[MOTIFS[id]](), 60, { order: -1 });
  const front = kit.swarm(SHAPES[MOTIFS[id]](), 16, { order: 6, depth: false });
  const NEON = ['#ff3da8', '#7a5cff', '#3fc6ff', '#ffffff'];
  const motifColor = { rina: '#ff9fd2', mia: '#ffffff', kanata: '#ffd3f3', karin: '#c3ccff', lanzhu: '#ffc9cf' }[id] ?? color;

  // ---- 各自的道具 ----
  const held = HELD[id]?.();
  if (held) kit.add(held.object, 0);
  const head = () => hero.bone('頭');
  const forward = () => new THREE.Vector3(Math.sin(hero.group.rotation.y), 0, Math.cos(hero.group.rotation.y));
  const grip = new THREE.Quaternion();
  const twist = new THREE.Quaternion();
  // 各自的演出：t 為動畫的秒數，pose 為姿勢進行了多少（0..1）
  const EXTRA = {
    rina() {
      const sign = kit.add(board(), 5);
      return (t) => {
        const lift = ease(0, 0.2, t);
        sign.userData.set(t < CUTIN.open ? 'blank' : 'smile');
        const pop = 1 + 0.25 * Math.max(0, 1 - Math.abs(t - CUTIN.open - 0.06) / 0.1);
        // 特寫時擋住嘴，之後舉在胸前
        const low = ease(CUTIN.pose - 0.1, CUTIN.pose + 0.15, t);
        sign.position.copy(head()).addScaledVector(forward(), 0.42).add(new THREE.Vector3(0, lerp(0.0, -0.32, low) - 0.4 * (1 - lift), 0));
        sign.rotation.y = hero.group.rotation.y;
        sign.scale.setScalar(pop * lerp(0.62, 0.85, low));
      };
    },
    shizuku() {
      const face = kit.add(mask(), 5);
      const [right, left] = face.children;
      return (t) => {
        const away = clamp01((t - CUTIN.open) / 0.5);
        face.visible = away < 1;
        face.position.copy(head()).addScaledVector(forward(), 0.4).add(new THREE.Vector3(0, 0.15, 0));
        face.rotation.y = hero.group.rotation.y;
        face.scale.setScalar(0.66);
        for (const [half, side] of [[right, 1], [left, -1]]) {
          half.position.set(side * (0.012 * ease(0.38, 0.42, t) + 0.9 * away), 0.5 * away - 1.4 * away * away, 0.3 * away);
          half.rotation.set(away * 1.5, side * away * 1.2, -side * away * 1.6);
          half.material.opacity = 1 - ease(0.5, 1, away);
        }
      };
    },
    emma() {
      const pet = kit.add(goat(), 0);
      pet.position.set(0.95, -0.15, -1.1);
      pet.rotation.y = -0.35;
      return (t, pose) => {
        pet.visible = pose > 0;
        pet.position.y = -0.12 - 0.7 * (1 - pose);
        pet.scale.setScalar(0.9);
      };
    },
    lanzhu() {
      const pair = wings();
      kit.add(pair.group, 0);
      return (t, pose) => {
        pair.group.visible = pose > 0;
        pair.group.position.copy(hero.bone('上半身')).addScaledVector(forward(), -0.16);
        pair.group.rotation.y = hero.group.rotation.y;
        pair.flap(0.2 * Math.sin(t * 7), pose);
      };
    },
  };
  const extra = EXTRA[id]?.();
  const script = SCRIPTS[id]?.create({ scene, camera, hero, mesh: actorMesh, kit, front, shapesOut, color });

  let time = Infinity;
  let burst = 0;
  const player = { x: 0, z: 0, vx: 0, vz: 0, aim: yaw, state: 'active', stateTime: 1, swing: null, air: 0, cast: { id, time: 0, seconds: 9 }, face: null };
  const look = new THREE.Vector3();

  function shapesOut(amount, power) {
    // 由身後往四面八方飛出，與鏡頭保持距離，不會擋到臉
    const [right, up, back] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    camera.matrixWorld.extractBasis(right, up, back);
    const center = head().addScaledVector(back, -1);
    for (let i = 0; i < amount; i++) {
      const a = Math.random() * Math.PI * 2;
      const speed = (1.6 + Math.random() * 3) * power;
      const more = { at: center, speed: right.clone().multiplyScalar(Math.cos(a) * speed).addScaledVector(up, Math.sin(a) * speed), drag: 1.2, life: 0.8 + Math.random() * 0.7, spin: (Math.random() - 0.5) * 6 };
      const kind = script ? 3 : i % 4; // 有分鏡的只用角色自己的圖案，圓圈與三角形會分心
      if (kind > 2) motifs.add({ ...more, size: 0.1 + Math.random() * 0.14, color: motifColor, turn: (Math.random() - 0.5) * 0.8, spin: more.spin * 0.3 });
      else (kind % 2 ? circles : triangles).add({ ...more, size: 0.07 + Math.random() * 0.2, color: NEON[Math.floor(Math.random() * 4)] });
    }
  }

  function place(aspect) {
    camera.fov = aspect < 1.4 ? 30 : 24;
    const pose = script ? 0 : frame();
    script?.look(time, aspect);
    camera.aspect = aspect;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    return pose;
  }

  function frame() {
    const opened = time >= CUTIN.open;
    const pose = clamp01((time - CUTIN.pose) / 0.22);
    const focus = head().add(new THREE.Vector3(0, 0.17, 0));
    // 特寫：緩緩推近，睜眼時一震；之後切到上半身，再慢慢拉遠。鏡頭一直在腰部以上，不往上看
    const wide = time >= CUTIN.pose;
    const kick = opened && !wide ? 0.06 * Math.exp(-(time - CUTIN.open) * 14) : 0;
    const distance = wide ? lerp(2.6, 3.15, ease(CUTIN.pose, CUTIN.pose + 0.25, time)) + 0.12 * (time - CUTIN.pose) : 2.0 - 0.12 * time - kick * 3;
    const side = wide ? lerp(-0.35, 0.05, ease(CUTIN.pose, CUTIN.seconds, time)) : 0.12;
    look.set(0, wide ? 0.93 : focus.y, 0);
    if (!wide) look.setX(focus.x).setZ(focus.z);
    camera.position.set(look.x + Math.sin(side) * distance, look.y + (wide ? 0.22 : 0.06), look.z + Math.cos(side) * distance);
    camera.lookAt(look);
    camera.rotateZ(wide ? -0.05 : 0.035);
    return pose;
  }

  const api = {
    scene,
    camera,
    timing,
    get active() {
      return time < timing.seconds;
    },
    get time() {
      return time;
    },
    // 已經轉成彩色
    get neon() {
      return neon.value > 0.5;
    },
    start() {
      time = 0;
      burst = 0;
      hero.reset();
      kit.reset();
      script?.reset();
      this.update(1e-6);
    },
    stop() {
      time = Infinity;
    },
    // 看得懂發生什麼事之後才能跳過
    skip() {
      if (time < timing.skip) return false;
      time = Infinity;
      return true;
    },

    update(dt) {
      if (!this.active) return;
      time += dt;
      const opened = time >= timing.open;
      const wide = !script && time >= CUTIN.pose; // 照分鏡演的一直是特寫
      neon.value = opened ? 1 : 0;
      // 特寫時身體不動；切到全身後快速擺出姿勢，再以很慢的速度繼續
      player.cast.time = wide ? lerp(Math.max(peak * 0.35, peak - 0.3), peak, ease(CUTIN.pose, CUTIN.pose + 0.24, time)) + 0.03 * clamp01(time - CUTIN.pose - 0.24) : 0;
      const eyes = ease(CUTIN.open - 0.03, CUTIN.open + 0.05, time);
      player.face = { blink: 1 - eyes, ...(wide ? { smile: 0.25, mouthA: id === 'emma' ? 0.7 : 0.25 } : { smile: 0.3 * eyes }) };
      if (id === 'kanata' && wide) player.face = { calm: 0.8, smile: 0.2 };
      script?.act(player, time);
      hero.update(player, dt);
      script?.move(time, dt);
      if (opened) {
        if (burst === 0 && !script) shapesOut(66, 1.5);
        if (wide && burst < 2) {
          shapesOut(60, 1.3);
          front.burst(new THREE.Vector3(0, 0.35, 1.0), 6, { out: 2.2, ring: true, up: 1.2, size: 0.1, life: 1.2, color: motifColor, turn: 0, spin: 1 });
        }
        burst = wide ? 2 : 1;
        if (time >= (timing.burst ?? timing.open) && Math.random() < dt * (script ? 14 : 34)) shapesOut(script ? 1 : 3, 1);
      }
      sun.color.set(opened ? '#fff0f6' : '#ffffff');
      sun.intensity = opened ? 1.9 : 1.6;
      fill.color.set(opened ? '#a598ff' : '#ffffff');
      fill.intensity = opened ? 1.6 : 1.1;
      rim.intensity = opened ? 0.7 : 0;
      kit.tick(dt);
      backdrop.material.uniforms.time.value = time;
      const { clientWidth, clientHeight } = renderer.domElement;
      const aspect = clientWidth && clientHeight ? clientWidth / clientHeight : 16 / 9;
      backdrop.material.uniforms.aspect.value = aspect;
      const pose = place(aspect);
      if (held) {
        const [elbow, wrist] = [hero.bone('右ひじ'), hero.bone('右手首')];
        const along = held.along?.clone() ?? wrist.clone().sub(elbow).normalize();
        held.object.visible = wide;
        held.object.position.copy(wrist).addScaledVector(along, 0.04);
        held.object.quaternion.copy(grip.setFromUnitVectors(UP, along)).multiply(twist.setFromAxisAngle(UP, held.spin ?? 0));
        held.object.scale.setScalar(held.size * Math.max(0.001, pose));
      }
      extra?.(time, pose);
    },

    render: () => renderer.render(scene, camera),

    // 先編譯著色器並上傳貼圖
    warm() {
      this.start();
      time = timing.pose + 0.3;
      this.update(1e-3);
      this.render();
      this.stop();
    },

    dispose() {
      held?.dispose?.();
      script?.dispose();
      kit.group.traverse(({ userData }) => userData.dispose?.());
      kit.dispose();
      backdrop.geometry.dispose();
      backdrop.material.dispose();
      hero.dispose();
    },
  };
  return api;
}
