// 两类输入共用的米制地物处理：道路宽度、路线高程、标记、拓扑与支路开口。
import { buildRoute, nearestOnPolyline, polylineDistances, segmentIntersection } from './geom.mjs';
import { clamp } from './util.mjs';

export const ROAD_WIDTHS = {
  trunk: 9.4,
  tertiary: 5.6,
  service: 3.45,
  residential: 4.1,
  unclassified: 4.34,
  footway: 1.54,
  steps: 1.65,
  pedestrian: 1.82,
  path: 1.3,
  living_street: 4.0,
  track: 2.8,
};
export const roadWidth = (kind, override) => {
  if (Number.isFinite(override) && override > 0) return override;
  return ROAD_WIDTHS[kind] ?? 3.0;
};

export function sampleGround(terrain, x, z) {
  const raw = terrain.rawSample ? terrain.rawSample(x, z) : null;
  if (raw != null && Number.isFinite(raw)) return { h: raw, source: 'raw' };
  const mesh = terrain.meshSample(x, z);
  return { h: mesh, source: mesh == null ? 'missing' : 'render-filled-estimate' };
}

export function makeRoute({ id, sourceId, points, terrain, kind = 'walk', width = 4.0, calibrated = true, diagnostics = [] }) {
  const points2d = points.map((p) => [Number(p[0]), Number(p[1])]);
  const distances = polylineDistances(points2d, 2);
  const length = distances.at(-1);
  const elevations = [];
  let missingHeight = 0;
  for (let i = 0; i < points2d.length; i++) {
    const s = sampleGround(terrain, points2d[i][0], points2d[i][1]);
    if (s.source === 'missing' || !Number.isFinite(s.h)) {
      missingHeight++;
      diagnostics.push({
        code: 'route_node_missing_height',
        routeId: id,
        nodeIndex: i,
        x: points2d[i][0],
        z: points2d[i][1],
        message: '路线节点处无有效地形高程',
      });
      elevations.push(0);
    } else elevations.push(s.h);
  }
  const route = buildRoute(points2d, elevations, id);
  return {
    id,
    sourceId: sourceId || id,
    kind,
    width,
    points: points2d,
    distances,
    length,
    elevations,
    points3d: route.points,
    at: route.at,
    calibrated,
    walkable: calibrated && missingHeight === 0,
    connected: true,
    breaks: [],
    nodes: points2d.map(([x, z], i) => ({
      index: i,
      x,
      z,
      h: elevations[i],
      m: distances[i],
      heightSource: 'terrain-derived-at-node',
    })),
  };
}

export function makeMarkers(terrain, route) {
  const raw = (x, z) => {
    const s = sampleGround(terrain, x, z);
    return s.h ?? 0;
  };
  const origin = [0, raw(0, 0), 0];
  const east = [1, raw(1, 0), 0];
  const south = [0, raw(0, 1), 1];
  // 已知非零高点标记放在最高路线节点旁的路线外侧，避免标记盒子压住可走路面。
  const hi = route.nodes.reduce((best, n) => (n.h > best.h ? n : best), route.nodes[0]);
  const p0 = route.at(hi.m);
  const right = [-p0.tangent[1], p0.tangent[0]];
  const off = route.width / 2 + 2.0;
  const ex = hi.x + right[0] * off;
  const ez = hi.z + right[1] * off;
  const ground = sampleGround(terrain, ex, ez);
  const elevation = [ex, Number.isFinite(ground.h) ? ground.h : hi.h, ez];
  const mk = (id, role, position, note) => ({
    id,
    role,
    expectedPosition: position.map((v) => Math.round(v * 1e9) / 1e9),
    toleranceMetres: 0.01,
    note,
    source: 'computed from input',
  });
  return [
    mk('marker-origin', 'origin', origin, '局部米制原点 (0,0)，Y 取该处地面高程'),
    mk('marker-east-1m', 'east-1m', east, '原点向东 1 米'),
    mk('marker-south-1m', 'south-1m', south, '原点向南 1 米'),
    mk('marker-elevation', 'known-elevation', elevation, '路线最高节点（已知非零标高）'),
  ];
}

// 道路与路线拓扑：记录端点相接、平面交叉待核与路线支路开口；不按平面相交自动接通。
export function analyzeRoadTopology({ roads, route, routeWidth = 4.0, tolerance = 0.05, terrain }) {
  const connections = [];
  const openings = [];
  const roadIds = roads.map((r) => r.id).sort();
  const byId = new Map(roads.map((r) => [r.id, r]));
  const distRoad = new Map(
    roads.map((r) => {
      const pts = r.points.map(([x, z]) => [x, z]);
      return [r.id, { pts, dist: polylineDistances(pts, 2) }];
    })
  );
  const elevAt = (x, z) => {
    const s = sampleGround(terrain, x, z);
    return s.h;
  };
  // 端点落在另一条折线上，或共享端点。
  for (let ia = 0; ia < roadIds.length; ia++) {
    for (let ib = ia + 1; ib < roadIds.length; ib++) {
      const a = byId.get(roadIds[ia]);
      const b = byId.get(roadIds[ib]);
      const da = distRoad.get(a.id);
      const db = distRoad.get(b.id);
      const endpoints = [
        ...a.points.map((p, i) => ({ p, i, road: a })),
        ...b.points.map((p, i) => ({ p, i, road: b })),
      ];
      for (const ep of endpoints) {
        const other = ep.road === a ? b : a;
        const d = ep.road === a ? db : da;
        const near = nearestOnPolyline(ep.p[0], ep.p[1], d.pts, d.dist);
        if (near.distance <= tolerance) {
          connections.push({
            kind: near.m <= tolerance || near.m >= d.dist.at(-1) - tolerance ? 'shared_endpoint' : 'endpoint_on_polyline',
            roads: [roadIds[ia], roadIds[ib]],
            point: [Math.round(near.x * 1e6) / 1e6, Math.round(near.z * 1e6) / 1e6],
            otherM: Math.round(near.m * 1e6) / 1e6,
            distanceMetres: Number(near.distance.toFixed(6)),
            elevationMetres: ep.p[2] ?? elevAt(near.x, near.z),
            status: 'same-position connection; grade requires review',
            autoConnected: true,
          });
        }
      }
      // 平面相交但不在端点。
      for (let sa = 1; sa < a.points.length; sa++) {
        for (let sb = 1; sb < b.points.length; sb++) {
          const hit = segmentIntersection(a.points[sa - 1], a.points[sa], b.points[sb - 1], b.points[sb], 1e-7);
          if (!hit) continue;
          const aEnd = hit.t < tolerance || hit.t > 1 - tolerance;
          const bEnd = hit.u < tolerance || hit.u > 1 - tolerance;
          if (aEnd && bEnd) continue;
          const h = elevAt(hit.point[0], hit.point[1]);
          connections.push({
            kind: 'planar_crossing',
            roads: [roadIds[ia], roadIds[ib]],
            point: hit.point.map((v) => Math.round(v * 1e6) / 1e6),
            elevationMetres: h,
            layerEvidence: null,
            status: 'needs-review: planar crossing without level/layer evidence; not auto-connected',
            autoConnected: false,
          });
        }
      }
    }
  }
  // 路线与道路的支路开口：按路线里程与横向左右记录。与路线自身重合的道路不当作支路。
  for (const road of roads) {
    const pts = road.points;
    const step = 0.5;
    const total = road.distances.at(-1);
    const all = [];
    for (let s = 0; s <= total + 1e-9; s += step) {
      const d = road.distances;
      let i = 1;
      while (i < pts.length - 1 && s > d[i]) i++;
      const span = d[i] - d[i - 1] || 1;
      const t = clamp((s - d[i - 1]) / span);
      const x = pts[i - 1][0] + (pts[i][0] - pts[i - 1][0]) * t;
      const z = pts[i - 1][1] + (pts[i][1] - pts[i - 1][1]) * t;
      const near = nearestOnPolyline(x, z, route.points, route.distances);
      const rp = route.at(near.m);
      const signedOffset = rp.tangent[0] * (z - rp.z) - rp.tangent[1] * (x - rp.x);
      all.push({ m: near.m, distance: near.distance, signedOffset });
    }
    if (!all.length) continue;
    // 与路线共线的车行道本身不是支路开口。
    const overlapFraction = all.filter((s) => s.distance <= 0.3).length / all.length;
    if (route.followsRoadFeatureId === road.id || overlapFraction > 0.7) continue;
    const threshold = routeWidth / 2 + road.width / 2 + 0.1;
    const nearSamples = all.filter((s) => s.distance <= threshold);
    if (!nearSamples.length) continue;
    const sideSum = all.reduce((sum, s) => sum + s.signedOffset, 0);
    const side = sideSum >= 0 ? 'right' : 'left';
    // 按路线里程聚合，合并小间隙；每条支路可能只在若干里程段贴近路线。
    const sorted = nearSamples.slice().sort((a, b) => a.m - b.m);
    const ranges = [];
    let cur = null;
    for (const s of sorted) {
      if (!cur || s.m - cur.mEnd > 2.0) {
        if (cur) ranges.push(cur);
        cur = { mStart: s.m, mEnd: s.m, minDistance: s.distance };
      } else {
        cur.mEnd = s.m;
        cur.minDistance = Math.min(cur.minDistance, s.distance);
      }
    }
    if (cur) ranges.push(cur);
    for (const r of ranges) {
      openings.push({
        roadId: road.id,
        sourceId: road.sourceId,
        side,
        mStart: Math.round(r.mStart * 1000) / 1000,
        mEnd: Math.round(r.mEnd * 1000) / 1000,
        minCenterDistanceMetres: Math.round(r.minDistance * 1000) / 1000,
        widthMetres: road.width,
        connectsToRoute: true,
      });
    }
  }
  openings.sort((a, b) => a.mStart - b.mStart || (a.roadId < b.roadId ? -1 : 1));
  return { connections, openings };
}

// 轨道路线与行走路线最近位置，用作网页列车演示时刻的锚点（不读取特定地图编号）。
export function analyzeRailCrossing({ rails, route, terrain }) {
  if (!rails?.length || !route) return null;
  let best = null;
  for (const rail of rails) {
    for (let i = 1; i < rail.points.length; i++) {
      const a = rail.points[i - 1],
        b = rail.points[i];
      for (let k = 0; k <= 50; k++) {
        const t = k / 50;
        const x = a[0] + (b[0] - a[0]) * t;
        const z = a[1] + (b[1] - a[1]) * t;
        const near = nearestOnPolyline(x, z, route.points, route.distances);
        if (!best || near.distance < best.distance) {
          const s = sampleGround(terrain, x, z);
          best = {
            railId: rail.id,
            anchor: [Math.round(x * 1e6) / 1e6, Math.round((s.h ?? 0) * 1e6) / 1e6, Math.round(z * 1e6) / 1e6],
            distance: near.distance,
            distanceToRouteMetres: Number(near.distance.toFixed(4)),
            routeM: Number(near.m.toFixed(4)),
          };
        }
      }
    }
  }
  if (!best || best.distanceToRouteMetres > 12) return null;
  return {
    ...best,
    demo: {
      passTimeSeconds: 13.4,
      speedMetresPerSecond: 9.6,
      periodSeconds: 30,
      note: '网页演示时序（艺术演绎），使模拟时间 4.6–21 秒内可见列车通过；非实测时刻。',
    },
  };
}
