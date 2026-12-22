// B3（#45 B3a / #46 B3b）自动化核验：71 栋建筑风险、外壳/屋面/立面规则、校正应用/重建/撤销/失效。
import { readFile, writeFile, mkdir, copyFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot, repoRoot } from '../src/node/deps.mjs';
import { loadConfigs, buildMapArtifacts, cleanOutput } from '../src/node/pipeline.mjs';
import { readKamakura } from '../src/node/read-kamakura.mjs';
import { readTiled } from '../src/node/read-tiled.mjs';
import { analyzeFootprint } from '../src/node/facade.mjs';
import { pointInPolygon, signedArea2D } from '../src/node/geom.mjs';
import { faceNormal, nodeBBox, nodeMap, readGlbFile } from '../src/node/audit-utils.mjs';
import { round, sha256, writeJson } from '../src/node/util.mjs';

const configs = await loadConfigs();
const report = { ticket: 'B3', generatedAt: new Date().toISOString(), checks: {} };
const assert = (cond, msg) => {
  if (!cond) throw new Error('B3 核验失败：' + msg);
};
const targetId = 'bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8';
const cleanScene = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura/scene.json'), 'utf8'));
const cleanBase = await readGlbFile(join(projectRoot, 'dist/kamakura/base.glb'));
const cleanNodes = nodeMap(cleanBase.parsed);
const rawPlateau = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/plateau.json'), 'utf8'));
const model = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: true });

// ---------- B3a 风险统计与独立复算 ----------
const shortIds = new Set(),
  concaveIds = new Set(),
  fanIds = new Set();
let totalEdges = 0,
  totalShort = 0;
for (const b of rawPlateau.buildings) {
  const a = analyzeFootprint(b.footprint);
  totalEdges += a.edges.length;
  totalShort += a.shortEdges.length;
  if (a.shortEdges.length) shortIds.add(b.id);
  if (a.concave) concaveIds.add(b.id);
  if (a.fanUnsafe) fanIds.add(b.id);
}
const risks = cleanScene.buildingRisks;
assert(totalEdges === 599 && totalShort === 75 && shortIds.size === 25 && concaveIds.size === 45 && fanIds.size === 24, '独立复算建筑风险统计不符');
assert(
  risks.totalEdges === totalEdges &&
    risks.shortEdgesBelow1m === totalShort &&
    risks.shortEdgeBuildings === shortIds.size &&
    risks.concaveBuildings === concaveIds.size &&
    risks.fanUnsafeBuildings === fanIds.size,
  '生成统计与独立复算不符'
);
assert(new Set(risks.shortBuildingIds).size === shortIds.size && risks.shortBuildingIds.every((id) => shortIds.has(id)), '短边建筑 ID 列表不符');
assert(new Set(risks.fanUnsafeBuildingIds).size === fanIds.size && risks.fanUnsafeBuildingIds.every((id) => fanIds.has(id)), '扇形屋面风险 ID 列表不符');
assert(cleanScene.buildings.every((b) => b.usage === 'unknown'), '存在从面积推断的用途');
const overlapInfo = risks.overlaps;
const b3a = {
  riskRecompute: {
    totalEdges,
    shortEdgesBelow1m: totalShort,
    shortBuildings: shortIds.size,
    concaveBuildings: concaveIds.size,
    fanUnsafeBuildings: fanIds.size,
    exactMatchWithGenerator: true,
  },
  samples: {
    shortIds: [...shortIds].sort(),
    concaveSampleIds: [...concaveIds].sort().slice(0, 8),
    fanUnsafeIds: [...fanIds].sort(),
    overlaps: {
      shortAndConcave: overlapInfo.shortAndConcave.length,
      shortAndFanUnsafe: overlapInfo.shortAndFanUnsafe.length,
      concaveAndFanUnsafe: overlapInfo.concaveAndFanUnsafe.length,
      allThree: overlapInfo.allThree,
    },
  },
  targetBuilding: null,
  shellChecks: {},
  facadeChecks: {},
  fallbacks: null,
};

// ---------- 全部 71 栋外壳与屋面核对 ----------
const shellViolations = [];
const roofViolations = [];
const facadeViolations = [];
let totalWallsChecked = 0,
  totalRoofTriangles = 0,
  totalWindowModules = 0,
  totalEntranceModules = 0,
  totalBalconyModules = 0,
  totalShortEdgesWithModules = 0,
  windowDepthViolations = 0,
  sideSamples = [];
for (const b of cleanScene.buildings) {
  const reportB = cleanScene.buildingAnalysis.find((r) => r.buildingId === b.id);
  const node = cleanNodes.get('building:' + b.id);
  if (!node) {
    shellViolations.push({ buildingId: b.id, reason: 'missing_shell_node' });
    continue;
  }
  const sourcePoly = analyzeFootprint(b.footprint);
  const poly = sourcePoly.poly;
  const edges = sourcePoly.edges;
  const footprintArea = Math.abs(signedArea2D(poly));
  const bb = nodeBBox(node);
  if (Math.abs(bb.max[1] - b.top) > 0.01) shellViolations.push({ buildingId: b.id, reason: 'top_mismatch', got: bb.max[1], want: b.top });
  if (bb.min[1] > b.base - 0.3) shellViolations.push({ buildingId: b.id, reason: 'foundation_too_shallow' });
  for (const [axis, wantMin, wantMax] of [
    [0, Math.min(...poly.map((p) => p[0])), Math.max(...poly.map((p) => p[0]))],
    [2, Math.min(...poly.map((p) => p[1])), Math.max(...poly.map((p) => p[1]))],
  ]) {
    if (Math.abs(bb.min[axis] - wantMin) > 0.02 || Math.abs(bb.max[axis] - wantMax) > 0.02)
      shellViolations.push({ buildingId: b.id, reason: 'footprint_bbox_mismatch', axis });
  }
  let wallTriangles = 0,
    roofAreaProjected = 0;
  for (const prim of node.primitives) {
    const pos = prim.position.values;
    const idx = prim.indices.values;
    const nrm = prim.normal.values;
    for (let i = 0; i < idx.length; i += 3) {
      const ia = idx[i],
        ib = idx[i + 1],
        ic = idx[i + 2];
      const A = [pos[ia * 3], pos[ia * 3 + 1], pos[ia * 3 + 2]];
      const B = [pos[ib * 3], pos[ib * 3 + 1], pos[ib * 3 + 2]];
      const C = [pos[ic * 3], pos[ic * 3 + 1], pos[ic * 3 + 2]];
      const fn = faceNormal(A, B, C);
      if (prim.materialName === 'wall') {
        wallTriangles++;
        totalWallsChecked++;
        if (Math.abs(fn[1]) > 0.05) shellViolations.push({ buildingId: b.id, reason: 'wall_normal_not_horizontal' });
        const triPts = [A, B, C];
        const nearXZ = (v, q) => Math.hypot(v[0] - q[0], v[2] - q[1]) < 2e-3;
        let bestEdge = null;
        for (const e of edges) {
          const hasA = triPts.some((v) => nearXZ(v, e.a));
          const hasB = triPts.some((v) => nearXZ(v, e.b));
          if (hasA && hasB) {
            bestEdge = e;
            break;
          }
        }
        if (bestEdge) {
          const dot = fn[0] * bestEdge.outward[0] + fn[2] * bestEdge.outward[1];
          if (dot < 0.6) shellViolations.push({ buildingId: b.id, reason: 'wall_normal_inward', dot, edge: bestEdge.index });
        }
        // 顶点法线与面法线一致
        for (const vi of [ia, ib, ic]) {
          const vnL = Math.hypot(nrm[vi * 3], nrm[vi * 3 + 1], nrm[vi * 3 + 2]);
          const dot = (nrm[vi * 3] * fn[0] + nrm[vi * 3 + 1] * fn[1] + nrm[vi * 3 + 2] * fn[2]) / (vnL || 1);
          if (dot < 0.9) shellViolations.push({ buildingId: b.id, reason: 'wall_vertex_normal_mismatch', dot });
        }
      } else if (prim.materialName === 'roof') {
        totalRoofTriangles++;
        if (fn[1] <= 0.05) roofViolations.push({ buildingId: b.id, reason: 'roof_normal_not_up', ny: fn[1] });
        const proj = Math.abs((B[0] - A[0]) * (C[2] - A[2]) - (B[2] - A[2]) * (C[0] - A[0])) / 2;
        roofAreaProjected += proj;
        for (const V of [A, B, C]) {
          if (!pointInPolygon(V[0], V[2], poly, 2e-3)) {
            roofViolations.push({ buildingId: b.id, reason: 'roof_vertex_outside', v: [V[0], V[2]] });
            break;
          }
        }
        const mx = (A[0] + B[0] + C[0]) / 3,
          mz = (A[2] + B[2] + C[2]) / 3;
        if (!pointInPolygon(mx, mz, poly, 2e-3)) roofViolations.push({ buildingId: b.id, reason: 'roof_centroid_outside' });
      }
    }
  }
  if (wallTriangles !== edges.length * 2)
    shellViolations.push({ buildingId: b.id, reason: 'wall_edge_count_mismatch', wallTriangles, edges: edges.length });
  if (reportB.roofType === 'flat') {
    if (Math.abs(roofAreaProjected - footprintArea) > Math.max(0.02, footprintArea * 0.002))
      roofViolations.push({ buildingId: b.id, reason: 'flat_roof_area_mismatch', roofAreaProjected, footprintArea });
  } else {
    if (Math.abs(roofAreaProjected - footprintArea) > Math.max(0.02, footprintArea * 0.002))
      roofViolations.push({ buildingId: b.id, reason: 'pyramid_roof_projection_mismatch', roofAreaProjected, footprintArea });
  }
  if (reportB.roofOutsideTriangles !== 0) roofViolations.push({ buildingId: b.id, reason: 'report_roof_outside' });
  if (reportB.roofType === 'flat' && reportB.fanUnsafe && reportB.roofReason !== 'fan_unsafe_contour_triangulated_flat')
    roofViolations.push({ buildingId: b.id, reason: 'fan_unsafe_not_flat_fallback' });
  if (reportB.roofType === 'pyramid' && reportB.fanUnsafe)
    roofViolations.push({ buildingId: b.id, reason: 'fan_unsafe_built_pyramid' });

  // 立面模块对应
  const mods = cleanScene.objects.filter((o) => o.kind === 'facade-module' && o.extras?.buildingId === b.id);
  if (mods.length !== reportB.modules.length) facadeViolations.push({ buildingId: b.id, reason: 'module_count_mismatch', glb: mods.length, report: reportB.modules.length });
  const moduleIds = new Set(reportB.modules.map((m) => m.moduleId));
  for (const m of mods) {
    const e = m.extras;
    if (!e.moduleId || !e.edgeId || e.moduleKind == null || e.floor == null) facadeViolations.push({ buildingId: b.id, reason: 'module_metadata_incomplete', id: m.id });
    if (!moduleIds.has(e.moduleId)) facadeViolations.push({ buildingId: b.id, reason: 'module_not_in_report', id: m.id });
    if (reportB.shortEdgeIndices.includes(e.edgeIndex)) totalShortEdgesWithModules++;
  }
  for (const plan of reportB.modules) {
    if (reportB.shortEdgeIndices.includes(plan.edgeIndex)) totalShortEdgesWithModules++;
    if (plan.kind === 'window') totalWindowModules++;
    else if (plan.kind === 'entrance') totalEntranceModules++;
    else if (plan.kind === 'balcony') totalBalconyModules++;
    // 窗/门构件深度与材质核对
    const nodeM = cleanNodes.get('facade:' + plan.moduleId);
    if (!nodeM) continue;
    if (plan.kind === 'window') {
      const glass = nodeM.primitives.find((p) => p.materialName === 'glass');
      const trim = nodeM.primitives.find((p) => p.materialName === 'trim');
      if (!glass || !trim) {
        windowDepthViolations++;
        continue;
      }
      // 沿墙外法线比较玻璃与窗框最大出挑
      const ws = (() => {
        const e0 = analyzeFootprint(b.footprint).edges[plan.edgeIndex];
        return e0?.outward || [0, 0];
      })();
      const depthOf = (prim) => {
        const pos = prim.position.values;
        let maxD = -Infinity;
        for (let i = 0; i < prim.position.count; i++) {
          const d = pos[i * 3] * ws[0] + pos[i * 3 + 2] * ws[1];
          if (d > maxD) maxD = d;
        }
        return maxD;
      };
      if (!(depthOf(trim) > depthOf(glass) + 0.02)) windowDepthViolations++;
    } else if (plan.kind === 'entrance') {
      if (!nodeM.primitives.find((p) => p.materialName === 'door')) facadeViolations.push({ buildingId: b.id, reason: 'entrance_missing_door_primitive', moduleId: plan.moduleId });
    }
  }
  // 入口检查
  if (reportB.entranceEdgeId) {
    const chk = reportB.thresholdChecks.find((t) => t.edgeId === reportB.entranceEdgeId);
    if (!chk?.ok) facadeViolations.push({ buildingId: b.id, reason: 'entrance_threshold_not_ok', edgeId: reportB.entranceEdgeId });
    const st = reportB.streetEdges.find((s) => s.edgeId === reportB.entranceEdgeId);
    if (!st) facadeViolations.push({ buildingId: b.id, reason: 'entrance_not_street_facing' });
    const em = mods.find((m) => m.extras.moduleKind === 'entrance');
    if (!em || em.extras.edgeId !== reportB.entranceEdgeId || em.extras.floor !== 0)
      facadeViolations.push({ buildingId: b.id, reason: 'entrance_module_mismatch' });
  } else {
    if (!reportB.entranceFallback) facadeViolations.push({ buildingId: b.id, reason: 'entrance_missing_without_fallback_reason' });
  }
  // 抽样深查：目标楼与第一栋凹角楼
  if (b.id === targetId || sideSamples.length < 2) {
    sideSamples.push({
      buildingId: b.id,
      roofType: reportB.roofType,
      roofReason: reportB.roofReason,
      wallTriangles,
      edges: edges.length,
      projectedRoofArea: round(roofAreaProjected, 3),
      footprintArea: round(footprintArea, 3),
      modules: reportB.modules.length,
      entranceEdgeId: reportB.entranceEdgeId,
      entranceFallback: reportB.entranceFallback,
      thresholdChecks: reportB.thresholdChecks,
    });
  }
  if (b.id === targetId) {
    b3a.targetBuilding = {
      id: b.id,
      edges: edges.length,
      shortEdgeIndices: reportB.shortEdgeIndices,
      shortEdgeLengths: reportB.shortEdgeLengths,
      concave: reportB.concave,
      fanUnsafe: reportB.fanUnsafe,
      roofType: reportB.roofType,
      roofReason: reportB.roofReason,
      wallTriangles,
      projectedRoofArea: round(roofAreaProjected, 4),
      footprintArea: round(footprintArea, 4),
      roofOutsideTriangles: reportB.roofOutsideTriangles,
      streetEdges: reportB.streetEdges,
      thresholdChecks: reportB.thresholdChecks,
      entranceEdgeId: reportB.entranceEdgeId,
      entranceFallback: reportB.entranceFallback,
      windowModules: reportB.modules.filter((m) => m.kind === 'window').length,
      fallbackReasons: reportB.fallbackReasons,
      glbNodeStats: cleanNodes.get('building:' + b.id).extras,
    };
  }
}
assert(shellViolations.length === 0, '建筑外壳违规：' + JSON.stringify(shellViolations.slice(0, 5)));
assert(roofViolations.length === 0, '屋面违规：' + JSON.stringify(roofViolations.slice(0, 5)));
assert(facadeViolations.length === 0, '立面违规：' + JSON.stringify(facadeViolations.slice(0, 5)));
assert(windowDepthViolations === 0, '窗框与玻璃深度关系违规：' + windowDepthViolations);
assert(totalShortEdgesWithModules === 0, '短边出现立面构件');
const facadeSummary = cleanScene.facadeSummary;
assert(facadeSummary.windows === totalWindowModules && facadeSummary.entrances === totalEntranceModules && facadeSummary.balconies === totalBalconyModules, '立面统计不符');
b3a.shellChecks = {
  buildingsChecked: cleanScene.buildings.length,
  wallsChecked: totalWallsChecked,
  roofTrianglesChecked: totalRoofTriangles,
  shellViolations: shellViolations.length,
  roofViolations: roofViolations.length,
  facadeViolations: facadeViolations.length,
  windowDepthViolations,
  shortEdgesWithModules: totalShortEdgesWithModules,
  allUsageUnknown: true,
  deepSamples: sideSamples,
};
b3a.facadeChecks = {
  summary: facadeSummary,
  windowModules: totalWindowModules,
  entranceModules: totalEntranceModules,
  balconyModules: totalBalconyModules,
  fallbackEdgeReasons: facadeSummary.edgeFallbacks,
  entranceFallbacks: facadeSummary.entranceFallbacks,
  inferredPartsNote: '门窗、阳台、遮阳与入口位置为规则生成/艺术演绎；用途保持未知，不按面积判学校。',
};
b3a.fallbacks = {
  shortEdgePlainWallCount: facadeSummary.edgeFallbacks.filter((x) => x.includes('short_edge')).length,
  insufficientMarginPlainWallCount: facadeSummary.edgeFallbacks.filter((x) => x.includes('insufficient_margin')).length,
  roofFlatFallbackCount: cleanScene.buildingAnalysis.filter((r) => r.roofType === 'flat').length,
  roofPyramidCount: cleanScene.buildingAnalysis.filter((r) => r.roofType === 'pyramid').length,
  roofOutsideTriangles: cleanScene.buildingRisks.roofOutsideTriangles,
};

// ---------- B3b 校正、重建、撤销与失效 ----------
const b3b = {};
const corrFile = JSON.parse(await readFile(join(projectRoot, configs.freeze.corrections.b3b), 'utf8'));
const corrections = corrFile.corrections;
const corr = corrections[0];
const corrScene = JSON.parse(await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/scene.json'), 'utf8'));
const corrGlb = await readGlbFile(join(projectRoot, 'dist/corrected-b3b/kamakura/styled.glb'));
const corrNodes = nodeMap(corrGlb.parsed);
const targetModuleId = corr.target.moduleId;
const cleanTarget = cleanScene.objects.find((o) => o.id === 'facade:' + targetModuleId);
const corrTarget = corrScene.objects.find((o) => o.id === 'facade:' + targetModuleId);
assert(cleanTarget && corrTarget, '校正目标模块缺失');
assert(corrScene.corrections.applied.length === 1 && corrScene.corrections.invalid.length === 0, '校正应用/失效记录异常');
const applied = corrScene.corrections.applied[0];
assert(applied.correctionId === corr.id && applied.target.moduleId === targetModuleId, '校正 applied 记录不符');
assert(applied.original && applied.newValue && applied.reason, '校正缺少原值/新值/理由');
assert(corrTarget.geometryHash !== cleanTarget.geometryHash, '校正未改变目标部位几何');
const corrNode = corrNodes.get('facade:' + targetModuleId);
assert(corrNode.extras.correctionId === corr.id && corrNode.extras.moduleKind === 'window', 'GLB 回读缺少校正标识');
const changedObjects = [];
for (const o of cleanScene.objects) {
  const c = corrScene.objects.find((x) => x.id === o.id);
  if (!c || c.geometryHash !== o.geometryHash) changedObjects.push(o.id);
}
assert(changedObjects.length === 1 && changedObjects[0] === 'facade:' + targetModuleId, '校正影响了其他对象：' + changedObjects.slice(0, 5).join(','));
const invariantKeys = ['routes', 'viewpoints', 'terrain', 'rails', 'railCrossing', 'buildings'];
for (const k of invariantKeys) {
  if (k === 'terrain') {
    assert(cleanScene.terrain.rawDecimetresSha256 === corrScene.terrain.rawDecimetresSha256, '校正改变了地形输入哈希');
  } else {
    assert(JSON.stringify(cleanScene[k]) === JSON.stringify(corrScene[k]), '校正改变了 ' + k);
  }
}
for (const b of cleanScene.buildings) {
  const shellA = cleanScene.objects.find((o) => o.id === 'building:' + b.id);
  const shellB = corrScene.objects.find((o) => o.id === 'building:' + b.id);
  assert(shellA.geometryHash === shellB.geometryHash, '校正改变了建筑主体 ' + b.id);
}
// 空输出重建校正副本
const scratch = join(projectRoot, '.scratch/verify-b3');
await mkdir(scratch, { recursive: true });
const rebuildOut = join(scratch, 'rebuild-corrected');
await cleanOutput(rebuildOut);
const corrTiming = {};
const rebuilt = await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: rebuildOut,
  configs,
  corrections,
  masterSeed: configs.freeze.masterSeed,
  writeViewer: true,
  timings: corrTiming,
});
const rebuiltScene = rebuilt.outputs.sceneObject;
const rebuiltCmp = Object.fromEntries(
  ['geometryHash', 'kind', 'layer', 'extras'].map((key) => [
    key,
    cleanScene.objects.every((o) => {
      const a = rebuiltScene.objects.find((x) => x.id === o.id);
      return a && JSON.stringify(a[key]) === JSON.stringify(corrScene.objects.find((x) => x.id === o.id)?.[key]);
    }),
  ])
);
assert(Object.values(rebuiltCmp).every(Boolean), '空输出重建校正副本不一致');
const rebuiltHashes = {
  styled: sha256(await readFile(join(rebuildOut, 'styled.glb'))),
  scene: sha256(await readFile(join(rebuildOut, 'scene.json'))),
};
const distCorrHashes = {
  styled: sha256(await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/styled.glb'))),
  scene: sha256(await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/scene.json'))),
};
assert(rebuiltHashes.styled === distCorrHashes.styled && rebuiltHashes.scene === distCorrHashes.scene, '空输出重建校正副本与交付副本不一致');
// 输入顺序扰动 + 无关外观参数
const rawK = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/kamakura.json'), 'utf8'));
const rawT = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/terrain.json'), 'utf8'));
const rawP = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/plateau.json'), 'utf8'));
const permDir = join(scratch, 'perm-inputs');
await mkdir(permDir, { recursive: true });
const k2 = JSON.parse(JSON.stringify(rawK));
k2.features = k2.features.slice().reverse();
const p2 = JSON.parse(JSON.stringify(rawP));
p2.buildings = p2.buildings.slice().reverse();
await writeFile(join(permDir, 'kamakura.json'), JSON.stringify(k2));
await writeFile(join(permDir, 'terrain.json'), JSON.stringify(rawT));
await writeFile(join(permDir, 'plateau.json'), JSON.stringify(p2));
const permOut = join(scratch, 'perm-corrected');
await cleanOutput(permOut);
await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: permOut,
  configs,
  corrections,
  masterSeed: configs.freeze.masterSeed,
  verifyHashes: false,
  files: { kamakura: join(permDir, 'kamakura.json'), terrain: join(permDir, 'terrain.json'), plateau: join(permDir, 'plateau.json') },
  writeViewer: false,
});
const permCorrScene = JSON.parse(await readFile(join(permOut, 'scene.json'), 'utf8'));
const permTarget = permCorrScene.objects.find((o) => o.id === 'facade:' + targetModuleId);
assert(permTarget?.geometryHash === corrTarget.geometryHash && permTarget.extras.correctionId === corr.id, '重排输入后校正丢失');
assert(
  permCorrScene.corrections.applied.length === 1 &&
    cleanScene.objects.every((o) => {
      const a = permCorrScene.objects.find((x) => x.id === o.id);
      const b = corrScene.objects.find((x) => x.id === o.id);
      return a && b && a.geometryHash === b.geometryHash && a.kind === b.kind;
    }),
  '重排输入改变其他几何或绑定'
);
// 无关外观参数变化：改模板墙面色板，校正仍保留
const template2 = JSON.parse(JSON.stringify(configs.template));
template2.variation.wall.colors = ['#e1d2b8', '#d6c8ae', '#d8d5c8', '#e0c8b2', '#c6d2d4'];
template2.palette.terrain = '#d2d8c2';
const configs2 = { ...configs, template: template2 };
const appearanceOut = join(scratch, 'appearance-corrected');
await cleanOutput(appearanceOut);
await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: appearanceOut,
  configs: configs2,
  corrections,
  masterSeed: configs.freeze.masterSeed,
  writeViewer: false,
});
const appearanceScene = JSON.parse(await readFile(join(appearanceOut, 'scene.json'), 'utf8'));
assert(
  appearanceScene.objects.find((o) => o.id === 'facade:' + targetModuleId)?.geometryHash === corrTarget.geometryHash &&
    appearanceScene.objects.find((o) => o.id === 'facade:' + targetModuleId)?.extras?.correctionId === corr.id,
  '外观参数变化后校正丢失'
);
assert(JSON.stringify(appearanceScene.appearance) !== JSON.stringify(corrScene.appearance), '外观参数未实际改变配色');
// 撤销：干净输入重建，逐对象一致
const undoOut = join(scratch, 'undo-clean');
await cleanOutput(undoOut);
await buildMapArtifacts({ mapId: 'kamakura', outDir: undoOut, configs, masterSeed: configs.freeze.masterSeed, writeViewer: false });
const undoScene = JSON.parse(await readFile(join(undoOut, 'scene.json'), 'utf8'));
const undoTarget = undoScene.objects.find((o) => o.id === 'facade:' + targetModuleId);
assert(undoTarget.geometryHash === cleanTarget.geometryHash, '撤销校正未恢复原外观');
assert(undoTarget.extras.correctionId == null && undoScene.corrections.applied.length === 0, '撤销后仍带校正记录');
assert(
  cleanScene.objects.every((o) => {
    const a = undoScene.objects.find((x) => x.id === o.id);
    return a && a.geometryHash === o.geometryHash;
  }),
  '撤销校正改变了未受影响对象'
);
const undoSameAsClean =
  sha256(await readFile(join(undoOut, 'styled.glb'))) === sha256(await readFile(join(projectRoot, 'dist/kamakura/styled.glb'))) &&
  sha256(await readFile(join(undoOut, 'scene.json'))) === sha256(await readFile(join(projectRoot, 'dist/kamakura/scene.json')));
assert(undoSameAsClean, '撤销校正重建未与干净初稿一致');
// 删除目标建筑：校正失效，不迁移邻栋
const delDir = join(scratch, 'delete-target-input');
await mkdir(delDir, { recursive: true });
const pDel = JSON.parse(JSON.stringify(rawP));
pDel.buildings = pDel.buildings.filter((b) => b.id !== targetId);
await writeFile(join(delDir, 'kamakura.json'), JSON.stringify(rawK));
await writeFile(join(delDir, 'terrain.json'), JSON.stringify(rawT));
await writeFile(join(delDir, 'plateau.json'), JSON.stringify(pDel));
const delCorrOut = join(scratch, 'delete-target-corrected');
await cleanOutput(delCorrOut);
const delCorr = await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: delCorrOut,
  configs,
  corrections,
  masterSeed: configs.freeze.masterSeed,
  verifyHashes: false,
  files: { kamakura: join(delDir, 'kamakura.json'), terrain: join(delDir, 'terrain.json'), plateau: join(delDir, 'plateau.json') },
  writeViewer: false,
});
const delCorrScene = delCorr.outputs.sceneObject;
const delInvalid = delCorrScene.corrections.invalid;
assert(delInvalid.length === 1 && delInvalid[0].correctionId === corr.id && delInvalid[0].reason === 'building_missing', '删除目标后校正未报 building_missing');
assert(delCorrScene.corrections.applied.length === 0, '删除目标后校正被应用');
assert(!delCorrScene.objects.some((o) => o.id === 'facade:' + targetModuleId || o.id === 'building:' + targetId), '删除目标后仍残留对象');
assert(
  delCorrScene.objects.every((o) => !(o.kind === 'facade-module' && o.extras?.correctionId)),
  '校正迁移到邻栋'
);
const delCleanOut = join(scratch, 'delete-target-clean');
await cleanOutput(delCleanOut);
await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: delCleanOut,
  configs,
  masterSeed: configs.freeze.masterSeed,
  verifyHashes: false,
  files: { kamakura: join(delDir, 'kamakura.json'), terrain: join(delDir, 'terrain.json'), plateau: join(delDir, 'plateau.json') },
  writeViewer: false,
});
const delCleanScene = JSON.parse(await readFile(join(delCleanOut, 'scene.json'), 'utf8'));
assert(
  delCleanScene.objects.every((o) => {
    const a = delCorrScene.objects.find((x) => x.id === o.id);
    return a && a.geometryHash === o.geometryHash;
  }),
  '失效校正改变了其他对象'
);
// 拆分目标墙段：插入中点
const splitDir = join(scratch, 'split-edge-input');
await mkdir(splitDir, { recursive: true });
const pSplit = JSON.parse(JSON.stringify(rawP));
const bSplit = pSplit.buildings.find((b) => b.id === targetId);
// 目标 edgeIndex 12：在顶点 12 与 13 之间插入中点
const v12 = bSplit.footprint[12].slice();
const v13 = bSplit.footprint[13].slice();
bSplit.footprint.splice(13, 0, [(v12[0] + v13[0]) / 2, (v12[1] + v13[1]) / 2]);
await writeFile(join(splitDir, 'kamakura.json'), JSON.stringify(rawK));
await writeFile(join(splitDir, 'terrain.json'), JSON.stringify(rawT));
await writeFile(join(splitDir, 'plateau.json'), JSON.stringify(pSplit));
const splitOut = join(scratch, 'split-edge-corrected');
await cleanOutput(splitOut);
const splitRes = await buildMapArtifacts({
  mapId: 'kamakura',
  outDir: splitOut,
  configs,
  corrections,
  masterSeed: configs.freeze.masterSeed,
  verifyHashes: false,
  files: { kamakura: join(splitDir, 'kamakura.json'), terrain: join(splitDir, 'terrain.json'), plateau: join(splitDir, 'plateau.json') },
  writeViewer: false,
});
const splitInvalid = splitRes.outputs.sceneObject.corrections.invalid;
assert(
  splitInvalid.length === 1 &&
    splitInvalid[0].correctionId === corr.id &&
    ['wall_segment_changed', 'edge_missing'].includes(splitInvalid[0].reason),
  '拆分墙段后校正未报告失效'
);
assert(splitRes.outputs.sceneObject.corrections.applied.length === 0, '拆分墙段后校正仍被应用');
// 副本与干净初稿差异说明
assert(cleanScene.corrections.applied.length === 0 && cleanScene.corrections.invalid.length === 0, '干净初稿夹带校正');
const correctedHtml = await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/index.html'), 'utf8');
assert(correctedHtml.includes(corr.id) && correctedHtml.includes(targetModuleId), '校正副本网页未嵌入校正数据');
b3b.correction = {
  id: corr.id,
  record: corr,
  targetBuilding: corr.target.buildingId,
  targetModuleId,
  originalFromClean: { width: corr.original.width, height: corr.original.height, ...corr.original.params },
  applied: applied,
  changedObjects,
  otherObjectChanges: 0,
  buildingShellsUnchanged: 71,
  baseHeightFootprintRouteTerrainUnchanged: true,
  glbReadback: {
    node: 'facade:' + targetModuleId,
    extras: corrNode.extras,
    geometryHashClean: cleanTarget.geometryHash,
    geometryHashCorrected: corrTarget.geometryHash,
    bboxClean: cleanTarget.bounds,
    bboxCorrected: corrTarget.bounds,
  },
  webReadback: { htmlEmbedsCorrection: true, browserVisual: '静态检查不判断浏览器行为，见 browser-suite.json' },
};
b3b.rebuild = {
  emptyOutputRebuildMatchesDist: true,
  hashes: { rebuiltHashes, distCorrHashes },
  inputOrderPermutation: { correctionPersisted: true, otherGeometryStable: true },
  unrelatedAppearanceParameter: {
    changed: 'template variation.wall.colors / palette.terrain',
    appearanceChanged: true,
    correctionPersisted: true,
  },
  undo: {
    restoresOriginalModuleHash: true,
    allOtherObjectsUnchanged: true,
    byteIdenticalToCleanDraft: undoSameAsClean,
  },
};
b3b.invalidations = {
  deletedTarget: {
    invalid: delInvalid,
    applied: 0,
    noMigrationToNeighbor: true,
    otherObjectsUnchanged: true,
  },
  splitWallSegment: {
    insertedMidpointOnEdgeIndex: 12,
    invalid: splitInvalid,
    applied: 0,
    noMigrationToNeighbor: true,
  },
};
b3b.cleanVsCorrected = {
  cleanDraft: 'dist/kamakura（corrections.applied=0、invalid=0；用于 B4/B5）',
  correctedCopy: 'dist/corrected-b3b/kamakura（仅 1 个部位校正，不进入初稿）',
  editTime: { humanMinutes: '未测（无人工编辑会话）', automatedRebuildMs: corrTiming.totalMs ?? null },
  cleanSceneSha256: sha256(await readFile(join(projectRoot, 'dist/kamakura/scene.json'))),
  correctedSceneSha256: sha256(await readFile(join(projectRoot, 'dist/corrected-b3b/kamakura/scene.json'))),
};
report.checks = { b3a, b3b };
report.ok = true;
await writeJson(join(projectRoot, 'test-results/b3-audit.json'), report);
await mkdir(join(repoRoot, 'docs/evidence/generation'), { recursive: true });
await copyFile(join(projectRoot, 'test-results/b3-audit.json'), join(repoRoot, 'docs/evidence/generation/b3-audit.json'));
console.log(
  JSON.stringify(
    {
      ok: true,
      b3a: {
        risks: b3a.riskRecompute,
        walls: totalWallsChecked,
        roofTriangles: totalRoofTriangles,
        windows: totalWindowModules,
        entrances: totalEntranceModules,
        balconies: totalBalconyModules,
        shellViolations: shellViolations.length,
        roofViolations: roofViolations.length,
        facadeViolations: facadeViolations.length,
        windowDepthViolations,
        shortEdgesWithModules: totalShortEdgesWithModules,
      },
      b3b: {
        applied: b3b.correction.applied.correctionId,
        changedObjects: b3b.correction.changedObjects.length,
        undoByteIdentical: b3b.rebuild.undo.byteIdenticalToCleanDraft,
        invalidDelete: b3b.invalidations.deletedTarget.invalid[0]?.reason,
        invalidSplit: b3b.invalidations.splitWallSegment.invalid[0]?.reason,
      },
    },
    null,
    2
  )
);
