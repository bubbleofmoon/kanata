// C13 · 共用地图转换入口（不含任何地名、道路 ID、样片分支）。
// 输入为局部米制地图数据；输出可编辑基础模型摘要、控制点核对与独立风格模板套用结果。

export const STYLE_TEMPLATE = Object.freeze({
  id: 'kanata-lab-style',
  version: '1.0.0',
  description: '固定画风规则：只改材质/配色与允许的植被呈现，不移动地形、道路、建筑或树位。',
  modes: Object.freeze({
    white: { label: '白模', terrain: 0xe6e2d8, road: 0xb9b4a8, building: 0xe9e6df, water: 0xc8d3dc },
    restored: { label: '还原模式', terrain: 0xa8b88a, road: 0x646a70, building: 0xcbbda6, water: 0x7d9bb0 },
    free: { label: '自由演绎模式', terrain: 0xa3b985, road: 0x5f666d, building: 0xd2c2a8, water: 0x789ab2 },
  }),
  speciesForms: Object.freeze({
    keyaki: { form: 'broadleaf', color: 0x4f8b54, blossom: false },
    momiji: { form: 'small-maple', color: 0xc96b3d, blossom: false },
    pine: { form: 'conifer', color: 0x3d6e4f, blossom: false },
  }),
  unknownSpeciesPolicy: '不自动补花木；还原模式留空，未知种类以无花普通阔叶表示时可标明演绎',
});

const round = (n, d = 4) => (Number.isFinite(n) ? Number(n.toFixed(d)) : n);
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

export function terrainSampler(terrain) {
  const rows = terrain.rows;
  const cols = rows[0]?.length || 0;
  return (x, z) => {
    const u = clamp((x - terrain.xmin) / terrain.step, 0, cols - 1.001);
    const v = clamp((z - terrain.zmin) / terrain.step, 0, rows.length - 1.001);
    const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
    const get = (di, dj) => {
      const val = rows[j + dj]?.[i + di];
      return val == null ? null : val;
    };
    const samples = [
      [get(0, 0), (1 - fx) * (1 - fz)], [get(1, 0), fx * (1 - fz)],
      [get(0, 1), (1 - fx) * fz], [get(1, 1), fx * fz],
    ];
    let s = 0, w = 0;
    for (const [val, wt] of samples) if (val != null) { s += val * wt; w += wt; }
    return w > 0.05 ? s / w : null;
  };
}

function distToSegment(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  const t = L2 ? clamp(((px - a[0]) * dx + (pz - a[1]) * dz) / L2, 0, 1) : 0;
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}
function pointInPoly(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function polylineLength(pts) {
  let L = 0;
  for (let i = 1; i < pts.length; i++) L += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
  return L;
}
function sampleAlong(pts, s) {
  let acc = 0;
  for (let i = 1; i < pts.length; i++) {
    const seg = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (s <= acc + seg || i === pts.length - 1) {
      const t = seg > 1e-9 ? clamp((s - acc) / seg, 0, 1) : 0;
      return [
        pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t,
        pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t,
      ];
    }
    acc += seg;
  }
  return pts[0];
}
function nearestRoad(map, x, z) {
  let best = { distance: Infinity, roadId: null, width: null };
  for (const r of map.roads) {
    for (let i = 1; i < r.points.length; i++) {
      const d = distToSegment(x, z, r.points[i - 1], r.points[i]);
      if (d < best.distance) best = { distance: d, roadId: r.id, width: r.widthM };
    }
  }
  return best;
}
function walkableAt(map, x, z, margin = 0.15, maxSlope = 0.45) {
  const b = map.bounds;
  if (x < b.minX + 0.2 || x > b.maxX - 0.2 || z < b.minZ + 0.2 || z > b.maxZ - 0.2) return false;
  for (const bld of map.buildings) if (pointInPoly(x, z, bld.footprint)) return false;
  const nr = nearestRoad(map, x, z);
  if (!nr.roadId || nr.distance > nr.width / 2 - margin) return false;
  const h = map.sampleTerrain(x, z);
  const hx = map.sampleTerrain(x + 0.5, z), hz = map.sampleTerrain(x, z + 0.5);
  if (h == null || hx == null || hz == null) return false;
  const slope = Math.hypot(hx - h, hz - h) / 0.5;
  return slope <= maxSlope;
}

export function convertMap(input, style = STYLE_TEMPLATE) {
  const t0 = performance.now();
  const sampleTerrain = terrainSampler(input.terrain);
  const bounds = { ...input.terrain.bounds };
  const map = {
    id: input.id,
    label: input.label,
    factClass: input.factClass,
    license: input.license,
    attribution: input.attribution,
    frame: input.frame,
    units: 'm',
    sampleTerrain,
    bounds,
    roads: input.roads.map((r) => ({ id: r.id, kind: r.kind, widthM: r.widthM, points: r.points.map((p) => [Number(p[0]), Number(p[1])]) })),
    buildings: input.buildings.map((b) => ({ id: b.id, base: b.base, height: b.height, footprint: b.footprint.map((p) => [Number(p[0]), Number(p[1])]) })),
  };
  const terrainStats = (() => {
    const rows = input.terrain.rows;
    let min = Infinity, max = -Infinity, nulls = 0;
    for (const row of rows) for (const v of row) {
      if (v == null) { nulls++; continue; }
      min = Math.min(min, v); max = Math.max(max, v);
    }
    return { rows: rows.length, cols: rows[0]?.length || 0, minH: round(min), maxH: round(max), nullCells: nulls, stepM: input.terrain.step };
  })();
  // 道路图与连通性
  const roadSegments = [];
  for (const r of map.roads) for (let i = 1; i < r.points.length; i++) roadSegments.push({ roadId: r.id, a: r.points[i - 1], b: r.points[i] });
  const endpoints = [];
  for (const r of map.roads) {
    endpoints.push({ roadId: r.id, end: 'start', p: r.points[0] });
    endpoints.push({ roadId: r.id, end: 'end', p: r.points[r.points.length - 1] });
  }
  const firstEndpointOfRoad = new Map();
  endpoints.forEach((e, i) => {
    if (!firstEndpointOfRoad.has(e.roadId)) firstEndpointOfRoad.set(e.roadId, i);
  });
  const parent = endpoints.map((_, i) => i);
  const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  const union = (a, b) => { const ra = find(a), rb = find(b); if (ra !== rb) parent[ra] = rb; };
  // 同一条道路的起终点通过道路本身连通
  for (let i = 0; i < endpoints.length; i += 2) union(i, i + 1);
  for (let i = 0; i < endpoints.length; i++)
    for (let j = i + 1; j < endpoints.length; j++)
      if (Math.hypot(endpoints[i].p[0] - endpoints[j].p[0], endpoints[i].p[1] - endpoints[j].p[1]) <= 0.75) union(i, j);
  // T 形接入：端点落在另一条道路线段上（<=0.75 米）视为连通
  for (let i = 0; i < endpoints.length; i++) {
    for (const r of map.roads) {
      if (r.id === endpoints[i].roadId) continue;
      for (let k = 1; k < r.points.length; k++) {
        if (distToSegment(endpoints[i].p[0], endpoints[i].p[1], r.points[k - 1], r.points[k]) <= 0.75) {
          union(i, firstEndpointOfRoad.get(r.id));
          break;
        }
      }
    }
  }
  const components = new Set(endpoints.map((_, i) => find(i)));
  const route = input.route;
  const routePts = route.points.map((p) => [Number(p[0]), Number(p[1])]);
  const routeLength = round(polylineLength(routePts), 6);
  const routeProfile = (() => {
    const samples = 64, out = [];
    for (let k = 0; k <= samples; k++) {
      const p = sampleAlong(routePts, (routeLength * k) / samples);
      out.push({ s: round((routeLength * k) / samples, 3), x: round(p[0]), z: round(p[1]), h: round(sampleTerrain(p[0], p[1]), 3) });
    }
    let maxGrade = 0;
    for (let k = 1; k < out.length; k++) {
      const ds = out[k].s - out[k - 1].s;
      const dh = out[k].h - out[k - 1].h;
      if (Math.abs(ds) > 1e-6 && Number.isFinite(dh)) maxGrade = Math.max(maxGrade, Math.abs(dh / ds));
    }
    return { samples: out.length, maxGrade: round(maxGrade), profile: out };
  })();
  const viewpoints = (input.viewpoints || []).map((v) => {
    const h = sampleTerrain(v.x, v.z);
    return { ...v, y: round(h), walkable: walkableAt(map, v.x, v.z) };
  });
  // 建筑贴地与轮廓
  const buildings = map.buildings.map((b) => {
    const hs = b.footprint.map(([x, z]) => sampleTerrain(x, z)).filter((v) => v != null);
    const meanH = hs.length ? hs.reduce((s, v) => s + v, 0) / hs.length : null;
    const centroid = [
      round(b.footprint.reduce((s, p) => s + p[0], 0) / b.footprint.length),
      round(b.footprint.reduce((s, p) => s + p[1], 0) / b.footprint.length),
    ];
    return {
      ...b,
      centroid,
      vertexCount: b.footprint.length,
      ground: { min: hs.length ? round(Math.min(...hs)) : null, max: hs.length ? round(Math.max(...hs)) : null, mean: meanH == null ? null : round(meanH) },
      baseMinusGroundMean: meanH == null ? null : round(b.base - meanH),
      baseRange: [round(b.base), round(b.base + b.height)],
    };
  });
  // 控制点核对
  const controlResults = (input.controlPoints || []).map((cp) => {
    const nr = nearestRoad(map, cp.x, cp.z);
    const h = sampleTerrain(cp.x, cp.z);
    const walkable = walkableAt(map, cp.x, cp.z);
    const result = { id: cp.id, kind: cp.kind, x: cp.x, z: cp.z, height: round(h), nearestRoadId: nr.roadId, nearestRoadDistanceM: round(nr.distance), walkable };
    let ok = true;
    if (cp.kind === 'span' && cp.to) {
      const dist = Math.hypot(cp.to[0] - cp.x, cp.to[1] - cp.z);
      const h2 = sampleTerrain(cp.to[0], cp.to[1]);
      const dh = h2 == null || h == null ? null : h2 - h;
      result.measuredDistanceM = round(dist);
      result.measuredHeightDeltaM = dh == null ? null : round(dh);
      result.measuredSlope = dh == null ? null : round(dh / dist);
      if (cp.expect?.distanceM != null) ok = ok && Math.abs(result.measuredDistanceM - cp.expect.distanceM) <= 0.01;
      if (cp.expect?.heightDeltaM != null) ok = ok && Math.abs(result.measuredHeightDeltaM - cp.expect.heightDeltaM) <= 0.02;
      if (cp.expect?.slope != null) ok = ok && Math.abs(result.measuredSlope - cp.expect.slope) <= 0.005;
    }
    if (cp.kind === 'road') {
      if (cp.expect?.walkable != null) ok = ok && result.walkable === cp.expect.walkable;
      if (cp.expect?.maxRoadDistanceM != null) ok = ok && result.nearestRoadDistanceM <= cp.expect.maxRoadDistanceM;
      if (cp.expect?.roadId != null) ok = ok && result.nearestRoadId === cp.expect.roadId;
    }
    if (cp.kind === 'off-road') {
      if (cp.expect?.walkable != null) ok = ok && result.walkable === cp.expect.walkable;
    }
    if (cp.kind === 'building') {
      const b = map.buildings.find((q) => q.id === cp.expect?.buildingId);
      result.buildingFound = !!b;
      if (b) {
        result.footprintContainsPoint = pointInPoly(cp.x, cp.z, b.footprint);
        if (cp.expect.height != null) ok = ok && Math.abs(b.height - cp.expect.height) <= 0.001;
        if (cp.expect.base != null) ok = ok && Math.abs(b.base - cp.expect.base) <= 0.001;
        if (cp.expect.footprintContainsPoint != null) ok = ok && result.footprintContainsPoint === cp.expect.footprintContainsPoint;
      } else ok = false;
    }
    result.ok = ok;
    return result;
  });
  // 风格/布景模式：植被位置来自地图依据；未知种类不自动补花，切模式不改位置
  const vegetation = (input.vegetationEvidence || []).map((v) => {
    const formDef = v.species ? style.speciesForms[v.species] : null;
    return {
      id: v.id, x: v.x, z: v.z, y: round(sampleTerrain(v.x, v.z)),
      species: v.species || null,
      evidence: v.evidence,
      knownSpecies: !!formDef,
      form: formDef?.form || 'unknown-blank',
      color: formDef?.color ?? null,
      bloom: formDef?.blossom ?? false,
    };
  });
  const modes = {};
  for (const [mode, palette] of Object.entries(style.modes)) {
    let present;
    if (mode === 'white') present = [];
    else if (mode === 'restored') present = vegetation.filter((v) => v.knownSpecies && v.evidence !== 'author-specified');
    else present = vegetation.filter((v) => v.knownSpecies && v.evidence !== 'unknown');
    modes[mode] = {
      label: palette.label,
      palette: { ...palette },
      vegetation: present.map((v) => ({ id: v.id, x: v.x, z: v.z, y: v.y, species: v.species, form: v.form, color: v.color, bloom: v.bloom, evidence: v.evidence })),
      omittedVegetation: vegetation.filter((v) => !present.includes(v)).map((v) => ({ id: v.id, reason: v.species == null ? 'species-unknown-leave-blank' : v.evidence === 'author-specified' ? 'author-specified-only-in-free' : 'not-in-mode' })),
      decorations: (input.authorDecorations || []).filter((d) => d.mode === mode).map((d) => ({ ...d })),
      staysInPlace: true,
    };
  }
  const missingLabels = {};
  for (const b of map.buildings) if (b.id === '__none__') missingLabels;
  const output = {
    schema: 'kanata.geodata.converted-map/1',
    id: map.id, label: map.label, factClass: map.factClass, license: map.license, attribution: map.attribution,
    frame: map.frame, units: map.units, bounds,
    style: { id: style.id, version: style.version, frozen: true },
    terrain: terrainStats,
    roads: map.roads.map((r) => ({ id: r.id, kind: r.kind, widthM: r.widthM, pointCount: r.points.length, lengthM: round(polylineLength(r.points)), points: r.points, heightProfile: r.points.map(([x, z]) => ({ x, z, h: round(sampleTerrain(x, z)) })) })),
    roadGraph: { segmentCount: roadSegments.length, endpointCount: endpoints.length, connectedComponents: components.size, connected: components.size === 1, snapToleranceM: 0.75 },
    route: { id: route.id, pointCount: routePts.length, lengthM: routeLength, points: routePts, maxGrade: routeProfile.maxGrade, profile: routeProfile.profile },
    viewpoints,
    buildings,
    controls: controlResults,
    vegetation,
    modes,
    localeNotes: input.localeNotes || {},
    missingInputs: input.missingInputs || [],
    timingMs: round(performance.now() - t0, 2),
  };
  return output;
}

export function checkModesNoForbidden(output, forbiddenTokens) {
  const json = JSON.stringify(output.modes);
  return forbiddenTokens.filter((tok) => json.toLowerCase().includes(tok.toLowerCase()));
}
