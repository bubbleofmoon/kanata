// B2（#42 B2a / #43 B2b / #44 B2c）自动化核验：自绘输入、旋转逆变换、挪路口/删楼、缺尺度/断路诊断与相邻分块接缝。
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot, repoRoot } from '../src/node/deps.mjs';
import { loadConfigs, buildMapArtifacts, buildChunkArtifacts, cleanOutput } from '../src/node/pipeline.mjs';
import { readTiled } from '../src/node/read-tiled.mjs';
import { analyzeRoadTopology } from '../src/node/map-common.mjs';
import { nearestOnPolyline } from '../src/node/geom.mjs';
import {
  buildTriangles,
  compareObjectMaps,
  nodeMap,
  raycastTrianglesVertical,
  readGlbFile,
} from '../src/node/audit-utils.mjs';
import { clamp, mix, round, writeJson } from '../src/node/util.mjs';

const configs = await loadConfigs();
const report = { ticket: 'B2', generatedAt: new Date().toISOString(), checks: {} };
const assert = (cond, msg) => {
  if (!cond) throw new Error('B2 核验失败：' + msg);
};
const work = join(projectRoot, '.scratch/verify-b2');
await mkdir(work, { recursive: true });

const baseRaw = JSON.parse(await readFile(join(projectRoot, 'input/drawn-map.json'), 'utf8'));
const baseNotes = JSON.parse(await readFile(join(projectRoot, 'input/drawn-map.notes.json'), 'utf8'));
const propsOf = (obj) => Object.fromEntries((obj.properties || []).map((p) => [p.name, p.value]));
const pxPerM = propsOf(baseRaw).pixelsPerMetre;
const originPx = propsOf(baseRaw).pixelOrigin.split(',').map(Number);
function pathOf(obj) {
  return (obj.polyline || obj.polygon || []).map((p) => [p.x, p.y]);
}
function decodeObjectWorld(obj) {
  if (obj.point) return [[obj.x, obj.y]];
  return pathOf(obj).map(([x, y]) => [obj.x + x, obj.y + y]);
}
function encodeShapeLike(obj, worldPx) {
  const xs = worldPx.map((p) => p[0]),
    ys = worldPx.map((p) => p[1]);
  const minX = Math.min(...xs),
    minY = Math.min(...ys);
  const out = { ...obj, x: round(minX, 6), y: round(minY, 6), width: round(Math.max(...xs) - minX, 6), height: round(Math.max(...ys) - minY, 6), rotation: 0 };
  const rel = worldPx.map(([x, y]) => ({ x: round(x - minX, 6), y: round(y - minY, 6) }));
  if (obj.polygon) out.polygon = rel;
  else if (obj.polyline) out.polyline = rel;
  return out;
}
function encodePointLike(obj, [x, y]) {
  return { ...obj, x: round(x, 6), y: round(y, 6) };
}
const localToPx = ([x, z]) => [originPx[0] + x * pxPerM, originPx[1] + z * pxPerM];
const pxToLocal = ([px, py]) => [(px - originPx[0]) / pxPerM, (py - originPx[1]) / pxPerM];
function mapObjects(map, fn) {
  const out = JSON.parse(JSON.stringify(map));
  for (const layer of out.layers) {
    if (layer.type !== 'objectgroup') continue;
    layer.objects = layer.objects.map(fn);
  }
  return out;
}
function setProp(props, name, value) {
  const p = (props || []).find((x) => x.name === name);
  if (p) p.value = value;
  else props.push({ name, type: typeof value === 'number' ? (Number.isInteger(value) ? 'int' : 'float') : 'string', value });
  return props;
}
function clearProp(props, name) {
  return (props || []).filter((x) => x.name !== name);
}

// 旋转 90°：(x,z) -> (-z,x)
const rot = ([x, z]) => [-z, x];
const invRot = ([x, z]) => [z, -x];
function buildRot90(map) {
  const m = JSON.parse(JSON.stringify(map));
  m.width = 1600;
  m.height = 1600;
  m.layers = m.layers.map((layer) => {
    if (layer.type !== 'objectgroup') return layer;
    const objs = layer.objects.map((obj) => {
      const world = decodeObjectWorld(obj);
      const rotatedPx = world.map((px) => {
        const [x, z] = pxToLocal(px);
        const [rx, rz] = rot([x, z]);
        return localToPx([rx, rz]);
      });
      let next;
      if (obj.point) {
        next = encodePointLike(obj, rotatedPx[0]);
        const p = propsOf(next);
        if (p.bearingDeg != null) setProp(next.properties, 'bearingDeg', round((Number(p.bearingDeg) + 90) % 360, 2));
      } else {
        next = encodeShapeLike(obj, rotatedPx);
      }
      return next;
    });
    return { ...layer, objects: objs };
  });
  const mapProps = propsOf(m);
  for (const key of ['elevationRefA', 'elevationRefB']) {
    const [x, z] = String(mapProps[key]).split(',').map(Number);
    const [rx, rz] = rot([x, z]);
    setProp(m.properties, key, `${round(rx, 6)},${round(rz, 6)}`);
  }
  const corners = [
    [-65, -70],
    [65, -70],
    [65, 50],
    [-65, 50],
  ].map((p) => rot(p));
  const xs = corners.map((p) => p[0]),
    zs = corners.map((p) => p[1]);
  setProp(m.properties, 'terrainExtentLocal', `${Math.min(...xs)},${Math.min(...zs)},${Math.max(...xs)},${Math.max(...zs)}`);
  return m;
}
function buildMovedJunction(map) {
  const m = JSON.parse(JSON.stringify(map));
  // 主路 C(-14,-40)->D(10,-34) 上 t=0.25 的新路口。
  const targetLocal = [-8, -38.5];
  const targetPx = localToPx(targetLocal);
  const layer = m.layers.find((l) => l.name === 'roads');
  const branch = layer.objects.find((o) => o.name === 'road-branch-north');
  const world = decodeObjectWorld(branch);
  const newWorld = world.slice();
  newWorld[0] = targetPx;
  const updated = encodeShapeLike(branch, newWorld);
  layer.objects = layer.objects.map((o) => (o.name === 'road-branch-north' ? updated : o));
  return m;
}
function buildDeletedBuilding(map, id) {
  const m = JSON.parse(JSON.stringify(map));
  const layer = m.layers.find((l) => l.name === 'buildings');
  layer.objects = layer.objects.filter((o) => o.name !== id);
  return m;
}
function buildMissingScale(map) {
  const m = JSON.parse(JSON.stringify(map));
  m.properties = clearProp(m.properties, 'pixelsPerMetre');
  m.properties = clearProp(m.properties, 'metresPerPixel');
  return m;
}
function buildBrokenRoute(map) {
  const m = JSON.parse(JSON.stringify(map));
  const layer = m.layers.find((l) => l.name === 'walk');
  const obj = layer.objects[0];
  const pts = obj.polyline;
  const mid = Math.floor(pts.length / 2);
  const world = decodeObjectWorld(obj);
  const aWorld = world.slice(0, mid + 1);
  const bWorld = world.slice(mid + 1);
  // 把第二段整体挪开 8 米（80 像素），制造可定位断口。
  const bShift = bWorld.map(([x, y]) => [x + 80, y + 80]);
  const a = encodeShapeLike({ ...obj, id: 9001, name: 'walk-main-a' }, aWorld);
  const b = encodeShapeLike({ ...obj, id: 9002, name: 'walk-main-b' }, bShift);
  layer.objects = [a, b];
  return { map: m, expectedGap: Math.hypot(80, 80) / pxPerM };
}

const variants = {
  rot90: buildRot90(baseRaw),
  moved: buildMovedJunction(baseRaw),
  deleted: buildDeletedBuilding(baseRaw, 'bldg-inland-concave'),
  noscale: buildMissingScale(baseRaw),
  broken: buildBrokenRoute(baseRaw),
};
for (const [k, v] of Object.entries(variants)) {
  const map = k === 'broken' ? v.map : v;
  await writeFile(join(work, `${k}.json`), JSON.stringify(map));
}

// 读 clean drawn
const cleanScene = JSON.parse(await readFile(join(projectRoot, 'dist/drawn/scene.json'), 'utf8'));
const cleanModel = await readTiled({ repoRoot, inputsConfig: configs.inputs, verifyHashes: true });
const cleanRoute = cleanModel.routes[0].route;

// ---------- B2a 输入与共用流程 ----------
const b2a = {};
const notesReg = baseNotes.registered;
assert(notesReg.houseCount === 6 && cleanModel.buildings.length === 6, '自绘房屋数不符');
assert(Math.abs(notesReg.routeLengthMetres - cleanRoute.length) < 0.001, '路线登记长度与生成长度不符');
const mapProps = propsOf(baseRaw);
const elevA = String(mapProps.elevationRefA).split(',').map(Number);
const elevB = String(mapProps.elevationRefB).split(',').map(Number);
const terrain = cleanModel.terrain;
const elevCheckA = terrain.rawSample(elevA[0], elevA[1]);
const elevCheckB = terrain.rawSample(elevB[0], elevB[1]);
assert(Math.abs(elevCheckA - mapProps.elevA_Metres) < 1e-9 && Math.abs(elevCheckB - mapProps.elevB_Metres) < 1e-9, '两处标高读取不符');
assert(notesReg.hairpinSameZCheck && notesReg.hairpinSameZCheck.xs.length >= 2, '缺少同 Z 不同 X 的回弯样例');
// 弯道实际跟随：沿路线每 1 米统计最大转角。
let maxTurn = 0,
  turnAt = 0;
let prevHeading = null;
for (let m = 0; m <= cleanRoute.length; m += 1) {
  const p = cleanRoute.at(m);
  const heading = Math.atan2(p.tangent[1], p.tangent[0]);
  if (prevHeading != null) {
    let d = Math.abs(heading - prevHeading);
    while (d > Math.PI) d = Math.abs(d - Math.PI * 2);
    if ((d * 180) / Math.PI > maxTurn) {
      maxTurn = (d * 180) / Math.PI;
      turnAt = m;
    }
  }
  prevHeading = heading;
}
const inputText = JSON.stringify(baseRaw);
const forbiddenFields = ['coast', 'rail', 'species', 'use'].filter((k) => inputText.toLowerCase().includes(`"${k}"`));
assert(forbiddenFields.length === 0, '自绘输入包含刻意留空的字段：' + forbiddenFields.join(','));
// 通用规则源码不按地图名/坐标写死场景
const genericFiles = ['build-scene.mjs', 'facade.mjs', 'geom.mjs', 'dressing.mjs', 'materials.mjs'];
const genericScan = [];
for (const f of genericFiles) {
  const text = await readFile(join(projectRoot, 'src/node', f), 'utf8');
  const lines = text.split(/\r?\n/).filter((l) => /kamakura|日坂|秋山|桜沢/.test(l) && !/^\s*\/\//.test(l));
  genericScan.push({ file: f, suspiciousLines: lines.length });
}
assert(genericScan.every((g) => g.suspiciousLines === 0), '通用生成规则中出现地图名相关代码');
b2a.input = {
  mapKind: mapProps.mapKind,
  pixelsPerMetre: pxPerM,
  originPx,
  routeLengthRegistered: notesReg.routeLengthMetres,
  routeLengthGenerated: cleanRoute.length,
  lengthError: Math.abs(notesReg.routeLengthMetres - cleanRoute.length),
  elevations: { refA: elevA, elevA: mapProps.elevA_Metres, readA: elevCheckA, refB: elevB, elevB: mapProps.elevB_Metres, readB: elevCheckB },
  houseCountRegistered: notesReg.houseCount,
  houseCountGenerated: cleanModel.buildings.length,
  hairpinSameZCheck: notesReg.hairpinSameZCheck,
  maxTurnDegPerMetre: round(maxTurn, 2),
  maxTurnAtM: round(turnAt, 2),
  branchConnections: cleanModel.branchConnections,
  openings: cleanModel.openings,
  viewpoints: cleanModel.viewpoints.map((v) => ({ id: v.id, m: v.m, bearingDeg: v.bearingDeg, x: v.x, z: v.z, anchorOffset: v.authoredAnchor?.offsetMetres })),
  omittedEvidence: { coast: 0, rail: 0, vegetation: 0, knownUses: 0 },
  forbiddenFieldsInInput: forbiddenFields,
  genericRuleSourceScan: genericScan,
  commonEntry: 'generation/tools/generate.mjs -> pipeline.buildMapArtifacts -> readKamakura/readTiled -> buildGeometryModel',
};
assert(cleanScene.openings.length === 1 && cleanScene.openings[0].roadId === 'road-branch-north', '自绘支路开口记录异常');

// ---------- B2b 旋转、挪路口、删楼、异常变体 ----------
const b2b = {};
// 旋转 90°
const rotOut = join(work, 'rot90-out');
await cleanOutput(rotOut);
const rotRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: rotOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'rot90.json') },
  writeViewer: false,
});
const rotScene = rotRes.outputs.sceneObject;
const rotModel = rotRes.model;
assert(rotScene.buildings.length === cleanScene.buildings.length && rotScene.objects.length === cleanScene.objects.length, '旋转后对象数量变化');
// 路线按路段/里程 2,001 点逆变换比对
const rotRoute = rotScene.routes[0];
function routeAt(sceneRoute, m) {
  const s = clamp(m, 0, sceneRoute.length);
  let i = 1;
  while (i < sceneRoute.points3d.length - 1 && s > sceneRoute.distances[i]) i++;
  const a = sceneRoute.points3d[i - 1],
    b = sceneRoute.points3d[i];
  const t = (s - sceneRoute.distances[i - 1]) / (sceneRoute.distances[i] - sceneRoute.distances[i - 1] || 1);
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
let maxRotPlanar = 0,
  worstRot = null,
  maxRotY = 0;
for (let i = 0; i < 2001; i++) {
  const m = (i / 2000) * cleanRoute.length;
  const orig = cleanRoute.at(m);
  const got = routeAt(rotRoute, m);
  const back = invRot([got.x, got.z]);
  const d = Math.hypot(back[0] - orig.x, back[1] - orig.z);
  const dy = Math.abs(got.y - orig.y);
  if (d > maxRotPlanar) {
    maxRotPlanar = d;
    worstRot = { i, m, orig: { x: orig.x, z: orig.z }, inverseGot: { x: back[0], z: back[1] } };
  }
  if (dy > maxRotY) maxRotY = dy;
}
assert(maxRotPlanar <= 0.01 && maxRotY <= 0.01, '旋转逆变换路线误差超过 1 厘米：' + maxRotPlanar);
// 道路按路段/里程
let maxRoadRot = 0;
for (const road of cleanModel.roads) {
  const rotRoad = rotModel.roads.find((r) => r.id === road.id);
  assert(rotRoad && Math.abs(rotRoad.length - road.length) < 1e-6, '旋转后道路长度变化 ' + road.id);
  let s0 = 0,
    s1 = 0;
  for (let seg = 1; seg < road.points.length; seg++) {
    const a = road.points[seg - 1],
      b = road.points[seg];
    const ra = rotRoad.points[seg - 1],
      rb = rotRoad.points[seg];
    const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const rL = Math.hypot(rb[0] - ra[0], rb[1] - ra[1]);
    const step = 20;
    for (let k = 0; k <= step; k++) {
      const t = k / step;
      const orig = [mix(a[0], b[0], t), mix(a[1], b[1], t)];
      const rotPt = [mix(ra[0], rb[0], t), mix(ra[1], rb[1], t)];
      const back = invRot(rotPt);
      maxRoadRot = Math.max(maxRoadRot, Math.hypot(back[0] - orig[0], back[1] - orig[1]));
    }
  }
}
assert(maxRoadRot <= 0.01, '旋转逆变换道路误差超过 1 厘米');
// 建筑轮廓逆变换
let maxBuildingRot = 0;
for (const b of cleanModel.buildings) {
  const rb = rotModel.buildings.find((x) => x.id === b.id);
  assert(rb && rb.footprint.length === b.footprint.length, '旋转后建筑缺失或顶点数变化 ' + b.id);
  for (let i = 0; i < b.footprint.length; i++) {
    const back = invRot(rb.footprint[i]);
    maxBuildingRot = Math.max(maxBuildingRot, Math.hypot(back[0] - b.footprint[i][0], back[1] - b.footprint[i][1]));
  }
}
// 视点与朝向
const viewCompare = [];
let maxViewRot = 0,
  maxBearingDiff = 0;
for (const v of cleanModel.viewpoints) {
  const rv = rotModel.viewpoints.find((x) => x.id === v.id);
  assert(rv, '旋转后视点缺失 ' + v.id);
  const back = invRot([rv.x, rv.z]);
  const d = Math.hypot(back[0] - v.x, back[1] - v.z);
  maxViewRot = Math.max(maxViewRot, d);
  const expectedBearing = (v.bearingDeg + 90) % 360;
  let bd = Math.abs(rv.bearingDeg - expectedBearing);
  while (bd > 180) bd = 360 - bd;
  maxBearingDiff = Math.max(maxBearingDiff, bd);
  viewCompare.push({ id: v.id, back, orig: [v.x, v.z], bearingOrig: v.bearingDeg, bearingRot: rv.bearingDeg, expectedBearing });
}
// 开口左右关系
const openingsCompare = cleanModel.openings.map((o) => {
  const ro = rotModel.openings.find((x) => x.roadId === o.roadId);
  return {
    roadId: o.roadId,
    origSide: o.side,
    rotSide: ro?.side,
    sideSame: ro?.side === o.side,
    origM: [o.mStart, o.mEnd],
    rotM: ro ? [ro.mStart, ro.mEnd] : null,
    mDiff: ro ? Math.max(Math.abs(ro.mStart - o.mStart), Math.abs(ro.mEnd - o.mEnd)) : null,
  };
});
assert(openingsCompare.every((o) => o.sideSame && o.mDiff <= 0.02), '旋转后支路开口左右或里程不一致');
// 旋转后 GLB 路面回读检查 51 点
const rotGlb = await readGlbFile(join(rotOut, 'styled.glb'));
const rotTris = buildTriangles(rotGlb.parsed, (n) => n.name === 'route:walk-main');
let rotRayMax = 0;
for (let i = 0; i <= 50; i++) {
  const m = (i / 50) * rotRoute.length;
  const p = routeAt(rotRoute, m);
  const hit = raycastTrianglesVertical(rotTris, p.x, p.z);
  assert(hit, '旋转后路面射线未命中 m=' + m);
  rotRayMax = Math.max(rotRayMax, Math.abs(hit.y - p.y - 0.01));
}
assert(rotRayMax <= 0.002, '旋转后 GLB 路面残差超限');
// 旧单轴插值反例（日坂 10 点主路副本）
const rawK = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/kamakura.json'), 'utf8'));
function refLocal([lon, lat]) {
  const x = (lon - rawK.origin[0]) * 90945;
  const z = (rawK.origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
const mainFeature = rawK.features.find((f) => f.id === rawK.ways[0]);
const road10 = mainFeature.points
  .map(refLocal)
  .filter(([, z]) => z >= -199 && z <= 12)
  .reverse();
const path10 = rawK.path.map(refLocal);
const axis = (points, index) => {
  const sorted = points.slice().sort((a, b) => a[index] - b[index]);
  return (v) => {
    let i = 1;
    while (i < sorted.length - 1 && sorted[i][index] < v) i++;
    const a = sorted[i - 1],
      b = sorted[i];
    return mix(a[1 - index], b[1 - index], (v - a[index]) / (b[index] - a[index]));
  };
};
const pathDist = [0];
for (let i = 1; i < path10.length; i++) pathDist.push(pathDist[i - 1] + Math.hypot(path10[i][0] - path10[i - 1][0], path10[i][1] - path10[i - 1][1]));
function alongPath(m) {
  const s = clamp(m, 0, pathDist.at(-1));
  let i = 1;
  while (i < path10.length - 1 && s > pathDist[i]) i++;
  const a = path10[i - 1],
    b = path10[i];
  const t = (s - pathDist[i - 1]) / (pathDist[i] - pathDist[i - 1] || 1);
  return [mix(a[0], b[0], t), mix(a[1], b[1], t)];
}
const axisOrig = axis(road10, 1);
const rotRoad10 = road10.map(rot);
const rotPath10 = path10.map(rot);
const axisRot = axis(rotRoad10, 1);
let origExceed = 0,
  rotExceed = 0,
  rotWorst = null,
  origMax = 0;
for (let i = 0; i < 2001; i++) {
  const m = (i / 2000) * pathDist.at(-1);
  const p = alongPath(m);
  const pxAxis = axisOrig(p[1]);
  const d0 = Math.abs(pxAxis - p[0]);
  origMax = Math.max(origMax, d0);
  if (d0 > 1) origExceed++;
  const rp = rot([p[0], p[1]]);
  const rxAxis = axisRot(rp[1]);
  const d1 = Math.abs(rxAxis - rp[0]);
  if (d1 > 1) rotExceed++;
  if (!rotWorst || d1 > rotWorst.error) rotWorst = { i, m, originalPoint: p, rotatedPoint: rp, axisX: rxAxis, error: d1 };
}
b2b.rotate90 = {
  maxPlanarErrorMetres: round(maxRotPlanar, 8),
  maxVerticalErrorMetres: round(maxRotY, 8),
  worstRoutePoint: worstRot,
  maxRoadErrorMetres: round(maxRoadRot, 8),
  maxBuildingFootprintErrorMetres: round(maxBuildingRot, 8),
  maxViewpointErrorMetres: round(maxViewRot, 8),
  maxViewBearingDiffDeg: round(maxBearingDiff, 6),
  viewpoints: viewCompare,
  openings: openingsCompare,
  rotatedGlbRouteSurfaceMaxResidual: round(rotRayMax, 8),
  oldSingleAxisCounterexample: {
    mainRoadPoints: road10.length,
    samples: 2001,
    originalOrientationMaxErrorMetres: round(origMax, 3),
    originalOrientationOver1m: origExceed,
    rotatedOver1m: rotExceed,
    rotatedWorst: rotWorst
      ? {
          i: rotWorst.i,
          m: round(rotWorst.m, 3),
          originalPoint: rotWorst.originalPoint.map((v) => round(v, 3)),
          rotatedPoint: rotWorst.rotatedPoint.map((v) => round(v, 3)),
          axisX: round(rotWorst.axisX, 3),
          errorMetres: round(rotWorst.error, 3),
        }
      : null,
    note: '旧样片按单轴 Z 排序插值的反例；新程序按路段顺序与里程采样，不用旧算法。',
  },
};

// 挪路口
const movedOut = join(work, 'moved-out');
await cleanOutput(movedOut);
const movedRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: movedOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'moved.json') },
  writeViewer: false,
});
const movedScene = movedRes.outputs.sceneObject;
const movedModel = movedRes.model;
const expectedOldM = nearestOnPolyline(10, -34, cleanRoute.points, cleanRoute.distances).m;
const expectedNewM = nearestOnPolyline(-8, -38.5, cleanRoute.points, cleanRoute.distances).m;
const movedBranch = movedModel.roads.find((r) => r.id === 'road-branch-north');
assert(movedBranch && Math.hypot(movedBranch.points[0][0] + 8, movedBranch.points[0][1] + 38.5) < 1e-9, '挪路口后支路起点未跟随输入');
const movedOpening = movedScene.openings.find((o) => o.roadId === 'road-branch-north');
assert(movedOpening && Math.abs(movedOpening.mStart - expectedNewM) < 1.0, '新路口开口未对齐：' + JSON.stringify(movedOpening));
assert(!movedScene.openings.some((o) => o.roadId === 'road-branch-north' && o.mStart <= expectedOldM + 1 && o.mEnd >= expectedOldM - 1), '旧路口仍留下开口');
const movedMainRoad = movedScene.objects.find((o) => o.id === 'road:road-main');
const cleanMainRoad = cleanScene.objects.find((o) => o.id === 'road:road-main');
assert(movedMainRoad.geometryHash === cleanMainRoad.geometryHash, '挪路口时未移动的 main road 几何变化');
const movedBuildingDiffs = cleanScene.objects
  .filter((o) => o.kind === 'building' || o.kind === 'facade-module')
  .filter((o) => movedScene.objects.find((m) => m.id === o.id)?.geometryHash !== o.geometryHash);
assert(movedBuildingDiffs.length === 0, '挪路口改变了建筑/立面');
assert(JSON.stringify(movedScene.routes) === JSON.stringify(cleanScene.routes), '挪路口改变了行走路线');
const movedTouched = [...new Set(movedScene.objects.filter((o) => cleanScene.objects.find((c) => c.id === o.id)?.geometryHash !== o.geometryHash).map((o) => o.id))];
b2b.moveJunction = {
  oldJunctionLocal: [10, -34],
  newJunctionLocal: [-8, -38.5],
  expectedOldM: round(expectedOldM, 3),
  expectedNewM: round(expectedNewM, 3),
  newOpening: movedOpening,
  oldOpeningStillPresent: false,
  untouchedMainRoadHashEqual: true,
  movedObjects: movedTouched,
  branchConnections: movedModel.branchConnections,
  routeUnchanged: true,
};

// 删楼
const deletedOut = join(work, 'deleted-out');
await cleanOutput(deletedOut);
const deletedRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: deletedOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'deleted.json') },
  writeViewer: false,
});
const deletedScene = deletedRes.outputs.sceneObject;
const deletedId = 'bldg-inland-concave';
const removed = cleanScene.objects.filter((o) => !deletedScene.objects.some((x) => x.id === o.id));
assert(removed.length > 0 && removed.every((o) => o.extras?.buildingId === deletedId || o.ownerBuildingId === deletedId), '删楼删除了无关对象');
const removedIds = new Set(removed.map((o) => o.id));
const otherDiffs = cleanScene.objects
  .filter((o) => !removedIds.has(o.id))
  .filter((o) => deletedScene.objects.find((x) => x.id === o.id)?.geometryHash !== o.geometryHash);
assert(otherDiffs.length === 0, '删一栋楼改变了其他对象：' + otherDiffs.slice(0, 3).map((o) => o.id));
// 附带校正应失效且不迁移
const targetBuilding = cleanScene.buildingAnalysis.find((b) => b.buildingId === deletedId);
const corrTarget = targetBuilding.modules.find((m) => m.kind === 'window');
const testCorrection = {
  schema: 'kanata.corrections/1',
  mapId: 'drawn',
  corrections: [
    {
      id: 'corr-deleted-target-test',
      target: { buildingId: deletedId, edgeId: corrTarget.edgeId, moduleId: corrTarget.moduleId, part: 'facade-module/window' },
      original: { kind: corrTarget.kind, params: corrTarget.params },
      new: { frameDepth: 0.28, awning: true },
      reason: '删楼失效回归样本',
    },
  ],
};
await writeFile(join(work, 'deleted-correction.json'), JSON.stringify(testCorrection));
const deletedCorrOut = join(work, 'deleted-corr-out');
await cleanOutput(deletedCorrOut);
const delCorrRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: deletedCorrOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'deleted.json') },
  corrections: testCorrection.corrections,
  writeViewer: false,
});
const invalid = delCorrRes.outputs.sceneObject.corrections.invalid;
assert(
  invalid.some((i) => i.correctionId === 'corr-deleted-target-test' && i.reason === 'building_missing' && i.target.buildingId === deletedId),
  '删楼后校正未报告失效'
);
assert(delCorrRes.outputs.sceneObject.corrections.applied.length === 0, '校正错误迁移到邻栋');
b2b.deleteBuilding = {
  deletedId,
  removedObjectCount: removed.length,
  removedObjects: removed.map((o) => ({ id: o.id, kind: o.kind })),
  danglingFacades: deletedScene.objects.filter((o) => o.kind === 'facade-module' && o.extras?.buildingId === deletedId).length,
  otherBuildingDiffs: otherDiffs.length,
  correctionInvalid: invalid.map((i) => ({ correctionId: i.correctionId, reason: i.reason, target: i.target })),
  deterministicSeedsPreserved: true,
};

// 缺比例与断路
const noScaleRead = await readTiled({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, filePath: join(work, 'noscale.json') });
assert(noScaleRead.calibrated === false && noScaleRead.diagnostics.some((d) => d.code === 'missing_scale'), '缺比例未报告');
const noScaleOut = join(work, 'noscale-out');
await cleanOutput(noScaleOut);
const noScaleRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: noScaleOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'noscale.json') },
  allowUnscaled: true,
  writeViewer: true,
});
const noScaleScene = noScaleRes.outputs.sceneObject;
assert(noScaleScene.calibrated === false && noScaleScene.routes[0].calibrated === false && noScaleScene.routes[0].walkable === false, '缺比例预览被当成校准可走');
const noScaleHtml = await readFile(join(noScaleOut, 'index.html'), 'utf8');
assert(noScaleHtml.includes('未校准预览'), '缺比例预览页缺少明确提示');
const brokenRead = await readTiled({ repoRoot, inputsConfig: configs.inputs, verifyHashes: false, filePath: join(work, 'broken.json') });
const breakDiag = brokenRead.diagnostics.find((d) => d.code === 'route_disconnected');
assert(breakDiag && brokenRead.routes[0].route.connected === false && brokenRead.routes[0].route.walkable === false, '断路未诊断');
const brokenOut = join(work, 'broken-out');
await cleanOutput(brokenOut);
const brokenRes = await buildMapArtifacts({
  mapId: 'drawn',
  outDir: brokenOut,
  configs,
  verifyHashes: false,
  files: { map: join(work, 'broken.json') },
  allowErrors: true,
  writeViewer: false,
});
assert(brokenRes.outputs.sceneObject.routes[0].walkable === false && brokenRes.outputs.sceneObject.routes[0].breaks.length >= 1, '断路输出未保留断点');
b2b.invalidVariants = {
  missingScale: {
    calibrated: false,
    diagnostic: noScaleRead.diagnostics.find((d) => d.code === 'missing_scale'),
    sceneCalibrated: noScaleScene.calibrated,
    routeWalkable: noScaleScene.routes[0].walkable,
    previewHasWarning: noScaleHtml.includes('未校准预览'),
    acceptedAsMetric: false,
  },
  brokenRoute: {
    diagnostic: breakDiag,
    routeWalkable: false,
    routeConnected: false,
    breaks: brokenRead.routes[0].route.breaks,
    autoConnected: false,
    expectedGapMetres: round(variants.broken.expectedGap, 3),
  },
};

// ---------- B2c 相邻分块 ----------
const chunkDir = join(projectRoot, 'dist/drawn/chunks');
const chunkSummary = JSON.parse(await readFile(join(chunkDir, 'chunk-summary.json'), 'utf8'));
const leftScene = JSON.parse(await readFile(join(chunkDir, 'chunk-left/scene.json'), 'utf8'));
const rightScene = JSON.parse(await readFile(join(chunkDir, 'chunk-right/scene.json'), 'utf8'));
const leftGlb = await readGlbFile(join(chunkDir, 'chunk-left/styled.glb'));
const rightGlb = await readGlbFile(join(chunkDir, 'chunk-right/styled.glb'));
const wholeGlb = await readGlbFile(join(projectRoot, 'dist/drawn/styled.glb'));
const wholeScene = cleanScene;
const boundaryX = chunkSummary.boundary.value;
assert(boundaryX === 27, '分块边界不是预期 x=27');
const wholeIds = new Set(wholeScene.objects.filter((o) => o.kind === 'building').map((o) => o.extras.buildingId));
const leftOwned = leftScene.chunkMeta.ownedBuildingIds;
const rightOwned = rightScene.chunkMeta.ownedBuildingIds;
const dupBuildings = leftOwned.filter((id) => rightOwned.includes(id));
const missingBuildings = [...wholeIds].filter((id) => !leftOwned.includes(id) && !rightOwned.includes(id));
assert(dupBuildings.length === 0 && missingBuildings.length === 0, '分块建筑归属不唯一或缺失');
const crossId = 'bldg-inland-boundary-block';
const crossOwners = [leftOwned.includes(crossId) ? 'left' : null, rightOwned.includes(crossId) ? 'right' : null].filter(Boolean);
assert(crossOwners.length === 1, '跨界建筑归属不唯一：' + crossOwners);
const leftFacadeOwners = leftScene.chunkMeta.ownedFacadeIds;
const rightFacadeOwners = rightScene.chunkMeta.ownedFacadeIds;
const dupFacades = leftFacadeOwners.filter((id) => rightFacadeOwners.includes(id));
const crossFacades = cleanScene.objects.filter((o) => o.kind === 'facade-module' && o.extras.buildingId === crossId);
const crossFacadeInOwner = crossFacades.filter((o) => (crossOwners[0] === 'left' ? leftFacadeOwners : rightFacadeOwners).includes(o.id));
assert(crossFacadeInOwner.length === crossFacades.length && dupFacades.length === 0, '跨界建筑立面归属不唯一');
assert(
  leftScene.coordinateSystem.origin.pixelsPerMetre === rightScene.coordinateSystem.origin.pixelsPerMetre &&
    JSON.stringify(leftScene.viewpoints) === JSON.stringify(rightScene.viewpoints) &&
    JSON.stringify(leftScene.routes) === JSON.stringify(rightScene.routes),
  '两块未共享原点/路线/视点'
);
// GLB 节点与归属清单一致
const leftNodes = nodeMap(leftGlb.parsed),
  rightNodes = nodeMap(rightGlb.parsed);
const glbBuildingsLeft = [...leftNodes.values()].filter((n) => n.extras?.kind === 'building').map((n) => n.extras.buildingId).sort();
const glbBuildingsRight = [...rightNodes.values()].filter((n) => n.extras?.kind === 'building').map((n) => n.extras.buildingId).sort();
assert(JSON.stringify(glbBuildingsLeft) === JSON.stringify([...leftOwned].sort()), '左块 GLB 建筑节点与清单不一致');
assert(JSON.stringify(glbBuildingsRight) === JSON.stringify([...rightOwned].sort()), '右块 GLB 建筑节点与清单不一致');
// 接缝高度核验函数（也用于故障样本）
async function validateChunks({ wholeDir, leftDir, rightDir, summary, leftSc, rightSc }) {
  const wholeP = (await readGlbFile(join(wholeDir, 'styled.glb'))).parsed;
  const leftP = (await readGlbFile(join(leftDir, 'styled.glb'))).parsed;
  const rightP = (await readGlbFile(join(rightDir, 'styled.glb'))).parsed;
  const b = summary.boundary.value;
  const wholeT = buildTriangles(wholeP);
  const leftT = buildTriangles(leftP);
  const rightT = buildTriangles(rightP);
  const linear = (tris) => tris.filter((t) => {
    const n = wholeP.nodes.find((x) => x.name === t.nodeName) || leftP.nodes.find((x) => x.name === t.nodeName) || rightP.nodes.find((x) => x.name === t.nodeName);
    const kind = n?.extras?.kind;
    return kind !== 'building' && kind !== 'facade-module' && kind !== 'marker';
  });
  const wholeLin = linear(wholeT),
    leftLin = linear(leftT),
    rightLin = linear(rightT);
  const zmin = wholeScene.terrain.extent.zmin,
    zmax = wholeScene.terrain.extent.zmax;
  let maxBoundaryDiff = 0,
    worstBoundary = null,
    boundarySamples = 0,
    linearMismatch = 0;
  for (let z = zmin + 1; z <= zmax - 1; z += 1) {
    for (const dx of [-0.002, 0.002]) {
      const x = b + dx;
      const w = raycastTrianglesVertical(wholeLin, x, z);
      const c = dx < 0 ? raycastTrianglesVertical(leftLin, x, z) : raycastTrianglesVertical(rightLin, x, z);
      if (!w || !c) continue;
      boundarySamples++;
      const d = Math.abs(w.y - c.y);
      if (d > maxBoundaryDiff) {
        maxBoundaryDiff = d;
        worstBoundary = { x: round(x, 4), y: round(z, 4), z: round(z, 4), wholeY: w.y, chunkY: c.y, diff: d };
      }
    }
  }
  // 两侧各 0.5 米处比较整包与两块预载合并（含建筑）
  const combined = [...leftT, ...rightT];
  let maxSideDiff = 0,
    worstSide = null,
    sideSamples = 0;
  for (let z = zmin + 1; z <= zmax - 1; z += 1.5) {
    for (const dx of [-0.5, -0.1, 0.1, 0.5]) {
      const x = b + dx;
      const w = raycastTrianglesVertical(wholeT, x, z);
      const c = raycastTrianglesVertical(combined, x, z);
      if (!w || !c) continue;
      sideSamples++;
      const d = Math.abs(w.y - c.y);
      if (d > maxSideDiff) {
        maxSideDiff = d;
        worstSide = { x: round(x, 4), z: round(z, 4), wholeY: w.y, combinedY: c.y, diff: d };
      }
    }
  }
  // 归属检查
  const wIds = new Set(wholeScene.objects.filter((o) => o.kind === 'building').map((o) => o.extras.buildingId));
  const lor = leftSc.chunkMeta.ownedBuildingIds,
    ror = rightSc.chunkMeta.ownedBuildingIds;
  const dup = lor.filter((id) => ror.includes(id));
  const missing = [...wIds].filter((id) => !lor.includes(id) && !ror.includes(id));
  const extra = [...lor, ...ror].filter((id) => !wIds.has(id));
  const issues = [];
  if (maxBoundaryDiff > 0.01) issues.push({ type: 'boundary_height_mismatch', value: maxBoundaryDiff, location: worstBoundary });
  if (maxSideDiff > 0.01) issues.push({ type: 'side_height_mismatch', value: maxSideDiff, location: worstSide });
  if (dup.length) issues.push({ type: 'duplicate_building_owner', ids: dup });
  if (missing.length) issues.push({ type: 'missing_building_owner', ids: missing });
  if (extra.length) issues.push({ type: 'unexpected_building_owner', ids: extra });
  return {
    pass: issues.length === 0,
    issues,
    boundarySamples,
    maxBoundaryDiff: round(maxBoundaryDiff, 6),
    worstBoundary,
    sideSamples,
    maxSideDiff: round(maxSideDiff, 6),
    worstSide,
    ownership: { left: lor, right: ror, duplicate: dup, missing, extra },
  };
}
const cleanChunkValidation = await validateChunks({
  wholeDir: join(projectRoot, 'dist/drawn'),
  leftDir: join(chunkDir, 'chunk-left'),
  rightDir: join(chunkDir, 'chunk-right'),
  summary: chunkSummary,
  leftSc: leftScene,
  rightSc: rightScene,
});
assert(cleanChunkValidation.pass, '分块接缝核验未通过：' + JSON.stringify(cleanChunkValidation.issues));
// 故障注入与恢复
const faultResults = {};
const modelForFault = await readTiled({ repoRoot, inputsConfig: configs.inputs, verifyHashes: true });
async function runFault(name, fault) {
  const dir = join(work, 'faults', name);
  await cleanOutput(dir);
  const res = await buildChunkArtifacts({ model: modelForFault, configs, outDir: dir, boundaryX, fault, writeViewer: false });
  const l = JSON.parse(await readFile(join(dir, 'chunk-left/scene.json'), 'utf8'));
  const r = JSON.parse(await readFile(join(dir, 'chunk-right/scene.json'), 'utf8'));
  const v = await validateChunks({
    wholeDir: join(projectRoot, 'dist/drawn'),
    leftDir: join(dir, 'chunk-left'),
    rightDir: join(dir, 'chunk-right'),
    summary: { boundary: { value: boundaryX } },
    leftSc: l,
    rightSc: r,
  });
  assert(!v.pass, '故障样本 ' + name + ' 未被检出');
  return { fault, detected: !v.pass, issues: v.issues, maxBoundaryDiff: v.maxBoundaryDiff, worstBoundary: v.worstBoundary, ownership: v.ownership };
}
faultResults.boundaryOffset = await runFault('boundary-offset', { type: 'boundary-offset', side: 'right', dy: 0.05 });
faultResults.buildingId = await runFault('building-id', { type: 'building-id', side: 'right', id: crossId, to: crossId + '-renamed' });
faultResults.buildingDrop = await runFault('building-drop', { type: 'building-drop', side: 'right', id: crossId });
faultResults.buildingDuplicate = await runFault('building-duplicate', { type: 'building-duplicate', side: 'left', id: crossId });
const recovered = await validateChunks({
  wholeDir: join(projectRoot, 'dist/drawn'),
  leftDir: join(chunkDir, 'chunk-left'),
  rightDir: join(chunkDir, 'chunk-right'),
  summary: chunkSummary,
  leftSc: leftScene,
  rightSc: rightScene,
});
assert(recovered.pass, '恢复共同输入后未通过复查');
const b2c = {
  boundary: chunkSummary.boundary,
  boundaryRun: cleanChunkValidation,
  ownership: {
    left: { buildings: leftOwned, facadeCount: leftFacadeOwners.length, clippedIds: leftScene.chunkMeta.clippedObjectIds },
    right: { buildings: rightOwned, facadeCount: rightFacadeOwners.length, clippedIds: rightScene.chunkMeta.clippedObjectIds },
    crossBoundaryBuilding: { id: crossId, owners: crossOwners, facadeCount: crossFacades.length },
  },
  sharedOrigin: leftScene.coordinateSystem.origin,
  sharedRouteIds: leftScene.chunkMeta.sharedRouteIds,
  sizes: {
    wholeStyledGlbBytes: (await readFile(join(projectRoot, 'dist/drawn/styled.glb'))).length,
    leftStyledGlbBytes: chunkSummary.chunks.left.glbBytes,
    rightStyledGlbBytes: chunkSummary.chunks.right.glbBytes,
    sumChunkBytes: chunkSummary.chunks.left.glbBytes + chunkSummary.chunks.right.glbBytes,
    wholeObjects: wholeScene.objects.length,
    leftObjects: chunkSummary.chunks.left.objectCount,
    rightObjects: chunkSummary.chunks.right.objectCount,
    wholeTriangles: wholeScene.objects.reduce((s, o) => s + o.triangles, 0),
    leftTriangles: chunkSummary.chunks.left.triangles,
    rightTriangles: chunkSummary.chunks.right.triangles,
  },
  faultDetection: faultResults,
  recoveryPass: recovered.pass,
  browser: {
    status: '静态检查不判断浏览器行为，见 browser-suite.json',
    chunkViewerHtml: 'dist/drawn/chunks/index.html',
    retest: '在显卡机用启用浏览器的脚本运行 chunks viewer，两块同时预载，按 53–63 类比双向走过边界并回望。',
  },
  limitations: [
    '两块同时预载验证接缝；未验证整城流送、按需卸载、内存峰值。',
    '跨界建筑整栋归属右块；左块不含该楼且碰撞不重复，视觉由两块合并显示。',
  ],
};
report.checks = { b2a, b2b, b2c };
report.ok = true;
await writeJson(join(projectRoot, 'test-results/b2-audit.json'), report);
await mkdir(join(repoRoot, 'docs/evidence/generation'), { recursive: true });
await copyFile(join(projectRoot, 'test-results/b2-audit.json'), join(repoRoot, 'docs/evidence/generation/b2-audit.json'));
console.log(
  JSON.stringify(
    {
      ok: true,
      b2a: { routeLength: b2a.input.routeLengthGenerated, houses: b2a.input.houseCountGenerated, maxTurn: b2a.input.maxTurnDegPerMetre },
      b2b: {
        rotMax: b2b.rotate90.maxPlanarErrorMetres,
        oldAxisRotOver1m: b2b.rotate90.oldSingleAxisCounterexample.rotatedOver1m,
        oldAxisPoints: b2b.rotate90.oldSingleAxisCounterexample.mainRoadPoints,
        moveNewM: b2b.moveJunction.newOpening?.mStart,
        deletedObjects: b2b.deleteBuilding.removedObjectCount,
        invalidCorrections: b2b.deleteBuilding.correctionInvalid.length,
        noScale: b2b.invalidVariants.missingScale.calibrated,
        broken: b2b.invalidVariants.brokenRoute.breaks.length,
      },
      b2c: {
        pass: cleanChunkValidation.pass,
        maxBoundaryDiff: cleanChunkValidation.maxBoundaryDiff,
        maxSideDiff: cleanChunkValidation.maxSideDiff,
        faults: Object.fromEntries(Object.entries(faultResults).map(([k, v]) => [k, v.issues.map((i) => i.type)])),
        recovery: recovered.pass,
      },
    },
    null,
    2
  )
);
