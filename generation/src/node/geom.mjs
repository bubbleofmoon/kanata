// 纯 JS 几何工具：轮廓剖分、按路段与里程采样、网格累积、三角面裁剪与空间查询。
import { createHash } from 'node:crypto';
import { clamp, mix, sha256, sha256Text } from './util.mjs';

export const signedArea2D = (points) => {
  let a = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return a / 2;
};

export function cleanPolygon(points, eps = 1e-9) {
  const out = [];
  for (const p of points) {
    const q = [Number(p[0]), Number(p[1])];
    if (!Number.isFinite(q[0]) || !Number.isFinite(q[1])) continue;
    if (!out.length || Math.hypot(q[0] - out.at(-1)[0], q[1] - out.at(-1)[1]) > eps) out.push(q);
  }
  if (out.length > 1 && Math.hypot(out[0][0] - out.at(-1)[0], out[0][1] - out.at(-1)[1]) <= eps) out.pop();
  return out;
}

const cross2 = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);

export function pointInPolygon(x, z, poly, eps = 1e-7) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0],
      zi = poly[i][1],
      xj = poly[j][0],
      zj = poly[j][1];
    const edgeLen = Math.hypot(xj - xi, zj - zi);
    const minX = Math.min(xi, xj) - eps,
      maxX = Math.max(xi, xj) + eps;
    const minZ = Math.min(zi, zj) - eps,
      maxZ = Math.max(zi, zj) + eps;
    if (x >= minX && x <= maxX && z >= minZ && z <= maxZ) {
      const cross = (x - xi) * (zj - zi) - (z - zi) * (xj - xi);
      if (Math.abs(cross) <= eps * Math.max(1, edgeLen)) {
        const dot = (x - xi) * (xj - xi) + (z - zi) * (zj - zi);
        const len2 = (xj - xi) ** 2 + (zj - zi) ** 2;
        if (dot >= -eps && dot <= len2 + eps) return true;
      }
    }
    if ((zi > z) !== (zj > z)) {
      const xCross = ((xj - xi) * (z - zi)) / (zj - zi) + xi;
      if (x < xCross) inside = !inside;
    }
  }
  return inside;
}

// 耳切法剖分，支持凹多边形；保留原始点序和索引。
export function triangulatePolygon(input) {
  const pts = cleanPolygon(input);
  const n = pts.length;
  if (n < 3) return [];
  const area = signedArea2D(pts);
  if (Math.abs(area) < 1e-12) return [];
  const sign = area > 0 ? 1 : -1;
  const idx = pts.map((_, i) => i);
  const out = [];
  const same = (a, b) => Math.abs(pts[a][0] - pts[b][0]) < 1e-12 && Math.abs(pts[a][1] - pts[b][1]) < 1e-12;
  const insideTri = (p, a, b, c) => {
    const d1 = cross2(a, b, p) * sign;
    const d2 = cross2(b, c, p) * sign;
    const d3 = cross2(c, a, p) * sign;
    return d1 >= -1e-10 && d2 >= -1e-10 && d3 >= -1e-10;
  };
  let guard = 0;
  while (idx.length > 3 && guard++ < n * n * 4) {
    let clipped = false;
    for (let i = 0; i < idx.length; i++) {
      const ia = idx[(i - 1 + idx.length) % idx.length];
      const ib = idx[i];
      const ic = idx[(i + 1) % idx.length];
      const a = pts[ia],
        b = pts[ib],
        c = pts[ic];
      if (same(ia, ib) || same(ib, ic) || same(ia, ic)) {
        idx.splice(i, 1);
        clipped = true;
        break;
      }
      const cr = cross2(a, b, c) * sign;
      if (cr <= 1e-12) continue;
      let contains = false;
      for (const j of idx) {
        if (j === ia || j === ib || j === ic) continue;
        if (same(j, ia) || same(j, ib) || same(j, ic)) continue;
        if (insideTri(pts[j], a, b, c)) {
          contains = true;
          break;
        }
      }
      if (contains) continue;
      out.push([ia, ib, ic]);
      idx.splice(i, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      // 所有剩余点接近共线：退化为扇形并终止。
      for (let i = 1; i + 1 < idx.length; i++) out.push([idx[0], idx[i], idx[i + 1]]);
      idx.length = 0;
      break;
    }
  }
  if (idx.length === 3) {
    const [a, b, c] = idx;
    if (Math.abs(cross2(pts[a], pts[b], pts[c])) > 1e-12) out.push([a, b, c]);
  }
  return out;
}

export function polygonEdges(poly) {
  const area = signedArea2D(poly);
  const edges = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const length = Math.hypot(dx, dz);
    if (length < 1e-12) continue;
    const nx = area > 0 ? dz / length : -dz / length;
    const nz = area > 0 ? -dx / length : dx / length;
    edges.push({
      index: i,
      a: [a[0], a[1]],
      b: [b[0], b[1]],
      dx,
      dz,
      length,
      tangent: [dx / length, dz / length],
      outward: [nx, nz],
      midpoint: [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2],
      yaw: Math.atan2(-nz, nx), // 使局部 +Z 指向外侧的绕 Y 转角（仅记录用）
    });
  }
  return edges;
}

export function polylineDistances(points, dims = 2) {
  const dist = [0];
  for (let i = 1; i < points.length; i++) {
    let sum = 0;
    for (let k = 0; k < dims; k++) sum += (points[i][k] - points[i - 1][k]) ** 2;
    dist.push(dist[i - 1] + Math.sqrt(sum));
  }
  return dist;
}

export function samplePolyline(points, distances, m) {
  if (!points.length) throw new Error('空折线');
  const total = distances.at(-1);
  const s = clamp(m, 0, total);
  let i = 1;
  while (i < points.length - 1 && s > distances[i]) i++;
  const a = points[i - 1];
  const b = points[i];
  const span = distances[i] - distances[i - 1];
  const t = span > 1e-12 ? (s - distances[i - 1]) / span : 0;
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const L = Math.hypot(dx, dz) || 1;
  return {
    x: mix(a[0], b[0], t),
    z: mix(a[1], b[1], t),
    segment: i - 1,
    t,
    m: s,
    length: total,
    tangent: [dx / L, dz / L],
  };
}

export function buildRoute(points2d, elevations, id) {
  const points = points2d.map(([x, z], i) => [x, elevations[i], z]);
  const distances = polylineDistances(points2d, 2);
  const length = distances.at(-1);
  const at = (m) => {
    const total = length;
    const s = clamp(m, 0, total);
    let i = 1;
    while (i < points.length - 1 && s > distances[i]) i++;
    const a = points[i - 1];
    const b = points[i];
    const span = distances[i] - distances[i - 1];
    const t = span > 1e-12 ? (s - distances[i - 1]) / span : 0;
    const dx = b[0] - a[0];
    const dz = b[2] - a[2];
    const L = Math.hypot(dx, dz) || 1;
    return {
      x: mix(a[0], b[0], t),
      y: mix(a[1], b[1], t),
      z: mix(a[2], b[2], t),
      m: s,
      segment: i - 1,
      t,
      tangent: [dx / L, dz / L],
    };
  };
  return { id, points, distances, length, at };
}

export function nearestOnPolyline(x, z, points, distances) {
  let best = { distance: Infinity, m: 0, x: 0, z: 0, segment: -1, t: 0 };
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const dx = b[0] - a[0];
    const dz = b[1] - a[1];
    const L2 = dx * dx + dz * dz;
    const t = L2 > 1e-16 ? clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2, 0, 1) : 0;
    const px = a[0] + dx * t;
    const pz = a[1] + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.distance) {
      best = {
        distance: d,
        m: distances[i - 1] + t * (distances[i] - distances[i - 1]),
        x: px,
        z: pz,
        segment: i - 1,
        t,
      };
    }
  }
  return best;
}

export function segmentIntersection(a, b, c, d, eps = 1e-9) {
  const r = [b[0] - a[0], b[1] - a[1]];
  const s = [d[0] - c[0], d[1] - c[1]];
  const denom = r[0] * s[1] - r[1] * s[0];
  if (Math.abs(denom) < eps) return null;
  const t = ((c[0] - a[0]) * s[1] - (c[1] - a[1]) * s[0]) / denom;
  const u = ((c[0] - a[0]) * r[1] - (c[1] - a[1]) * r[0]) / denom;
  if (t < -eps || t > 1 + eps || u < -eps || u > 1 + eps) return null;
  return { t, u, point: [a[0] + r[0] * t, a[1] + r[1] * t] };
}

// 网格累积器：按材质分组，所有面片平面法线 + 自动平面 UV。
export class MeshParts {
  constructor() {
    this.map = new Map();
  }
  part(material, category) {
    if (!this.map.has(material)) {
      this.map.set(material, {
        material,
        category: category || material,
        positions: [],
        normals: [],
        uvs: [],
        indices: [],
      });
    }
    return this.map.get(material);
  }
  _uv(p) {
    return [p[0] * 0.5 + p[2] * 0.13, p[1] * 0.5 + p[2] * 0.07];
  }
  addTri(material, category, a, b, c, normal = null, uvs = null) {
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const len = Math.hypot(...cross);
    if (len < 1e-12) return;
    let n = normal;
    if (!n) n = [cross[0] / len, cross[1] / len, cross[2] / len];
    let v1 = a,
      v2 = b,
      v3 = c,
      uv1 = uvs?.[0],
      uv2 = uvs?.[1],
      uv3 = uvs?.[2];
    const dot = cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2];
    if (dot < 0) {
      v2 = c;
      v3 = b;
      uv2 = uvs?.[2];
      uv3 = uvs?.[1];
    }
    const nlen = Math.hypot(...n) || 1;
    n = [n[0] / nlen, n[1] / nlen, n[2] / nlen];
    const p = this.part(material, category);
    const base = p.positions.length / 3;
    for (const [v, uv] of [
      [v1, uv1],
      [v2, uv2],
      [v3, uv3],
    ]) {
      p.positions.push(v[0], v[1], v[2]);
      p.normals.push(n[0], n[1], n[2]);
      const t = uv || this._uv(v);
      p.uvs.push(t[0], t[1]);
    }
    p.indices.push(base, base + 1, base + 2);
  }
  addTriWithNormals(material, category, a, b, c, na, nb, nc, uva, uvb, uvc) {
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    const avg = [na[0] + nb[0] + nc[0], na[1] + nb[1] + nc[1], na[2] + nb[2] + nc[2]];
    let verts = [
      [a, na, uva],
      [b, nb, uvb],
      [c, nc, uvc],
    ];
    if (cross[0] * avg[0] + cross[1] * avg[1] + cross[2] * avg[2] < 0) {
      verts = [verts[0], verts[2], verts[1]];
    }
    if (Math.hypot(...cross) < 1e-12) return;
    const p = this.part(material, category);
    const base = p.positions.length / 3;
    for (const [v, n, uv] of verts) {
      const nl = Math.hypot(...n) || 1;
      p.positions.push(v[0], v[1], v[2]);
      p.normals.push(n[0] / nl, n[1] / nl, n[2] / nl);
      const t = uv || this._uv(v);
      p.uvs.push(t[0], t[1]);
    }
    p.indices.push(base, base + 1, base + 2);
  }
  addQuad(material, category, a, b, c, d, normal = null, uvs = null) {
    const cross = [
      (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
      (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
      (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
    ];
    let verts = [
      [a, uvs?.[0]],
      [b, uvs?.[1]],
      [c, uvs?.[2]],
      [d, uvs?.[3]],
    ];
    let n = normal;
    if (!n) {
      const len = Math.hypot(...cross);
      if (len < 1e-12) return;
      n = [cross[0] / len, cross[1] / len, cross[2] / len];
    }
    if (cross[0] * n[0] + cross[1] * n[1] + cross[2] * n[2] < 0) {
      verts = [verts[0], verts[3], verts[2], verts[1]];
    }
    const nl = Math.hypot(...n) || 1;
    const nn = [n[0] / nl, n[1] / nl, n[2] / nl];
    const p = this.part(material, category);
    const base = p.positions.length / 3;
    for (const [v, uv] of verts) {
      p.positions.push(v[0], v[1], v[2]);
      p.normals.push(nn[0], nn[1], nn[2]);
      const t = uv || this._uv(v);
      p.uvs.push(t[0], t[1]);
    }
    p.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  // 以中心、三条单位轴和尺寸放一个盒子。
  addBox(material, category, center, axisX, axisY, axisZ, w, h, d, skipFaces = null) {
    const cx = center[0],
      cy = center[1],
      cz = center[2];
    const corner = (sx, sy, sz) => [
      cx + axisX[0] * sx * (w / 2) + axisY[0] * sy * (h / 2) + axisZ[0] * sz * (d / 2),
      cy + axisX[1] * sx * (w / 2) + axisY[1] * sy * (h / 2) + axisZ[1] * sz * (d / 2),
      cz + axisX[2] * sx * (w / 2) + axisY[2] * sy * (h / 2) + axisZ[2] * sz * (d / 2),
    ];
    const p = (sx, sy, sz) => corner(sx, sy, sz);
    const skip = new Set(skipFaces || []);
    if (!skip.has('+X'))
      this.addQuad(material, category, p(1, -1, -1), p(1, 1, -1), p(1, 1, 1), p(1, -1, 1), axisX);
    if (!skip.has('-X'))
      this.addQuad(material, category, p(-1, -1, 1), p(-1, 1, 1), p(-1, 1, -1), p(-1, -1, -1), [
        -axisX[0],
        -axisX[1],
        -axisX[2],
      ]);
    if (!skip.has('+Y'))
      this.addQuad(material, category, p(-1, 1, -1), p(-1, 1, 1), p(1, 1, 1), p(1, 1, -1), axisY);
    if (!skip.has('-Y'))
      this.addQuad(material, category, p(-1, -1, 1), p(-1, -1, -1), p(1, -1, -1), p(1, -1, 1), [
        -axisY[0],
        -axisY[1],
        -axisY[2],
      ]);
    if (!skip.has('+Z'))
      this.addQuad(material, category, p(1, -1, 1), p(1, 1, 1), p(-1, 1, 1), p(-1, -1, 1), axisZ);
    if (!skip.has('-Z'))
      this.addQuad(material, category, p(-1, -1, -1), p(-1, 1, -1), p(1, 1, -1), p(1, -1, -1), [
        -axisZ[0],
        -axisZ[1],
        -axisZ[2],
      ]);
  }
  addBoxAxisAligned(material, category, center, w, h, d) {
    this.addBox(material, category, center, [1, 0, 0], [0, 1, 0], [0, 0, 1], w, h, d);
  }
  addFrontQuad(material, category, center, ax, ay, az, w, h) {
    const corner = (sx, sy) => [
      center[0] + ax[0] * sx * (w / 2) + ay[0] * sy * (h / 2),
      center[1] + ax[1] * sx * (w / 2) + ay[1] * sy * (h / 2),
      center[2] + ax[2] * sx * (w / 2) + ay[2] * sy * (h / 2),
    ];
    this.addQuad(material, category, corner(-1, -1), corner(1, -1), corner(1, 1), corner(-1, 1), az);
  }
  addIndexedMesh(material, category, positions, normals, uvs, indices) {
    const p = this.part(material, category);
    const base = p.positions.length / 3;
    for (let i = 0; i < positions.length; i++) p.positions.push(positions[i]);
    for (let i = 0; i < normals.length; i++) p.normals.push(normals[i]);
    for (let i = 0; i < uvs.length; i++) p.uvs.push(uvs[i]);
    for (let i = 0; i < indices.length; i++) p.indices.push(base + indices[i]);
  }
  parts() {
    return [...this.map.values()]
      .filter((p) => p.positions.length)
      .sort((a, b) => (a.material < b.material ? -1 : a.material > b.material ? 1 : 0));
  }
}

export function partsGeometryHash(parts) {
  const h = createHash('sha256');
  for (const p of [...parts].sort((a, b) => (a.material < b.material ? -1 : a.material > b.material ? 1 : 0))) {
    h.update(p.material + '\0' + (p.category || '') + '\0');
    h.update(Buffer.from(Float32Array.from(p.positions).buffer));
    h.update(Buffer.from(Float32Array.from(p.normals).buffer));
    h.update(Buffer.from(Float32Array.from(p.uvs).buffer));
    h.update(Buffer.from(Uint32Array.from(p.indices).buffer));
  }
  return h.digest('hex');
}

// 用竖直平面裁剪部件三角面；两侧共用同一交点公式，保证接缝顶点一致。
export function clipPartsByPlane(parts, boundary, side, axis = 0) {
  const keepBelow = side === 'min';
  const out = new Map();
  const getPart = (material, category) => {
    if (!out.has(material)) {
      out.set(material, {
        material,
        category,
        positions: [],
        normals: [],
        uvs: [],
        colors: null,
        indices: [],
      });
    }
    return out.get(material);
  };
  const lerpAttr = (a, b, t) => {
    const p = [0, 0, 0],
      n = [0, 0, 0],
      uv = [0, 0];
    for (let k = 0; k < 3; k++) p[k] = mix(a.p[k], b.p[k], t);
    for (let k = 0; k < 3; k++) n[k] = mix(a.n[k], b.n[k], t);
    const nl = Math.hypot(...n) || 1;
    for (let k = 0; k < 3; k++) n[k] /= nl;
    for (let k = 0; k < 2; k++) uv[k] = mix(a.uv[k], b.uv[k], t);
    let c = null;
    if (a.c && b.c) c = [mix(a.c[0], b.c[0], t), mix(a.c[1], b.c[1], t), mix(a.c[2], b.c[2], t)];
    return { p, n, uv, c };
  };
  const inside = (p) => (keepBelow ? p[axis] <= boundary + 1e-9 : p[axis] >= boundary - 1e-9);
  for (const part of parts) {
    const hasColor = !!part.colors;
    for (let i = 0; i < part.indices.length; i += 3) {
      const tri = [];
      for (let k = 0; k < 3; k++) {
        const vi = part.indices[i + k];
        tri.push({
          p: [part.positions[vi * 3], part.positions[vi * 3 + 1], part.positions[vi * 3 + 2]],
          n: [part.normals[vi * 3], part.normals[vi * 3 + 1], part.normals[vi * 3 + 2]],
          uv: [part.uvs[vi * 2], part.uvs[vi * 2 + 1]],
          c: hasColor ? [part.colors[vi * 3], part.colors[vi * 3 + 1], part.colors[vi * 3 + 2]] : null,
        });
      }
      const poly = [];
      for (let k = 0; k < 3; k++) {
        const a = tri[k];
        const b = tri[(k + 1) % 3];
        const ina = inside(a.p);
        const inb = inside(b.p);
        if (ina) poly.push(a);
        if (ina !== inb) {
          const da = a.p[axis] - boundary;
          const db = b.p[axis] - boundary;
          const t = Math.abs(da - db) > 1e-15 ? da / (da - db) : 0;
          poly.push(lerpAttr(a, b, t));
        }
      }
      if (poly.length < 3) continue;
      const target = getPart(part.material, part.category);
      if (hasColor && !target.colors) target.colors = [];
      for (let k = 1; k + 1 < poly.length; k++) {
        for (const v of [poly[0], poly[k], poly[k + 1]]) {
          const base = target.positions.length / 3;
          target.positions.push(...v.p);
          target.normals.push(...v.n);
          target.uvs.push(...v.uv);
          if (hasColor) target.colors.push(...v.c);
          target.indices.push(base);
        }
      }
    }
  }
  return [...out.values()].filter((p) => p.positions.length).sort((a, b) => (a.material < b.material ? -1 : 1));
}

// 竖直射线：返回所有交点中的最高 y（从 yStart 向下）。
export function raycastTriangles(parts, x, z, yStart = 200) {
  let best = null;
  for (const part of parts) {
    for (let i = 0; i < part.indices.length; i += 3) {
      const ia = part.indices[i] * 3,
        ib = part.indices[i + 1] * 3,
        ic = part.indices[i + 2] * 3;
      const ax = part.positions[ia],
        ay = part.positions[ia + 1],
        az = part.positions[ia + 2];
      const bx = part.positions[ib],
        by = part.positions[ib + 1],
        bz = part.positions[ib + 2];
      const cx = part.positions[ic],
        cy = part.positions[ic + 1],
        cz = part.positions[ic + 2];
      // 2D 重心坐标（x,z）。
      const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
      if (Math.abs(d) < 1e-12) continue;
      const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
      const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
      const w = 1 - u - v;
      if (u < -1e-8 || v < -1e-8 || w < -1e-8) continue;
      const y = u * ay + v * by + w * cy;
      if (y <= yStart && (best == null || y > best.y)) {
        best = { y, part: part.material, z, x, bary: [u, v, w] };
      }
    }
  }
  return best;
}

export function terrainGridHash(heights) {
  return sha256(Buffer.from(Float32Array.from(heights).buffer));
}
