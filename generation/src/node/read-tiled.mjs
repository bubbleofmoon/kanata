// 读取 Tiled 1.10 JSON 对象层（原创自绘图或其变体），只解释输入格式，之后与日坂共用生成流程。
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha256 } from './util.mjs';
import { createPlaneTerrain } from './terrain.mjs';
import {
  analyzeRailCrossing,
  analyzeRoadTopology,
  makeMarkers,
  makeRoute,
  roadWidth,
} from './map-common.mjs';
import { cleanPolygon } from './geom.mjs';

function propsToObject(list) {
  const out = {};
  for (const p of list || []) out[p.name] = p.value;
  return out;
}

function objectWorldPx(obj, map) {
  const props = propsToObject(obj.properties);
  if (obj.point) return [[obj.x, obj.y]];
  const rel = obj.polyline || obj.polygon;
  if (!rel) {
    if (obj.width && obj.height) {
      return [
        [obj.x, obj.y],
        [obj.x + obj.width, obj.y],
        [obj.x + obj.width, obj.y + obj.height],
        [obj.x, obj.y + obj.height],
      ];
    }
    return [[obj.x, obj.y]];
  }
  const rotation = ((Number(obj.rotation) || 0) * Math.PI) / 180;
  const c = Math.cos(rotation),
    s = Math.sin(rotation);
  const scale = Number.isFinite(Number(props.scale)) ? Number(props.scale) : 1;
  return rel.map((pt) => {
    const dx = pt.x * scale,
      dy = pt.y * scale;
    // Tiled JSON：屏幕坐标 y 向下，rotation 为顺时针角度。
    return [obj.x + dx * c - dy * s, obj.y + dx * s + dy * c];
  });
}

export async function readTiled({
  repoRoot,
  inputsConfig,
  verifyHashes = true,
  filePath = null,
  skipMetadataChecks = false,
} = {}) {
  const spec = inputsConfig.drawn.files.map;
  const path = filePath || resolve(repoRoot, spec.path);
  const buf = await readFile(path);
  const hash = sha256(buf);
  const map = JSON.parse(buf.toString('utf8'));
  const diagnostics = [];
  if (verifyHashes && hash !== spec.sha256) {
    diagnostics.push({
      code: 'input_hash_mismatch',
      severity: 'error',
      file: spec.path,
      expected: spec.sha256,
      actual: hash,
      message: '自绘图输入摘要与清单不符',
    });
  }
  const mapProps = propsToObject(map.properties);
  if (!skipMetadataChecks) {
    for (const field of ['license', 'author', 'mapKind']) {
      const v = mapProps[field];
      if (v == null || (typeof v === 'string' && !v.trim())) {
        diagnostics.push({
          code: 'missing_provenance',
          severity: 'error',
          file: spec.path,
          field,
          message: `地图属性缺少来源/许可字段 ${field}`,
        });
      }
    }
  }
  const mapKind = mapProps.mapKind || 'fictional';
  if (mapKind !== 'fictional') {
    diagnostics.push({
      code: 'unexpected_map_kind',
      severity: 'warning',
      file: spec.path,
      mapKind,
    });
  }
  let pxPerM = null;
  let scaleSource = null;
  if (Number.isFinite(Number(mapProps.pixelsPerMetre)) && Number(mapProps.pixelsPerMetre) > 0) {
    pxPerM = Number(mapProps.pixelsPerMetre);
    scaleSource = 'pixelsPerMetre';
  } else if (Number.isFinite(Number(mapProps.metresPerPixel)) && Number(mapProps.metresPerPixel) > 0) {
    pxPerM = 1 / Number(mapProps.metresPerPixel);
    scaleSource = 'metresPerPixel';
  }
  let calibrated = true;
  if (pxPerM == null) {
    calibrated = false;
    pxPerM = 1;
    scaleSource = 'unscaled-relative-preview';
    diagnostics.push({
      code: 'missing_scale',
      severity: 'error',
      file: spec.path,
      fields: ['pixelsPerMetre', 'metresPerPixel'],
      message: '缺少米/像素比例；只能输出相对布局预览，不能当作已校准米制路线',
    });
  }
  const originPxRaw = String(mapProps.pixelOrigin || '0,0').split(',').map(Number);
  const originPx = { x: Number.isFinite(originPxRaw[0]) ? originPxRaw[0] : 0, y: Number.isFinite(originPxRaw[1]) ? originPxRaw[1] : 0 };
  const toLocal = (px) => [(px[0] - originPx.x) / pxPerM, (px[1] - originPx.y) / pxPerM];

  const inputLayers = Array.isArray(map.layers) ? map.layers : [];
  const objects = [];
  for (const layer of inputLayers) {
    if (layer.type !== 'objectgroup') continue;
    for (const obj of layer.objects || []) {
      const cls = obj.class || obj.type || '';
      objects.push({
        layer: layer.name,
        id: obj.id,
        name: obj.name || `${layer.name}-${obj.id}`,
        cls,
        obj,
        props: propsToObject(obj.properties),
        worldPx: objectWorldPx(obj, map),
      });
    }
  }

  // 地形范围与平面高程。
  const terrainObj = objects.find((o) => o.cls === 'terrain' || o.layer === 'terrain');
  let extent = null;
  if (terrainObj?.worldPx?.length === 4) {
    const pts = terrainObj.worldPx.map(toLocal);
    const xs = pts.map((p) => p[0]),
      zs = pts.map((p) => p[1]);
    extent = { xmin: Math.min(...xs), xmax: Math.max(...xs), zmin: Math.min(...zs), zmax: Math.max(...zs) };
  } else if (mapProps.terrainExtentLocal) {
    const [a, b, c, d] = String(mapProps.terrainExtentLocal).split(',').map(Number);
    extent = { xmin: a, zmin: b, xmax: c, zmax: d };
  } else {
    extent = { xmin: 0, zmin: 0, xmax: 100, zmax: 100 };
    diagnostics.push({ code: 'missing_terrain_extent', severity: 'warning' });
  }
  let planeA = null,
    planeB = null;
  if (mapProps.elevationRefA && mapProps.elevationRefB) {
    const a = String(mapProps.elevationRefA).split(',').map(Number);
    const b = String(mapProps.elevationRefB).split(',').map(Number);
    planeA = { x: a[0], z: a[1], h: Number(mapProps.elevA_Metres) };
    planeB = { x: b[0], z: b[1], h: Number(mapProps.elevB_Metres) };
    if (![planeA.x, planeA.z, planeA.h, planeB.x, planeB.z, planeB.h].every(Number.isFinite)) {
      diagnostics.push({ code: 'invalid_elevation_model', severity: 'error', message: '两处标高或基准点无效' });
      planeA = planeB = null;
    }
  }
  if (!planeA) {
    diagnostics.push({
      code: 'missing_elevation_model',
      severity: 'warning',
      message: '缺少两处标高，预览用 0 米平面并在缺口表中记录',
    });
    planeA = { x: 0, z: 0, h: 0 };
    planeB = { x: 1, z: 0, h: 0 };
  }
  const terrainStep = Number(mapProps.terrainStepMetres) > 0 ? Number(mapProps.terrainStepMetres) : 2;
  const terrain = createPlaneTerrain({ extent, a: planeA, b: planeB, step: terrainStep, source: 'author plane elevation' });

  const roads = [];
  const walksByRoute = new Map();
  const buildings = [];
  const vegetation = [];
  const viewObjects = [];
  const routeTolerance = Number(mapProps.routeConnectionToleranceMetres) > 0 ? Number(mapProps.routeConnectionToleranceMetres) : 0.05;
  const seenIds = new Set();
  for (const item of objects) {
    const { name, cls, layer, props, worldPx, obj } = item;
    const localPts = worldPx.map(toLocal);
    if (cls === 'road' || layer === 'roads') {
      if (localPts.length < 2) {
        diagnostics.push({ code: 'invalid_road', severity: 'error', object: name, message: '道路折线不足两点' });
        continue;
      }
      if (seenIds.has('road:' + name)) diagnostics.push({ code: 'duplicate_id', severity: 'error', object: name });
      seenIds.add('road:' + name);
      const distances = [0];
      for (let i = 1; i < localPts.length; i++)
        distances.push(distances[i - 1] + Math.hypot(localPts[i][0] - localPts[i - 1][0], localPts[i][1] - localPts[i - 1][1]));
      const width = roadWidth(props.kind || 'residential', Number(props.widthMetres));
      roads.push({
        id: name,
        sourceId: props.sourceId || name,
        kind: props.kind || 'residential',
        width,
        points: localPts,
        distances,
        length: distances.at(-1),
        layer: 'road',
        tags: props,
      });
    } else if (cls === 'walk' || layer === 'walk') {
      if (localPts.length < 2) {
        diagnostics.push({ code: 'invalid_route', severity: 'error', object: name, message: '行走路径不足两点' });
        continue;
      }
      const routeId = props.routeId || name;
      if (!walksByRoute.has(routeId)) walksByRoute.set(routeId, []);
      walksByRoute.get(routeId).push({
        object: name,
        points: localPts,
        width: Number(props.widthMetres) > 0 ? Number(props.widthMetres) : 4.0,
      });
    } else if (cls === 'building' || layer === 'buildings') {
      const footprint = cleanPolygon(localPts);
      if (footprint.length < 3) {
        diagnostics.push({ code: 'building_invalid_footprint', severity: 'error', object: name });
        continue;
      }
      if (seenIds.has('building:' + name)) diagnostics.push({ code: 'duplicate_id', severity: 'error', object: name });
      seenIds.add('building:' + name);
      const height = Number(props.heightMetres);
      if (!(Number.isFinite(height) && height > 0)) {
        diagnostics.push({
          code: 'building_missing_height',
          severity: 'error',
          buildingId: name,
          object: name,
          field: 'heightMetres',
          value: props.heightMetres ?? null,
          message: '建筑缺高，不得估算为实测值',
        });
        continue;
      }
      let base = Number(props.baseMetres);
      let baseSource = props.baseSource || 'author';
      if (!Number.isFinite(base)) {
        const cx = footprint.reduce((s, p) => s + p[0], 0) / footprint.length;
        const cz = footprint.reduce((s, p) => s + p[1], 0) / footprint.length;
        base = terrain.elevationAt(cx, cz);
        baseSource = 'calculated from terrain elevation at centroid (author base missing)';
        diagnostics.push({
          code: 'building_base_derived',
          severity: 'warning',
          buildingId: name,
          base,
          message: '建筑未给底高，按地形估算并在缺口表记录',
        });
      }
      let area = 0;
      for (let i = 0; i < footprint.length; i++) {
        const p = footprint[i],
          q = footprint[(i + 1) % footprint.length];
        area += p[0] * q[1] - q[0] * p[1];
      }
      buildings.push({
        id: name,
        sourceId: props.sourceId || name,
        footprint,
        base,
        height,
        top: base + height,
        usage: props.use || 'unknown',
        baseSource,
        footprintArea: Math.abs(area) / 2,
        source: 'author drawn map',
      });
    } else if (cls === 'view' || layer === 'views') {
      viewObjects.push({
        name,
        x: localPts[0][0],
        z: localPts[0][1],
        routeId: props.routeId || 'walk-main',
        atMetres: Number(props.atMetres),
        bearingDeg: Number(props.bearingDeg),
        label: props.label || name,
      });
    } else if (cls === 'tree' || cls === 'shrub' || layer === 'vegetation') {
      const p = localPts[0];
      vegetation.push({
        id: name || `veg-${item.id}`,
        kind: cls === 'shrub' ? 'shrub' : 'tree',
        species: props.species == null || props.species === '' ? null : String(props.species),
        x: p[0],
        z: p[1],
        source: 'input vegetation evidence',
      });
    }
  }
  buildings.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  roads.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // 路线连通性：同一 routeId 的多个对象必须端点相接；否则记录断口，不自动补连。
  const routes = [];
  const viewpoints = [];
  const walkIds = [...walksByRoute.keys()].sort();
  for (const routeId of walkIds) {
    const segs = walksByRoute.get(routeId);
    const breaks = [];
    let acc = null;
    for (const seg of segs) {
      if (!acc) {
        acc = { points: seg.points.map((p) => [...p]), width: seg.width, objects: [seg.object] };
        continue;
      }
      const last = acc.points.at(-1);
      const first = seg.points[0];
      const gap = Math.hypot(first[0] - last[0], first[1] - last[1]);
      if (gap <= routeTolerance) {
        acc.points.push(...seg.points.slice(1).map((p) => [...p]));
        acc.objects.push(seg.object);
      } else {
        breaks.push({
          routeId,
          from: { x: last[0], z: last[1], object: acc.objects.at(-1), pointIndex: acc.points.length - 1 },
          to: { x: first[0], z: first[1], object: seg.object, pointIndex: 0 },
          gapMetres: Math.round(gap * 1e6) / 1e6,
          toleranceMetres: routeTolerance,
          message: '路线段端点不连续，未自动补连',
        });
        diagnostics.push({
          code: 'route_disconnected',
          severity: 'error',
          routeId,
          from: { x: last[0], z: last[1], object: acc.objects.at(-1) },
          to: { x: first[0], z: first[1], object: seg.object },
          gapMetres: Math.round(gap * 1e6) / 1e6,
          message: '路线存在断口；断口两端已定位，不假装连续',
        });
        // 起新段继续记录但不连通。
        acc = { points: seg.points.map((p) => [...p]), width: seg.width, objects: [seg.object] };
      }
    }
    const route = makeRoute({
      id: routeId,
      sourceId: `walk:${routeId}`,
      points: acc.points,
      terrain,
      kind: 'walk',
      width: acc.width,
      calibrated,
      diagnostics,
    });
    if (breaks.length) {
      route.connected = false;
      route.walkable = false;
      route.breaks = breaks;
      route.sourceObjects = acc.objects;
    }
    if (!calibrated) {
      route.calibrated = false;
      route.walkable = false;
      route.units = 'relative-preview-only';
    }
    const routeViews = [];
    for (const v of viewObjects.filter((v) => v.routeId === routeId)) {
      if (!Number.isFinite(v.atMetres)) {
        diagnostics.push({ code: 'view_missing_mileage', severity: 'error', view: v.name });
        continue;
      }
      const m = Math.max(0, Math.min(route.length, v.atMetres));
      const p = route.at(m);
      const anchorError = Math.hypot(v.x - p.x, v.z - p.z);
      if (anchorError > 0.25) {
        diagnostics.push({
          code: 'view_anchor_offset',
          severity: 'warning',
          view: v.name,
          anchorErrorMetres: Number(anchorError.toFixed(4)),
          message: '视点登记坐标与路线里程采样有偏移；以里程采样为准并记录',
        });
      }
      const view = {
        id: v.name,
        name: v.label,
        routeId,
        m,
        x: p.x,
        y: p.y,
        z: p.z,
        bearingDeg: Number.isFinite(v.bearingDeg) ? v.bearingDeg : 0,
        authoredAnchor: { x: v.x, z: v.z, offsetMetres: Number(anchorError.toFixed(4)) },
        source: 'author drawn map view',
      };
      viewpoints.push(view);
      routeViews.push(view);
    }
    routes.push({ route, viewpoints: routeViews, nodeHeights: route.nodes.map((n) => n.h) });
  }
  for (const v of viewObjects) {
    if (!walksByRoute.has(v.routeId)) {
      diagnostics.push({ code: 'view_route_missing', severity: 'error', view: v.name, routeId: v.routeId });
    }
  }
  const mainRoute = routes[0]?.route || null;
  const markers = mainRoute ? makeMarkers(terrain, mainRoute) : [];
  const topology = mainRoute
    ? analyzeRoadTopology({
        roads,
        route: mainRoute,
        routeWidth: mainRoute.width,
        tolerance: routeTolerance,
        terrain,
      })
    : { connections: [], openings: [] };
  const railCrossing = mainRoute ? analyzeRailCrossing({ rails: [], route: mainRoute, terrain }) : null;
  // 记录每条道路端点到其他道路的最近距离，供挪路口变体核对；不写死特定道路 ID。
  const branchConnections = [];
  for (const road of roads) {
    const start = road.points[0];
    const end = road.points.at(-1);
    const findOnOthers = (pt) => {
      let best = null;
      for (const other of roads) {
        if (other.id === road.id) continue;
        for (let i = 1; i < other.points.length; i++) {
          const a = other.points[i - 1],
            b = other.points[i];
          const dx = b[0] - a[0],
            dz = b[1] - a[1];
          const L2 = dx * dx + dz * dz;
          const t = L2 ? Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dz) / L2)) : 0;
          const px = a[0] + dx * t,
            pz = a[1] + dz * t;
          const dist = Math.hypot(pt[0] - px, pt[1] - pz);
          if (!best || dist < best.distance)
            best = { distance: dist, x: px, z: pz, otherRoad: other.id, segment: i - 1, t };
        }
      }
      return best;
    };
    branchConnections.push({
      roadId: road.id,
      start: { x: start[0], z: start[1], distanceToOther: findOnOthers(start)?.distance ?? null, nearestOnOther: findOnOthers(start) },
      end: { x: end[0], z: end[1], distanceToOther: findOnOthers(end)?.distance ?? null },
      connected: (findOnOthers(start)?.distance ?? Infinity) <= routeTolerance || (findOnOthers(end)?.distance ?? Infinity) <= routeTolerance,
    });
  }
  const layers = {
    terrain: 1,
    road: roads.length,
    walk: routes.length,
    building: buildings.length,
    vegetation: vegetation.length,
    view: viewpoints.length,
    coast: 0,
    rail: 0,
    marker: markers.length,
  };
  const model = {
    schema: 'kanata.base-map/1',
    mapId: 'drawn',
    mapKind,
    title: mapProps.title || '自绘地图',
    calibrated,
    coordinateSystem: {
      axes: 'X east, Y up, Z south',
      units: calibrated ? 'metres' : 'relative-preview-units',
      origin: { pixel: originPx, pixelsPerMetre: calibrated ? pxPerM : null, scaleSource },
      verticalDatum: '作者给定两处标高的平面坡（艺术设定，非实测）',
    },
    inputs: [
      {
        key: 'map',
        file: spec.path,
        path,
        bytes: buf.length,
        sha256: hash,
        expectedSha256: verifyHashes ? spec.sha256 : null,
        matchesExpected: verifyHashes ? hash === spec.sha256 : null,
        role: spec.role,
        source: mapProps.source || mapProps.author,
        license: mapProps.license,
        attribution: mapProps.author,
      },
    ],
    sources: {
      mapKind,
      title: mapProps.title || null,
      author: mapProps.author || null,
      source: mapProps.source || null,
      license: mapProps.license || null,
      scaleSource,
      originPx,
      elevationModel: mapProps.elevationModel || 'plane',
      elevationRefA: planeA,
      elevationRefB: planeB,
      notes: mapProps.notes || null,
    },
    diagnostics,
    terrain,
    roads,
    rails: [],
    coasts: [],
    vegetation,
    buildings,
    routes,
    viewpoints,
    markers,
    connections: topology.connections,
    openings: topology.openings,
    branchConnections,
    railCrossing,
    layers,
    unknowns: [
      { item: '建筑用途', reason: '自绘图刻意不给用途，未知；不按面积判定学校' },
      { item: '树种', reason: '自绘图不给树种，未知；还原模式留空' },
      { item: '海岸与铁路', reason: '自绘图刻意不给，不自动生成' },
    ],
  };
  return model;
}
