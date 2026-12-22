// 标准 glTF 2.0 二进制（GLB）写出与独立读回。
// 只做本项目需要的子集：位置/法线/UV/顶点色/索引、PBR 标准材质、内嵌 PNG 贴图与节点 extras。
// 这里生成的是 Node 独立验证件，不是 Unity 导出物。
import { sha256 } from './util.mjs';

const COMPONENT = {
  FLOAT: 5126,
  UNSIGNED_INT: 5125,
  UNSIGNED_SHORT: 5123,
  UNSIGNED_BYTE: 5121,
  SHORT: 5122,
};
const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 };

function align4(n) {
  return (n + 3) & ~3;
}

export function writeGlb({ mapId, generator, extras, nodes, materials, texturePng }) {
  const chunks = [];
  let byteLength = 0;
  const bufferViews = [];
  const accessors = [];
  function addBufferView(buf, target) {
    const offset = align4(byteLength);
    if (offset > byteLength) {
      chunks.push(Buffer.alloc(offset - byteLength));
      byteLength = offset;
    }
    const copy = Buffer.from(buf);
    chunks.push(copy);
    byteLength += copy.length;
    const view = { buffer: 0, byteOffset: offset, byteLength: copy.length };
    if (target) view.target = target;
    bufferViews.push(view);
    return bufferViews.length - 1;
  }
  function addFloatAccessor(values, type, { minMax = false, target = 34962 } = {}) {
    const arr = Float32Array.from(values);
    const view = addBufferView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), target);
    const count = arr.length / TYPE_SIZE[type];
    const acc = { bufferView: view, componentType: COMPONENT.FLOAT, count, type };
    if (minMax) {
      const comps = TYPE_SIZE[type];
      const min = Array(comps).fill(Infinity);
      const max = Array(comps).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < comps; c++) {
          const v = arr[i * comps + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    accessors.push(acc);
    return accessors.length - 1;
  }
  function addIndexAccessor(indices) {
    let maxV = 0;
    for (let i = 0; i < indices.length; i++) if (indices[i] > maxV) maxV = indices[i];
    const useShort = maxV < 65535;
    const arr = useShort ? Uint16Array.from(indices) : Uint32Array.from(indices);
    const view = addBufferView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34963);
    accessors.push({
      bufferView: view,
      componentType: useShort ? COMPONENT.UNSIGNED_SHORT : COMPONENT.UNSIGNED_INT,
      count: arr.length,
      type: 'SCALAR',
    });
    return accessors.length - 1;
  }
  function addColorAccessor(colors, count) {
    const arr = new Uint8Array(count * 4);
    for (let i = 0; i < count; i++) {
      arr[i * 4] = Math.max(0, Math.min(255, Math.round(colors[i * 3] * 255)));
      arr[i * 4 + 1] = Math.max(0, Math.min(255, Math.round(colors[i * 3 + 1] * 255)));
      arr[i * 4 + 2] = Math.max(0, Math.min(255, Math.round(colors[i * 3 + 2] * 255)));
      arr[i * 4 + 3] = 255;
    }
    const view = addBufferView(Buffer.from(arr.buffer, arr.byteOffset, arr.byteLength), 34962);
    accessors.push({
      bufferView: view,
      componentType: COMPONENT.UNSIGNED_BYTE,
      normalized: true,
      count,
      type: 'VEC4',
    });
    return accessors.length - 1;
  }

  const materialNames = Object.keys(materials || {}).sort();
  const materialList = [];
  const materialIndex = new Map();
  let textureIndex = null;
  const images = [];
  const textures = [];
  const samplers = [];
  if (texturePng) {
    const view = addBufferView(texturePng);
    images.push({ bufferView: view, mimeType: 'image/png', name: 'kanata_local_grain' });
    samplers.push({
      magFilter: 9729,
      minFilter: 9987,
      wrapS: 10497,
      wrapT: 10497,
    });
    textures.push({ sampler: 0, source: 0 });
    textureIndex = 0;
  }
  for (const name of materialNames) {
    const def = materials[name];
    const factor = def.baseColorFactor || [1, 1, 1, 1];
    const pbr = {
      baseColorFactor: factor,
      metallicFactor: def.metallic ?? 0.0,
      roughnessFactor: def.roughness ?? 0.88,
    };
    if (def.texture !== false && textureIndex != null) pbr.baseColorTexture = { index: textureIndex };
    const m = {
      name,
      pbrMetallicRoughness: pbr,
      doubleSided: !!def.doubleSided,
      extras: { category: def.category || name, ...(def.extras || {}) },
    };
    if (def.alphaMode && def.alphaMode !== 'OPAQUE') {
      m.alphaMode = def.alphaMode;
      if (def.alphaMode === 'MASK') m.alphaCutoff = def.alphaCutoff ?? 0.5;
    }
    materialIndex.set(name, materialList.length);
    materialList.push(m);
  }

  const gltfNodes = [];
  const meshDefs = [];
  const rootChildren = [];
  for (const node of nodes) {
    const primitives = [];
    for (const part of node.parts) {
      if (!part.positions?.length) continue;
      if (!materials[part.material]) throw new Error('未定义材质 key：' + part.material);
      const attributes = {
        POSITION: addFloatAccessor(part.positions, 'VEC3', { minMax: true }),
      };
      if (part.normals?.length)
        attributes.NORMAL = addFloatAccessor(part.normals, 'VEC3');
      if (part.uvs?.length) attributes.TEXCOORD_0 = addFloatAccessor(part.uvs, 'VEC2');
      if (part.colors?.length) {
        const vcount = part.positions.length / 3;
        attributes.COLOR_0 = addColorAccessor(part.colors, vcount);
      }
      const idx = part.indices?.length ? part.indices : Array.from({ length: part.positions.length / 3 }, (_, i) => i);
      const primitive = {
        attributes,
        indices: addIndexAccessor(idx),
        material: materialIndex.get(part.material),
        mode: 4,
      };
      if (part.extras) primitive.extras = part.extras;
      primitives.push(primitive);
    }
    if (!primitives.length) continue;
    const meshIndex = meshDefs.length;
    meshDefs.push({ name: node.name, primitives });
    const nodeIndex = gltfNodes.length + 1;
    gltfNodes.push({
      name: node.name,
      mesh: meshIndex,
      extras: node.extras || {},
    });
    rootChildren.push(nodeIndex);
  }
  const rootExtras = {
    mapId,
    coordinateSystem: 'X east, Y up, Z south; metres',
    exportedBy: 'kanata-generation Node validation exporter (NOT a Unity export)',
    ...extras,
  };
  const rootNode = {
    name: 'KANATA_ROOT',
    children: rootChildren,
    extras: rootExtras,
  };
  const allNodes = [rootNode, ...gltfNodes];
  const gltf = {
    asset: {
      version: '2.0',
      generator: generator || 'kanata-generation-node/1.0 (independent validation artifact; not Unity)',
      extras: { note: 'Node 独立验证 GLB；非 Unity 生成。Unity 导出需在显卡机工程中运行。' },
    },
    scene: 0,
    scenes: [{ name: mapId || 'scene', nodes: [0], extras: rootExtras }],
    nodes: allNodes,
    meshes: meshDefs,
    materials: materialList,
    accessors,
    bufferViews,
    buffers: [{ byteLength }],
  };
  if (images.length) {
    gltf.images = images;
    gltf.textures = textures;
    gltf.samplers = samplers;
  }
  // 补齐二进制缓冲区对齐。
  const padded = align4(byteLength);
  if (padded > byteLength) {
    chunks.push(Buffer.alloc(padded - byteLength));
    byteLength = padded;
  }
  gltf.buffers[0].byteLength = byteLength;
  const bin = Buffer.concat(chunks, byteLength);
  let jsonBuf = Buffer.from(JSON.stringify(gltf), 'utf8');
  const jsonPad = align4(jsonBuf.length) - jsonBuf.length;
  if (jsonPad) jsonBuf = Buffer.concat([jsonBuf, Buffer.alloc(jsonPad, 0x20)]);
  const total = 12 + 8 + jsonBuf.length + 8 + bin.length;
  const out = Buffer.alloc(total);
  let o = 0;
  out.writeUInt32LE(0x46546c67, o);
  o += 4;
  out.writeUInt32LE(2, o);
  o += 4;
  out.writeUInt32LE(total, o);
  o += 4;
  out.writeUInt32LE(jsonBuf.length, o);
  o += 4;
  out.writeUInt32LE(0x4e4f534a, o);
  o += 4;
  jsonBuf.copy(out, o);
  o += jsonBuf.length;
  out.writeUInt32LE(bin.length, o);
  o += 4;
  out.writeUInt32LE(0x004e4942, o);
  o += 4;
  bin.copy(out, o);
  return out;
}

function readAccessor(gltf, bin, index) {
  const acc = gltf.accessors[index];
  if (!acc) throw new Error('GLB 缺少 accessor ' + index);
  if (acc.sparse) throw new Error('不支持 sparse accessor');
  const comps = TYPE_SIZE[acc.type];
  const view = gltf.bufferViews[acc.bufferView];
  const compSize = { 5126: 4, 5125: 4, 5123: 2, 5122: 2, 5121: 1 }[acc.componentType];
  if (!compSize) throw new Error('不支持 componentType ' + acc.componentType);
  const byteOffset = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const stride = view.byteStride || comps * compSize;
  const out = new Array(acc.count * comps);
  const dv = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < comps; c++) {
      const at = byteOffset + i * stride + c * compSize;
      let v;
      switch (acc.componentType) {
        case 5126:
          v = dv.getFloat32(at, true);
          break;
        case 5125:
          v = dv.getUint32(at, true);
          break;
        case 5123:
          v = dv.getUint16(at, true);
          break;
        case 5122:
          v = dv.getInt16(at, true);
          break;
        case 5121:
          v = dv.getUint8(at);
          break;
      }
      if (acc.normalized && acc.componentType !== 5126) {
        v /= acc.componentType === 5121 ? 255 : acc.componentType === 5123 ? 65535 : 32767;
      }
      out[i * comps + c] = v;
    }
  }
  return { values: out, comps, count: acc.count, componentType: acc.componentType, normalized: !!acc.normalized, min: acc.min, max: acc.max, type: acc.type };
}

export function parseGlb(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(input);
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('不是 GLB 文件');
  const version = buf.readUInt32LE(4);
  if (version !== 2) throw new Error('仅支持 glTF 2.0 GLB');
  const total = buf.readUInt32LE(8);
  if (total !== buf.length) throw new Error('GLB 长度字段与文件长度不一致');
  let offset = 12;
  let gltf = null;
  let bin = null;
  while (offset < buf.length) {
    const len = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (type === 0x4e4f534a) gltf = JSON.parse(data.toString('utf8'));
    else if (type === 0x004e4942) bin = data;
    offset += 8 + len;
  }
  if (!gltf || !bin) throw new Error('GLB 缺少 JSON 或 BIN 块');
  const materials = (gltf.materials || []).map((m, i) => {
    const pbr = m.pbrMetallicRoughness || {};
    return {
      index: i,
      name: m.name || 'material_' + i,
      category: m.extras?.category ?? m.name,
      baseColorFactor: pbr.baseColorFactor || [1, 1, 1, 1],
      metallicFactor: pbr.metallicFactor ?? 1,
      roughnessFactor: pbr.roughnessFactor ?? 1,
      alphaMode: m.alphaMode || 'OPAQUE',
      alphaCutoff: m.alphaCutoff ?? 0.5,
      doubleSided: !!m.doubleSided,
      baseColorTexture: pbr.baseColorTexture?.index ?? null,
      extras: m.extras || {},
    };
  });
  const images = (gltf.images || []).map((img, i) => {
    let bytes = null;
    if (img.bufferView != null) {
      const v = gltf.bufferViews[img.bufferView];
      bytes = buf.subarray(
        bin.byteOffset + (v.byteOffset || 0),
        bin.byteOffset + (v.byteOffset || 0) + v.byteLength
      );
    }
    return {
      index: i,
      name: img.name || null,
      mimeType: img.mimeType || null,
      uri: img.uri || null,
      bytes: bytes ? Buffer.from(bytes) : null,
      sha256: bytes ? sha256(bytes) : null,
    };
  });
  const textures = (gltf.textures || []).map((t, i) => ({
    index: i,
    source: t.source,
    sampler: t.sampler ?? null,
  }));
  const nodes = [];
  for (const n of gltf.nodes || []) {
    const entry = {
      name: n.name || '',
      extras: n.extras || {},
      meshIndex: n.mesh ?? null,
      primitives: [],
      children: n.children || [],
    };
    if (n.mesh != null) {
      const mesh = gltf.meshes[n.mesh];
      for (const p of mesh.primitives || []) {
        const attrs = p.attributes || {};
        const prim = {
          materialIndex: p.material ?? null,
          materialName: p.material != null ? materials[p.material]?.name : null,
          mode: p.mode ?? 4,
          extras: p.extras || {},
          position: attrs.POSITION != null ? readAccessor(gltf, bin, attrs.POSITION) : null,
          normal: attrs.NORMAL != null ? readAccessor(gltf, bin, attrs.NORMAL) : null,
          uv: attrs.TEXCOORD_0 != null ? readAccessor(gltf, bin, attrs.TEXCOORD_0) : null,
          color: attrs.COLOR_0 != null ? readAccessor(gltf, bin, attrs.COLOR_0) : null,
          indices: p.indices != null ? readAccessor(gltf, bin, p.indices) : null,
        };
        entry.primitives.push(prim);
      }
    }
    nodes.push(entry);
  }
  const root = nodes.find((n) => n.name === 'KANATA_ROOT') || nodes[0] || null;
  return {
    json: gltf,
    bin,
    asset: gltf.asset,
    rootExtras: gltf.scenes?.[gltf.scene ?? 0]?.extras || root?.extras || {},
    nodes,
    materials,
    images,
    textures,
    samplers: gltf.samplers || [],
    accessor: (i) => readAccessor(gltf, bin, i),
  };
}
