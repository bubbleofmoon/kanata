// 纯几何辅助：确定性随机、顶点缓冲、法线朝向与常用轮廓/带面生成。
// 仅依赖 Three.js 数学与几何数据结构，不访问 DOM、网络或外部素材。

import * as THREE from 'three';

export const DEG = Math.PI / 180;

export function hashText(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(x, lo, hi) {
  return Math.max(lo, Math.min(hi, x));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function smoothstep(t) {
  const x = clamp(t, 0, 1);
  return x * x * (3 - 2 * x);
}

export function v3(x = 0, y = 0, z = 0) {
  return { x, y, z };
}

export function sub3(a, b) {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

export function add3(a, b) {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

export function scale3(a, s) {
  return { x: a.x * s, y: a.y * s, z: a.z * s };
}

export function cross3(a, b) {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

export function dot3(a, b) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

export function length3(a) {
  return Math.hypot(a.x, a.y, a.z);
}

export function normalize3(a) {
  const l = length3(a);
  if (l < 1e-9) return { x: 0, y: 1, z: 0 };
  return { x: a.x / l, y: a.y / l, z: a.z / l };
}

export function makeMatrix({ x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1 } = {}) {
  const pos = new THREE.Vector3(x, y, z);
  const quat = new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ'));
  const scale = new THREE.Vector3(sx, sy, sz);
  return new THREE.Matrix4().compose(pos, quat, scale);
}

export function transformPoint(m, p) {
  const t = new THREE.Vector3(p.x, p.y, p.z).applyMatrix4(m);
  return { x: t.x, y: t.y, z: t.z };
}

export function transformDir(m, d) {
  const t = new THREE.Vector3(d.x, d.y, d.z).transformDirection(m);
  return { x: t.x, y: t.y, z: t.z };
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpC = new THREE.Vector3();

// 通用顶点缓冲：所有属性显式写出，合并前由 scene-builder 统一为同构属性。
export class GeometryBuffer {
  constructor() {
    this.pos = [];
    this.nrm = [];
    this.uv = [];
    this.col = [];
  }

  get vertexCount() {
    return this.pos.length / 3;
  }

  vertex(x, y, z, nx, ny, nz, u = 0, v = 0, r = 1, g = 1, b = 1) {
    if (!Number.isFinite(x + y + z + nx + ny + nz + u + v + r + g + b)) return false;
    const nl = Math.hypot(nx, ny, nz) || 1;
    this.pos.push(x, y, z);
    this.nrm.push(nx / nl, ny / nl, nz / nl);
    this.uv.push(u, v);
    this.col.push(r, g, b);
    return true;
  }

  tri(a, b, c, color = null, hintNormal = null) {
    tmpA.set(b.x - a.x, b.y - a.y, b.z - a.z);
    tmpB.set(c.x - a.x, c.y - a.y, c.z - a.z);
    tmpC.crossVectors(tmpA, tmpB);
    if (tmpC.lengthSq() < 1e-14) return false;
    if (hintNormal && tmpC.x * hintNormal.x + tmpC.y * hintNormal.y + tmpC.z * hintNormal.z < 0) {
      const t = b;
      b = c;
      c = t;
      tmpC.multiplyScalar(-1);
    }
    tmpC.normalize();
    const ca = a.c ?? color ?? [1, 1, 1];
    const cb = b.c ?? color ?? [1, 1, 1];
    const cc = c.c ?? color ?? [1, 1, 1];
    this.vertex(a.x, a.y, a.z, tmpC.x, tmpC.y, tmpC.z, a.u ?? 0, a.v ?? 0, ca[0], ca[1], ca[2]);
    this.vertex(b.x, b.y, b.z, tmpC.x, tmpC.y, tmpC.z, b.u ?? 0, b.v ?? 0, cb[0], cb[1], cb[2]);
    this.vertex(c.x, c.y, c.z, tmpC.x, tmpC.y, tmpC.z, c.u ?? 0, c.v ?? 0, cc[0], cc[1], cc[2]);
    return true;
  }

  // 平滑法线三角形：法线由调用者按曲面给出（如地形高度梯度、圆柱侧面）。
  smoothTri(a, b, c, color = null) {
    const ca = a.c ?? color ?? [1, 1, 1];
    const cb = b.c ?? color ?? [1, 1, 1];
    const cc = c.c ?? color ?? [1, 1, 1];
    this.vertex(a.x, a.y, a.z, a.nx, a.ny, a.nz, a.u ?? 0, a.v ?? 0, ca[0], ca[1], ca[2]);
    this.vertex(b.x, b.y, b.z, b.nx, b.ny, b.nz, b.u ?? 0, b.v ?? 0, cb[0], cb[1], cb[2]);
    this.vertex(c.x, c.y, c.z, c.nx, c.ny, c.nz, c.u ?? 0, c.v ?? 0, cc[0], cc[1], cc[2]);
  }

  quad(a, b, c, d, color = null, hintNormal = null) {
    tmpA.set(b.x - a.x, b.y - a.y, b.z - a.z);
    tmpB.set(c.x - a.x, c.y - a.y, c.z - a.z);
    tmpC.crossVectors(tmpA, tmpB);
    if (hintNormal && tmpC.x * hintNormal.x + tmpC.y * hintNormal.y + tmpC.z * hintNormal.z < 0) {
      const t = b;
      b = d;
      d = t;
    }
    const ok1 = this.tri(a, b, c, color, hintNormal);
    const ok2 = this.tri(a, c, d, color, hintNormal);
    return ok1 || ok2;
  }

  // 以中心/尺寸/欧拉角写一个长方盒，6 个面朝外。
  box(cx, cy, cz, sx, sy, sz, { rx = 0, ry = 0, rz = 0, color = null } = {}) {
    const m = makeMatrix({ x: cx, y: cy, z: cz, rx, ry, rz });
    const hx = sx * 0.5;
    const hy = sy * 0.5;
    const hz = sz * 0.5;
    const p = (x, y, z) => transformPoint(m, { x, y, z });
    const n = (x, y, z) => transformDir(m, { x, y, z });
    const p000 = p(-hx, -hy, -hz);
    const p100 = p(hx, -hy, -hz);
    const p010 = p(-hx, hy, -hz);
    const p110 = p(hx, hy, -hz);
    const p001 = p(-hx, -hy, hz);
    const p101 = p(hx, -hy, hz);
    const p011 = p(-hx, hy, hz);
    const p111 = p(hx, hy, hz);
    this.quad(p100, p110, p011, p001, color, n(1, 0, 0));
    this.quad(p000, p001, p011, p010, color, n(-1, 0, 0));
    this.quad(p010, p011, p111, p110, color, n(0, 1, 0));
    this.quad(p000, p100, p101, p001, color, n(0, -1, 0));
    this.quad(p001, p101, p111, p011, color, n(0, 0, 1));
    this.quad(p000, p010, p110, p100, color, n(0, 0, -1));
  }

  // 任意两点之间的圆台/圆管，侧面平滑法线，可选端盖。
  tube(a, b, r0, r1, { segments = 6, color = null, capStart = true, capEnd = true } = {}) {
    let dir = sub3(b, a);
    const len = length3(dir);
    if (len < 1e-6) return;
    dir = normalize3(dir);
    const ref = Math.abs(dir.y) < 0.92 ? { x: 0, y: 1, z: 0 } : { x: 1, y: 0, z: 0 };
    const uAxis = normalize3(cross3(ref, dir));
    const vAxis = normalize3(cross3(dir, uAxis));
    const slope = (r0 - r1) / len;
    const ring = (center, r, sign) => {
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const ang = (i / segments) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const radial = {
          x: uAxis.x * ca + vAxis.x * sa,
          y: uAxis.y * ca + vAxis.y * sa,
          z: uAxis.z * ca + vAxis.z * sa,
        };
        const normal = normalize3({
          x: radial.x + dir.x * slope * sign,
          y: radial.y + dir.y * slope * sign,
          z: radial.z + dir.z * slope * sign,
        });
        pts.push({
          x: center.x + radial.x * r,
          y: center.y + radial.y * r,
          z: center.z + radial.z * r,
          nx: normal.x,
          ny: normal.y,
          nz: normal.z,
        });
      }
      return pts;
    };
    const ringA = ring(a, r0, 1);
    const ringB = ring(b, r1, 1);
    for (let i = 0; i < segments; i++) {
      const j = (i + 1) % segments;
      const a0 = ringA[i];
      const a1 = ringA[j];
      const b0 = ringB[i];
      const b1 = ringB[j];
      this.smoothTri(a0, b1, b0, color);
      this.smoothTri(a0, a1, b1, color);
    }
    const cap = (center, r, sign) => {
      if (r <= 1e-5) return;
      const pts = [];
      for (let i = 0; i < segments; i++) {
        const ang = (i / segments) * Math.PI * 2;
        const ca = Math.cos(ang);
        const sa = Math.sin(ang);
        const rx = uAxis.x * ca + vAxis.x * sa;
        const ry = uAxis.y * ca + vAxis.y * sa;
        const rz = uAxis.z * ca + vAxis.z * sa;
        pts.push({ x: center.x + rx * r, y: center.y + ry * r, z: center.z + rz * r });
      }
      const hint = scale3(dir, sign);
      for (let i = 0; i < segments; i++) {
        const j = (i + 1) % segments;
        this.tri(center, pts[i], pts[j], color, hint);
      }
    };
    if (capStart) cap(a, r0, -1);
    if (capEnd) cap(b, r1, 1);
  }

  cylinder(cx, y0, cz, rBottom, rTop, height, opts = {}) {
    this.tube({ x: cx, y: y0, z: cz }, { x: cx, y: y0 + height, z: cz }, rBottom, rTop, opts);
  }

  // 将已有 Three 几何按矩阵并入当前缓冲，用于复用简单标准几何。
  addGeometry(geom, matrix = null, color = null) {
    const src = geom.index ? geom.toNonIndexed() : geom;
    const pos = src.getAttribute('position');
    const nrm = src.getAttribute('normal');
    const uv = src.getAttribute('uv');
    if (!pos) return;
    for (let i = 0; i < pos.count; i += 3) {
      const p = [];
      const n = [];
      for (let k = 0; k < 3; k++) {
        const idx = i + k;
        const base = { x: pos.getX(idx), y: pos.getY(idx), z: pos.getZ(idx) };
        if (matrix) {
          const tp = transformPoint(matrix, base);
          base.x = tp.x;
          base.y = tp.y;
          base.z = tp.z;
        }
        const nn = nrm
          ? { x: nrm.getX(idx), y: nrm.getY(idx), z: nrm.getZ(idx) }
          : { x: 0, y: 1, z: 0 };
        const tn = matrix ? transformDir(matrix, nn) : nn;
        p.push({
          ...base,
          u: uv ? uv.getX(idx) : 0,
          v: uv ? uv.getY(idx) : 0,
        });
        n.push(normalize3(tn));
      }
      const c = color ?? [1, 1, 1];
      this.vertex(p[0].x, p[0].y, p[0].z, n[0].x, n[0].y, n[0].z, p[0].u, p[0].v, c[0], c[1], c[2]);
      this.vertex(p[1].x, p[1].y, p[1].z, n[1].x, n[1].y, n[1].z, p[1].u, p[1].v, c[0], c[1], c[2]);
      this.vertex(p[2].x, p[2].y, p[2].z, n[2].x, n[2].y, n[2].z, p[2].u, p[2].v, c[0], c[1], c[2]);
    }
  }

  toGeometry() {
    if (!this.pos.length) return null;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nrm, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

export function normalizeGeometry(g) {
  if (!g) return null;
  const src = g.index ? g.toNonIndexed() : g;
  const posSrc = src.getAttribute('position');
  if (!posSrc || !posSrc.count) return null;
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', posSrc.clone());
  if (src.getAttribute('normal')) out.setAttribute('normal', src.getAttribute('normal').clone());
  else out.computeVertexNormals();
  const uvSrc = src.getAttribute('uv');
  if (uvSrc) out.setAttribute('uv', uvSrc.clone());
  else out.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(posSrc.count * 2), 2));
  const colSrc = src.getAttribute('color');
  if (colSrc && colSrc.itemSize === 3) out.setAttribute('color', colSrc.clone());
  else {
    const colors = new Float32Array(posSrc.count * 3);
    colors.fill(1);
    out.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  }
  return out;
}

export function ensurePositiveArea(ring) {
  const pts = ring.map(([x, z]) => ({ x, z }));
  const areaSigned = pts.reduce((sum, p, i) => {
    const q = pts[(i + 1) % pts.length];
    return sum + (p.x * q.z - q.x * p.z);
  }, 0);
  return { pts: areaSigned >= 0 ? pts : pts.slice().reverse(), reversed: areaSigned < 0 };
}

export function offsetRing(ring, dist) {
  const n = ring.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const prev = ring[(i - 1 + n) % n];
    const cur = ring[i];
    const next = ring[(i + 1) % n];
    const d1x = cur.x - prev.x;
    const d1z = cur.z - prev.z;
    const l1 = Math.hypot(d1x, d1z) || 1;
    const n1 = { x: d1z / l1, z: -d1x / l1 };
    const d2x = next.x - cur.x;
    const d2z = next.z - cur.z;
    const l2 = Math.hypot(d2x, d2z) || 1;
    const n2 = { x: d2z / l2, z: -d2x / l2 };
    let nx = n1.x + n2.x;
    let nz = n1.z + n2.z;
    const nl = Math.hypot(nx, nz) || 1;
    nx /= nl;
    nz /= nl;
    const dot = nx * n1.x + nz * n1.z;
    const miter = dot > 0.2 ? 1 / dot : 1.5;
    out.push({
      x: cur.x + nx * dist * Math.min(2.2, miter),
      z: cur.z + nz * dist * Math.min(2.2, miter),
    });
  }
  return out;
}

export function subdivideLine(points, maxStep = 1.5) {
  const out = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const len = Math.hypot(b.x - a.x, b.z - a.z);
    const n = Math.max(1, Math.ceil(len / maxStep));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({ x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t });
    }
  }
  out.push({ x: points[points.length - 1].x, z: points[points.length - 1].z });
  return out;
}

export function distanceToSegment2D(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 1e-12 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return {
    distance: Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t)),
    x: a.x + dx * t,
    z: a.z + dz * t,
    t,
  };
}

export function pointInRing2D(ring, x, z) {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const a = ring[j];
    const b = ring[i];
    if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z + 1e-30) + a.x) inside = !inside;
  }
  return inside;
}

export function quadGeometry(a, b, c, d, uvScale = 1) {
  const positions = new Float32Array([
    a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z,
    a.x, a.y, a.z, c.x, c.y, c.z, d.x, d.y, d.z,
  ]);
  const uvs = new Float32Array([0, 0, uvScale, 0, uvScale, uvScale, 0, 0, uvScale, uvScale, 0, uvScale]);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  return geom;
}

export function triGeometry(a, b, c) {
  const positions = new Float32Array([a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z]);
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.BufferAttribute(new Float32Array([0, 0, 1, 0, 0.5, 1]), 2));
  geom.computeVertexNormals();
  return geom;
}

export function cylinderGeometryBetween(a, b, radius, radialSegments = 6) {
  const va = new THREE.Vector3(a.x, a.y, a.z);
  const vb = new THREE.Vector3(b.x, b.y, b.z);
  const dir = vb.clone().sub(va);
  const len = dir.length();
  if (len < 1e-6) return null;
  const geom = new THREE.CylinderGeometry(radius, radius, len, radialSegments, 1, false);
  const mid = va.clone().add(vb).multiplyScalar(0.5);
  const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().normalize());
  const m = new THREE.Matrix4().compose(mid, q, new THREE.Vector3(1, 1, 1));
  geom.applyMatrix4(m);
  return geom;
}

export function ribbonGeometry(points, width, yFn, widthFn = null) {
  const positions = [];
  const uvs = [];
  let acc = 0;
  const count = points.length;
  if (count < 2) return null;
  const left = [];
  const right = [];
  for (let i = 0; i < count; i++) {
    const p = points[i];
    const prev = points[Math.max(0, i - 1)];
    const next = points[Math.min(count - 1, i + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = tz;
    const nz = -tx;
    const w = widthFn ? widthFn(i) : width;
    const y = yFn(p, i);
    if (y == null) {
      left.push(null);
      right.push(null);
      continue;
    }
    left.push({ x: p.x + nx * w * 0.5, y, z: p.z + nz * w * 0.5 });
    right.push({ x: p.x - nx * w * 0.5, y, z: p.z - nz * w * 0.5 });
  }
  for (let i = 0; i < count - 1; i++) {
    const l0 = left[i];
    const r0 = right[i];
    const l1 = left[i + 1];
    const r1 = right[i + 1];
    if (!l0 || !r0 || !l1 || !r1) continue;
    positions.push(
      l0.x, l0.y, l0.z, r0.x, r0.y, r0.z, r1.x, r1.y, r1.z,
      l0.x, l0.y, l0.z, r1.x, r1.y, r1.z, l1.x, l1.y, l1.z,
    );
    uvs.push(0, acc / 2, 1, acc / 2, 1, (acc + 2) / 2, 0, acc / 2, 1, (acc + 2) / 2, 0, (acc + 2) / 2);
    acc += Math.hypot(points[i + 1].x - points[i].x, points[i + 1].z - points[i].z);
  }
  if (!positions.length) return null;
  const geom = new THREE.BufferGeometry();
  geom.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geom.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geom.computeVertexNormals();
  const nrm = geom.getAttribute('normal');
  if (nrm.count && nrm.getY(0) < 0) {
    const pos = geom.getAttribute('position');
    for (let i = 0; i < pos.count; i += 3) {
      const x1 = pos.getX(i + 1);
      const y1 = pos.getY(i + 1);
      const z1 = pos.getZ(i + 1);
      const x2 = pos.getX(i + 2);
      const y2 = pos.getY(i + 2);
      const z2 = pos.getZ(i + 2);
      pos.setXYZ(i + 1, x2, y2, z2);
      pos.setXYZ(i + 2, x1, y1, z1);
    }
    geom.computeVertexNormals();
  }
  return geom;
}

// 生成朝向确定的外墙/山墙平面四边形（外向法线 nx,nz）。
export function wallQuadPoints(a, b, nx, nz, u0, u1, y0, y1, off = 0) {
  const ex = (b.x - a.x) / Math.max(1e-9, Math.hypot(b.x - a.x, b.z - a.z));
  const ez = (b.z - a.z) / Math.max(1e-9, Math.hypot(b.x - a.x, b.z - a.z));
  const px0 = a.x + ex * u0 + nx * off;
  const pz0 = a.z + ez * u0 + nz * off;
  const px1 = a.x + ex * u1 + nx * off;
  const pz1 = a.z + ez * u1 + nz * off;
  return [
    { x: px0, y: y0, z: pz0 },
    { x: px0, y: y1, z: pz0 },
    { x: px1, y: y1, z: pz1 },
    { x: px1, y: y0, z: pz1 },
  ];
}
