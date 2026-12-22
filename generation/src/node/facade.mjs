// 建筑外壳与临街立面规则：轮廓剖分、短边素墙、凹角、屋面回退、门窗/入口/阳台与人工校正应用。
import {
  MeshParts,
  cleanPolygon,
  nearestOnPolyline,
  pointInPolygon,
  polygonEdges,
  signedArea2D,
  triangulatePolygon,
} from './geom.mjs';
import { clamp, hash32, rngFrom, round } from './util.mjs';
import { sampleGround } from './map-common.mjs';

export const FACADE_RULES = {
  cornerMargin: 0.45,
  minEdgeLengthForModules: 1.0,
  minUsableForModule: 0.95,
  minEntranceWidth: 2.2,
  streetFrontageMaxMetres: 18.0,
  facingDotMin: 0.1,
  minFloorHeight: 3.0,
  windowTargetBay: 2.35,
  windowMaxWidth: 1.55,
  windowHeightFactor: 0.42,
  maxGroundAboveBase: 0.35,
  maxGroundBelowBase: 1.5,
  frameDepthDefault: 0.14,
  frameBarDefault: 0.12,
  balconyMinWidth: 5.0,
  balconyProbability: 0.42,
};

function edgeKey(buildingId, edge) {
  const h = hash32(
    `${round(edge.a[0], 4)},${round(edge.a[1], 4)}|${round(edge.b[0], 4)},${round(edge.b[1], 4)}`
  )
    .toString(16)
    .padStart(8, '0');
  return `e${edge.index}-${h}`;
}

export function analyzeFootprint(footprint) {
  const poly = cleanPolygon(footprint);
  const area = signedArea2D(poly);
  const edges = polygonEdges(poly);
  const shortEdges = edges.filter((e) => e.length < 1.0);
  let concave = false;
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[(i - 1 + poly.length) % poly.length];
    const p1 = poly[i];
    const p2 = poly[(i + 1) % poly.length];
    const cr = (p1[0] - p0[0]) * (p2[1] - p1[1]) - (p1[1] - p0[1]) * (p2[0] - p1[0]);
    if (Math.abs(cr) > 1e-4 && Math.sign(cr) !== Math.sign(area)) concave = true;
  }
  const cx = poly.reduce((s, p) => s + p[0], 0) / poly.length;
  const cz = poly.reduce((s, p) => s + p[1], 0) / poly.length;
  let fanUnsafe = false;
  for (let j = 0; j < poly.length; j++) {
    const [x, z] = poly[j];
    const [xx, zz] = poly[(j + 1) % poly.length];
    if (((xx - x) * (cz - z) - (zz - z) * (cx - x)) * area < 0) fanUnsafe = true;
  }
  return {
    poly,
    area: Math.max(0, Math.abs(area)),
    edges,
    shortEdges,
    concave,
    fanUnsafe,
    centroid: [cx, cz],
    centroidInside: pointInPolygon(cx, cz, poly),
  };
}

function nearestRoadInfo(model, x, z) {
  let best = null;
  for (const road of model.roads) {
    const near = nearestOnPolyline(x, z, road.points, road.distances);
    const gap = near.distance - road.width / 2;
    if (!best || gap < best.gap) best = { gap, road, near };
  }
  if (model.routes?.[0]) {
    const route = model.routes[0].route;
    const near = nearestOnPolyline(x, z, route.points, route.distances);
    const gap = near.distance - route.width / 2;
    if (!best || gap < best.gap) best = { gap, road: { id: route.id, width: route.width }, near };
  }
  return best;
}

function makeBox(parts, material, category, center, ax, ay, az, w, h, d, extraSkip = null) {
  // 立面构件贴在实墙上，朝墙一侧（局部 -Z）的背面不可见，省略以减少顶点。
  parts.addBox(material, category, center, ax, ay, az, w, h, d, ['-Z', ...(extraSkip || [])]);
}

function buildModuleGeometry(plan, edge, building, model, parts) {
  const { a, b, length, tangent, outward } = edge;
  const midX = (a[0] + b[0]) / 2;
  const midZ = (a[1] + b[1]) / 2;
  const ax = [tangent[0], 0, tangent[1]];
  const ay = [0, 1, 0];
  const az = [outward[0], 0, outward[1]];
  const point = (u, y, d) => [midX + tangent[0] * u + outward[0] * d, y, midZ + tangent[1] * u + outward[1] * d];
  const p = plan.params;
  const base = building.base;
  const floorPitch = plan.floorPitch;
  const floorY = base + plan.floor * floorPitch;
  const u = plan.uOffset;
  const bar = p.frameBar;
  const depth = p.frameDepth;
  if (plan.kind === 'balcony') {
    const w = plan.width;
    const d = 0.9;
    const slabY = floorY - 0.09;
    makeBox(parts, 'stone', 'stone', point(u, slabY, d / 2), ax, ay, az, w, 0.12, d);
    const railY = floorY + 0.82;
    makeBox(parts, 'trim', 'trim', point(u, railY, d - 0.03), ax, ay, az, w, 0.06, 0.06);
    makeBox(parts, 'trim', 'trim', point(u - w / 2 + 0.03, floorY + 0.42, d - 0.03), ax, ay, az, 0.06, 0.84, 0.06);
    makeBox(parts, 'trim', 'trim', point(u + w / 2 - 0.03, floorY + 0.42, d - 0.03), ax, ay, az, 0.06, 0.84, 0.06);
    for (let k = 1; k <= 3; k++) {
      const uu = u - w / 2 + (w * k) / 4;
      makeBox(parts, 'trim', 'trim', point(uu, floorY + 0.42, d - 0.03), ax, ay, az, 0.035, 0.78, 0.035);
    }
    return;
  }
  if (plan.kind === 'window') {
    const w = plan.width;
    const h = plan.height;
    const cy = floorY + plan.centerV;
    // 玻璃略贴墙外，窗框向外出挑形成遮挡与层次。
    parts.addFrontQuad('glass', 'glass', point(u, cy, 0.055), ax, ay, az, w, h);
    // 四边框
    makeBox(parts, 'trim', 'trim', point(u - w / 2 - bar / 2, cy, depth / 2), ax, ay, az, bar, h + bar, depth, ['+Y', '-Y']);
    makeBox(parts, 'trim', 'trim', point(u + w / 2 + bar / 2, cy, depth / 2), ax, ay, az, bar, h + bar, depth, ['+Y', '-Y']);
    makeBox(parts, 'trim', 'trim', point(u, cy + h / 2 + bar / 2, depth / 2), ax, ay, az, w + 2 * bar, bar, depth, ['+X', '-X']);
    makeBox(parts, 'trim', 'trim', point(u, cy - h / 2 - bar / 2, depth / 2), ax, ay, az, w + 2 * bar, bar, depth, ['+X', '-X']);
    // 窗台
    makeBox(
      parts,
      'trim',
      'trim',
      point(u, cy - h / 2 - bar - 0.04, depth / 2 + 0.03),
      ax,
      ay,
      az,
      w + 2 * bar + 0.14,
      0.08,
      depth + 0.12,
      ['+X', '-X', '-Y']
    );
    // 中梃
    parts.addFrontQuad('trim', 'trim', point(u, cy, depth * 0.82), ax, ay, az, 0.045, h);
    if (p.awning) {
      const ay2 = cy + h / 2 + bar + 0.16;
      makeBox(parts, 'trim', 'trim', point(u, ay2, 0.34), ax, ay, az, w + 0.55, 0.07, 0.68);
      makeBox(parts, 'trim', 'trim', point(u, ay2 - 0.1, 0.66), ax, ay, az, w + 0.55, 0.16, 0.06);
    }
    return;
  }
  // 入口
  const dw = plan.width;
  const dh = plan.height;
  const bottom = floorY + 0.02;
  const cy = bottom + dh / 2;
  makeBox(parts, 'trim', 'trim', point(u - dw / 2 - bar / 2, cy, depth / 2), ax, ay, az, bar, dh + bar, depth);
  makeBox(parts, 'trim', 'trim', point(u + dw / 2 + bar / 2, cy, depth / 2), ax, ay, az, bar, dh + bar, depth);
  makeBox(parts, 'trim', 'trim', point(u, bottom + dh + bar / 2 + 0.02, depth / 2), ax, ay, az, dw + 2 * bar, bar, depth);
  parts.addFrontQuad('door', 'door', point(u, cy, 0.06), ax, ay, az, dw, dh);
  makeBox(parts, 'trim', 'trim', point(u + dw * 0.32, bottom + dh * 0.5, 0.105), ax, ay, az, 0.055, 0.42, 0.055);
  parts.addFrontQuad('glass', 'glass', point(u, cy + dh * 0.14, 0.075), ax, ay, az, dw * 0.62, dh * 0.38);
  const groundMid = sampleGround(model.terrain, point(0, 0, 0)[0], point(0, 0, 0)[2]).h;
  const drop = base - groundMid;
  if (Number.isFinite(drop) && drop > 0.12) {
    const steps = clamp(Math.ceil(drop / 0.16), 1, 5);
    for (let k = 0; k < steps; k++) {
      const sy = bottom - 0.08 - k * 0.16;
      makeBox(parts, 'stone', 'stone', point(u, sy, 0.34 + k * 0.3), ax, ay, az, dw + 0.5, 0.16, 0.32);
    }
  }
  if (p.awning) {
    const ay2 = bottom + dh + bar + 0.2;
    makeBox(parts, 'trim', 'trim', point(u, ay2, 0.36), ax, ay, az, dw + 0.6, 0.08, 0.72);
    makeBox(parts, 'trim', 'trim', point(u, ay2 - 0.11, 0.7), ax, ay, az, dw + 0.6, 0.18, 0.06);
  }
}

// 生成一栋楼的外壳与立面模块几何，返回对象与检查记录。
export function buildBuilding(building, model, { masterSeed = 20261220, corrections = [] } = {}) {
  const analysis = analyzeFootprint(building.footprint);
  const poly = analysis.poly;
  const { area, edges, centroid, centroidInside, fanUnsafe } = analysis;
  const top = building.base + building.height;
  const r = rngFrom(masterSeed, 'building-rule', building.id);
  const roofRise = Math.min(1.6, Math.max(0.6, building.height * 0.22));
  const usePyramid = building.height > 5 && !fanUnsafe && centroidInside;
  const roofType = usePyramid ? 'pyramid' : 'flat';
  const eave = usePyramid ? top - roofRise : top;
  const wallHeight = eave - building.base;
  let roofReason = 'flat_rule';
  if (fanUnsafe) roofReason = 'fan_unsafe_contour_triangulated_flat';
  else if (!centroidInside) roofReason = 'centroid_outside_flat';
  else if (building.height <= 5) roofReason = 'low_building_flat';
  else roofReason = 'safe_fan_pyramid';

  const shellParts = new MeshParts();
  const roofTriangles = [];
  // 墙体：每条边都保留，包含短边和凹角，统一一套外壳。
  let roofArea = 0;
  let roofOutside = 0;
  for (const edge of edges) {
    const [x, z] = edge.a;
    const [xx, zz] = edge.b;
    const ga = sampleGround(model.terrain, x, z).h;
    const gb = sampleGround(model.terrain, xx, zz).h;
    const bottom = Math.min(
      building.base - 0.632,
      (Number.isFinite(ga) ? ga : building.base) - 1.5,
      (Number.isFinite(gb) ? gb : building.base) - 1.5
    );
    const n = [edge.outward[0], 0, edge.outward[1]];
    shellParts.addQuad(
      'wall',
      'wall',
      [x, bottom, z],
      [xx, bottom, zz],
      [xx, eave, zz],
      [x, eave, z],
      n
    );
  }
  if (!usePyramid) {
    const tris = triangulatePolygon(poly);
    for (const [i, j, k] of tris) {
      const a = [poly[i][0], eave, poly[i][1]];
      const b = [poly[j][0], eave, poly[j][1]];
      const c = [poly[k][0], eave, poly[k][1]];
      const cr = [
        (b[1] - a[1]) * (c[2] - a[2]) - (b[2] - a[2]) * (c[1] - a[1]),
        (b[2] - a[2]) * (c[0] - a[0]) - (b[0] - a[0]) * (c[2] - a[2]),
        (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]),
      ];
      const A2 = Math.hypot(...cr) / 2;
      roofArea += A2;
      shellParts.addTri('roof', 'roof', a, b, c, [0, 1, 0]);
      roofTriangles.push({ type: 'flat', centroid: [(a[0] + b[0] + c[0]) / 3, (a[2] + b[2] + c[2]) / 3], area: A2 });
      const inside = pointInPolygon(
        (a[0] + b[0] + c[0]) / 3,
        (a[2] + b[2] + c[2]) / 3,
        poly,
        1e-4
      );
      if (!inside) roofOutside++;
    }
  } else {
    const apex = [centroid[0], top, centroid[1]];
    for (const edge of edges) {
      const a = [edge.a[0], eave, edge.a[1]];
      const b = [edge.b[0], eave, edge.b[1]];
      let nx = (b[1] - a[1]) * (apex[2] - a[2]) - (b[2] - a[2]) * (apex[1] - a[1]);
      let ny = (b[2] - a[2]) * (apex[0] - a[0]) - (b[0] - a[0]) * (apex[2] - a[2]);
      let nz = (b[0] - a[0]) * (apex[1] - a[1]) - (b[1] - a[1]) * (apex[0] - a[0]);
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const len = Math.hypot(nx, ny, nz) || 1;
      const A2 = len / 2;
      roofArea += A2;
      shellParts.addTri('roof', 'roof', a, b, apex, [nx / len, ny / len, nz / len]);
      roofTriangles.push({
        type: 'pyramid',
        centroid: [(a[0] + b[0] + apex[0]) / 3, (a[2] + b[2] + apex[2]) / 3],
        area: A2,
      });
      if (!pointInPolygon((a[0] + b[0] + apex[0]) / 3, (a[2] + b[2] + apex[2]) / 3, poly, 1e-4))
        roofOutside++;
    }
  }

  // 临街边判定：面朝最近道路且距离在阈值内。
  const streetEdges = [];
  const fallbackReasons = [];
  const edgeInfos = edges.map((edge) => {
    const eid = edgeKey(building.id, edge);
    const info = nearestRoadInfo(model, edge.midpoint[0], edge.midpoint[1]);
    let facingDot = 0;
    let streetFacing = false;
    if (info) {
      const vx = info.near.x - edge.midpoint[0];
      const vz = info.near.z - edge.midpoint[1];
      const d = Math.hypot(vx, vz);
      facingDot = d > 1e-6 ? (edge.outward[0] * vx + edge.outward[1] * vz) / d : 1;
      streetFacing = info.gap <= FACADE_RULES.streetFrontageMaxMetres && facingDot >= FACADE_RULES.facingDotMin;
    }
    const areaSign = signedArea2D(poly);
    return {
      edge,
      edgeId: eid,
      length: edge.length,
      streetFacing,
      facingDot: round(facingDot, 4),
      frontageGap: info ? round(info.gap, 4) : null,
      nearestRoadId: info?.road?.id || null,
      areaSign,
    };
  });
  for (const info of edgeInfos) if (info.streetFacing) streetEdges.push(info);
  streetEdges.sort((a, b) => {
    const ag = a.frontageGap ?? 999,
      bg = b.frontageGap ?? 999;
    if (Math.abs(ag - bg) > 1e-6) return ag - bg;
    if (Math.abs(b.length - a.length) > 1e-6) return b.length - a.length;
    return a.edge.index - b.edge.index;
  });

  // 入口候选：足宽、朝向街道、门槛高差在允许范围内。
  let entranceEdge = null;
  let entranceFallback = null;
  const thresholdChecks = streetEdges.map((info) => {
    const gm = sampleGround(model.terrain, info.edge.midpoint[0], info.edge.midpoint[1]).h;
    const delta = Number.isFinite(gm) ? gm - building.base : null;
    info.thresholdDelta = delta;
    const usable = info.length - 2 * FACADE_RULES.cornerMargin;
    const tooNarrow = info.length < FACADE_RULES.minEdgeLengthForModules || usable < FACADE_RULES.minEntranceWidth;
    const buried = delta != null && delta > FACADE_RULES.maxGroundAboveBase;
    const tooHigh = delta != null && delta < -FACADE_RULES.maxGroundBelowBase;
    const ok = !tooNarrow && !buried && !tooHigh;
    return { edgeId: info.edgeId, edgeIndex: info.edge.index, length: round(info.length, 3), thresholdDelta: delta == null ? null : round(delta, 3), ok, reason: tooNarrow ? 'too_narrow' : buried ? 'ground_above_floor' : tooHigh ? 'floor_too_high' : null };
  });
  for (const info of streetEdges) {
    const chk = thresholdChecks.find((c) => c.edgeId === info.edgeId);
    if (chk?.ok) {
      entranceEdge = info;
      break;
    }
  }
  if (!entranceEdge) {
    if (!streetEdges.length) entranceFallback = 'no_street_facing_edge';
    else if (thresholdChecks.every((c) => c.reason === 'too_narrow')) entranceFallback = 'insufficient_margin_for_entrance';
    else if (thresholdChecks.some((c) => c.reason === 'ground_above_floor')) entranceFallback = 'threshold_above_floor';
    else if (thresholdChecks.some((c) => c.reason === 'floor_too_high')) entranceFallback = 'threshold_too_high';
    else entranceFallback = 'no_suitable_entrance_edge';
  }

  // 立面模块规划。
  const modulePlans = [];
  const facadeEdgeReports = [];
  for (const info of edgeInfos) {
    const e = info.edge;
    const existing = [];
    if (!info.streetFacing) {
      facadeEdgeReports.push({ edgeId: info.edgeId, edgeIndex: e.index, length: round(e.length, 3), streetFacing: false, modules: 0, reason: 'not_street_facing' });
      continue;
    }
    if (e.length < FACADE_RULES.minEdgeLengthForModules) {
      fallbackReasons.push(`short_edge:${info.edgeId}`);
      facadeEdgeReports.push({ edgeId: info.edgeId, edgeIndex: e.index, length: round(e.length, 3), streetFacing: true, modules: 0, reason: 'short_edge_plain_wall' });
      continue;
    }
    const usable = e.length - 2 * FACADE_RULES.cornerMargin;
    if (usable < FACADE_RULES.minUsableForModule) {
      fallbackReasons.push(`insufficient_margin:${info.edgeId}`);
      facadeEdgeReports.push({ edgeId: info.edgeId, edgeIndex: e.index, length: round(e.length, 3), streetFacing: true, modules: 0, reason: 'insufficient_margin_plain_wall' });
      continue;
    }
    const floors = Math.max(1, Math.floor(wallHeight / FACADE_RULES.minFloorHeight));
    const floorPitch = wallHeight / floors;
    const n = Math.max(1, Math.floor(usable / FACADE_RULES.windowTargetBay));
    const bay = usable / n;
    const winW = Math.min(FACADE_RULES.windowMaxWidth, Math.max(0.6, bay * 0.62));
    const winH = Math.min(1.4, floorPitch * FACADE_RULES.windowHeightFactor);
    const isEntranceEdge = entranceEdge && entranceEdge.edgeId === info.edgeId;
    const doorSlot = isEntranceEdge ? Math.floor((n - 1) / 2) : -1;
    for (let floor = 0; floor < floors; floor++) {
      for (let slot = 0; slot < n; slot++) {
        const uOffset = -usable / 2 + (slot + 0.5) * bay;
        const isEntrance = isEntranceEdge && floor === 0 && slot === doorSlot;
        const moduleId = `${building.id}/${info.edgeId}/f${floor}/s${slot}`;
        const baseParams = {
          frameDepth: FACADE_RULES.frameDepthDefault,
          frameBar: FACADE_RULES.frameBarDefault,
          awning: false,
        };
        const plan = {
          moduleId,
          buildingId: building.id,
          edgeId: info.edgeId,
          edgeIndex: e.index,
          floor,
          slot,
          floorPitch,
          uOffset,
          kind: isEntrance ? 'entrance' : 'window',
          baseKind: isEntrance ? 'entrance' : 'window',
          width: isEntrance ? Math.min(1.25, winW * 1.05) : winW,
          height: isEntrance ? Math.min(2.25, floorPitch * 0.72) : winH,
          centerV: isEntrance ? 0 : (0.55 * floorPitch),
          params: baseParams,
          originalParams: { ...baseParams, kind: isEntrance ? 'entrance' : 'window', width: isEntrance ? Math.min(1.25, winW * 1.05) : winW, height: isEntrance ? Math.min(2.25, floorPitch * 0.72) : winH },
          correctionId: null,
          edge: e,
          info,
        };
        modulePlans.push(plan);
        existing.push(moduleId);
      }
    }
    // 阳台：仅宽临街边、两层以上，按稳定种子决定。
    if (e.length >= FACADE_RULES.balconyMinWidth && floors >= 2) {
      const rb = rngFrom(masterSeed, 'balcony', building.id, info.edgeId);
      if (rb() < FACADE_RULES.balconyProbability) {
        const moduleId = `${building.id}/${info.edgeId}/balcony`;
        const bplan = {
          moduleId,
          buildingId: building.id,
          edgeId: info.edgeId,
          edgeIndex: e.index,
          floor: 1,
          floorPitch,
          uOffset: 0,
          kind: 'balcony',
          baseKind: 'balcony',
          width: Math.min(4.4, e.length - 1.0),
          height: 0.9,
          centerV: 0,
          params: {},
          originalParams: {},
          correctionId: null,
          edge: e,
          info,
        };
        modulePlans.push(bplan);
        existing.push(moduleId);
      }
    }
    facadeEdgeReports.push({ edgeId: info.edgeId, edgeIndex: e.index, length: round(e.length, 3), streetFacing: true, modules: existing.length, reason: 'modules' });
  }

  // 人工校正：只在稳定 moduleId 上覆盖参数，不改种子、不移动其他模块。
  const appliedByModule = new Map();
  for (const corr of corrections) {
    const t = corr.target || {};
    if (t.buildingId !== building.id) continue;
    const plan = modulePlans.find((p) => p.moduleId === t.moduleId && p.edgeId === t.edgeId);
    if (!plan) continue;
    if (plan.kind === 'balcony') continue;
    const nv = corr.new || {};
    const effective = { ...plan.params };
    if (nv.kind && (nv.kind === 'window' || nv.kind === 'entrance') && nv.kind !== plan.kind) {
      plan.kind = nv.kind;
      if (nv.kind === 'entrance') {
        plan.width = Math.min(1.25, Math.max(1.0, plan.width * 1.02));
        plan.height = Math.min(2.25, plan.floorPitch * 0.72);
        plan.centerV = 0;
      } else {
        plan.height = Math.min(1.4, plan.floorPitch * FACADE_RULES.windowHeightFactor);
        plan.centerV = 0.55 * plan.floorPitch;
      }
    }
    if (Number.isFinite(nv.frameDepth) && nv.frameDepth > 0) effective.frameDepth = nv.frameDepth;
    if (Number.isFinite(nv.frameBar) && nv.frameBar > 0) effective.frameBar = nv.frameBar;
    if (nv.awning === true) effective.awning = true;
    if (nv.awning === false) effective.awning = false;
    if (Number.isFinite(nv.widthScale) && nv.widthScale > 0) {
      const scale = clamp(nv.widthScale, 0.5, 1.4);
      plan.width *= scale;
      plan.height *= scale;
    }
    plan.params = effective;
    plan.correctionId = corr.id;
    plan.correctionRecord = corr;
    appliedByModule.set(plan.moduleId, corr);
  }

  // 生成模块对象几何。
  const moduleObjects = [];
  for (const plan of modulePlans) {
    const parts = new MeshParts();
    buildModuleGeometry(plan, plan.edge, building, model, parts);
    const extras = {
      id: `facade:${plan.moduleId}`,
      layer: 'facade',
      kind: 'facade-module',
      buildingId: building.id,
      moduleId: plan.moduleId,
      edgeId: plan.edgeId,
      edgeIndex: plan.edgeIndex,
      floor: plan.floor,
      slot: plan.slot ?? null,
      moduleKind: plan.kind,
      baseKind: plan.baseKind,
      source: plan.correctionId ? `correction:${plan.correctionId}` : 'facade-rule',
      correctionId: plan.correctionId,
      originalValue: plan.correctionId ? plan.originalParams : null,
      newValue: plan.correctionId
        ? { kind: plan.kind, width: round(plan.width, 4), height: round(plan.height, 4), ...plan.params }
        : null,
      wallSegment: { a: plan.edge.a, b: plan.edge.b },
    };
    moduleObjects.push({
      id: extras.id,
      seedKey: building.id,
      kind: 'facade-module',
      layer: 'facade',
      sourceId: building.id,
      parts: parts.parts(),
      extras,
      _ownerBuildingId: building.id,
    });
  }

  const shellExtras = {
    id: `building:${building.id}`,
    layer: 'building',
    kind: 'building',
    buildingId: building.id,
    sourceId: building.sourceId,
    source: building.source,
    base: building.base,
    height: building.height,
    top,
    eave,
    roofType,
    roofReason,
    footprintArea: round(area, 4),
    usage: building.usage,
    centroid: [round(centroid[0], 4), round(centroid[1], 4)],
    wallSegmentCount: edges.length,
    shortEdgeCount: analysis.shortEdges.length,
    concave: analysis.concave,
    fanUnsafe,
    roofTrianglesInside: roofOutside === 0,
  };
  const shellObject = {
    id: `building:${building.id}`,
    seedKey: building.id,
    kind: 'building',
    layer: 'building',
    sourceId: building.sourceId,
    parts: shellParts.parts(),
    extras: shellExtras,
    _ownerBuildingId: building.id,
    _centroidX: centroid[0],
  };

  const counts = {
    windows: modulePlans.filter((m) => m.kind === 'window').length,
    entrances: modulePlans.filter((m) => m.kind === 'entrance').length,
    balconies: modulePlans.filter((m) => m.kind === 'balcony').length,
  };
  const report = {
    buildingId: building.id,
    base: building.base,
    height: building.height,
    top,
    eave,
    footprintArea: round(area, 4),
    edges: edges.length,
    shortEdgeIndices: analysis.shortEdges.map((e) => e.index),
    shortEdgeLengths: analysis.shortEdges.map((e) => round(e.length, 4)),
    concave: analysis.concave,
    fanUnsafe,
    roofType,
    roofReason,
    roofArea: round(roofArea, 4),
    roofOutsideTriangles: roofOutside,
    centroidInside,
    streetEdges: streetEdges.map((i) => ({ edgeId: i.edgeId, edgeIndex: i.edge.index, length: round(i.length, 3), frontageGap: i.frontageGap, facingDot: i.facingDot, nearestRoadId: i.nearestRoadId })),
    entranceEdgeId: entranceEdge?.edgeId || null,
    entranceFallback,
    thresholdChecks,
    facadeEdges: facadeEdgeReports,
    fallbackReasons,
    counts,
    modules: modulePlans.map((p) => ({
      moduleId: p.moduleId,
      edgeId: p.edgeId,
      edgeIndex: p.edgeIndex,
      floor: p.floor,
      slot: p.slot ?? null,
      kind: p.kind,
      baseKind: p.baseKind,
      width: round(p.width, 4),
      height: round(p.height, 4),
      params: p.params,
      correctionId: p.correctionId,
    })),
  };
  return {
    analysis,
    shellObject,
    moduleObjects,
    modulePlans,
    edgeIds: edgeInfos.map((i) => i.edgeId),
    appliedModuleIds: [...appliedByModule.keys()],
    report,
    roofTriangles,
  };
}
