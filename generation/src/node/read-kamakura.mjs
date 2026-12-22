// 读取镰仓日坂三份精简快照，转成与自绘图共用的米制基础模型。
import { readFile, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sha256 } from './util.mjs';
import { createGridTerrain } from './terrain.mjs';
import {
  analyzeRailCrossing,
  analyzeRoadTopology,
  makeMarkers,
  makeRoute,
  roadWidth,
} from './map-common.mjs';

export function kamakuraLocal(origin, [lon, lat]) {
  const x = (lon - origin[0]) * 90945;
  const z = (origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
export function kamakuraInverse(origin, [ex, ez]) {
  const k = 0.0034;
  const det = 1 + k * k;
  const x = (ex + k * ez) / det;
  const z = (-k * ex + ez) / det;
  return [origin[0] + x / 90945, origin[1] - z / 110946];
}

const PROVENANCE_REQUIRED = {
  kamakura: ['license', 'attribution', 'source'],
  terrain: ['source'],
  plateau: ['source'],
};

export async function readKamakura({
  repoRoot,
  inputsConfig,
  verifyHashes = true,
  files = null,
  skipMetadataChecks = false,
} = {}) {
  const spec = inputsConfig.kamakura.files;
  const paths = {
    kamakura: resolve(repoRoot, spec.kamakura.path),
    terrain: resolve(repoRoot, spec.terrain.path),
    plateau: resolve(repoRoot, spec.plateau.path),
    ...(files || {}),
  };
  const diagnostics = [];
  const inputs = [];
  const raw = {};
  for (const key of ['kamakura', 'terrain', 'plateau']) {
    const buf = await readFile(paths[key]);
    const hash = sha256(buf);
    raw[key] = JSON.parse(buf.toString('utf8'));
    inputs.push({
      key,
      file: spec[key].path,
      path: paths[key],
      bytes: buf.length,
      sha256: hash,
      expectedSha256: verifyHashes ? spec[key].sha256 : null,
      matchesExpected: verifyHashes ? hash === spec[key].sha256 : null,
      role: spec[key].role,
      source: spec[key].source,
      attribution: spec[key].attribution,
      license: spec[key].license,
    });
    if (verifyHashes && hash !== spec[key].sha256) {
      diagnostics.push({
        code: 'input_hash_mismatch',
        severity: 'error',
        file: spec[key].path,
        expected: spec[key].sha256,
        actual: hash,
        message: '输入摘要与清单不符',
      });
    }
  }
  const earthSpec = spec['earth-reference'];
  inputs.push({
    key: 'earth-reference',
    file: earthSpec.path,
    bytes: earthSpec.bytes,
    sha256: earthSpec.sha256,
    role: earthSpec.role,
    source: earthSpec.source,
    license: earthSpec.license,
    embeddedInOutput: false,
  });
  if (!skipMetadataChecks) {
    for (const key of ['kamakura', 'terrain', 'plateau']) {
      for (const field of PROVENANCE_REQUIRED[key]) {
        const val = raw[key]?.[field];
        if (val == null || (typeof val === 'string' && !val.trim())) {
          diagnostics.push({
            code: 'missing_provenance',
            severity: 'error',
            file: spec[key].path,
            field,
            message: `输入缺少来源/许可字段 ${field}`,
          });
        }
      }
    }
  }
  const origin = raw.kamakura.origin;
  if (!Array.isArray(origin) || origin.length !== 2 || !origin.every(Number.isFinite)) {
    diagnostics.push({ code: 'invalid_origin', severity: 'error', message: '缺少有效 origin 经纬度' });
  }
  const local = (p) => kamakuraLocal(origin, p);
  const terrainSpecRaw = raw.terrain;
  const { terrain, errors: terrainErrors } = createGridTerrain({
    xmin: terrainSpecRaw.xmin,
    zmin: terrainSpecRaw.zmin,
    step: terrainSpecRaw.step,
    decimetres: terrainSpecRaw.decimetres,
    source: terrainSpecRaw.source || 'Kanagawa FY2021 09md5232',
  });
  for (const e of terrainErrors) diagnostics.push({ ...e, severity: 'error', file: spec.terrain.path });

  const featuresRaw = Array.isArray(raw.kamakura.features) ? raw.kamakura.features : [];
  if (!featuresRaw.length) {
    diagnostics.push({ code: 'missing_features', severity: 'error', message: '缺少道路/轨道/海岸要素' });
  }
  const roads = [];
  const rails = [];
  const coasts = [];
  const allFeatures = [];
  for (const f of featuresRaw) {
    if (!f || !Array.isArray(f.points) || f.points.length < 2) {
      diagnostics.push({
        code: 'invalid_feature',
        severity: 'error',
        featureId: f?.id ?? null,
        message: '要素缺少有效折线',
      });
      continue;
    }
    const points = f.points.map((p) => local(p));
    if (!points.every((p) => Number.isFinite(p[0]) && Number.isFinite(p[1]))) {
      diagnostics.push({ code: 'invalid_feature_coordinate', severity: 'error', featureId: f.id });
      continue;
    }
    const base = {
      id: `feature:${f.id}`,
      sourceId: String(f.id),
      rawType: f.type,
      kind: f.kind || '',
      points,
      layer: f.type,
      tags: {},
    };
    if (f.type === 'road') {
      const distances = [0];
      for (let i = 1; i < points.length; i++)
        distances.push(distances[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
      const width = roadWidth(f.kind);
      roads.push({ ...base, width, distances, length: distances.at(-1) });
    } else if (f.type === 'rail') {
      rails.push({ ...base, width: 1.5 });
    } else if (f.type === 'coast') {
      coasts.push({ ...base, width: 1.0 });
    }
    allFeatures.push(base);
  }

  const buildings = [];
  const buildingsRaw = Array.isArray(raw.plateau.buildings) ? raw.plateau.buildings : [];
  if (!buildingsRaw.length) {
    diagnostics.push({ code: 'missing_buildings', severity: 'error', file: spec.plateau.path });
  }
  const seenIds = new Set();
  for (let bi = 0; bi < buildingsRaw.length; bi++) {
    const b = buildingsRaw[bi];
    if (!b || typeof b.id !== 'string' || !b.id.trim()) {
      diagnostics.push({
        code: 'building_missing_id',
        severity: 'error',
        file: spec.plateau.path,
        index: bi,
        message: '建筑缺少稳定 ID',
      });
      continue;
    }
    if (seenIds.has(b.id)) {
      diagnostics.push({ code: 'duplicate_building_id', severity: 'error', buildingId: b.id });
      continue;
    }
    seenIds.add(b.id);
    if (!Array.isArray(b.footprint) || b.footprint.length < 3) {
      diagnostics.push({ code: 'building_invalid_footprint', severity: 'error', buildingId: b.id });
      continue;
    }
    const footprint = b.footprint.map(([x, z]) => [Number(x), Number(z)]);
    if (!footprint.every(([x, z]) => Number.isFinite(x) && Number.isFinite(z))) {
      diagnostics.push({ code: 'building_invalid_footprint', severity: 'error', buildingId: b.id });
      continue;
    }
    let ok = true;
    if (!Number.isFinite(b.height) || b.height <= 0) {
      diagnostics.push({
        code: 'building_missing_height',
        severity: 'error',
        buildingId: b.id,
        sourceFile: spec.plateau.path,
        field: 'height',
        value: b.height ?? null,
        message: '建筑缺高，不得估算为实测值',
      });
      ok = false;
    }
    if (!Number.isFinite(b.base)) {
      diagnostics.push({
        code: 'building_missing_base',
        severity: 'error',
        buildingId: b.id,
        sourceFile: spec.plateau.path,
        field: 'base',
        value: b.base ?? null,
        message: '建筑缺底高',
      });
      ok = false;
    }
    if (!ok) continue;
    buildings.push({
      id: b.id,
      sourceId: b.id,
      footprint,
      base: b.base,
      height: b.height,
      top: b.base + b.height,
      usage: 'unknown',
      source: raw.plateau.source,
      footprintArea: null,
    });
  }
  buildings.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  roads.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  rails.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  coasts.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  // 可选植被证据：原快照没有该字段；测试规则读取能力时可由输入副本显式提供。
  const vegetation = [];
  if (Array.isArray(raw.kamakura.vegetation)) {
    for (let i = 0; i < raw.kamakura.vegetation.length; i++) {
      const v = raw.kamakura.vegetation[i];
      let x, z;
      if (Array.isArray(v.lonlat)) [x, z] = local(v.lonlat);
      else {
        x = Number(v.x);
        z = Number(v.z);
      }
      if (!Number.isFinite(x) || !Number.isFinite(z)) {
        diagnostics.push({ code: 'invalid_vegetation_evidence', severity: 'error', index: i });
        continue;
      }
      vegetation.push({
        id: v.id || `veg-${i}`,
        kind: v.kind === 'shrub' ? 'shrub' : 'tree',
        species: v.species == null || v.species === '' ? null : String(v.species),
        x,
        z,
        source: 'input vegetation evidence',
      });
    }
  }

  let routes = [];
  const pathRaw = Array.isArray(raw.kamakura.path) ? raw.kamakura.path : [];
  if (pathRaw.length < 2) {
    diagnostics.push({ code: 'route_missing', severity: 'error', file: spec.kamakura.path, message: '缺少漫游路线 path' });
  } else if (terrain) {
    const routePoints = pathRaw.map((p) => local(p));
    const mainRoadFeature = featuresRaw.find((f) => Array.isArray(raw.kamakura.ways) && raw.kamakura.ways.includes(f.id));
    const route = makeRoute({
      id: 'walk-main',
      sourceId: 'path',
      points: routePoints,
      terrain,
      kind: 'walk',
      width: roadWidth('tertiary'),
      calibrated: true,
      diagnostics,
    });
    route.followsRoadFeatureId = mainRoadFeature ? `feature:${mainRoadFeature.id}` : null;
    const nodeHeights = route.nodes.map((n) => n.h);
    // 视点来自输入 views；按 path 节点索引换算里程。
    const viewsRaw = Array.isArray(raw.kamakura.views) ? raw.kamakura.views : [];
    const viewpoints = [];
    for (let i = 0; i < viewsRaw.length; i++) {
      const v = viewsRaw[i];
      const idx = Number.isInteger(v.index) ? v.index : i;
      if (idx < 0 || idx >= route.nodes.length) {
        diagnostics.push({ code: 'view_invalid_index', severity: 'warning', view: v });
        continue;
      }
      const m = route.nodes[idx].m;
      const p = route.at(m);
      viewpoints.push({
        id: `view-${idx}`,
        name: `视点 ${idx + 1}`,
        routeId: route.id,
        routeNodeIndex: idx,
        m,
        x: p.x,
        y: p.y,
        z: p.z,
        bearingDeg: Number.isFinite(v.bearing) ? v.bearing : 175,
        pinnedYaw: [],
        source: 'input views',
      });
    }
    routes = [{ route, viewpoints, nodeHeights }];
  }

  const markers = terrain && routes.length ? makeMarkers(terrain, routes[0].route) : [];
  const topology = terrain
    ? analyzeRoadTopology({
        roads,
        route: routes[0].route,
        routeWidth: routes[0]?.route?.width || 5.6,
        tolerance: 0.05,
        terrain,
      })
    : { connections: [], openings: [] };
  const railCrossing = terrain && routes.length ? analyzeRailCrossing({ rails, route: routes[0].route, terrain }) : null;

  const layers = {
    terrain: terrain ? 1 : 0,
    road: roads.length,
    building: buildings.length,
    rail: rails.length,
    coast: coasts.length,
    vegetation: vegetation.length,
    decoration: 0,
    marker: markers.length,
  };
  const model = {
    schema: 'kanata.base-map/1',
    mapId: 'kamakura',
    mapKind: 'real',
    title: '镰仓日坂',
    calibrated: true,
    coordinateSystem: {
      axes: 'X east, Y up, Z south',
      units: 'metres',
      origin: { lon: origin?.[0], lat: origin?.[1], description: '道口为原点' },
      projection: 'x=(lon-lon0)*90945, z=(lat0-lat)*110946, 随后绕原点做 0.0034 弧度收敛修正',
      verticalDatum: '与地形格网一致的局部高程（米）；非独立水准测量',
    },
    inputs,
    sources: {
      roads: raw.kamakura.source,
      roadsLicense: raw.kamakura.license,
      roadsAttribution: raw.kamakura.attribution,
      terrain: raw.terrain.source,
      terrainLicense: inputsConfig.kamakura.files.terrain.license,
      buildings: raw.plateau.source,
      buildingsLicense: inputsConfig.kamakura.files.plateau.license,
      snapshot: raw.kamakura.snapshot || null,
    },
    diagnostics,
    terrain,
    roads,
    rails,
    coasts,
    vegetation,
    buildings,
    routes,
    viewpoints: routes[0]?.viewpoints || [],
    markers,
    connections: topology.connections,
    openings: topology.openings,
    railCrossing,
    layers,
    unknowns: [
      { item: '建筑用途', reason: '快照只含 ID、轮廓、底高与高度' },
      { item: '树种与植被', reason: '输入没有植被要素；还原模式留空' },
      { item: '原始缺失字段', reason: '精简快照未保留的 OSM/PLATEAU 字段保持未知' },
      { item: '立面细节', reason: '门窗、阳台、屋面细部为规则生成或艺术演绎' },
    ],
  };
  model.buildings.forEach((b) => {
    // 由轮廓计算面积，只作几何属性，不据此推断用途。
    let area = 0;
    for (let i = 0; i < b.footprint.length; i++) {
      const p = b.footprint[i],
        q = b.footprint[(i + 1) % b.footprint.length];
      area += p[0] * q[1] - q[0] * p[1];
    }
    b.footprintArea = Math.abs(area) / 2;
  });
  return model;
}
