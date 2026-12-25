// 做出殭屍用的精簡版角色：貼圖合成一張、減少三角形、拿掉手指的骨頭。輸入與輸出都是 encodeChar 的資料格式。
// 眼睛與表情會動到的頂點原封不動，其餘的頂點只會變少、不會移動，所以權重與顏色都沿用原本的。
import { MeshoptSimplifier } from 'meshoptimizer';
import { decodeImage, encodePNG } from './image.mjs';

await MeshoptSimplifier.ready;

const ATLAS = 1024;
const PAD = 6; // 每塊周圍多留幾個像素，縮小顯示時才不會混到鄰居的顏色
const UNUSED_BONES = /指|ＩＫ/;
// 減面時各種差異的份量：法線、貼圖位置、顏色
const WEIGHTS = { normal: 0.5, uv: 1, color: 1 };

export function simplifyCharacter(char, { triangles = 5000 } = {}) {
  const merged = mergeTextures(char);
  const indices = reduce(merged, char, triangles * 3);
  const { sources } = merged;

  // 只留還用得到的頂點，並把透明的三角形排到後面
  const kept = new Map(); // 合併後的頂點 → 輸出頂點
  const sorted = [false, true].map((transparent) => {
    const list = [];
    for (let i = 0; i < indices.length; i += 3)
      if (sources[indices[i]].transparent === transparent) list.push(...indices.subarray(i, i + 3));
    return list;
  });
  const out = sorted.flat().map((vertex) => {
    if (!kept.has(vertex)) kept.set(vertex, kept.size);
    return kept.get(vertex);
  });
  const list = [...kept.keys()];
  const pick = (array, size) => {
    const picked = new array.constructor(list.length * size);
    list.forEach((vertex, i) => picked.set(array.subarray(sources[vertex].from * size, (sources[vertex].from + 1) * size), i * size));
    return picked;
  };

  const copies = Map.groupBy(list.keys(), (i) => sources[list[i]].from); // 原頂點 → 輸出頂點
  const [opaque, transparent] = sorted.map(({ length }) => length);
  return {
    positions: pick(char.positions, 3),
    normals: pick(char.normals, 3),
    uvs: new Float32Array(list.flatMap((vertex) => merged.uvs[vertex])),
    colors: pick(char.colors, 3),
    indices: new Uint32Array(out),
    morphs: Object.fromEntries(Object.entries(char.morphs).map(([key, morph]) => [key, followMorph(morph, copies)])),
    groups: [
      { start: 0, count: opaque, texture: 0, transparent: false },
      { start: opaque, count: transparent, texture: 0, transparent: true },
    ].filter(({ count }) => count),
    textures: [merged.texture],
    ...dropBones(char.bones, pick(char.skinIndex, 2), pick(char.skinWeight, 2)),
  };
}

function followMorph({ indices, offsets }, copies) {
  const pairs = [...indices].flatMap((vertex, i) => (copies.get(vertex) ?? []).map((copy) => [copy, offsets.subarray(i * 3, i * 3 + 3)]));
  return { indices: new Uint32Array(pairs.map(([copy]) => copy)), offsets: new Float32Array(pairs.flatMap(([, offset]) => [...offset])) };
}

// 拿掉手指與 IK 的骨頭，原本跟著它們的頂點改跟著留下來的上一層
function dropBones(bones, skinIndex, skinWeight) {
  const stay = bones.map(({ name }) => !UNUSED_BONES.test(name));
  const order = new Map(bones.flatMap((_, i) => (stay[i] ? [i] : [])).map((i, n) => [i, n]));
  const owner = (i) => {
    while (i !== -1 && !stay[i]) i = bones[i].parent;
    return i === -1 ? -1 : order.get(i);
  };
  return {
    bones: bones.flatMap((bone, i) => (stay[i] ? [{ ...bone, parent: owner(bone.parent) }] : [])),
    skinIndex: skinIndex.map((i) => Math.max(0, owner(i))),
    skinWeight,
  };
}

// ---- 減少三角形 ----

function reduce({ indices, sources, uvs }, char, target) {
  const size = sources.length;
  const positions = new Float32Array(size * 3);
  const attributes = new Float32Array(size * 8);
  const lock = new Uint8Array(size);
  const moving = new Set(Object.values(char.morphs).flatMap((morph) => [...morph.indices]));
  const onEye = (from) => [0, 1].some((k) => char.skinWeight[from * 2 + k] > 0 && /目/.test(char.bones[char.skinIndex[from * 2 + k]].name));
  sources.forEach(({ from }, i) => {
    positions.set(char.positions.subarray(from * 3, from * 3 + 3), i * 3);
    attributes.set([...char.normals.subarray(from * 3, from * 3 + 3), ...uvs[i], ...char.colors.subarray(from * 3, from * 3 + 3)], i * 8);
    lock[i] = moving.has(from) || onEye(from) ? 1 : 0;
  });
  const { normal, uv, color } = WEIGHTS;
  const weights = [normal, normal, normal, uv, uv, color, color, color];
  if (indices.length <= target) return indices;
  // 先保留貼圖與法線的接縫；還是太多時才允許跨過接縫
  for (const flags of [[], ['Permissive']]) {
    const [result] = MeshoptSimplifier.simplifyWithAttributes(indices, positions, 3, attributes, 8, weights, lock, target, 1, flags);
    if (result.length <= target) return result;
  }
  throw new Error(`減不到 ${target / 3} 個三角形`);
}

// ---- 合併貼圖 ----

// 每組材質依相連的面分塊，平移整數格讓超出 0..1 的 UV 盡量靠近原圖，再把用到的範圍（含重複的部分）畫進一張圖。
// 回傳每個頂點對應的原頂點與新 UV；同一頂點被不同材質用到時會有好幾份
function mergeTextures(char) {
  const images = char.textures.map((png) => decodeImage(Buffer.from(png), 'png'));
  images.push({ width: 1, height: 1, data: new Uint8Array([255, 255, 255, 255]) }); // 沒有貼圖的材質用白色
  const sources = [];
  const places = []; // 每個頂點 { u, v, tile }，單位為原圖的像素
  const indices = new Uint32Array(char.indices.length);
  const tiles = [];

  for (const { start, count, texture, transparent } of char.groups) {
    const plain = texture === -1;
    const image = plain ? images.length - 1 : texture;
    const { width, height } = images[image];
    const own = new Map();
    for (let i = start; i < start + count; i++) {
      const from = char.indices[i];
      if (!own.has(from)) {
        own.set(from, sources.length);
        const [u, v] = plain ? [0.5, 0.5] : char.uvs.subarray(from * 2, from * 2 + 2);
        sources.push({ from, transparent });
        places.push({ u: u * width, v: v * height });
      }
      indices[i] = own.get(from);
    }
    const found = islands(indices.subarray(start, start + count)).map((vertices) => {
      const move = [['u', width], ['v', height]].map(([axis, size]) => {
        const values = vertices.map((n) => places[n][axis]);
        return Math.round((Math.min(...values) + Math.max(...values)) / 2 / size - 0.5) * size;
      });
      for (const n of vertices) {
        places[n].u -= move[0];
        places[n].v -= move[1];
      }
      return { image, vertices, ...bounds(vertices.map((n) => places[n])) };
    });
    tiles.push(...joinTiles(found));
  }
  tiles.forEach((tile) => tile.vertices.forEach((n) => (places[n].tile = tile)));

  const { scale, width, height } = arrange(tiles);
  const data = new Uint8Array(width * height * 4);
  for (const tile of tiles) paint(data, width, tile, images[tile.image], scale);
  return {
    indices,
    sources,
    uvs: places.map(({ u, v, tile }) => [(tile.x + PAD + (u - tile.left) * scale) / width, (tile.y + PAD + (v - tile.top) * scale) / height]),
    texture: new Uint8Array(encodePNG({ width, height, data })),
  };
}

// 以共用頂點相連的面分成一塊一塊，回傳每一塊的頂點
function islands(indices) {
  const parent = new Map();
  const root = (n) => {
    while (parent.get(n) !== n) {
      parent.set(n, parent.get(parent.get(n)));
      n = parent.get(n);
    }
    return n;
  };
  for (const n of indices) parent.set(n, n);
  for (let i = 0; i < indices.length; i += 3) for (const k of [1, 2]) parent.set(root(indices[i + k]), root(indices[i]));
  return [...Map.groupBy(parent.keys(), root).values()];
}

const bounds = (points) => ({
  left: Math.floor(Math.min(...points.map(({ u }) => u))),
  top: Math.floor(Math.min(...points.map(({ v }) => v))),
  right: Math.max(...points.map(({ u }) => u)),
  bottom: Math.max(...points.map(({ v }) => v)),
});
const spanOf = ({ left, top, right, bottom }) => [right - left, bottom - top];
const areaOf = (tile) => spanOf(tile).reduce((area, length) => area * (length + 2 * PAD), 1);

// 同一張圖上的範圍，合起來比較省空間就合併
function joinTiles(list) {
  const joined = [];
  for (let tile of list) {
    for (let i = 0; i < joined.length; i++) {
      const other = joined[i];
      const both = {
        image: tile.image, vertices: [...tile.vertices, ...other.vertices],
        left: Math.min(tile.left, other.left), top: Math.min(tile.top, other.top),
        right: Math.max(tile.right, other.right), bottom: Math.max(tile.bottom, other.bottom),
      };
      if (areaOf(both) > areaOf(tile) + areaOf(other)) continue;
      tile = both;
      joined.splice(i, 1);
      i = -1; // 變大之後，前面不能合併的可能又可以了
    }
    joined.push(tile);
  }
  return joined;
}

// 由高到矮一排一排放；放不下就整體縮小
function arrange(tiles) {
  const sorted = [...tiles].sort((a, b) => spanOf(b)[1] - spanOf(a)[1]);
  for (let scale = 1; scale > 0.05; scale *= 0.94) {
    let [x, y, row, right] = [0, 0, 0, 0];
    for (const tile of sorted) {
      [tile.width, tile.height] = spanOf(tile).map((length) => Math.ceil(length * scale) + 1 + 2 * PAD);
      if (x + tile.width > ATLAS) [x, y, row] = [0, y + row, 0];
      Object.assign(tile, { x, y });
      x += tile.width;
      row = Math.max(row, tile.height);
      right = Math.max(right, x);
    }
    if (right <= ATLAS && y + row <= ATLAS) return { scale, width: right, height: y + row };
  }
  throw new Error('貼圖放不進一張圖');
}

// 把原圖用到的範圍（含周圍留白）畫進大圖；原圖上下左右重複
function paint(data, atlasWidth, { x, y, left, top, width, height }, image, scale) {
  const wrap = (value, size) => ((value % size) + size) % size;
  const pixel = (column, row, k) => image.data[(wrap(row, image.height) * image.width + wrap(column, image.width)) * 4 + k];
  for (let j = 0; j < height; j++)
    for (let i = 0; i < width; i++) {
      const u = left + (i - PAD + 0.5) / scale - 0.5;
      const v = top + (j - PAD + 0.5) / scale - 0.5;
      const [column, row] = [Math.floor(u), Math.floor(v)];
      const [fu, fv] = [u - column, v - row];
      for (let k = 0; k < 4; k++)
        data[((y + j) * atlasWidth + x + i) * 4 + k] = Math.round(
          (pixel(column, row, k) * (1 - fu) + pixel(column + 1, row, k) * fu) * (1 - fv) +
          (pixel(column, row + 1, k) * (1 - fu) + pixel(column + 1, row + 1, k) * fu) * fv,
        );
    }
}
