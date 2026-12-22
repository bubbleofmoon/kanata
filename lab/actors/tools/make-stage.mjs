/**
 * 生成自制的 9 关节带蒙皮测试展示 GLB（Idle / Wave）。
 * 与 Orbit 上游样例结构目标一致，但几何与动作完全由本脚本生成，便于离线回读。
 * 真实 Orbit 样例的摘要与结构核对见 tools/verify-orbit.mjs；离线时不会伪造其摘要。
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { GlbBuilder, COMPONENT, describeGlb, sha256, validateGlbStructure } from './lib/glb.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'dist', 'stages');

const BONES = [
  { name: 'root', parent: null, pos: [0, 0, 0] },
  { name: 'body', parent: 'root', pos: [0, 0.55, 0] },
  { name: 'head', parent: 'body', pos: [0, 1.02, 0] },
  { name: 'armLeftUpper', parent: 'body', pos: [0.22, 0.86, 0] },
  { name: 'armLeftLower', parent: 'armLeftUpper', pos: [0.44, 0.86, 0] },
  { name: 'armRightUpper', parent: 'body', pos: [-0.22, 0.86, 0] },
  { name: 'armRightLower', parent: 'armRightUpper', pos: [-0.44, 0.86, 0] },
  { name: 'legLeft', parent: 'root', pos: [0.13, 0.4, 0] },
  { name: 'legRight', parent: 'root', pos: [-0.13, 0.4, 0] },
];
const BI = Object.fromEntries(BONES.map((b, i) => [b.name, i]));
const BP = Object.fromEntries(BONES.map((b) => [b.name, b.pos]));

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
const qNorm = (q) => {
  const l = Math.hypot(...q) || 1;
  return q.map((v) => v / l);
};

class Part {
  constructor(color) {
    this.color = color;
    this.pos = [];
    this.uv = [];
    this.col = [];
    this.weights = [];
    this.idx = [];
  }
  v(p, w, uv = [0, 0]) {
    const i = this.pos.length / 3;
    this.pos.push(...p);
    this.uv.push(...uv);
    this.col.push(...this.color);
    const list = Object.entries(w).filter(([, x]) => x > 1e-5).slice(0, 4);
    const sum = list.reduce((s, [, x]) => s + x, 0) || 1;
    const j = [0, 0, 0, 0],
      ww = [0, 0, 0, 0];
    list.forEach(([b, x], k) => {
      j[k] = BI[b];
      ww[k] = x / sum;
    });
    this.weights.push({ j, w: ww });
    return i;
  }
  tri(a, b, c) {
    this.idx.push(a, b, c);
  }
  quad(a, b, c, d) {
    this.tri(a, b, c);
    this.tri(a, c, d);
  }
}

function ellipsoid(part, center, r, seg = 12, ring = 8, weights) {
  const grid = [];
  for (let v = 0; v <= ring; v++) {
    const phi = -Math.PI / 2 + (v / ring) * Math.PI;
    const row = [];
    for (let u = 0; u <= seg; u++) {
      const th = (u / seg) * Math.PI * 2;
      const p = [
        center[0] + r[0] * Math.cos(phi) * Math.cos(th),
        center[1] + r[1] * Math.sin(phi),
        center[2] + r[2] * Math.cos(phi) * Math.sin(th),
      ];
      row.push(part.v(p, typeof weights === 'function' ? weights(p) : weights, [u / seg, v / ring]));
    }
    grid.push(row);
  }
  for (let v = 0; v < ring; v++)
    for (let u = 0; u < seg; u++) part.quad(grid[v][u], grid[v][u + 1], grid[v + 1][u + 1], grid[v + 1][u]);
}
function capsule(part, a, b, r, radial, weights) {
  const dir = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len = Math.hypot(...dir);
  const t = dir.map((v) => v / len);
  const ref = Math.abs(t[1]) > 0.85 ? [0, 0, 1] : [0, 1, 0];
  const ex = [t[1] * ref[2] - t[2] * ref[1], t[2] * ref[0] - t[0] * ref[2], t[0] * ref[1] - t[1] * ref[0]];
  const exL = Math.hypot(...ex);
  ex.forEach((v, i) => (ex[i] = v / exL));
  const ez = [t[1] * ex[2] - t[2] * ex[1], t[2] * ex[0] - t[0] * ex[2], t[0] * ex[1] - t[1] * ex[0]];
  const rows = [];
  for (let s = 0; s <= 2; s++) {
    const tt = s / 2;
    const c = a.map((v, i) => v + dir[i] * tt);
    const row = [];
    for (let j = 0; j < radial; j++) {
      const ang = (j / radial) * Math.PI * 2;
      const p = c.map(
        (v, i) => v + (ex[i] * Math.cos(ang) + ez[i] * Math.sin(ang)) * r
      );
      row.push(part.v(p, typeof weights === 'function' ? weights(p) : weights, [j / radial, tt]));
    }
    rows.push(row);
  }
  for (let s = 0; s < 2; s++)
    for (let j = 0; j < radial; j++) {
      const j2 = (j + 1) % radial;
      part.quad(rows[s][j], rows[s][j2], rows[s + 1][j2], rows[s + 1][j]);
    }
}

const bodyPart = new Part([0.86, 0.72, 0.36, 1]);
const headPart = new Part([0.98, 0.86, 0.72, 1]);
const armL = new Part([0.42, 0.66, 0.72, 1]);
const armR = new Part([0.78, 0.45, 0.42, 1]);
const legL = new Part([0.34, 0.46, 0.62, 1]);
const legR = new Part([0.34, 0.46, 0.62, 1]);
ellipsoid(bodyPart, [0, 0.66, 0], [0.26, 0.28, 0.2], 14, 8, { body: 1 });
ellipsoid(headPart, [0, 1.02, 0], [0.19, 0.2, 0.19], 14, 8, { head: 1 });
ellipsoid(headPart, [0, 1.2, -0.02], [0.12, 0.09, 0.12], 12, 6, { head: 1 });
capsule(armL, [0.22, 0.86, 0], [0.44, 0.86, 0], 0.065, 10, (p) => ({ armLeftUpper: 1 }));
capsule(armL, [0.44, 0.86, 0], [0.62, 0.86, 0], 0.055, 10, { armLeftLower: 1 });
capsule(armR, [-0.22, 0.86, 0], [-0.44, 0.86, 0], 0.065, 10, { armRightUpper: 1 });
capsule(armR, [-0.44, 0.86, 0], [-0.62, 0.86, 0], 0.055, 10, { armRightLower: 1 });
capsule(legL, [0.13, 0.5, 0], [0.13, 0.04, 0], 0.08, 10, { legLeft: 1 });
ellipsoid(legL, [0.13, 0.05, 0.03], [0.09, 0.05, 0.14], 10, 6, { legLeft: 1 });
capsule(legR, [-0.13, 0.5, 0], [-0.13, 0.04, 0], 0.08, 10, { legRight: 1 });
ellipsoid(legR, [-0.13, 0.05, 0.03], [0.09, 0.05, 0.14], 10, 6, { legRight: 1 });

const parts = [
  { name: 'Body', part: bodyPart, color: [0.86, 0.72, 0.36, 1] },
  { name: 'Head', part: headPart, color: [0.98, 0.86, 0.72, 1] },
  { name: 'ArmLeft', part: armL, color: [0.42, 0.66, 0.72, 1] },
  { name: 'ArmRight', part: armR, color: [0.78, 0.45, 0.42, 1] },
  { name: 'LegLeft', part: legL, color: [0.34, 0.46, 0.62, 1] },
  { name: 'LegRight', part: legR, color: [0.34, 0.46, 0.62, 1] },
];

const b = new GlbBuilder('KANATA lab self-made 9-joint showcase stage');
const J = b.json;
const materials = parts.map((p, i) => ({
  name: p.name + 'Mat',
  pbrMetallicRoughness: { baseColorFactor: p.color, metallicFactor: 0, roughnessFactor: 0.75 },
}));
J.materials = materials;
const primitives = parts.map(({ part }, mi) => {
  const count = part.pos.length / 3;
  const normals = new Array(count * 3).fill(0);
  for (let i = 0; i < part.idx.length; i += 3) {
    const ia = part.idx[i],
      ib = part.idx[i + 1],
      ic = part.idx[i + 2];
    const a = part.pos.slice(ia * 3, ia * 3 + 3),
      bb = part.pos.slice(ib * 3, ib * 3 + 3),
      c = part.pos.slice(ic * 3, ic * 3 + 3);
    const u = [bb[0] - a[0], bb[1] - a[1], bb[2] - a[2]],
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
  const joints = new Uint8Array(count * 4);
  const weights = new Float32Array(count * 4);
  part.weights.forEach((w, i) => {
    joints.set(w.j, i * 4);
    weights.set(w.w, i * 4);
  });
  return {
    attributes: {
      POSITION: b.addAccessor(new Float32Array(part.pos), COMPONENT.FLOAT, 'VEC3', { target: 34962, requireMinMax: true }),
      NORMAL: b.addAccessor(new Float32Array(normals), COMPONENT.FLOAT, 'VEC3', { target: 34962 }),
      TEXCOORD_0: b.addAccessor(new Float32Array(part.uv), COMPONENT.FLOAT, 'VEC2', { target: 34962 }),
      COLOR_0: b.addAccessor(new Float32Array(part.col), COMPONENT.FLOAT, 'VEC4', { target: 34962 }),
      JOINTS_0: b.addAccessor(joints, COMPONENT.UNSIGNED_BYTE, 'VEC4', { target: 34962 }),
      WEIGHTS_0: b.addAccessor(weights, COMPONENT.FLOAT, 'VEC4', { target: 34962 }),
    },
    indices: b.addAccessor(new Uint16Array(part.idx), COMPONENT.UNSIGNED_SHORT, 'SCALAR', { target: 34963 }),
    material: mi,
  };
});
J.meshes = [{ name: 'StageCharacter', primitives }];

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
J.nodes.push({ name: 'StageMesh', mesh: 0, skin: 0 });
J.nodes[0].children.push(meshNode);
J.scenes = [{ name: 'Stage', nodes: [0] }];
const ibm = new Float32Array(BONES.length * 16);
BONES.forEach((bone, i) => {
  ibm.set([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, -bone.pos[0], -bone.pos[1], -bone.pos[2], 1], i * 16);
});
J.skins = [
  {
    name: 'StageRig',
    skeleton: nodeOf.root,
    joints: BONES.map((x) => nodeOf[x.name]),
    inverseBindMatrices: b.addAccessor(ibm, COMPONENT.FLOAT, 'MAT4', { count: BONES.length }),
  },
];

function clip(name, duration, fps, poseFn) {
  const frames = Math.round(duration * fps);
  const times = new Float32Array(frames + 1);
  for (let i = 0; i <= frames; i++) times[i] = (i / frames) * duration;
  const timeAcc = b.addAccessor(times, COMPONENT.FLOAT, 'SCALAR', { requireMinMax: true });
  const samples = [];
  for (let i = 0; i <= frames; i++) samples.push(poseFn(times[i]));
  const samplers = [],
    channels = [];
  for (const boneName of Object.keys(samples[0])) {
    const arr = new Float32Array((frames + 1) * 4);
    samples.forEach((s, i) => arr.set(qNorm(s[boneName]), i * 4));
    const out = b.addAccessor(arr, COMPONENT.FLOAT, 'VEC4');
    samplers.push({ input: timeAcc, output: out, interpolation: 'LINEAR' });
    channels.push({ sampler: samplers.length - 1, target: { node: nodeOf[boneName], path: 'rotation' } });
  }
  return { name, samplers, channels };
}
const idle = (t) => {
  const a = (t / 2) * Math.PI * 2;
  return {
    body: qX(0.04 * Math.sin(a)),
    head: qMul(qY(0.12 * Math.sin(a)), qZ(0.05 * Math.sin(a * 0.5))),
    armLeftUpper: qMul(qX(0.08 * Math.sin(a)), qZ(-0.05)),
    armLeftLower: qY(-0.15),
    armRightUpper: qMul(qX(-0.08 * Math.sin(a)), qZ(0.05)),
    armRightLower: qY(0.15),
  };
};
const wave = (t) => {
  const env = Math.min(1, t / 0.25) * Math.min(1, (1.5 - t) / 0.25);
  const a = Math.sin(t * Math.PI * 2 * 2.5);
  return {
    body: qZ(0.04 * env),
    head: qZ(-0.08 * env),
    armLeftUpper: qZ(-0.05),
    armLeftLower: qY(-0.15),
    armRightUpper: qMul(qZ(1.9 * env + 0.05), qX(0.1 * a * env)),
    armRightLower: qMul(qY(0.15), qZ(0.45 * a * env)),
  };
};
J.animations = [clip('Idle', 2.0, 30, idle), clip('Wave', 1.5, 30, wave)];
const bytes = b.finish();
await mkdir(OUT, { recursive: true });
await writeFile(join(OUT, 'showcase-stage.glb'), bytes);
const desc = describeGlb(bytes, 'showcase-stage.glb');
const meta = {
  name: 'showcase-stage.glb',
  provenance: 'KANATA lab self-made procedural geometry and animation; not the upstream Orbit file',
  license: 'PolyForm Noncommercial 1.0.0 (project) / self-made',
  bytes: bytes.length,
  sha256: sha256(bytes),
  structure: validateGlbStructure(bytes),
  describe: desc,
};
await writeFile(join(OUT, 'showcase-stage.meta.json'), JSON.stringify(meta, null, 2));
console.log('Stage built', JSON.stringify({ bytes: bytes.length, sha: sha256(bytes).slice(0, 12), joints: desc.skins[0].joints, clips: desc.animationNames, valid: meta.structure.ok }));
