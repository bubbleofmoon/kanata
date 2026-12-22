/**
 * 构造合法但“混合了未获准内容”的自制测试 GLB，用于实测 #68 的白名单导出与剔除。
 * 内容全部由本脚本生成；不含任何真实 DeepFish 素材。
 * 含：idle / nod / wave（允许）与 victory / newOutfit / summon / heroes（应排除），
 * 形态键及其权重动画、外部音频/图片 URI、音频扩展与 extras 中的音视频/口型字段。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlbBuilder, COMPONENT, describeGlb, sha256, validateGlbStructure } from './lib/glb.mjs';
import { makeClothPng } from './lib/png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist', 'filter');

const BONES = [
  { name: 'root', parent: null, pos: [0, 0, 0] },
  { name: 'body', parent: 'root', pos: [0, 0.5, 0] },
  { name: 'head', parent: 'body', pos: [0, 1.0, 0] },
  { name: 'arm', parent: 'body', pos: [0.3, 0.8, 0] },
];
const BI = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
const BP = Object.fromEntries(BONES.map((b) => [b.name, b.pos]));
const qAxis = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const qX = (a) => qAxis(1, 0, 0, a);
const qZ = (a) => qAxis(0, 0, 1, a);

// 简单蒙皮网格：一个十二面体轮廓的胶囊，按高度分段赋给 root/body/head/arm
const positions = [],
  uvs = [],
  colors = [],
  weights = [],
  indices = [];
const seg = 10,
  rings = 8;
const grid = [];
for (let v = 0; v <= rings; v++) {
  const t = v / rings;
  const y = t * 1.25;
  const r = 0.18 * Math.sin(Math.PI * Math.max(0.08, Math.min(0.92, t))) + 0.04;
  const row = [];
  for (let u = 0; u <= seg; u++) {
    const a = (u / seg) * Math.PI * 2;
    positions.push(Math.cos(a) * r, y, Math.sin(a) * r);
    uvs.push(u / seg, t);
    const c = t < 0.45 ? [0.78, 0.45, 0.4, 1] : t < 0.78 ? [0.4, 0.62, 0.75, 1] : [0.95, 0.84, 0.72, 1];
    colors.push(...c);
    let w;
    if (t < 0.42) w = { root: 1 - t * 1.6, body: t * 1.6 };
    else if (t < 0.8) w = { body: 1 };
    else w = { body: 1 - (t - 0.8) * 4, head: (t - 0.8) * 4 };
    const list = Object.entries(w)
      .filter(([, x]) => x > 1e-4)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = list.reduce((s, [, x]) => s + x, 0) || 1;
    const j = [0, 0, 0, 0],
      ww = [0, 0, 0, 0];
    list.forEach(([name, x], k) => {
      j[k] = BI[name];
      ww[k] = x / sum;
    });
    weights.push({ j, w: ww });
    row.push(positions.length / 3 - 1);
  }
  grid.push(row);
}
for (let v = 0; v < rings; v++)
  for (let u = 0; u < seg; u++) {
    const a = grid[v][u],
      b = grid[v][u + 1],
      c = grid[v + 1][u + 1],
      d = grid[v + 1][u];
    indices.push(a, b, c, a, c, d);
  }
const count = positions.length / 3;
const normals = new Array(count * 3).fill(0);
for (let i = 0; i < indices.length; i += 3) {
  const ia = indices[i],
    ib = indices[i + 1],
    ic = indices[i + 2];
  const a = positions.slice(ia * 3, ia * 3 + 3),
    b = positions.slice(ib * 3, ib * 3 + 3),
    c = positions.slice(ic * 3, ic * 3 + 3);
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]],
    v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  for (const k of [ia, ib, ic]) {
    normals[k * 3] += n[0];
    normals[k * 3 + 1] += n[1];
    normals[k * 3 + 2] += n[2];
  }
}
for (let i = 0; i < count; i++) {
  const l = Math.hypot(normals[i * 3], normals[i * 3 + 1], normals[i * 3 + 2]) || 1;
  normals[i * 3] /= l;
  normals[i * 3 + 1] /= l;
  normals[i * 3 + 2] /= l;
}
const smile = new Float32Array(count * 3);
const angry = new Float32Array(count * 3);
for (let i = 0; i < count; i++) {
  const y = positions[i * 3 + 1];
  smile[i * 3] = Math.sign(positions[i * 3]) * 0.02 * (y > 0.8 ? 1 : 0);
  smile[i * 3 + 1] = y > 0.95 ? 0.03 : 0;
  angry[i * 3 + 1] = y > 0.95 ? -0.025 : 0;
}

const b = new GlbBuilder('KANATA lab synthetic mixed GLB for whitelist export tests');
const J = b.json;
const jointsArr = new Uint8Array(count * 4),
  weightsArr = new Float32Array(count * 4);
weights.forEach((w, i) => {
  jointsArr.set(w.j, i * 4);
  weightsArr.set(w.w, i * 4);
});
const png = makeClothPng(32);
const imgView = b.addBufferView(png);
J.images = [
  { name: 'embedded-cloth', mimeType: 'image/png', bufferView: imgView },
  { name: 'borrowed-external-image', uri: 'video/borrowed-character.png' },
];
J.samplers = [{ magFilter: 9728, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
J.textures = [
  { name: 'embedded-tex', sampler: 0, source: 0 },
  { name: 'external-tex', sampler: 0, source: 1 },
];
J.materials = [
  {
    name: 'CharacterMat',
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 0 }, metallicFactor: 0, roughnessFactor: 0.8 },
  },
  {
    name: 'BorrowedExternalMat',
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], baseColorTexture: { index: 1 }, metallicFactor: 0, roughnessFactor: 0.8 },
  },
];
J.meshes = [
  {
    name: 'SyntheticCharacter',
    primitives: [
      {
        attributes: {
          POSITION: b.addAccessor(new Float32Array(positions), COMPONENT.FLOAT, 'VEC3', { target: 34962, requireMinMax: true }),
          NORMAL: b.addAccessor(new Float32Array(normals), COMPONENT.FLOAT, 'VEC3', { target: 34962 }),
          TEXCOORD_0: b.addAccessor(new Float32Array(uvs), COMPONENT.FLOAT, 'VEC2', { target: 34962 }),
          COLOR_0: b.addAccessor(new Float32Array(colors), COMPONENT.FLOAT, 'VEC4', { target: 34962 }),
          JOINTS_0: b.addAccessor(jointsArr, COMPONENT.UNSIGNED_BYTE, 'VEC4', { target: 34962 }),
          WEIGHTS_0: b.addAccessor(weightsArr, COMPONENT.FLOAT, 'VEC4', { target: 34962 }),
        },
        indices: b.addAccessor(new Uint16Array(indices), COMPONENT.UNSIGNED_SHORT, 'SCALAR', { target: 34963 }),
        material: 0,
        targets: [
          { POSITION: b.addAccessor(smile, COMPONENT.FLOAT, 'VEC3', { requireMinMax: true }) },
          { POSITION: b.addAccessor(angry, COMPONENT.FLOAT, 'VEC3', { requireMinMax: true }) },
        ],
      },
    ],
    weights: [0, 0],
    extras: { targetNames: ['smile', 'angry'] },
  },
];
J.nodes = [{ name: 'Armature', children: [] }];
const nodeOf = {};
BONES.forEach((bone) => {
  nodeOf[bone.name] = J.nodes.length;
  J.nodes.push({ name: bone.name, translation: [0, 0, 0], children: [] });
});
for (const bone of BONES) {
  const idx = nodeOf[bone.name];
  const p = bone.parent === null ? 0 : nodeOf[bone.parent];
  const pp = bone.parent === null ? [0, 0, 0] : BP[bone.parent];
  J.nodes[idx].translation = [bone.pos[0] - pp[0], bone.pos[1] - pp[1], bone.pos[2] - pp[2]];
  J.nodes[p].children.push(idx);
}
const meshNode = J.nodes.length;
J.nodes.push({ name: 'SyntheticMesh', mesh: 0, skin: 0, extras: { audioClip: 'should-be-removed.wav' } });
J.nodes[0].children.push(meshNode);
J.scenes = [{ name: 'SyntheticMixed', nodes: [0], extras: { voiceClips: ['should-be-removed.wav'] } }];
J.scene = 0;
const ibm = new Float32Array(BONES.length * 16);
BONES.forEach((bone, i) => {
  ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bone.pos[0], -bone.pos[1], -bone.pos[2], 1], i * 16);
});
J.skins = [
  {
    name: 'SyntheticRig',
    skeleton: nodeOf.root,
    joints: BONES.map((x) => nodeOf[x.name]),
    inverseBindMatrices: b.addAccessor(ibm, COMPONENT.FLOAT, 'MAT4', { count: BONES.length }),
  },
];

// 动画
const times = new Float32Array([0, 0.25, 0.5, 0.75, 1.0]);
const timeAcc = b.addAccessor(times, COMPONENT.FLOAT, 'SCALAR', { requireMinMax: true });
function rotAccessor(fn) {
  const arr = new Float32Array(times.length * 4);
  for (let i = 0; i < times.length; i++) arr.set(fn(times[i]), i * 4);
  return b.addAccessor(arr, COMPONENT.FLOAT, 'VEC4');
}
function weightsAccessor(fnA, fnB) {
  const arr = new Float32Array(times.length * 2);
  for (let i = 0; i < times.length; i++) {
    arr[i * 2] = fnA(times[i]);
    arr[i * 2 + 1] = fnB(times[i]);
  }
  return b.addAccessor(arr, COMPONENT.FLOAT, 'SCALAR');
}
const headNod = rotAccessor((t) => qX(0.25 * Math.sin(Math.PI * t)));
const armWave = rotAccessor((t) => qZ(0.8 * Math.sin(Math.PI * 2 * t)));
const bodySway = rotAccessor((t) => qZ(0.15 * Math.sin(Math.PI * t)));
const headTilt = rotAccessor((t) => qX(0.3 * t));
const victoryW = weightsAccessor((t) => t, (t) => 1 - t);
const outfitW = weightsAccessor((t) => 1 - t, (t) => 0.5 * t);
const summonW = weightsAccessor((t) => 0.5 * t, (t) => 0.5 * t);
const heroesW = weightsAccessor((t) => t, (t) => t);
const nodW = weightsAccessor((t) => 0.5 * t, () => 0);
function anim(name, channels) {
  const samplers = [],
    ch = [];
  channels.forEach(({ node, path, output }) => {
    samplers.push({ input: timeAcc, output, interpolation: 'LINEAR' });
    ch.push({ sampler: samplers.length - 1, target: { node, path } });
  });
  return { name, samplers, channels: ch };
}
J.animations = [
  anim('idle', [
    { node: nodeOf.head, path: 'rotation', output: headNod },
    { node: nodeOf.arm, path: 'rotation', output: armWave },
  ]),
  anim('nod', [
    { node: nodeOf.head, path: 'rotation', output: headNod },
    // 允许片段里也混入形态键权重轨道，用于确认导出器一律剔除权重动画
    { node: meshNode, path: 'weights', output: nodW },
  ]),
  anim('wave', [{ node: nodeOf.arm, path: 'rotation', output: armWave }]),
  anim('victory', [
    { node: nodeOf.arm, path: 'rotation', output: armWave },
    { node: nodeOf.body, path: 'rotation', output: bodySway },
    { node: meshNode, path: 'weights', output: victoryW },
  ]),
  anim('newOutfit', [
    { node: nodeOf.body, path: 'rotation', output: bodySway },
    { node: meshNode, path: 'weights', output: outfitW },
  ]),
  anim('summon', [
    { node: nodeOf.head, path: 'rotation', output: headTilt },
    { node: nodeOf.arm, path: 'rotation', output: armWave },
    { node: meshNode, path: 'weights', output: summonW },
  ]),
  anim('heroes', [
    { node: nodeOf.head, path: 'rotation', output: headTilt },
    { node: nodeOf.arm, path: 'rotation', output: armWave },
    { node: nodeOf.body, path: 'rotation', output: bodySway },
    { node: meshNode, path: 'weights', output: heroesW },
  ]),
];

// 外部音频/视频/口型引用与扩展（应被过滤工具剥离）
J.buffers.push({ uri: 'audio/voice.wav', byteLength: 32 });
J.extensionsUsed = ['KHR_audio_emitter'];
J.extensions = { KHR_audio_emitter: { sources: [{ uri: 'audio/voice.wav' }] } };
J.extras = {
  audioTracks: [{ name: 'voice.wav', uri: 'audio/voice.wav' }],
  voiceClips: ['lip.wav'],
  borrowedVideos: ['dance.mp4'],
  lipSync: true,
  safeNote: 'keep-me',
};
J.asset.extras = { lipRecording: 'lip.wav' };

const bytes = b.finish();
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'mixed-source.glb'), bytes);
const desc = describeGlb(bytes, 'mixed-source.glb');
const meta = {
  name: 'mixed-source.glb',
  provenance: 'KANATA lab synthetic test data; no real DeepFish or third-party media',
  license: 'PolyForm Noncommercial 1.0.0 (project) / self-made',
  bytes: bytes.length,
  sha256: sha256(bytes),
  structure: validateGlbStructure(bytes),
  describe: desc,
  intendedAllowed: ['idle', 'nod', 'wave'],
  intendedExcluded: ['victory', 'newOutfit', 'summon', 'heroes'],
  forbiddenMorphWeightAnimations: ['victory', 'newOutfit', 'summon', 'heroes'],
  externalUris: ['audio/voice.wav', 'video/borrowed-character.png'],
  extrasWithMediaKeys: ['audioTracks', 'voiceClips', 'borrowedVideos', 'lipSync', 'lipRecording'],
};
await writeFile(join(OUT, 'mixed-source.meta.json'), JSON.stringify(meta, null, 2));
console.log(
  'Mixed sample built',
  JSON.stringify({
    bytes: bytes.length,
    sha: sha256(bytes).slice(0, 12),
    animations: desc.animationNames,
    weightChannels: desc.morphWeightChannels,
    externalUris: desc.externalUris.length,
    valid: meta.structure.ok,
  })
);
