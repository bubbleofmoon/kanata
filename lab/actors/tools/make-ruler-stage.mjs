/**
 * 生成 #69 本地尺度核对舞台 GLB：全部为自制程序几何，尺寸以米为单位并写入清单。
 * 包含 4m 地面、1.000m 刻度尺（每 0.1m 分段）、1.600m 参考柱、0.160m 台阶与 0.500m 方块。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlbBuilder, COMPONENT, describeGlb, sha256, validateGlbStructure } from './lib/glb.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist', 'stages');

const pos = [],
  norm = [],
  col = [],
  uv = [],
  idx = [];

const FACES = [
  { n: [1, 0, 0], corners: [[1, -1, -1], [1, 1, -1], [1, 1, 1], [1, -1, 1]] },
  { n: [-1, 0, 0], corners: [[-1, -1, 1], [-1, 1, 1], [-1, 1, -1], [-1, -1, -1]] },
  { n: [0, 1, 0], corners: [[-1, 1, -1], [-1, 1, 1], [1, 1, 1], [1, 1, -1]] },
  { n: [0, -1, 0], corners: [[-1, -1, 1], [-1, -1, -1], [1, -1, -1], [1, -1, 1]] },
  { n: [0, 0, 1], corners: [[1, -1, 1], [1, 1, 1], [-1, 1, 1], [-1, -1, 1]] },
  { n: [0, 0, -1], corners: [[-1, -1, -1], [-1, 1, -1], [1, 1, -1], [1, -1, -1]] },
];
function box(cx, cy, cz, sx, sy, sz, color) {
  const hx = sx / 2,
    hy = sy / 2,
    hz = sz / 2;
  for (const f of FACES) {
    const base = pos.length / 3;
    for (const c of f.corners) {
      pos.push(cx + c[0] * hx, cy + c[1] * hy, cz + c[2] * hz);
      norm.push(...f.n);
      col.push(...color, 1);
      uv.push(c[0] > 0 ? 1 : 0, c[1] > 0 ? 1 : 0);
    }
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}

// 地面：4m x 4m，顶面 y=0
box(0, -0.025, 0, 4, 0.05, 4, [0.82, 0.84, 0.82]);
// 1.000m 刻度尺沿 +X，宽 0.08m，高 0.03m；每 0.1m 一段明暗相间
for (let i = 0; i < 10; i++) {
  const x0 = 0.1 * i;
  box(x0 + 0.05, 0.015, 0, 0.1, 0.03, 0.08, i % 2 ? [0.92, 0.9, 0.82] : [0.24, 0.32, 0.46]);
}
// 0.1m 刻度标记（端点内置，保证总长严格 1.000m）
for (let i = 1; i < 10; i++) box(0.1 * i, 0.03, 0.055, 0.012, 0.06, 0.012, [0.2, 0.2, 0.2]);
box(0.006, 0.03, 0.055, 0.012, 0.06, 0.012, [0.2, 0.2, 0.2]);
box(0.994, 0.03, 0.055, 0.012, 0.06, 0.012, [0.2, 0.2, 0.2]);
// 1.600m 参考柱，位于 (-1, 0, 0)，0.4m 一节以方便读数
for (let i = 0; i < 4; i++) {
  box(-1, 0.2 + i * 0.4, 0, 0.08, 0.4, 0.08, i % 2 ? [0.9, 0.86, 0.76] : [0.72, 0.35, 0.3]);
}
for (let i = 1; i <= 3; i++) box(-0.95, 0.4 * i, 0, 0.02, 0.02, 0.12, [0.15, 0.15, 0.15]);
// 0.160m 台阶
box(0.6, 0.08, -0.8, 0.5, 0.16, 0.35, [0.62, 0.68, 0.78]);
// 0.500m 方块
box(-0.8, 0.25, -0.8, 0.5, 0.5, 0.5, [0.8, 0.6, 0.35]);
// 朝向箭头：+Z 地面标记（1m 长）
box(0, 0.012, 0.7, 0.06, 0.024, 1.0, [0.25, 0.55, 0.35]);
box(0, 0.012, 1.24, 0.24, 0.024, 0.08, [0.25, 0.55, 0.35]);
box(0, 0.012, 1.18, 0.16, 0.024, 0.08, [0.25, 0.55, 0.35]);

const b = new GlbBuilder('KANATA lab self-made ruler stage (meters)');
const J = b.json;
J.materials = [
  {
    name: 'StageVertexColor',
    pbrMetallicRoughness: { baseColorFactor: [1, 1, 1, 1], metallicFactor: 0, roughnessFactor: 0.85 },
  },
];
J.meshes = [
  {
    name: 'RulerStage',
    primitives: [
      {
        attributes: {
          POSITION: b.addAccessor(new Float32Array(pos), COMPONENT.FLOAT, 'VEC3', { target: 34962, requireMinMax: true }),
          NORMAL: b.addAccessor(new Float32Array(norm), COMPONENT.FLOAT, 'VEC3', { target: 34962 }),
          TEXCOORD_0: b.addAccessor(new Float32Array(uv), COMPONENT.FLOAT, 'VEC2', { target: 34962 }),
          COLOR_0: b.addAccessor(new Float32Array(col), COMPONENT.FLOAT, 'VEC4', { target: 34962 }),
        },
        indices: b.addAccessor(new Uint16Array(idx), COMPONENT.UNSIGNED_SHORT, 'SCALAR', { target: 34963 }),
        material: 0,
      },
    ],
  },
];
J.nodes = [{ name: 'RulerStageRoot', mesh: 0 }];
J.scenes = [{ name: 'RulerStage', nodes: [0] }];
const bytes = b.finish();
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'ruler-stage.glb'), bytes);
const meta = {
  name: 'ruler-stage.glb',
  provenance: 'KANATA lab self-made procedural geometry; units are meters; +Z is forward',
  license: 'PolyForm Noncommercial 1.0.0 (project) / self-made',
  bytes: bytes.length,
  sha256: sha256(bytes),
  dimensionsMeters: {
    ground: [4, 0, 4],
    ruler: 1.0,
    rulerSegments: 0.1,
    referencePost: 1.6,
    stepHeight: 0.16,
    cube: 0.5,
    forwardArrow: 1.0,
  },
  structure: validateGlbStructure(bytes),
  describe: describeGlb(bytes, 'ruler-stage.glb'),
};
await writeFile(join(OUT, 'ruler-stage.meta.json'), JSON.stringify(meta, null, 2));
console.log('Ruler stage built', JSON.stringify({ bytes: bytes.length, sha: sha256(bytes).slice(0, 12), valid: meta.structure.ok }));
