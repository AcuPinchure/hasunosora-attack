// 角色檔的編碼與解碼，轉檔工具（Node）與前端（瀏覽器）共用。
// 版面：'LW3D'、u32 JSON 長度（little-endian）、JSON、補齊到 4 bytes、二進位區。
// JSON 記錄每一段在二進位區的位置與元素個數；每段都對齊 4 bytes，
// typed array 可以直接建在原本的緩衝區上，不必複製。

const MAGIC = 'LW3D';
const HEADER = 8;

const ARRAYS = {
  positions: Float32Array,
  normals: Float32Array,
  uvs: Float32Array,
  colors: Float32Array,
  skinIndex: Uint16Array,
  skinWeight: Float32Array,
  indices: Uint32Array,
};

// 每個頂點占幾個元素
const PER_VERTEX = { positions: 3, normals: 3, uvs: 2, colors: 3, skinIndex: 2, skinWeight: 2 };

const isCount = (value) => Number.isInteger(value) && value >= 0;
const isObject = (value) => typeof value === 'object' && value !== null && !Array.isArray(value);
const align = (size) => Math.ceil(size / 4) * 4;
const mapValues = (object, fn) =>
  Object.fromEntries(Object.entries(object).map(([key, value]) => [key, fn(value, key)]));

export function encodeChar(model) {
  const sections = [];
  let size = 0;
  // 登記一段資料，回傳它在二進位區的位置
  const add = (array) => {
    const at = size;
    sections.push([at, array]);
    size += align(array.byteLength);
    return { at, length: array.length };
  };

  const meta = {
    bones: model.bones,
    groups: model.groups,
    arrays: mapValues(ARRAYS, (_, name) => add(model[name])),
    morphs: mapValues(model.morphs, (m) => ({ indices: add(m.indices), offsets: add(m.offsets) })),
    textures: model.textures.map(add),
  };
  meta.size = size;

  const json = new TextEncoder().encode(JSON.stringify(meta));
  const start = align(HEADER + json.length);
  const out = new Uint8Array(start + size);
  out.set(new TextEncoder().encode(MAGIC));
  new DataView(out.buffer).setUint32(4, json.length, true);
  out.set(json, HEADER);
  for (const [at, array] of sections)
    out.set(new Uint8Array(array.buffer, array.byteOffset, array.byteLength), start + at);
  return out;
}

export function decodeChar(buf) {
  const fail = (reason) => {
    throw new Error(`角色檔損毀：${reason}`);
  };
  const text = new TextDecoder();

  if (buf.byteLength < HEADER || text.decode(new Uint8Array(buf, 0, 4)) !== MAGIC)
    fail('檔頭不是 LW3D');
  const jsonLength = new DataView(buf).getUint32(4, true);
  const start = align(HEADER + jsonLength);
  if (start > buf.byteLength) fail('JSON 超出檔案範圍');

  let meta;
  try {
    meta = JSON.parse(text.decode(new Uint8Array(buf, HEADER, jsonLength)));
  } catch {
    fail('JSON 無法解析');
  }
  const shaped =
    isObject(meta) &&
    isCount(meta.size) &&
    isObject(meta.arrays) &&
    isObject(meta.morphs) &&
    [meta.bones, meta.groups, meta.textures].every(Array.isArray);
  if (!shaped) fail('metadata 格式不符');
  if (buf.byteLength !== start + meta.size) fail('檔案長度不符');

  const view = (Type, section) => {
    const { at, length } = section ?? {};
    const inside =
      isCount(at) &&
      at % 4 === 0 &&
      isCount(length) &&
      at + length * Type.BYTES_PER_ELEMENT <= meta.size;
    if (!inside) fail('區段超出範圍或沒有對齊');
    return new Type(buf, start + at, length);
  };

  const data = {
    ...mapValues(ARRAYS, (Type, name) => view(Type, meta.arrays[name])),
    bones: meta.bones,
    morphs: mapValues(meta.morphs, (m) => ({
      indices: view(Uint32Array, m?.indices),
      offsets: view(Float32Array, m?.offsets),
    })),
    groups: meta.groups,
    textures: meta.textures.map((section) => view(Uint8Array, section)),
  };
  const problem = findProblem(data);
  if (problem) fail(problem);
  return data;
}

// 檢查各部分彼此一致、編號都在範圍內，壞資料才不會拖到繪圖時才出錯。
// 每筆資料只掃一次。回傳問題描述，沒有問題則回傳 undefined。
function findProblem(data) {
  const { indices, skinIndex, bones, morphs, groups, textures } = data;
  const vertices = Math.floor(data.positions.length / 3);
  const below = (array, limit) => array.every((value) => value < limit);

  if (Object.entries(PER_VERTEX).some(([name, size]) => data[name].length !== vertices * size))
    return '頂點屬性長度不一致';
  if (!below(indices, vertices)) return '三角形索引超出頂點數';
  if (!below(skinIndex, bones.length)) return '蒙皮骨頭編號超出範圍';

  const boneFits = (bone) =>
    typeof bone?.name === 'string' &&
    Number.isInteger(bone.parent) &&
    bone.parent >= -1 &&
    bone.parent < bones.length &&
    Array.isArray(bone.pos) &&
    bone.pos.length === 3 &&
    bone.pos.every(Number.isFinite);
  if (!bones.every(boneFits)) return '骨頭資料不符';

  const morphFits = (morph) =>
    below(morph.indices, vertices) && morph.offsets.length === morph.indices.length * 3;
  if (!Object.values(morphs).every(morphFits)) return '表情資料不符';

  const groupFits = (group) =>
    isCount(group?.start) &&
    isCount(group.count) &&
    group.start + group.count <= indices.length &&
    Number.isInteger(group.texture) &&
    group.texture >= -1 &&
    group.texture < textures.length &&
    typeof group.transparent === 'boolean';
  if (!groups.every(groupFits)) return '群組超出範圍';
}
