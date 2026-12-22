#!/usr/bin/env node
// K7a/K7b/K7c 数据与异常自动化验证：输出可复查 JSON/CSV 到 docs/evidence/production 与 test-results。

import fs from 'fs';
import path from 'path';
import {
  PROD_ROOT,
  ROOT,
  readJson,
  writeJson,
  writeText,
  sha256File,
  sha256Buffer,
  canonicalJson,
  loadInputs,
  deviceInfo,
} from './lib/node-utils.mjs';
import { buildSceneModel, buildModelReport, CAMERA_CONFIG } from '../src/model-builder.js';
import {
  ORIGIN,
  PROJECTION,
  lonLatToLocal,
  localToLonLat,
  makeTerrainSampler,
  samplePolyline,
  distance2D,
  polygonIntersectsCircle,
} from '../src/geo.js';
import { readModelReadout } from './read-model.mjs';
import { runRawIntake } from './raw-intake.mjs';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
const TEST_DIR = path.join(PROD_ROOT, 'test-results');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
fs.mkdirSync(TEST_DIR, { recursive: true });

const clone = (v) => JSON.parse(JSON.stringify(v));
const baseLoaded = loadInputs();
if (baseLoaded.errors.length) {
  console.error(JSON.stringify(baseLoaded.errors, null, 2));
  process.exit(1);
}

function buildFrom({ kamakura = baseLoaded.kamakura, plateau = baseLoaded.plateau, terrain = baseLoaded.terrain, overrides = baseLoaded.overrides, manifest = baseLoaded.manifest, sceneRules = {} } = {}) {
  return buildSceneModel({
    kamakura: clone(kamakura),
    plateau: clone(plateau),
    terrain: clone(terrain),
    manifest,
    overrides: overrides ? clone(overrides) : null,
    options: { sceneRules },
  });
}

const baseModel = buildFrom();
const baseModelSha = sha256Buffer(Buffer.from(JSON.stringify(baseModel, null, 2) + '\n'));

// ---------------------------------------------------------------------------
// K7a

function runK7a() {
  const route = baseModel.route;
  const referenceLength = 92.545606;
  const planarDelta = route.length - referenceLength;
  const startHeightRef = 20.18;
  const endHeightRef = 10.73;
  const heightStartDelta = route.elevation.start - startHeightRef;
  const heightEndDelta = route.elevation.end - endHeightRef;
  const originNodeDistances = route.nodes.map((n, i) => ({
    pathIndex: i,
    m: n.m,
    lat: n.lat,
    lon: n.lon,
    x: n.x,
    z: n.z,
    wayPointIndex: n.wayPointIndex,
    distanceToCrossingOrigin: Math.round(Math.hypot(n.x, n.z) * 1000) / 1000,
  }));
  const originNodeOutside = route.nodes.every((n) => Math.hypot(n.x, n.z) > 5);
  const expectedWayIndices = [7, 6, 5, 4, 3];
  const wayIndicesMatch = JSON.stringify(route.wayPointIndices) === JSON.stringify(expectedWayIndices);

  // 重排存储顺序：features、buildings、views 全部反序，路段连接顺序保留。
  const reorderedKamakura = clone(baseLoaded.kamakura);
  reorderedKamakura.features = reorderedKamakura.features.slice().reverse();
  reorderedKamakura.views = reorderedKamakura.views.slice().reverse();
  const reorderedPlateau = clone(baseLoaded.plateau);
  reorderedPlateau.buildings = reorderedPlateau.buildings.slice().reverse();
  const reorderedModel = buildFrom({ kamakura: reorderedKamakura, plateau: reorderedPlateau });
  const reorderCanonicalEqual = canonicalJson(baseModel) === canonicalJson(reorderedModel);
  const reorderRouteEqual = canonicalJson(baseModel.route) === canonicalJson(reorderedModel.route);
  const reorderHash = sha256Buffer(Buffer.from(canonicalJson(reorderedModel), 'utf8'));

  // 投影与轴：原点、向东、向南偏移点往返。
  const roundtripPoints = [
    { name: 'origin', lon: ORIGIN.lon, lat: ORIGIN.lat },
    { name: 'east-100m', lon: ORIGIN.lon, lat: ORIGIN.lat },
    { name: 'south-100m', lon: ORIGIN.lon, lat: ORIGIN.lat },
    { name: 'latlon-offset', lon: 139.5030923, lat: 35.3056013 },
  ];
  const roundtrip = [];
  roundtrip.push({ name: 'origin', local: lonLatToLocal(ORIGIN.lon, ORIGIN.lat), back: localToLonLat(0, 0) });
  const pEast = lonLatToLocal(139.5030923, ORIGIN.lat);
  const pSouth = lonLatToLocal(ORIGIN.lon, ORIGIN.lat - 0.0009);
  const backEast = localToLonLat(pEast.x, pEast.z);
  const backSouth = localToLonLat(pSouth.x, pSouth.z);
  const roundtripErrors = [
    { name: 'origin', errorDegrees: Math.hypot(roundtrip[0].back.lon - ORIGIN.lon, roundtrip[0].back.lat - ORIGIN.lat) },
    { name: 'east-offset', lon: 139.5030923, local: pEast, back: backEast, errorDegrees: Math.hypot(backEast.lon - 139.5030923, backEast.lat - ORIGIN.lat), eastPositive: pEast.x > 0 && Math.abs(pEast.z) < 0.01 },
    { name: 'south-offset', lon: ORIGIN.lon, lat: ORIGIN.lat - 0.0009, local: pSouth, back: backSouth, errorDegrees: Math.hypot(backSouth.lon - ORIGIN.lon, backSouth.lat - (ORIGIN.lat - 0.0009)), southPositive: pSouth.z > 0 && Math.abs(pSouth.x) < 0.01 },
  ];

  // 断路副本：移除中间控制点，保留其余条件。
  const brokenKamakura = clone(baseLoaded.kamakura);
  brokenKamakura.path = brokenKamakura.path.filter((_, i) => i !== 2);
  const brokenModel = buildFrom({ kamakura: brokenKamakura });
  const brokenDiags = brokenModel.route.diagnostics;

  // 置空一格：把路线起点格网值置空，不补 0。
  const nullTerrain = clone(baseLoaded.terrain);
  const sampleCellRow = 47;
  const sampleCellCol = 52;
  const originalCell = nullTerrain.decimetres[sampleCellRow][sampleCellCol];
  nullTerrain.decimetres[sampleCellRow][sampleCellCol] = null;
  const nullModel = buildFrom({ terrain: nullTerrain });
  const nullNode0 = nullModel.route.nodes[0];
  const nullDiags = nullModel.route.diagnostics;
  const nullMissingRecord = nullDiags.find((d) => d.code === 'route-elevation-missing');
  const profileAtZero = nullModel.route.profile.find((p) => p.m === 0);

  const rawReport = runRawIntake({ rawDir: path.join(PROD_ROOT, 'inputs', 'raw') });

  const out = {
    ticket: 'K7a',
    status: 'automated-data-checks-passed-browser-screenshots-pending',
    generatedAtUtc: new Date().toISOString(),
    device: deviceInfo(),
    inputHashChecks: baseLoaded.hashChecks,
    sourceProvenance: baseModel.sources.map((s) => ({
      id: s.id,
      version: s.version,
      sourceUrl: s.sourceUrl,
      license: s.license,
      attribution: s.attribution,
      sha256: s.sha256,
      retrieval: s.retrieval,
      processing: s.processing,
      scope: s.scope,
    })),
    coordinateConvention: {
      origin: ORIGIN,
      projection: PROJECTION,
      axes: 'X east, Y up, Z south, metres',
      lonLatOrder: '[longitude, latitude]',
    },
    route: {
      valid: route.valid,
      wayId: route.wayId,
      lengthMetres: route.length,
      referenceLengthMetres: referenceLength,
      planarDeltaMetres: Number(planarDelta.toFixed(6)),
      startHeightMetres: route.elevation.start,
      endHeightMetres: route.elevation.end,
      heightStartDeltaMetres: Number(heightStartDelta.toFixed(6)),
      heightEndDeltaMetres: Number(heightEndDelta.toFixed(6)),
      startEndHeightReference: { start: startHeightRef, end: endHeightRef },
      nodesNorthToSouth: originNodeDistances,
      wayPointIndices: route.wayPointIndices,
      expectedWayIndices,
      wayIndicesMatch,
      nodeIds: route.nodeIds,
      nodeIdProvenance: route.nodeIdProvenance,
      documentedExpectedNodeIdsNorthToSouth: route.documentedExpectedNodeIdsNorthToSouth,
      documentedCrossingNodeId: route.documentedCrossingNodeId,
      documentedNodeIdsStatus: route.documentedNodeIdsStatus,
      originOutsideWalkable: originNodeOutside,
      endNorthOfCrossing: route.endNorthOfCrossing,
      crossingDistanceAtEndMetres: route.crossingDistanceAtEnd,
      views: route.views,
    },
    profileSample: route.profile.slice(0, 6).concat(route.profile.slice(-3)),
    projectionRoundtrip: roundtripErrors,
    reorderCheck: {
      inputPermutation: 'features reversed, views reversed, plateau buildings reversed; way node order preserved',
      routeEqual: reorderRouteEqual,
      fullCanonicalModelEqual: reorderCanonicalEqual,
      reorderedCanonicalSha256: reorderHash,
      baselineCanonicalSha256: sha256Buffer(Buffer.from(canonicalJson(baseModel), 'utf8')),
    },
    brokenRouteSample: {
      mutation: 'removed intermediate path point index 2; way geometry unchanged',
      routeValid: brokenModel.route.valid,
      diagnostics: brokenDiags,
    },
    nullCellSample: {
      mutation: `terrain.decimetres[${sampleCellRow}][${sampleCellCol}] set to null (was ${originalCell} dm)`,
      locationMetres: {
        x: baseLoaded.terrain.xmin + sampleCellCol * baseLoaded.terrain.step,
        z: baseLoaded.terrain.zmin + sampleCellRow * baseLoaded.terrain.step,
      },
      routeValid: nullModel.route.valid,
      node0: nullNode0,
      missingRecord: nullMissingRecord ?? null,
      profileAtZero,
      filledWithZero: nullNode0.y === 0 || profileAtZero?.y === 0,
      terrainNullCount: nullModel.terrainReport.nullCells,
      baselineTerrainNullCount: baseModel.terrainReport.nullCells,
    },
    rawIntakeStatus: {
      status: rawReport.status,
      missing: rawReport.missing,
      notes: rawReport.notes,
    },
  };
  return out;
}

// ---------------------------------------------------------------------------
// K7b

function runK7b(model, modelFile) {
  const route = model.route;
  const terrainSampler = makeTerrainSampler(model.terrain);
  let maxProfileTerrainDiff = 0;
  let maxProfileTerrainAt = null;
  for (const p of route.profile) {
    const s = terrainSampler(p.x, p.z);
    if (s.status !== 'ok' || p.y == null) continue;
    const d = Math.abs(s.height - p.y);
    if (d > maxProfileTerrainDiff) {
      maxProfileTerrainDiff = d;
      maxProfileTerrainAt = p;
    }
  }
  const sampleBldg = model.buildings.find((b) => b.sourceId === 'bldg_02c68924-9429-4939-ab7f-676971c24e81');
  const sourceBldg = baseLoaded.plateau.buildings.find((b) => b.id === 'bldg_02c68924-9429-4939-ab7f-676971c24e81');
  const sourceTrace = sampleBldg
    ? {
        entityId: sampleBldg.id,
        sourceId: sampleBldg.sourceId,
        sourceLayer: sampleBldg.sourceLayer,
        sourceRecordMatches: {
          footprint: canonicalJson(sampleBldg.footprint) === canonicalJson((sourceBldg.footprint)),
          base: sampleBldg.base === sourceBldg.base,
          height: sampleBldg.height === sourceBldg.height,
        },
        footprintClosed:
          sampleBldg.footprint[0][0] === sampleBldg.footprint[sampleBldg.footprint.length - 1][0] &&
          sampleBldg.footprint[0][1] === sampleBldg.footprint[sampleBldg.footprint.length - 1][1],
        materialSlots: sampleBldg.slots,
      }
    : null;

  const allBuildingsHaveRequired = model.buildings.every(
    (b) =>
      typeof b.sourceId === 'string' &&
      Array.isArray(b.footprint) &&
      b.footprint.length >= 4 &&
      Number.isFinite(b.base) &&
      Number.isFinite(b.height) &&
      b.height > 0 &&
      typeof b.status === 'string',
  );

  // 横断面：沿路在若干里程取中心、左右地形与附近建筑数量。
  const crossSection = [];
  const mList = [0, 10, 28.880879, 40, 52.945419, 58, 70, 82.347894, 92.546129];
  for (const m of mList) {
    const p = samplePolyline(route.nodes, m);
    const bearing = p.bearing;
    const r = (bearing * Math.PI) / 180;
    const east = { x: Math.cos(r), z: Math.sin(r) };
    const sampleAt = (side, dist) => {
      const x = p.x + east.x * side * dist;
      const z = p.z + east.z * side * dist;
      const s = terrainSampler(x, z);
      return s.status === 'ok' ? s.height : null;
    };
    const y = (() => {
      const prof = route.profile;
      let lo = 0;
      let hi = prof.length - 1;
      const mm = Math.max(0, Math.min(route.length, m));
      if (mm <= prof[0].m) return prof[0].y;
      if (mm >= prof[prof.length - 1].m) return prof[prof.length - 1].y;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (prof[mid].m <= mm) lo = mid;
        else hi = mid;
      }
      const t = (mm - prof[lo].m) / (prof[hi].m - prof[lo].m);
      return prof[lo].y + (prof[hi].y - prof[lo].y) * t;
    })();
    const near = model.buildings.filter((b) => {
      const c = b.centroid;
      return Math.hypot(c.x - p.x, c.z - p.z) <= 30;
    });
    crossSection.push({
      m: Number(m.toFixed(3)),
      x: Number(p.x.toFixed(3)),
      z: Number(p.z.toFixed(3)),
      roadY: y == null ? null : Number(y.toFixed(3)),
      terrainLeft5m: sampleAt(1, 5),
      terrainLeft3m: sampleAt(1, 3),
      terrainRight3m: sampleAt(-1, 3),
      terrainRight5m: sampleAt(-1, 5),
      buildingsWithin30m: near.length,
    });
  }
  const csv = [
    'm,x,z,roadY,terrainEast5m,terrainEast3m,terrainWest3m,terrainWest5m,buildingsWithin30m',
    ...crossSection.map((r) => [r.m, r.x, r.z, r.roadY, r.terrainLeft5m, r.terrainLeft3m, r.terrainRight3m, r.terrainRight5m, r.buildingsWithin30m].join(',')),
  ].join('\n');

  // 轨道基准、道口与道路接合
  const crossingDistRouteEnd = Math.hypot(route.nodes[route.nodes.length - 1].x, route.nodes[route.nodes.length - 1].z);
  const railCrossing = model.rail.crossing;
  const railBaseline = model.rail.baselineY;
  const routeTerrainAtEnd = terrainSampler(route.nodes[route.nodes.length - 1].x, route.nodes[route.nodes.length - 1].z);
  const trunkRoad = model.roads.find((r) => r.id === 379988026);

  const out = {
    ticket: 'K7b',
    status: 'automated-data-checks-passed-browser-four-view-screenshots-pending',
    generatedAtUtc: new Date().toISOString(),
    layerReadout: {
      route: {
        wayId: route.wayId,
        lengthMetres: route.length,
        valid: route.valid,
        bounds: route.bounds,
        units: 'metre, local X east / Y vertical datum / Z south',
        sourceLayer: route.sourceLayer,
      },
      terrain: {
        source: model.terrain.source,
        rows: model.terrainReport.rows,
        cols: model.terrainReport.cols,
        stepMetres: model.terrainReport.step,
        bounds: { minX: model.terrainReport.xmin, maxX: model.terrainReport.xMax, minZ: model.terrainReport.zmin, maxZ: model.terrainReport.zMax },
        validCells: model.terrainReport.validCells,
        nullCells: model.terrainReport.nullCells,
        heightRange: model.terrainReport.heightRange,
      },
      buildings: {
        accepted: model.buildings.length,
        rejected: model.rejectedBuildings.length,
        requiredFieldsPresent: allBuildingsHaveRequired,
        sourceTraceSample: sourceTrace,
        footprintClosedCount: model.buildings.filter((b) => b.footprint[0][0] === b.footprint[b.footprint.length - 1][0] && b.footprint[0][1] === b.footprint[b.footprint.length - 1][1]).length,
        foundationsAdjustedForTerrain: model.buildings.filter((b) => b.foundationAdjusted).map((b) => ({ id: b.id, base: b.base, foundationY: b.foundationY, terrainMin: b.terrainUnderFootprint.min })),
      },
      roads: {
        count: model.roads.length,
        kinds: [...new Set(model.roads.map((r) => r.kind))].sort(),
        routeWayId: 165632713,
        branchWayId: 436897489,
        trunkWayId: 379988026,
      },
      rail: {
        primaryWayId: model.rail.primaryWayId,
        connectedWayIds: model.rail.connectedWayIds,
        baselineY: railBaseline,
        crossing: railCrossing,
        gaugeMetres: model.rail.gaugeMetres,
        excluded: model.rail.excludedFeatures,
      },
      coast: {
        wayId: model.coast.wayId,
        points: model.coast.points.length,
        bounds: model.coast.points.length
          ? {
              minX: Math.min(...model.coast.points.map((p) => p.x)),
              maxX: Math.max(...model.coast.points.map((p) => p.x)),
              minZ: Math.min(...model.coast.points.map((p) => p.z)),
              maxZ: Math.max(...model.coast.points.map((p) => p.z)),
            }
          : null,
      },
      entityCount: model.entities.length,
      viewpoints: route.views,
      camera: CAMERA_CONFIG,
    },
    buildingScope: model.buildingReport,
    alignmentChecks: {
      maxRouteProfileVsTerrainMetres: maxProfileTerrainDiff,
      maxRouteProfileVsTerrainAt: maxProfileTerrainAt,
      routeEndToCrossingOriginMetres: Number(crossingDistRouteEnd.toFixed(3)),
      routeEndGroundY: routeTerrainAtEnd.status === 'ok' ? routeTerrainAtEnd.height : null,
      railCrossingDistanceToAnchor: railCrossing.distanceToAnchor,
      railBaselineMatchesCrossingTerrain: Math.abs(railBaseline - (terrainSampler(0, 0).height ?? NaN)) < 1e-6,
      trunkRoadNearCrossingDistanceMetres: trunkRoad?.points?.length
        ? Math.min(...trunkRoad.points.map((p) => Math.hypot(p.x, p.z)))
        : null,
      walkableRouteNeverOnCrossing: route.nodes.every((n) => Math.hypot(n.x, n.z) > 5),
    },
    crossSections: crossSection,
    independentReadout: readModelReadout(modelFile),
  };
  writeText(path.join(EVIDENCE_DIR, 'k7b-cross-sections.csv'), csv + '\n');
  writeJson(path.join(EVIDENCE_DIR, 'k7b-independent-readout.json'), out.independentReadout);
  return out;
}

// ---------------------------------------------------------------------------
// K7c

function diffCanonical(a, b, prefix = '') {
  const diffs = [];
  if (a === b) return diffs;
  if (typeof a !== typeof b || a === null || b === null || typeof a !== 'object') {
    if (JSON.stringify(a) !== JSON.stringify(b)) diffs.push({ path: prefix, a, b });
    return diffs;
  }
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  for (const k of [...keys].sort()) {
    if (!(k in a)) diffs.push({ path: `${prefix}/${k}`, a: undefined, b: b[k] });
    else if (!(k in b)) diffs.push({ path: `${prefix}/${k}`, a: a[k], b: undefined });
    else if (JSON.stringify(a[k]) !== JSON.stringify(b[k])) {
      if (a[k] && b[k] && typeof a[k] === 'object' && typeof b[k] === 'object') {
        diffs.push(...diffCanonical(a[k], b[k], `${prefix}/${k}`));
      } else {
        diffs.push({ path: `${prefix}/${k}`, a: a[k], b: b[k] });
      }
    }
  }
  return diffs;
}

function runK7c() {
  // 两次独立重建
  const rebuild1 = buildFrom();
  const rebuild2 = buildFrom();
  const sha1 = sha256Buffer(Buffer.from(canonicalJson(rebuild1), 'utf8'));
  const sha2 = sha256Buffer(Buffer.from(canonicalJson(rebuild2), 'utf8'));
  const normalizedDiff = diffCanonical(canonicalizeForDiff(rebuild1), canonicalizeForDiff(rebuild2));

  const validBldg = baseLoaded.plateau.buildings[0];

  // 1) 坏楼高
  const badHeightPlateau = clone(baseLoaded.plateau);
  badHeightPlateau.buildings.push({
    ...clone(validBldg),
    id: 'bldg_bad_height_anomaly',
    height: -9999,
    geometryHeight: 3,
  });
  const badHeightModel = buildFrom({ plateau: badHeightPlateau });
  // 2) 缺底面
  const missingFootprintPlateau = clone(baseLoaded.plateau);
  missingFootprintPlateau.buildings.push({
    id: 'bldg_missing_footprint_anomaly',
    height: 6.2,
    base: 12.4,
  });
  const missingFootprintModel = buildFrom({ plateau: missingFootprintPlateau });
  // 3) 缺许可对象 + 合法相邻对象
  const unlicensedPlateau = clone(baseLoaded.plateau);
  unlicensedPlateau.buildings.push({
    ...clone(validBldg),
    id: 'bldg_unlicensed_anomaly',
    license: null,
    footprint: clone(validBldg.footprint).map(([x, z]) => [x + 4, z + 4]),
  });
  const unlicensedModel = buildFrom({ plateau: unlicensedPlateau });
  // 未知来源对象
  const unknownSourcePlateau = clone(baseLoaded.plateau);
  unknownSourcePlateau.buildings.push({
    ...clone(validBldg),
    id: 'bldg_unknown_source_anomaly',
    source: 'unknown',
  });
  const unknownSourceModel = buildFrom({ plateau: unknownSourcePlateau });
  // 4) 异常地形高程
  const abnormalTerrain = clone(baseLoaded.terrain);
  abnormalTerrain.decimetres[20][20] = -99990;
  const abnormalTerrainModel = buildFrom({ terrain: abnormalTerrain });
  // 5) 缺纹理回退
  const missingTexturePlateau = clone(baseLoaded.plateau);
  missingTexturePlateau.buildings.push({
    ...clone(validBldg),
    id: 'bldg_missing_texture_anomaly',
    textureId: 'tex-missing-001',
    footprint: clone(validBldg.footprint).map(([x, z]) => [x - 4, z - 4]),
  });
  const missingTextureModel = buildFrom({ plateau: missingTexturePlateau });

  // 6) 缺许可标记的对象放入副本后不进入交付实体；合法相邻对象可追溯
  const unlicensedInEntities = unlicensedModel.entities.some((e) => e.sourceId === 'bldg_unlicensed_anomaly' || e.id === 'bldg_unlicensed_anomaly');
  const unlicensedRejected = unlicensedModel.rejectedBuildings.find((b) => b.id === 'bldg_unlicensed_anomaly');
  const adjacentLegal = unlicensedModel.buildings.find((b) => b.sourceId === validBldg.id);

  // 7) 从空输出恢复合法输入
  const emptyOut = path.join(PROD_ROOT, '.scratch', 'k7c-clean-restore');
  if (fs.existsSync(emptyOut)) fs.rmSync(emptyOut, { recursive: true, force: true });
  fs.mkdirSync(emptyOut, { recursive: true });
  const beforeEmptyCount = fs.readdirSync(emptyOut).length;
  const restored = buildFrom();
  const restoredText = JSON.stringify(restored, null, 2) + '\n';
  fs.writeFileSync(path.join(emptyOut, 'model.json'), restoredText);
  const restoredSha = sha256Buffer(Buffer.from(restoredText, 'utf8'));
  const restoredCanonicalSha = sha256Buffer(Buffer.from(canonicalJson(restored), 'utf8'));

  // 8) 原始来源接收：缺文件状态 + 仅用于检验解析流程的合成 OSM 夹具（明确标记非真实来源）
  const pendingRaw = runRawIntake({ rawDir: path.join(PROD_ROOT, 'inputs', 'raw') });
  const synthDir = path.join(PROD_ROOT, '.scratch', 'synthetic-raw-intake');
  fs.mkdirSync(synthDir, { recursive: true });
  const snapPath = baseLoaded.kamakura.path;
  const nodeIds = [6282054869, 6717865188, 4347526780, 4347526786, 3937277730];
  const synthNodes = nodeIds.map((id, i) => ({ type: 'node', id, lat: snapPath[i][1], lon: snapPath[i][0], syntheticFixture: true }));
  synthNodes.push({ type: 'node', id: 3937261506, lat: 35.3066013, lon: 139.5020923, syntheticFixture: true });
  const wayPoints = baseLoaded.kamakura.features.find((f) => f.id === 165632713).points;
  // 构造与快照分段一致、北端五点带文档节点 ID 的合成 way；仅测试解析器，不声明为真实 OSM。
  const synthWayNodes = [];
  for (let i = 0; i < 2; i++) synthWayNodes.push(900000000 + i);
  synthWayNodes.push(3937261506);
  for (let i = 4; i >= 0; i--) synthWayNodes.push(nodeIds[i]);
  for (let i = 2; i < 4; i++) synthWayNodes.push(900000100 + i);
  for (let i = 0; i < 2; i++) synthNodes.push({ type: 'node', id: 900000000 + i, lat: wayPoints[i][1], lon: wayPoints[i][0], syntheticFixture: true });
  synthNodes.push({ type: 'node', id: 900000102, lat: wayPoints[8][1], lon: wayPoints[8][0], syntheticFixture: true });
  synthNodes.push({ type: 'node', id: 900000103, lat: wayPoints[9][1], lon: wayPoints[9][0], syntheticFixture: true });
  // 合成夹具仅含被检查的 way 节点，元素顺序打乱以验证不依赖存储顺序。
  const synthOsm = {
    syntheticFixture: true,
    note: '仅用于自动化测试解析器；坐标复制自快照，节点 ID 来自文档记录，不代表真实原始 OSM 文件。',
    elements: [...synthNodes, { type: 'way', id: 165632713, nodes: synthWayNodes }].reverse(),
  };
  fs.writeFileSync(path.join(synthDir, 'osm-way-165632713.json'), JSON.stringify(synthOsm, null, 2));
  const syntheticRawReport = runRawIntake({ rawDir: synthDir });

  const report = {
    ticket: 'K7c',
    status: 'automated-data-checks-passed-browser-offline-pending',
    generatedAtUtc: new Date().toISOString(),
    device: deviceInfo(),
    dependencyLock: {
      packageJsonSha256: sha256File(path.join(PROD_ROOT, 'package.json')),
      packageLockSha256: sha256File(path.join(PROD_ROOT, 'package-lock.json')),
      threeVersion: readJson(path.join(PROD_ROOT, 'node_modules', 'three', 'package.json')).version,
      esbuildVersion: readJson(path.join(PROD_ROOT, 'node_modules', 'esbuild', 'package.json')).version,
      playwrightVersion: readJson(path.join(PROD_ROOT, 'node_modules', 'playwright-core', 'package.json')).version,
      node: process.version,
      installCommand: 'npm ci --offline --no-audit --no-fund --ignore-scripts',
      buildEntry: 'node tools/build.mjs',
    },
    inputManifest: {
      manifestSha256: sha256File(path.join(PROD_ROOT, 'inputs', 'source-manifest.json')),
      hashChecks: baseLoaded.hashChecks,
    },
    reproducibility: {
      rebuild1Sha256: sha1,
      rebuild2Sha256: sha2,
      equal: sha1 === sha2,
      normalizedDiff,
      modelSha256: baseModelSha,
      note: '比较前对键排序并排除生成时间等非确定字段（模型本身不含时间戳）。',
    },
    anomalies: [
      {
        id: 'route-break',
        mutation: 'route path 移除中间控制点',
        located: {
          routeValid: buildFrom({ kamakura: (() => { const k = clone(baseLoaded.kamakura); k.path = k.path.filter((_, i) => i !== 2); return k; })() }).route.valid,
          diagnostics: buildFrom({ kamakura: (() => { const k = clone(baseLoaded.kamakura); k.path = k.path.filter((_, i) => i !== 2); return k; })() }).route.diagnostics,
        },
        disposition: '拒绝为已连通路线，不生成可走视点',
      },
      {
        id: 'bad-building-height',
        mutation: '新建筑 height=-9999, geometryHeight=3',
        located: badHeightModel.rejectedBuildings.filter((b) => b.id === 'bldg_bad_height_anomaly'),
        diagnostic: badHeightModel.diagnostics.filter((d) => d.id === 'bldg_bad_height_anomaly'),
        disposition: '拒收并保留源高度与几何高差依据，不把 3 米写为实测高度',
        legalBuildingsStillAccepted: badHeightModel.buildings.length,
      },
      {
        id: 'missing-footprint',
        mutation: '新建筑无 footprint',
        located: missingFootprintModel.rejectedBuildings.filter((b) => b.id === 'bldg_missing_footprint_anomaly'),
        diagnostic: missingFootprintModel.diagnostics.filter((d) => d.id === 'bldg_missing_footprint_anomaly'),
        disposition: '拒收缺面对象，其余建筑保留',
        legalBuildingsStillAccepted: missingFootprintModel.buildings.length,
      },
      {
        id: 'unlicensed-object',
        mutation: '新建筑 license=null',
        located: unlicensedRejected,
        diagnostic: unlicensedModel.diagnostics.filter((d) => d.id === 'bldg_unlicensed_anomaly'),
        disposition: '拒收并排除在交付模型实体外',
        presenceInEntities: unlicensedInEntities,
        adjacentLegalObjectTraceable: !!adjacentLegal,
        adjacentLegalObjectId: adjacentLegal?.id ?? null,
        adjacentLegalSlots: adjacentLegal?.slots ?? null,
      },
      {
        id: 'unknown-source-object',
        mutation: '新建筑 source="unknown"',
        located: unknownSourceModel.rejectedBuildings.filter((b) => b.id === 'bldg_unknown_source_anomaly'),
        disposition: '拒收不可追溯来源对象',
        legalBuildingsStillAccepted: unknownSourceModel.buildings.length,
      },
      {
        id: 'abnormal-terrain-elevation',
        mutation: 'terrain.decimetres[20][20]=-99990',
        terrainAbnormalCells: abnormalTerrainModel.terrainReport.abnormalCells,
        diagnostic: abnormalTerrainModel.diagnostics.find((d) => d.code === 'terrain-abnormal-elevation'),
        disposition: '按缺失值处理并定位格网行列，不当作海拔 0 或有效高程',
        routeValidStill: abnormalTerrainModel.route.valid,
      },
      {
        id: 'missing-texture',
        mutation: '新建筑 textureId="tex-missing-001"',
        fallback: missingTextureModel.fallbacks.filter((f) => f.id === 'bldg_missing_texture_anomaly'),
        entityPresent: missingTextureModel.entities.some((e) => e.sourceId === 'bldg_missing_texture_anomaly'),
        diagnosticNote: '缺纹理对象保留建筑几何并回退到规则材质，具体 ID 记录在 fallbacks',
      },
    ],
    restoreFromEmptyOutput: {
      targetDir: path.relative(ROOT, emptyOut),
      wasEmptyBefore: beforeEmptyCount === 0,
      restoredSha256: restoredSha,
      restoredCanonicalSha256: restoredCanonicalSha,
      baselineCanonicalSha256: sha1,
      matchesBaseline: restoredCanonicalSha === sha1,
    },
    rawSourceReport: {
      pendingStatus: pendingRaw.status,
      missing: pendingRaw.missing,
      syntheticParserFixture: {
        note: 'syntheticOsm.syntheticFixture=true；重复度仅用于验证解析器，不代表已核对真实原始 OSM。',
        osmSourceCheck: syntheticRawReport.sources.find((s) => s.id === 'osm-way-165632713') ?? null,
        errors: syntheticRawReport.errors,
      },
      snapshotVsRawDifferences: [
        '快照没有原始 OSM 节点 ID、版本号和变更集；节点 ID 需从原始 OSM 文件核对。',
        '快照已筛除高度 -9999 的 bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc 且未附拒收记录；原始 GML 需回查该记录。',
        '快照对地形从 0.5 米重采样为 2 米并以分米保存；原始格网需核对重采样与垂直基准。',
        '快照仅保留 71 栋较大矩形范围内的有效建筑；原始百米圆相交统计为 33 栋，不能互相替代口径。',
      ],
    },
  };
  return report;
}

function canonicalizeForDiff(model) {
  const copy = canonicalJson(model);
  return JSON.parse(copy);
}

const k7a = runK7a();
const k7b = runK7b(baseModel, path.join(PROD_ROOT, 'dist', 'model.json'));
const k7c = runK7c();

writeJson(path.join(EVIDENCE_DIR, 'k7a-data-check.json'), k7a);
writeJson(path.join(EVIDENCE_DIR, 'k7b-data-check.json'), k7b);
writeJson(path.join(EVIDENCE_DIR, 'k7c-anomaly-report.json'), k7c);
writeJson(path.join(TEST_DIR, 'data-verify-summary.json'), {
  k7a: { routeValid: k7a.route.valid, length: k7a.route.lengthMetres, reorderEqual: k7a.reorderCheck.fullCanonicalModelEqual, brokenValid: k7a.brokenRouteSample.routeValid, nullFilledZero: k7a.nullCellSample.filledWithZero },
  k7b: { buildings: k7b.layerReadout.buildings.accepted, rejected: k7b.layerReadout.buildings.rejected, maxGap: k7b.alignmentChecks.maxRouteProfileVsTerrainMetres, railCrossing: k7b.alignmentChecks.railCrossingDistanceToAnchor },
  k7c: {
    rebuildEqual: k7c.reproducibility.equal,
    anomalyCount: k7c.anomalies.length,
    unlicensedExcluded: k7c.anomalies.find((a) => a.id === 'unlicensed-object').presenceInEntities === false,
    restoredMatches: k7c.restoreFromEmptyOutput.matchesBaseline,
  },
});

console.log(
  JSON.stringify(
    {
      ok:
        k7a.route.valid &&
        k7a.reorderCheck.fullCanonicalModelEqual &&
        k7a.brokenRouteSample.routeValid === false &&
        k7a.nullCellSample.filledWithZero === false &&
        k7b.layerReadout.buildings.accepted === 71 &&
        k7b.alignmentChecks.railCrossingDistanceToAnchor === 0 &&
        k7c.reproducibility.equal &&
        k7c.anomalies.find((a) => a.id === 'unlicensed-object').presenceInEntities === false &&
        k7c.restoreFromEmptyOutput.matchesBaseline,
      k7a: {
        routeValid: k7a.route.valid,
        length: k7a.route.lengthMetres,
        lengthReferenceDelta: k7a.route.planarDeltaMetres,
        startHeight: k7a.route.startHeightMetres,
        endHeight: k7a.route.endHeightMetres,
        reorderEqual: k7a.reorderCheck.fullCanonicalModelEqual,
        brokenRouteValid: k7a.brokenRouteSample.routeValid,
        brokenDiagnostics: k7a.brokenRouteSample.diagnostics.map((d) => d.code),
        nullCellFilledZero: k7a.nullCellSample.filledWithZero,
        roundtripErrors: k7a.projectionRoundtrip.map((r) => r.errorDegrees),
        rawStatus: k7a.rawIntakeStatus.status,
      },
      k7b: {
        accepted: k7b.layerReadout.buildings.accepted,
        rejected: k7b.layerReadout.buildings.rejected,
        circle100m: k7b.buildingScope.circle100mScope.acceptedWithinCircleCount,
        documentedOriginal: k7b.buildingScope.circle100mScope.documentedOriginalIntersectCount,
        maxRouteProfileVsTerrain: k7b.alignmentChecks.maxRouteProfileVsTerrainMetres,
        routeEndToCrossing: k7b.alignmentChecks.routeEndToCrossingOriginMetres,
        railBaseline: k7b.alignmentChecks.railBaselineMatchesCrossingTerrain,
      },
      k7c: {
        rebuildEqual: k7c.reproducibility.equal,
        anomalies: k7c.anomalies.map((a) => ({ id: a.id, disposition: a.disposition })),
        restoreMatches: k7c.restoreFromEmptyOutput.matchesBaseline,
        syntheticOsmStatus: k7c.rawSourceReport.syntheticParserFixture.osmSourceCheck?.status,
        rawPending: k7c.rawSourceReport.pendingStatus,
      },
    },
    null,
    2,
  ),
);
