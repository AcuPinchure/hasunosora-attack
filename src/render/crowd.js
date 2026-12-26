// 一次畫出同一位成員的所有殭屍：骨架寫進一張貼圖，每隻佔一列，由顯示卡各自變形。
// 120 隻也只需要幾十次繪製，不會每一隻都要一次。淡入淡出的另外一批，才能照透明的方式畫。
import * as THREE from 'three';

const SKIN_PARS = `
  attribute vec4 skinIndex;
  attribute vec4 skinWeight;
  uniform highp sampler2D crowdBones;
  uniform int crowdJoints;
  vec4 jointRow(int row) { // 來源每個頂點最多兩根骨頭
    ivec2 at = ivec2(0, gl_InstanceID);
    return texelFetch(crowdBones, at + ivec2(int(skinIndex.x) * 3 + row, 0), 0) * skinWeight.x
         + texelFetch(crowdBones, at + ivec2(int(skinIndex.y) * 3 + row, 0), 0) * skinWeight.y;
  }`;
const SKIN_BASE = 'vec4 jointX = jointRow(0); vec4 jointY = jointRow(1); vec4 jointZ = jointRow(2);';
const SKIN_NORMAL = 'objectNormal = vec3(dot(jointX.xyz, objectNormal), dot(jointY.xyz, objectNormal), dot(jointZ.xyz, objectNormal));';
const SKIN = 'vec4 skinned = vec4(transformed, 1.0); transformed = vec3(dot(jointX, skinned), dot(jointY, skinned), dot(jointZ, skinned));';

// lit 為一般的畫法，否則是畫影子用的深度
function crowdMaterial(source, uniforms, { lit = true, fading = false } = {}) {
  const material = source.clone();
  if (fading) material.transparent = true;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    const put = (stage, from, to) => {
      if (!shader[stage].includes(from)) throw new Error(`著色器沒有 ${from}`);
      shader[stage] = shader[stage].replace(from, to);
    };
    put('vertexShader', '#include <skinning_pars_vertex>', SKIN_PARS + (lit ? 'varying vec4 crowdGlow;' : ''));
    put('vertexShader', '#include <skinbase_vertex>', `${SKIN_BASE} vec4 glow = texelFetch(crowdBones, ivec2(crowdJoints * 3, gl_InstanceID), 0); ${lit ? 'crowdGlow = glow;' : ''}`);
    put('vertexShader', '#include <skinnormal_vertex>', SKIN_NORMAL);
    put('vertexShader', '#include <skinning_vertex>', lit ? SKIN : `${SKIN} if (glow.a <= 0.5) transformed = vec3(0.0);`); // 快要看不見的沒有影子
    if (!lit) return;
    put('fragmentShader', '#include <common>', '#include <common>\nvarying vec4 crowdGlow;');
    put('fragmentShader', 'vec3 totalEmissiveRadiance = emissive;', 'vec3 totalEmissiveRadiance = emissive + crowdGlow.rgb;');
    put('fragmentShader', 'vec4 diffuseColor = vec4( diffuse, opacity );', 'vec4 diffuseColor = vec4( diffuse, opacity * crowdGlow.a );');
  };
  material.customProgramCacheKey = () => `crowd-${lit}-${fading}`;
  return material;
}

// 依骨頭目前的姿勢算出貼圖的一列：每根骨頭三個 vec4（矩陣的前三列），相對於角色本身。
// 骨頭在原始姿勢下沒有旋轉，所以反矩陣只是平移
export function writeJoints({ bones, order, parents, rests }, world, row) {
  for (const i of order) {
    const { position: p, quaternion: q, scale: s } = bones[i];
    const { x, y, z, w } = q;
    const [xx, yy, zz, xy, xz, yz, wx, wy, wz] = [2 * x * x, 2 * y * y, 2 * z * z, 2 * x * y, 2 * x * z, 2 * y * z, 2 * w * x, 2 * w * y, 2 * w * z];
    const a = (1 - yy - zz) * s.x, b = (xy - wz) * s.y, c = (xz + wy) * s.z;
    const d = (xy + wz) * s.x, e = (1 - xx - zz) * s.y, f = (yz - wx) * s.z;
    const g = (xz - wy) * s.x, h = (yz + wx) * s.y, k = (1 - xx - yy) * s.z;
    const at = i * 12;
    const parent = parents[i];
    const rest = rests[i];
    for (let r = 0; r < 12; r += 4) {
      let m0, m1, m2, m3;
      if (parent === -1) {
        [m0, m1, m2, m3] = r === 0 ? [a, b, c, p.x] : r === 4 ? [d, e, f, p.y] : [g, h, k, p.z];
      } else {
        const from = parent * 12 + r;
        const w0 = world[from], w1 = world[from + 1], w2 = world[from + 2];
        m0 = w0 * a + w1 * d + w2 * g;
        m1 = w0 * b + w1 * e + w2 * h;
        m2 = w0 * c + w1 * f + w2 * k;
        m3 = w0 * p.x + w1 * p.y + w2 * p.z + world[from + 3];
      }
      world[at + r] = m0;
      world[at + r + 1] = m1;
      world[at + r + 2] = m2;
      world[at + r + 3] = m3;
      row[at + r] = m0;
      row[at + r + 1] = m1;
      row[at + r + 2] = m2;
      row[at + r + 3] = m3 - m0 * rest[0] - m1 * rest[1] - m2 * rest[2];
    }
  }
}

// mesh 為 character.js 的角色，capacity 不夠時會自動加倍
export function createCrowd(scene, mesh, { fading = false, capacity = 16 } = {}) {
  const { geometry, materials, rig } = mesh.parts;
  const joints = rig.bones.length;
  const width = joints * 3 + 1; // 最後一格放發光的顏色與透明度
  const uniforms = { crowdBones: { value: null }, crowdJoints: { value: joints } };
  const own = materials.map((material) => crowdMaterial(material, uniforms, { fading }));
  const shade = crowdMaterial(new THREE.MeshDepthMaterial(), uniforms, { lit: false });
  const scratch = new Float64Array(joints * 12);
  let batch = null;
  let used = 0;

  function build(size) {
    const old = batch;
    capacity = size;
    batch = new THREE.InstancedMesh(geometry, own, capacity);
    batch.name = 'crowd';
    batch.frustumCulled = false;
    batch.castShadow = true;
    batch.customDepthMaterial = shade;
    const count = Object.keys(geometry.morphAttributes).length ? geometry.morphAttributes.position.length : 0;
    if (count) for (let i = 0; i < capacity; i++) batch.setMorphAt(i, { morphTargetInfluences: new Array(count).fill(0) });
    batch.count = 0; // 表情貼圖依建立時的數量配置，之後才能歸零
    const texture = new THREE.DataTexture(new Float32Array(width * capacity * 4), width, capacity, THREE.RGBAFormat, THREE.FloatType);
    if (old) {
      texture.image.data.set(uniforms.crowdBones.value.image.data);
      batch.instanceMatrix.array.set(old.instanceMatrix.array);
      if (count) batch.morphTexture.image.data.set(old.morphTexture.image.data);
      uniforms.crowdBones.value.dispose();
      old.removeFromParent();
      old.dispose();
    }
    uniforms.crowdBones.value = texture;
    scene.add(batch);
  }
  build(capacity);

  return {
    get count() {
      return used;
    },
    get mesh() {
      return batch;
    },
    // 每一隻自己留著一列，姿勢沒變時不必重算
    createRow: () => new Float32Array(joints * 12),
    pose: ({ parts }, row) => writeJoints(parts.rig, scratch, row),

    // 第 i 隻發光的顏色
    glowAt(i) {
      return new THREE.Color().fromArray(uniforms.crowdBones.value.image.data, (i * width + joints * 3) * 4);
    },
    begin() {
      used = 0;
    },
    // mesh 的位置、表情、發光的顏色與透明度，加上 row 的骨架
    add({ group, influences, glow, opacity }, row) {
      if (used === capacity) build(capacity * 2);
      group.updateMatrix();
      batch.setMatrixAt(used, group.matrix);
      if (batch.morphTexture) batch.setMorphAt(used, { morphTargetInfluences: influences });
      const { data } = uniforms.crowdBones.value.image;
      const at = used * width * 4;
      data.set(row, at);
      data[at + joints * 12] = glow.r;
      data[at + joints * 12 + 1] = glow.g;
      data[at + joints * 12 + 2] = glow.b;
      data[at + joints * 12 + 3] = opacity;
      used++;
    },
    end() {
      batch.count = used;
      batch.visible = used > 0;
      if (!used) return;
      batch.instanceMatrix.needsUpdate = true;
      if (batch.morphTexture) batch.morphTexture.needsUpdate = true;
      uniforms.crowdBones.value.needsUpdate = true;
    },
    // 只留下前 amount 隻
    trim(amount) {
      used = amount;
      batch.count = used;
      batch.visible = used > 0;
    },
    dispose() {
      batch.removeFromParent();
      batch.dispose();
      uniforms.crowdBones.value.dispose();
      for (const material of [...own, shade]) material.dispose();
    },
  };
}
