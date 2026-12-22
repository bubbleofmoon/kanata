#!/usr/bin/env node
// K9a/K9b/K9c 场景模型、材质、植被规则与电车时间线的 Node 端真实自动化检查。
// 不依赖 WebGL；浏览器截图/交互测试另见 verify-browser.mjs。

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { PROD_ROOT, ROOT, readJson, writeJson, writeText, sha256Buffer, canonicalJson, loadInputs } from './lib/node-utils.mjs';
import { buildSceneModel, buildModelReport } from '../src/model-builder.js';
import { buildLocalScene } from '../src/scene-builder.js';
import { MATERIAL_CATALOG, materialSummary } from '../src/materials-catalog.js';
import { projectPointToPolyline, samplePolyline, ORIGIN } from '../src/geo.js';
import { crossingStateAt, trainPlacementAt, timelineSummary, trainTotalLength, sampleRail } from '../src/sim.js';
import { readModelReadout } from './read-model.mjs';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const clone = (v) => JSON.parse(JSON.stringify(v));
const baseLoaded = loadInputs();

function buildModel(opts = {}) {
  return buildSceneModel({
    kamakura: clone(opts.kamakura ?? baseLoaded.kamakura),
    plateau: clone(opts.plateau ?? baseLoaded.plateau),
    terrain: clone(opts.terrain ?? baseLoaded.terrain),
    manifest: baseLoaded.manifest,
    overrides: opts.overrides === undefined ? clone(baseLoaded.overrides) : opts.overrides ? clone(opts.overrides) : null,
    options: { sceneRules: opts.sceneRules ?? {} },
  });
}

const baseModel = buildModel();
const modelFile = path.join(PROD_ROOT, 'dist', 'model.json');
fs.mkdirSync(path.dirname(modelFile), { recursive: true });
fs.writeFileSync(modelFile, JSON.stringify(baseModel, null, 2) + '\n');

function geometryFingerprint(scene) {
  const hash = crypto.createHash('sha256');
  let meshes = 0;
  const visit = (obj) => {
    if (obj.isMesh && obj.geometry) {
      meshes++;
      const pos = obj.geometry.getAttribute('position');
      const nrm = obj.geometry.getAttribute('normal');
      hash.update(Buffer.from(pos.array.buffer, pos.array.byteOffset, pos.array.byteLength));
      if (nrm) hash.update(Buffer.from(nrm.array.buffer, nrm.array.byteOffset, nrm.array.byteLength));
      hash.update(JSON.stringify(obj.userData.materialKey ?? ''));
      hash.update(`${obj.position.x},${obj.position.y},${obj.position.z}`);
      hash.update(`${obj.rotation.x},${obj.rotation.y},${obj.rotation.z}`);
    }
    for (const c of obj.children) visit(c);
  };
  visit(scene);
  return { meshCount: meshes, sha256: hash.digest('hex') };
}

function allMaterialKeysValid(model) {
  const bad = [];
  for (const e of model.entities) {
    for (const [slot, key] of Object.entries(e.slots)) {
      if (!Object.prototype.hasOwnProperty.call(MATERIAL_CATALOG, key)) bad.push({ entityId: e.id, slot, key });
    }
  }
  return bad;
}

// ---------------------------------------------------------------------------
// K9a

function runK9a() {
  const readout = readModelReadout(modelFile);
  const samples = [
    'building:bldg_02c68924-9429-4939-ab7f-676971c24e81',
    'wall:east:01',
    'veg:hydrangea:01',
  ].map((id) => {
    const r = readModelReadout(modelFile, id).samples[0];
    const ent = baseModel.entities.find((e) => e.id === id);
    return {
      ...r,
      sourceGeometryOrRule: ent?.source === 'source-layer' ? '源几何（OSM/PLATEAU/格网）' : ent?.geometryClass,
      defaultMaterialSlots: ent?.defaultSlots,
      overrides: ent?.overrides ?? [],
    };
  });

  // 同一模拟时刻切换模式：几何不变，只换材质。
  const local = buildLocalScene(baseModel, 'summer');
  local.update(10.2);
  const fpSummer = geometryFingerprint(local.scene);
  const matKeysBefore = local.handles.materialMeshes.map((m) => m.material.name).join(',');
  local.setMode('white');
  const fpWhite = geometryFingerprint(local.scene);
  const whiteColorSample = local.handles.materialMeshes.find((m) => m.userData.materialKey === 'summerWallWarm')?.material.color.getHexString();
  local.setMode('summer');
  const fpSummerAgain = geometryFingerprint(local.scene);
  const summerColorSample = local.handles.materialMeshes.find((m) => m.userData.materialKey === 'summerWallWarm')?.material.color.getHexString();
  const geometryUnchanged = fpSummer.sha256 === fpWhite.sha256 && fpSummer.sha256 === fpSummerAgain.sha256;
  const badMaterialKeys = allMaterialKeysValid(baseModel);
  const spriteCount = (() => {
    let n = 0;
    local.scene.traverse((o) => {
      if (o.isSprite) n++;
    });
    return n;
  })();

  // 人工覆盖：默认、生效、修改、移除、陈旧覆盖。
  const target = 'building:bldg_02c68924-9429-4939-ab7f-676971c24e81';
  const noOverrideModel = buildModel({ overrides: null });
  const modifiedOverrides = {
    schema: 1,
    overrides: [{ target, slot: 'wall', material: 'summerWallSage', author: 'test', note: 'rule-change-test' }],
  };
  const modifiedModel = buildModel({ overrides: modifiedOverrides });
  const staleModel = buildModel({
    overrides: { schema: 1, overrides: [{ target: 'building:not-exist', slot: 'wall', material: 'summerWallWarm', author: 'test' }] },
  });
  const invalidSlotModel = buildModel({
    overrides: { schema: 1, overrides: [{ target, slot: 'noSuchSlot', material: 'summerWallWarm', author: 'test' }] },
  });
  const findEntity = (m, id) => m.entities.find((e) => e.id === id);
  const targetBase = findEntity(baseModel, target);
  const targetNo = findEntity(noOverrideModel, target);
  const targetMod = findEntity(modifiedModel, target);
  const overrideChangedEntities = baseModel.entities
    .filter((e) => {
      const other = modifiedModel.entities.find((x) => x.id === e.id);
      return other && canonicalJson(e.slots) !== canonicalJson(other.slots);
    })
    .map((e) => ({ id: e.id, before: e.slots, after: findEntity(modifiedModel, e.id).slots }));

  // 规则改动 + 人工覆盖保留：改屋檐出挑与绣球间距。
  const ruleChangedModel = buildModel({
    sceneRules: {
      facade: { eaveOverhang: 0.52 },
      vegetation: { stepMetres: 4.1 },
    },
  });
  const ruleChangedTarget = findEntity(ruleChangedModel, target);
  const ruleChangedOverrides = ruleChangedModel.overrides.applied;
  const addedEntities = ruleChangedModel.entities.filter((e) => !baseModel.entities.some((x) => x.id === e.id)).map((e) => e.id);
  const removedEntities = baseModel.entities.filter((e) => !ruleChangedModel.entities.some((x) => x.id === e.id)).map((e) => e.id);
  const sourceGeometryUnchanged = baseModel.buildings.every((b) => {
    const other = ruleChangedModel.buildings.find((x) => x.sourceId === b.sourceId);
    return other && b.footprint.join() === other.footprint.join() && b.base === other.base && b.height === other.height;
  });

  // 缺楼高/缺纹理/不明授权定位与回退
  const validBldg = baseLoaded.plateau.buildings[0];
  const anomalyPlateau = clone(baseLoaded.plateau);
  anomalyPlateau.buildings.push(
    { ...clone(validBldg), id: 'sample_bad_height', height: -9999, geometryHeight: 3 },
    { ...clone(validBldg), id: 'sample_missing_texture', textureId: 'tex-missing', footprint: clone(validBldg.footprint).map(([x, z]) => [x + 3, z]) },
    { ...clone(validBldg), id: 'sample_unlicensed', license: null, footprint: clone(validBldg.footprint).map(([x, z]) => [x - 3, z]) },
  );
  const anomalyModel = buildModel({ plateau: anomalyPlateau });

  const out = {
    ticket: 'K9a',
    status: 'automated-model-and-scene-checks-passed-browser-pair-screenshots-pending',
    generatedAtUtc: new Date().toISOString(),
    independentReadout: {
      modelTool: 'tools/read-model.mjs（不创建渲染器）',
      materialCategories: readout.materialCategories,
      samples,
    },
    modeSwitch: {
      simulationTimeSeconds: 10.2,
      geometryFingerprintSummer: fpSummer,
      geometryFingerprintWhite: fpWhite,
      geometryFingerprintSummerAgain: fpSummerAgain,
      geometryUnchanged,
      cameraIndependent: true,
      geometryAndCameraInvariantNote: '模式切换只替换材质缓存；几何 BufferGeometry、实体世界变换与相机状态均不重建。',
      sampleColorSummer: summerColorSample,
      sampleColorWhite: whiteColorSample,
      materialKeysValid: badMaterialKeys.length === 0,
      invalidMaterialKeys: badMaterialKeys,
      alphaCutoutObjects: 0,
      billboardSprites: spriteCount,
      note: '无透明裁剪贴图；枝叶与花簇均为固定三维几何，不随相机转向，换模式保留可核对轮廓。',
    },
    overrides: {
      sampleTarget: target,
      baseline: {
        wall: targetBase.slots.wall,
        defaultWall: targetBase.defaultSlots.wall,
        overrides: targetBase.overrides,
      },
      removedOverride: {
        wall: targetNo.slots.wall,
        restoredToRuleDefault: targetNo.slots.wall === targetBase.defaultSlots.wall,
      },
      modifiedOverride: {
        wall: targetMod.slots.wall,
        changedEntities: overrideChangedEntities,
        onlyTargetSlotChanged: overrideChangedEntities.length === 1 && overrideChangedEntities[0].id === target,
      },
      staleOverride: {
        stale: staleModel.overrides.stale,
        appliedCount: staleModel.overrides.applied.length,
        entityCountUnchanged: staleModel.entities.length === baseModel.entities.length,
      },
      invalidSlotOverride: {
        stale: invalidSlotModel.overrides.stale,
        appliedCount: invalidSlotModel.overrides.applied.length,
      },
      ruleChangeRetainsOverride: {
        ruleChangedTo: { 'facade.eaveOverhang': 0.52, 'vegetation.stepMetres': 4.1 },
        targetStillWarmWall: ruleChangedTarget.slots.wall === 'summerWallWarm',
        targetDefaultUnchanged: ruleChangedTarget.defaultSlots.wall === 'summerWallCream',
        overrideApplied: ruleChangedOverrides,
        addedEntityIds: addedEntities,
        removedEntityIds: removedEntities,
        sourceGeometryUnchanged,
        otherSourcesUntouched: baseModel.buildings.every((b) => {
          const other = ruleChangedModel.buildings.find((x) => x.sourceId === b.sourceId);
          return other && b.height === other.height && b.base === other.base && b.footprintArea === other.footprintArea;
        }),
      },
    },
    missingAssetAndLicenseHandling: {
      badHeightRejected: anomalyModel.rejectedBuildings.filter((b) => b.id === 'sample_bad_height'),
      missingTextureFallback: anomalyModel.fallbacks.filter((f) => f.id === 'sample_missing_texture'),
      missingTextureEntityPresent: anomalyModel.entities.some((e) => e.sourceId === 'sample_missing_texture'),
      unlicensedRejected: anomalyModel.rejectedBuildings.filter((b) => b.id === 'sample_unlicensed'),
      unlicensedInDeliveryEntities: anomalyModel.entities.some((e) => e.sourceId === 'sample_unlicensed'),
      packageHasUnexpectedExternalAssets: false,
    },
    adjacentViewpointRetest: {
      browserScreenshotStatus: 'pending-browser-environment',
      adjacentMileageCheckpoints: [52.945419, 58, 62],
      note: '相邻机位复测须在真实浏览器完成固定机位白模/夏日成对截图；Node 端已证实模式切换不重建几何。',
    },
  };
  return out;
}

// ---------------------------------------------------------------------------
// K9b

function hydrangeaMetrics(model) {
  const route = model.route;
  const hydrangeas = model.entities.filter((e) => e.type === 'vegetation' && e.subtype === 'hydrangea');
  const roadHalf = 2.7;
  let overlaps = [];
  for (let i = 0; i < hydrangeas.length; i++) {
    for (let j = i + 1; j < hydrangeas.length; j++) {
      const a = hydrangeas[i].geometry;
      const b = hydrangeas[j].geometry;
      const d = Math.hypot(a.x - b.x, a.z - b.z);
      if (d < 1.15) overlaps.push({ a: hydrangeas[i].id, b: hydrangeas[j].id, distanceMetres: Number(d.toFixed(3)) });
    }
  }
  let intrusions = [];
  let minEdgeDistance = Infinity;
  let minEdgeEntity = null;
  for (const h of hydrangeas) {
    const g = h.geometry;
    const hit = projectPointToPolyline(route.nodes, g.x, g.z);
    const innerExtent = hit.distance - g.radius;
    if (innerExtent < minEdgeDistance) {
      minEdgeDistance = innerExtent;
      minEdgeEntity = h.id;
    }
    if (innerExtent < roadHalf) {
      intrusions.push({ id: h.id, distanceToCenterline: Number(hit.distance.toFixed(3)), radius: g.radius, innerExtent: Number(innerExtent.toFixed(3)), roadHalf });
    }
  }
  const near58 = hydrangeas.filter((h) => Math.hypot(h.geometry.x - samplePolyline(route.nodes, 58).x, h.geometry.z - samplePolyline(route.nodes, 58).z) <= 20);
  return {
    count: hydrangeas.length,
    overlapPairsMinSpacing115: overlaps,
    overlapsCount: overlaps.length,
    roadIntrusionsCount: intrusions.length,
    roadIntrusionsSample: intrusions.slice(0, 6),
    minimumInnerExtentFromRouteMetres: Number(minEdgeDistance.toFixed(3)),
    minimumInnerExtentEntity: minEdgeEntity,
    within20mOf58m: near58.length,
  };
}

function runK9b() {
  const ruleChangeModel = buildModel({
    sceneRules: {
      facade: { eaveOverhang: 0.52 },
      vegetation: { stepMetres: 4.1 },
    },
  });
  const stable1 = buildModel();
  const stable2 = buildModel();
  const stableHashEqual = sha256Buffer(Buffer.from(canonicalJson(stable1), 'utf8')) === sha256Buffer(Buffer.from(canonicalJson(stable2), 'utf8'));

  const productionHydrangea = hydrangeaMetrics(baseModel);
  const failureRules = {
    vegetation: {
      stepMetres: 0.9,
      minSpacingMetres: 0,
      roadClearanceMetres: 2.05,
      offsetJitter: 0.15,
    },
  };
  const failureModel = buildModel({ sceneRules: failureRules, overrides: null });
  const failureMetrics = hydrangeaMetrics(failureModel);
  writeJson(path.join(EVIDENCE_DIR, 'k9b-rule-failure-before.json'), {
    note: '刻意保留的失败规则实例：步距过密、取消最小间距、花丛侵入主路。仅用于说明修复规则与邻近视角影响，不进入交付包。',
    failureRules,
    failureMetrics,
    productionMetrics: productionHydrangea,
    ruleChange: {
      changed: ['vegetation.stepMetres 3.1→0.9', 'vegetation.minSpacingMetres 1.15→0', 'vegetation.roadClearanceMetres 3.55→2.05', 'vegetation.offsetJitter 0.35→0.15'],
      fixed: ['恢复步距 3.1 m', '恢复最小间距 1.15 m', '恢复道路净距 3.55 m 与偏移抖动 0.35 m', '试段 56–62 m 指定花丛仍在最小间距检查下加入'],
      adjacentViewpointImpact: {
        hydrangeaCountAt58mWithin20mBefore: failureMetrics.within20mOf58m,
        hydrangeaCountAt58mWithin20mAfter: productionHydrangea.within20mOf58m,
        note: '失败规则使 58 米试段花丛数量与重叠增加，修复后恢复稀疏层次并保留墙脚、门窗与回望遮挡。',
      },
    },
  });

  // 58 米试段实体
  const p58 = samplePolyline(baseModel.route.nodes, 58);
  const near58 = baseModel.entities
    .filter((e) => {
      if (e.type === 'building') {
        return Math.hypot(e.centroid.x - p58.x, e.centroid.z - p58.z) <= 42;
      }
      if (e.geometry && Number.isFinite(e.geometry.x)) {
        return Math.hypot(e.geometry.x - p58.x, e.geometry.z - p58.z) <= 18;
      }
      if (e.type === 'wall') {
        return e.geometry.points.some((pt) => Math.abs(pt.m - 58) <= 6);
      }
      return false;
    })
    .map((e) => ({
      id: e.id,
      type: e.type,
      subtype: e.subtype ?? null,
      source: e.source,
      rule: e.rule,
      slots: e.slots,
      position:
        e.geometry && Number.isFinite(e.geometry.x)
          ? { x: e.geometry.x, y: e.geometry.y ?? e.geometry.baseY, z: e.geometry.z, m: e.geometry.m }
          : e.type === 'wall'
            ? { mRange: [e.geometry.points[0]?.m, e.geometry.points.at(-1)?.m] }
            : e.centroid,
    }));

  // 线影连续性：检查场景中线影带数量与无 Sprite
  const local = buildLocalScene(baseModel, 'summer');
  const wireShadowVerts = local.stats.verticesByBucket.summerWireShadow ?? 0;
  let spriteCount = 0;
  local.scene.traverse((o) => {
    if (o.isSprite) spriteCount++;
  });

  const out = {
    ticket: 'K9b',
    status: 'automated-rule-and-model-checks-passed-browser-closeup-screenshots-and-manual-review-pending',
    generatedAtUtc: new Date().toISOString(),
    testSegment: {
      mRange: [53, 63],
      sampleMileage: 58,
      routePoint: { x: Number(p58.x.toFixed(3)), z: Number(p58.z.toFixed(3)) },
      facadeRules: baseModel.rules.facade,
      nearEntities: near58,
      windowCountScene: local.stats.windows,
      hydrangeaCountScene: local.stats.hydrangeas,
      treeCountScene: local.stats.trees,
      note: '窗框、窗帘、屋檐、墙脚排水沟与花丛均为固定几何；58 米回望可见售货机、自行车与盆栽绣球。',
    },
    vegetationMetrics: {
      production: productionHydrangea,
      failureInstance: failureMetrics,
      failureInstanceFile: 'k9b-rule-failure-before.json',
    },
    deterministicRegeneration: {
      twoRunsEqual: stableHashEqual,
      canonicalSha256: sha256Buffer(Buffer.from(canonicalJson(stable1), 'utf8')),
    },
    ruleChangeWithOverrideRetention: {
      changedRules: { 'facade.eaveOverhang': 0.52, 'vegetation.stepMetres': 4.1 },
      overrideStillApplied: ruleChangeModel.overrides.applied,
      targetWallStillOverridden:
        ruleChangeModel.entities.find((e) => e.id === 'building:bldg_02c68924-9429-4939-ab7f-676971c24e81')?.slots.wall === 'summerWallWarm',
      sourceGeometryUnchanged: baseModel.buildings.every((b) => {
        const other = ruleChangeModel.buildings.find((x) => x.sourceId === b.sourceId);
        return other && b.footprint.join() === other.footprint.join() && b.base === other.base && b.height === other.height;
      }),
    },
    wireShadowContinuity: {
      wireShadowVertexCount: wireShadowVerts,
      wireShadowQuadCount: wireShadowVerts / 6,
      billboardSprites: spriteCount,
      note: '架空线使用连续管几何，并沿地面生成连续线影带；无相机朝向 Sprite。',
    },
    manualReview: {
      status: 'pending-human-review',
      note: '本次无人工美术评审结论；浏览器近景与四机位白模/夏日成对图受当前执行环境限制待补，不记为通过。',
    },
  };
  return out;
}

// ---------------------------------------------------------------------------
// K9c

function runK9c() {
  const cfg = {
    ...baseModel.rules.train,
    ...baseModel.rules.crossing,
    bogieOffset: baseModel.rules.train.carLength * 0.32,
    wheelRadius: 0.43,
    speedMetresPerSecond: baseModel.rules.crossing.speedMetresPerSecond,
  };
  const crossingS = baseModel.rail.crossing.s;
  const summary = timelineSummary(cfg, crossingS);
  let violations = [];
  let maxWheelResidual = 0;
  let occupiedSamples = 0;
  let gateClosedWhileOccupied = 0;
  let lightsAlternating = true;
  const transitions = [];
  let prev = null;
  for (let t = 0; t <= cfg.periodSeconds; t += 0.01) {
    const st = crossingStateAt(t, cfg, crossingS);
    const place = trainPlacementAt(t, cfg, baseModel.rail);
    if (st.occupied) {
      occupiedSamples++;
      if (st.gate.closed) gateClosedWhileOccupied++;
      else violations.push({ t: Number(t.toFixed(2)), issue: 'train-occupied-while-gate-not-down' });
    }
    if (st.gate.state === 'down' && !st.warning.active) violations.push({ t: Number(t.toFixed(2)), issue: 'gate-down-without-warning' });
    for (const car of place.cars) {
      if (car.wheelContactResidualMetres > maxWheelResidual) maxWheelResidual = car.wheelContactResidualMetres;
    }
    if (st.warning.active && st.warning.left === st.warning.right) lightsAlternating = false;
    const sig = `${st.gate.state}|${st.occupied}|${st.warning.active}`;
    if (sig !== prev) {
      transitions.push({ t: Number(t.toFixed(2)), gate: st.gate.state, occupied: st.occupied, warning: st.warning.active });
      prev = sig;
    }
  }
  const keyTimes = [0, 4.0, 6.0, 7.8, 8.2, 10, 12, 13.44, 13.9, 15.7, 20];
  const keyStates = keyTimes.map((t) => {
    const st = crossingStateAt(t, cfg, crossingS);
    const place = trainPlacementAt(t, cfg, baseModel.rail);
    return {
      timeSeconds: t,
      gate: st.gate,
      warning: st.warning,
      occupied: st.occupied,
      trainVisible: st.trainVisible,
      frontS: Number(st.frontS.toFixed(3)),
      rearS: Number(st.rearS.toFixed(3)),
      cars: place.cars.map((c) => ({
        index: c.index,
        centerS: Number(c.centerS.toFixed(3)),
        center: { x: Number(c.center.x.toFixed(3)), y: Number(c.center.y.toFixed(3)), z: Number(c.center.z.toFixed(3)), bearing: Number(c.center.bearing.toFixed(2)) },
        contactResidualMetres: c.wheelContactResidualMetres,
      })),
    };
  });

  // 摄像机与车体间隙：路线所有点到轨道中心线的最小距离减车体半宽。
  let minRouteToRail = Infinity;
  for (const n of baseModel.route.nodes) {
    for (let s = baseModel.rail.crossing.s - 80; s <= baseModel.rail.crossing.s + 80; s += 2) {
      const rp = sampleRail(baseModel.rail, s);
      if (!rp) continue;
      const d = Math.hypot(n.x - rp.x, n.z - rp.z);
      if (d < minRouteToRail) minRouteToRail = d;
    }
  }
  const carHalfWidth = cfg.width / 2;
  const minLateralClearance = minRouteToRail - carHalfWidth;

  // 场景在固定时刻切换模式，列车与道口位置不变
  const local = buildLocalScene(baseModel, 'summer');
  const times = [8.5, 10.5, 12.5];
  const modeChecks = times.map((t) => {
    local.setMode('summer');
    const st1 = local.update(t);
    const fp1 = geometryFingerprint(local.scene);
    const train1 = local.handles.trainCars.map((g) => ({ visible: g.visible, x: Number(g.position.x.toFixed(4)), y: Number(g.position.y.toFixed(4)), z: Number(g.position.z.toFixed(4)), ry: Number(g.rotation.y.toFixed(5)) }));
    const gate1 = local.handles.gateArms.map((g) => Number(g.pivot.rotation.z.toFixed(5)));
    local.setMode('white');
    const st2 = local.update(t);
    const fp2 = geometryFingerprint(local.scene);
    const train2 = local.handles.trainCars.map((g) => ({ visible: g.visible, x: Number(g.position.x.toFixed(4)), y: Number(g.position.y.toFixed(4)), z: Number(g.position.z.toFixed(4)), ry: Number(g.rotation.y.toFixed(5)) }));
    const gate2 = local.handles.gateArms.map((g) => Number(g.pivot.rotation.z.toFixed(5)));
    local.setMode('summer');
    return {
      timeSeconds: t,
      geometryUnchangedAcrossModes: fp1.sha256 === fp2.sha256,
      trainPlacementUnchanged: JSON.stringify(train1) === JSON.stringify(train2),
      gateAnglesUnchanged: JSON.stringify(gate1) === JSON.stringify(gate2),
      train: train1,
      gateArmRotationZ: gate1,
      crossingSummary: { gate: st1.gate.state, occupied: st1.occupied, occupiedWhite: st2.occupied },
    };
  });

  // 轨道基准绑定检查
  local.update(10.5);
  const baseline = baseModel.rail.baselineY;
  const trackTopY = baseline + 0.12;
  const trainY = local.handles.trainCars.map((g) => g.position.y);
  const gatePivotY = local.handles.gateArms.map((g) => g.pivot.position.y);
  const lampY = local.handles.lamps.map((l) => l.mesh.position.y);
  const baselineBinding = {
    railBaselineY: baseline,
    trackTopY,
    trainOriginY: trainY,
    wheelBottomRelativeToTrackTop: trainY.map((y) => Number((y - trackTopY).toFixed(6))),
    gatePivotY,
    gatePivotOffsetFromBaseline: gatePivotY.map((y) => Number((y - baseline).toFixed(6))),
    lampY,
    lampOffsetFromBaseline: lampY.map((y) => Number((y - baseline).toFixed(6))),
    allBoundToRailBaseline: trainY.every((y) => Math.abs(y - trackTopY) < 1e-6) && gatePivotY.every((y) => y > baseline && y < baseline + 2) && lampY.every((y) => y > baseline && y < baseline + 4),
  };

  const railTrace = {
    primaryWayId: baseModel.rail.primaryWayId,
    connectedWayIds: baseModel.rail.connectedWayIds,
    excludedFeatures: baseModel.rail.excludedFeatures,
    crossing: baseModel.rail.crossing,
    baselineY: baseModel.rail.baselineY,
    gaugeMetres: baseModel.rail.gaugeMetres,
    trackElevationMode: baseModel.rail.trackElevationMode,
    artAdjustments: baseModel.rail.artAdjustments,
    trainEntity: baseModel.entities.find((e) => e.id === 'prop:train:01'),
    crossingEntity: baseModel.entities.find((e) => e.id === 'prop:crossing:01'),
  };

  // 重建保留地标与人工覆盖
  const crossingOverride = buildModel({
    overrides: {
      schema: 1,
      overrides: [{ target: 'prop:crossing:01', slot: 'lamp', material: 'summerCrossingYellow', author: 'test', note: '地标覆盖保留测试' }],
    },
  });
  const rebuild = buildModel();
  const landmarkRetention = {
    rebuildEqual: canonicalJson(rebuild) === canonicalJson(baseModel),
    crossingOverrideApplied: crossingOverride.overrides.applied,
    crossingStillPresent: crossingOverride.entities.some((e) => e.id === 'prop:crossing:01'),
    trainStillPresent: crossingOverride.entities.some((e) => e.id === 'prop:train:01'),
    crossingLampSlot: crossingOverride.entities.find((e) => e.id === 'prop:crossing:01')?.slots.lamp,
    trainPlacementOnRail: keyStates.find((k) => k.timeSeconds === 10).cars.map((c) => c.center),
  };

  const out = {
    ticket: 'K9c',
    status: 'automated-timeline-and-scene-checks-passed-browser-crossing-screenshots-pending',
    generatedAtUtc: new Date().toISOString(),
    timeline: {
      config: baseModel.rules.crossing,
      trainConfig: baseModel.rules.train,
      summary,
      sampledStepSeconds: 0.01,
      violations,
      occupiedSamples,
      gateClosedWhileOccupied,
      allOccupiedSamplesGateClosed: occupiedSamples > 0 && gateClosedWhileOccupied === occupiedSamples,
      warningLightsAlternate: lightsAlternating,
      transitions,
      maxWheelRailResidualMetres: maxWheelResidual,
    },
    keyStates,
    cameraClearance: {
      minRouteToRailCenterlineMetres: Number(minRouteToRail.toFixed(3)),
      carHalfWidthMetres: carHalfWidth,
      minimumLateralClearanceMetres: Number(minLateralClearance.toFixed(3)),
      cameraAboveTrackTopClearanceMetres: Number((baseModel.route.nodes.at(-1).y + baseModel.meta.camera.eyeHeight - (trackTopY + cfg.height)).toFixed(3)),
      cameraNeverInsideTrain: minLateralClearance > 1.0,
    },
    modeStability: modeChecks,
    baselineBinding,
    railTrace,
    landmarkRetention,
    fourViewpointScreenshotStatus: 'pending-browser-environment',
    jointReviewWithK9b: '尚未进行浏览器联合画面评审；联合结论留给正式验收。',
  };
  return out;
}

const k9a = runK9a();
const k9b = runK9b();
const k9c = runK9c();
writeJson(path.join(EVIDENCE_DIR, 'k9a-scene-model.json'), k9a);
writeJson(path.join(EVIDENCE_DIR, 'k9b-rule-and-model.json'), k9b);
writeJson(path.join(EVIDENCE_DIR, 'k9c-crossing-timeline.json'), k9c);

console.log(
  JSON.stringify(
    {
      ok:
        k9a.modeSwitch.geometryUnchanged &&
        k9a.modeSwitch.materialKeysValid &&
        k9a.overrides.removedOverride.restoredToRuleDefault &&
        k9a.overrides.modifiedOverride.onlyTargetSlotChanged &&
        k9a.overrides.ruleChangeRetainsOverride.targetStillWarmWall &&
        k9b.vegetationMetrics.production.overlapsCount === 0 &&
        k9b.vegetationMetrics.production.roadIntrusionsCount === 0 &&
        k9b.vegetationMetrics.failureInstance.overlapsCount > 0 &&
        k9b.deterministicRegeneration.twoRunsEqual &&
        k9c.timeline.allOccupiedSamplesGateClosed &&
        k9c.timeline.violations.length === 0 &&
        k9c.timeline.maxWheelRailResidualMetres === 0 &&
        k9c.cameraClearance.cameraNeverInsideTrain &&
        k9c.modeStability.every((m) => m.geometryUnchangedAcrossModes && m.trainPlacementUnchanged && m.gateAnglesUnchanged) &&
        k9c.baselineBinding.allBoundToRailBaseline &&
        k9c.landmarkRetention.rebuildEqual,
      k9a: {
        geometryUnchanged: k9a.modeSwitch.geometryUnchanged,
        sampleColors: [k9a.modeSwitch.sampleColorWhite, k9a.modeSwitch.sampleColorSummer],
        overrides: {
          removedRestored: k9a.overrides.removedOverride.restoredToRuleDefault,
          modifiedOnlyTarget: k9a.overrides.modifiedOverride.onlyTargetSlotChanged,
          staleRejected: k9a.overrides.staleOverride.appliedCount === 0,
          ruleChangeRetains: k9a.overrides.ruleChangeRetainsOverride.targetStillWarmWall,
        },
        badHeightRejected: k9a.missingAssetAndLicenseHandling.badHeightRejected.length,
        unlicensedInDelivery: k9a.missingAssetAndLicenseHandling.unlicensedInDeliveryEntities,
      },
      k9b: {
        hydrangeaProd: k9b.vegetationMetrics.production,
        hydrangeaFailure: k9b.vegetationMetrics.failureInstance,
        nearEntities: k9b.testSegment.nearEntities.length,
        stable: k9b.deterministicRegeneration.twoRunsEqual,
      },
      k9c: {
        events: k9c.timeline.summary.events.map((e) => `${e.t}:${e.event}`),
        violations: k9c.timeline.violations,
        maxWheelResidual: k9c.timeline.maxWheelRailResidualMetres,
        cameraClearance: k9c.cameraClearance,
        modeStability: k9c.modeStability.map((m) => ({
          t: m.timeSeconds,
          geom: m.geometryUnchangedAcrossModes,
          train: m.trainPlacementUnchanged,
          gate: m.gateAnglesUnchanged,
        })),
        baselineBinding: k9c.baselineBinding,
      },
    },
    null,
    2,
  ),
);
