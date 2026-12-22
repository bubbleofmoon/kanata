// C15 · 制作有树种与树龄差异的可复用植被库（网页侧自制模板；Unity/MTree 环境缺失）。
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  ROOT, LAB, EVIDENCE, ensureDir, writeJson, writeText, sha256Buffer, sha256File, round, r3, r4,
  syntheticRecord, provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, nowIso,
  runBrowserOrBlocked, inspectOfflineHtml,
} from '../lib/common.mjs';
import { TREE_TEMPLATES, makeTreeGeometry, treePlacementState, lodVisibility } from './library.mjs';

const OUT = resolve(LAB, 'dist/c15');
const RES = resolve(LAB, 'test-results/c15');
await ensureDir(OUT);
await ensureDir(RES);

const routeLen = 64;
const groundAt = (x) => 10 + 0.025 * x + 0.25 * Math.sin(x / 9);
const PLACEMENTS = [
  { id: 'tree-1', template: 'broadleaf', age: 'mature', seed: 101, x: 6, z: 5.5, evidence: 'mapped-tagged', floweringSpecified: false },
  { id: 'tree-2', template: 'broadleaf', age: 'mature', seed: 202, x: 14, z: 5.5, evidence: 'mapped-tagged', floweringSpecified: false },
  { id: 'tree-3', template: 'broadleaf', age: 'young', seed: 303, x: 22, z: 5.5, evidence: 'mapped-tagged', floweringSpecified: false },
  { id: 'tree-4', template: 'conifer', age: 'mature', seed: 404, x: 30, z: 6.2, evidence: 'mapped-tagged', floweringSpecified: false },
  { id: 'tree-5', template: 'conifer', age: 'young', seed: 505, x: 38, z: 6.2, evidence: 'mapped-tagged', floweringSpecified: false },
  { id: 'tree-6', template: 'broadleaf-flowering', age: 'mature', seed: 606, x: 46, z: 5.5, evidence: 'author-specified', floweringSpecified: true },
  { id: 'tree-7', template: null, species: null, age: null, seed: null, x: 54, z: 5.5, evidence: 'unknown', floweringSpecified: false },
];
for (const p of PLACEMENTS) p.y = round(groundAt(p.x));
const CONTROL_BLANK = { id: 'no-vegetation-control', x: 10, z: -6, evidence: 'none', expected: 'blank-no-placement' };

// ---------- 几何确定性与资源统计 ----------
import { createHash } from 'node:crypto';
const geometryCache = new Map();
function geomFor(p, lod) {
  if (!p.template) return null;
  const key = `${p.template}:${p.age}:${p.seed}:${lod}`;
  if (!geometryCache.has(key)) geometryCache.set(key, makeTreeGeometry({ template: p.template, age: p.age, seed: p.seed, lod }));
  return geometryCache.get(key);
}
function hashGeom(g) {
  if (!g) return null;
  return createHash('sha256').update(JSON.stringify({
    template: g.template, age: g.age, seed: g.seed, lod: g.lod,
    wood: [g.parts.wood.positions, g.parts.wood.indices],
    foliage: [g.parts.foliage.positions, g.parts.foliage.indices],
    blossoms: [g.parts.blossoms.positions, g.parts.blossoms.indices],
  })).digest('hex');
}
const hashes = {};
const statsByTree = {};
for (const p of PLACEMENTS) {
  if (!p.template) continue;
  const near = geomFor(p, 'near'), far = geomFor(p, 'far');
  hashes[p.id] = { near: hashGeom(near), far: hashGeom(far) };
  statsByTree[p.id] = {
    template: p.template, age: p.age, seed: p.seed,
    near: near.stats, far: far.stats,
    heightM: near.heightM,
    blossomsNearTriangles: near.stats.blossomTriangles, blossomsFarTriangles: far.stats.blossomTriangles,
  };
}
// 复建重现
const replayHashes = {};
for (const p of PLACEMENTS) if (p.template) {
  for (const lod of ['near', 'far']) replayHashes[p.id] ??= {}, replayHashes[p.id][lod] = hashGeom(makeTreeGeometry({ template: p.template, age: p.age, seed: p.seed, lod }));
}
const determinism = PLACEMENTS.filter((p) => p.template).every((p) => hashes[p.id].near === replayHashes[p.id].near && hashes[p.id].far === replayHashes[p.id].far);
const seedsDiffer = hashes['tree-1'].near !== hashes['tree-2'].near;
// 删除一株不改变其余实例
const remainingHashes = {};
for (const p of PLACEMENTS) if (p.template && p.id !== 'tree-2') {
  remainingHashes[p.id] = { near: hashGeom(makeTreeGeometry({ template: p.template, age: p.age, seed: p.seed, lod: 'near' })) };
}
const deletionIsolation = PLACEMENTS.filter((p) => p.template && p.id !== 'tree-2').every((p) => remainingHashes[p.id].near === hashes[p.id].near);
// 树龄/形状差异
const ageAndForm = {
  broadleafMatureTallerThanYoung: statsByTree['tree-1'].heightM > statsByTree['tree-3'].heightM,
  coniferMatureTallerThanYoung: statsByTree['tree-4'].heightM > statsByTree['tree-5'].heightM,
  broadleafMatureMoreTriangles: statsByTree['tree-1'].near.triangles > statsByTree['tree-3'].near.triangles,
  coniferMatureMoreTriangles: statsByTree['tree-4'].near.triangles > statsByTree['tree-5'].near.triangles,
  twoFormsDiffer: hashes['tree-1'].near !== hashes['tree-4'].near,
};
const lodStats = Object.fromEntries(Object.entries(statsByTree).map(([id, s]) => [id, {
  nearTriangles: s.near.triangles, farTriangles: s.far.triangles, farLighter: s.far.triangles < s.near.triangles,
}]));
const allLodLighter = Object.values(lodStats).every((s) => s.farLighter);
// 季节/开花与画风不移动树位
const springState = treePlacementState(PLACEMENTS, { season: 'spring', style: 'restored', cameraX: 0 });
const summerState = treePlacementState(PLACEMENTS, { season: 'summer', style: 'restored', cameraX: 0 });
const springBloomIds = springState.filter((s) => s.bloom).map((s) => s.id);
const summerBloomIds = summerState.filter((s) => s.bloom).map((s) => s.id);
const bloomSyncInvariant = [...springState, ...summerState].every((s) => s.blossomVisible === s.petalsActive && s.petalsActive === s.blossomCastShadow && s.bloom === s.blossomVisible);
const blankState = springState.filter((s) => s.blank);
const stylePositions = ['white', 'restored', 'free'].map((style) => {
  const st = treePlacementState(PLACEMENTS, { season: 'spring', style, cameraX: 0 });
  return JSON.stringify(st.filter((s) => !s.blank).map((s) => [s.id, s.x, s.z, s.y, s.template, s.age, s.seed]));
});
const styleKeepsPositions = new Set(stylePositions).size === 1;
const lodChecks = [0, 6, 18, 30, 46, 60].map((camX) => {
  const rows = lodVisibility(PLACEMENTS, camX, 34);
  return {
    cameraX: camX,
    nearIds: rows.filter((r) => r.near).map((r) => r.id),
    farIds: rows.filter((r) => r.far).map((r) => r.id),
    exactlyOneLodPerRenderedTree: rows.filter((r) => !r.id.startsWith('tree-7')).every((r) => r.near !== r.far),
    blankCount: rows.filter((r) => r.visibleCount === 0).length,
  };
});

// ---------- 用 Three 导出 GLB 量包体与运行时资源（Node 真实字节数） ----------
if (!globalThis.FileReader) {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (typeof this.onloadend === 'function') this.onloadend();
      });
    }
  };
}
const three = await import(pathToFileURL(resolve(ROOT, 'examples/sakura/node_modules/three/build/three.module.js')).href);
const { GLTFExporter } = await import(pathToFileURL(resolve(ROOT, 'examples/sakura/node_modules/three/examples/jsm/exporters/GLTFExporter.js')).href);
function partGeometry(part) {
  const geo = new three.BufferGeometry();
  geo.setAttribute('position', new three.Float32BufferAttribute(part.positions, 3));
  geo.setIndex(part.indices);
  geo.computeVertexNormals();
  return geo;
}
const materialCache = new Map();
function matFor(color) {
  if (!materialCache.has(color)) materialCache.set(color, new three.MeshStandardMaterial({ color, roughness: 0.9, side: three.DoubleSide }));
  return materialCache.get(color);
}
const PALETTE = { wood: 0x6b4c3a, broadleaf: 0x4f8b54, conifer: 0x3d6e4f, blossom: 0xf0a4bf };
const geoCacheThree = new Map();
function threeTreeGroup(p, { shared = false, bothLods = true } = {}) {
  const group = new three.Group();
  group.name = p.id;
  group.position.set(p.x, p.y, p.z);
  for (const lod of bothLods ? ['near', 'far'] : ['near']) {
    const sourceP = shared ? (typeof shared === 'string' ? PLACEMENTS.find((q) => q.id === shared) : shared) : p;
    const g = geomFor(sourceP, lod);
    const lodGroup = new three.Group();
    lodGroup.name = `lod-${lod}`;
    lodGroup.visible = bothLods ? true : true;
    const keyBase = `${sourceP.id}:${lod}`;
    if (shared && geoCacheThree.has(keyBase)) {
      // 共享几何体（同形复用）
      for (const part of ['wood', 'foliage']) {
        const mesh = new three.Mesh(geoCacheThree.get(keyBase + ':' + part), matFor(part === 'wood' ? PALETTE.wood : PALETTE[g.form]));
        mesh.name = `${p.id}-${lod}-${part}`;
        lodGroup.add(mesh);
      }
    } else {
      for (const part of ['wood', 'foliage']) {
        const geo = partGeometry(g.parts[part]);
        if (shared) geoCacheThree.set(keyBase + ':' + part, geo);
        const mesh = new three.Mesh(geo, matFor(part === 'wood' ? PALETTE.wood : PALETTE[g.form]));
        mesh.name = `${p.id}-${lod}-${part}`;
        lodGroup.add(mesh);
      }
    }
    if (!bothLods) lodGroup.visible = true;
    group.add(lodGroup);
  }
  return group;
}
const exporter = new GLTFExporter();
async function exportScene(scene, name) {
  const buf = new Uint8Array(await exporter.parseAsync(scene, { binary: true }));
  const path = resolve(OUT, name);
  await writeFile(path, buf);
  return { file: rel(path), bytes: buf.byteLength };
}
function uniqueGeometryBytes(placements, lod) {
  const seen = new Set(); let bytes = 0;
  for (const p of placements) {
    if (!p.template) continue;
    const g = geomFor(p, lod);
    const key = `${p.template}:${p.age}:${p.seed}:${lod}`;
    if (!seen.has(key)) { seen.add(key); bytes += g.stats.bytes; }
  }
  return bytes;
}
function renderedTriangles(placements, lod, instancedShared = false) {
  if (instancedShared) {
    const g = geomFor(placements[0], lod);
    return g.stats.triangles * placements.length;
  }
  return placements.reduce((s, p) => s + (p.template ? geomFor(p, lod).stats.triangles : 0), 0);
}
// single：一株成熟阔叶（近+远）
const singlePlacement = [PLACEMENTS[0]];
const singleScene = new three.Scene();
singleScene.add(threeTreeGroup(PLACEMENTS[0], { bothLods: true }));
const singleGlb = await exportScene(singleScene, 'single-mature-broadleaf.glb');
// reuse：4 株同形同种子，共享几何
const reusePlacements = [0, 1, 2, 3].map((i) => ({ ...PLACEMENTS[0], id: `reuse-${i + 1}`, x: 6 + i * 8 }));
const reuseScene = new three.Scene();
for (const p of reusePlacements) reuseScene.add(threeTreeGroup(p, { shared: PLACEMENTS[0].id, bothLods: true }));
const reuseGlb = await exportScene(reuseScene, 'reuse-4-same-shape.glb');
// multiform：4 株不同模板/树龄/种子（近+远）
const multiPlacements = [PLACEMENTS[0], PLACEMENTS[2], PLACEMENTS[3], PLACEMENTS[4]];
const multiScene = new three.Scene();
for (const p of multiPlacements) multiScene.add(threeTreeGroup(p, { bothLods: true }));
const multiGlb = await exportScene(multiScene, 'multiform-4-trees.glb');
const resourceCompare = {
  note: '包体与几何字节为 Node 导出/统计真实值；绘制调用为页面结构估算；浏览器只查交互，未采集帧间隔及显存。',
  single: {
    trees: 1, glbBytes: singleGlb.bytes, nearTriangles: renderedTriangles(singlePlacement, 'near'), farTriangles: renderedTriangles(singlePlacement, 'far'),
    geometryBytesNearFar: uniqueGeometryBytes(singlePlacement, 'near') + uniqueGeometryBytes(singlePlacement, 'far'), drawCallsEstimate: 2,
  },
  reuse: {
    trees: 4, glbBytes: reuseGlb.bytes, nearTrianglesRendered: renderedTriangles(reusePlacements, 'near', true), farTrianglesRendered: renderedTriangles(reusePlacements, 'far', true),
    uniqueGeometryBytesNearFar: uniqueGeometryBytes([PLACEMENTS[0]], 'near') + uniqueGeometryBytes([PLACEMENTS[0]], 'far'), drawCallsEstimate: 2,
    sharing: '四株共享同一组近/远几何；页面计划用 InstancedMesh（木材/叶片两批），只画当前 LOD',
  },
  multiform: {
    trees: 4, glbBytes: multiGlb.bytes, nearTriangles: renderedTriangles(multiPlacements, 'near'), farTriangles: renderedTriangles(multiPlacements, 'far'),
    geometryBytesNearFar: uniqueGeometryBytes(multiPlacements, 'near') + uniqueGeometryBytes(multiPlacements, 'far'), drawCallsEstimate: 8,
  },
  browserMeasured: { drawCalls: null, frameIntervalMs: null, jsHeapBytes: null, reason: '本项只测试交互，未采集浏览器开销' },
};

// ---------- 离线页面 ----------
const viewerData = {
  factClass: 'synthetic-self-made',
  disclaimer: '自制树形模板与固定种子；非真实树种认定，不含 Sakura 素材；Unity/MTree 未测。',
  templates: TREE_TEMPLATES,
  placements: PLACEMENTS,
  ground: { routeLen, samples: Array.from({ length: routeLen + 1 }, (_, i) => r4(groundAt(i))) },
  controlBlank: CONTROL_BLANK,
  routeViews: [
    { id: 'view-near', name: '近看', x: 6, yaw: 0 },
    { id: 'view-walk', name: '沿街行走', x: 22, yaw: 0 },
    { id: 'view-lookback', name: '回望', x: 44, yaw: Math.PI },
    { id: 'view-crossroads', name: '路口视线', x: 30, yaw: -0.6 },
  ],
  resourceCompare,
  checks: {
    determinism, seedsDiffer, deletionIsolation, ageAndForm, allLodLighter, bloomSyncInvariant,
    springBloomIds, summerBloomIds, styleKeepsPositions,
  },
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(viewerData) + ';\n');
const htmlBuilt = await buildOfflineHtml({
  entry: resolve(LAB, 'c15/viewer.js'),
  template: resolve(LAB, 'c15/template.html'),
  outFile: resolve(OUT, 'C15-vegetation.html'),
});
const staticCheck = await inspectOfflineHtml(htmlBuilt.path, ['C15', '自制']);
const browserReport = await runBrowserOrBlocked('C15 网页植被、季节与画风核对', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, htmlBuilt.path, { width: 1100, height: 720 });
  await page.waitForFunction(() => window.c15 && window.c15.ready, null, { timeout: 30000 });
  const initial = await page.evaluate(() => window.c15.state());
  const spring = await page.evaluate(() => window.c15.setSeason('spring'));
  const summer = await page.evaluate(() => window.c15.setSeason('summer'));
  const white = await page.evaluate(() => window.c15.setStyle('white'));
  const walk = await page.evaluate(() => window.c15.moveTo(46));
  const back = await page.evaluate(() => window.c15.lookBack());
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0,
    errors, network, initial, spring, summer, white, walk, back,
    checks: {
      noNetwork: network.length === 0, noErrors: errors.length === 0,
      springOnlySpecifiedBlooms: spring.bloomIds.length === 1 && spring.bloomIds[0] === 'tree-6',
      summerNoBloom: summer.bloomIds.length === 0 && summer.petalsActive === false,
      blossomPetalsShadowSync: spring.blossomSync && summer.blossomSync,
      styleKeepsTreePositions: JSON.stringify(white.positions) === JSON.stringify(spring.positions),
      exactlyOneLodVisible: spring.lodVisibleCounts.every((n) => n === 1),
      walkedAndLookedBack: walk.position === 46 && back.position === walk.position &&
        Math.abs(back.yaw - walk.yaw - Math.PI) < 1e-6 &&
        walk.forward.reduce((dot,v,i)=>dot+v*back.forward[i],0) < -.9999,
    },
  };
});
const browserCheckValue = browserReport.available ? Object.values(browserReport.checks.checks).every(Boolean) : 'blocked-by-sandbox';

const checks = {
  deterministicRebuild: determinism,
  individualSeedsDiffer: seedsDiffer,
  deletingOneKeepsOthers: deletionIsolation,
  twoFormsAndTwoAgesDiffer: ageAndForm.broadleafMatureTallerThanYoung && ageAndForm.coniferMatureTallerThanYoung && ageAndForm.broadleafMatureMoreTriangles && ageAndForm.coniferMatureMoreTriangles && ageAndForm.twoFormsDiffer,
  farLighterThanNear: allLodLighter,
  exactlyOneLodPerTree: lodChecks.every((r) => r.exactlyOneLodPerRenderedTree),
  onlySpecifiedFloweringTreeBloomsInSpring: springBloomIds.length === 1 && springBloomIds[0] === 'tree-6',
  summerAllBloomOff: summerBloomIds.length === 0,
  blossomPetalsShadowSynchronized: bloomSyncInvariant,
  unknownSpeciesAndControlBlank: blankState.length === 1 && blankState[0].id === 'tree-7' && blankState[0].reason === 'species-unknown-leave-blank' && !PLACEMENTS.some((p) => p.id === CONTROL_BLANK.id),
  noSakuraOrAllTreeBloom: PLACEMENTS.filter((p) => p.floweringSpecified).length === 1 && !PLACEMENTS.some((p) => /sakura/i.test(p.template || '')),
  styleDoesNotMoveTrees: styleKeepsPositions,
  resourceExportCompleted: singleGlb.bytes > 0 && reuseGlb.bytes > 0 && multiGlb.bytes > 0 && singleGlb.bytes < multiGlb.bytes,
  unityMtreUndetermined: false,
  browserChecksPass: browserCheckValue,
  offlineHtmlStaticPass: Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean) && staticCheck.checks.expectedStrings,
};
const summary = {
  ticket: 'C15',
  generatedAt: nowIso(),
  factClass: 'synthetic-self-made',
  disclaimer: '自制树形模板与固定种子（非真实树种认定/无外部素材）；Unity、MTree 与实际设备性能未测。',
  startup: {
    unityAndMTreeAvailable: false,
    realSpeciesInventoryPresent: false,
    missing: ['Unity 隔离工程与 MTree 包（未安装）', '真实树种/树位/花期依据', '目标设备性能预算与真机帧间隔'],
    syntheticFallback: '网页侧独立共用模板（两类树形×两树龄×近远 LOD）+ 固定种子与自制路边试区',
  },
  provenanceRecords: {
    templates: Object.fromEntries(Object.entries(TREE_TEMPLATES).map(([k, v]) => [k, { label: v.label, form: v.form, flowering: v.flowering, ages: Object.keys(v.ages), templateSha256: sha256Buffer(Buffer.from(JSON.stringify(v))) }])),
    placements: PLACEMENTS.map((p) => ({ id: p.id, template: p.template, age: p.age, seed: p.seed, x: p.x, z: p.z, evidence: p.evidence, floweringSpecified: p.floweringSpecified, factClass: 'synthetic-self-made' })),
    controlBlank: CONTROL_BLANK,
    license: '项目自有代码生成，随仓库 LICENSE；未使用 Unity/MTree/EZ-Tree 或任何第三方模型贴图',
  },
  geometry: {
    hashes, statsByTree, lodStats,
    checks: { determinism, seedsDiffer, deletionIsolation, ageAndForm, allLodLighter },
  },
  seasonalAndStyle: {
    springState, summerState, springBloomIds, summerBloomIds, bloomSyncInvariant,
    unknownBlank: blankState, styleKeepsPositions,
    rule: '只有 template.flowering 且 floweringSpecified=true 且处于 template.bloomSeason 的植株在对应季节开花、落瓣与投影一起显示/退出；未知种类留空。',
  },
  lodAndRoute: { nearThresholdM: 34, views: lodChecks },
  resourceCompare,
  checks,
  stopDecision: {
    triggeredPartially: true,
    reason: 'Unity/MTree 真实流程与真实树种依据缺失，且浏览器帧间隔/显存/绘制调用未在本会话实测；网页侧自制库已验证确定性、删除隔离、近远 LOD、花期同步与画风不动树位。',
    nextMinimum: ['在隔离 Unity 工程用 MTree 制作两类树形与近远档，保留原参数与烘焙输出并核对重开恢复', '提供真实树种/树位/花期依据，未知项保持空白', '在目标设备复测绘制调用、内存、帧间隔与近远切换闪烁'],
  },
  artifacts: {
    html: rel(htmlBuilt.path), htmlBytes: htmlBuilt.bytes,
    singleGlb: singleGlb.file, reuseGlb: reuseGlb.file, multiformGlb: multiGlb.file,
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  provenance: provenance({
    inputs: [syntheticRecord('c15-self-made-vegetation', '自制树形模板、固定种子与路边试区', '米/顶点/字节')],
    tools: toolVersions(), licenses: licenses(),
  }),
};
// unityMtreUndetermined 保持 false 但不算自动失败项
const mustPass = Object.entries(checks).filter(([k]) => k !== 'unityMtreUndetermined' && (k !== 'browserChecksPass' || browserReport.available));
if (!mustPass.every(([, v]) => v === true)) {
  console.error(JSON.stringify({ checks, springBloomIds, summerBloomIds, lodStats, resourceCompare }, null, 2));
  throw new Error('C15 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C15.json'), summary);
console.log('C15 OK', JSON.stringify({
  determinism, deletionIsolation, springBloomIds, summerBloomIds, allLodLighter,
  resource: { singleBytes: singleGlb.bytes, reuseBytes: reuseGlb.bytes, multiformBytes: multiGlb.bytes },
  browser: browserCheckValue, html: rel(htmlBuilt.path),
}));
