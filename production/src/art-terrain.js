// 地形与道路渲染：只在道路走廊内局部修整原地表（局部加密网格贴合路缘），消除路面穿地与破面；
// 地表法线按高度梯度平滑，路缘、边沟、盖板与路侧线独立成带，便于按材质合批。

import { makeTerrainSampler } from './geo.js';
import {
  hashText,
  mulberry32,
  smoothstep,
  ribbonGeometry,
  subdivideLine,
  distanceToSegment2D,
} from './art-geometry.js';

// 主路细分 4×4（0.5m 子格，对角线 0.707m），支路 2×2（1m 子格，1.414m）；
// 平整区半径 = 半幅路面 + 细分子格对角线以上，保证覆盖道路的三角形顶点全部低于路面。
const ROUTE_INNER_EXTRA = 0.75;
const ROUTE_OUTER_EXTRA = 1.55;
const ROUTE_SUBDIV = 4;
const OTHER_INNER_EXTRA = 1.42;
const OTHER_OUTER_EXTRA = 1.75;
const OTHER_SUBDIV = 2;
const CORRIDOR_DROP = 0.06;
const REFINE_MARGIN = OTHER_OUTER_EXTRA + 1.45;

function roadEntriesForTerrain(model) {
  const { xmin, zmin, step, rows, cols } = model.terrain;
  const xMax = xmin + (cols - 1) * step;
  const zMax = zmin + (rows - 1) * step;
  const entries = [];
  for (const road of model.roads) {
    if (!road.points || road.points.length < 2) continue;
    const hw = (road.width ?? 4) * 0.5;
    let overlaps = false;
    for (let i = 0; i < road.points.length - 1 && !overlaps; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      if (
        Math.max(a.x, b.x) < xmin - hw - 3 ||
        Math.min(a.x, b.x) > xMax + hw + 3 ||
        Math.max(a.z, b.z) < zmin - hw - 3 ||
        Math.min(a.z, b.z) > zMax + hw + 3
      ) {
        continue;
      }
      overlaps = true;
    }
    if (!overlaps) continue;
    const segments = [];
    for (let i = 0; i < road.points.length - 1; i++) {
      const a = road.points[i];
      const b = road.points[i + 1];
      if (
        Math.max(a.x, b.x) < xmin - hw - 3 ||
        Math.min(a.x, b.x) > xMax + hw + 3 ||
        Math.max(a.z, b.z) < zmin - hw - 3 ||
        Math.min(a.z, b.z) > zMax + hw + 3
      ) {
        continue;
      }
      segments.push({ a, b });
    }
    if (!segments.length) continue;
    const isRoute = road.role === 'walkable-route-way';
    entries.push({
      id: road.id,
      role: road.role,
      isRoute,
      width: road.width ?? 4,
      half: hw,
      lift: isRoute ? 0.045 : 0.032,
      innerExtra: isRoute ? ROUTE_INNER_EXTRA : OTHER_INNER_EXTRA,
      outerExtra: isRoute ? ROUTE_OUTER_EXTRA : OTHER_OUTER_EXTRA,
      subdiv: isRoute ? ROUTE_SUBDIV : OTHER_SUBDIV,
      segments,
      points: road.points,
    });
  }
  return entries;
}

function cellValue(terrain, r, c) {
  const v = terrain.decimetres[r]?.[c];
  if (v === null || v === undefined || !Number.isFinite(v) || v <= -900) return null;
  return v / 10;
}

function terrainColor(seedX, seedZ, baseKind) {
  const h = Math.sin(seedX * 12.9898 + seedZ * 78.233) * 43758.5453;
  const n = h - Math.floor(h);
  const h2 = Math.sin(seedX * 4.141 + seedZ * 9.271 + 2.7) * 23421.631;
  const n2 = h2 - Math.floor(h2);
  if (baseKind === 'grass') {
    const b = 0.88 + n * 0.17;
    return [b * (0.98 + n2 * 0.06), b * 1.01, b * (0.92 + n2 * 0.05)];
  }
  const b = 0.9 + n * 0.14;
  return [b * (1.01 + n2 * 0.03), b * 0.99, b * (0.95 + n2 * 0.04)];
}

export function buildTerrainAndRoads(model, getBuf, stats, addGeom) {
  const terrain = model.terrain;
  const { xmin, zmin, step, rows, cols } = terrain;
  const terrainSampler = makeTerrainSampler(terrain);
  const roads = roadEntriesForTerrain(model);

  // 道路走廊查询：按“距路缘净距”选择最近道路，可走路线优先，交叉口处稳定。
  function nearestRoad(x, z) {
    let best = null;
    let minClearanceAny = Infinity;
    let routeClearance = Infinity;
    for (const road of roads) {
      for (const seg of road.segments) {
        const hit = distanceToSegment2D(x, z, seg.a, seg.b);
        const clearance = hit.distance - road.half;
        if (clearance < minClearanceAny) minClearanceAny = clearance;
        if (road.isRoute && clearance < routeClearance) routeClearance = clearance;
        // 可走路线优先：主路走廊内保持横断面平整，支路在路口顺接到主路高度。
        const score = clearance - (road.isRoute ? 3.0 : 0);
        if (!best || score < best.score) {
          best = {
            road,
            distance: hit.distance,
            clearance,
            score,
            px: hit.x,
            pz: hit.z,
            half: road.half,
            lift: road.lift,
          };
        }
      }
    }
    if (!best) return null;
    best.minClearanceAny = minClearanceAny;
    best.routeClearance = routeClearance;
    return best;
  }
  function roadHitInfo(hit) {
    if (!hit) return null;
    const s = terrainSampler(hit.px, hit.pz);
    if (s.status !== 'ok') return null;
    return { y: s.height + hit.lift, half: hit.half, lift: hit.lift, road: hit.road };
  }

  const origY = Array.from({ length: rows }, (_, r) => Array.from({ length: cols }, (_, c) => cellValue(terrain, r, c)));

  // 原始格网双线性采样
  function baseHeightAt(x, z) {
    const fx = (x - xmin) / step;
    const fz = (z - zmin) / step;
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    if (r < 0 || c < 0 || r >= rows - 1 || c >= cols - 1) return null;
    const tx = fx - c;
    const tz = fz - r;
    const hs = [origY[r][c], origY[r][c + 1], origY[r + 1][c], origY[r + 1][c + 1]];
    if (hs.some((v) => v == null)) return null;
    return (hs[0] * (1 - tx) + hs[1] * tx) * (1 - tz) + (hs[2] * (1 - tx) + hs[3] * tx) * tz;
  }

  // 仅在道路走廊内压低并平滑过渡；走廊外严格等于原地表双线性高度。
  function renderHeightAt(x, z) {
    const base = baseHeightAt(x, z);
    if (base == null) return null;
    const hit = nearestRoad(x, z);
    if (!hit) return base;
    const info = roadHitInfo(hit);
    if (!info) return base;
    const inner = info.half + hit.road.innerExtra;
    const outer = info.half + hit.road.outerExtra;
    if (hit.distance <= inner) return info.y - CORRIDOR_DROP;
    if (hit.distance >= outer) return base;
    const target = info.y - CORRIDOR_DROP;
    return target + (base - target) * smoothstep((hit.distance - inner) / (outer - inner));
  }

  function surfaceYAt(x, z) {
    const hit = nearestRoad(x, z);
    if (hit) {
      const info = roadHitInfo(hit);
      if (info && hit.distance <= info.half + 0.02) return info.y;
    }
    return renderHeightAt(x, z);
  }

  // 统计局部修整量（仅用于核对与报告）
  let adjustedVertices = 0;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = origY[r][c];
      if (h == null) continue;
      const x = xmin + c * step;
      const z = zmin + r * step;
      const hit = nearestRoad(x, z);
      if (!hit || hit.clearance > OTHER_OUTER_EXTRA) continue;
      if (Math.abs(renderHeightAt(x, z) - h) > 0.005) adjustedVertices++;
    }
  }
  stats.terrainAdjustedVertices = adjustedVertices;

  // 粗格网顶点法线（原高场梯度）
  const gridNormals = Array.from({ length: rows }, () => Array(cols).fill(null));
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const h = origY[r][c];
      if (h == null) continue;
      const hL = c > 0 ? origY[r][c - 1] : null;
      const hR = c < cols - 1 ? origY[r][c + 1] : null;
      const hU = r > 0 ? origY[r - 1][c] : null;
      const hD = r < rows - 1 ? origY[r + 1][c] : null;
      const dx = hL != null && hR != null ? (hR - hL) / (2 * step) : hR != null ? (hR - h) / step : hL != null ? (h - hL) / step : 0;
      const dz = hU != null && hD != null ? (hD - hU) / (2 * step) : hD != null ? (hD - h) / step : hU != null ? (h - hU) / step : 0;
      const l = Math.hypot(dx, 1, dz) || 1;
      gridNormals[r][c] = { x: -dx / l, y: 1 / l, z: -dz / l };
    }
  }

  const grassBuf = getBuf('summerTerrainGrass', { castShadow: false, receiveShadow: true });
  const earthBuf = getBuf('summerTerrainEarth', { castShadow: false, receiveShadow: true });

  function pushCell(buf, p00, p10, p01, p11, kind, seedX, seedZ) {
    const col = terrainColor(seedX, seedZ, kind);
    const c00 = { ...p00, c: col };
    const c10 = { ...p10, c: col };
    const c01 = { ...p01, c: col };
    const c11 = { ...p11, c: col };
    buf.smoothTri(c00, c01, c11);
    buf.smoothTri(c00, c11, c10);
  }

  // 判断每个粗格网是否靠近道路走廊，并选择主路 4×4 或支路 2×2 局部细分。
  const cellRefined = Array.from({ length: rows - 1 }, () => Array(cols - 1).fill(0));
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (origY[r][c] == null || origY[r][c + 1] == null || origY[r + 1][c] == null || origY[r + 1][c + 1] == null) continue;
      const cx = xmin + (c + 0.5) * step;
      const cz = zmin + (r + 0.5) * step;
      const hit = nearestRoad(cx, cz);
      if (!hit) continue;
      if (hit.minClearanceAny < REFINE_MARGIN) {
        cellRefined[r][c] = hit.routeClearance < ROUTE_OUTER_EXTRA + 1.45 ? ROUTE_SUBDIV : OTHER_SUBDIV;
      }
    }
  }

  let terrainCellsAdded = 0;
  let refinedCells = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const h00 = origY[r][c];
      const h10 = origY[r][c + 1];
      const h01 = origY[r + 1][c];
      const h11 = origY[r + 1][c + 1];
      if (h00 == null || h10 == null || h01 == null || h11 == null) continue;
      const x0 = xmin + c * step;
      const x1 = x0 + step;
      const z0 = zmin + r * step;
      const z1 = z0 + step;
      if (!cellRefined[r][c]) {
        // 粗格网（远离道路走廊）
        const avg = (h00 + h10 + h01 + h11) / 4;
        const slope = (Math.abs(h00 - h11) + Math.abs(h10 - h01)) / (2 * step);
        const kind = avg < 1.6 || slope > 0.62 ? 'earth' : 'grass';
        const buf = kind === 'earth' ? earthBuf : grassBuf;
        const n00 = gridNormals[r][c];
        const n10 = gridNormals[r][c + 1];
        const n01 = gridNormals[r + 1][c];
        const n11 = gridNormals[r + 1][c + 1];
        if (!n00 || !n10 || !n01 || !n11) continue;
        pushCell(
          buf,
          { x: x0, y: h00, z: z0, nx: n00.x, ny: n00.y, nz: n00.z },
          { x: x1, y: h10, z: z0, nx: n10.x, ny: n10.y, nz: n10.z },
          { x: x0, y: h01, z: z1, nx: n01.x, ny: n01.y, nz: n01.z },
          { x: x1, y: h11, z: z1, nx: n11.x, ny: n11.y, nz: n11.z },
          kind,
          c + 0.37 * r,
          r + 0.51 * c,
        );
        terrainCellsAdded++;
        continue;
      }
      // 局部细分：主路 4×4（0.5m），支路 2×2（1m），覆盖道路范围的顶点全部落在平整区。
      refinedCells++;
      const sub = cellRefined[r][c];
      const subStep = step / sub;
      const grid = [];
      let hasMissing = false;
      for (let sz = 0; sz <= sub; sz++) {
        for (let sc = 0; sc <= sub; sc++) {
          const x = x0 + sc * subStep;
          const z = z0 + sz * subStep;
          const y = renderHeightAt(x, z);
          if (y == null) {
            hasMissing = true;
            grid.push(null);
            continue;
          }
          const eps = 0.28;
          const hL = renderHeightAt(x - eps, z) ?? y;
          const hR = renderHeightAt(x + eps, z) ?? y;
          const hU = renderHeightAt(x, z - eps) ?? y;
          const hD = renderHeightAt(x, z + eps) ?? y;
          const dx = (hR - hL) / (2 * eps);
          const dz = (hD - hU) / (2 * eps);
          const l = Math.hypot(dx, 1, dz) || 1;
          grid.push({ x, y, z, nx: -dx / l, ny: 1 / l, nz: -dz / l });
        }
      }
      if (hasMissing) {
        // 缺值格网保持缺失，不用 0 填补；退回到原始格网在有效角点内的三角形。
        const avg = (h00 + h10 + h01 + h11) / 4;
        const slope = (Math.abs(h00 - h11) + Math.abs(h10 - h01)) / (2 * step);
        const kind = avg < 1.6 || slope > 0.62 ? 'earth' : 'grass';
        const buf = kind === 'earth' ? earthBuf : grassBuf;
        const n00 = gridNormals[r][c];
        const n10 = gridNormals[r][c + 1];
        const n01 = gridNormals[r + 1][c];
        const n11 = gridNormals[r + 1][c + 1];
        if (n00 && n10 && n01 && n11) {
          pushCell(
            buf,
            { x: x0, y: h00, z: z0, nx: n00.x, ny: n00.y, nz: n00.z },
            { x: x1, y: h10, z: z0, nx: n10.x, ny: n10.y, nz: n10.z },
            { x: x0, y: h01, z: z1, nx: n01.x, ny: n01.y, nz: n01.z },
            { x: x1, y: h11, z: z1, nx: n11.x, ny: n11.y, nz: n11.z },
            kind,
            c + 0.37 * r,
            r + 0.51 * c,
          );
          terrainCellsAdded++;
        }
        continue;
      }
      const at = (sc, sz) => grid[sz * (sub + 1) + sc];
      for (let sz = 0; sz < sub; sz++) {
        for (let sc = 0; sc < sub; sc++) {
          const p00 = at(sc, sz);
          const p10 = at(sc + 1, sz);
          const p01 = at(sc, sz + 1);
          const p11 = at(sc + 1, sz + 1);
          const avg = (p00.y + p10.y + p01.y + p11.y) / 4;
          const slope = (Math.abs(p00.y - p11.y) + Math.abs(p10.y - p01.y)) / (2 * subStep);
          const kind = avg < 1.6 || slope > 0.62 ? 'earth' : 'grass';
          const buf = kind === 'earth' ? earthBuf : grassBuf;
          pushCell(buf, p00, p10, p01, p11, kind, c + sc * 0.137 + r * 0.37, r + sz * 0.193 + c * 0.51);
          terrainCellsAdded++;
        }
      }
    }
  }
  stats.terrainCells = terrainCellsAdded;
  stats.terrainRefinedCells = refinedCells;

  // 地表外缘/缺值边界裙边：避免陆地边缘像薄纸悬空（位置仍按有效原格网）
  const cellValid = (r, c) => r >= 0 && c >= 0 && r < rows - 1 && c < cols - 1 && origY[r][c] != null && origY[r][c + 1] != null && origY[r + 1][c] != null && origY[r + 1][c + 1] != null;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      if (!cellValid(r, c)) continue;
      const x0 = xmin + c * step;
      const x1 = x0 + step;
      const z0 = zmin + r * step;
      const z1 = z0 + step;
      const h00 = origY[r][c];
      const h10 = origY[r][c + 1];
      const h01 = origY[r + 1][c];
      const h11 = origY[r + 1][c + 1];
      const addSkirt = (pA, pB, outX, outZ) => {
        const depth = Math.max(1.2, Math.min(4.0, Math.min(pA.y, pB.y) + 1.2));
        const bottomA = { x: pA.x, y: pA.y - depth, z: pA.z };
        const bottomB = { x: pB.x, y: pB.y - depth, z: pB.z };
        const shade = pA.y < 4 ? [1.12, 1.08, 1.02] : [0.82, 0.84, 0.84];
        const a = { ...pA, c: shade };
        const b = { ...pB, c: shade };
        const c2 = { ...bottomB, c: [0.72, 0.76, 0.78] };
        const d2 = { ...bottomA, c: [0.72, 0.76, 0.78] };
        earthBuf.quad(a, b, c2, d2, null, { x: outX, y: 0.15, z: outZ });
      };
      if (!cellValid(r - 1, c)) addSkirt({ x: x0, y: h00, z: z0 }, { x: x1, y: h10, z: z0 }, 0, -1);
      if (!cellValid(r + 1, c)) addSkirt({ x: x1, y: h11, z: z1 }, { x: x0, y: h01, z: z1 }, 0, 1);
      if (!cellValid(r, c - 1)) addSkirt({ x: x0, y: h01, z: z1 }, { x: x0, y: h00, z: z0 }, -1, 0);
      if (!cellValid(r, c + 1)) addSkirt({ x: x1, y: h10, z: z0 }, { x: x1, y: h11, z: z1 }, 1, 0);
    }
  }

  // --- 道路面：横断面三纵条并统一采样同一世界路面场，重叠路段不再互相穿插 ---
  const roadBias = (road) => (road.role === 'walkable-route-way' ? 0.006 : 0.002);
  const roadMeshY = (x, z, road, fallbackY) => {
    const hit = nearestRoad(x, z);
    const info = hit ? roadHitInfo(hit) : null;
    if (info) return info.y + roadBias(road);
    const s = terrainSampler(x, z);
    return s.status === 'ok' ? s.height + road.lift + roadBias(road) : fallbackY;
  };
  for (const road of roads) {
    const sub = subdivideLine(road.points, 1.5);
    const valid = [];
    for (const p of sub) {
      const s = terrainSampler(p.x, p.z);
      if (s.status === 'ok') valid.push({ x: p.x, z: p.z, y: s.height + road.lift });
      else valid.push(null);
    }
    const buf = getBuf('summerAsphalt', { castShadow: false, receiveShadow: true });
    const rand = mulberry32(hashText(`road:${road.id}`));
    for (let i = 0; i < valid.length - 1; i++) {
      const a = valid[i];
      const b = valid[i + 1];
      if (!a || !b) continue;
      const prev = valid[Math.max(0, i - 1)] ?? a;
      const next = valid[Math.min(valid.length - 1, i + 2)] ?? b;
      const tangent = (pPrev, pNext) => {
        let tx = pNext.x - pPrev.x;
        let tz = pNext.z - pPrev.z;
        const tl = Math.hypot(tx, tz) || 1;
        tx /= tl;
        tz /= tl;
        return { tx, tz, nx: tz, nz: -tx };
      };
      const ta = tangent(prev, valid[i + 1] ?? b);
      const tb = tangent(a, next);
      const half = road.half;
      const colorA = [0.94 + rand() * 0.06, 0.95 + rand() * 0.05, 0.96 + rand() * 0.05];
      const colorB = [0.94 + rand() * 0.06, 0.95 + rand() * 0.05, 0.96 + rand() * 0.05];
      const crossA = [
        { x: a.x + ta.nx * half, z: a.z + ta.nz * half },
        { x: a.x, z: a.z },
        { x: a.x - ta.nx * half, z: a.z - ta.nz * half },
      ].map((p) => ({ ...p, y: roadMeshY(p.x, p.z, road, a.y), c: colorA }));
      const crossB = [
        { x: b.x + tb.nx * half, z: b.z + tb.nz * half },
        { x: b.x, z: b.z },
        { x: b.x - tb.nx * half, z: b.z - tb.nz * half },
      ].map((p) => ({ ...p, y: roadMeshY(p.x, p.z, road, b.y), c: colorB }));
      const upHint = { x: 0, y: 1, z: 0 };
      buf.quad(crossA[0], crossB[0], crossB[1], crossA[1], null, upHint);
      buf.quad(crossA[1], crossB[1], crossB[2], crossA[2], null, upHint);
    }
  }

  // --- 可走路线标线、边沟、路缘石与盖板 ---
  const prof = model.route.profile.filter((p) => p.y != null);
  const routeRoad = roads.find((r) => r.role === 'walkable-route-way');
  const routeLift = routeRoad?.lift ?? 0.045;
  const sampleProfile = (m) => {
    if (!prof.length) return null;
    if (m <= prof[0].m) return prof[0];
    if (m >= prof[prof.length - 1].m) return prof[prof.length - 1];
    let lo = 0;
    let hi = prof.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (prof[mid].m <= m) lo = mid;
      else hi = mid;
    }
    const a = prof[lo];
    const b = prof[hi];
    const t = b.m > a.m ? (m - a.m) / (b.m - a.m) : 0;
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, y: a.y + (b.y - a.y) * t, m };
  };
  const profileNormal = (idx) => {
    const p = prof[idx];
    const prev = prof[Math.max(0, idx - 1)];
    const next = prof[Math.min(prof.length - 1, idx + 1)];
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    return { nx: tz, nz: -tx };
  };
  if (prof.length >= 2) {
    for (const side of [-1, 1]) {
      // 连续白边线：位于沥青面内、边沟内侧，直接使用路线剖面高程。
      const edgePts = prof.map((p, idx) => {
        const n = profileNormal(idx);
        return {
          x: p.x + n.nx * side * 2.16,
          z: p.z + n.nz * side * 2.16,
          y: p.y + routeLift + 0.02,
        };
      });
      const edge = ribbonGeometry(edgePts, 0.09, (p) => p.y);
      if (edge) addGeom('summerRoadLine', edge, { castShadow: false, receiveShadow: false });
    }
    const dashPositions = [];
    for (let i = 0; i + 2 < prof.length; i += 6) {
      const a = prof[i];
      const b = prof[i + 2];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.4) continue;
      const nx = (dz / len) * 0.07;
      const nz = (-dx / len) * 0.07;
      const yA = a.y + routeLift + 0.026;
      const yB = b.y + routeLift + 0.026;
      dashPositions.push({
        l0: { x: a.x + nx, y: yA, z: a.z + nz },
        r0: { x: a.x - nx, y: yA, z: a.z - nz },
        l1: { x: b.x + nx, y: yB, z: b.z + nz },
        r1: { x: b.x - nx, y: yB, z: b.z - nz },
      });
    }
    if (dashPositions.length) {
      const buf = getBuf('summerRoadLine', { castShadow: false, receiveShadow: false });
      for (const d of dashPositions) buf.quad(d.l0, d.l1, d.r1, d.r0, null, { x: 0, y: 1, z: 0 });
    }

    const wallSegments = [];
    for (const wall of model.entities.filter((e) => e.type === 'wall')) {
      const wpts = wall.geometry.points;
      for (let i = 0; i < wpts.length - 1; i++) wallSegments.push([wpts[i], wpts[i + 1]]);
    }
    const nearWall = (x, z) => {
      for (const [a, b] of wallSegments) {
        if (distanceToSegment2D(x, z, a, b).distance < 0.42) return true;
      }
      return false;
    };

    // 边沟：沿路线两侧的混凝土沟体与深色排水槽
    const gutterBuf = getBuf('summerConcrete', { castShadow: false, receiveShadow: true });
    const grooveBuf = getBuf('summerConcreteDark', { castShadow: false, receiveShadow: true });
    for (const side of [-1, 1]) {
      const centerPts = prof.map((p, idx) => {
        const n = profileNormal(idx);
        return {
          x: p.x + n.nx * side * 2.46,
          z: p.z + n.nz * side * 2.46,
          y: p.y + routeLift + 0.016,
        };
      });
      const gutter = ribbonGeometry(centerPts, 0.34, (p) => p.y);
      if (gutter) addGeom('summerConcrete', gutter, { castShadow: false, receiveShadow: true });
      const groovePts = centerPts.map((p) => ({ ...p, y: p.y + 0.004 }));
      const groove = ribbonGeometry(groovePts, 0.045, (p) => p.y);
      if (groove) addGeom('summerConcreteDark', groove, { castShadow: false, receiveShadow: true });
    }
    // 排水沟盖板
    for (let m = 6; m < model.route.length - 4; m += 9) {
      const p = sampleProfile(m);
      if (!p) continue;
      const prev = sampleProfile(Math.max(0, m - 0.5));
      const next = sampleProfile(Math.min(model.route.length, m + 0.5));
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = tz / tl;
      const nz = -tx / tl;
      for (const side of [-1, 1]) {
        const x = p.x + nx * side * 2.46;
        const z = p.z + nz * side * 2.46;
        const y = p.y + routeLift + 0.034;
        grooveBuf.box(x, y, z, 0.37, 0.024, 0.62, {
          ry: Math.atan2(tx, tz),
          color: [0.78, 0.8, 0.81],
        });
      }
    }
    // 路缘石：无挡墙路段逐块布置
    const curbBuf = getBuf('summerConcrete', { castShadow: true, receiveShadow: true });
    const stepLen = 1.0;
    for (let m = 0; m < model.route.length - 0.2; m += stepLen) {
      const a = sampleProfile(m);
      const b = sampleProfile(Math.min(model.route.length, m + stepLen));
      if (!a || !b) continue;
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const horiz = Math.hypot(dx, dz);
      if (horiz < 0.25) continue;
      const tx = dx / horiz;
      const tz = dz / horiz;
      const nx = tz;
      const nz = -tx;
      const mid = { x: (a.x + b.x) * 0.5, z: (a.z + b.z) * 0.5, y: (a.y + b.y) * 0.5 };
      const slope = Math.atan2(b.y - a.y, horiz);
      for (const side of [-1, 1]) {
        const cx = mid.x + nx * side * 2.69;
        const cz = mid.z + nz * side * 2.69;
        if (nearWall(cx, cz)) continue;
        const rand = mulberry32(hashText(`curb:${side}:${Math.round(m * 10)}`));
        const tint = 0.93 + rand() * 0.08;
        // 路缘石向下延伸到路肩修整面以下，避免路缘悬空。
        curbBuf.box(cx, mid.y + routeLift - 0.005, cz, 0.13, 0.22, horiz + 0.015, {
          ry: Math.atan2(tx, tz),
          rx: -slope,
          color: [tint, tint, tint * 0.99],
        });
      }
    }
    void gutterBuf;
  }

  return {
    terrainSampler,
    roads,
    nearestRoad,
    roadYAtNearest: roadHitInfo,
    renderHeightAt,
    surfaceYAt,
    sampleProfile,
    routeLift,
  };
}
