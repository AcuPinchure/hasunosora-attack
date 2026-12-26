// 把解碼後的角色資料做成可動的 three.js 模型。
// 同一位角色的複本共用幾何、貼圖與材質，只有骨架和表情強度各自一份。
import * as THREE from 'three';

const SCALE = 0.1; // 1 world unit = 10 PMD units

// 卡通上色的三階明暗，由暗到亮；所有角色共用，不釋放
const gradientMap = new THREE.DataTexture(new Uint8Array([150, 210, 255]), 3, 1, THREE.RedFormat);
gradientMap.needsUpdate = true;

export async function createCharacterMesh(data) {
  const order = parentFirst(data.bones);
  // 等每一張都有結果，失敗時才能全部關閉
  const results = await Promise.allSettled(data.textures.map(createTexture));
  const textures = results.flatMap(({ value }) => value ?? []);
  try {
    const failed = results.find(({ status }) => status === 'rejected');
    if (failed) throw failed.reason;
    return createInstance({
      bones: data.bones,
      order,
      parents: data.bones.map(({ parent }) => parent),
      rests: data.bones.map(({ pos }) => pos),
      // 骨頭在原始姿勢下都沒有旋轉，反矩陣就是反向平移
      boneInverses: data.bones.map(({ pos: [x, y, z] }) => new THREE.Matrix4().makeTranslation(-x, -y, -z)),
      geometry: createGeometry(data),
      materials: data.groups.map((group) => createMaterial(group, textures)),
      textures,
      users: 0,
    });
  } catch (error) {
    closeImages(textures);
    throw error;
  }
}

// 不等垃圾回收，立刻釋放解開的圖片
function closeImages(textures) {
  for (const { image } of textures) image.close();
}

function createInstance(shared) {
  const { geometry, materials, textures } = shared;
  const bones = createBones(shared);
  const mesh = new THREE.SkinnedMesh(geometry, materials);
  // 邊界球不會跟著骨頭更新，會誤判成在畫面外而消失
  mesh.frustumCulled = false;
  mesh.add(...bones.filter((_, i) => shared.bones[i].parent === -1));
  mesh.bind(new THREE.Skeleton(bones, shared.boneInverses), new THREE.Matrix4());

  const group = new THREE.Group();
  group.scale.setScalar(SCALE);
  group.add(mesh);

  shared.users++;
  let disposed = false;
  // 半透明或閃白時換成自己的一份材質，用到時才建立
  let own = null;
  let opacity = 1;
  let flash = 0;
  const glow = new THREE.Color();
  const tint = new THREE.Color();
  function dress() {
    if (opacity >= 1 && flash <= 0) {
      mesh.material = materials;
      return;
    }
    own ??= materials.map((material) => Object.assign(material.clone(), { transparent: true }));
    for (const material of own) {
      material.opacity = opacity;
      material.emissive.copy(glow).multiplyScalar(flash);
    }
    mesh.material = own;
  }
  return {
    group,
    bones: new Map(bones.map((bone) => [bone.name, bone])),
    influences: mesh.morphTargetInfluences,
    // 給 crowd.js 一次畫很多位時使用
    parts: { geometry, materials, rig: { bones, order: shared.order, parents: shared.parents, rests: shared.rests } },
    get glow() {
      return tint.copy(glow).multiplyScalar(flash);
    },
    get opacity() {
      return opacity;
    },

    setMorph(key, value) {
      const index = mesh.morphTargetDictionary?.[key];
      if (index === undefined) throw new Error(`角色沒有表情 ${key}`);
      mesh.morphTargetInfluences[index] = value;
    },

    // 淡入淡出：1 為原本的樣子
    setOpacity(value) {
      opacity = value;
      dress();
    },

    // 閃白或染色：0 為原本的樣子，1 為全白（或指定的顏色）
    setFlash(value, color = '#ffffff') {
      flash = value;
      glow.set(color);
      dress();
    },

    // 複本從原始姿勢、無表情開始
    clone: () => createInstance(shared),

    // 最後一位使用者離開時才釋放共用資源
    dispose() {
      if (disposed) return;
      disposed = true;
      group.removeFromParent();
      mesh.skeleton.dispose();
      for (const material of own ?? []) material.dispose();
      if (--shared.users > 0) return;
      for (const resource of [geometry, ...materials, ...textures]) resource.dispose();
      closeImages(textures);
    },
  };
}

// 回傳父骨頭必在子骨頭之前的編號順序。檔案不保證順序，也可能損壞成環。
function parentFirst(bones) {
  const order = [];
  const state = new Array(bones.length); // undefined → 'visiting' → 'done'
  for (let start = 0; start < bones.length; start++) {
    const chain = [];
    for (let i = start; i !== -1 && state[i] !== 'done'; i = bones[i].parent) {
      if (state[i] === 'visiting') throw new Error(`角色檔損毀：骨頭 ${bones[i].name} 的父子關係循環`);
      state[i] = 'visiting';
      chain.push(i);
    }
    for (const i of chain.reverse()) {
      state[i] = 'done';
      order.push(i);
    }
  }
  return order;
}

function createBones({ bones, order }) {
  const made = [];
  for (const i of order) {
    const { name, parent, pos } = bones[i];
    const bone = new THREE.Bone();
    bone.name = name;
    bone.position.fromArray(pos);
    if (parent !== -1) {
      bone.position.sub(new THREE.Vector3().fromArray(bones[parent].pos)); // 檔案記的是絕對座標
      made[parent].add(bone);
    }
    made[i] = bone;
  }
  return made;
}

function createGeometry(data) {
  const geometry = new THREE.BufferGeometry();
  const set = (name, array, size) => geometry.setAttribute(name, new THREE.BufferAttribute(array, size));
  set('position', data.positions, 3);
  set('normal', data.normals, 3);
  set('uv', data.uvs, 2);
  set('color', linearColors(data.colors), 3);
  const { skinIndex, skinWeight } = padSkin(data);
  set('skinIndex', skinIndex, 4);
  set('skinWeight', skinWeight, 4);
  geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
  data.groups.forEach(({ start, count }, i) => geometry.addGroup(start, count, i));

  // three 需要每個頂點都有位移；整份幾何由所有複本共用，所以只展開一次
  geometry.morphTargetsRelative = true;
  const targets = Object.entries(data.morphs).map(([key, { indices, offsets }]) => {
    const dense = new Float32Array(data.positions.length);
    indices.forEach((vertex, i) => dense.set(offsets.subarray(i * 3, i * 3 + 3), vertex * 3));
    const target = new THREE.BufferAttribute(dense, 3);
    target.name = key;
    return target;
  });
  if (targets.length) geometry.morphAttributes.position = targets;
  return geometry;
}

function linearColors(srgb) {
  const linear = new Float32Array(srgb.length);
  const color = new THREE.Color();
  for (let i = 0; i < srgb.length; i += 3)
    color.fromArray(srgb, i).convertSRGBToLinear().toArray(linear, i);
  return linear;
}

// 檔案每個頂點兩組骨頭，three 固定要四組
function padSkin(data) {
  const vertices = data.skinIndex.length / 2;
  const skinIndex = new Uint16Array(vertices * 4);
  const skinWeight = new Float32Array(vertices * 4);
  for (let i = 0; i < vertices; i++) {
    const [a, b] = data.skinWeight.subarray(i * 2, i * 2 + 2);
    skinIndex.set(data.skinIndex.subarray(i * 2, i * 2 + 2), i * 4);
    // 權重總和為 0 時頂點會縮到原點，改為完全綁在第一根骨頭
    skinWeight.set(a + b > 0 ? [a, b] : [1, 0], i * 4);
  }
  return { skinIndex, skinWeight };
}

async function createTexture(png) {
  const bitmap = await createImageBitmap(new Blob([png], { type: 'image/png' }), {
    colorSpaceConversion: 'none',
    premultiplyAlpha: 'none',
  });
  const texture = new THREE.Texture(bitmap);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping; // 來源的 UV 會超出 0..1
  texture.needsUpdate = true;
  return texture;
}

function createMaterial({ texture, transparent }, textures) {
  return new THREE.MeshToonMaterial({
    map: textures[texture] ?? null,
    gradientMap,
    vertexColors: true,
    side: THREE.DoubleSide, // 來源有些面的正反與法線不一致
    transparent, // three 會在不透明的之後才畫
    alphaTest: transparent ? 0.01 : 0,
    forceSinglePass: true, // 透明雙面材質預設畫兩次，這裡有寫入深度，一次即可
  });
}
