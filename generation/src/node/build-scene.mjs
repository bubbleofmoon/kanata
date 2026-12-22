// 共用场景生成：由米制基础模型生成地形、道路、建筑与立面、轨道、海岸、标记的几何对象与说明。
import { createHash } from 'node:crypto';
import {
  MeshParts,
  clipPartsByPlane,
  nearestOnPolyline,
  partsGeometryHash,
  pointInPolygon,
  polylineDistances,
  raycastTriangles,
  samplePolyline,
  signedArea2D,
  triangulatePolygon,
} from './geom.mjs';
import { clamp, mix, rngFrom, round, sha256, smoothstep } from './util.mjs';
import { sampleGround } from './map-common.mjs';
import { buildBuilding } from './facade.mjs';
import { createPlaneTerrain } from './terrain.mjs';

function computeBounds(parts) {
  const min = [Infinity, Infinity, Infinity];
  const max = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    for (let i = 0; i < p.positions.length; i += 3) {
      for (let k = 0; k < 3; k++) {
        const v = p.positions[i + k];
        if (v < min[k]) min[k] = v;
        if (v > max[k]) max[k] = v;
      }
    }
  }
  return { min: min.map((v) => round(v, 4)), max: max.map((v) => round(v, 4)) };
}

function computeRoadElevationAt(model, route, road, x, z, mHint = null) {
  if (route) {
    const near = nearestOnPolyline(x, z, route.points, route.distances);
    const threshold = Math.max(route.width, road.width) / 2 + 1.5;
    if (near.distance <= threshold) return route.at(near.m).y;
  }
  const s = sampleGround(model.terrain, x, z);
  return Number.isFinite(s.h) ? s.h : 0;
}

// 沿折线生成等宽水平横断面带的三角面；yAt(x,z) 为每个顶点的路面高程，lift 为额外抬高。
function ribbonGeometry(parts, material, category, points, width, yAt, lift = 0, { lateralOffset = 0, skip = null } = {}) {
  if (points.length < 2) return 0;
  const normals = [];
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const prev = i > 0 ? points[i - 1] : null;
    const next = i < points.length - 1 ? points[i + 1] : null;
    const dirPrev = prev ? [p[0] - prev[0], p[1] - prev[1]] : null;
    const dirNext = next ? [next[0] - p[0], next[1] - p[1]] : null;
    const norm = (d) => {
      const L = Math.hypot(d[0], d[1]) || 1;
      return [d[0] / L, d[1] / L];
    };
    const d1 = dirPrev ? norm(dirPrev) : null;
    const d2 = dirNext ? norm(dirNext) : null;
    let tx, tz;
    if (d1 && d2) {
      const ax = d1[0] + d2[0],
        az = d1[1] + d2[1];
      const L = Math.hypot(ax, az) || 1;
      tx = ax / L;
      tz = az / L;
    } else {
      const d = d1 || d2;
      tx = d[0];
      tz = d[1];
    }
    const nx = -tz,
      nz = tx;
    let miter = 1;
    if (d1 && d2) {
      const dot = nx * -d1[1] + nz * d1[0];
      miter = clamp(1 / Math.max(0.35, dot), 0.5, 2.0);
    }
    normals.push({ nx: nx * miter, nz: nz * miter });
  }
  const makeVertex = (i, lateral) => {
    const p = points[i];
    const n = normals[i];
    const x = p[0] + n.nx * lateral;
    const z = p[1] + n.nz * lateral;
    const y = (typeof yAt === 'function' ? yAt(p[0], p[1], i, p[2]) : p[2]) + lift;
    return [x, y, z];
  };
  let quads = 0;
  for (let i = 1; i < points.length; i++) {
    const m0 = points[i - 1][3];
    const m1 = points[i][3];
    if (skip && skip((m0 ?? 0), (m1 ?? 0), i)) continue;
    const off0 = lateralOffset - width / 2;
    const offM = lateralOffset;
    const off1 = lateralOffset + width / 2;
    // 每段加中心线顶点，保证竖直射线在中心线上精确落在路线剖面上，不受斜接四边形非共面影响。
    const Lp = makeVertex(i - 1, off0),
      Mp = makeVertex(i - 1, offM),
      Rp = makeVertex(i - 1, off1);
    const Lc = makeVertex(i, off0),
      Mc = makeVertex(i, offM),
      Rc = makeVertex(i, off1);
    const positions = [...Lp, ...Mp, ...Rp, ...Lc, ...Mc, ...Rc];
    const nrm = [0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0];
    const uvs = [];
    for (const v of [Lp, Mp, Rp, Lc, Mc, Rc]) uvs.push(v[0] * 0.5 + v[2] * 0.13, v[1] * 0.5 + v[2] * 0.07);
    const idx = [0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4];
    parts.addIndexedMesh(material, category, positions, nrm, uvs, idx);
    quads++;
  }
  return quads;
}

function buildTerrainObject(model, route) {
  const terrain = model.terrain;
  const { cols, rows, step, xmin, zmin } = terrain;
  const baseHeights = terrain.heights.map((r) => r.slice());
  const graded = baseHeights.map((r) => r.slice());
  let gradedCount = 0;
  let maxDelta = 0;
  const gradeAtVertex = (raw, x, z) => {
    let y = raw;
    // 先按普通道路整平路基，再按主路线剖面整平（主路线优先）。
    if (route) {
      for (const road of [...model.roads].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))) {
        const near = nearestOnPolyline(x, z, road.points, road.distances);
        const half = road.width / 2;
        if (near.distance > half + 3.5) continue;
        const roadY = computeRoadElevationAt(model, route, road, near.x, near.z);
        const target = roadY - 0.05;
        const w = 1 - smoothstep(near.distance, half + 0.8, half + 3.5);
        y = mix(y, target, w);
      }
      const nearR = nearestOnPolyline(x, z, route.points, route.distances);
      const half = route.width / 2;
      if (nearR.distance <= half + 4.0) {
        const target = route.at(nearR.m).y - 0.045;
        const w = 1 - smoothstep(nearR.distance, half + 0.8, half + 4.0);
        y = mix(y, target, w);
      }
    }
    return y;
  };
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      const x = xmin + i * step;
      const z = zmin + j * step;
      const y = gradeAtVertex(baseHeights[j][i], x, z);
      const delta = Math.abs(y - baseHeights[j][i]);
      if (delta > 1e-6) gradedCount++;
      if (delta > maxDelta) maxDelta = delta;
      graded[j][i] = y;
    }
  }
  // 顶点法线：由高程差分计算。
  const normals = [];
  for (let j = 0; j < rows; j++) {
    const row = [];
    for (let i = 0; i < cols; i++) {
      const hl = graded[j][Math.max(0, i - 1)];
      const hr = graded[j][Math.min(cols - 1, i + 1)];
      const hd = graded[Math.max(0, j - 1)][i];
      const hu = graded[Math.min(rows - 1, j + 1)][i];
      const nx = (hl - hr) / (2 * step);
      const nz = (hd - hu) / (2 * step);
      const len = Math.hypot(nx, 1, nz) || 1;
      row.push([nx / len, 1 / len, nz / len]);
    }
    normals.push(row);
  }
  const parts = new MeshParts();
  const positions = [],
    nrm = [],
    uvs = [],
    idx = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      positions.push(xmin + i * step, graded[j][i], zmin + j * step);
      nrm.push(...normals[j][i]);
      uvs.push((xmin + i * step) * 0.12, (zmin + j * step) * 0.12);
    }
  }
  for (let j = 0; j < rows - 1; j++) {
    for (let i = 0; i < cols - 1; i++) {
      const a = j * cols + i,
        b = j * cols + i + 1,
        c = (j + 1) * cols + i,
        d = (j + 1) * cols + i + 1;
      // 水平投影 (x,z) 下 (a,c,b) 与 (b,c,d) 朝上。
      idx.push(a, c, b, b, c, d);
    }
  }
  parts.addIndexedMesh('terrain', 'terrain', positions, nrm, uvs, idx);
  const rawHash = createHash('sha256');
  for (const r of terrain.rawDecimetres || [])
    rawHash.update(Buffer.from(Int16Array.from(r.map((v) => (v == null ? -32768 : v))).buffer));
  const extras = {
    id: 'layer:terrain',
    layer: 'terrain',
    kind: 'terrain',
    grid: { xmin, zmin, step, cols, rows },
    source: model.terrain.source,
    missingCount: terrain.missingCount,
    fill: terrain.fill,
    rawDecimetresSha256: rawHash.digest('hex'),
    grading: {
      rule: 'road/route corridor cross-section graded toward route profile and road bed; outside corridor untouched',
      affectedVertices: gradedCount,
      maxDeltaMetres: round(maxDelta, 4),
      routeCorridorRule: 'inner=halfWidth+0.8m target=routeY-0.045m; outer=halfWidth+4.0m blend to filled terrain',
    },
    filledMissingCells: terrain.missingCount,
  };
  return {
    id: 'layer:terrain',
    seedKey: 'terrain',
    kind: 'terrain',
    layer: 'terrain',
    parts: parts.parts(),
    extras,
  };
}

function buildRoadObject(model, route, road) {
  const parts = new MeshParts();
  const yAt = (x, z) => computeRoadElevationAt(model, route, road, x, z);
  const pts = road.points.map((p, i) => [p[0], p[1], 0, road.distances[i]]);
  const isRouteCarriageway = route && route.followsRoadFeatureId === road.id;
  let minRouteDist = Infinity;
  let overlapCount = 0;
  if (route) {
    for (let i = 0; i <= 40; i++) {
      const s = road.length * (i / 40);
      let k = 1;
      while (k < road.points.length - 1 && s > road.distances[k]) k++;
      const a = road.points[k - 1],
        b = road.points[k];
      const t = (s - road.distances[k - 1]) / (road.distances[k] - road.distances[k - 1] || 1);
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      const near = nearestOnPolyline(x, z, route.points, route.distances);
      if (near.distance < minRouteDist) minRouteDist = near.distance;
      if (near.distance <= 0.3) overlapCount++;
    }
  }
  const sameAsRoute = route && overlapCount / 41 > 0.7;
  if (route && !isRouteCarriageway && !sameAsRoute && minRouteDist <= route.width / 2 + road.width / 2 + 1.0) {
    // 非主路线道路进入主路线车行道范围时裁掉重叠段，止于主路边缘并略压在主路面之下。
    const step = 0.5;
    const samples = [];
    for (let s = 0; s <= road.length + 1e-9; s += step) {
      const ss = Math.min(s, road.length);
      let k = 1;
      while (k < road.points.length - 1 && ss > road.distances[k]) k++;
      const a = road.points[k - 1],
        b = road.points[k];
      const t = (ss - road.distances[k - 1]) / (road.distances[k] - road.distances[k - 1] || 1);
      const x = a[0] + (b[0] - a[0]) * t,
        z = a[1] + (b[1] - a[1]) * t;
      const near = nearestOnPolyline(x, z, route.points, route.distances);
      samples.push({ x, z, outside: near.distance > route.width / 2 - 0.05 });
    }
    let run = [];
    const flush = () => {
      if (run.length >= 2) {
        const dist = [0];
        for (let i = 1; i < run.length; i++)
          dist.push(dist[i - 1] + Math.hypot(run[i].x - run[i - 1].x, run[i].z - run[i - 1].z));
        if (dist.at(-1) > 0.15) {
          const subPts = run.map((p, i) => [p.x, p.z, 0, dist[i]]);
          ribbonGeometry(parts, 'roadAsphalt', 'roadAsphalt', subPts, road.width, yAt, 0.006);
        }
      }
      run = [];
    };
    for (const s of samples) {
      if (s.outside) run.push(s);
      else flush();
    }
    flush();
  } else {
    ribbonGeometry(parts, 'roadAsphalt', 'roadAsphalt', pts, road.width, yAt, 0.006);
  }
  return {
    id: `road:${road.sourceId}`,
    seedKey: `road:${road.sourceId}`,
    kind: 'road',
    layer: 'road',
    sourceId: road.sourceId,
    parts: parts.parts(),
    extras: {
      id: `road:${road.sourceId}`,
      layer: 'road',
      kind: 'road',
      sourceId: road.sourceId,
      roadKind: road.kind,
      widthMetres: road.width,
      lengthMetres: round(road.length, 4),
    },
  };
}

function buildRouteObject(model, route) {
  const parts = new MeshParts();
  const pts = route.points.map((p, i) => [p[0], p[1], 0, route.distances[i]]);
  const yAt = (x, z, i) => route.points3d[i][1];
  ribbonGeometry(parts, 'roadRoute', 'roadRoute', pts, route.width, yAt, 0.01);
  // 路肩：按 0.5 米里程采样，按支路开口在对应侧留缺口。
  const routeObj = route;
  const stepM = 0.5;
  const shoulderWidth = 0.45;
  const half = route.width / 2;
  const openings = model.openings || [];
  for (const side of [1, -1]) {
    const isOpenAt = (m) =>
      openings.some((o) => {
        const rightSide = side > 0 ? 'right' : 'left';
        if (o.side !== rightSide) return false;
        return m >= o.mStart - 0.25 && m <= o.mEnd + 0.25;
      });
    const sampleAt = (m) => {
      const p = routeObj.at(m);
      const right = [-p.tangent[1], p.tangent[0]];
      const off = side * (half + shoulderWidth / 2);
      const x = p.x + right[0] * off;
      const z = p.z + right[1] * off;
      return [x, p.y - 0.015, z];
    };
    const total = route.length;
    for (let m = 0; m < total - 1e-9; m += stepM) {
      const m2 = Math.min(total, m + stepM);
      if (isOpenAt((m + m2) / 2)) continue;
      const a = sampleAt(m);
      const b = sampleAt(m2);
      const right0 = [-routeObj.at(m).tangent[1], routeObj.at(m).tangent[0]];
      const right1 = [-routeObj.at(m2).tangent[1], routeObj.at(m2).tangent[0]];
      const inner0 = [a[0] - right0[0] * side * shoulderWidth / 2 * 0, 0, 0];
      // 内外缘同一高度，横向水平。
      const offsA = side > 0 ? half : half + shoulderWidth;
      const offsB = side > 0 ? half + shoulderWidth : half;
      const pA = routeObj.at(m);
      const pB = routeObj.at(m2);
      const va = [pA.x + right0[0] * side * (offsA === half ? half : half) + right0[0] * side * shoulderWidth / 2, pA.y - 0.015, pA.z + right0[1] * side * (half + shoulderWidth / 2)];
      // 简化且精确地生成横断面内缘/外缘：
      const innerA = [pA.x + right0[0] * side * half, pA.y - 0.015, pA.z + right0[1] * side * half];
      const outerA = [pA.x + right0[0] * side * (half + shoulderWidth), pA.y - 0.015, pA.z + right0[1] * side * (half + shoulderWidth)];
      const innerB = [pB.x + right1[0] * side * half, pB.y - 0.015, pB.z + right1[1] * side * half];
      const outerB = [pB.x + right1[0] * side * (half + shoulderWidth), pB.y - 0.015, pB.z + right1[1] * side * (half + shoulderWidth)];
      parts.addQuad('roadShoulder', 'roadShoulder', innerA, outerA, outerB, innerB, [0, 1, 0]);
    }
  }
  return {
    id: `route:${route.id}`,
    seedKey: `route:${route.id}`,
    kind: 'route',
    layer: 'road',
    sourceId: route.sourceId,
    parts: parts.parts(),
    extras: {
      id: `route:${route.id}`,
      layer: 'road',
      kind: 'route',
      routeId: route.id,
      sourceId: route.sourceId,
      lengthMetres: round(route.length, 6),
      widthMetres: route.width,
      surfaceLiftMetres: 0.01,
      walkable: route.walkable,
      calibrated: route.calibrated,
    },
  };
}

function buildRailObject(model, rail) {
  const parts = new MeshParts();
  const pts = rail.points.map((p, i) => [p[0], p[1], 0, 0]);
  const yAt = (x, z) => {
    const s = sampleGround(model.terrain, x, z);
    return Number.isFinite(s.h) ? s.h : 0;
  };
  ribbonGeometry(parts, 'railBed', 'railBed', pts, 2.9, yAt, 0.018);
  for (const off of [-0.52, 0.52]) {
    ribbonGeometry(parts, 'rail', 'rail', pts, 0.13, yAt, 0.07, { lateralOffset: off });
  }
  return {
    id: `rail:${rail.sourceId}`,
    seedKey: `rail:${rail.sourceId}`,
    kind: 'rail',
    layer: 'rail',
    sourceId: rail.sourceId,
    parts: parts.parts(),
    extras: {
      id: `rail:${rail.sourceId}`,
      layer: 'rail',
      kind: 'rail',
      sourceId: rail.sourceId,
      widthMetres: 2.9,
      railGaugeMetres: 1.04,
      elevationSource: 'terrain-derived (simplified track bed)',
    },
  };
}

function buildCoastObjects(model, coast) {
  const objects = [];
  const parts = new MeshParts();
  const pts = coast.points.map((p) => [p[0], p[1], 0, 0]);
  const yAt = (x, z) => {
    const s = sampleGround(model.terrain, x, z);
    return Number.isFinite(s.h) ? s.h : -0.22;
  };
  ribbonGeometry(parts, 'coast', 'coast', pts, 2.5, yAt, 0.02);
  objects.push({
    id: `coast:${coast.sourceId}`,
    seedKey: `coast:${coast.sourceId}`,
    kind: 'coast',
    layer: 'coast',
    sourceId: coast.sourceId,
    parts: parts.parts(),
    extras: { id: `coast:${coast.sourceId}`, layer: 'coast', kind: 'coast', sourceId: coast.sourceId },
  });
  // 海面：由海岸线派生（仅在存在海岸证据时生成）。
  const sorted = coast.points.slice().sort((a, b) => a[0] - b[0]);
  const xs = sorted.map((p) => p[0]);
  const farZ = model.terrain.extent.zmax + 120;
  const poly = [...sorted.map((p) => [p[0], p[1]]), [Math.max(...xs) + 150, farZ], [Math.min(...xs) - 150, farZ]];
  const tris = triangulatePolygon(poly);
  const seaParts = new MeshParts();
  for (const [i, j, k] of tris) {
    seaParts.addTri(
      'sea',
      'sea',
      [poly[i][0], -0.22, poly[i][1]],
      [poly[j][0], -0.22, poly[j][1]],
      [poly[k][0], -0.22, poly[k][1]],
      [0, 1, 0]
    );
  }
  objects.push({
    id: `sea:${coast.sourceId}`,
    seedKey: `sea:${coast.sourceId}`,
    kind: 'sea',
    layer: 'coast',
    sourceId: coast.sourceId,
    parts: seaParts.parts(),
    extras: {
      id: `sea:${coast.sourceId}`,
      layer: 'coast',
      kind: 'sea',
      derivedFromCoast: coast.sourceId,
      elevationMetres: -0.22,
      elevationSource: 'estimated sea level matching snapshot shoreline',
    },
  });
  return objects;
}

function buildMarkerObject(marker) {
  const parts = new MeshParts();
  const [x, y, z] = marker.expectedPosition;
  const size = 0.18;
  const matMap = {
    origin: 'markerOrigin',
    'east-1m': 'markerEast',
    'south-1m': 'markerSouth',
    'known-elevation': 'markerElevation',
  };
  const material = matMap[marker.role] || 'markerOrigin';
  parts.addBoxAxisAligned(material, material, [x, y, z], size, size, size);
  return {
    id: `marker:${marker.role}`,
    seedKey: `marker:${marker.role}`,
    kind: 'marker',
    layer: 'marker',
    sourceId: marker.id,
    parts: parts.parts(),
    extras: {
      id: `marker:${marker.role}`,
      layer: 'marker',
      kind: 'marker',
      markerId: marker.id,
      role: marker.role,
      expectedPosition: marker.expectedPosition,
      toleranceMetres: marker.toleranceMetres,
      note: marker.note,
      source: marker.source,
    },
  };
}

export function buildGeometryModel(model, options = {}) {
  const { masterSeed = 20261220, corrections = [], includeMarkers = true } = options;
  const route = model.routes?.[0]?.route || null;
  const objects = [];
  if (model.terrain) objects.push(buildTerrainObject(model, route));
  for (const road of model.roads) objects.push(buildRoadObject(model, route, road));
  for (const wrapper of model.routes || []) objects.push(buildRouteObject(model, wrapper.route));
  for (const rail of model.rails || []) objects.push(buildRailObject(model, rail));
  for (const coast of model.coasts || []) objects.push(...buildCoastObjects(model, coast));
  if (includeMarkers) for (const marker of model.markers || []) objects.push(buildMarkerObject(marker));

  const buildingReports = [];
  const buildingIds = new Set();
  const edgeIdsByBuilding = new Map();
  const moduleIds = new Set();
  const appliedCorrections = [];
  for (const building of model.buildings) {
    buildingIds.add(building.id);
    const built = buildBuilding(building, model, { masterSeed, corrections });
    objects.push(built.shellObject, ...built.moduleObjects);
    buildingReports.push(built.report);
    edgeIdsByBuilding.set(building.id, new Set(built.edgeIds));
    for (const p of built.modulePlans) moduleIds.add(p.moduleId);
    for (const c of corrections) {
      const t = c.target || {};
      if (t.buildingId === building.id && built.appliedModuleIds.includes(t.moduleId)) {
        appliedCorrections.push({
          correctionId: c.id,
          target: t,
          applied: true,
          record: c,
        });
      }
    }
  }
  const appliedIds = new Set(appliedCorrections.map((c) => c.correctionId));
  const invalidCorrections = [];
  for (const c of corrections) {
    if (appliedIds.has(c.id)) continue;
    const t = c.target || {};
    let reason = 'unknown_target';
    let message = '校正目标未找到';
    if (!t.buildingId || !buildingIds.has(t.buildingId)) {
      reason = 'building_missing';
      message = `目标建筑 ${t.buildingId || '(缺失)'} 不存在，未迁移到邻栋`;
    } else if (!t.edgeId || !edgeIdsByBuilding.get(t.buildingId)?.has(t.edgeId)) {
      const edgeIndex = String(t.edgeId || '').match(/^e(\d+)/)?.[1];
      const sameIndexExists =
        edgeIndex != null &&
        buildingReports
          .find((r) => r.buildingId === t.buildingId)
          ?.facadeEdges?.some((fe) => fe.edgeIndex === Number(edgeIndex));
      reason = sameIndexExists ? 'wall_segment_changed' : 'edge_missing';
      message = sameIndexExists
        ? `目标墙段 ${t.edgeId} 的端点已变化（可能被拆分），校正判为失效`
        : `目标墙段 ${t.edgeId} 不存在，未迁移到邻栋`;
    } else if (!moduleIds.has(t.moduleId)) {
      reason = 'module_missing';
      message = `目标部位 ${t.moduleId} 在当前规则/种子下不存在，校正未应用`;
    }
    invalidCorrections.push({
      correctionId: c.id,
      target: t,
      applied: false,
      reason,
      message,
      originalReason: c.reason || null,
    });
  }

  // 统一按稳定 ID 排序并计算几何摘要，避免输入顺序影响输出。
  objects.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  for (const obj of objects) {
    obj.geometryHash = partsGeometryHash(obj.parts);
    obj.bounds = computeBounds(obj.parts);
    obj.triangles = obj.parts.reduce((s, p) => s + p.indices.length / 3, 0);
    obj.vertices = obj.parts.reduce((s, p) => s + p.positions.length / 3, 0);
    obj.extras.geometryHash = obj.geometryHash;
    obj.extras.vertices = obj.vertices;
    obj.extras.triangles = obj.triangles;
  }
  // 建筑风险汇总。
  const shortBuildingIds = buildingReports.filter((r) => r.shortEdgeIndices.length).map((r) => r.buildingId);
  const concaveBuildingIds = buildingReports.filter((r) => r.concave).map((r) => r.buildingId);
  const fanUnsafeIds = buildingReports.filter((r) => r.fanUnsafe).map((r) => r.buildingId);
  const overlaps = (a, b) => a.filter((x) => b.includes(x));
  const buildingRisks = {
    buildingCount: buildingReports.length,
    totalEdges: buildingReports.reduce((s, r) => s + r.edges, 0),
    shortEdgesBelow1m: buildingReports.reduce((s, r) => s + r.shortEdgeIndices.length, 0),
    shortEdgeBuildings: shortBuildingIds.length,
    shortBuildingIds,
    concaveBuildings: concaveBuildingIds.length,
    concaveBuildingIds,
    fanUnsafeBuildings: fanUnsafeIds.length,
    fanUnsafeBuildingIds: fanUnsafeIds,
    overlaps: {
      shortAndConcave: overlaps(shortBuildingIds, concaveBuildingIds),
      shortAndFanUnsafe: overlaps(shortBuildingIds, fanUnsafeIds),
      concaveAndFanUnsafe: overlaps(concaveBuildingIds, fanUnsafeIds),
      allThree: buildingReports
        .filter((r) => r.shortEdgeIndices.length && r.concave && r.fanUnsafe)
        .map((r) => r.buildingId),
    },
    roofOutsideTriangles: buildingReports.reduce((s, r) => s + r.roofOutsideTriangles, 0),
  };
  const facadeSummary = {
    windows: buildingReports.reduce((s, r) => s + r.counts.windows, 0),
    entrances: buildingReports.reduce((s, r) => s + r.counts.entrances, 0),
    balconies: buildingReports.reduce((s, r) => s + r.counts.balconies, 0),
    buildingsWithEntrance: buildingReports.filter((r) => r.entranceEdgeId).length,
    entranceFallbacks: buildingReports.filter((r) => r.entranceFallback).map((r) => ({ buildingId: r.buildingId, reason: r.entranceFallback })),
    edgeFallbacks: buildingReports.flatMap((r) => r.fallbackReasons.map((x) => `${r.buildingId}:${x}`)),
  };

  const routesSerialized = (model.routes || []).map((r) => ({
    id: r.route.id,
    sourceId: r.route.sourceId,
    kind: r.route.kind,
    width: r.route.width,
    points: r.route.points,
    distances: r.route.distances,
    length: r.route.length,
    elevations: r.route.elevations,
    points3d: r.route.points3d,
    nodes: r.route.nodes,
    walkable: r.route.walkable,
    calibrated: r.route.calibrated,
    connected: r.route.connected,
    breaks: r.route.breaks,
    followsRoadFeatureId: r.route.followsRoadFeatureId || null,
  }));
  const layersCounts = {};
  for (const obj of objects) layersCounts[obj.layer] = (layersCounts[obj.layer] || 0) + 1;
  const sceneBase = {
    schema: 'kanata.scene-description/1',
    mapId: model.mapId,
    title: model.title,
    mapKind: model.mapKind,
    calibrated: model.calibrated,
    generator: {
      name: 'kanata-generation',
      version: '1.0.0',
      masterSeed,
      note: 'Node 独立生成层；本场景为离线验证与网页读取件，Unity 导出需在显卡机编辑器运行。',
    },
    coordinateSystem: model.coordinateSystem,
    // Keep file identity and content receipts portable across authoring workspaces.
    inputs: model.inputs.map(({path: _localPath, ...record}) => ({...record, path: record.file})),
    sources: model.sources,
    layers: { ...model.layers, geometryObjects: layersCounts },
    objects: objects.map((o) => ({
      id: o.id,
      nodeName: o.id,
      kind: o.kind,
      layer: o.layer,
      sourceId: o.sourceId || null,
      geometryHash: o.geometryHash,
      bounds: o.bounds,
      vertices: o.vertices,
      triangles: o.triangles,
      parts: o.parts.map((p) => ({
        material: p.material,
        category: p.category,
        triangles: p.indices.length / 3,
        vertices: p.positions.length / 3,
      })),
      extras: o.extras,
      ownerBuildingId: o._ownerBuildingId || null,
    })),
    terrain: {
      model: model.terrain?.model || null,
      xmin: model.terrain?.xmin,
      zmin: model.terrain?.zmin,
      step: model.terrain?.step,
      cols: model.terrain?.cols,
      rows: model.terrain?.rows,
      extent: model.terrain?.extent,
      missingCount: model.terrain?.missingCount,
      missing: model.terrain?.missing || [],
      fill: model.terrain?.fill,
      rawDecimetresSha256: objects.find((o) => o.kind === 'terrain')?.extras?.rawDecimetresSha256 || null,
      grading: objects.find((o) => o.kind === 'terrain')?.extras?.grading || null,
    },
    routes: routesSerialized,
    viewpoints: model.viewpoints || [],
    markers: model.markers || [],
    connections: model.connections || [],
    openings: model.openings || [],
    rails: (model.rails || []).map((r) => ({ id: r.id, sourceId: r.sourceId, points: r.points, width: r.width })),
    railCrossing: model.railCrossing || null,
    buildings: model.buildings.map((b) => ({
      id: b.id,
      sourceId: b.sourceId,
      footprint: b.footprint,
      base: b.base,
      height: b.height,
      top: b.top,
      usage: b.usage,
      baseSource: b.baseSource || 'input base',
      footprintArea: b.footprintArea,
      source: b.source,
    })),
    buildingAnalysis: buildingReports,
    buildingRisks,
    facadeSummary,
    corrections: {
      applied: appliedCorrections.map((c) => ({
        correctionId: c.correctionId,
        target: c.target,
        original: c.record?.original || null,
        newValue: c.record?.new || null,
        reason: c.record?.reason || null,
        applied: true,
      })),
      invalid: invalidCorrections,
      note: '人工校正独立于输入与生成规则；干净初稿不加载 corrections。',
    },
    dressingEvidence: {
      vegetationCount: model.vegetation?.length || 0,
      coastCount: model.coasts?.length || 0,
      railCount: model.rails?.length || 0,
      buildingUsageKnownCount: model.buildings.filter((b) => b.usage !== 'unknown').length,
      noFlowerTask: true,
      note: '送花任务与人物不属于 B 线地图/风格模板，未接入任何生成物。',
    },
    diagnostics: model.diagnostics || [],
    unknowns: model.unknowns || [],
    viewer: {
      mapKind: model.mapKind,
      hasRail: (model.rails?.length || 0) > 0,
      hasCoast: (model.coasts?.length || 0) > 0,
      initialView: options.initialView || null,
    },
  };
  return { objects, sceneBase, buildingReports, buildingRisks, facadeSummary, appliedCorrections, invalidCorrections };
}

// 区块裁剪/归属：线性设施共用边界裁剪；建筑与立面整栋唯一归属。
export function partitionObjectsForChunks(objects, boundaryX, fault = null) {
  const linearKinds = new Set(['terrain', 'road', 'route', 'rail', 'coast', 'sea']);
  const buildingCentroid = new Map();
  for (const obj of objects) {
    if (obj.kind === 'building') buildingCentroid.set(obj.extras.buildingId, obj._centroidX);
  }
  const sides = { left: [], right: [] };
  for (const obj of objects) {
    const copy = (parts) => ({
      ...obj,
      parts,
      geometryHash: partsGeometryHash(parts),
      bounds: computeBounds(parts),
      triangles: parts.reduce((s, p) => s + p.indices.length / 3, 0),
      vertices: parts.reduce((s, p) => s + p.positions.length / 3, 0),
      extras: { ...obj.extras },
    });
    if (linearKinds.has(obj.kind)) {
      const leftParts = clipPartsByPlane(obj.parts, boundaryX, 'min', 0);
      const rightParts = clipPartsByPlane(obj.parts, boundaryX, 'max', 0);
      if (leftParts.length) {
        const c = copy(leftParts);
        c.extras.ownerChunk = 'left';
        c.chunkGeometryHash = partsGeometryHash(c.parts);
        c.extras.geometryHash = c.chunkGeometryHash;
        sides.left.push(c);
      }
      if (rightParts.length) {
        const c = copy(rightParts);
        c.extras.ownerChunk = 'right';
        c.chunkGeometryHash = partsGeometryHash(c.parts);
        c.extras.geometryHash = c.chunkGeometryHash;
        sides.right.push(c);
      }
    } else if (obj.kind === 'building' || obj.kind === 'facade-module') {
      const bid = obj.kind === 'building' ? obj.extras.buildingId : obj._ownerBuildingId;
      const x = buildingCentroid.get(bid);
      const side = x < boundaryX ? 'left' : 'right';
      const c = copy(obj.parts);
      c.extras.ownerChunk = side;
      c.chunkGeometryHash = obj.geometryHash;
      c.extras.geometryHash = c.chunkGeometryHash;
      sides[side].push(c);
    } else if (obj.kind === 'marker') {
      const x = obj.extras.expectedPosition?.[0] ?? 0;
      const side = x < boundaryX ? 'left' : 'right';
      const c = copy(obj.parts);
      c.extras.ownerChunk = side;
      c.chunkGeometryHash = obj.geometryHash;
      c.extras.geometryHash = c.chunkGeometryHash;
      sides[side].push(c);
    } else {
      const c = copy(obj.parts);
      c.extras.ownerChunk = 'left';
      sides.left.push(c);
    }
  }
  if (fault) {
    const side = fault.side === 'max' || fault.side === 'right' ? 'right' : 'left';
    if (fault.type === 'boundary-offset') {
      const dy = Number(fault.dy) || 0.05;
      for (const obj of sides[side]) {
        if (!linearKinds.has(obj.kind)) continue;
        obj.parts = obj.parts.map((p) => {
          const positions = p.positions.slice();
          for (let i = 1; i < positions.length; i += 3) positions[i] += dy;
          return { ...p, positions };
        });
        obj.chunkGeometryHash = partsGeometryHash(obj.parts);
        obj.extras.geometryHash = obj.chunkGeometryHash;
        obj.bounds = computeBounds(obj.parts);
      }
    } else if (fault.type === 'building-id') {
      const target = sides[side].find((o) => o.kind === 'building' && o.extras.buildingId === fault.id);
      if (target) {
        target.id = `building:${fault.to}`;
        target.extras.id = target.id;
        target.extras.buildingId = fault.to;
      }
    } else if (fault.type === 'building-drop') {
      sides[side] = sides[side].filter(
        (o) => !(o._ownerBuildingId === fault.id || o.extras.buildingId === fault.id)
      );
    } else if (fault.type === 'building-duplicate') {
      const other = sides[side === 'left' ? 'right' : 'left'].filter(
        (o) => o.kind === 'building' && o.extras.buildingId === fault.id
      );
      if (other.length) {
        for (const o of other) {
          const dup = { ...o, parts: o.parts, extras: { ...o.extras, ownerChunk: side } };
          sides[side].push(dup);
        }
      }
    }
  }
  for (const list of Object.values(sides)) list.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  return sides;
}

export function chunkScene(sceneBase, sideObjects, side, boundaryX, otherSide, chunkInfo = {}) {
  const ownedBuildingIds = sideObjects.filter((o) => o.kind === 'building').map((o) => o.extras.buildingId).sort();
  const ownedFacadeIds = sideObjects.filter((o) => o.kind === 'facade-module').map((o) => o.id).sort();
  const clippedIds = sideObjects
    .filter((o) => !['building', 'facade-module'].includes(o.kind))
    .map((o) => o.id)
    .sort();
  const chunksMeta = {
    mode: 'adjacent-chunks-preloaded',
    side,
    boundary: {
      axis: 'x',
      value: boundaryX,
      rule: '线性设施在 x=boundary 平面裁剪并共用交点；建筑与立面按建筑质心整栋唯一归属',
    },
    sharedOrigin: sceneBase.coordinateSystem?.origin || null,
    sharedRouteIds: sceneBase.routes.map((r) => r.id),
    ownedBuildingIds,
    ownedFacadeIds,
    clippedObjectIds: clippedIds,
    otherChunk: otherSide,
    inputSha256: sceneBase.inputs?.[0]?.sha256 || null,
    fault: chunkInfo.fault || null,
  };
  return {
    ...sceneBase,
    chunkMeta: chunksMeta,
    objects: sideObjects.map((o) => ({
      id: o.id,
      nodeName: o.id,
      kind: o.kind,
      layer: o.layer,
      sourceId: o.sourceId || null,
      geometryHash: o.geometryHash,
      chunkGeometryHash: o.chunkGeometryHash || o.geometryHash,
      bounds: o.bounds,
      vertices: o.vertices,
      triangles: o.triangles,
      parts: o.parts.map((p) => ({
        material: p.material,
        category: p.category,
        triangles: p.indices.length / 3,
        vertices: p.positions.length / 3,
      })),
      extras: o.extras,
      ownerBuildingId: o._ownerBuildingId || null,
    })),
    layers: {
      ...sceneBase.layers,
      geometryObjects: sideObjects.reduce((acc, o) => {
        acc[o.layer] = (acc[o.layer] || 0) + 1;
        return acc;
      }, {}),
    },
  };
}
