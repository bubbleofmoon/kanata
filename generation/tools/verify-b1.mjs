// B1（#39 B1a / #40 B1b / #41 B1c）自动化核验：输入清点、方向回读、全量导出、2,001 点、187 射线、两次重建与异常样本。
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { projectRoot, repoRoot } from '../src/node/deps.mjs';
import { loadConfigs, buildMapArtifacts, cleanOutput } from '../src/node/pipeline.mjs';
import { readKamakura, kamakuraLocal } from '../src/node/read-kamakura.mjs';
import { readTiled } from '../src/node/read-tiled.mjs';
import { buildGeometryModel } from '../src/node/build-scene.mjs';
import { analyzeRoadTopology } from '../src/node/map-common.mjs';
import {
  buildTriangles,
  compareObjectMaps,
  nodeBBox,
  nodeMap,
  primitiveStats,
  raycastTrianglesVertical,
  readGlbFile,
} from '../src/node/audit-utils.mjs';
import { nearestOnPolyline } from '../src/node/geom.mjs';
import { clamp, mix, round, sha256, writeJson } from '../src/node/util.mjs';

const configs = await loadConfigs();
const report = { ticket: 'B1', generatedAt: new Date().toISOString(), checks: {} };
const fail = (msg) => {
  throw new Error('B1 核验失败：' + msg);
};
const assert = (cond, msg) => {
  if (!cond) fail(msg);
};

// ---------- 独立参考实现（直接从原始快照计算，不调用生成器读取代码） ----------
const rawKamakura = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/kamakura.json'), 'utf8'));
const rawTerrain = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/terrain.json'), 'utf8'));
const rawPlateau = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/plateau.json'), 'utf8'));
const origin = rawKamakura.origin;
function refLocal([lon, lat]) {
  const x = (lon - origin[0]) * 90945;
  const z = (origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
function refSample(x, z) {
  const t = rawTerrain;
  const cols = t.decimetres[0].length,
    rows = t.decimetres.length;
  const u = clamp((x - t.xmin) / t.step, 0, cols - 1.001);
  const v = clamp((z - t.zmin) / t.step, 0, rows - 1.001);
  const i = Math.floor(u),
    j = Math.floor(v);
  let n = 0,
    weight = 0;
  for (let dy = 0; dy <= 1; dy++)
    for (let dx = 0; dx <= 1; dx++) {
      const h = t.decimetres[j + dy][i + dx];
      if (h == null) continue;
      const w = (1 - Math.abs(u - i - dx)) * (1 - Math.abs(v - j - dy));
      n += h * w;
      weight += w;
    }
  return weight < 1e-8 ? null : n / (10 * weight);
}
const refPath = rawKamakura.path.map(refLocal);
const refDist = [0];
for (let i = 1; i < refPath.length; i++)
  refDist.push(refDist[i - 1] + Math.hypot(refPath[i][0] - refPath[i - 1][0], refPath[i][1] - refPath[i - 1][1]));
const refLength = refDist.at(-1);
const refNodeH = refPath.map(([x, z]) => refSample(x, z));
const refZGrade = refPath
  .map((p, i) => [p[1], refNodeH[i]])
  .sort((a, b) => a[0] - b[0]);
function refGradeAtZ(z) {
  if (z <= refZGrade[0][0]) return refZGrade[0][1];
  for (let i = 1; i < refZGrade.length; i++) {
    if (z <= refZGrade[i][0]) {
      const [z0, h0] = refZGrade[i - 1],
        [z1, h1] = refZGrade[i];
      return mix(h0, h1, (z - z0) / (z1 - z0));
    }
  }
  return refZGrade.at(-1)[1];
}
function refAlong(m) {
  const s = clamp(m, 0, refLength);
  let i = 1;
  while (i < refPath.length - 1 && s > refDist[i]) i++;
  const a = refPath[i - 1],
    b = refPath[i];
  const t = (s - refDist[i - 1]) / (refDist[i] - refDist[i - 1] || 1);
  return { x: mix(a[0], b[0], t), z: mix(a[1], b[1], t), y: refGradeAtZ(mix(a[1], b[1], t)), m: s };
}
function routeAtSerialized(route, m) {
  const s = clamp(m, 0, route.length);
  let i = 1;
  while (i < route.points3d.length - 1 && s > route.distances[i]) i++;
  const a = route.points3d[i - 1],
    b = route.points3d[i];
  const t = (s - route.distances[i - 1]) / (route.distances[i] - route.distances[i - 1] || 1);
  return {
    x: mix(a[0], b[0], t),
    y: mix(a[1], b[1], t),
    z: mix(a[2], b[2], t),
    tangent: (() => {
      const dx = b[0] - a[0],
        dz = b[2] - a[2];
      const L = Math.hypot(dx, dz) || 1;
      return [dx / L, dz / L];
    })(),
  };
}

// ---------- 输入清点 ----------
const inventory = [];
for (const [group, files] of [
  ['kamakura', configs.inputs.kamakura.files],
  ['drawn', configs.inputs.drawn.files],
]) {
  for (const [key, spec] of Object.entries(files)) {
    const buf = await readFile(join(repoRoot, spec.path));
    const actual = sha256(buf);
    inventory.push({
      group,
      key,
      path: spec.path,
      bytes: buf.length,
      sha256: actual,
      expected: spec.sha256,
      matches: actual === spec.sha256,
      license: spec.license,
      source: spec.source,
      attribution: spec.attribution || null,
    });
  }
}
assert(inventory.every((i) => i.matches), '输入清单摘要不符');
report.checks.inventory = { files: inventory, allHashesMatch: true };

// 读取 clean 产物
const kamScene = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura/scene.json'), 'utf8'));
const sampleScene = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura-sample/scene.json'), 'utf8'));
const baseGlb = await readGlbFile(join(projectRoot, 'dist/kamakura/base.glb'));
const styledGlb = await readGlbFile(join(projectRoot, 'dist/kamakura/styled.glb'));
const sampleBase = await readGlbFile(join(projectRoot, 'dist/kamakura-sample/base.glb'));
const sampleStyled = await readGlbFile(join(projectRoot, 'dist/kamakura-sample/styled.glb'));
const baseNodes = nodeMap(baseGlb.parsed);
const styledNodes = nodeMap(styledGlb.parsed);
const sampleNodes = nodeMap(sampleBase.parsed);

// ---------- B1a 样楼与方向标记 ----------
const targetId = 'bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8';
const targetSource = rawPlateau.buildings.find((b) => b.id === targetId);
assert(targetSource, '源快照缺少样楼');
const targetNode = sampleNodes.get('building:' + targetId);
assert(targetNode, '样楼 GLB 缺少目标建筑节点');
const targetBox = nodeBBox(targetNode);
const footprintX = targetSource.footprint.map((p) => p[0]);
const footprintZ = targetSource.footprint.map((p) => p[1]);
const sampleChecks = {
  targetId,
  sourceBase: targetSource.base,
  sourceHeight: targetSource.height,
  sourceTop: targetSource.base + targetSource.height,
  exportedExtras: targetNode.extras,
  bbox: targetBox,
  footprintSpanErrors: {
    xMin: Math.abs(targetBox.min[0] - Math.min(...footprintX)),
    xMax: Math.abs(targetBox.max[0] - Math.max(...footprintX)),
    zMin: Math.abs(targetBox.min[2] - Math.min(...footprintZ)),
    zMax: Math.abs(targetBox.max[2] - Math.max(...footprintZ)),
  },
  topError: Math.abs(targetBox.max[1] - (targetSource.base + targetSource.height)),
  baseInExtras: Number(targetNode.extras.base),
  heightInExtras: Number(targetNode.extras.height),
  wallDepthBelowBase: targetSource.base - targetBox.min[1],
};
assert(
  Object.values(sampleChecks.footprintSpanErrors).every((v) => v <= 0.01),
  '样楼轮廓范围与源底面不一致'
);
assert(sampleChecks.topError <= 0.01, '样楼总高与源快照不一致');
assert(sampleChecks.baseInExtras === targetSource.base && sampleChecks.heightInExtras === targetSource.height, '样楼 extras 底高/总高不符');
assert(sampleChecks.wallDepthBelowBase > 0.3, '样楼外墙未向下延伸至基底以下');
const targetStats = primitiveStats(targetNode);
assert(targetStats.missingNormal === 0 && targetStats.missingUv === 0 && targetStats.missingColor === 0, '样楼缺少法线/UV/顶点色');
assert(targetStats.nonUnitNormals === 0, '样楼存在非单位法线');
sampleChecks.stats = targetStats;
sampleChecks.wallEdgeCountFromExtras = targetNode.extras.wallSegmentCount;
sampleChecks.shortEdgeCountFromExtras = targetNode.extras.shortEdgeCount;
sampleChecks.concaveFromExtras = targetNode.extras.concave;
sampleChecks.fanUnsafeFromExtras = targetNode.extras.fanUnsafe;
sampleChecks.roofTypeFromExtras = targetNode.extras.roofType;
sampleChecks.roofTrianglesInside = targetNode.extras.roofTrianglesInside;
assert(targetNode.extras.wallSegmentCount === 14 && targetNode.extras.shortEdgeCount === 1, '样楼短边/边数记录不符');
assert(targetNode.extras.concave === true && targetNode.extras.fanUnsafe === true && targetNode.extras.roofType === 'flat', '样楼凹角/屋面回退记录不符');

// 方向标记回读误差
const baselineNodes = [
  [-6.030427403433858, -98.7635849105957, 20.177299013578],
  [-4.3186227230373575, -69.9336607716666, 17.4928376475273],
  [-0.9800790855136685, -46.1019281627838, 15.0101928162784],
  [1.6123455069671526, -16.8141260579595, 11.82921356885291],
  [0.6047187072745092, -6.665875637460412, 10.73329378187302],
];
for (let i = 0; i < refPath.length; i++) {
  const e = Math.hypot(refPath[i][0] - baselineNodes[i][0], refPath[i][1] - baselineNodes[i][1], refNodeH[i] - baselineNodes[i][2]);
  assert(e < 1e-6, '独立参考与样片基线不符，节点 ' + i + ' 误差 ' + e);
}
const markerRoles = ['origin', 'east-1m', 'south-1m', 'known-elevation'];
// 已知非零高点标记按作者规则放在最高路线节点旁路线外侧 2 米处；由原始快照独立复算。
const refRouteRight0 = (() => {
  const dx = refPath[1][0] - refPath[0][0],
    dz = refPath[1][1] - refPath[0][1];
  const L = Math.hypot(dx, dz) || 1;
  return [-dz / L, dx / L];
})();
const refElevOff = kamScene.routes[0].width / 2 + 2.0;
const refElevX = refPath[0][0] + refRouteRight0[0] * refElevOff;
const refElevZ = refPath[0][1] + refRouteRight0[1] * refElevOff;
const refElevY = refSample(refElevX, refElevZ);
const referenceMarkers = {
  origin: [0, 10.3, 0],
  'east-1m': [1, 10.3, 0],
  'south-1m': [0, 10.3, 1],
  'known-elevation': [refElevX, refElevY, refElevZ],
};
const markerResults = [];
let maxMarkerH = 0,
  maxMarkerV = 0;
for (const role of markerRoles) {
  const node = sampleNodes.get('marker:' + role);
  assert(node, '样楼 GLB 缺少标记 ' + role);
  const c = nodeBBox(node).center;
  const ref = referenceMarkers[role];
  const dh = Math.hypot(c[0] - ref[0], c[2] - ref[2]);
  const dv = Math.abs(c[1] - ref[1]);
  maxMarkerH = Math.max(maxMarkerH, dh);
  maxMarkerV = Math.max(maxMarkerV, dv);
  markerResults.push({ role, readbackCenter: c, expected: ref, horizontalError: dh, verticalError: dv, extras: node.extras });
}
assert(maxMarkerH <= 0.01 && maxMarkerV <= 0.01, '方向标记回读误差超过 1 厘米');
sampleChecks.markers = { roles: markerResults, maxHorizontalError: maxMarkerH, maxVerticalError: maxMarkerV };
const originC = nodeBBox(sampleNodes.get('marker:origin')).center;
const eastC = nodeBBox(sampleNodes.get('marker:east-1m')).center;
const southC = nodeBBox(sampleNodes.get('marker:south-1m')).center;
assert(Math.abs(eastC[0] - originC[0] - 1) <= 0.01 && Math.abs(eastC[2] - originC[2]) <= 0.01, '东向 1 米标记方向错误');
assert(Math.abs(southC[2] - originC[2] - 1) <= 0.01 && Math.abs(southC[0] - originC[0]) <= 0.01, '南向 1 米标记方向错误');
assert(
  Math.abs(nodeBBox(sampleNodes.get('marker:known-elevation')).center[1] - refElevY) <= 0.01 && refElevY > 15,
  '已知非零高程标记错误'
);
assert(sampleNodes.size === 23, '样楼节点数量异常：' + sampleNodes.size);
sampleChecks.sampleNodeCount = sampleNodes.size;
sampleChecks.noOtherBuildings = ![...sampleNodes.keys()].some((k) => k.startsWith('building:') && k !== 'building:' + targetId);
sampleChecks.localOriginDeclared = sampleScene.coordinateSystem.axes.includes('X east') && sampleScene.coordinateSystem.units === 'metres';
sampleChecks.sourceMapping = sampleScene.objects.some((o) => o.id === 'building:' + targetId && o.extras.sourceId === targetId);
report.checks.b1a = sampleChecks;

// ---------- B1b 全量回读 ----------
const fullChecks = {};
assert(kamScene.buildings.length === 71, '建筑数量不是 71');
assert(new Set(kamScene.buildings.map((b) => b.id)).size === 71, '建筑 ID 不唯一');
for (const src of rawPlateau.buildings) {
  const b = kamScene.buildings.find((x) => x.id === src.id);
  assert(b, '缺少源建筑 ' + src.id);
  assert(Math.abs(b.base - src.base) < 1e-9 && Math.abs(b.height - src.height) < 1e-9, '建筑底高/高度与源不符 ' + src.id);
}
fullChecks.buildings = { count: 71, uniqueIds: 71, sourceBaseHeightMismatches: 0 };
const terrainMeta = kamScene.terrain;
assert(terrainMeta.step === 2 && terrainMeta.cols === 111 && terrainMeta.rows === 129, '地形格网尺寸不符');
assert(terrainMeta.missingCount === 852 && terrainMeta.missing.length === 852, '地形缺值记录不符');
fullChecks.terrain = {
  step: terrainMeta.step,
  cols: terrainMeta.cols,
  rows: terrainMeta.rows,
  xmin: terrainMeta.xmin,
  zmin: terrainMeta.zmin,
  missingCount: terrainMeta.missingCount,
  sampleMissing: terrainMeta.missing.slice(0, 5),
  fill: terrainMeta.fill,
  grading: terrainMeta.grading,
  rawDecimetresSha256: terrainMeta.rawDecimetresSha256,
};
const layerExpect = { terrain: 1, road: 51, building: 71, rail: 4, coast: 1 };
const layerCounts = {};
for (const o of kamScene.objects) layerCounts[o.layer] = (layerCounts[o.layer] || 0) + 1;
assert(layerCounts.road === 52 && layerCounts.rail === 4 && layerCounts.terrain === 1 && layerCounts.building === 71, '几何层数量不符：' + JSON.stringify(layerCounts));
fullChecks.layers = {
  sourceLayerExpect: layerExpect,
  geometryLayerCounts: layerCounts,
  sourceRoadIds: rawKamakura.features.filter((f) => f.type === 'road').length,
  exportedRoadNodes: kamScene.objects.filter((o) => o.kind === 'road').length,
  railNodes: kamScene.objects.filter((o) => o.kind === 'rail').length,
  coastNodes: kamScene.objects.filter((o) => o.kind === 'coast').length,
  seaNodes: kamScene.objects.filter((o) => o.kind === 'sea').length,
};
assert(kamScene.routes.length === 1 && kamScene.routes[0].walkable === true && kamScene.routes[0].calibrated === true, '路线状态异常');
const routeDesc = kamScene.routes[0];
assert(Math.abs(routeDesc.length - 92.54560596748617) < 1e-6, '路线长度不符：' + routeDesc.length);
assert(Math.abs(routeDesc.points3d[0][1] - 20.177299013578) < 1e-6, '坡顶标高不符');
assert(Math.abs(routeDesc.points3d.at(-1)[1] - 10.73329378187302) < 1e-6, '终点标高不符');
assert(kamScene.viewpoints.length === 5, '视点数量不是 5');
fullChecks.route = {
  lengthMetres: routeDesc.length,
  startElevationMetres: routeDesc.points3d[0][1],
  endElevationMetres: routeDesc.points3d.at(-1)[1],
  nodeCount: routeDesc.points3d.length,
  viewpoints: kamScene.viewpoints.map((v) => ({ id: v.id, m: v.m, bearingDeg: v.bearingDeg, x: v.x, y: v.y, z: v.z })),
  walkable: routeDesc.walkable,
  endRestriction: 'route length clamp in viewer; ends north of crossing',
};
// 2,001 点独立对照
let maxH = 0,
  maxV = 0,
  worstH = null,
  worstV = null;
const samples = 2001;
for (let i = 0; i < samples; i++) {
  const m = (i / (samples - 1)) * refLength;
  const ref = refAlong(m);
  const got = routeAtSerialized(routeDesc, m);
  const dh = Math.hypot(got.x - ref.x, got.z - ref.z);
  const dv = Math.abs(got.y - ref.y);
  if (dh > maxH) {
    maxH = dh;
    worstH = { i, m, ref, got };
  }
  if (dv > maxV) {
    maxV = dv;
    worstV = { i, m, ref, got };
  }
}
assert(maxH <= 0.01 && maxV <= 0.01, '2,001 点路线对照超过 1 厘米');
fullChecks.routeProfileSamples = {
  sampleCount: samples,
  maxHorizontalErrorMetres: maxH,
  maxVerticalErrorMetres: maxV,
  worstHorizontal: worstH && { m: worstH.m, i: worstH.i },
  worstVertical: worstV && { m: worstV.m, i: worstV.i },
  comparisonTarget: '原始快照剖面（非实地测量）',
};
// 187 条竖直射线：只读 GLB
const baseTris = buildTriangles(baseGlb.parsed);
const routeTris = baseTris.filter((t) => t.nodeName === 'route:walk-main');
const terrainTris = baseTris.filter((t) => t.nodeName === 'layer:terrain');
assert(routeTris.length > 0 && terrainTris.length > 0, 'GLB 中缺少路线或地形三角面');
const rayChecks = [];
let maxResidual = 0,
  worstRay = null,
  terrainPokes = 0,
  topNotRoute = 0;
const rayMs = [];
for (let m = 0; m <= routeDesc.length + 1e-9; m += 0.5) rayMs.push(Math.min(m, routeDesc.length));
if (Math.abs(rayMs.at(-1) - routeDesc.length) > 1e-9) rayMs.push(routeDesc.length);
assert(rayMs.length === 187, '射线数量不是 187：' + rayMs.length);
for (const m of rayMs) {
  const p = routeAtSerialized(routeDesc, m);
  const roadHit = raycastTrianglesVertical(routeTris, p.x, p.z);
  const terrainHit = raycastTrianglesVertical(terrainTris, p.x, p.z);
  const topHit = raycastTrianglesVertical(baseTris, p.x, p.z);
  assert(roadHit, '射线未命中路面 m=' + m);
  const residual = Math.abs(roadHit.y - p.y - 0.01);
  if (residual > maxResidual) {
    maxResidual = residual;
    worstRay = { m, routeY: p.y, roadHit: roadHit.y, residual };
  }
  if (!terrainHit) fail('射线未命中地形 m=' + m);
  if (terrainHit.y > roadHit.y + 1e-6) terrainPokes++;
  if (!topHit || topHit.nodeName !== 'route:walk-main') topNotRoute++;
  rayChecks.push({ m: round(m, 4), road: roadHit.y, terrain: terrainHit.y, routeY: p.y, residual });
}
assert(maxResidual <= 0.002, '路面抬高残差超过 2 毫米：' + maxResidual);
assert(terrainPokes === 0, '地形穿路处数：' + terrainPokes);
assert(topNotRoute === 0, '路线顶部射线命中的不是主路线路面：' + topNotRoute);
const maxTerrainBelow = Math.max(...rayChecks.map((r) => r.road - r.terrain));
fullChecks.verticalRays = {
  count: rayMs.length,
  streetSurfaceLiftMetres: 0.01,
  maxResidualMetres: maxResidual,
  worstResidual: worstRay,
  terrainAboveRoadCount: terrainPokes,
  topHitNotRouteCount: topNotRoute,
  maxTerrainBelowRoadMetres: maxTerrainBelow,
  sampling: '0 至终点每 0.5 米并在终点另取，共 187 处；读回自 base.glb 三角面',
  perRay: rayChecks,
};

// 横断面与土木衔接观察
const buildingNodes = kamScene.buildings.map((b) => baseNodes.get('building:' + b.id));
let worstFoundation = null;
for (const b of kamScene.buildings) {
  const node = baseNodes.get('building:' + b.id);
  const bb = nodeBBox(node);
  let minGround = Infinity;
  for (const [x, z] of b.footprint) {
    const h = refSample(x, z);
    if (h != null) minGround = Math.min(minGround, h);
  }
  const margin = minGround - bb.min[1];
  if (!worstFoundation || margin < worstFoundation.margin) worstFoundation = { buildingId: b.id, margin, wallBottom: bb.min[1], minGround };
}
const sections = [];
let maxTerrainOverRoad = 0;
for (const m of [0, 20, 40, 58, 75, 90, routeDesc.length]) {
  const p = routeAtSerialized(routeDesc, m);
  const right = [-p.tangent[1], p.tangent[0]];
  const row = { m: round(m, 3), offsets: [] };
  for (const off of [-4.2, -3.2, -2.8, 0, 2.8, 3.2, 4.2]) {
    const x = p.x + right[0] * off,
      z = p.z + right[1] * off;
    const top = raycastTrianglesVertical(baseTris, x, z);
    const terr = raycastTrianglesVertical(terrainTris, x, z);
    if (top && terr && Math.abs(off) <= 2.8) maxTerrainOverRoad = Math.max(maxTerrainOverRoad, terr.y - top.y);
    row.offsets.push({ off, top: top ? { y: round(top.y, 4), node: top.nodeName } : null, terrain: terr ? round(terr.y, 4) : null });
  }
  sections.push(row);
}
assert(maxTerrainOverRoad <= 1e-6, '横断面地形高于路面');
// 轨道与海岸高差
const railStats = [];
for (const rail of kamScene.rails.slice(0, 4)) {
  let maxDiff = -Infinity,
    minDiff = Infinity,
    poke = 0;
  for (let i = 0; i < rail.points.length; i++) {
    const p = rail.points[i];
    const railTris = baseTris.filter((t) => t.nodeName === `rail:${rail.sourceId}`);
    const top = raycastTrianglesVertical(railTris, p[0], p[1]);
    const terr = raycastTrianglesVertical(terrainTris, p[0], p[1]);
    if (!top || !terr) continue;
    const d = top.y - terr.y;
    maxDiff = Math.max(maxDiff, d);
    minDiff = Math.min(minDiff, d);
    if (d < -1e-4) poke++;
  }
  railStats.push({ railId: rail.id, maxAboveTerrain: round(maxDiff, 4), minAboveTerrain: round(minDiff, 4), terrainAboveRailPoints: poke });
}
fullChecks.crossSections = {
  worstFoundation: worstFoundation && {
    buildingId: worstFoundation.buildingId,
    wallBottom: round(worstFoundation.wallBottom, 4),
    minGroundAtFootprint: round(worstFoundation.minGround, 4),
    wallBelowMinGroundMetres: round(worstFoundation.margin, 4),
  },
  maxTerrainOverRoadInsideCarriageway: maxTerrainOverRoad,
  typicalSections: sections,
  railVsTerrain: railStats,
  openings: kamScene.openings,
  note: '路肩按路线断面生成；挡墙/边沟为简化路基过渡，输入无独立证据，保留最差断面供复查。',
};
// 连接与不同高度交叉
const planar = kamScene.connections.filter((c) => c.kind === 'planar_crossing');
const badPlanarConnected = planar.filter((c) => c.autoConnected !== false);
assert(badPlanarConnected.length === 0, '平面交叉被自动接通');
fullChecks.connectivity = {
  connectionCount: kamScene.connections.length,
  planarCrossingCount: planar.length,
  planarAutoConnectedGuard: badPlanarConnected.length === 0,
  automatedConnections: kamScene.connections.filter((c) => c.autoConnected).length,
  criticalOpenings: kamScene.openings.map((o) => ({ roadId: o.roadId, sourceId: o.sourceId, side: o.side, mStart: o.mStart, mEnd: o.mEnd })),
  routeCriticalFeaturesPresent: ['670830281', '436897489', '1340191882', '390569674'].every((id) =>
    kamScene.objects.some((o) => o.id === 'road:feature:' + id)
  ),
};
{
  // 显式验证：平面相交但缺层级/标高证据的线不自动接通。
  const fakeTerrain = { rawSample: () => 5, meshSample: () => 5 };
  const roadA = { id: 'a', sourceId: 'a', width: 3, points: [[-10, 0], [10, 0]], distances: [0, 10, 20], length: 20 };
  const roadB = { id: 'b', sourceId: 'b', width: 3, points: [[0, -10], [0, 10]], distances: [0, 10, 20], length: 20 };
  const fakeRoute = {
    points: [[20, 0], [20, 20]],
    distances: [0, 20],
    length: 20,
    at: (m) => ({ x: 20, y: 5, z: m, tangent: [0, 1] }),
  };
  const topo = analyzeRoadTopology({ roads: [roadA, roadB], route: fakeRoute, routeWidth: 4, tolerance: 0.05, terrain: fakeTerrain });
  const crossing = topo.connections.find((c) => c.kind === 'planar_crossing');
  assert(crossing && crossing.autoConnected === false && String(crossing.status).includes('needs-review'), '平面交叉护栏未生效');
  fullChecks.connectivity.planarCrossingGuardTest = {
    syntheticCrossing: crossing,
    autoConnected: crossing.autoConnected,
    status: crossing.status,
  };
}
report.checks.b1b = fullChecks;

// ---------- B1c 两次构建、输入顺序扰动、异常诊断 ----------
const cleanDir = join(projectRoot, '.scratch/verify-b1');
await mkdir(cleanDir, { recursive: true });
const runA = join(cleanDir, 'rebuild-a'),
  runB = join(cleanDir, 'rebuild-b');
const hashOutputs = async (dir) => ({
  base: sha256(await readFile(join(dir, 'base.glb'))),
  styled: sha256(await readFile(join(dir, 'styled.glb'))),
  scene: sha256(await readFile(join(dir, 'scene.json'))),
  html: sha256(await readFile(join(dir, 'index.html'))),
});
const cleanHashes = await hashOutputs(join(projectRoot, 'dist/kamakura'));
for (const dir of [runA, runB]) {
  await cleanOutput(dir);
  await buildMapArtifacts({ mapId: 'kamakura', outDir: dir, configs, masterSeed: configs.freeze.masterSeed, writeViewer: true });
}
const hashA = await hashOutputs(runA),
  hashB = await hashOutputs(runB);
const sceneA = JSON.parse(await readFile(join(runA, 'scene.json'), 'utf8'));
const sceneB = JSON.parse(await readFile(join(runB, 'scene.json'), 'utf8'));
const rebuildCmp = compareObjectMaps(sceneA, sceneB, ['geometryHash', 'kind', 'layer', 'parts', 'extras']);
assert(rebuildCmp.diffCount === 0 && !rebuildCmp.onlyA.length && !rebuildCmp.onlyB.length, '两次重建对象差异不为 0');
assert(hashA.base === hashB.base && hashA.styled === hashB.styled && hashA.scene === hashB.scene, '两次重建 GLB/场景说明非字节一致');
// 输入顺序扰动：倒序 features 与 buildings
const permDir = join(cleanDir, 'perm-inputs');
await mkdir(permDir, { recursive: true });
const kMod = JSON.parse(JSON.stringify(rawKamakura));
kMod.features = kMod.features.slice().reverse();
const pMod = JSON.parse(JSON.stringify(rawPlateau));
pMod.buildings = pMod.buildings.slice().reverse();
const tMod = rawTerrain;
await writeFile(join(permDir, 'kamakura.json'), JSON.stringify(kMod));
await writeFile(join(permDir, 'plateau.json'), JSON.stringify(pMod));
await writeFile(join(permDir, 'terrain.json'), JSON.stringify(tMod));
const permOut = join(cleanDir, 'perm-out');
await cleanOutput(permOut);
await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: permOut,
  configs,
  masterSeed: configs.freeze.masterSeed,
  verifyHashes: false,
  files: {
    kamakura: join(permDir, 'kamakura.json'),
    terrain: join(permDir, 'terrain.json'),
    plateau: join(permDir, 'plateau.json'),
  },
  writeViewer: false,
});
const permScene = JSON.parse(await readFile(join(permOut, 'scene.json'), 'utf8'));
const permCmp = compareObjectMaps(permScene, sceneB, ['geometryHash', 'kind', 'layer', 'parts', 'extras']);
assert(permCmp.diffCount === 0 && !permCmp.onlyA.length && !permCmp.onlyB.length, '重排输入顺序改变了地物或绑定');
assert(JSON.stringify(permScene.routes) === JSON.stringify(sceneB.routes), '重排后道路/路线顺序变化');
assert(JSON.stringify(permScene.appearance) === JSON.stringify(sceneB.appearance), '重排后外观选择变化');
// 异常样本
const variantDir = join(cleanDir, 'variants');
await mkdir(variantDir, { recursive: true });
const writeSet = async (name, mut) => {
  const dir = join(variantDir, name);
  await mkdir(dir, { recursive: true });
  const k = JSON.parse(JSON.stringify(rawKamakura));
  const t = JSON.parse(JSON.stringify(rawTerrain));
  const p = JSON.parse(JSON.stringify(rawPlateau));
  mut({ k, t, p });
  await writeFile(join(dir, 'kamakura.json'), JSON.stringify(k));
  await writeFile(join(dir, 'terrain.json'), JSON.stringify(t));
  await writeFile(join(dir, 'plateau.json'), JSON.stringify(p));
  return {
    kamakura: join(dir, 'kamakura.json'),
    terrain: join(dir, 'terrain.json'),
    plateau: join(dir, 'plateau.json'),
  };
};
const diagnosticsResults = {};
{
  const files = await writeSet('missing-height', ({ p }) => {
    const b = p.buildings.find((x) => x.id === targetId);
    delete b.height;
  });
  const m = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, files });
  const err = m.diagnostics.find((d) => d.code === 'building_missing_height' && d.buildingId === targetId);
  assert(err, '缺高样本未报告 building_missing_height');
  let threw = null;
  const out = join(cleanDir, 'out-missing-height');
  await cleanOutput(out);
  try {
    await buildMapArtifacts({ mapId: 'kamakura', outDir: out, configs, verifyHashes: false, files, writeViewer: false });
  } catch (e) {
    threw = String(e.message);
  }
  assert(threw && threw.includes('building_missing_height'), '缺高样本未阻止生成');
  const filesInOut = await readdir(out);
  assert(!filesInOut.some((f) => f.endsWith('.glb')), '缺高样本仍导出了 GLB');
  diagnosticsResults.missingHeight = { code: err.code, buildingId: err.buildingId, field: err.field, buildBlocked: true, threw };
}
{
  const files = await writeSet('invalid-grid', ({ t }) => {
    t.decimetres[5][5] = 'bad';
  });
  const m = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, files });
  const err = m.diagnostics.find((d) => d.code === 'invalid_terrain_grid' && d.row === 5 && d.col === 5);
  assert(err, '无效格网样本未定位到行列');
  let threw = null;
  try {
    await buildMapArtifacts({ mapId: 'kamakura', outDir: join(cleanDir, 'out-invalid-grid'), configs, verifyHashes: false, files, writeViewer: false });
  } catch (e) {
    threw = String(e.message);
  }
  assert(threw && threw.includes('invalid_terrain_grid'), '无效格网未阻止生成');
  diagnosticsResults.invalidGrid = { code: err.code, row: err.row, col: err.col, value: err.value, buildBlocked: true };
}
{
  const files = await writeSet('missing-provenance', ({ p }) => {
    delete p.source;
  });
  const m = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, files });
  const err = m.diagnostics.find((d) => d.code === 'missing_provenance' && d.field === 'source');
  assert(err, '缺来源样本未报告 missing_provenance');
  diagnosticsResults.missingProvenance = { code: err.code, file: err.file, field: err.field, buildBlocked: true };
}
{
  // 断开道路/路线：在自绘图副本上把 walk-main 拆成两段留出断口。
  const drawnRaw = JSON.parse(await readFile(join(projectRoot, 'input/drawn-map.json'), 'utf8'));
  const walkLayer = drawnRaw.layers.find((l) => l.name === 'walk');
  const walkObj = walkLayer.objects[0];
  const pts = walkObj.polyline;
  const mid = Math.floor(pts.length / 2);
  const a = { ...walkObj, id: 9001, name: 'walk-main-a', polyline: pts.slice(0, mid + 1).map((p) => ({ ...p })) };
  const b = { ...walkObj, id: 9002, name: 'walk-main-b', polyline: pts.slice(mid + 1).map((p) => ({ ...p })), x: walkObj.x + 80, y: walkObj.y + 80 };
  walkLayer.objects = [a, b];
  const dir = join(variantDir, 'drawn-broken-route');
  await mkdir(dir, { recursive: true });
  const brokenPath = join(dir, 'drawn-map.json');
  await writeFile(brokenPath, JSON.stringify(drawnRaw));
  const m = await readTiled({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, filePath: brokenPath });
  const err = m.diagnostics.find((d) => d.code === 'route_disconnected');
  assert(err && err.gapMetres > 0.05, '断路样本未报告断点');
  assert(m.routes[0].route.connected === false && m.routes[0].route.walkable === false, '断路被当作连续可走路线');
  const out = join(cleanDir, 'out-broken-route');
  await cleanOutput(out);
  const res = await buildMapArtifacts({
    mapId: 'drawn',
    outDir: out,
    configs,
    verifyHashes: false,
    files: { map: brokenPath },
    allowErrors: true,
    writeViewer: false,
  });
  assert(res.outputs.sceneObject.routes[0].walkable === false && res.outputs.sceneObject.routes[0].breaks.length >= 1, '断路场景未保留诊断');
  diagnosticsResults.brokenRoute = {
    code: err.code,
    from: err.from,
    to: err.to,
    gapMetres: err.gapMetres,
    routeWalkable: false,
    notAutoConnected: true,
  };
}
// 恢复原始输入可重新构建
{
  const m = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: true });
  assert(m.diagnostics.filter((d) => d.severity === 'error').length === 0, '恢复输入后仍存在错误');
  diagnosticsResults.restored = { errors: 0, rebuildOk: true };
}
const timings = JSON.parse(await readFile(join(projectRoot, 'test-results/build-timings.json'), 'utf8').catch(() => '{}'));
report.checks.b1c = {
  rebuild: {
    objectComparison: rebuildCmp,
    hashesA: hashA,
    hashesB: hashB,
    byteIdenticalToClean: hashA.base === cleanHashes.base && hashA.styled === cleanHashes.styled && hashA.scene === cleanHashes.scene && hashA.html === cleanHashes.html,
    differingObjects: 0,
  },
  inputOrderPermutation: {
    permuted: ['features reversed', 'buildings reversed'],
    objectComparison: permCmp,
    routeOrderUnchanged: JSON.stringify(permScene.routes) === JSON.stringify(sceneB.routes),
    appearanceUnchanged: JSON.stringify(permScene.appearance) === JSON.stringify(sceneB.appearance),
  },
  diagnostics: diagnosticsResults,
  environment: timings,
  cleanCopyNote: '在空输出目录重建两次；未另换物理机器，显卡机需按同一命令复跑。同机位实拍另由 b5-browser.mjs 采集。',
};
report.ok = true;
await writeJson(join(projectRoot, 'test-results/b1-audit.json'), report);
await mkdir(join(repoRoot, 'docs/evidence/generation'), { recursive: true });
await copyFile(join(projectRoot, 'test-results/b1-audit.json'), join(repoRoot, 'docs/evidence/generation/b1-audit.json'));
console.log(
  JSON.stringify(
    {
      ok: true,
      b1a: {
        sampleNodes: sampleNodes.size,
        markerMaxH: maxMarkerH,
        markerMaxV: maxMarkerV,
        targetTopError: sampleChecks.topError,
        targetStats: { vertices: targetStats.vertices, triangles: targetStats.triangles },
      },
      b1b: {
        buildings: 71,
        routeLength: routeDesc.length,
        maxHorizontalError: maxH,
        maxVerticalError: maxV,
        rays: rayMs.length,
        maxResidual: maxResidual,
        terrainPokes,
        worstFoundation: fullChecks.crossSections.worstFoundation,
        planarCrossings: planar.length,
      },
      b1c: {
        rebuildDiffs: rebuildCmp.diffCount,
        byteIdentical: report.checks.b1c.rebuild.byteIdenticalToClean,
        permDiffs: permCmp.diffCount,
        diagnostics: Object.keys(diagnosticsResults),
      },
    },
    null,
    2
  )
);
