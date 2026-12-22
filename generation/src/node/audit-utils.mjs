// 独立回读审计工具：直接读 GLB 二进制、按节点提取三角面并做竖直射线与属性核对。
import { readFile } from 'node:fs/promises';
import { parseGlb } from './glb.mjs';

export async function readGlbFile(path) {
  const bytes = await readFile(path);
  return { bytes, parsed: parseGlb(bytes) };
}

export function nodeMap(parsed) {
  const m = new Map();
  for (const n of parsed.nodes) if (n.name !== 'KANATA_ROOT') m.set(n.name, n);
  return m;
}

export function nodeBBox(node) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const prim of node.primitives) {
    const pos = prim.position;
    if (!pos) continue;
    for (let i = 0; i < pos.count; i++) {
      for (let k = 0; k < 3; k++) {
        const v = pos.values[i * 3 + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
  }
  return {
    min,
    max,
    center: [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2],
  };
}

export function buildTriangles(parsed, filter = null) {
  const tris = [];
  for (const node of parsed.nodes) {
    if (node.name === 'KANATA_ROOT') continue;
    if (filter && !filter(node)) continue;
    for (const prim of node.primitives) {
      if (!prim.position) continue;
      const p = prim.position.values;
      const idx = prim.indices ? prim.indices.values : Array.from({ length: prim.position.count }, (_, i) => i);
      for (let i = 0; i < idx.length; i += 3) {
        const ia = idx[i] * 3,
          ib = idx[i + 1] * 3,
          ic = idx[i + 2] * 3;
        tris.push({
          nodeName: node.name,
          material: prim.materialName,
          a: [p[ia], p[ia + 1], p[ia + 2]],
          b: [p[ib], p[ib + 1], p[ib + 2]],
          c: [p[ic], p[ic + 1], p[ic + 2]],
        });
      }
    }
  }
  return tris;
}

export function raycastTrianglesVertical(tris, x, z, yStart = 500) {
  let best = null;
  for (const t of tris) {
    const ax = t.a[0],
      az = t.a[2],
      bx = t.b[0],
      bz = t.b[2],
      cx = t.c[0],
      cz = t.c[2];
    const d = (bz - cz) * (ax - cx) + (cx - bx) * (az - cz);
    if (Math.abs(d) < 1e-12) continue;
    const u = ((bz - cz) * (x - cx) + (cx - bx) * (z - cz)) / d;
    const v = ((cz - az) * (x - cx) + (ax - cx) * (z - cz)) / d;
    const w = 1 - u - v;
    if (u < -1e-7 || v < -1e-7 || w < -1e-7) continue;
    const y = u * t.a[1] + v * t.b[1] + w * t.c[1];
    if (y <= yStart && (best === null || y > best.y)) {
      best = { y, nodeName: t.nodeName, material: t.material, bary: [u, v, w] };
    }
  }
  return best;
}

export function primitiveStats(node) {
  let vertices = 0,
    triangles = 0,
    missingNormal = 0,
    missingUv = 0,
    missingColor = 0,
    nonUnitNormals = 0,
    colorComps = null,
    materials = new Set(),
    textured = 0;
  for (const prim of node.primitives) {
    const vc = prim.position?.count || 0;
    vertices += vc;
    triangles += prim.indices ? prim.indices.count / 3 : vc / 3;
    if (!prim.normal) missingNormal++;
    else {
      const n = prim.normal.values;
      for (let i = 0; i < prim.normal.count; i++) {
        const L = Math.hypot(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]);
        if (Math.abs(L - 1) > 2e-3) nonUnitNormals++;
      }
    }
    if (!prim.uv) missingUv++;
    if (!prim.color) missingColor++;
    else colorComps = prim.color.comps;
    materials.add(prim.materialName);
  }
  return { vertices, triangles, missingNormal, missingUv, missingColor, nonUnitNormals, colorComps, materials: [...materials] };
}

export function faceNormal(a, b, c) {
  const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
  const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const L = Math.hypot(...n) || 1;
  return [n[0] / L, n[1] / L, n[2] / L];
}

export function compareObjectMaps(sceneA, sceneB, keys = ['geometryHash', 'kind', 'layer']) {
  const a = new Map(sceneA.objects.map((o) => [o.id, o]));
  const b = new Map(sceneB.objects.map((o) => [o.id, o]));
  const onlyA = [...a.keys()].filter((k) => !b.has(k)).sort();
  const onlyB = [...b.keys()].filter((k) => !a.has(k)).sort();
  const diffs = [];
  for (const [id, oa] of a) {
    const ob = b.get(id);
    if (!ob) continue;
    for (const key of keys) {
      if (JSON.stringify(oa[key]) !== JSON.stringify(ob[key])) {
        diffs.push({ id, key, a: oa[key], b: ob[key] });
      }
    }
  }
  return { countA: a.size, countB: b.size, onlyA, onlyB, diffCount: diffs.length, diffs: diffs.slice(0, 20) };
}
