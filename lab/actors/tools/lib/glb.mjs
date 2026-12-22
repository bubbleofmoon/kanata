import { createHash } from 'node:crypto';

export const COMPONENT = {
  BYTE: 5120,
  UNSIGNED_BYTE: 5121,
  SHORT: 5122,
  UNSIGNED_SHORT: 5123,
  UNSIGNED_INT: 5125,
  FLOAT: 5126,
};

export const TYPE_SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };

export function sha256(buf) {
  return createHash('sha256').update(buf).digest('hex');
}

function align4(n) {
  return (n + 3) & ~3;
}

export function parseGlb(buf) {
  if (!Buffer.isBuffer(buf)) buf = Buffer.from(buf);
  if (buf.length < 20) throw new Error('GLB 过短');
  if (buf.readUInt32LE(0) !== 0x46546c67) throw new Error('不是 GLB 文件头');
  if (buf.readUInt32LE(4) !== 2) throw new Error('只支持 glTF 2.0 二进制');
  const declared = buf.readUInt32LE(8);
  if (declared !== buf.length) throw new Error('GLB 声明长度与文件不符');
  let offset = 12;
  let json = null;
  let bin = Buffer.alloc(0);
  const chunks = [];
  while (offset + 8 <= buf.length) {
    const len = buf.readUInt32LE(offset);
    const type = buf.readUInt32LE(offset + 4);
    const data = buf.subarray(offset + 8, offset + 8 + len);
    if (data.length !== len) throw new Error('GLB 区块被截断');
    chunks.push({ type, length: len });
    if (type === 0x4e4f534a) json = JSON.parse(data.toString('utf8').replace(/\0+$/g, '').trim());
    if (type === 0x004e4942) bin = Buffer.from(data);
    offset += 8 + len;
  }
  if (!json) throw new Error('GLB 缺少 JSON 区块');
  return { json, bin, chunks };
}

export function packGlb(json, bin) {
  const cloned = { ...json };
  if (cloned.buffers && cloned.buffers[0]) {
    cloned.buffers[0] = { ...cloned.buffers[0], byteLength: bin.length };
  }
  const jsonBytes = Buffer.from(JSON.stringify(cloned), 'utf8');
  const jsonPad = Buffer.alloc(align4(jsonBytes.length) - jsonBytes.length, 0x20);
  const jsonChunk = Buffer.concat([jsonBytes, jsonPad]);
  const binPad = Buffer.alloc(align4(bin.length) - bin.length, 0);
  const binChunk = Buffer.concat([bin, binPad]);
  const header = Buffer.alloc(12);
  header.writeUInt32LE(0x46546c67, 0);
  header.writeUInt32LE(2, 4);
  header.writeUInt32LE(12 + 8 + jsonChunk.length + 8 + binChunk.length, 8);
  const jh = Buffer.alloc(8);
  jh.writeUInt32LE(jsonChunk.length, 0);
  jh.writeUInt32LE(0x4e4f534a, 4);
  const bh = Buffer.alloc(8);
  bh.writeUInt32LE(binChunk.length, 0);
  bh.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([header, jh, jsonChunk, bh, binChunk]);
}

export class GlbBuilder {
  constructor(generator = 'KANATA lab procedural geometry') {
    this.json = {
      asset: { version: '2.0', generator },
      scene: 0,
      scenes: [{ nodes: [] }],
      nodes: [],
      meshes: [],
      accessors: [],
      bufferViews: [],
      buffers: [{}],
      materials: [],
    };
    this.parts = [];
    this.byteLength = 0;
  }

  addBufferView(buf, { target, byteStride } = {}) {
    const offset = align4(this.byteLength);
    if (offset > this.byteLength) {
      this.parts.push(Buffer.alloc(offset - this.byteLength));
      this.byteLength = offset;
    }
    const view = { buffer: 0, byteOffset: this.byteLength, byteLength: buf.length };
    if (target) view.target = target;
    if (byteStride) view.byteStride = byteStride;
    this.parts.push(Buffer.from(buf));
    this.byteLength += buf.length;
    const index = this.json.bufferViews.length;
    this.json.bufferViews.push(view);
    return index;
  }

  addAccessor(data, componentType, type, opts = {}) {
    const typed =
      ArrayBuffer.isView(data) || data instanceof ArrayBuffer
        ? data
        : new Float32Array(data);
    const buf = Buffer.from(
      typed instanceof ArrayBuffer
        ? new Uint8Array(typed)
        : new Uint8Array(typed.buffer, typed.byteOffset, typed.byteLength)
    );
    const nComp = TYPE_SIZE[type];
    if (!nComp) throw new Error('未知 accessor 类型 ' + type);
    const count = opts.count ?? buf.length / (nComp * componentBytes(componentType));
    const view = this.addBufferView(buf, { target: opts.target, byteStride: opts.byteStride });
    const acc = { bufferView: view, componentType, count, type };
    if (opts.normalized) acc.normalized = true;
    if (opts.minMax || opts.requireMinMax) {
      const values = toNumbers(typed, componentType);
      const min = new Array(nComp).fill(Infinity);
      const max = new Array(nComp).fill(-Infinity);
      for (let i = 0; i < count; i++) {
        for (let c = 0; c < nComp; c++) {
          const v = values[i * nComp + c];
          if (v < min[c]) min[c] = v;
          if (v > max[c]) max[c] = v;
        }
      }
      acc.min = min;
      acc.max = max;
    }
    const index = this.json.accessors.length;
    this.json.accessors.push(acc);
    return index;
  }

  finish() {
    const bin = Buffer.concat(this.parts);
    const padded = Buffer.concat([bin, Buffer.alloc(align4(bin.length) - bin.length)]);
    return packGlb(this.json, padded);
  }
}

function componentBytes(ct) {
  switch (ct) {
    case COMPONENT.BYTE:
    case COMPONENT.UNSIGNED_BYTE:
      return 1;
    case COMPONENT.SHORT:
    case COMPONENT.UNSIGNED_SHORT:
      return 2;
    case COMPONENT.UNSIGNED_INT:
    case COMPONENT.FLOAT:
      return 4;
    default:
      throw new Error('未知 componentType ' + ct);
  }
}

function toNumbers(typed, ct) {
  if (typed instanceof Float32Array) return typed;
  const out = [];
  for (let i = 0; i < typed.length; i++) out.push(typed[i]);
  if (ct === COMPONENT.UNSIGNED_BYTE && typed instanceof Uint8Array) return typed;
  return out;
}

export function readAccessor(json, bin, index) {
  const acc = json.accessors[index];
  if (!acc) throw new Error('accessor 不存在: ' + index);
  const view = json.bufferViews[acc.bufferView];
  const cSize = componentBytes(acc.componentType);
  const nComp = TYPE_SIZE[acc.type];
  const stride = view.byteStride || cSize * nComp;
  const start = (view.byteOffset || 0) + (acc.byteOffset || 0);
  const out = new Array(acc.count * nComp);
  for (let i = 0; i < acc.count; i++) {
    for (let c = 0; c < nComp; c++) {
      const pos = start + i * stride + c * cSize;
      let v;
      switch (acc.componentType) {
        case COMPONENT.FLOAT:
          v = bin.readFloatLE(pos);
          break;
        case COMPONENT.UNSIGNED_SHORT:
          v = bin.readUInt16LE(pos);
          break;
        case COMPONENT.SHORT:
          v = bin.readInt16LE(pos);
          break;
        case COMPONENT.UNSIGNED_INT:
          v = bin.readUInt32LE(pos);
          break;
        case COMPONENT.UNSIGNED_BYTE:
          v = bin.readUInt8(pos);
          break;
        case COMPONENT.BYTE:
          v = bin.readInt8(pos);
          break;
        default:
          throw new Error('不支持的 componentType ' + acc.componentType);
      }
      if (acc.normalized) {
        if (acc.componentType === COMPONENT.UNSIGNED_BYTE) v /= 255;
        else if (acc.componentType === COMPONENT.UNSIGNED_SHORT) v /= 65535;
      }
      out[i * nComp + c] = v;
    }
  }
  return { values: out, count: acc.count, components: nComp, acc };
}

/** 只读核对：摘要、蒙皮、片段、外部 URI、扩展和资源计数。 */
export function describeGlb(buf, filename = '') {
  const { json, bin } = parseGlb(buf);
  const externalUris = [];
  (json.buffers || []).forEach((b, i) => b.uri && externalUris.push({ kind: 'buffer', index: i, uri: b.uri }));
  (json.images || []).forEach((im, i) => im.uri && externalUris.push({ kind: 'image', index: i, uri: im.uri }));
  const animations = (json.animations || []).map((a) => ({
    name: a.name || '',
    channels: (a.channels || []).length,
    targets: [...new Set((a.channels || []).map((c) => c.target?.path))].sort(),
    weightChannels: (a.channels || []).filter((c) => c.target?.path === 'weights').length,
    duration:
      a.samplers && json.accessors
        ? Math.max(
            0,
            ...a.samplers.map((s) => {
              const acc = json.accessors[s.input];
              return acc?.max?.[0] ?? 0;
            })
          )
        : 0,
  }));
  const skins = (json.skins || []).map((s, i) => ({
    index: i,
    name: s.name || '',
    joints: (s.joints || []).length,
    skeleton: s.skeleton ?? null,
    inverseBindMatrices: s.inverseBindMatrices ?? null,
  }));
  const meshes = (json.meshes || []).map((m, i) => ({
    index: i,
    name: m.name || '',
    primitives: (m.primitives || []).length,
    morphTargets: (m.primitives || []).reduce((n, p) => Math.max(n, (p.targets || []).length), 0),
    morphTargetNames: m.extras?.targetNames || [],
    skinned: (m.primitives || []).every((p) => p.attributes?.JOINTS_0 !== undefined && p.attributes?.WEIGHTS_0 !== undefined),
  }));
  return {
    filename,
    bytes: buf.length,
    sha256: sha256(buf),
    asset: json.asset || {},
    sceneCount: (json.scenes || []).length,
    nodeCount: (json.nodes || []).length,
    meshCount: meshes.length,
    meshes,
    skins,
    animations,
    animationNames: animations.map((a) => a.name),
    materials: (json.materials || []).length,
    materialNames: (json.materials || []).map((m) => m.name || ''),
    images: (json.images || []).length,
    textures: (json.textures || []).length,
    externalUris,
    extensionsUsed: json.extensionsUsed || [],
    extensionsRequired: json.extensionsRequired || [],
    rootExtensionKeys: Object.keys(json.extensions || {}),
    animationNamesRaw: (json.animations || []).map((a) => a.name || ''),
    morphWeightChannels: animations.reduce((n, a) => n + a.weightChannels, 0),
    totalBinBytes: bin.length,
  };
}

export function validateGlbStructure(buf) {
  const errors = [];
  const { json, bin } = parseGlb(buf);
  const checkIndex = (arr, idx, label) => {
    if (!Array.isArray(arr)) return;
    if (!Number.isInteger(idx) || idx < 0 || idx >= arr.length) errors.push(`${label} 越界: ${idx}`);
  };
  for (const [i, acc] of (json.accessors || []).entries()) {
    checkIndex(json.bufferViews, acc.bufferView, `accessor[${i}].bufferView`);
    const view = json.bufferViews?.[acc.bufferView];
    if (view) {
      const c = componentBytes(acc.componentType);
      const need = (acc.byteOffset || 0) + (view.byteStride || c * TYPE_SIZE[acc.type]) * (acc.count - 1) + c * TYPE_SIZE[acc.type];
      if (need > view.byteLength) errors.push(`accessor[${i}] 超过 bufferView 长度`);
      if ((view.byteOffset || 0) + view.byteLength > bin.length) errors.push(`bufferView[${acc.bufferView}] 超过 BIN 长度`);
    }
  }
  (json.meshes || []).forEach((m, mi) => {
    (m.primitives || []).forEach((p, pi) => {
      for (const [k, v] of Object.entries(p.attributes || {})) checkIndex(json.accessors, v, `mesh[${mi}].primitive[${pi}].${k}`);
      if (p.indices !== undefined) checkIndex(json.accessors, p.indices, `mesh[${mi}].primitive[${pi}].indices`);
      (p.targets || []).forEach((t, ti) => {
        for (const [k, v] of Object.entries(t)) checkIndex(json.accessors, v, `mesh[${mi}].primitive[${pi}].target[${ti}].${k}`);
      });
    });
  });
  (json.skins || []).forEach((s, si) => {
    (s.joints || []).forEach((j, ji) => checkIndex(json.nodes, j, `skin[${si}].joints[${ji}]`));
    if (s.inverseBindMatrices !== undefined) checkIndex(json.accessors, s.inverseBindMatrices, `skin[${si}].inverseBindMatrices`);
  });
  (json.animations || []).forEach((a, ai) => {
    (a.samplers || []).forEach((s, si) => {
      checkIndex(json.accessors, s.input, `animation[${ai}].sampler[${si}].input`);
      checkIndex(json.accessors, s.output, `animation[${ai}].sampler[${si}].output`);
    });
    (a.channels || []).forEach((c, ci) => {
      checkIndex(a.samplers, c.sampler, `animation[${ai}].channel[${ci}].sampler`);
      checkIndex(json.nodes, c.target?.node, `animation[${ai}].channel[${ci}].target.node`);
    });
  });
  return { ok: errors.length === 0, errors };
}
