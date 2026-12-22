/**
 * 生成自制的原创乘客程序几何（VRM 1.0 + 标准 GLB + 本地贴图）。
 * 不读取任何外部模型、贴图或动作。骨骼、蒙皮权重、表情形变与待机/行走片段均由本脚本计算。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlbBuilder, packGlb, describeGlb, sha256, validateGlbStructure, COMPONENT } from './lib/glb.mjs';
import { makeClothPng } from './lib/png.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist', 'avatars');

// ---------- 骨骼（T 字静止姿势，面向 +Z，脚底 y=0） ----------
const BONES = [
  { name: 'hips', parent: null, pos: [0, 0.92, 0], vrm: 'hips' },
  { name: 'spine', parent: 'hips', pos: [0, 1.06, 0], vrm: 'spine' },
  { name: 'chest', parent: 'spine', pos: [0, 1.22, 0], vrm: 'chest' },
  { name: 'neck', parent: 'chest', pos: [0, 1.4, 0], vrm: 'neck' },
  { name: 'head', parent: 'neck', pos: [0, 1.47, 0], vrm: 'head' },
  { name: 'leftShoulder', parent: 'chest', pos: [0.07, 1.36, 0], vrm: 'leftShoulder' },
  { name: 'leftUpperArm', parent: 'leftShoulder', pos: [0.16, 1.36, 0], vrm: 'leftUpperArm' },
  { name: 'leftLowerArm', parent: 'leftUpperArm', pos: [0.41, 1.36, 0], vrm: 'leftLowerArm' },
  { name: 'leftHand', parent: 'leftLowerArm', pos: [0.65, 1.36, 0], vrm: 'leftHand' },
  { name: 'rightShoulder', parent: 'chest', pos: [-0.07, 1.36, 0], vrm: 'rightShoulder' },
  { name: 'rightUpperArm', parent: 'rightShoulder', pos: [-0.16, 1.36, 0], vrm: 'rightUpperArm' },
  { name: 'rightLowerArm', parent: 'rightUpperArm', pos: [-0.41, 1.36, 0], vrm: 'rightLowerArm' },
  { name: 'rightHand', parent: 'rightLowerArm', pos: [-0.65, 1.36, 0], vrm: 'rightHand' },
  { name: 'leftUpperLeg', parent: 'hips', pos: [0.09, 0.9, 0], vrm: 'leftUpperLeg' },
  { name: 'leftLowerLeg', parent: 'leftUpperLeg', pos: [0.09, 0.5, 0], vrm: 'leftLowerLeg' },
  { name: 'leftFoot', parent: 'leftLowerLeg', pos: [0.09, 0.09, 0], vrm: 'leftFoot' },
  { name: 'leftToes', parent: 'leftFoot', pos: [0.09, 0.04, 0.1], vrm: 'leftToes' },
  { name: 'rightUpperLeg', parent: 'hips', pos: [-0.09, 0.9, 0], vrm: 'rightUpperLeg' },
  { name: 'rightLowerLeg', parent: 'rightUpperLeg', pos: [-0.09, 0.5, 0], vrm: 'rightLowerLeg' },
  { name: 'rightFoot', parent: 'rightLowerLeg', pos: [-0.09, 0.09, 0], vrm: 'rightFoot' },
  { name: 'rightToes', parent: 'rightFoot', pos: [-0.09, 0.04, 0.1], vrm: 'rightToes' },
  { name: 'hairTailA', parent: 'head', pos: [0, 1.51, -0.09] },
  { name: 'hairTailB', parent: 'hairTailA', pos: [0, 1.32, -0.14] },
  { name: 'hairTailC', parent: 'hairTailB', pos: [0, 1.16, -0.17] },
];
const BONE_INDEX = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
const BONE_POS = Object.fromEntries(BONES.map((b) => [b.name, b.pos]));

// ---------- 四元数与基础几何 ----------
const qI = [0, 0, 0, 1];
const qAxis = (x, y, z, a) => {
  const s = Math.sin(a / 2);
  return [x * s, y * s, z * s, Math.cos(a / 2)];
};
const qX = (a) => qAxis(1, 0, 0, a);
const qY = (a) => qAxis(0, 1, 0, a);
const qZ = (a) => qAxis(0, 0, 1, a);
function qMul(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function qNorm(q) {
  const l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
}
const smooth = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const mul = (a, s) => [a[0] * s, a[1] * s, a[2] * s];

class Part {
  constructor(name) {
    this.name = name;
    this.positions = [];
    this.uvs = [];
    this.colors = [];
    this.weights = [];
    this.indices = [];
    this.tags = [];
  }
  vertex(pos, weights, uv = [0, 0], color = [1, 1, 1, 1], tag = '') {
    const idx = this.positions.length / 3;
    this.positions.push(...pos);
    this.uvs.push(...uv);
    this.colors.push(...color);
    // 最多保留 4 个骨骼权重并归一化
    const list = Object.entries(weights)
      .filter(([, w]) => w > 1e-5)
      .sort((a, b) => b[1] - a[1])
      .slice(0, 4);
    const sum = list.reduce((s, [, w]) => s + w, 0) || 1;
    const j = [0, 0, 0, 0];
    const w = [0, 0, 0, 0];
    list.forEach(([name, weight], k) => {
      j[k] = BONE_INDEX[name];
      w[k] = weight / sum;
    });
    this.weights.push({ j, w });
    this.tags.push(tag);
    return idx;
  }
  tri(a, b, c) {
    this.indices.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
  computeNormals() {
    const n = this.positions.map(() => [0, 0, 0]);
    for (let i = 0; i < this.indices.length; i += 3) {
      const ia = this.indices[i],
        ib = this.indices[i + 1],
        ic = this.indices[i + 2];
      const p = (k) => this.positions.slice(k * 3, k * 3 + 3);
      const a = p(ia),
        b = p(ib),
        c = p(ic);
      const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
      const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
      const fn = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
      for (const k of [ia, ib, ic]) {
        n[k][0] += fn[0];
        n[k][1] += fn[1];
        n[k][2] += fn[2];
      }
    }
    return n.map((v) => {
      const l = Math.hypot(...v);
      return l > 1e-9 ? v.map((x) => x / l) : [0, 0, 1];
    });
  }
}

function addEllipsoid(part, center, radii, segU, segV, weightsFn, opts = {}) {
  const { include, uvFn, tagFn, color = [1, 1, 1, 1] } = opts;
  const grid = [];
  for (let v = 0; v <= segV; v++) {
    const phi = -Math.PI / 2 + (v / segV) * Math.PI;
    const row = [];
    for (let u = 0; u <= segU; u++) {
      const th = (u / segU) * Math.PI * 2;
      const dir = [Math.cos(phi) * Math.cos(th), Math.sin(phi), Math.cos(phi) * Math.sin(th)];
      const pos = [center[0] + radii[0] * dir[0], center[1] + radii[1] * dir[1], center[2] + radii[2] * dir[2]];
      if (include && !include(pos, dir)) {
        row.push(-1);
        continue;
      }
      const uv = uvFn ? uvFn(pos, u / segU, v / segV) : [u / segU, v / segV];
      row.push(part.vertex(pos, weightsFn(pos, dir), uv, color, tagFn ? tagFn(pos, dir) : ''));
    }
    grid.push(row);
  }
  for (let v = 0; v < segV; v++) {
    for (let u = 0; u < segU; u++) {
      const a = grid[v][u],
        b = grid[v][u + 1],
        c = grid[v + 1][u + 1],
        d = grid[v + 1][u];
      if (a < 0 || b < 0 || c < 0 || d < 0) continue;
      // 保持从外部看逆时针（法线朝外）
      part.quad(a, d, c, b);
    }
  }
}

function addTube(part, points, radii, radial, ringsPerSegment, weightsFn, opts = {}) {
  const { uvFn } = opts;
  const total = (points.length - 1) * ringsPerSegment;
  const grid = [];
  for (let i = 0; i <= total; i++) {
    const seg = Math.min(points.length - 2, Math.floor(i / ringsPerSegment));
    const localT = (i - seg * ringsPerSegment) / ringsPerSegment;
    const p0 = points[seg],
      p1 = points[seg + 1];
    const center = add(p0, mul(add(p1, mul(p0, -1)), localT));
    const dir = add(p1, mul(p0, -1));
    const len = Math.hypot(...dir);
    const t = [dir[0] / len, dir[1] / len, dir[2] / len];
    const ref = Math.abs(t[1]) > 0.85 ? [0, 0, 1] : [0, 1, 0];
    const ex = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]];
    const exL = Math.hypot(...ex);
    ex.forEach((v, k) => (ex[k] = v / exL));
    const ez = [t[1] * ex[2] - t[2] * ex[1], t[2] * ex[0] - t[0] * ex[2], t[0] * ex[1] - t[1] * ex[0]];
    const r = radii[seg] + (radii[seg + 1] - radii[seg]) * localT;
    const row = [];
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const off = add(mul(ex, Math.cos(ang) * r), mul(ez, Math.sin(ang) * r));
      const pos = add(center, off);
      const uv = uvFn ? uvFn(pos, j / radial, i / total) : [j / radial, i / total];
      row.push(part.vertex(pos, weightsFn(pos), uv));
    }
    grid.push(row);
  }
  for (let i = 0; i < total; i++) {
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      part.quad(grid[i][j], grid[i][j2], grid[i + 1][j2], grid[i + 1][j]);
    }
  }
}

// ---------- 权重函数 ----------
function torsoWeights(pos) {
  const y = pos[1];
  if (y <= 0.98) return { hips: 1 };
  if (y < 1.12) {
    const t = smooth((y - 0.98) / 0.14);
    return { hips: 1 - t, spine: t };
  }
  if (y <= 1.18) return { spine: 1 };
  if (y < 1.32) {
    const t = smooth((y - 1.18) / 0.14);
    return { spine: 1 - t, chest: t };
  }
  return { chest: 1 };
}
function skirtWeights(pos) {
  const t = smooth((pos[1] - 0.72) / 0.3);
  return { hips: 0.7 + 0.3 * (1 - t), spine: 0.3 * t };
}
function neckWeights(pos) {
  const y = pos[1];
  if (y < 1.38) return { chest: 1 };
  if (y < 1.43) {
    const t = smooth((y - 1.38) / 0.05);
    return { chest: 1 - t, neck: t };
  }
  if (y < 1.47) {
    const t = smooth((y - 1.43) / 0.04);
    return { neck: 1 - t, head: t };
  }
  return { head: 1 };
}
function armWeights(side) {
  const sign = side === 'left' ? 1 : -1;
  const upper = side + 'UpperArm',
    lower = side + 'LowerArm',
    hand = side + 'Hand',
    shoulder = side + 'Shoulder';
  return (pos) => {
    const x = pos[0] * sign;
    if (x < 0.20) {
      const t = smooth((x - 0.14) / 0.06);
      return { [shoulder]: 1 - t, [upper]: t };
    }
    if (Math.abs(x - 0.41) < 0.045) {
      const t = smooth((x - 0.365) / 0.09);
      return { [upper]: 1 - t, [lower]: t };
    }
    if (x > 0.61) {
      const t = smooth((x - 0.61) / 0.05);
      return { [lower]: 1 - t, [hand]: t };
    }
    return x < 0.41 ? { [upper]: 1 } : { [lower]: 1 };
  };
}
function legWeights(side) {
  const upper = side + 'UpperLeg',
    lower = side + 'LowerLeg',
    foot = side + 'Foot';
  const sign = side === 'left' ? 1 : -1;
  return (pos) => {
    const y = pos[1];
    // 髋部与躯干轻微混合，只在腿根
    if (Math.abs(pos[0] - sign * 0.09) < 0.11 && y > 0.86) {
      const t = smooth((y - 0.86) / 0.05);
      return { [upper]: 1 - 0.35 * t, hips: 0.35 * t };
    }
    if (Math.abs(y - 0.5) < 0.05) {
      const t = smooth((y - 0.45) / 0.1);
      return { [upper]: 1 - t, [lower]: t };
    }
    if (y < 0.14) {
      const t = smooth((0.14 - y) / 0.06);
      return { [lower]: 1 - t, [foot]: t };
    }
    return y > 0.5 ? { [upper]: 1 } : { [lower]: 1 };
  };
}
function shoeWeights(side) {
  const foot = side + 'Foot',
    toes = side + 'Toes';
  return (pos) => {
    if (pos[2] > 0.075) {
      const t = smooth((pos[2] - 0.075) / 0.07);
      return { [foot]: 1 - t, [toes]: t };
    }
    return { [foot]: 1 };
  };
}
function hairTailWeights(pos) {
  const y = pos[1];
  if (y > 1.42) {
    const t = smooth((y - 1.42) / 0.07);
    return { head: 0.55 * t, hairTailA: 1 - 0.55 * t };
  }
  if (y > 1.28) {
    const t = smooth((y - 1.28) / 0.14);
    return { hairTailA: t, hairTailB: 1 - t };
  }
  const t = smooth((y - 1.18) / 0.10);
  return { hairTailB: t, hairTailC: 1 - t };
}

// ---------- 构建身体与脸部 ----------
const skin = new Part('skin');
const cloth = new Part('cloth');
const hair = new Part('hair');
const face = new Part('face');

// 躯干（外套）
addEllipsoid(cloth, [0, 1.17, 0], [0.155, 0.24, 0.1], 20, 14, torsoWeights, {
  uvFn: (p, u, v) => [u * 1.5, v * 1.3],
});
// 裙摆/衣摆
{
  const radial = 20,
    rows = 6;
  const grid = [];
  for (let r = 0; r <= rows; r++) {
    const t = r / rows;
    const y = 1.02 - t * 0.3;
    const rx = 0.14 + t * 0.07;
    const rz = 0.09 + t * 0.055;
    const row = [];
    for (let j = 0; j < radial; j++) {
      const a = (j / radial) * Math.PI * 2;
      const pos = [Math.cos(a) * rx, y, Math.sin(a) * rz];
      row.push(cloth.vertex(pos, skirtWeights(pos), [j / radial * 2, 0.2 + t * 0.5]));
    }
    grid.push(row);
  }
  for (let r = 0; r < rows; r++)
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      cloth.quad(grid[r][j], grid[r][j2], grid[r + 1][j2], grid[r + 1][j]);
    }
}
// 四肢
for (const side of ['left', 'right']) {
  const sign = side === 'left' ? 1 : -1;
  const armW = armWeights(side);
  addTube(
    cloth,
    [
      [sign * 0.16, 1.36, 0],
      [sign * 0.41, 1.36, 0],
      [sign * 0.65, 1.36, 0],
    ],
    [0.058, 0.047, 0.037],
    12,
    4,
    armW,
    { uvFn: (p, u, v) => [u, v * 0.8] }
  );
  // 手（皮肤）
  addEllipsoid(
    skin,
    [sign * 0.68, 1.36, 0.005],
    [0.05, 0.034, 0.04],
    12,
    8,
    () => ({ [side + 'Hand']: 1 })
  );
  const legW = legWeights(side);
  addTube(
    cloth,
    [
      [sign * 0.09, 0.9, 0],
      [sign * 0.09, 0.5, 0],
      [sign * 0.09, 0.09, 0],
    ],
    [0.078, 0.056, 0.038],
    12,
    5,
    legW,
    { uvFn: (p, u, v) => [u, v * 1.2] }
  );
  // 鞋
  addEllipsoid(
    cloth,
    [sign * 0.09, 0.047, 0.04],
    [0.055, 0.047, 0.105],
    14,
    8,
    shoeWeights(side),
    { uvFn: (p, u, v) => [u * 0.5, v * 0.4] }
  );
}
// 脖子与头（皮肤）
addTube(
  skin,
  [
    [0, 1.37, 0],
    [0, 1.47, 0],
  ],
  [0.048, 0.042],
  12,
  3,
  neckWeights
);
addEllipsoid(skin, [0, 1.55, 0], [0.115, 0.135, 0.12], 20, 14, () => ({ head: 1 }));
// 头发：发帽与后发束
addEllipsoid(
  hair,
  [0, 1.56, -0.01],
  [0.125, 0.142, 0.128],
  20,
  14,
  () => ({ head: 1 }),
  {
    include: (pos, dir) => dir[1] > 0.22 || dir[2] < -0.05,
  }
);
addTube(
  hair,
  [
    [0, 1.51, -0.09],
    [0, 1.32, -0.14],
    [0, 1.16, -0.17],
  ],
  [0.055, 0.048, 0.024],
  12,
  4,
  hairTailWeights
);

// 脸部特征（单独网格，带 blink / happy 形变）
const HEAD = { c: [0, 1.55, 0], r: [0.115, 0.135, 0.12] };
function headZ(x, y) {
  const q = 1 - (x / HEAD.r[0]) ** 2 - ((y - HEAD.c[1]) / HEAD.r[1]) ** 2;
  return HEAD.c[2] + HEAD.r[2] * Math.sqrt(Math.max(0, q)) + 0.004;
}
const faceMeta = [];
function addFaceDisc(cx, cy, rx, ry, color, tag, segs = 16) {
  const centerPos = [cx, cy, headZ(cx, cy)];
  const center = face.vertex(centerPos, { head: 1 }, [0.5, 0.5], color, tag);
  faceMeta.push({ tag, local: [0, 0] });
  const ring = [];
  for (let i = 0; i < segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    const lx = Math.cos(a) * rx,
      ly = Math.sin(a) * ry;
    const x = cx + lx,
      y = cy + ly;
    ring.push(face.vertex([x, y, headZ(x, y)], { head: 1 }, [0.5 + lx, 0.5 + ly], color, tag));
    faceMeta.push({ tag, local: [lx, ly] });
  }
  for (let i = 0; i < segs; i++) face.tri(center, ring[i], ring[(i + 1) % segs]);
}
const EYE = [0.042, 1.565];
const EYE_R = [0.016, 0.022];
for (const sign of [-1, 1]) {
  addFaceDisc(sign * EYE[0], EYE[1], EYE_R[0], EYE_R[1], [0.18, 0.12, 0.11, 1], 'eye');
  // 眉毛
  addFaceDisc(sign * 0.044, 1.598, 0.022, 0.0035, [0.2, 0.14, 0.12, 1], 'brow', 10);
  // 腮红
  addFaceDisc(sign * 0.072, 1.52, 0.017, 0.009, [0.95, 0.66, 0.66, 1], 'blush', 12);
}
// 嘴（面上细条）
{
  const xs = [-0.022, -0.011, 0, 0.011, 0.022];
  const top = [],
    bot = [];
  for (const x of xs) {
    const y = 1.502;
    top.push(face.vertex([x, y + 0.003, headZ(x, y + 0.003)], { head: 1 }, [0.5, 0.5], [0.62, 0.26, 0.26, 1], 'mouth'));
    bot.push(face.vertex([x, y - 0.003, headZ(x, y - 0.003)], { head: 1 }, [0.5, 0.5], [0.62, 0.26, 0.26, 1], 'mouth'));
    faceMeta.push({ tag: 'mouth', local: [x, 0.003] }, { tag: 'mouth', local: [x, -0.003] });
  }
  for (let i = 0; i < xs.length - 1; i++) face.quad(top[i], bot[i], bot[i + 1], top[i + 1]);
}
// 注意：vertex() 按调用顺序保存，faceMeta 同步顺序；上面 top/bot 依次成对调用，符合
const faceCount = face.positions.length / 3;
if (faceMeta.length !== faceCount) throw new Error(`faceMeta 数量不符 ${faceMeta.length} vs ${faceCount}`);

// 形变增量
const blinkDelta = new Float32Array(faceCount * 3);
const happyDelta = new Float32Array(faceCount * 3);
faceMeta.forEach((m, i) => {
  const [x, y] = m.local;
  if (m.tag === 'eye') {
    // 上眼睑闭合：纵向压扁并略下移
    blinkDelta[i * 3 + 1] = -y * 0.94 - 0.004;
    happyDelta[i * 3 + 1] = -y * 0.25;
  } else if (m.tag === 'brow') {
    blinkDelta[i * 3 + 1] = -0.003;
    happyDelta[i * 3 + 1] = 0.002;
  } else if (m.tag === 'mouth') {
    const t = Math.abs(x) / 0.022;
    happyDelta[i * 3] = Math.sign(x) * 0.003 * t;
    happyDelta[i * 3 + 1] = 0.011 * t * t + (y > 0 ? 0 : 0);
    blinkDelta[i * 3] = 0;
  }
});

// ---------- 写入 GLB / VRM ----------
const builder = new GlbBuilder();
const J = builder.json;
const BIN_WRITER = builder;

function addPrimitive(part, materialIndex, withColor, morphTargets, morphNames) {
  const normals = part.computeNormals();
  const count = part.positions.length / 3;
  const attributes = {
    POSITION: BIN_WRITER.addAccessor(
      new Float32Array(part.positions),
      COMPONENT.FLOAT,
      'VEC3',
      { target: 34962, requireMinMax: true }
    ),
    NORMAL: BIN_WRITER.addAccessor(new Float32Array(normals.flat()), COMPONENT.FLOAT, 'VEC3', { target: 34962 }),
    TEXCOORD_0: BIN_WRITER.addAccessor(new Float32Array(part.uvs), COMPONENT.FLOAT, 'VEC2', { target: 34962 }),
  };
  if (withColor) {
    attributes.COLOR_0 = BIN_WRITER.addAccessor(new Float32Array(part.colors), COMPONENT.FLOAT, 'VEC4', { target: 34962 });
  }
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);
  part.weights.forEach((v, i) => {
    joints.set(v.j, i * 4);
    weights.set(v.w, i * 4);
  });
  attributes.JOINTS_0 = BIN_WRITER.addAccessor(joints, COMPONENT.UNSIGNED_BYTE, 'VEC4', { target: 34962 });
  attributes.WEIGHTS_0 = BIN_WRITER.addAccessor(weights, COMPONENT.FLOAT, 'VEC4', { target: 34962 });
  const idxType = count < 65536 ? COMPONENT.UNSIGNED_SHORT : COMPONENT.UNSIGNED_INT;
  const indices = BIN_WRITER.addAccessor(
    count < 65536 ? new Uint16Array(part.indices) : new Uint32Array(part.indices),
    idxType,
    'SCALAR',
    { target: 34963 }
  );
  const primitive = { attributes, indices, material: materialIndex, mode: 4 };
  if (morphTargets) {
    primitive.targets = morphTargets.map((delta) => ({
      POSITION: BIN_WRITER.addAccessor(delta, COMPONENT.FLOAT, 'VEC3', { requireMinMax: true }),
    }));
  }
  const mesh = { name: part.name === 'face' ? 'PassengerFace' : 'PassengerBody', primitives: [primitive] };
  if (morphNames) mesh.extras = { targetNames: morphNames };
  return { mesh, count, vertexCount: count };
}

const bodyMeshInfo = {
  name: 'PassengerBody',
  primitives: [
    addPrimitive(skin, 0, false, null, null).mesh.primitives[0],
    addPrimitive(cloth, 2, false, null, null).mesh.primitives[0],
    addPrimitive(hair, 1, false, null, null).mesh.primitives[0],
  ],
};
const faceMeshInfo = addPrimitive(face, 3, true, [blinkDelta, happyDelta], ['blink', 'happy']).mesh;

J.meshes = [bodyMeshInfo, faceMeshInfo];

// 节点：0 = Armature，随后骨骼，再网格节点
J.nodes = [{ name: 'Armature', children: [] }];
const boneNode = {};
BONES.forEach((b) => {
  boneNode[b.name] = J.nodes.length;
  J.nodes.push({ name: b.name, translation: [0, 0, 0], children: [] });
});
for (const b of BONES) {
  const idx = boneNode[b.name];
  const parentIdx = b.parent === null ? 0 : boneNode[b.parent];
  const parentBone = BONES.find((x) => x.name === b.parent);
  const parentPos = parentBone ? parentBone.pos : [0, 0, 0];
  J.nodes[idx].translation = [b.pos[0] - parentPos[0], b.pos[1] - parentPos[1], b.pos[2] - parentPos[2]];
  J.nodes[parentIdx].children.push(idx);
}
const bodyNode = J.nodes.length;
J.nodes.push({ name: 'PassengerBody', mesh: 0, skin: 0 });
const faceNode = J.nodes.length;
J.nodes.push({ name: 'PassengerFace', mesh: 1, skin: 0 });
J.nodes[0].children.push(bodyNode, faceNode);
J.scenes = [{ name: 'Passenger', nodes: [0] }];
J.scene = 0;

// 蒙皮
const jointNodes = BONES.map((b) => boneNode[b.name]);
const ibm = new Float32Array(jointNodes.length * 16);
BONES.forEach((b, i) => {
  const m = new Float32Array([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -b.pos[0], -b.pos[1], -b.pos[2], 1]);
  ibm.set(m, i * 16);
});
J.skins = [
  {
    name: 'PassengerRig',
    skeleton: boneNode.hips,
    joints: jointNodes,
    inverseBindMatrices: BIN_WRITER.addAccessor(ibm, COMPONENT.FLOAT, 'MAT4', { count: jointNodes.length }),
  },
];

// 贴图与材质
const clothPng = makeClothPng(64);
const imgView = BIN_WRITER.addBufferView(clothPng);
J.images = [{ name: 'self-made-cloth', mimeType: 'image/png', bufferView: imgView }];
J.samplers = [{ magFilter: 9728, minFilter: 9987, wrapS: 10497, wrapT: 10497 }];
J.textures = [{ sampler: 0, source: 0, name: 'self-made-cloth' }];
J.materials = [
  {
    name: 'Skin',
    pbrMetallicRoughness: { baseColorFactor: [0.96, 0.81, 0.73, 1], metallicFactor: 0, roughnessFactor: 0.8 },
    doubleSided: false,
  },
  {
    name: 'Hair',
    pbrMetallicRoughness: { baseColorFactor: [0.25, 0.17, 0.15, 1], metallicFactor: 0, roughnessFactor: 0.72 },
    doubleSided: true,
  },
  {
    name: 'Cloth',
    pbrMetallicRoughness: {
      baseColorFactor: [1, 1, 1, 1],
      baseColorTexture: { index: 0 },
      metallicFactor: 0,
      roughnessFactor: 0.9,
    },
    doubleSided: true,
  },
  {
    name: 'Face',
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 1 },
    doubleSided: true,
  },
];

// ---------- 动作：Idle 与 Walk（原地，位移由控制器负责） ----------
const T_WALK = 1.2;
const STRIDE = 0.6;
const HIP_BASE = 0.92;

function legIK(side, phase, bob) {
  const sign = side === 'left' ? 1 : -1;
  let z,
    lift = 0,
    footPitch = 0;
  if (phase < 0.5) {
    const u = phase / 0.5;
    z = STRIDE / 2 - STRIDE * u;
  } else {
    const u = (phase - 0.5) / 0.5;
    z = -STRIDE / 2 + STRIDE * smooth(u);
    lift = 0.085 * Math.sin(Math.PI * u);
    footPitch = -0.1 * Math.sin(Math.PI * u);
  }
  const hipY = 0.9 + bob;
  const ty = 0.09 + lift;
  const dy = ty - hipY,
    dz = z;
  const L1 = 0.4,
    L2 = 0.41;
  let d = Math.hypot(dy, dz);
  const maxReach = L1 + L2 - 0.001;
  if (d > maxReach) {
    const k = maxReach / d;
    return legIKClamped(side, z, lift, footPitch, bob, dy * k, dz * k, L1, L2);
  }
  return legIKClamped(side, z, lift, footPitch, bob, dy, dz, L1, L2);
}
function legIKClamped(side, z, lift, footPitch, bob, dy, dz, L1, L2) {
  const hipY = 0.9 + bob;
  const ty = hipY + dy;
  const d = Math.hypot(dy, dz);
  const alpha = Math.atan2(dz, -dy);
  const cosB = Math.max(-1, Math.min(1, (L1 * L1 + d * d - L2 * L2) / (2 * L1 * d)));
  const beta = Math.acos(cosB);
  const theta1 = alpha + beta;
  const kneeY = hipY - L1 * Math.cos(theta1);
  const kneeZ = L1 * Math.sin(theta1);
  const thetaLower = Math.atan2(z - kneeZ, -(ty - kneeY));
  return {
    upper: qX(-theta1),
    lower: qX(-(thetaLower - theta1)),
    foot: qX(thetaLower + footPitch),
  };
}

function poseIdle(t) {
  const a = (t / 2) * Math.PI * 2;
  const breathe = Math.sin(a);
  const rot = {};
  rot.spine = qX(0.008 * breathe);
  rot.chest = qX(0.012 * breathe);
  rot.neck = qX(-0.01 * breathe);
  rot.head = qMul(qX(0.012 * Math.sin(a + 0.4)), qY(0.03 * Math.sin(a * 0.5)));
  const lowerL = -1.25,
    lowerR = 1.25;
  const swing = 0.02 * Math.sin(a);
  rot.leftUpperArm = qMul(qX(swing), qZ(lowerL));
  rot.rightUpperArm = qMul(qX(swing), qZ(lowerR));
  rot.leftLowerArm = qY(-0.18);
  rot.rightLowerArm = qY(0.18);
  rot.leftHand = qI;
  rot.rightHand = qI;
  rot.leftUpperLeg = qI;
  rot.leftLowerLeg = qI;
  rot.leftFoot = qI;
  rot.rightUpperLeg = qI;
  rot.rightLowerLeg = qI;
  rot.rightFoot = qI;
  return { rot, hips: [0, HIP_BASE, 0] };
}

function poseWalk(t) {
  const p = (t / T_WALK) % 1;
  const a = p * Math.PI * 2;
  const bob = -0.05 - 0.015 * Math.cos(2 * a);
  const rot = {};
  rot.spine = qX(0.025);
  rot.chest = qMul(qX(0.03), qY(0.05 * Math.sin(a)));
  rot.neck = qX(-0.02);
  rot.head = qMul(qX(-0.02), qY(-0.04 * Math.sin(a)));
  const swingL = 0.35 * Math.cos(a),
    swingR = -0.35 * Math.cos(a);
  rot.leftUpperArm = qMul(qX(swingL), qZ(-1.25));
  rot.rightUpperArm = qMul(qX(swingR), qZ(1.25));
  rot.leftLowerArm = qY(-(0.28 + 0.08 * Math.max(0, -Math.cos(a))));
  rot.rightLowerArm = qY(0.28 + 0.08 * Math.max(0, Math.cos(a)));
  rot.leftHand = qI;
  rot.rightHand = qI;
  const L = legIK('left', p, bob);
  const R = legIK('right', (p + 0.5) % 1, bob);
  rot.leftUpperLeg = L.upper;
  rot.leftLowerLeg = L.lower;
  rot.leftFoot = L.foot;
  rot.rightUpperLeg = R.upper;
  rot.rightLowerLeg = R.lower;
  rot.rightFoot = R.foot;
  return { rot, hips: [0, HIP_BASE + bob, 0] };
}

function makeClip(name, duration, fps, poseFn) {
  const frames = Math.round(duration * fps);
  const times = new Float32Array(frames + 1);
  for (let i = 0; i <= frames; i++) times[i] = (i / frames) * duration;
  const timeAccessor = BIN_WRITER.addAccessor(times, COMPONENT.FLOAT, 'SCALAR', { requireMinMax: true });
  const samples = [];
  for (let i = 0; i <= frames; i++) samples.push(poseFn(times[i]));
  const channels = [];
  const samplers = [];
  const boneNames = Object.keys(samples[0].rot);
  for (const bone of boneNames) {
    const arr = new Float32Array((frames + 1) * 4);
    samples.forEach((s, i) => arr.set(qNorm(s.rot[bone]), i * 4));
    const out = BIN_WRITER.addAccessor(arr, COMPONENT.FLOAT, 'VEC4');
    samplers.push({ input: timeAccessor, output: out, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: boneNode[bone], path: 'rotation' } });
  }
  const hipsArr = new Float32Array((frames + 1) * 3);
  samples.forEach((s, i) => hipsArr.set(s.hips, i * 3));
  const hipsOut = BIN_WRITER.addAccessor(hipsArr, COMPONENT.FLOAT, 'VEC3');
  samplers.push({ input: timeAccessor, output: hipsOut, interpolation: 'LINEAR' });
  channels.push({ sampler: samplers.length - 1, target: { node: boneNode.hips, path: 'translation' } });
  return { name, samplers, channels };
}

J.animations = [
  makeClip('Idle', 2.0, 30, poseIdle),
  makeClip('Walk', T_WALK, 30, poseWalk),
];

// ---------- VRM 扩展 ----------
const MTOON = {
  skin: {
    specVersion: '1.0',
    shadeColorFactor: [0.74, 0.58, 0.53, 1],
    shadingToonyFactor: 0.85,
    shadingShiftFactor: 0.45,
    rimLightingMixFactor: 0.5,
    parametricRimColorFactor: [0.25, 0.22, 0.2, 1],
    outlineWidthMode: 'worldCoordinates',
    outlineWidthFactor: 0.0025,
    outlineColorFactor: [0.28, 0.18, 0.16, 1],
  },
  hair: {
    specVersion: '1.0',
    shadeColorFactor: [0.12, 0.08, 0.08, 1],
    shadingToonyFactor: 0.9,
    shadingShiftFactor: 0.5,
    rimLightingMixFactor: 0.6,
    parametricRimColorFactor: [0.35, 0.26, 0.24, 1],
    outlineWidthMode: 'worldCoordinates',
    outlineWidthFactor: 0.0025,
    outlineColorFactor: [0.08, 0.05, 0.05, 1],
  },
  cloth: {
    specVersion: '1.0',
    shadeColorFactor: [0.52, 0.54, 0.62, 1],
    shadingToonyFactor: 0.8,
    shadingShiftFactor: 0.5,
    rimLightingMixFactor: 0.4,
    parametricRimColorFactor: [0.22, 0.25, 0.32, 1],
    outlineWidthMode: 'worldCoordinates',
    outlineWidthFactor: 0.0025,
    outlineColorFactor: [0.16, 0.19, 0.26, 1],
  },
  face: {
    specVersion: '1.0',
    shadeColorFactor: [0.82, 0.72, 0.7, 1],
    shadingToonyFactor: 0.95,
    shadingShiftFactor: 0.55,
    rimLightingMixFactor: 0.2,
    outlineWidthMode: 'none',
  },
};
const matNames = ['skin', 'hair', 'cloth', 'face'];
const humanBones = {};
for (const b of BONES) if (b.vrm) humanBones[b.vrm] = { node: boneNode[b.name] };
const vrmExt = {
  specVersion: '1.0',
  meta: {
    name: 'KANATA 自制乘客（程序几何样件）',
    version: '0.1.0',
    authors: ['KANATA lab（自制程序几何）'],
    copyrightInformation: 'KANATA lab 自制，未使用第三方角色、贴图或动作',
    licenseUrl: 'https://vrm.dev/licenses/1.0/',
    otherLicenseUrl: 'https://github.com/bubbleofmoon/kanata/blob/main/LICENSE',
    avatarPermission: 'everyone',
    allowExcessivelyViolentUsage: false,
    allowExcessivelySexualUsage: false,
    commercialUsage: 'personalNonProfit',
    allowPoliticalOrReligiousUsage: false,
    allowAntisocialOrHateUsage: false,
    creditNotation: 'unnecessary',
    allowRedistribution: false,
    modification: 'allowModification',
  },
  humanoid: { humanBones },
  expressions: {
    preset: {
      blink: { morphTargetBinds: [{ node: faceNode, index: 0, weight: 1 }], isBinary: false },
      happy: { morphTargetBinds: [{ node: faceNode, index: 1, weight: 1 }], isBinary: false },
    },
  },
};
const springExt = {
  specVersion: '1.0',
  springs: [{ name: 'hair', joints: [
    { node: boneNode.hairTailA, hitRadius: 0.03, stiffness: 0.8, gravityPower: 0.2, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.35 },
    { node: boneNode.hairTailB, hitRadius: 0.025, stiffness: 0.7, gravityPower: 0.2, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.35 },
    { node: boneNode.hairTailC, hitRadius: 0.02, stiffness: 0.6, gravityPower: 0.2, gravityDir: { x: 0, y: -1, z: 0 }, dragForce: 0.35 },
  ] }],
};

// 标准 GLB：相同几何、蒙皮、形变、动作与贴图，去掉 VRM 扩展
const glbJson = JSON.parse(JSON.stringify(J));
glbJson.asset.generator = 'KANATA lab self-made procedural avatar (standard GLB)';
const glbBin = Buffer.concat(BIN_WRITER.parts);
const glbBytes = packGlb(glbJson, Buffer.concat([glbBin, Buffer.alloc((4 - (glbBin.length % 4)) % 4)]));

// VRM：附加 VRM 扩展与 MToon 材质参数
const vrmJson = JSON.parse(JSON.stringify(J));
vrmJson.asset.generator = 'KANATA lab self-made procedural VRM (VRM 1.0)';
vrmJson.extensionsUsed = ['VRMC_vrm', 'VRMC_materials_mtoon', 'VRMC_springBone'];
vrmJson.extensions = { VRMC_vrm: vrmExt, VRMC_springBone: springExt };
vrmJson.materials.forEach((m, i) => {
  m.extensions = { ...(m.extensions || {}), VRMC_materials_mtoon: MTOON[matNames[i]] };
});
const vrmBytes = packGlb(vrmJson, Buffer.concat([glbBin, Buffer.alloc((4 - (glbBin.length % 4)) % 4)]));

await mkdir(join(OUT, 'textures'), { recursive: true });
await writeFile(join(OUT, 'kanata-passenger.glb'), glbBytes);
await writeFile(join(OUT, 'kanata-passenger.vrm'), vrmBytes);
await writeFile(join(OUT, 'textures', 'cloth.png'), clothPng);
const meta = {
  name: 'KANATA 自制乘客（程序几何样件）',
  generator: 'lab/actors/tools/make-avatar.mjs',
  author: 'KANATA lab self-made procedural geometry',
  license: 'PolyForm Noncommercial 1.0.0 (project) / self-made; no third-party character, texture or motion',
  heightMeters: (() => {
    let minY = Infinity,
      maxY = -Infinity;
    for (const p of [skin, cloth, hair, face]) {
      for (let i = 1; i < p.positions.length; i += 3) {
        minY = Math.min(minY, p.positions[i]);
        maxY = Math.max(maxY, p.positions[i]);
      }
    }
    return Number((maxY - minY).toFixed(4));
  })(),
  bones: BONES.map((b) => ({ name: b.name, vrm: b.vrm || null, parent: b.parent, restWorld: b.pos })),
  jointCount: BONES.length,
  meshes: [
    { name: 'PassengerBody', primitives: ['skin', 'cloth', 'hair'], vertexCount: (skin.positions.length + cloth.positions.length + hair.positions.length) / 3 },
    { name: 'PassengerFace', primitives: ['face'], vertexCount: face.positions.length / 3, morphTargets: ['blink', 'happy'] },
  ],
  animations: J.animations.map((a) => ({ name: a.name, channels: a.channels.length, duration: a.name === 'Idle' ? 2.0 : T_WALK })),
  texture: { file: 'textures/cloth.png', bytes: clothPng.length, embedded: true },
  vrm: {
    file: 'kanata-passenger.vrm',
    bytes: vrmBytes.length,
    sha256: sha256(vrmBytes),
    extensionsUsed: vrmJson.extensionsUsed,
    humanBones: Object.keys(humanBones).length,
    expressions: ['blink', 'happy'],
    springJoints: springExt.springs[0].joints.length,
    mtoonMaterials: vrmJson.materials.length,
    structure: validateGlbStructure(vrmBytes),
    describe: describeGlb(vrmBytes, 'kanata-passenger.vrm'),
  },
  glb: {
    file: 'kanata-passenger.glb',
    bytes: glbBytes.length,
    sha256: sha256(glbBytes),
    extensionsUsed: glbJson.extensionsUsed || [],
    structure: validateGlbStructure(glbBytes),
    describe: describeGlb(glbBytes, 'kanata-passenger.glb'),
  },
  measurements: {
    strideMeters: STRIDE,
    walkCycleSeconds: T_WALK,
    nominalWalkSpeed: STRIDE / (T_WALK * 0.5),
    footRestY: 0.09,
    footSoleRestY: 0.0,
  },
};
await writeFile(join(OUT, 'kanata-passenger.meta.json'), JSON.stringify(meta, null, 2));
console.log(
  'Avatar built',
  JSON.stringify({
    vrmBytes: vrmBytes.length,
    glbBytes: glbBytes.length,
    textureBytes: clothPng.length,
    joints: BONES.length,
    vertices:
      (skin.positions.length + cloth.positions.length + hair.positions.length + face.positions.length) / 3,
    vrmValid: meta.vrm.structure.ok,
    glbValid: meta.glb.structure.ok,
    vrmSha: meta.vrm.sha256.slice(0, 12),
  })
);
