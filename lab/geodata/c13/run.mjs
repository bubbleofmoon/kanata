// C13 · 第二个真实地区复测：真实第二地区缺失，用共用转换器做镰仓只读回归 + 明确标注的自制第二地区代理。
import { resolve } from 'node:path';
import { readFile } from 'node:fs/promises';
import {
  ROOT, LAB, EVIDENCE, ensureDir, writeJson, writeText, readJson, sha256Buffer, sha256File, round, r3, r4,
  syntheticRecord, provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, nowIso,
  runBrowserOrBlocked, inspectOfflineHtml,
} from '../lib/common.mjs';
import { convertMap, STYLE_TEMPLATE, checkModesNoForbidden } from './converter.mjs';

const OUT = resolve(LAB, 'dist/c13');
const RES = resolve(LAB, 'test-results/c13');
await ensureDir(OUT);
await ensureDir(RES);

// ---------- 地图 1：仓库只读真实快照回归（不是转换新地区） ----------
const osm = await readJson(resolve(ROOT, 'examples/kamakura/data/kamakura.json'));
const plateau = await readJson(resolve(ROOT, 'examples/kamakura/data/plateau.json'));
const terrainJson = await readJson(resolve(ROOT, 'examples/kamakura/data/terrain.json'));
const origin = osm.origin;
const local = ([lon, lat]) => {
  const x = (lon - origin[0]) * 90945, z = (origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
};
const roadsFromOsm = osm.features.filter((f) => f.type === 'road').map((f) => ({
  id: `way-${f.id}`, kind: f.kind || 'road', widthM: f.id === 165632713 ? 5.6 : f.kind === 'service' ? 3.45 : f.kind === 'residential' ? 4.1 : 3.6,
  points: f.points.map(local).map((p) => [r3(p[0]), r3(p[1])]),
}));
const terrainRows = terrainJson.decimetres.map((row) => row.map((v) => (v == null ? null : v / 10)));
const cols = terrainRows[0].length, rowsN = terrainRows.length;
const corner = local([osm.origin[0], osm.origin[1]]); // 原点局部 0,0 对应道口
// 由 geo.js 同样投影下（xmin,zmin 为局部坐标范围）构造通用地形输入
const kamakuraInput = {
  id: 'kamakura-readonly-regression',
  label: '镰仓道口只读快照回归',
  factClass: 'real-readonly',
  license: '混合：OSM ODbL 1.0；鎌倉市 PLATEAU PDL 1.0；神奈川县 CC BY 4.0（详见 NOTICE）',
  attribution: '© OpenStreetMap contributors；出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」；データ提供：（神奈川県環境農政局緑政部森林再生課）',
  frame: { x: 'east', y: 'up', z: 'south', note: '局部米制，原点为道口；与 examples/kamakura/src/geo.js 同一投影' },
  terrain: {
    xmin: terrainJson.xmin, zmin: terrainJson.zmin, step: terrainJson.step,
    bounds: { minX: terrainJson.xmin, maxX: terrainJson.xmin + (cols - 1) * terrainJson.step, minZ: terrainJson.zmin, maxZ: terrainJson.zmin + (rowsN - 1) * terrainJson.step },
    rows: terrainRows,
  },
  roads: roadsFromOsm,
  buildings: plateau.buildings.map((b) => ({ id: b.id, base: b.base, height: b.height, footprint: b.footprint })),
  route: { id: 'nissaka-main-route', points: osm.path.map(local) },
  viewpoints: osm.views.map((v) => ({ id: `view-${v.index}`, x: r3(local(osm.path[v.index])[0]), z: r3(local(osm.path[v.index])[1]), yawDeg: v.bearing })),
  vegetationEvidence: [],
  controlPoints: [
    { id: 'km-route-start', kind: 'road', x: r3(local(osm.path[0])[0]), z: r3(local(osm.path[0])[1]), expect: { walkable: true, maxRoadDistanceM: 0.25, roadId: 'way-165632713' } },
    { id: 'km-route-end', kind: 'road', x: r3(local(osm.path[4])[0]), z: r3(local(osm.path[4])[1]), expect: { walkable: true, maxRoadDistanceM: 0.25, roadId: 'way-165632713' } },
    { id: 'km-off-road', kind: 'off-road', x: -20, z: 64, expect: { walkable: false } },
    { id: 'km-building-concave', kind: 'building', x: 37.2, z: -54.2, expect: { buildingId: 'bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8', height: 7.4, base: 29.33 } },
  ],
  localeNotes: { hasRail: true, hasCoast: true, country: 'JP', sourceFiles: ['kamakura.json', 'plateau.json', 'terrain.json'] },
  authorDecorations: [],
};

// ---------- 地图 2：自制第二地区（明确标注虚构/非真实地区） ----------
const EXTENT = 120, XMIN = -10, ZMIN = -10, STEP = 2;
const groundH = (x, z) => 28 - 0.09 * x + 0.02 * z + 1.2 * Math.sin(x / 14) * Math.cos(z / 16);
const rows = [], cols2 = Math.round(EXTENT / STEP) + 1;
for (let j = 0; j < cols2; j++) {
  const row = [];
  for (let i = 0; i < cols2; i++) row.push(r3(groundH(XMIN + i * STEP, ZMIN + j * STEP), 3));
  rows.push(row);
}
const mainPts = [[5, 8], [20, 26], [36, 38], [45, 45], [58, 58], [76, 72], [92, 88], [105, 100]];
const branchPts = [[45, 45], [45, 62], [44, 80], [46, 101]];
const loopPts = [[20, 26], [28, 14], [42, 18], [45, 45]];
const secondBuildingsSpec = [
  { id: 'region2-bldg-1', x0: 24, z0: 44, x1: 35, z1: 55, height: 6.5 },
  { id: 'region2-bldg-2', x0: 56, z0: 30, x1: 67, z1: 40, height: 8.2 },
  { id: 'region2-bldg-3', x0: 72, z0: 82, x1: 83, z1: 93, height: 5.4, concave: true },
  { id: 'region2-bldg-4', x0: 52, z0: 66, x1: 61, z1: 78, height: 7.1 },
];
function rectPoly(x0, z0, x1, z1) { return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]]; }
function meanGround(poly) {
  const heights = [];
  for (let z = 0; z <= 10; z++) for (let x = 0; x <= 10; x++) {
    const px = Math.min(...poly.map((p) => p[0])) + (Math.max(...poly.map((p) => p[0])) - Math.min(...poly.map((p) => p[0]))) * x / 10;
    const pz = Math.min(...poly.map((p) => p[1])) + (Math.max(...poly.map((p) => p[1])) - Math.min(...poly.map((p) => p[1]))) * z / 10;
    if (pointInPoly(px, pz, poly)) heights.push(groundH(px, pz));
  }
  return heights.reduce((s, v) => s + v, 0) / (heights.length || 1);
}
function pointInPoly(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
const secondBuildings = secondBuildingsSpec.map((b) => {
  let fp;
  if (b.concave) {
    fp = [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z0 + 3], [b.x0 + 4, b.z0 + 3], [b.x0 + 4, b.z1], [b.x0, b.z1]];
  } else fp = rectPoly(b.x0, b.z0, b.x1, b.z1);
  const base = r3(meanGround(fp) - 0.05, 3);
  return { id: b.id, base, height: b.height, footprint: fp.map((p) => p.map((v) => r3(v))) };
});
// 事先登记的控制点与期望值（来自自制设计函数，非实测）
const span1 = { x: 20, z: 26 }, span2 = { x: 36, z: 38 };
const span1H = groundH(span1.x, span1.z), span2H = groundH(span2.x, span2.z);
const secondInput = {
  id: 'region2-self-made-proxy',
  label: '第二地区样例（自制虚构，非真实地区）',
  factClass: 'synthetic-self-made',
  license: '项目自有代码生成，随仓库 LICENSE；不含真实地理位置、影像或第三方模型',
  attribution: 'lab/geodata/c13/run.mjs 固定种子生成',
  frame: { x: 'east', y: 'up', z: 'south', note: '虚构局部原点，无经纬度地理锚点；米制。' },
  terrain: { xmin: XMIN, zmin: ZMIN, step: STEP, bounds: { minX: XMIN, maxX: XMIN + (cols2 - 1) * STEP, minZ: ZMIN, maxZ: ZMIN + (cols2 - 1) * STEP }, rows },
  roads: [
    { id: 'r2-main', kind: 'main', widthM: 5.0, points: mainPts },
    { id: 'r2-branch', kind: 'branch', widthM: 3.6, points: branchPts },
    { id: 'r2-loop', kind: 'loop', widthM: 3.4, points: loopPts },
  ],
  buildings: secondBuildings,
  route: { id: 'r2-route', points: mainPts },
  viewpoints: mainPts.filter((_, i) => [0, 2, 3, 5, 7].includes(i)).map((p, i) => ({ id: `r2-view-${i + 1}`, x: p[0], z: p[1], yawDeg: (i * 45) % 360 })),
  vegetationEvidence: [
    { id: 'r2-tree-1', x: 38, z: 47, species: 'keyaki', evidence: 'mapped-tagged' },
    { id: 'r2-tree-2', x: 70, z: 62, species: null, evidence: 'unknown' },
    { id: 'r2-tree-3', x: 64, z: 86, species: 'momiji', evidence: 'author-specified' },
  ],
  controlPoints: [
    { id: 'r2-junction', kind: 'road', x: 45, z: 45, expect: { walkable: true, maxRoadDistanceM: 0.1, roadId: 'r2-main' } },
    { id: 'r2-branch-mid', kind: 'road', x: 45, z: 62, expect: { walkable: true, maxRoadDistanceM: 0.2, roadId: 'r2-branch' } },
    { id: 'r2-loop', kind: 'road', x: 28, z: 14, expect: { walkable: true, maxRoadDistanceM: 0.1, roadId: 'r2-loop' } },
    { id: 'r2-off-road', kind: 'off-road', x: 80, z: 20, expect: { walkable: false } },
    { id: 'r2-span', kind: 'span', x: span1.x, z: span1.z, to: [span2.x, span2.z], expect: { distanceM: round(Math.hypot(span2.x - span1.x, span2.z - span1.z), 3), heightDeltaM: round(span2H - span1H, 3), slope: round((span2H - span1H) / Math.hypot(span2.x - span1.x, span2.z - span1.z), 4) } },
    { id: 'r2-building-ground', kind: 'building', x: 29, z: 49, expect: { buildingId: 'region2-bldg-1', base: secondBuildings[0].base, height: 6.5, footprintContainsPoint: true } },
  ],
  authorDecorations: [
    { id: 'r2-author-sign', mode: 'free', kind: 'sign', x: 68, z: 92, basis: 'author-specified', note: '自由演绎补充标识物，非实测；不移动已有树位' },
  ],
  localeNotes: { inland: true, hasRail: false, hasCoast: false, seasonFixture: 'no-flowering-assets', placeDifferences: '内陆缓坡、T 岔口与环路、无海岸/轨道/花木任务布景' },
  missingInputs: ['真实第二地区授权矢量/地形/建筑数据', '真实地区植被与景观依据', '真实地区控制点/独立核验'],
};

// 共用入口转换；冻结生成器与模板后保留输出并复测
const converterPath = resolve(LAB, 'c13/converter.mjs');
const converterSha = await sha256File(converterPath);
const templateCanonical = JSON.stringify(STYLE_TEMPLATE, Object.keys(STYLE_TEMPLATE).sort());
const templateSha = await sha256Buffer(Buffer.from(JSON.stringify(STYLE_TEMPLATE)));
const kamakuraOut1 = convertMap(kamakuraInput);
const secondOut1 = convertMap(secondInput);
// 同一输入再跑一次核对确定性
const kamakuraOut2 = convertMap(kamakuraInput);
const secondOut2 = convertMap(secondInput);
const stripTiming = (o) => JSON.stringify({ ...o, timingMs: 0 });
const deterministic = stripTiming(kamakuraOut1) === stripTiming(kamakuraOut2) && stripTiming(secondOut1) === stripTiming(secondOut2);
await writeJson(resolve(OUT, 'kamakura-regression.json'), kamakuraOut1);
await writeJson(resolve(OUT, 'second-region.json'), secondOut1);
await writeJson(resolve(OUT, 'second-region-input.json'), secondInput);
// 冻结快照（保留首轮自动输出）
await writeJson(resolve(OUT, 'first-run-snapshot.json'), {
  frozenAt: nowIso(), converterSha256: converterSha, templateSha256: templateSha,
  outputs: { kamakura: sha256Buffer(Buffer.from(JSON.stringify(kamakuraOut1))), secondRegion: sha256Buffer(Buffer.from(JSON.stringify(secondOut1))) },
  factClass: 'snapshot',
});

// 控制点与模式核对
const kmChecks = {
  buildingCount71: kamakuraOut1.buildings.length === 71,
  routeLengthMatchesBaseline: Math.abs(kamakuraOut1.route.lengthM - 92.54560596748617) < 1e-4,
  controlsPass: kamakuraOut1.controls.every((c) => c.ok),
  routePointCountMatches: kamakuraOut1.route.pointCount === 5,
};
const secondChecks = {
  controlsPass: secondOut1.controls.every((c) => c.ok),
  roadNetworkConnected: secondOut1.roadGraph.connected === true && secondOut1.roadGraph.connectedComponents === 1,
  routeWalkable: secondOut1.route.profile.every((p) => Math.abs(p.h - groundH(p.x, p.z)) < 0.02),
  buildingsGrounded: secondOut1.buildings.every((b) => Math.abs(b.baseMinusGroundMean) <= 0.35),
  concaveBuildingKept: secondOut1.buildings.find((b) => b.id === 'region2-bldg-3').vertexCount === 6,
  viewpointsWalkable: secondOut1.viewpoints.every((v) => v.walkable),
  noPlaceNameBranches: !/kamakura|nissaka|165632713|bldg_87c8|sakura|海岸|电车/i.test(await readFile(converterPath, 'utf8')),
  restoredOnlyEvidenced: secondOut1.modes.restored.vegetation.length === 1 && secondOut1.modes.restored.vegetation[0].id === 'r2-tree-1',
  unknownLeftBlank: secondOut1.modes.restored.omittedVegetation.some((v) => v.id === 'r2-tree-2' && v.reason === 'species-unknown-leave-blank') && secondOut1.modes.free.omittedVegetation.some((v) => v.id === 'r2-tree-2'),
  freeAddsAuthorSpecifiedOnly: secondOut1.modes.free.vegetation.length === 2 && secondOut1.modes.free.vegetation.some((v) => v.id === 'r2-tree-3'),
  whiteHasNoVegetation: secondOut1.modes.white.vegetation.length === 0,
  treePositionsUnchangedAcrossModes: (() => {
    const mapR = new Map(secondOut1.modes.restored.vegetation.map((v) => [v.id, v]));
    return secondOut1.modes.free.vegetation.every((v) => {
      if (!mapR.has(v.id)) return true;
      const o = mapR.get(v.id);
      return o.x === v.x && o.z === v.z && o.y === v.y;
    });
  })(),
  noSakuraOrImportedSetDressing: (() => {
    const tokens = checkModesNoForbidden(secondOut1, ['sakura', '樱花', 'rail', 'coast', 'school', '电车']);
    return tokens.length === 0;
  })(),
  selfMadeNotReal: secondOut1.factClass === 'synthetic-self-made',
};

// 离线页面数据（地图 1 + 地图 2）
const viewerData = {
  factClass: 'real-readonly-regression + synthetic-self-made-proxy',
  disclaimer: '地图 1 为仓库只读镰仓快照回归；地图 2 为明确标注的自制虚构第二地区，非真实复测通过。',
  style: STYLE_TEMPLATE,
  maps: {
    kamakura: { ...kamakuraOut1, terrainData: kamakuraInput.terrain },
    second: { ...secondOut1, terrainData: secondInput.terrain },
  },
  order: ['second', 'kamakura'],
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(viewerData) + ';\n');
const htmlBuilt = await buildOfflineHtml({
  entry: resolve(LAB, 'c13/viewer.js'),
  template: resolve(LAB, 'c13/template.html'),
  outFile: resolve(OUT, 'C13-scenes.html'),
});
const staticCheck = await inspectOfflineHtml(htmlBuilt.path, ['C13', '自制']);
const browserReport = await runBrowserOrBlocked('C13 双地图三模式同机位核对', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, htmlBuilt.path, { width: 1100, height: 720 });
  await page.waitForFunction(() => window.c13 && window.c13.ready, null, { timeout: 20000 });
  const initial = await page.evaluate(() => window.c13.state());
  const restored = await page.evaluate(() => window.c13.setMode('restored'));
  const free = await page.evaluate(() => window.c13.setMode('free'));
  const white = await page.evaluate(() => window.c13.setMode('white'));
  const km = await page.evaluate(() => window.c13.setMap('kamakura'));
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0,
    errors, network, initial, restored, free, white, km,
    checks: {
      noNetwork: network.length === 0, noErrors: errors.length === 0,
      defaultSecondMap: initial.mapId === 'region2-self-made-proxy',
      modesKeepCamera: [restored, free, white].every((s) => JSON.stringify(s.camera) === JSON.stringify(initial.camera)),
      restoredTreeCount: restored.treeIds.length === 1,
      freeTreeCount: free.treeIds.length === 2,
      whiteNoTrees: white.treeIds.length === 0,
      treePositionsStable: restored.treePositions.length > 0 && restored.treePositions.every((p) => {
        const q = free.treePositions.find((t) => t.id === p.id);
        return q && q.x === p.x && q.z === p.z;
      }),
      kamakuraRegressionRenders: km.mapId === 'kamakura-readonly-regression' && km.buildingCount === 71,
    },
  };
});
const browserCheckValue = browserReport.available ? Object.values(browserReport.checks.checks).every(Boolean) : 'blocked-by-sandbox';
const checks = {
  ...kmChecks,
  ...secondChecks,
  generatorFrozen: converterSha.length === 64 && templateSha.length === 64,
  deterministicRerun: deterministic,
  offlineHtmlStaticPass: Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean) && staticCheck.checks.expectedStrings,
  browserChecksPass: browserCheckValue,
  realSecondRegionTested: false,
  humanAdaptationMinutesMeasured: false,
};
const summary = {
  ticket: 'C13',
  generatedAt: nowIso(),
  factClass: 'real-readonly-regression + synthetic-self-made-proxy',
  disclaimer: '未取得第二个真实地区的授权数据；自制第二地区仅验证共用转换器、模式隔离、地域误配与控制点，不构成 C13 真实复测通过。',
  startup: {
    secondRealRegionPresent: false,
    missing: ['第二个真实地区的授权道路/地形/建筑数据', '当地景观与植被依据', '独立核验控制点', '目标地区地图许可'],
    syntheticFallback: '固定种子生成内陆缓坡 T 岔口+环路自制第二地区；地图 1 用只读镰仓快照做回归',
  },
  freeze: {
    converter: rel(converterPath), converterSha256: converterSha,
    styleTemplate: { id: STYLE_TEMPLATE.id, version: STYLE_TEMPLATE.version, sha256: templateSha, canonicalKeys: Object.keys(STYLE_TEMPLATE).sort() },
    deterministicRerun: deterministic,
    firstRunSnapshot: rel(resolve(OUT, 'first-run-snapshot.json')),
    automationMs: { kamakura: kamakuraOut1.timingMs, second: secondOut1.timingMs },
    humanAdaptationMinutes: null,
  },
  maps: {
    kamakura: {
      input: 'examples/kamakura/data (read-only)',
      summary: {
        buildings: kamakuraOut1.buildings.length, roads: kamakuraOut1.roads.length,
        routeLengthM: kamakuraOut1.route.lengthM, maxGrade: kamakuraOut1.route.maxGrade,
        roadComponents: kamakuraOut1.roadGraph.connectedComponents,
        buildingGroundingRangeM: [r3(Math.min(...kamakuraOut1.buildings.map((b) => b.baseMinusGroundMean ?? 0))), r3(Math.max(...kamakuraOut1.buildings.map((b) => b.baseMinusGroundMean ?? 0)))],
      },
      controls: kamakuraOut1.controls,
      checks: kmChecks,
      factClass: 'real-readonly',
    },
    secondRegion: {
      factClass: 'synthetic-self-made',
      label: secondOut1.label,
      summary: {
        buildings: secondOut1.buildings.length, roads: secondOut1.roads.length,
        routeLengthM: secondOut1.route.lengthM, maxGrade: secondOut1.route.maxGrade,
        roadComponents: secondOut1.roadGraph.connectedComponents,
        viewpoints: secondOut1.viewpoints.length,
        buildingGrounding: secondOut1.buildings.map((b) => ({ id: b.id, baseMinusGroundMean: b.baseMinusGroundMean, vertexCount: b.vertexCount })),
      },
      controls: secondOut1.controls,
      modes: Object.fromEntries(Object.entries(secondOut1.modes).map(([k, m]) => [k, {
        vegetation: m.vegetation.map((v) => ({ id: v.id, species: v.species, form: v.form, x: v.x, z: v.z })),
        omitted: m.omittedVegetation, decorations: m.decorations, palette: m.palette,
      }])),
      checks: secondChecks,
      placeDifferences: secondInput.localeNotes,
    },
  },
  checks,
  stopDecision: {
    triggeredPartially: true,
    reason: '真实第二地区资料与许可缺失，按停止条件暂停真实跨城市推广；共用转换器、控制点核对、模式隔离与镰仓回归已用代理验证。',
    nextMinimum: ['提供第二个真实地区获准输入与局部原点/椭圆参数', '独立登记控制点、关键路口、建筑与当地植被依据', '冻结模板后封存自动初稿并复测原两图，记录人工修正分钟数'],
  },
  artifacts: {
    html: rel(htmlBuilt.path), htmlBytes: htmlBuilt.bytes,
    kamakuraJson: rel(resolve(OUT, 'kamakura-regression.json')),
    secondRegionJson: rel(resolve(OUT, 'second-region.json')),
    secondRegionInput: rel(resolve(OUT, 'second-region-input.json')),
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  provenance: provenance({
    inputs: [
      { id: 'kamakura-readonly', kind: 'real-readonly', source: 'examples/kamakura/data', license: 'OSM ODbL 1.0 / PLATEAU PDL 1.0 / 神奈川 CC BY 4.0' },
      syntheticRecord('c13-second-region', '自制裁样第二地区（内陆缓坡、T 岔口+环路、4 栋楼、植被依据样例）', '局部米制'),
    ],
    tools: toolVersions(), licenses: licenses(),
  }),
};
// 明确允许未测项为 false 的仅 realSecondRegionTested / humanAdaptationMinutesMeasured；其余必须通过
const mustPass = Object.entries(checks).filter(([k]) => !['browserChecksPass', 'realSecondRegionTested', 'humanAdaptationMinutesMeasured'].includes(k));
if (!mustPass.every(([, v]) => v === true)) {
  console.error(JSON.stringify({ checks, km: kamakuraOut1.controls, second: secondOut1.controls, secondModes: secondOut1.modes }, null, 2));
  throw new Error('C13 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C13.json'), summary);
console.log('C13 OK', JSON.stringify({
  kamakuraRouteLengthM: kamakuraOut1.route.lengthM,
  kamakuraBuildings: kamakuraOut1.buildings.length,
  secondControlsPass: secondChecks.controlsPass,
  secondRoadComponents: secondOut1.roadGraph.connectedComponents,
  restoredTrees: secondOut1.modes.restored.vegetation.length,
  freeTrees: secondOut1.modes.free.vegetation.length,
  forbiddenTokens: checkModesNoForbidden(secondOut1, ['sakura', 'rail', 'coast', 'school']),
  deterministic,
  browser: browserCheckValue,
  html: rel(htmlBuilt.path),
}));
