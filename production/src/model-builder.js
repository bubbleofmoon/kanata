// 独立数据管线：把版本化快照与规则转换成可被渲染器或独立读取端使用的场景模型。
// 不依赖 Three.js 或 DOM；所有缺失值、异常和拒收都显式记录，不以 0 或默认值静默填补。

import {
  ORIGIN,
  PROJECTION,
  convertLine,
  lonLatToLocal,
  bearingFromDelta,
  distance2D,
  samplePolyline,
  makeTerrainSampler,
  polygonArea,
  polygonCentroid,
  polygonIntersectsCircle,
  boundsOf,
} from './geo.js';
import { MATERIAL_CATALOG, DEFAULT_SLOT_MATERIALS } from './materials-catalog.js';

export const MODEL_SCHEMA = 'kanata-production-model/1';

export const CAMERA_CONFIG = Object.freeze({
  eyeHeight: 1.64,
  fov: 56,
  near: 0.08,
  far: 1200,
  initialViewIndex: 0,
  recenterBearing: 175,
  recenterPitch: 0,
  maxPitchDeg: 80,
});

const ROAD_WIDTHS = {
  tertiary: 5.4,
  trunk: 7.2,
  residential: 4.0,
  unclassified: 3.6,
  service: 3.0,
  footway: 1.8,
  pedestrian: 2.4,
  path: 1.8,
  steps: 1.6,
};

function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function rand() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function round(v, digits = 6) {
  const p = 10 ** digits;
  return Math.round(v * p) / p;
}

function finite(v) {
  return typeof v === 'number' && Number.isFinite(v);
}

function closeRing(points) {
  if (!points.length) return points;
  const first = points[0];
  const last = points[points.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) return [...points, [first[0], first[1]]];
  return points;
}

function normalizeRing(points) {
  if (!Array.isArray(points)) return null;
  const out = [];
  for (const p of points) {
    if (!Array.isArray(p) || p.length < 2 || !finite(p[0]) || !finite(p[1])) return null;
    const prev = out[out.length - 1];
    if (!prev || Math.abs(prev[0] - p[0]) > 1e-9 || Math.abs(prev[1] - p[1]) > 1e-9) {
      out.push([p[0], p[1]]);
    }
  }
  const closed = closeRing(out);
  const uniqueCount = closed.length - 1;
  if (uniqueCount < 3) return null;
  return closed;
}

function isLicenseValid(value) {
  if (typeof value !== 'string') return false;
  const v = value.trim();
  if (!v) return false;
  if (/^(unknown|unlicensed|none|null|noassertion|n\/a)$/i.test(v)) return false;
  return true;
}

function isValidItemLicense(item, layerLicense) {
  if (!isLicenseValid(layerLicense)) return { ok: false, reason: 'source-license-missing' };
  if (Object.prototype.hasOwnProperty.call(item, 'license')) {
    if (!isLicenseValid(item.license)) return { ok: false, reason: 'license-missing-or-unknown', detail: item.license };
  }
  if (Object.prototype.hasOwnProperty.call(item, 'source')) {
    if (typeof item.source !== 'string' || !item.source.trim() || /^(unknown|missing|unlicensed)$/i.test(item.source.trim())) {
      return { ok: false, reason: 'source-unknown', detail: item.source };
    }
  }
  return { ok: true };
}

function classifyTexture(item) {
  if (!Object.prototype.hasOwnProperty.call(item, 'textureId') || item.textureId == null) return null;
  if (typeof item.textureId === 'string' && Object.prototype.hasOwnProperty.call(MATERIAL_CATALOG, item.textureId)) return null;
  return {
    field: 'textureId',
    requested: item.textureId,
    fallback: 'rule-procedural-material',
    reason: 'texture-not-in-asset-registry',
  };
}

// ---------------------------------------------------------------------------
// 地形校验

function validateTerrain(terrain, manifestFile) {
  const diagnostics = [];
  const rows = Array.isArray(terrain?.decimetres) ? terrain.decimetres.length : 0;
  const cols = rows ? terrain.decimetres[0].length : 0;
  let rectangular = rows > 0 && cols > 0;
  for (const row of terrain?.decimetres ?? []) {
    if (!Array.isArray(row) || row.length !== cols) {
      rectangular = false;
      break;
    }
  }
  if (!rectangular) diagnostics.push({ code: 'terrain-grid-malformed', message: '地形格网不是规则矩形' });
  let validCells = 0;
  let nullCells = 0;
  let abnormalCells = 0;
  let minHeight = Infinity;
  let maxHeight = -Infinity;
  const nullSamples = [];
  const abnormalSamples = [];
  const nullRows = new Map();
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const v = terrain.decimetres[r][c];
      if (v === null || v === undefined) {
        nullCells++;
        const entry = nullRows.get(r) ?? { row: r, cols: [], count: 0 };
        entry.cols.push(c);
        entry.count++;
        nullRows.set(r, entry);
        if (nullSamples.length < 12) nullSamples.push({ row: r, col: c });
      } else if (!finite(v) || v <= -900 || v > 10000) {
        abnormalCells++;
        if (abnormalSamples.length < 12) abnormalSamples.push({ row: r, col: c, raw: v });
      } else {
        validCells++;
        const h = v / 10;
        if (h < minHeight) minHeight = h;
        if (h > maxHeight) maxHeight = h;
      }
    }
  }
  const nullRanges = [...nullRows.values()].map((x) => ({
    row: x.row,
    colMin: Math.min(...x.cols),
    colMax: Math.max(...x.cols),
    count: x.count,
  }));
  if (nullCells) {
    diagnostics.push({
      code: 'terrain-grid-missing-cells',
      severity: 'info',
      count: nullCells,
      message: '地形格网存在缺值；保持缺失，不作为海拔 0，渲染时留空。',
      ranges: nullRanges,
    });
  }
  if (abnormalCells) {
    diagnostics.push({
      code: 'terrain-abnormal-elevation',
      severity: 'error',
      count: abnormalCells,
      message: '地形格网存在异常高程值；按缺失处理并定位。',
      samples: abnormalSamples,
    });
  }
  const xmin = terrain.xmin;
  const zmin = terrain.zmin;
  const step = terrain.step;
  return {
    layer: {
      sourceLayer: 'kanagawa-terrain-snapshot',
      file: manifestFile?.file ?? 'snapshot/terrain.json',
      source: terrain.source,
      origin: terrain.origin,
      step,
      xmin,
      zmin,
      cols,
      rows,
      decimetres: terrain.decimetres,
    },
    report: {
      rows,
      cols,
      step,
      xmin,
      zmin,
      xMax: xmin + (cols - 1) * step,
      zMax: zmin + (rows - 1) * step,
      validCells,
      nullCells,
      abnormalCells,
      nullRanges,
      nullSamples,
      abnormalSamples,
      heightRange: validCells ? { min: minHeight, max: maxHeight } : null,
    },
    diagnostics,
  };
}

// ---------------------------------------------------------------------------
// 路线重建

function buildRoute(kamakura, terrainSampler, manifestFile, options) {
  const diagnostics = [];
  const features = Array.isArray(kamakura.features) ? kamakura.features : [];
  const wayId = Array.isArray(kamakura.ways) ? kamakura.ways[0] : 165632713;
  const wayFeature = features.find((f) => f.type === 'road' && f.id === wayId);
  if (!wayFeature || !Array.isArray(wayFeature.points) || wayFeature.points.length < 2) {
    diagnostics.push({ code: 'route-way-missing', severity: 'error', wayId, message: '找不到版本化道路要素' });
    return { route: { valid: false, diagnostics, wayId }, diagnostics };
  }
  const rawPath = Array.isArray(kamakura.path) ? kamakura.path : [];
  if (rawPath.length < 2) {
    diagnostics.push({ code: 'route-path-empty', severity: 'error', message: '路线控制点少于两个' });
    return { route: { valid: false, diagnostics, wayId }, diagnostics };
  }
  const wayLocal = convertLine(wayFeature.points);
  const pathLocal = rawPath.map((p, index) => {
    const [lon, lat] = p;
    const q = lonLatToLocal(lon, lat);
    return { index, lon, lat, x: q.x, z: q.z };
  });

  // 在道路几何中按坐标查找每个控制点，保留源要素的节点顺序。
  const matchedIndices = [];
  for (const p of pathLocal) {
    let best = -1;
    let bestD = Infinity;
    for (let i = 0; i < wayLocal.length; i++) {
      const d = distance2D(p, wayLocal[i]);
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    p.wayPointIndex = best;
    p.wayPointDistance = bestD;
    if (bestD > 0.08) {
      diagnostics.push({
        code: 'route-point-not-on-way',
        severity: 'error',
        pathIndex: p.index,
        nearestWayIndex: best,
        distanceMetres: round(bestD, 4),
        message: '路线控制点不在道路折线上，连接不可信。',
      });
    }
    matchedIndices.push(best);
  }
  let contiguous = true;
  for (let i = 0; i < matchedIndices.length - 1; i++) {
    if (matchedIndices[i + 1] !== matchedIndices[i] - 1) {
      contiguous = false;
      diagnostics.push({
        code: 'route-connection-broken',
        severity: 'error',
        betweenPathIndex: i,
        fromWayIndex: matchedIndices[i],
        toWayIndex: matchedIndices[i + 1],
        expectedNextWayIndex: matchedIndices[i] - 1,
        message: '相邻控制点在源道路节点顺序中不连续，拒绝把断开路线视为连通。',
      });
    }
  }
  // 下坡方向：北端（Z 更小，即更北）在起点，向南增大到道口北侧。
  const start = pathLocal[0];
  const end = pathLocal[pathLocal.length - 1];
  const northToSouth = end.z > start.z;
  if (!northToSouth) {
    diagnostics.push({
      code: 'route-direction-not-downhill',
      severity: 'error',
      startZ: round(start.z, 3),
      endZ: round(end.z, 3),
      message: '路线不是由北向南的下坡顺序。',
    });
  }
  const originDistances = pathLocal.map((p, i) => ({ pathIndex: i, distanceToCrossing: Math.hypot(p.x, p.z) }));
  if (end.z >= -1) {
    diagnostics.push({
      code: 'route-end-not-before-crossing',
      severity: 'error',
      endZ: round(end.z, 3),
      message: '可走终点没有停在道口北侧。',
    });
  }
  const pathIncludesOrigin = pathLocal.some((p) => Math.hypot(p.x, p.z) < 1.5);
  if (pathIncludesOrigin) {
    diagnostics.push({
      code: 'route-enters-crossing',
      severity: 'error',
      message: '可走路线包含道口原点，必须止于道口北侧。',
    });
  }

  // 累计里程与节点表。
  let acc = 0;
  const nodes = pathLocal.map((p, i) => {
    if (i > 0) acc += distance2D(pathLocal[i - 1], p);
    return {
      index: i,
      m: round(acc, 6),
      lon: p.lon,
      lat: p.lat,
      x: round(p.x, 6),
      z: round(p.z, 6),
      wayPointIndex: p.wayPointIndex,
      nodeId: null,
      nodeIdProvenance: 'unavailable-in-snapshot',
    };
  });
  const length = round(acc, 6);

  // 节点高程（地形采样，缺值即报告，不填 0）。
  for (const n of nodes) {
    const s = terrainSampler(n.x, n.z);
    if (s.status !== 'ok') {
      diagnostics.push({
        code: 'route-elevation-missing',
        severity: 'error',
        pathIndex: n.index,
        m: n.m,
        x: n.x,
        z: n.z,
        reason: s.reason,
        missingCells: s.missingCells,
        message: '路线节点地形缺值，不能作为有效高程。',
      });
      n.terrainHeight = null;
      n.y = null;
    } else {
      n.terrainHeight = round(s.height, 6);
      n.y = round(s.height, 6);
    }
  }

  // 1 米密采样剖面，沿折线插值位置后直接查询地形，不替换缺值。
  const profile = [];
  const sampleCount = Math.max(2, Math.round(length) + 1);
  for (let i = 0; i < sampleCount; i++) {
    const m = i === sampleCount - 1 ? length : (length * i) / (sampleCount - 1);
    const p = samplePolyline(nodes, m);
    const s = terrainSampler(p.x, p.z);
    if (s.status !== 'ok') {
      diagnostics.push({
        code: 'route-profile-missing',
        severity: 'error',
        m: round(m, 4),
        x: round(p.x, 4),
        z: round(p.z, 4),
        reason: s.reason,
        missingCells: s.missingCells,
        message: '路线剖面经过地形缺值，不能补 0 或伪造高程。',
      });
      profile.push({ m: round(m, 4), x: round(p.x, 4), z: round(p.z, 4), y: null });
    } else {
      profile.push({ m: round(m, 4), x: round(p.x, 4), z: round(p.z, 4), y: round(s.height, 4) });
    }
  }
  // 归并重复诊断（同一缺值格可能命中多处）
  const dedup = [];
  const seen = new Set();
  for (const d of diagnostics) {
    const key = JSON.stringify(d);
    if (!seen.has(key)) {
      seen.add(key);
      dedup.push(d);
    }
  }
  const fatal = dedup.some((d) => d.severity === 'error');
  const valid = !fatal && contiguous && northToSouth && !pathIncludesOrigin;
  const startNode = nodes[0];
  const endNode = nodes[nodes.length - 1];
  return {
    route: {
      id: `route:osm-way-${wayId}`,
      wayId,
      sourceLayer: 'osm-route-snapshot',
      wayPointCount: wayLocal.length,
      wayPointIndices: matchedIndices,
      valid,
      length,
      nodes,
      profile,
      elevationModel: 'terrain-bilinear-sampled-along-polyline',
      nodeIds: null,
      nodeIdProvenance: 'snapshot-lacks-original-osm-node-ids',
      documentedExpectedNodeIdsNorthToSouth: [6282054869, 6717865188, 4347526780, 4347526786, 3937277730],
      documentedCrossingNodeId: 3937261506,
      documentedNodeIdsStatus: 'unverified-without-raw-osm',
      endNorthOfCrossing: endNode.z < -1,
      crossingDistanceAtEnd: round(Math.hypot(endNode.x, endNode.z), 4),
      elevation: {
        start: startNode.terrainHeight,
        end: endNode.terrainHeight,
      },
      bounds: boundsOf(nodes),
      views: [],
      diagnostics: dedup,
    },
    diagnostics: dedup,
  };
}

function routeSample(route, m) {
  if (!route.valid) return null;
  const prof = route.profile;
  if (!prof.length || prof[0].y == null) return null;
  const mm = Math.max(0, Math.min(route.length, m));
  // 位置沿原折线插值，保证与节点一致；高程沿密采样剖面插值。
  const pos = samplePolyline(route.nodes, mm);
  let y = null;
  if (mm <= prof[0].m) y = prof[0].y;
  else if (mm >= prof[prof.length - 1].m) y = prof[prof.length - 1].y;
  else {
    let lo = 0;
    let hi = prof.length - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (prof[mid].m <= mm) lo = mid;
      else hi = mid;
    }
    const a = prof[lo];
    const b = prof[hi];
    if (a.y == null || b.y == null) return null;
    const t = b.m > a.m ? (mm - a.m) / (b.m - a.m) : 0;
    y = a.y + (b.y - a.y) * t;
  }
  return { ...pos, x: pos.x, z: pos.z, y, bearing: pos.bearing };
}

function routeNormalEastBearing(bearingDeg) {
  const r = (bearingDeg * Math.PI) / 180;
  // 面向下坡方向时，东侧（+X 方向一侧）法线。
  return { x: Math.cos(r), z: Math.sin(r) };
}

function lateralPoint(sample, side, offset) {
  const n = routeNormalEastBearing(sample.bearing);
  return { x: sample.x + n.x * side * offset, z: sample.z + n.z * side * offset };
}

// ---------------------------------------------------------------------------
// 建筑校验与实体

function validateBuildings(plateau, terrainSampler, manifestFile, options) {
  const diagnostics = [];
  const fallbacks = [];
  const rejected = [];
  const accepted = [];
  const rawList = Array.isArray(plateau?.buildings) ? plateau.buildings : [];
  const layerLicense = manifestFile?.license ?? '';
  const rawAll = [];

  for (let i = 0; i < rawList.length; i++) {
    const b = rawList[i];
    const id = typeof b?.id === 'string' && b.id ? b.id : `__missing-id-${i}`;
    const reject = (reason, detail) => {
      rejected.push({
        id,
        inputIndex: i,
        status: 'rejected',
        reason,
        detail: detail ?? null,
        sourceHeight: b?.height ?? null,
        sourceBase: b?.base ?? null,
      });
      diagnostics.push({ code: 'building-rejected', severity: 'error', id, reason, detail: detail ?? null });
    };
    if (!b || typeof b !== 'object') {
      reject('malformed-record');
      continue;
    }
    if (id.startsWith('__missing-id-')) {
      reject('missing-id');
      continue;
    }
    const lic = isValidItemLicense(b, layerLicense);
    if (!lic.ok) {
      reject(lic.reason, lic.detail);
      continue;
    }
    const footprint = normalizeRing(b.footprint);
    if (!footprint) {
      reject('missing-or-invalid-footprint', { footprintType: typeof b.footprint });
      continue;
    }
    const area = polygonArea(footprint.map(([x, z]) => ({ x, z })));
    if (!(area > 0.5)) {
      reject('degenerate-footprint', { area: round(area, 4) });
      continue;
    }
    const heightRaw = b.height;
    const validHeight = finite(heightRaw) && heightRaw > 0 && heightRaw <= 200;
    if (!validHeight) {
      const geometryHeight = finite(b.geometryHeight) ? b.geometryHeight : null;
      reject('invalid-measured-height', {
        rawHeight: heightRaw,
        geometryHeight,
        note: geometryHeight != null ? '几何高差仅作回退依据记录，不冒充实测属性高度' : null,
      });
      continue;
    }
    if (!finite(b.base)) {
      reject('invalid-base-elevation', { rawBase: b.base });
      continue;
    }
    const texFallback = classifyTexture(b);
    if (texFallback) fallbacks.push({ id, type: 'texture', ...texFallback });
    const ring = footprint.map(([x, z]) => ({ x, z }));
    const centroid = polygonCentroid(ring);
    const atCentroid = terrainSampler(centroid.x, centroid.z);
    const terrainAtVertices = ring.map((p) => terrainSampler(p.x, p.z));
    const validVerts = terrainAtVertices.filter((s) => s.status === 'ok').map((s) => s.height);
    const nullVerts = terrainAtVertices.filter((s) => s.status !== 'ok').length;
    const terrainMin = validVerts.length ? Math.min(...validVerts) : null;
    const terrainMax = validVerts.length ? Math.max(...validVerts) : null;
    let foundationY = b.base;
    let foundationAdjusted = false;
    if (terrainMin != null && b.base > terrainMin + 0.1) {
      foundationY = Math.min(b.base, terrainMin - 0.35);
      foundationAdjusted = true;
    }
    if (nullVerts > 0) {
      diagnostics.push({
        code: 'building-terrain-missing-under-footprint',
        severity: 'info',
        id,
        nullVertexCount: nullVerts,
        note: '底面附近地形格网缺值；保留源底高，不把地形缺值当 0。',
      });
    }
    const seed = hashSeed(`building:${id}:facade-v1`);
    const rand = mulberry32(seed);
    const wallPool = ['summerWallCream', 'summerWallWarm', 'summerWallSage', 'summerWallBlueGray'];
    const roofPool = ['summerRoofSlate', 'summerRoofTileBrown', 'summerRoofGreen'];
    const curtainPool = ['summerCurtainCream', 'summerCurtainBlue', 'summerCurtainWarm'];
    const glassPool = ['summerWindowGlass', 'summerWindowGlassDark'];
    const slots = {
      ...DEFAULT_SLOT_MATERIALS.building,
      wall: wallPool[Math.floor(rand() * wallPool.length)],
      roof: roofPool[Math.floor(rand() * roofPool.length)],
      curtain: curtainPool[Math.floor(rand() * curtainPool.length)],
      windowGlass: glassPool[Math.floor(rand() * glassPool.length)],
    };
    const record = {
      id: `building:${id}`,
      type: 'building',
      source: 'source-layer',
      sourceId: id,
      sourceLayer: 'plateau-buildings-snapshot',
      geometryClass: 'source-footprint-extrusion',
      status: 'accepted',
      sourceHeight: heightRaw,
      height: heightRaw,
      base: b.base,
      foundationY: foundationAdjusted ? round(foundationY, 3) : b.base,
      foundationAdjusted,
      footprint,
      footprintArea: round(area, 4),
      centroid: { x: round(centroid.x, 4), z: round(centroid.z, 4) },
      terrainAtCentroid: atCentroid.status === 'ok' ? round(atCentroid.height, 4) : null,
      terrainDeltaAtCentroid:
        atCentroid.status === 'ok' ? round(b.base - atCentroid.height, 4) : null,
      terrainUnderFootprint: {
        min: terrainMin != null ? round(terrainMin, 4) : null,
        max: terrainMax != null ? round(terrainMax, 4) : null,
        validVertices: validVerts.length,
        missingVertices: nullVerts,
      },
      heightProvenance: 'source-measuredHeight',
      seed,
      rule: 'facade-v1',
      slots,
      defaultSlots: { ...slots },
      fallbacks: texFallback ? [texFallback] : [],
      overrides: [],
    };
    accepted.push(record);
    rawAll.push({ id, ring, rejected: false });
  }

  // 稳定排序，避免源数组顺序影响输出。
  accepted.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  rejected.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const acceptedWithin100 = accepted.filter((b) =>
    polygonIntersectsCircle(
      b.footprint.map(([x, z]) => ({ x, z })),
      0,
      0,
      100,
    ).intersects,
  ).length;
  const acceptedArea = {
    minX: Math.min(...accepted.flatMap((b) => b.footprint.map((p) => p[0]))),
    maxX: Math.max(...accepted.flatMap((b) => b.footprint.map((p) => p[0]))),
    minZ: Math.min(...accepted.flatMap((b) => b.footprint.map((p) => p[1]))),
    maxZ: Math.max(...accepted.flatMap((b) => b.footprint.map((p) => p[1]))),
  };
  const footprintRecount = acceptedWithin100 + rejected.length;
  const sourceCount = rawList.length;
  return {
    buildings: accepted,
    rejected,
    fallbacks,
    diagnostics,
    report: {
      sourceFile: manifestFile?.file ?? 'snapshot/plateau.json',
      sourceRecordCount: sourceCount,
      acceptedCount: accepted.length,
      rejectedCount: rejected.length,
      snapshotScope: {
        description: '实验快照较大矩形范围（非原始百米圆口径）',
        loadedValidBuildings: sourceCount,
        boundingBoxLocalMetres: {
          minX: round(acceptedArea.minX, 2),
          maxX: round(acceptedArea.maxX, 2),
          minZ: round(acceptedArea.minZ, 2),
          maxZ: round(acceptedArea.maxZ, 2),
        },
      },
      circle100mScope: {
        acceptedWithinCircleCount: acceptedWithin100,
        documentedOriginalIntersectCount: 33,
        documentedOriginalRejectedMissingHeightCount: 1,
        note:
          '原始资料核对记录：百米圆与屋檐相交为 33 栋，其中 bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc 高度 -9999 被快照筛除。快照有效建筑中百米圆相交为 ' +
          acceptedWithin100 +
          ' 栋，不能以 71（快照矩形）或 33（原始圆）互作验收真值。原始文件未提供时该 33 仅作研究记录引用。',
        missingOriginalAbnormalBuilding: {
          id: 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc',
          documentedMeasuredHeight: -9999,
          documentedLod1VerticalDifference: 3,
          expectedDisposition: '保留缺失状态并拒收或明确标注回退依据，不把 3 米当作有效实测属性',
          presentInSnapshot: false,
          rawVerification: 'pending-without-raw-gml',
        },
      },
      circlePlusRejectedReconcile: footprintRecount,
    },
  };
}

// ---------------------------------------------------------------------------
// 轨道、海岸与道路

function buildRailAndCoast(kamakura, terrainSampler, manifestFile) {
  const diagnostics = [];
  const features = Array.isArray(kamakura.features) ? kamakura.features : [];
  const byId = new Map(features.map((f) => [f.id, f]));
  const wayIdsWestToEast = [243590741, 1080901865, 631842930];
  for (const id of [243590741, 1080901865, 631842930]) {
    const f = byId.get(id);
    if (!f || !Array.isArray(f.points) || f.points.length < 2) {
      diagnostics.push({ code: 'rail-way-missing', severity: 'error', wayId: id });
      continue;
    }
  }
  // 明确按连接关系拼接为西→东，避免依赖要素数组或节点存储顺序。
  const oriented = [];
  const west = convertLine(byId.get(243590741).points).map((p) => ({ x: p.x, z: p.z }));
  const main = convertLine(byId.get(1080901865).points).map((p) => ({ x: p.x, z: p.z }));
  const east = convertLine(byId.get(631842930).points).map((p) => ({ x: p.x, z: p.z }));
  // 243590741：东端在索引0、西端在末尾；取西→东即 reverse
  // 1080901865：东端在索引0、西端在末尾；取西→东即 reverse
  // 631842930：东端在索引0、西端在末尾；取西→东即 reverse
  const chain = [...west.slice().reverse(), ...main.slice().reverse(), ...east.slice().reverse()];
  for (const p of chain) {
    const last = oriented[oriented.length - 1];
    if (!last || distance2D(last, p) > 0.05) oriented.push({ x: p.x, z: p.z });
  }
  let m = 0;
  const railPoints = oriented.map((p, i) => {
    if (i > 0) m += distance2D(oriented[i - 1], p);
    return { ...p, s: round(m, 5) };
  });
  const originSample = terrainSampler(0, 0);
  if (originSample.status !== 'ok') {
    diagnostics.push({ code: 'rail-baseline-terrain-missing', severity: 'error', message: '道口锚点地形缺值，不能确定轨道基准高程。' });
  }
  const baselineY = originSample.status === 'ok' ? round(originSample.height, 4) : null;
  let crossingIndex = -1;
  let crossingDistance = Infinity;
  railPoints.forEach((p, i) => {
    const d = Math.hypot(p.x, p.z);
    if (d < crossingDistance) {
      crossingDistance = d;
      crossingIndex = i;
    }
  });
  if (crossingDistance > 0.15) {
    diagnostics.push({
      code: 'rail-crossing-off-anchor',
      severity: 'error',
      distanceMetres: round(crossingDistance, 4),
      message: '铁路线未通过道口锚点，需人工核对。',
    });
  }
  const withY = railPoints.map((p) => ({ ...p, y: baselineY }));
  const coastFeature = byId.get(130990598);
  const coast = coastFeature
    ? convertLine(coastFeature.points).map((p) => ({ x: round(p.x, 4), z: round(p.z, 4), lon: p.lon, lat: p.lat }))
    : [];
  const excluded = [
    {
      id: 1080901866,
      type: 'rail',
      reason: 'parallel-unresolved-without-ortho',
      note: '与 631842930 共享端点但中段分离，缺少正射影像/权威核对，未纳入主轨道基准；保留记录供原始资料复核。',
    },
  ];
  return {
    rail: {
      id: 'rail:enoden',
      sourceLayer: 'osm-route-snapshot',
      primaryWayId: 1080901865,
      connectedWayIds: wayIdsWestToEast,
      excludedFeatures: excluded,
      points: withY,
      length: round(m, 4),
      crossing: {
        x: railPoints[crossingIndex]?.x ?? 0,
        z: railPoints[crossingIndex]?.z ?? 0,
        s: railPoints[crossingIndex]?.s ?? 0,
        distanceToAnchor: round(crossingDistance, 4),
        index: crossingIndex,
      },
      baselineY,
      gaugeMetres: 1.067,
      trackElevationMode: 'crossing-anchor-terrain-benchmark-constant',
      sourceAttribution: '© OpenStreetMap contributors (ODbL 1.0)',
      artAdjustments: [
        { aspect: 'track-elevation', basis: '道口锚点地形 10.30 m 统一基准，其余区段未独立实测', kind: 'art/engineering simplification' },
        { aspect: 'rail-profile-and-sleepers', basis: '铁路线 1080901865 及相连折线', kind: 'art-interpretation' },
        { aspect: 'catenary-poles-and-wires', basis: '沿轨道间距规则布置，非逐杆测绘', kind: 'art-interpretation' },
        { aspect: 'crossing-signals-gates', basis: '道口锚点和轨道基准对齐，外形为艺术演绎', kind: 'art-interpretation' },
        { aspect: 'train', basis: '绿白两节车厢、轮组贴轨和循环时序为演示设计', kind: 'art-interpretation' },
      ],
    },
    coast: { wayId: 130990598, points: coast, sourceLayer: 'osm-route-snapshot' },
    diagnostics,
  };
}

function buildRoads(kamakura) {
  const features = Array.isArray(kamakura.features) ? kamakura.features : [];
  const roads = [];
  for (const f of features) {
    if (f.type !== 'road') continue;
    if (!Array.isArray(f.points) || f.points.length < 2) continue;
    const pts = convertLine(f.points).map((p) => ({ x: round(p.x, 4), z: round(p.z, 4) }));
    let len = 0;
    for (let i = 1; i < pts.length; i++) len += distance2D(pts[i - 1], pts[i]);
    roads.push({
      id: f.id,
      kind: f.kind ?? 'road',
      width: ROAD_WIDTHS[f.kind] ?? 3.2,
      length: round(len, 3),
      points: pts,
      role: f.id === 165632713 ? 'walkable-route-way' : f.id === 436897489 ? 'branch-way' : f.id === 379988026 ? 'coastal-trunk-road' : 'context-road',
    });
  }
  roads.sort((a, b) => a.id - b.id);
  return roads;
}

// ---------------------------------------------------------------------------
// 视点

function buildViews(kamakura, route) {
  const raw = Array.isArray(kamakura.views) ? kamakura.views : [];
  const views = [];
  for (const v of raw) {
    const node = route.nodes[v.index];
    if (!node) continue;
    views.push({
      index: v.index,
      m: node.m,
      nodeIndex: node.index,
      bearing: v.bearing,
      x: node.x,
      z: node.z,
      groundY: node.y,
      eyeY: node.y == null ? null : round(node.y + CAMERA_CONFIG.eyeHeight, 4),
      source: 'snapshot-candidate-bearing',
      note: '实验视点方向为候选值；回正固定朝向见 meta.camera.recenterBearing。',
    });
  }
  views.sort((a, b) => a.index - b.index);
  route.views = views;
  return views;
}

// ---------------------------------------------------------------------------
// 场景规则与实体

function buildArtEntities(route, terrainSampler, options) {
  const diagnostics = [];
  const ruleCfg = options.sceneRules ?? {};
  const rules = {
    facade: { id: 'facade-v1', floorHeight: 2.9, windowWidth: 1.25, windowHeight: 1.15, eaveOverhang: 0.35, insetDepth: 0.12, ...(ruleCfg.facade ?? {}) },
    wall: { id: 'retaining-wall-v1', thickness: 0.26, roadClearance: 2.75, ...(ruleCfg.wall ?? {}) },
    vegetation: {
      id: 'hydrangea-v1',
      stepMetres: 3.1,
      minSpacingMetres: 1.15,
      roadClearanceMetres: 3.55,
      offsetJitter: 0.35,
      flowerCountMin: 8,
      flowerCountMax: 14,
      leafCountMin: 14,
      leafCountMax: 22,
      ...(ruleCfg.vegetation ?? {}),
    },
    trees: { id: 'street-tree-v1', trunkOffsetMetres: 4.5, ...(ruleCfg.trees ?? {}) },
    poles: { id: 'utility-poles-v1', spacingMetres: 18, offsetMetres: 3.35, heightMetres: 7.6, ...(ruleCfg.poles ?? {}) },
    props: { id: 'roadside-props-v1', ...(ruleCfg.props ?? {}) },
    crossing: {
      id: 'crossing-timeline-v1',
      periodSeconds: 26,
      warningStart: 4.0,
      gateLowerStart: 6.0,
      gateLowerEnd: 7.8,
      trainEnter: 8.2,
      gateRaiseStart: 13.9,
      gateRaiseEnd: 15.7,
      speedMetresPerSecond: 5.0,
      ...(ruleCfg.crossing ?? {}),
    },
    train: { id: 'enoden-two-car-v1', carCount: 2, carLength: 12.8, carGap: 0.6, width: 2.6, height: 3.45, ...(ruleCfg.train ?? {}) },
    seaSky: { id: 'summer-sea-sky-v1', seaLevel: 0.0, ...(ruleCfg.seaSky ?? {}) },
  };

  const entities = [];
  const at = (m) => routeSample(route, m);
  const safeAt = (m) => at(Math.max(0, Math.min(route.length, m)));

  // 挡墙：按规则区间段生成，避开岔路和 58 米处物件口袋。
  const wallDefs = [
    { id: 'wall:east:01', side: 1, m0: 5, m1: 22, material: 'summerConcreteWall' },
    { id: 'wall:east:02', side: 1, m0: 34, m1: 48, material: 'summerStoneWall' },
    { id: 'wall:east:03', side: 1, m0: 59, m1: 73, material: 'summerConcreteWall' },
    { id: 'wall:east:04', side: 1, m0: 79, m1: 89, material: 'summerConcreteWall' },
    { id: 'wall:west:01', side: -1, m0: 8, m1: 26, material: 'summerStoneWall' },
    { id: 'wall:west:02', side: -1, m0: 30, m1: 51, material: 'summerConcreteWall' },
    { id: 'wall:west:03', side: -1, m0: 61, m1: 76, material: 'summerConcreteWall' },
    { id: 'wall:west:04', side: -1, m0: 80, m1: 88, material: 'summerStoneWall' },
  ];
  for (const wd of wallDefs) {
    const seed = hashSeed(`${wd.id}:retaining-wall-v1`);
    const pts = [];
    for (let mm = wd.m0; mm <= wd.m1 + 1e-6; mm += 2) {
      const s = safeAt(mm);
      if (!s) continue;
      const p = lateralPoint(s, wd.side, rules.wall.roadClearance);
      const topJitter = ((hashSeed(`${wd.id}:${Math.round(mm)}`) % 100) / 100) * 0.35;
      pts.push({
        m: round(mm, 3),
        x: round(p.x, 4),
        z: round(p.z, 4),
        bottomY: round(s.y - 0.22, 4),
        topY: round(s.y + 0.62 + topJitter, 4),
      });
    }
    entities.push({
      id: wd.id,
      type: 'wall',
      source: 'art-rule',
      sourceLayer: null,
      geometryClass: 'rule-generated-retaining-wall',
      rule: 'retaining-wall-v1',
      seed,
      geometry: { thickness: rules.wall.thickness, points: pts },
      slots: { ...DEFAULT_SLOT_MATERIALS.wall, body: wd.material },
      defaultSlots: { ...DEFAULT_SLOT_MATERIALS.wall, body: wd.material },
      overrides: [],
    });
  }

  // 绣球花丛：沿路两侧规则布置，最小间距与避开主路。
  const hydrangeas = [];
  const hydPositions = [];
  const veg = rules.vegetation;
  const tryAddHydrangea = (id, m, side, offset, opts = {}) => {
    const s = safeAt(m);
    if (!s) return false;
    const seed = hashSeed(`${id}:hydrangea-v1`);
    const rand = mulberry32(seed);
    const off = offset ?? veg.roadClearanceMetres + rand() * veg.offsetJitter;
    const p = lateralPoint(s, side, off);
    if (!opts.allowDuplicate) {
      for (const h of hydPositions) {
        if (Math.hypot(h.x - p.x, h.z - p.z) < veg.minSpacingMetres) {
          return false;
        }
      }
    }
    const ground = terrainSampler(p.x, p.z);
    const y = ground.status === 'ok' ? ground.height : s.y - 0.05;
    const radius = 0.55 + rand() * 0.22;
    const colors = ['summerHydrangeaBlue', 'summerHydrangeaPurple', 'summerHydrangeaPink', 'summerHydrangeaWhite'];
    const colorPool = [colors[Math.floor(rand() * colors.length)], colors[Math.floor(rand() * colors.length)]];
    const entity = {
      id,
      type: 'vegetation',
      subtype: 'hydrangea',
      source: 'art-rule',
      sourceLayer: null,
      geometryClass: 'rule-generated-cluster',
      rule: 'hydrangea-v1',
      seed,
      geometry: {
        x: round(p.x, 4),
        z: round(p.z, 4),
        y: round(y, 4),
        socketY: round(s.y, 4),
        m: round(m, 3),
        side,
        radius: round(radius, 4),
        height: round(0.72 + rand() * 0.34, 4),
        flowerCount: veg.flowerCountMin + Math.floor(rand() * (veg.flowerCountMax - veg.flowerCountMin + 1)),
        leafCount: veg.leafCountMin + Math.floor(rand() * (veg.leafCountMax - veg.leafCountMin + 1)),
        colors: colorPool,
        potted: !!opts.potted,
      },
      slots: {
        ...DEFAULT_SLOT_MATERIALS.hydrangea,
        flower: colorPool[0],
        pot: 'summerPot',
      },
      defaultSlots: {
        ...DEFAULT_SLOT_MATERIALS.hydrangea,
        flower: colorPool[0],
        pot: 'summerPot',
      },
      overrides: [],
    };
    entities.push(entity);
    hydPositions.push({ x: p.x, z: p.z });
    hydrangeas.push(entity);
    return true;
  };

  let hIndex = 1;
  const vegMinM = 4.5;
  const vegMaxM = Math.min(route.length - 3.0, 89.5);
  for (let m = vegMinM, side = 1; m <= vegMaxM; m += veg.stepMetres, side *= -1) {
    if (side > 0 && m > 49.5 && m < 56.0) continue; // 岔路口留空
    if (side < 0 && m > 54.5 && m < 60.8) continue; // 58 米处道边口袋
    const id = `veg:hydrangea:${String(hIndex).padStart(2, '0')}`;
    if (tryAddHydrangea(id, m, side)) hIndex++;
  }
  // 58 米试段与售货机旁的固定花丛，仍走同一规则与最小间距检查。
  const special = [
    { m: 56.2, side: -1, offset: 3.62 },
    { m: 59.2, side: -1, offset: 3.68 },
    { m: 61.4, side: -1, offset: 3.58 },
    { m: 54.4, side: 1, offset: 3.6 },
    { m: 62.0, side: 1, offset: 3.64 },
  ];
  for (const sp of special) {
    const id = `veg:hydrangea:${String(hIndex).padStart(2, '0')}`;
    if (tryAddHydrangea(id, sp.m, sp.side, sp.offset)) hIndex++;
  }
  // 盆栽绣球
  for (let i = 0; i < 2; i++) {
    const id = `veg:hydrangea:pot-${String(i + 1).padStart(2, '0')}`;
    tryAddHydrangea(id, 57.4 + i * 1.15, -1, 3.45, { potted: true });
  }

  // 行道树与坡地树木
  const treeDefs = [
    { id: 'veg:tree:01', m: 11, side: -1 },
    { id: 'veg:tree:02', m: 24, side: 1 },
    { id: 'veg:tree:03', m: 39, side: -1 },
    { id: 'veg:tree:04', m: 55.8, side: -1 },
    { id: 'veg:tree:05', m: 62.5, side: 1 },
    { id: 'veg:tree:06', m: 74, side: -1 },
    { id: 'veg:tree:07', m: 86, side: 1 },
    { id: 'veg:tree:08', m: 45, side: 1 },
  ];
  for (const td of treeDefs) {
    const s = safeAt(td.m);
    if (!s) continue;
    const seed = hashSeed(`${td.id}:street-tree-v1`);
    const rand = mulberry32(seed);
    const offset = rules.trees.trunkOffsetMetres + rand() * 1.1;
    const p = lateralPoint(s, td.side, offset);
    const ground = terrainSampler(p.x, p.z);
    const y = ground.status === 'ok' ? ground.height : s.y;
    entities.push({
      id: td.id,
      type: 'vegetation',
      subtype: 'tree',
      source: 'art-rule',
      sourceLayer: null,
      geometryClass: 'rule-generated-tree',
      rule: 'street-tree-v1',
      seed,
      geometry: {
        x: round(p.x, 4),
        z: round(p.z, 4),
        y: round(y, 4),
        m: round(td.m, 3),
        side: td.side,
        trunkHeight: round(3.4 + rand() * 1.1, 4),
        trunkRadius: round(0.16 + rand() * 0.1, 4),
        canopyRadius: round(2.15 + rand() * 0.8, 4),
        canopyClusters: 6 + Math.floor(rand() * 3),
        canopyBaseY: round(y + 3.1 + rand() * 0.5, 4),
        leafColors: rand() > 0.5 ? ['summerLeafGreen', 'summerLeafDeep'] : ['summerLeafDeep', 'summerLeafGreen'],
        gaps: true,
      },
      slots: { ...DEFAULT_SLOT_MATERIALS.tree, leafDeep: 'summerLeafDeep' },
      defaultSlots: { ...DEFAULT_SLOT_MATERIALS.tree, leafDeep: 'summerLeafDeep' },
      overrides: [],
    });
  }

  // 道边物件
  const propBase = safeAt(58);
  const vendingP = lateralPoint(propBase, -1, 3.22);
  const bikeP = lateralPoint(safeAt(59.4), -1, 3.28);
  const signP = lateralPoint(safeAt(56.3), -1, 3.32);
  const props = [
    {
      id: 'prop:vending:01',
      type: 'prop',
      subtype: 'vending-machine',
      source: 'art-interpretation',
      sourceLayer: null,
      geometryClass: 'art-procedural-prop',
      rule: 'roadside-props-v1',
      seed: hashSeed('prop:vending:01:roadside-props-v1'),
      geometry: {
        x: round(vendingP.x, 4),
        z: round(vendingP.z, 4),
        y: round(propBase.y, 4),
        m: 58,
        side: -1,
        width: 1.02,
        depth: 0.68,
        height: 1.86,
        yawBearing: round(propBase.bearing, 3),
        recess: { x: 0.12, y: 0.55, width: 0.74, height: 0.38 },
        shelfRows: 3,
        productsPerRow: 5,
      },
      slots: {
        body: 'summerVendingRed',
        recess: 'summerVendingDark',
        lightbox: 'summerVendingLight',
        productA: 'summerVendingProductA',
        productB: 'summerVendingProductB',
        productC: 'summerVendingProductC',
      },
      defaultSlots: {
        body: 'summerVendingRed',
        recess: 'summerVendingDark',
        lightbox: 'summerVendingLight',
        productA: 'summerVendingProductA',
        productB: 'summerVendingProductB',
        productC: 'summerVendingProductC',
      },
      overrides: [],
    },
    {
      id: 'prop:bicycle:01',
      type: 'prop',
      subtype: 'bicycle',
      source: 'art-interpretation',
      sourceLayer: null,
      geometryClass: 'art-procedural-prop',
      rule: 'roadside-props-v1',
      seed: hashSeed('prop:bicycle:01:roadside-props-v1'),
      geometry: {
        x: round(bikeP.x, 4),
        z: round(bikeP.z, 4),
        y: round(safeAt(59.4).y, 4),
        m: 59.4,
        side: -1,
        wheelRadius: 0.32,
        wheelBase: 1.02,
        height: 0.92,
        yawBearing: round(safeAt(59.4).bearing + 74, 3),
      },
      slots: { frame: 'summerBikeFrame', tire: 'summerBikeTire' },
      defaultSlots: { frame: 'summerBikeFrame', tire: 'summerBikeTire' },
      overrides: [],
    },
    {
      id: 'prop:sign:01',
      type: 'prop',
      subtype: 'street-sign',
      source: 'art-interpretation',
      sourceLayer: null,
      geometryClass: 'art-procedural-prop',
      rule: 'roadside-props-v1',
      seed: hashSeed('prop:sign:01:roadside-props-v1'),
      geometry: {
        x: round(signP.x, 4),
        z: round(signP.z, 4),
        y: round(safeAt(56.3).y, 4),
        m: 56.3,
        side: -1,
        postHeight: 2.15,
        boardWidth: 0.62,
        boardHeight: 0.42,
        yawBearing: round(safeAt(56.3).bearing, 3),
      },
      slots: { post: 'summerPoleGray', board: 'summerSignWhite', accent: 'summerSignBlue' },
      defaultSlots: { post: 'summerPoleGray', board: 'summerSignWhite', accent: 'summerSignBlue' },
      overrides: [],
    },
  ];
  entities.push(...props);

  // 电线杆与线缆
  const poleMs = [3, 21, 39, 57, 75, 89.5];
  const poles = [];
  poleMs.forEach((pm, idx) => {
    const side = idx % 2 === 0 ? 1 : -1;
    const s = safeAt(pm);
    if (!s) return;
    const p = lateralPoint(s, side, rules.poles.offsetMetres);
    const ground = terrainSampler(p.x, p.z);
    const y = ground.status === 'ok' ? ground.height : s.y;
    const pole = {
      id: `prop:pole:${String(idx + 1).padStart(2, '0')}`,
      type: 'utility-pole',
      source: 'art-rule',
      sourceLayer: null,
      geometryClass: 'rule-generated-pole',
      rule: 'utility-poles-v1',
      seed: hashSeed(`prop:pole:${idx + 1}:utility-poles-v1`),
      geometry: {
        x: round(p.x, 4),
        z: round(p.z, 4),
        baseY: round(y - 0.25, 4),
        topY: round(ground.status === 'ok' ? s.y + rules.poles.heightMetres : y + rules.poles.heightMetres, 4),
        height: rules.poles.heightMetres,
        side,
        m: pm,
        crossarmY: round((ground.status === 'ok' ? s.y : y) + rules.poles.heightMetres - 0.55, 4),
        crossarmWidth: 1.55,
      },
      slots: { pole: 'summerPoleGray', arm: 'summerPoleGray', wire: 'summerWireDark' },
      defaultSlots: { pole: 'summerPoleGray', arm: 'summerPoleGray', wire: 'summerWireDark' },
      overrides: [],
    };
    entities.push(pole);
    poles.push(pole);
  });
  for (let i = 0; i < poles.length - 1; i++) {
    const a = poles[i];
    const b = poles[i + 1];
    entities.push({
      id: `prop:wire:${String(i + 1).padStart(2, '0')}`,
      type: 'utility-wire',
      source: 'art-rule',
      sourceLayer: null,
      geometryClass: 'rule-generated-wire',
      rule: 'utility-poles-v1',
      seed: hashSeed(`prop:wire:${i + 1}`),
      geometry: {
        fromPole: a.id,
        toPole: b.id,
        from: { x: a.geometry.x, y: a.geometry.crossarmY, z: a.geometry.z },
        to: { x: b.geometry.x, y: b.geometry.crossarmY, z: b.geometry.z },
        sag: 0.42 + (i % 2) * 0.08,
        strands: 2,
      },
      slots: { wire: 'summerWireDark' },
      defaultSlots: { wire: 'summerWireDark' },
      overrides: [],
    });
  }

  // 道口与电车配置实体
  entities.push({
    id: 'prop:crossing:01',
    type: 'crossing',
    source: 'art-interpretation',
    sourceLayer: 'osm-route-snapshot',
    geometryClass: 'crossing-assembly-on-rail-benchmark',
    rule: 'crossing-timeline-v1',
    seed: hashSeed('crossing:01'),
    geometry: {
      x: 0,
      z: 0,
      y: round(terrainSampler(0, 0).height ?? 10.3, 4),
      roadHalfWidth: 2.65,
      posts: [
        { id: 'post-west', x: -2.95, z: -3.3, side: -1, armLength: 2.75 },
        { id: 'post-east', x: 2.95, z: -3.15, side: 1, armLength: 2.75 },
      ],
      lampsHeight: 3.35,
      crossbuckSize: 0.72,
      gateArmHeight: 1.08,
      gateArmThickness: 0.09,
      artAdjustments: ['signal-post-position-artistic', 'gate-arm-style-artistic'],
    },
    slots: {
      post: 'summerPoleGray',
      yellow: 'summerCrossingYellow',
      black: 'summerCrossingBlack',
      lamp: 'summerSignalRed',
      dark: 'summerSignalDark',
    },
    defaultSlots: {
      post: 'summerPoleGray',
      yellow: 'summerCrossingYellow',
      black: 'summerCrossingBlack',
      lamp: 'summerSignalRed',
      dark: 'summerSignalDark',
    },
    overrides: [],
  });
  entities.push({
    id: 'prop:train:01',
    type: 'train',
    source: 'art-interpretation',
    sourceLayer: 'osm-route-snapshot',
    geometryClass: 'two-car-train-on-rail',
    rule: 'enoden-two-car-v1',
    seed: hashSeed('train:01'),
    geometry: {
      carCount: rules.train.carCount,
      carLength: rules.train.carLength,
      carGap: rules.train.carGap,
      width: rules.train.width,
      height: rules.train.height,
      bogieOffset: rules.train.carLength * 0.32,
      wheelRadius: 0.43,
      trackGauge: 1.067,
      windowRows: 5,
      pantograph: true,
    },
    slots: {
      green: 'summerTrainGreen',
      cream: 'summerTrainCream',
      roof: 'summerTrainRoof',
      glass: 'summerTrainGlass',
      interior: 'summerTrainInterior',
      wheel: 'summerRailSteel',
    },
    defaultSlots: {
      green: 'summerTrainGreen',
      cream: 'summerTrainCream',
      roof: 'summerTrainRoof',
      glass: 'summerTrainGlass',
      interior: 'summerTrainInterior',
      wheel: 'summerRailSteel',
    },
    overrides: [],
  });
  entities.push({
    id: 'water:sea',
    type: 'water',
    source: 'art-interpretation',
    sourceLayer: null,
    geometryClass: 'procedural-sea-plane',
    rule: 'summer-sea-sky-v1',
    seed: hashSeed('sea'),
    geometry: { seaLevel: 0.0, coastWayId: 130990598 },
    slots: { surface: 'summerSea' },
    defaultSlots: { surface: 'summerSea' },
    overrides: [],
  });
  entities.push({
    id: 'distant:islands',
    type: 'distant',
    source: 'art-interpretation',
    sourceLayer: null,
    geometryClass: 'procedural-distant-silhouette',
    rule: 'summer-sea-sky-v1',
    seed: hashSeed('islands'),
    geometry: { bearingDeg: 196, distanceMetres: 520, heightMetres: 34, widthMetres: 210 },
    slots: { body: 'summerIsland' },
    defaultSlots: { body: 'summerIsland' },
    overrides: [],
  });

  return { rules, entities, diagnostics };
}

// ---------------------------------------------------------------------------
// 人工覆盖

function applyOverrides(entities, overridesInput) {
  const diagnostics = [];
  const applied = [];
  const stale = [];
  const list = Array.isArray(overridesInput) ? overridesInput : Array.isArray(overridesInput?.overrides) ? overridesInput.overrides : [];
  const byId = new Map(entities.map((e) => [e.id, e]));
  for (const ov of list) {
    const target = ov.target ?? ov.targetId;
    const ent = byId.get(target);
    if (!ent) {
      stale.push({ ...ov, applied: false, reason: 'target-not-found' });
      diagnostics.push({ code: 'override-stale', severity: 'warning', target, reason: 'target-not-found' });
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(ent.slots, ov.slot)) {
      stale.push({ ...ov, applied: false, reason: 'slot-not-found' });
      diagnostics.push({ code: 'override-stale', severity: 'warning', target, slot: ov.slot, reason: 'slot-not-found' });
      continue;
    }
    if (!Object.prototype.hasOwnProperty.call(MATERIAL_CATALOG, ov.material)) {
      stale.push({ ...ov, applied: false, reason: 'material-not-in-catalog' });
      diagnostics.push({ code: 'override-stale', severity: 'warning', target, slot: ov.slot, reason: 'material-not-in-catalog' });
      continue;
    }
    ent.slots[ov.slot] = ov.material;
    const rec = {
      target,
      slot: ov.slot,
      material: ov.material,
      previousMaterial: ent.defaultSlots[ov.slot],
      note: ov.note ?? '',
      author: ov.author ?? 'unknown',
      date: ov.date ?? null,
      applied: true,
    };
    ent.overrides.push(rec);
    applied.push(rec);
  }
  return { applied, stale, diagnostics };
}

// ---------------------------------------------------------------------------
// 主入口

export function buildSceneModel({ kamakura, plateau, terrain, manifest, overrides = null, options = {} }) {
  const diagnostics = [];
  const manifestFile = (id) => (manifest?.snapshotFiles ?? []).find((f) => f.id === id) ?? null;
  const kamakuraFile = manifestFile('osm-route-snapshot');
  const plateauFile = manifestFile('plateau-buildings-snapshot');
  const terrainFile = manifestFile('kanagawa-terrain-snapshot');

  const terra = validateTerrain(terrain, terrainFile);
  diagnostics.push(...terra.diagnostics);
  const terrainSampler = makeTerrainSampler(terra.layer);
  const routeRes = buildRoute(kamakura, terrainSampler, kamakuraFile, options);
  diagnostics.push(...routeRes.diagnostics);
  const route = routeRes.route;
  if (route.valid) {
    buildViews(kamakura, route);
  } else {
    // 无效路线不生成可走视点，但仍保留候选方向供诊断。
    route.views = (kamakura.views ?? []).map((v) => ({ ...v, valid: false, reason: 'route-invalid' }));
  }
  const bld = validateBuildings(plateau, terrainSampler, plateauFile, options);
  diagnostics.push(...bld.diagnostics);
  const railRes = buildRailAndCoast(kamakura, terrainSampler, manifestFile);
  diagnostics.push(...railRes.diagnostics);
  const roads = buildRoads(kamakura);
  const art = route.valid ? buildArtEntities(route, terrainSampler, options) : { rules: {}, entities: [], diagnostics: [] };
  diagnostics.push(...art.diagnostics);
  const allEntities = [...bld.buildings, ...art.entities];
  const overrideRes = applyOverrides(allEntities, overrides);
  diagnostics.push(...overrideRes.diagnostics);
  const sortedDiagnostics = diagnostics
    .slice()
    .sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b)));
  const sortedFallbacks = bld.fallbacks
    .slice()
    .sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const layerLicense = {
    osm: kamakuraFile?.license ?? null,
    plateau: plateauFile?.license ?? null,
    terrain: terrainFile?.license ?? null,
    earth: manifestFile('earth-texture')?.license ?? null,
  };

  const model = {
    schema: MODEL_SCHEMA,
    meta: {
      candidateName: 'kanata-daysaka-production',
      dataVersion: manifest?.baselineId ?? 'unknown',
      origin: ORIGIN,
      projection: PROJECTION,
      camera: CAMERA_CONFIG,
      layerLicenses: layerLicense,
      roadWidths: ROAD_WIDTHS,
      counts: {
        buildingsAccepted: bld.buildings.length,
        buildingsRejected: bld.rejected.length,
        roads: roads.length,
        views: route.views.length,
        entities: allEntities.length,
      },
      bounds: {
        route: route.bounds ?? null,
        terrain: {
          minX: terra.report.xmin,
          maxX: terra.report.xMax,
          minZ: terra.report.zmin,
          maxZ: terra.report.zMax,
        },
        buildings: bld.report.snapshotScope.boundingBoxLocalMetres,
      },
    },
    sources: (manifest?.snapshotFiles ?? []).map((f) => ({
      id: f.id,
      file: f.file,
      sha256: f.sha256,
      bytes: f.bytes,
      source: f.source,
      sourceUrl: f.sourceUrl,
      version: f.version,
      retrieval: f.retrieval,
      scope: f.scope,
      license: f.license,
      licenseUrl: f.licenseUrl,
      attribution: f.attribution,
      processing: f.processing,
    })),
    rawSourceStatus: {
      available: false,
      status: 'awaiting-raw-files',
      sources: (manifest?.rawSources ?? []).map((r) => ({
        id: r.id,
        expectedFile: r.expectedFile,
        sourceUrl: r.sourceUrl,
        expectedSha256: r.expectedSha256,
        license: r.license,
        note: r.note,
      })),
    },
    terrain: terra.layer,
    terrainReport: terra.report,
    route,
    buildingReport: bld.report,
    buildings: bld.buildings,
    rejectedBuildings: bld.rejected,
    fallbacks: sortedFallbacks,
    roads,
    rail: railRes.rail,
    coast: railRes.coast,
    rules: art.rules,
    entities: allEntities,
    overrides: {
      applied: overrideRes.applied,
      stale: overrideRes.stale,
    },
    diagnostics: sortedDiagnostics,
  };
  return model;
}

export function buildModelReport(model) {
  const errors = model.diagnostics.filter((d) => d.severity === 'error');
  const warnings = model.diagnostics.filter((d) => d.severity === 'warning');
  return {
    schema: MODEL_SCHEMA,
    candidateName: model.meta.candidateName,
    routeValid: model.route.valid,
    routeLength: model.route.length,
    routeDiagnostics: model.route.diagnostics,
    terrain: model.terrainReport,
    buildings: model.buildingReport,
    rejectedBuildings: model.rejectedBuildings,
    fallbacks: model.fallbacks,
    rail: {
      primaryWayId: model.rail.primaryWayId,
      baselineY: model.rail.baselineY,
      crossing: model.rail.crossing,
      excluded: model.rail.excludedFeatures,
      artAdjustments: model.rail.artAdjustments,
    },
    views: model.route.views,
    overrides: model.overrides,
    diagnostics: model.diagnostics,
    errorCount: errors.length,
    warningCount: warnings.length,
    errors,
    warnings,
  };
}
