// 璃奈的機器人裝與璃奈板，發動動畫與遊戲共用。
// 硬殼一片片掛在骨頭上，跟著動作走；原本的衣服照同樣的進度藏起來。單位為骨頭的單位（world 的 10 倍）。
// 動畫裡一片片長出來；遊戲裡（whole）合併成一整件，只多畫幾次。
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { PALM } from '../anim/arms.js';
import { clamp01 } from '../math.js';
import { merged, toon } from './toon.js';

const [BLUE, PALE, DEEP, WHITE, DARK, PINK, BLACK] = ['#5cc3d2', '#a9e6ee', '#3d94ad', '#f6f9fc', '#38465f', '#ff5fb4', '#25222e'];
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const box = (w, h, d, x = 0, y = 0, z = 0, r = 0.12) => new RoundedBoxGeometry(w, h, d, 2, r).translate(x, y, z);
const can = (top, bottom, from, to, sides = 28) => new THREE.CylinderGeometry(top, bottom, to - from, sides).translate(0, (from + to) / 2, 0);
const ball = (r, x = 0, y = 0, z = 0) => new THREE.SphereGeometry(r, 18, 10).translate(x, y, z);
const hoop = (r, thick, y) => new THREE.TorusGeometry(r, thick, 5, 24).rotateX(Math.PI / 2).translate(0, y, 0);
const solid = (parts, options) => {
  const mesh = new THREE.Mesh(merged(parts), toon({ vertexColors: true, side: THREE.DoubleSide, ...options }));
  mesh.castShadow = true;
  return mesh;
};
const glowing = (parts) => Object.assign(new THREE.Mesh(merged(parts), new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide })), { name: '發光' });

// ---- 璃奈板 ----

const OUTLINE = [[0, 0.6], [0.53, 1], [1, 0.62], [1, -0.5], [0.62, -1], [-0.62, -1], [-1, -0.5], [-1, 0.62], [-0.53, 1]]; // 照手稿：上緣像貓耳，中間凹下去
const outline = (scale, Kind = THREE.Shape) => new Kind(OUTLINE.map(([x, y]) => new THREE.Vector2(x * scale, y * scale)));
const FACES = {
  blank: { color: '#ffffff', dots: [] }, // 換表情的瞬間
  smile: { color: '#f04fa3', dots: [[5, 8, ['XX', 'XX', 'XX', 'XX', 'XX', 'XX']], [17, 8, ['XX', 'XX', 'XX', 'XX', 'XX', 'XX']], [6, 16, ['XX........XX', '.XXX....XXX.', '...XXXXXX...']]] },
  angry: { color: '#e0262b', dots: [[4, 8, ['XXX...', 'X..XXX', '.X...X', '..XXXX']], [14, 8, ['...XXX', 'XXX..X', 'X...X.', 'XXXX..']], [9, 16, ['..XX..', '.X..X.', 'XXXXXX']]] },
};
function screen({ color, dots }) {
  const [cell, cells] = [20, 24]; // 一格幾個像素、一邊幾格
  const side = cell * cells;
  const data = new Uint8Array(side * side * 4).fill(255);
  const shade = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  for (const [x, y, rows] of dots) rows.forEach((row, j) => [...row].forEach((dot, i) => {
    if (dot !== 'X') return;
    // 每一格之間留 1 像素的白線；資料由最下面一列開始
    for (let v = 0; v < cell - 1; v++) for (let u = 0; u < cell - 1; u++) data.set(shade, ((side - 1 - (y + j) * cell - v) * side + (x + i) * cell + u) * 4);
  }));
  const map = new THREE.DataTexture(data, side, side);
  return Object.assign(map, { colorSpace: THREE.SRGBColorSpace, anisotropy: 8, magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true });
}

const HEAR = { x: 2.95, y: 9.9 }; // 耳機
const [SIZE, FRONT, MIDDLE] = [2.45, 2.75, 10.35]; // 板子的半寬、離頭中心多遠、中心的高度
function board() {
  const group = new THREE.Group();
  const rim = outline(SIZE);
  rim.holes.push(outline(SIZE * 0.86, THREE.Path));
  const depth = 0.55;
  const parts = [
    [new THREE.ExtrudeGeometry(rim, { depth, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).translate(0, MIDDLE, FRONT), BLUE],
    [new THREE.ExtrudeGeometry(outline(SIZE * 0.95), { depth: 0.12, bevelEnabled: false }).translate(0, MIDDLE, FRONT), PALE],
  ];
  // 兩側連到耳機的藍粉條紋
  for (const side of [1, -1]) {
    [[1, 0.62, PINK], [0.62, 0.12, BLUE], [0.12, -0.05, PINK], [-0.05, -0.6, BLUE], [-0.6, -0.8, PINK]].forEach(([from, to, color]) => {
      const strip = new THREE.PlaneGeometry(1, 1, 12, 1);
      const { position } = strip.attributes;
      for (let i = 0; i < position.count; i++) {
        const along = position.getX(i) + 0.5; // 0 在板子，1 在耳機
        const tall = (1.5 * (1 - along) + 0.6 * along) * (position.getY(i) > 0 ? from : to);
        position.setXYZ(i, side * (SIZE * 0.97 + (HEAR.x - SIZE * 0.97) * Math.sin(along * Math.PI * 0.5)), MIDDLE * (1 - along) + HEAR.y * along + tall, FRONT + 0.15 - along * (FRONT - 0.1));
      }
      strip.computeVertexNormals();
      parts.push([strip, color]);
    });
    parts.push(
      [new THREE.CylinderGeometry(0.95, 0.95, 0.6, 32).rotateZ(Math.PI / 2).translate(side * (HEAR.x + 0.1), HEAR.y, 0), BLACK],
      [new THREE.CylinderGeometry(0.75, 0.75, 0.2, 32).rotateZ(Math.PI / 2).translate(side * (HEAR.x + 0.42), HEAR.y, 0), '#3b3747'],
    );
  }
  // 頭帶與貓耳
  const arc = new THREE.CatmullRomCurve3(Array.from({ length: 25 }, (_, i) => {
    const a = (i / 24) * Math.PI;
    return V(Math.cos(a) * 3.12, HEAR.y + Math.sin(a) * 3.6, 0);
  }));
  parts.push([new THREE.TubeGeometry(arc, 32, 0.17, 8), BLACK]);
  for (const side of [1, -1]) {
    const ear = (grow, z, color) => {
      const shape = new THREE.Shape([[-0.75, -0.25], [0.75, -0.25], [0.1, 1.45]].map(([x, y]) => new THREE.Vector2(x * grow, y * grow)));
      return [new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 2 }).translate(0, grow < 1 ? 0.06 : 0, z - 0.18).scale(side, 1, 1).rotateZ(-side * 0.42).translate(side * 1.75, HEAR.y + 3.02, 0), color];
    };
    parts.push(ear(1, 0, BLACK), ear(0.6, 0.12, '#565063'));
  }
  group.add(solid(parts));
  const maps = Object.fromEntries(Object.entries(FACES).map(([name, face]) => [name, screen(face)]));
  const plate = new THREE.ShapeGeometry(outline(SIZE * 0.88));
  const { position, uv } = plate.attributes;
  for (let i = 0; i < position.count; i++) uv.setXY(i, position.getX(i) / (2 * SIZE) + 0.5, position.getY(i) / (2 * SIZE) + 0.5);
  const face = new THREE.Mesh(plate.translate(0, MIDDLE, FRONT + 0.3), new THREE.MeshBasicMaterial({ map: maps.smile, toneMapped: false }));
  group.add(face);
  face.name = '璃奈板的臉';
  return { group, face, setFace: (name) => (face.material.map = maps[name]), dispose: () => Object.values(maps).forEach((map) => map.dispose()) };
}

// ---- 機器人裝 ----

// 沿著骨頭的一節：長度 1 沿 +Y，伸長時縮放
const upperArm = (l) => [[ball(0.5), DARK], [new THREE.SphereGeometry(0.66, 24, 12, 0, Math.PI * 2, 0, Math.PI * 0.55).rotateX(Math.PI).scale(1, 0.95, 1).translate(0, 0.32, 0), BLUE], [hoop(0.655, 0.05, 0.34), WHITE], [can(0.4, 0.42, 0.2, l), BLUE]];
const foreArm = (l) => [[ball(0.4), DARK], [can(0.56, 0.42, 0.18, l + 0.1), BLUE], [hoop(0.45, 0.05, 0.34), WHITE], [can(0.62, 0.62, l + 0.1, l + PALM), PALE], [hoop(0.62, 0.05, l + 0.14), PINK], [can(0.46, 0.46, l + PALM, l + PALM + 0.06), DARK]];
const thigh = (l) => [[can(0.4, 0.42, 0.1, l), DARK], [can(0.52, 0.47, 0.55, l - 0.35), BLUE], [hoop(0.5, 0.045, l - 0.4), WHITE]];
const shin = (l) => [[ball(0.42), DARK], [can(0.6, 0.47, 0.3, l - 0.02), BLUE], [hoop(0.6, 0.055, l - 0.1), WHITE], [box(0.62, 0.62, 0.3, 0, 0.02, 0.36, 0.13), PALE], [box(0.16, 0.7, 0.12, 0, 0.95, 0.5, 0.05), PINK]];
const foot = [[box(1.05, 0.5, 1.75, 0, 0.27, 0.35, 0.2), BLUE], [box(1.12, 0.2, 1.85, 0, 0.1, 0.35, 0.08), WHITE], [box(0.7, 0.45, 0.5, 0, 0.5, 0.7, 0.15), PALE]];

// 上半身：胸甲、腹部、領子。座標為原始姿勢的位置
function chest() {
  const lathe = (points, z, color) => [new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), 36).scale(1, 1, 0.84).translate(0, 0, z), color];
  const plate = (points, depth, z, color) => [new THREE.ExtrudeGeometry(new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y))), { depth, bevelEnabled: true, bevelSize: 0.06, bevelThickness: 0.08, bevelSegments: 3 }).translate(0, 0, z), color];
  return [
    lathe([[0.001, 5.55], [0.74, 5.55], [0.7, 5.9], [0.78, 6.25]], 0, DARK),
    lathe([[0.72, 6.15], [0.92, 6.45], [1.02, 6.95], [0.95, 7.35], [0.6, 7.62], [0.001, 7.65]], 0, BLUE),
    lathe([[0.5, 7.5], [0.56, 7.8], [0.46, 7.82], [0.4, 7.5]], 0, WHITE),
    ...[1, -1].map((side) => plate([[0.09, 6.28], [0.09, 7.36], [0.62, 7.36], [0.8, 6.95], [0.6, 6.42]].map(([x, y]) => [x * side, y]), 0.3, 0.55, PALE)),
    [box(1.5, 0.95, 0.5, 0, 6.95, -0.85, 0.15), BLUE], // 背包
    ...[1, -1].map((side) => [can(0.24, 0.3, -0.35, 0.3, 20).translate(side * 0.42, 6.6, -1.05), DARK]),
  ];
}
// 腰帶與十片裙甲，各自掛在原本裙子的骨頭上
const WAIST = 5.62;
function skirtPlate(at, wide) {
  const plate = (top, bottom, from, to, color) => {
    const piece = new THREE.CylinderGeometry(top, bottom, from - to, 6, 1, true, at - wide / 2, wide);
    return [piece.scale(1, 1, 0.92).translate(0, (from + to) / 2, 0.16), color];
  };
  const R = (y) => 0.86 + (WAIST - y) * 0.44;
  return [[...plate(R(5.6), R(4.05), 5.6, 4.05, BLUE)], [...plate(R(4.35) + 0.03, R(4.12) + 0.03, 4.35, 4.12, WHITE)], [...plate(R(4.05), R(3.88), 4.05, 3.88, DEEP)]];
}

// 每個頂點在第幾步被蓋住：胸 0–1、裙 1–2、手臂 2–3、腿 3–4，頭與脖子不蓋
function coverOf({ name }, x, y) {
  if (/足|ひざ|つま先/.test(name)) return 3.02 + 0.96 * clamp01((4.7 - y) / 4.7);
  if (/腕|ひじ|手|指/.test(name)) return 2.02 + 0.96 * clamp01((Math.abs(x) - 0.8) / 2.75); // 裝甲比袖子短，多出來的袖口最後才一起消失
  if (/ｽｶｰﾄ|下半身|[ＡＢＣＤ][１２]/.test(name) || (/上半身/.test(name) && y < 5.9)) return 1.02 + 0.96 * clamp01((5.9 - y) / 2.1);
  if (/上半身|肩|ﾌｰﾄﾞ|ﾊﾟｰｶｰ/.test(name)) return 0.5;
  return 99;
}
function hideClothes(mesh) {
  const skin = mesh.group.children[0];
  const { geometry } = skin;
  if (!geometry.attributes.cover) {
    const { position, skinIndex } = geometry.attributes;
    const cover = Float32Array.from({ length: position.count }, (_, i) => coverOf(skin.skeleton.bones[skinIndex.getX(i)], position.getX(i), position.getY(i)));
    geometry.setAttribute('cover', new THREE.BufferAttribute(cover, 1));
  }
  const worn = { value: 0 };
  const plain = skin.material;
  const dressed = plain.map((original) => {
    const material = original.clone();
    material.onBeforeCompile = (shader) => {
      shader.uniforms.worn = worn;
      shader.vertexShader = shader.vertexShader.replace('void main() {', 'attribute float cover; varying float vCover;\nvoid main() { vCover = cover;');
      shader.fragmentShader = shader.fragmentShader.replace('void main() {', 'uniform float worn; varying float vCover;\nvoid main() { if (vCover < worn) discard;');
    };
    material.customProgramCacheKey = () => 'worn';
    return material;
  });
  return {
    wear(step) {
      worn.value = step;
      skin.material = step > 0 ? dressed : plain;
    },
    dispose() {
      skin.material = plain;
      for (const material of dressed) material.dispose();
    },
  };
}

// 把掛在骨頭上的零件合併成一整件，一起跟著骨架動
function fuse(skin, parts, restOf) {
  const { bones } = skin.skeleton;
  const pieces = parts.map((part) => {
    part.updateMatrix();
    const matrix = part.matrix.clone();
    let holder = part.parent;
    for (; !holder.isBone; holder = holder.parent) {
      holder.updateMatrix();
      matrix.premultiply(holder.matrix);
    }
    const geometry = part.geometry.clone().applyMatrix4(matrix.premultiply(new THREE.Matrix4().setPosition(restOf(holder))));
    const { count } = geometry.attributes.position;
    const index = bones.indexOf(holder);
    geometry.setAttribute('skinIndex', new THREE.BufferAttribute(new Uint16Array(count * 4).map((_, i) => (i % 4 ? 0 : index)), 4));
    geometry.setAttribute('skinWeight', new THREE.BufferAttribute(new Float32Array(count * 4).map((_, i) => (i % 4 ? 0 : 1)), 4));
    return geometry;
  });
  const whole = new THREE.SkinnedMesh(mergeGeometries(pieces), parts[0].material);
  whole.castShadow = parts[0].castShadow;
  whole.frustumCulled = false;
  whole.bind(skin.skeleton, skin.bindMatrix);
  for (const piece of pieces) piece.dispose();
  for (const [i, part] of parts.entries()) {
    part.removeFromParent();
    part.geometry.dispose();
    if (i) part.material.dispose();
  }
  skin.add(whole);
  return whole;
}

export function createSuit(mesh, { whole = false } = {}) {
  const bone = (name) => mesh.bones.get(name);
  const skin = mesh.group.children[0];
  // 原始姿勢的位置。骨頭會被動作移動，要用骨架記下來的
  const restOf = (part) => new THREE.Vector3().setFromMatrixPosition(skin.skeleton.boneInverses[skin.skeleton.bones.indexOf(part)]).negate();
  const rest = (name) => restOf(bone(name));
  const clothes = hideClothes(mesh);
  const hung = [];
  const hang = (name, object, at = V()) => {
    object.position.copy(at);
    bone(name).add(object);
    hung.push(object);
    return object;
  };
  // 沿著骨頭往下一節長出來。回傳 (0..1) 的函式；front 為朝前的一面
  const limb = (name, next, make) => {
    const way = bone(next).position.clone();
    const length = way.length();
    const y = way.normalize();
    const z = V(0, 0, 1).addScaledVector(y, -y.z).normalize();
    const part = hang(name, solid(make(length)));
    part.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
    return (grown) => {
      part.visible = grown > 0;
      part.scale.set(1, Math.max(0.001, grown), 1);
    };
  };
  const mask = board();
  hang('頭', mask.group, rest('頭').negate());

  const body = hang('上半身', new THREE.Group());
  const core = V(0, 6.86, 0.98); // 胸口的發光核心，像鋼鐵人的反應爐
  const torso = solid([...chest(), [new THREE.CylinderGeometry(0.31, 0.31, 0.14, 32).rotateX(Math.PI / 2).translate(core.x, core.y, core.z - 0.06), WHITE]]);
  torso.add(glowing([[new THREE.CircleGeometry(0.23, 32).translate(core.x, core.y, core.z + 0.02), PINK], [new THREE.CircleGeometry(0.12, 32).translate(core.x, core.y, core.z + 0.03), '#ffe3f3']]));
  const middle = V(0, 6.6, 0);
  body.position.copy(middle).sub(rest('上半身'));
  torso.position.copy(middle).negate();
  body.add(torso);

  const belt = hang('下半身', solid([[new THREE.CylinderGeometry(0.88, 0.92, 0.3, 36).scale(1, 1, 0.9).translate(0, 5.6, 0.12), WHITE], [box(0.5, 0.34, 0.2, 0, 5.6, 0.92, 0.07), PINK]]), rest('下半身').negate());
  // 裙甲縫隙後面的一層
  const lining = hang('下半身', solid([[new THREE.CylinderGeometry(0.82, 1.32, 1.35, 36, 1, true).scale(1, 1, 0.92).translate(0, 4.85 - WAIST, 0.16), DEEP]]), V(0, WAIST, 0).sub(rest('下半身')));
  const plates = [1, -1].flatMap((side) => [18, 54, 90, 126, 162].map((degrees, i) => {
    const name = `${side > 0 ? '左' : '右'}ｽｶｰﾄ${'１２３４５'[i]}`;
    const at = V(0, WAIST, 0).sub(rest(name));
    const holder = hang(name, new THREE.Group(), at);
    const plate = solid(skirtPlate((side * degrees * Math.PI) / 180, (32 * Math.PI) / 180));
    plate.position.y = -WAIST;
    holder.add(plate);
    return holder;
  }));
  const arms = ['左', '右'].map((mark) => [limb(`${mark}腕`, `${mark}ひじ`, upperArm), limb(`${mark}ひじ`, `${mark}手首`, foreArm)]);
  const legs = ['左', '右'].map((mark) => {
    const boot = hang(`${mark}足首`, solid(foot), V(0, -rest(`${mark}足首`).y, 0));
    return [limb(`${mark}足`, `${mark}ひざ`, thigh), limb(`${mark}ひざ`, `${mark}足首`, shin), (grown) => (boot.visible = grown > 0)];
  });
  const grow = (list, amount) => list.forEach((parts) => {
    const steps = parts.length === 3 ? [[0, 0.47], [0.47, 0.94], [0.94, 1]] : [[0, 0.42], [0.42, 1]];
    parts.forEach((part, i) => part(clamp01((amount - steps[i][0]) / (steps[i][1] - steps[i][0]))));
  });
  const dispose = () => {
    clothes.dispose();
    mask.dispose();
    for (const object of hung) {
      object.removeFromParent();
      object.traverse(({ geometry, material }) => {
        geometry?.dispose();
        material?.dispose();
      });
    }
  };
  if (whole) {
    const [hard, bright] = [[], []];
    for (const object of hung) object.traverse((part) => part.isMesh && part !== mask.face && (part.name === '發光' ? bright : hard).push(part));
    const light = fuse(skin, bright, restOf); // 發光的零件掛在胸甲下面，要先拆下來
    hung.push(light, fuse(skin, hard, restOf));
    mask.setFace('angry');
    const all = [mask.face, ...hung.slice(-2)];
    const show = (on) => {
      clothes.wear(on ? 4 : 0);
      for (const part of all) part.visible = on;
    };
    show(false);
    return { show, dispose };
  }
  return {
    // step 為 0–4：胸、裙、手臂、腿，依序穿上；mask 為板子的大小（0 為還沒出現），chest 為胸甲彈出來的大小
    wear(step, { mask: size = 1, face = 'smile', chest: pop = 1 } = {}) {
      clothes.wear(step);
      mask.group.visible = size > 0;
      mask.group.scale.setScalar(Math.max(size, 0.001));
      mask.group.position.copy(rest('頭')).negate().add(V(0, MIDDLE, FRONT).multiplyScalar(1 - size)); // 以板子為中心放大，才不會切進臉裡
      mask.setFace(face);
      body.visible = step > 0;
      body.scale.setScalar(Math.max(pop, 0.001));
      const skirt = clamp01(step - 1);
      belt.visible = skirt > 0;
      for (const plate of [lining, ...plates]) {
        plate.visible = skirt > 0;
        plate.scale.set(1, Math.max(0.001, skirt), 1);
      }
      grow(arms, clamp01(step - 2));
      grow(legs, clamp01(step - 3));
    },
    dispose,
  };
}
