// PMD 模型解析。MMD 是左手座標系，輸出轉成右手座標（z 取負、三角形繞向反轉）。
// 長度單位維持 PMD 原值，縮放由使用端處理。

const sjis = new TextDecoder('shift_jis');

export function parsePMD(buf) {
  if (buf.toString('latin1', 0, 3) !== 'Pmd') throw new Error('不是 PMD 檔案');

  let at = 0;
  const need = (size) => {
    if (at + size > buf.length)
      throw new Error(`PMD 檔案截斷：位置 ${at} 需要 ${size} bytes，全長只有 ${buf.length}`);
  };
  // 前進 size bytes，回傳這一段的起點
  const take = (size) => {
    need(size);
    at += size;
    return at - size;
  };
  const u8 = () => buf.readUInt8(take(1));
  const u16 = () => buf.readUInt16LE(take(2));
  const u32 = () => buf.readUInt32LE(take(4));
  const f32 = () => buf.readFloatLE(take(4));
  const vec3 = () => [f32(), f32(), f32()];
  const mirrored = () => [f32(), f32(), -f32()];
  const text = (size) => {
    const start = take(size);
    const field = buf.subarray(start, start + size);
    const end = field.indexOf(0);
    return sjis.decode(end < 0 ? field : field.subarray(0, end));
  };
  // 配置陣列前先確認資料夠長，損毀的筆數才不會造成巨量配置
  const list = (length, minSize, read) => {
    need(length * minSize);
    return Array.from({ length }, read);
  };
  // 編號超出範圍代表檔案損毀，放過的話後面會默默產生壞資料
  const checkRange = (values, limit, what) => {
    if (values.some((value) => value >= limit)) throw new Error(`PMD ${what}超出範圍`);
  };

  take(283); // 標頭：magic、版本、模型名稱、註解

  const vertexCount = u32();
  need(vertexCount * 38);
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const skinIndex = new Uint16Array(vertexCount * 2);
  const skinWeight = new Float32Array(vertexCount * 2);
  for (let i = 0; i < vertexCount; i++) {
    positions.set(mirrored(), i * 3);
    normals.set(mirrored(), i * 3);
    uvs.set([f32(), f32()], i * 2);
    skinIndex.set([u16(), u16()], i * 2);
    const weight = u8(); // 第一根骨頭的百分比
    skinWeight.set([weight / 100, (100 - weight) / 100], i * 2);
    take(1); // 邊線旗標
  }

  const indexCount = u32();
  need(indexCount * 2);
  const indices = new Uint32Array(indexCount);
  for (let i = 0; i < indexCount; i += 3) {
    const [a, b, c] = [u16(), u16(), u16()];
    indices.set([a, c, b], i);
  }
  checkRange(indices, vertexCount, '三角形的頂點編號');

  const materials = list(u32(), 70, () => {
    const diffuse = vec3();
    const alpha = f32();
    take(16); // 高光
    const ambient = vec3();
    take(2); // toon 編號、邊線旗標
    const count = u32();
    const texture = text(20);
    return { diffuse, alpha, ambient, count, texture };
  });

  const bones = list(u16(), 39, () => {
    const name = text(20);
    const parent = u16();
    take(5); // 尾端骨頭、類型、IK 編號
    return { name, parent: parent === 0xffff ? -1 : parent, pos: mirrored() };
  });
  checkRange(skinIndex, bones.length, '蒙皮的骨頭編號');
  checkRange(bones.map((bone) => bone.parent), bones.length, '父骨頭編號');

  // IK 不使用，只跳過
  for (let i = u16(); i > 0; i--) {
    take(4); // IK 骨頭、目標骨頭
    const links = u8();
    take(6 + links * 2); // 迭代次數、角度限制、鏈
  }

  // base 列出所有表情會動到的頂點，其他表情的索引指向 base 的項目
  let base;
  const morphs = [];
  for (let i = u16(); i > 0; i--) {
    const name = text(20);
    const count = u32();
    const isBase = u8() === 0;
    need(count * 16);
    const indices = new Uint32Array(count);
    const offsets = new Float32Array(count * 3);
    for (let j = 0; j < count; j++) {
      const index = u32();
      // base 指向頂點，其他表情指向 base 的項目
      if (index >= (isBase ? vertexCount : (base?.length ?? 0)))
        throw new Error(`PMD 表情 ${name} 的索引超出範圍`);
      indices[j] = isBase ? index : base[index];
      offsets.set(mirrored(), j * 3);
    }
    if (isBase) base = indices;
    else morphs.push({ name, indices, offsets });
  }

  return { positions, normals, uvs, skinIndex, skinWeight, indices, materials, bones, morphs };
}
