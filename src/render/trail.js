// 近戰的刀光帶與殘影。全部事先建立並重複使用。
import * as THREE from 'three';

const MOST = 220; // 刀光最多由幾條刀身的位置組成
const LIFE = 0.26; // 刀光留在空中的秒數
const STEP = (9 * Math.PI) / 180; // 兩格之間刀身轉得比這更多就補上中間的位置
// 由刀身根部到末端：[位置 0..1, 變白的程度, 不透明度]
const BANDS = [[0.05, 0, 0], [0.5, 0, 0.72], [0.84, 0.25, 0.95], [0.9, 1, 1], [1.05, 1, 1]];

const dirA = new THREE.Vector3();
const dirB = new THREE.Vector3();
const turn = new THREE.Quaternion();
const whole = new THREE.Quaternion();

export function createTrail(scene, color, { strength = 1 } = {}) {
  const width = BANDS.length;
  const positions = new Float32Array(MOST * width * 3);
  const colors = new Float32Array(MOST * width * 4);
  const index = [];
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage));
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 4).setUsage(THREE.DynamicDrawUsage));
  geometry.setIndex(new THREE.BufferAttribute(new Uint16Array((MOST - 1) * (width - 1) * 6), 1).setUsage(THREE.DynamicDrawUsage));
  geometry.setDrawRange(0, 0);
  const material = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.renderOrder = 5;
  scene.add(mesh);

  const shadesOf = (value) => BANDS.map(([, white]) => new THREE.Color(value).offsetHSL(0, 0.2, -0.1).lerp(new THREE.Color('#ffffff'), white)); // 地板很亮，顏色要濃一點才看得見
  let shades = shadesOf(color);
  const samples = []; // { from, to, age, first }，舊的在前
  let first = true;

  const add = (from, to, age) => {
    samples.push({ from, to, age, first });
    first = false;
    if (samples.length > MOST) samples.shift();
  };

  function rebuild() {
    index.length = 0;
    samples.forEach(({ from, to, age, first: opening }, n) => {
      const left = 1 - age / LIFE;
      BANDS.forEach(([along, , alpha], i) => {
        // 越舊的越細，往刀尖的那一側收
        const at = 1 - (1 - along) * (0.25 + 0.75 * left);
        const v = n * width + i;
        positions[v * 3] = from.x + (to.x - from.x) * at;
        positions[v * 3 + 1] = from.y + (to.y - from.y) * at;
        positions[v * 3 + 2] = from.z + (to.z - from.z) * at;
        const { r, g, b } = shades[i];
        colors.set([r, g, b, alpha * strength * left], v * 4);
        if (n && !opening && i) index.push(v - 1, v, v - width - 1, v, v - width, v - width - 1);
      });
    });
    geometry.index.array.set(index);
    geometry.setDrawRange(0, index.length);
    for (const attribute of [geometry.index, geometry.attributes.position, geometry.attributes.color]) attribute.needsUpdate = true;
  }

  return {
    setColor(value) {
      shades = shadesOf(value);
    },

    // 新的一擊，不和之前的相連
    begin() {
      first = true;
    },

    // 刀身兩端目前的位置，big 為武器放大幾倍。中間補上圓弧，幀率低時也平滑
    sample({ from, to, big = 1 }) {
      const last = first ? null : samples.at(-1);
      if (last) {
        const [before, now] = [last.to.distanceTo(last.from), to.distanceTo(from)];
        dirA.subVectors(last.to, last.from).normalize();
        dirB.subVectors(to, from).normalize();
        const count = Math.ceil(dirA.angleTo(dirB) / STEP);
        whole.setFromUnitVectors(dirA, dirB);
        // 刀身兩端都繞著同一個中心轉，握把也走圓弧
        const [startA, startB] = [last.from.clone(), from.clone()];
        const flat = (point, center) => Math.hypot(point.x - center.x, point.z - center.z);
        const center = pivot(startA, dirA, startB, dirB, 0.7 * big);
        const [ra, rb] = [flat(startA, center), flat(startB, center)];
        for (let i = 1; i < count; i++) {
          const share = i / count;
          const dir = dirA.clone().applyQuaternion(turn.identity().slerp(whole, share));
          const at = startA.clone().lerp(startB, share);
          const r = flat(at, center);
          if (r > 1e-4) {
            const grow = (ra + (rb - ra) * share) / r;
            at.x = center.x + (at.x - center.x) * grow;
            at.z = center.z + (at.z - center.z) * grow;
          }
          add(at, at.clone().addScaledVector(dir, before + (now - before) * share), last.age * (1 - share));
        }
      }
      add(from.clone(), to.clone(), 0);
      rebuild();
    },

    update(dt) {
      if (!samples.length) return;
      for (const sample of samples) sample.age += dt;
      while (samples.length && samples[0].age >= LIFE) samples.shift();
      if (samples.length) samples[0].first = true;
      rebuild();
    },

    reset() {
      samples.length = 0;
      first = true;
      rebuild();
    },

    edge: () => samples.map(({ to }) => to),
    strips: () => samples.filter((sample) => sample.first).length,
  };
}

// 兩條刀身的延長線在水平面上的交點，也就是揮動的中心。幾乎平行或交在很遠的地方時取握把的中點
function pivot(a, da, b, db, most) {
  const cross = da.x * db.z - da.z * db.x;
  const middle = { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 };
  if (Math.abs(cross) < 0.05) return middle;
  const t = ((b.x - a.x) * db.z - (b.z - a.z) * db.x) / cross;
  return Math.abs(t) > most ? middle : { x: a.x + da.x * t, z: a.z + da.z * t };
}

// 殘影：把角色目前的樣子留在原地，單色半透明，很快淡出
const GHOSTS = 4;
const FADE = 0.32;
const BEHIND = 1.5;

// away 為鏡頭看過去的方向：殘影沿著它往後退一點，畫面上的位置不變，但不會蓋住本人
export function createGhosts(scene, source, color, away = new THREE.Vector3()) {
  const skin = source.group.children[0];
  const list = Array.from({ length: GHOSTS }, () => {
    const material = new THREE.MeshBasicMaterial({ color: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.25), transparent: true, opacity: 0, toneMapped: false });
    const mesh = new THREE.SkinnedMesh(skin.geometry, material);
    const skeleton = new THREE.Skeleton(skin.skeleton.bones, skin.skeleton.boneInverses);
    skeleton.update = () => {}; // 骨頭的位置由 drop 複製，之後不再跟著角色動
    mesh.bindMode = THREE.DetachedBindMode; // 骨頭的位置已經是世界座標
    mesh.bind(skeleton, skin.bindMatrix);
    mesh.position.copy(away).multiplyScalar(BEHIND);
    mesh.visible = false;
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    scene.add(mesh);
    return { mesh, material, age: FADE };
  });
  let next = 0;
  return {
    drop() {
      const ghost = list[next];
      next = (next + 1) % GHOSTS;
      source.group.updateMatrixWorld(true);
      skin.skeleton.update();
      const { skeleton } = ghost.mesh;
      skeleton.boneMatrices.set(skin.skeleton.boneMatrices.subarray(0, skeleton.boneMatrices.length));
      if (skeleton.boneTexture) skeleton.boneTexture.needsUpdate = true;
      ghost.age = 0;
      ghost.mesh.visible = true;
      ghost.material.opacity = 0.5;
    },
    update(dt) {
      for (const ghost of list) {
        if (!ghost.mesh.visible) continue;
        ghost.age += dt;
        ghost.mesh.visible = ghost.age < FADE;
        ghost.material.opacity = 0.5 * Math.max(0, 1 - ghost.age / FADE);
      }
    },
    reset() {
      for (const { mesh } of list) mesh.visible = false;
    },
    dispose() {
      for (const { mesh, material } of list) {
        mesh.removeFromParent();
        mesh.skeleton.dispose();
        material.dispose();
      }
    },
    alive: () => list.filter(({ mesh }) => mesh.visible).length,
  };
}
