/**
 * 离线 GLB 白名单导出器（#68）。
 * 用法:
 *   node lab/actors/tools/filter-glb.mjs <input.glb> <output.glb>
 *     [--allow idle,nod,wave] [--prune-morph-targets] [--manifest out.json]
 * 只保留白名单内动画，剔除其余动画及其形态键权重轨道、外部图片/音频 URI、
 * 音视频扩展与 extras 中的音视频/口型字段；重新打包单缓冲区并可用 describeGlb 复查。
 * 注意：压缩不是授权判断，调用前仍须逐件核对模型、贴图与动作许可。
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  parseGlb,
  packGlb,
  describeGlb,
  validateGlbStructure,
  sha256,
} from './lib/glb.mjs';

const args = process.argv.slice(2);
if (args.length < 2) {
  console.error('用法: filter-glb.mjs <input.glb> <output.glb> [--allow a,b] [--prune-morph-targets] [--manifest out.json]');
  process.exit(2);
}
const inputPath = resolve(args[0]);
const outputPath = resolve(args[1]);
let allowed = null;
let pruneMorphTargets = false;
let manifestPath = null;
for (let i = 2; i < args.length; i++) {
  if (args[i] === '--allow') allowed = new Set((args[++i] || '').split(',').map((s) => s.trim()).filter(Boolean));
  else if (args[i] === '--prune-morph-targets') pruneMorphTargets = true;
  else if (args[i] === '--manifest') manifestPath = resolve(args[++i]);
  else throw new Error('未知参数: ' + args[i]);
}
if (!allowed) allowed = new Set(['idle', 'nod', 'wave']);

const sourceBytes = await readFile(inputPath);
const { json: srcJson, bin: srcBin } = parseGlb(sourceBytes);
const json = JSON.parse(JSON.stringify(srcJson));
const DANGEROUS_KEY = /audio|voice|lip|video|sound|music|recording|borrowed/i;
const DANGEROUS_EXT = /audio|voice|lip|video|sound/i;
const manifest = {
  tool: 'lab/actors/tools/filter-glb.mjs',
  policy: {
    allowedAnimations: [...allowed],
    removeWeightAnimationChannels: true,
    removeExternalImages: true,
    removeExternalBuffers: true,
    removeDangerousExtensions: true,
    pruneMorphTargets,
    note: 'Non-authorized content is excluded by name; license review remains required for every retained item.',
  },
  source: describeGlb(sourceBytes, inputPath),
  removedAnimations: [],
  removedMorphWeightChannels: [],
  removedExternalImages: [],
  removedExternalBuffers: [],
  removedTextures: [],
  removedExtensions: [],
  strippedExtras: [],
  prunedMorphTargets: false,
};

// 1) 动画白名单与形态键权重轨道剔除
const keptAnimations = [];
for (const anim of json.animations || []) {
  const name = anim.name || '';
  if (!allowed.has(name)) {
    manifest.removedAnimations.push({
      name,
      channels: (anim.channels || []).length,
      targets: [...new Set((anim.channels || []).map((c) => c.target?.path))].sort(),
    });
    continue;
  }
  const newSamplers = [];
  const samplerMap = new Map();
  const newChannels = [];
  for (const ch of anim.channels || []) {
    if (ch.target?.path === 'weights') {
      manifest.removedMorphWeightChannels.push({ animation: name, node: ch.target.node });
      continue;
    }
    if (!samplerMap.has(ch.sampler)) {
      samplerMap.set(ch.sampler, newSamplers.length);
      newSamplers.push(anim.samplers[ch.sampler]);
    }
    newChannels.push({ ...ch, sampler: samplerMap.get(ch.sampler) });
  }
  if (newChannels.length) keptAnimations.push({ ...anim, samplers: newSamplers, channels: newChannels });
}
if (keptAnimations.length) json.animations = keptAnimations;
else delete json.animations;

// 2) 可选：移除全部形态键与其目标
if (pruneMorphTargets) {
  for (const mesh of json.meshes || []) {
    if (mesh.weights) delete mesh.weights;
    if (mesh.extras) {
      delete mesh.extras.targetNames;
      if (!Object.keys(mesh.extras).length) delete mesh.extras;
    }
    for (const p of mesh.primitives || []) {
      if (p.targets) {
        manifest.prunedMorphTargets = true;
        delete p.targets;
      }
    }
  }
}

// 3) 移除外部图片并重建纹理引用
const imageMap = new Map();
const newImages = [];
for (const [i, img] of (json.images || []).entries()) {
  if (img.uri && !/^data:/i.test(img.uri)) {
    manifest.removedExternalImages.push({ index: i, name: img.name || '', uri: img.uri });
    continue;
  }
  imageMap.set(i, newImages.length);
  newImages.push(img);
}
if (newImages.length) json.images = newImages;
else if (json.images) {
  delete json.images;
}
const textureMap = new Map();
const newTextures = [];
for (const [i, tex] of (json.textures || []).entries()) {
  if (tex.source !== undefined && !imageMap.has(tex.source)) {
    manifest.removedTextures.push({ index: i, name: tex.name || '', reason: 'missing external image' });
    continue;
  }
  const copy = { ...tex };
  if (copy.source !== undefined) copy.source = imageMap.get(copy.source);
  textureMap.set(i, newTextures.length);
  newTextures.push(copy);
}
if (newTextures.length) json.textures = newTextures;
else if (json.textures) {
  delete json.textures;
  delete json.images;
  delete json.samplers;
}
// 递归重映射材质里的 *Texture 引用
function remapTextureRefs(node) {
  if (!node || typeof node !== 'object') return;
  if (Array.isArray(node)) {
    node.forEach(remapTextureRefs);
    return;
  }
  for (const key of Object.keys(node)) {
    const val = node[key];
    if (key.toLowerCase().endsWith('texture') && val && typeof val === 'object' && !Array.isArray(val) && 'index' in val) {
      if (textureMap.has(val.index)) val.index = textureMap.get(val.index);
      else {
        manifest.removedTextures.push({ removedReference: key, index: val.index });
        delete node[key];
      }
    } else {
      remapTextureRefs(val);
    }
  }
}
remapTextureRefs(json.materials || []);

// 3b) 移除未被任何图元引用的材质（例如只指向外部借用贴图的材质）
if (Array.isArray(json.materials)) {
  const usedMaterials = new Set();
  for (const mesh of json.meshes || []) {
    for (const p of mesh.primitives || []) {
      if (Number.isInteger(p.material)) usedMaterials.add(p.material);
    }
  }
  const matMap = new Map();
  const keptMaterials = [];
  manifest.removedMaterials = [];
  json.materials.forEach((m, i) => {
    if (!usedMaterials.has(i)) {
      manifest.removedMaterials.push({ index: i, name: m.name || '' });
      return;
    }
    matMap.set(i, keptMaterials.length);
    keptMaterials.push(m);
  });
  for (const mesh of json.meshes || []) {
    for (const p of mesh.primitives || []) {
      if (Number.isInteger(p.material) && matMap.has(p.material)) p.material = matMap.get(p.material);
    }
  }
  if (keptMaterials.length) json.materials = keptMaterials;
  else delete json.materials;
}

// 4) 移除外部缓冲区（仅保留主二进制缓冲区），外部 bufferIndex 的 view 无法离线保留
for (const [i, buf] of (json.buffers || []).entries()) {
  if (i > 0 || buf.uri) {
    manifest.removedExternalBuffers.push({ index: i, uri: buf.uri || null, byteLength: buf.byteLength });
  }
}

// 5) 剥离音视频扩展与 extras 中的媒体/口型字段
for (const key of Object.keys(json.extensions || {})) {
  if (DANGEROUS_EXT.test(key)) {
    manifest.removedExtensions.push({ scope: 'root', key });
    delete json.extensions[key];
  }
}
if (json.extensions && !Object.keys(json.extensions).length) delete json.extensions;
for (const field of ['extensionsUsed', 'extensionsRequired']) {
  if (Array.isArray(json[field])) {
    const before = json[field].length;
    json[field] = json[field].filter((k) => {
      if (DANGEROUS_EXT.test(k)) {
        manifest.removedExtensions.push({ scope: field, key: k });
        return false;
      }
      return true;
    });
    if (!json[field].length) delete json[field];
    void before;
  }
}
function sanitizeExtras(obj, path) {
  if (!obj || typeof obj !== 'object') return;
  if (Array.isArray(obj)) {
    obj.forEach((v, i) => sanitizeExtras(v, `${path}[${i}]`));
    return;
  }
  for (const key of Object.keys(obj)) {
    if (DANGEROUS_KEY.test(key)) {
      manifest.strippedExtras.push(`${path}.${key}`);
      delete obj[key];
    } else if (typeof obj[key] === 'object') {
      sanitizeExtras(obj[key], `${path}.${key}`);
    }
  }
}
sanitizeExtras(json.extras, 'extras');
sanitizeExtras(json.asset?.extras, 'asset.extras');
(json.scenes || []).forEach((s, i) => sanitizeExtras(s.extras, `scenes[${i}].extras`));
(json.nodes || []).forEach((n, i) => sanitizeExtras(n.extras, `nodes[${i}].extras`));
(json.meshes || []).forEach((m, i) => sanitizeExtras(m.extras, `meshes[${i}].extras`));
(json.materials || []).forEach((m, i) => sanitizeExtras(m.extras, `materials[${i}].extras`));
(json.animations || []).forEach((a, i) => sanitizeExtras(a.extras, `animations[${i}].extras`));
if (json.extras && !Object.keys(json.extras).length) delete json.extras;
for (const [i, node] of (json.nodes || []).entries()) {
  if (node.extras && !Object.keys(node.extras).length) delete node.extras;
  void i;
}

// 6) 收集实际使用的 accessor 与 bufferView，重打包单缓冲区
const usedAcc = new Set();
const markAcc = (v) => {
  if (Number.isInteger(v)) usedAcc.add(v);
};
for (const mesh of json.meshes || []) {
  for (const p of mesh.primitives || []) {
    for (const v of Object.values(p.attributes || {})) markAcc(v);
    markAcc(p.indices);
    for (const t of p.targets || []) for (const v of Object.values(t)) markAcc(v);
  }
}
for (const skin of json.skins || []) markAcc(skin.inverseBindMatrices);
for (const anim of json.animations || []) {
  for (const ch of anim.channels || []) {
    const s = anim.samplers[ch.sampler];
    if (s) {
      markAcc(s.input);
      markAcc(s.output);
    }
  }
}
const usedViews = new Set();
for (const ai of usedAcc) {
  const acc = json.accessors[ai];
  if (acc && Number.isInteger(acc.bufferView)) usedViews.add(acc.bufferView);
}
for (const img of json.images || []) if (Number.isInteger(img.bufferView)) usedViews.add(img.bufferView);

const align4 = (n) => (n + 3) & ~3;
const parts = [];
let binLen = 0;
const viewMap = new Map();
const newViews = [];
for (const vi of [...usedViews].sort((a, b) => a - b)) {
  const view = json.bufferViews[vi];
  if ((view.buffer ?? 0) !== 0) throw new Error(`bufferView[${vi}] 引用了无法离线保留的外部缓冲区`);
  const start = view.byteOffset || 0;
  const end = start + view.byteLength;
  if (end > srcBin.length) throw new Error(`bufferView[${vi}] 越界`);
  const pad = align4(binLen) - binLen;
  if (pad) {
    parts.push(Buffer.alloc(pad));
    binLen += pad;
  }
  const copy = { ...view, buffer: 0, byteOffset: binLen };
  parts.push(srcBin.subarray(start, end));
  binLen += view.byteLength;
  viewMap.set(vi, newViews.length);
  newViews.push(copy);
}
const newBin = Buffer.concat(parts);
const accMap = new Map();
const newAccs = [];
for (const ai of [...usedAcc].sort((a, b) => a - b)) {
  const acc = json.accessors[ai];
  if (!acc || !Number.isInteger(acc.bufferView)) {
    manifest.skippedAccessors = manifest.skippedAccessors || [];
    manifest.skippedAccessors.push(ai);
    continue;
  }
  const copy = { ...acc, bufferView: viewMap.get(acc.bufferView) };
  accMap.set(ai, newAccs.length);
  newAccs.push(copy);
}
const mapAcc = (v) => {
  if (v === undefined) return undefined;
  if (!accMap.has(v)) throw new Error('访问器未保留: ' + v);
  return accMap.get(v);
};
for (const mesh of json.meshes || []) {
  for (const p of mesh.primitives || []) {
    for (const k of Object.keys(p.attributes || {})) p.attributes[k] = mapAcc(p.attributes[k]);
    if (p.indices !== undefined) p.indices = mapAcc(p.indices);
    for (const t of p.targets || []) for (const k of Object.keys(t)) t[k] = mapAcc(t[k]);
  }
}
for (const skin of json.skins || []) {
  if (skin.inverseBindMatrices !== undefined) skin.inverseBindMatrices = mapAcc(skin.inverseBindMatrices);
}
for (const anim of json.animations || []) {
  for (const s of anim.samplers || []) {
    s.input = mapAcc(s.input);
    s.output = mapAcc(s.output);
  }
}
for (const img of json.images || []) {
  if (Number.isInteger(img.bufferView)) img.bufferView = viewMap.get(img.bufferView);
}
json.accessors = newAccs;
json.bufferViews = newViews;
json.buffers = [{ byteLength: newBin.length }];

const outBytes = packGlb(json, newBin);
await mkdir(dirname(outputPath), { recursive: true });
await writeFile(outputPath, outBytes);
const outDesc = describeGlb(outBytes, outputPath);
const outStruct = validateGlbStructure(outBytes);
const sourceNames = manifest.source.animationNames || [];
const checks = {
  allowedPresent: [...allowed].filter((n) => sourceNames.includes(n)).every((n) => outDesc.animationNames.includes(n)),
  forbiddenAbsent: manifest.removedAnimations.every((a) => !outDesc.animationNames.includes(a.name)),
  noWeightChannels: outDesc.morphWeightChannels === 0,
  noExternalUris: outDesc.externalUris.length === 0,
  noDangerousExtensions: !(outDesc.extensionsUsed || []).some((k) => DANGEROUS_EXT.test(k)),
  skinPreserved:
    JSON.stringify(outDesc.skins.map((s) => s.joints)) === JSON.stringify(manifest.source.skins.map((s) => s.joints)) &&
    outDesc.meshes.every((m) => m.skinned),
  valid: outStruct.ok,
  morphTargetsConsistent: pruneMorphTargets
    ? outDesc.meshes.every((m) => m.morphTargets === 0)
    : true,
};
manifest.output = {
  path: outputPath,
  bytes: outBytes.length,
  sha256: sha256(outBytes),
  describe: outDesc,
  structure: outStruct,
};
manifest.checks = checks;
manifest.pass = Object.values(checks).every(Boolean);
if (manifestPath) {
  await mkdir(dirname(manifestPath), { recursive: true });
  await writeFile(manifestPath, JSON.stringify(manifest, null, 2));
}
console.log(
  JSON.stringify(
    {
      input: inputPath,
      output: outputPath,
      sourceBytes: sourceBytes.length,
      outputBytes: outBytes.length,
      sourceAnimations: manifest.source.animationNames,
      keptAnimations: outDesc.animationNames,
      removedAnimations: manifest.removedAnimations.map((a) => a.name),
      removedWeightChannels: manifest.removedMorphWeightChannels.length,
      removedExternalImages: manifest.removedExternalImages.length,
      removedExternalBuffers: manifest.removedExternalBuffers.length,
      removedExtensions: manifest.removedExtensions.length,
      strippedExtras: manifest.strippedExtras,
      morphTargets: outDesc.meshes.map((m) => m.morphTargets),
      checks,
      pass: manifest.pass,
      manifest: manifestPath,
    },
    null,
    2
  )
);
process.exit(manifest.pass ? 0 : 1);
