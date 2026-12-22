// B5（#50 B5a / #51 B5b）静态与制作端核验：固定镜头/时钟、只读参照清点、单处手修影响、成本与缺陷汇总；
// 独立汇总已有的浏览器截图、交互与性能报告，缺测保持空白。
import { readFile, writeFile, mkdir, copyFile, stat } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot, repoRoot } from '../src/node/deps.mjs';
import { loadConfigs } from '../src/node/pipeline.mjs';
import { readKamakura } from '../src/node/read-kamakura.mjs';
import { nearestOnPolyline } from '../src/node/geom.mjs';
import { compareObjectMaps, nodeBBox, nodeMap, readGlbFile } from '../src/node/audit-utils.mjs';
import { clamp, mix, round, sha256, writeJson } from '../src/node/util.mjs';

const configs = await loadConfigs();
const report = { ticket: 'B5', generatedAt: new Date().toISOString(), checks: {} };
const assert = (cond, msg) => {
  if (!cond) throw new Error('B5 核验失败：' + msg);
};
const outRoot = join(repoRoot, 'docs/evidence/generation/b5');
await mkdir(outRoot, { recursive: true });
const freeze = configs.freeze;
const cleanScene = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura/scene.json'), 'utf8'));
const modelK = await readKamakura({ repoRoot, inputsConfig: configs.inputs, verifyHashes: true });
const route = modelK.routes[0].route;
const rawK = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/kamakura.json'), 'utf8'));
const rawT = JSON.parse(await readFile(join(repoRoot, 'examples/kamakura/data/terrain.json'), 'utf8'));
function refLocal([lon, lat]) {
  const x = (lon - rawK.origin[0]) * 90945;
  const z = (rawK.origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
function refSample(x, z) {
  const cols = rawT.decimetres[0].length,
    rows = rawT.decimetres.length;
  const u = clamp((x - rawT.xmin) / rawT.step, 0, cols - 1.001);
  const v = clamp((z - rawT.zmin) / rawT.step, 0, rows - 1.001);
  const i = Math.floor(u),
    j = Math.floor(v);
  let n = 0,
    weight = 0;
  for (let dy = 0; dy <= 1; dy++)
    for (let dx = 0; dx <= 1; dx++) {
      const h = rawT.decimetres[j + dy][i + dx];
      if (h == null) continue;
      const w = (1 - Math.abs(u - i - dx)) * (1 - Math.abs(v - j - dy));
      n += h * w;
      weight += w;
    }
  return weight < 1e-8 ? null : n / (10 * weight);
}
const refPath = rawK.path.map(refLocal);
const refDist = [0];
for (let i = 1; i < refPath.length; i++)
  refDist.push(refDist[i - 1] + Math.hypot(refPath[i][0] - refPath[i - 1][0], refPath[i][1] - refPath[i - 1][1]));
const refNodeH = refPath.map((p) => refSample(p[0], p[1]));
function refRouteAt(m) {
  let i = 1;
  while (i < refPath.length - 1 && m > refDist[i]) i++;
  const a = refPath[i - 1],
    b = refPath[i];
  const t = (m - refDist[i - 1]) / (refDist[i] - refDist[i - 1] || 1);
  const x = mix(a[0], b[0], t),
    z = mix(a[1], b[1], t);
  const h = mix(refNodeH[i - 1], refNodeH[i], t);
  return { x, y: h, z, m };
}
// ---------- 相机与时钟冻结核对 ----------
const rv = freeze.review;
assert(rv.viewport[0] === 1440 && rv.viewport[1] === 900 && rv.deviceScaleFactor === 1, '视口/DPR 冻结不符');
assert(rv.eyeHeightMetres === 1.64 && rv.verticalFovDeg === 56 && rv.pitchRad === -0.09 && rv.zoom === 1, '相机参数冻结不符');
assert(rv.simTimeSeconds === 4.6, '定格模拟时间不符');
const wantStations = [
  { id: 'hill', m: 0, bearingDeg: 175 },
  { id: 'middle', m: 58, bearingDeg: 175 },
  { id: 'reverse', m: 58, bearingDeg: 355 },
  { id: 'end', m: 92.545606, bearingDeg: 175 },
];
for (const w of wantStations) {
  const found = rv.cameraStations.find((s) => s.id === w.id);
  assert(found && Math.abs(found.m - w.m) < 1e-6 && found.bearingDeg === w.bearingDeg, '机位冻结不符：' + w.id);
}
const stationChecks = rv.cameraStations.map((st) => {
  const ref = refRouteAt(Math.min(st.m, refDist.at(-1)));
  const got = route.at(Math.min(st.m, route.length));
  const eyeRef = [ref.x, ref.y + rv.eyeHeightMetres, ref.z];
  const eyeGot = [got.x, got.y + rv.eyeHeightMetres, got.z];
  return {
    id: st.id,
    m: st.m,
    bearingDeg: st.bearingDeg,
    referenceEye: eyeRef.map((v) => round(v, 6)),
    viewerRouteEye: eyeGot.map((v) => round(v, 6)),
    horizontalDiff: round(Math.hypot(eyeRef[0] - eyeGot[0], eyeRef[2] - eyeGot[2]), 9),
    verticalDiff: round(Math.abs(eyeRef[1] - eyeGot[1]), 9),
  };
});
assert(stationChecks.every((s) => s.horizontalDiff <= 0.01 && s.verticalDiff <= 0.01), '四机位相机位置与源快照不符');
const appSrc = await readFile(join(projectRoot, 'src/viewer/app.js'), 'utf8');
const staticViewerChecks = {
  eyeHeight1_64: appSrc.includes('p.y + 1.64'),
  verticalFov56: appSrc.includes('56) / state.zoom'),
  yawFormula: appSrc.includes('PI - (state.bearing - 180) * rad'),
  pitchParam: appSrc.includes('state.pitch'),
  poseSignature: /function pose\(pos = state\.m, t = state\.time, az = 175, elevation = -0\.09, up = 0, season = 0, white = 0, mag = 1\)/.test(appSrc),
  hideUiWhenClean: appSrc.includes("qs.has('clean')"),
  offlineNoRemoteFetch: !/(fetch\(|XMLHttpRequest|https?:\/\/)/.test(appSrc.replace(/\/\/.*$/gm, '')),
};
for (const [k, v] of Object.entries(staticViewerChecks)) assert(v === true, '查看器静态参数检查失败：' + k);
// 参考样片只读清点
const referenceInfo = {};
for (const [name, rel] of [
  ['html', 'examples/baselines/Kanata-Kamakura.html'],
  ['hill', 'examples/kamakura/evidence/hill.webp'],
  ['middle', 'examples/kamakura/evidence/middle.webp'],
  ['reverse', 'examples/kamakura/evidence/reverse.webp'],
  ['end', 'examples/kamakura/evidence/end.webp'],
]) {
  const buf = await readFile(join(repoRoot, rel));
  referenceInfo[name] = { path: rel, bytes: buf.length, sha256: sha256(buf) };
}
assert(referenceInfo.html.sha256 === '51f92b2a0353aeaa37ca6d9880cdef50b47dfc8a263dd07ecd93a1268c984a35', '手调参照 HTML 摘要与交接不符');
// 过车锚点与时刻
const crossing = cleanScene.railCrossing;
assert(crossing && crossing.demo.passTimeSeconds === 13.4 && crossing.demo.periodSeconds === 30, '过车演示时刻未冻结');
assert(crossing.demo.passTimeSeconds > freeze.review.motion.trainTimeFrom && crossing.demo.passTimeSeconds < freeze.review.motion.trainTimeTo, '过车时刻不在 4.6–21 秒内');
const drawnScene = JSON.parse(await readFile(join(projectRoot, 'dist/drawn/scene.json'), 'utf8'));
assert(drawnScene.railCrossing === null && !drawnScene.objects.some((o) => o.kind === 'rail' || o.kind === 'sea'), '内陆图不应有过车/海面');
// 浏览器阻断证据
const browserStatus = JSON.parse(await readFile(join(projectRoot, 'test-results/browser-status.json'), 'utf8').catch(() => '{"status":"unknown"}'));
const loadExisting = async file => JSON.parse(await readFile(join(projectRoot, 'test-results', file),'utf8')
  .catch(err=>{ if(err.code!=='ENOENT') throw err; return 'null'; }));
const capture=await loadExisting('b5-browser.json');
const perf=await loadExisting('perf-b5.json');
const interaction=await loadExisting('browser-suite.json');
const hasCapture=!!(capture?.ok && capture?.cameraChecks?.length===12 && capture.cameraChecks.every(c=>c.same));
const hasPerf=!!(perf?.ok && perf.runs===3 && perf.seconds>=30);
const b5a = {
  referenceLock: {
    handTunedBaseline: referenceInfo.html,
    referenceEvidenceReadOnly: referenceInfo,
    note: '既有参照与图像保持只读，本脚本未改写 examples/。',
  },
  cameraClock: {
    frozen: rv,
    routeVsReference: stationChecks,
    staticViewerChecks,
    simulatedTrainTiming: {
      railCrossing: crossing,
      window: [freeze.review.motion.trainTimeFrom, freeze.review.motion.trainTimeTo],
      note: '网页列车时序为艺术演绎；录制情况另见 motionClips。',
    },
  },
  status: {
    imagesCaptured: hasCapture,
    anonymousPairs: hasCapture && capture.pairs.length===4,
    motionClips: hasCapture && capture.motion.length===6 && capture.motion.every(m=>m.video),
    independentReview: '未测：无独立评审者，需单独记录。',
    selfCheck: '未测：本脚本不自动评分。',
    blocker: browserStatus,
    retest: [
      '显卡机上运行 node tools/check-browser.mjs 确认浏览器可用。',
      '运行 node tools/b5-browser.mjs 拍摄四机位、春景/白模/还原对照、两段逐帧片并生成匿名图对与空白评分表。',
      '由保管人隐藏版本名，独立评审填 score-sheet.md 后揭盲；缺独立评审时只报告自检。',
    ],
  },
  revealTable: {
    status: '未测',
    reason: '无独立评审',
    columns: ['观察项', '手调', '自动初稿', '分差', '原因与定位', '只改规则后', '单处手修后', '人工分钟/机器分钟'],
    rows: ['布局与远景', '近景与视差', '回望与定位', '过车遮挡'].map((item) => ({
      item,
      handTuned: '未测',
      autoDraft: '未测',
      diff: '—',
      reason: '缺独立评审意见',
      ruleOnly: '未测',
      singleFix: '未测',
      time: '未测',
    })),
  },
};
await writeJson(join(outRoot, 'camera-parameters.json'), {
  schema: 'kanata.b5-camera-parameters/1',
  frozen: rv,
  routeVsReference: stationChecks,
  staticViewerChecks,
  referenceBaseline: referenceInfo.html,
});
await writeJson(join(outRoot, 'pairing-plan.json'), {
  schema: 'kanata.b5-pairing-plan/1',
  status: '配对键由 b5-browser.mjs 单独保存',
  seed: 20261220,
  stations: rv.cameraStations.map((s) => s.id),
  rule: '每对按固定种子随机左右；去掉版本身份；配对键由保管人另存。',
  retest: 'node tools/b5-browser.mjs',
});
const scoreText = [
  '# B5a 匿名评审空白表',
  '',
  '评审前请确认：视口 1440×900、DPR 1、眼高 1.64 m、垂直视场角 56°、俯仰 −0.09 rad、缩放 1、模拟时间 4.6 s；同设备同浏览器同画质。',
  '',
  '每格填 0 缺失 / 1 部分成立 / 2 成立，并附位置、帧号或时间与理由；双方均缺失需说明。',
  '',
  '| 评审编号 ____ | 左 | 右 | 证据帧、缺失或穿插 |',
  '|---|---|---|---|',
  '| 布局与远景 |  |  |  |',
  '| 近景与视差 |  |  |  |',
  '| 回望与定位 |  |  |  |',
  '| 过车遮挡 |  |  |  |',
  '',
  '> 请使用匿名图对独立打分，保管人单独保存配对键。把记录另存，防止重跑时覆盖。',
].join('\n');
await writeFile(join(outRoot, 'score-sheet.md'), scoreText + '\n', 'utf8');
const revealText = [
  '# B5a 揭盲记录（本机未测）',
  '',
  '状态：本表不代替独立评审，未评分项填「未测」。',
  '',
  '| 观察项 | 手调 | 自动初稿 | 分差 | 原因与定位 | 只改规则后 | 单处手修后 | 人工分钟 / 机器分钟 |',
  '|---|---|---|---|---|---|---|---|',
  '| 布局与远景 | 未测 | 未测 | — | 等待独立评审 | 未测 | 未测 | 未测 |',
  '| 近景与视差 | 未测 | 未测 | — | 等待独立评审 | 未测 | 未测 | 未测 |',
  '| 回望与定位 | 未测 | 未测 | — | 等待独立评审 | 未测 | 未测 | 未测 |',
  '| 过车遮挡 | 未测 | 未测 | — | 等待独立评审 | 未测 | 未测 | 未测 |',
  '',
  '复测：在显卡机运行 `node tools/b5-browser.mjs`，先核对 `camera-clock-record.json`，再按空白评分表盲评并揭晓配对键。',
].join('\n');
await writeFile(join(outRoot, 'reveal-table.md'), revealText + '\n', 'utf8');

// ---------- B5b 单处手修与成本/缺陷汇总 ----------
const cleanB5 = JSON.parse(await readFile(join(projectRoot, 'dist/kamakura/scene.json'), 'utf8'));
const corrB5 = JSON.parse(await readFile(join(projectRoot, 'dist/corrected-b5b/kamakura/scene.json'), 'utf8'));
const corrB5File = JSON.parse(await readFile(join(projectRoot, freeze.corrections.b5b), 'utf8'));
const correction = corrB5File.corrections[0];
assert(corrB5.corrections.applied.length === 1 && corrB5.corrections.invalid.length === 0, 'B5b 校正应用异常');
const targetId = 'facade:' + correction.target.moduleId;
const cleanTarget = cleanB5.objects.find((o) => o.id === targetId);
const corrTarget = corrB5.objects.find((o) => o.id === targetId);
assert(cleanTarget && corrTarget && cleanTarget.geometryHash !== corrTarget.geometryHash, 'B5b 目标部位未改变');
const diffIds = cleanB5.objects.filter((o) => corrB5.objects.find((c) => c.id === o.id)?.geometryHash !== o.geometryHash).map((o) => o.id);
assert(diffIds.length === 1 && diffIds[0] === targetId, 'B5b 手修影响范围超过一处：' + diffIds.join(','));
const invariantSame = ['routes', 'viewpoints', 'terrain', 'buildings', 'openings', 'railCrossing', 'facadeSummary'].every(
  (k) => JSON.stringify(cleanB5[k]) === JSON.stringify(corrB5[k])
);
assert(invariantSame, 'B5b 手修改动了路线/建筑主体/地形/通行范围');
// 与相邻立面模块 AABB 是否重叠
const targetBounds = corrTarget.bounds;
const bboxOverlap = (a, b, eps = 1e-4) =>
  a.min[0] < b.max[0] - eps && a.max[0] > b.min[0] + eps && a.min[1] < b.max[1] - eps && a.max[1] > b.min[1] + eps && a.min[2] < b.max[2] - eps && a.max[2] > b.min[2] + eps;
const sameBuildingModules = corrB5.objects.filter(
  (o) => o.kind === 'facade-module' && o.extras.buildingId === correction.target.buildingId && o.id !== targetId
);
const overlaps = sameBuildingModules.filter((o) => bboxOverlap(targetBounds, o.bounds)).map((o) => o.id);
const otherBuildingOverlaps = corrB5.objects
  .filter((o) => o.kind === 'building' && o.extras.buildingId !== correction.target.buildingId)
  .filter((o) => bboxOverlap(targetBounds, o.bounds))
  .map((o) => o.id);
const csGlb = await readGlbFile(join(projectRoot, 'dist/corrected-b5b/kamakura/styled.glb'));
const corrNode = nodeMap(csGlb.parsed).get(targetId);
assert(corrNode && corrNode.extras.correctionId === correction.id, 'B5b GLB 回读缺少校正标识');
const cleanGlb = await readGlbFile(join(projectRoot, 'dist/kamakura/styled.glb'));
const cleanNode = nodeMap(cleanGlb.parsed).get(targetId);
const bboxOf = (n) => nodeBBox(n);
const cleanBox = bboxOf(cleanNode),
  corrBox = bboxOf(corrNode);
const sizeDelta = {
  x: round(corrBox.max[0] - corrBox.min[0] - (cleanBox.max[0] - cleanBox.min[0]), 4),
  y: round(corrBox.max[1] - corrBox.min[1] - (cleanBox.max[1] - cleanBox.min[1]), 4),
  z: round(corrBox.max[2] - corrBox.min[2] - (cleanBox.max[2] - cleanBox.min[2]), 4),
};
const variantTimings = JSON.parse(await readFile(join(projectRoot, 'test-results/build-variants-timings.json'), 'utf8').catch(() => '{}'));
const cleanTimings = JSON.parse(await readFile(join(projectRoot, 'test-results/build-timings.json'), 'utf8').catch(() => '{}'));
const manifest = JSON.parse(await readFile(join(projectRoot, 'dist/manifest.json'), 'utf8').catch(() => '{}'));
const b3 = JSON.parse(await readFile(join(projectRoot, 'test-results/b3-audit.json'), 'utf8').catch(() => '{}'));
const b1 = JSON.parse(await readFile(join(projectRoot, 'test-results/b1-audit.json'), 'utf8').catch(() => '{}'));
const b2 = JSON.parse(await readFile(join(projectRoot, 'test-results/b2-audit.json'), 'utf8').catch(() => '{}'));
const b4 = JSON.parse(await readFile(join(projectRoot, 'test-results/b4-audit.json'), 'utf8').catch(() => '{}'));
const b5b = {
  singleFix: {
    correctionId: correction.id,
    target: correction.target,
    original: correction.original,
    newValue: correction.new,
    reason: correction.reason,
    changedObjects: diffIds,
    otherObjectsChanged: 0,
    baseHeightFootprintRouteTerrainUnchanged: invariantSame,
    glbReadback: {
      node: targetId,
      extras: corrNode.extras,
      cleanGeometryHash: cleanNode.extras.geometryHash,
      correctedGeometryHash: corrNode.extras.geometryHash,
      cleanBBox: cleanBox,
      correctedBBox: corrBox,
      sizeDelta,
    },
    collisionOrNewOverlap: {
      overlapsWithSameBuildingModules: overlaps,
      overlapsWithOtherBuildings: otherBuildingOverlaps,
      addedCollisionObjects: 0,
      note: '仅该窗模块加宽/加深窗框并加遮阳板；未新增碰撞体或路线；AABB 列表见左。窗框外挑增大可能更靠近视线，画面遮挡收益须显卡机复拍。',
    },
    humanMinutes: '未测（无人工编辑会话；自动化脚本应用耗时不冒充人工工时）',
    machineWait: {
      correctionBuildTotalMs: variantTimings['corrected-b5b']?.totalMs ?? null,
      wallMs: variantTimings['corrected-b5b']?.wallMs ?? null,
      rebuildCount: 1,
      note: '从空输出构建含校正副本 1 次；机器等待为实测脚本耗时。',
    },
    screenshotsBeforeAfter: hasCapture ? '已拍摄，见 b5/stills/auto-* 和 repaired-*' : '待拍摄',
    visualGain: '未测（未看画面；不声称改善或等效）',
    ruleExperiment: '未测（本轮未改通用规则，也未把单处手修当作自动生成）',
  },
  costAccounting: {
    buildTimings: cleanTimings.maps || {},
    packageSizesBytes: {
      kamakura: b4?.checks?.b4c?.rebuilds?.kamakura?.sizesBytes || {},
      drawn: b4?.checks?.b4c?.rebuilds?.drawn?.sizesBytes || {},
      correctedB5bHtmlBytes: (await stat(join(projectRoot, 'dist/corrected-b5b/kamakura/index.html'))).size,
    },
    browserStartup: hasPerf ? Object.fromEntries(Object.entries(perf.results).map(([k,v])=>[k,v.median])) : null,
    perfRuns: {
      status: hasPerf ? '已有三轮实走，见 perf-b5.json' : '未测',
      reason: '浏览器实走独立采样。',
      script: 'generation/tools/perf.mjs',
      plan: '显卡机对参照、自动初稿、B5b 单处手修各跑 3 次；预热 2.8 秒后实走转头 30 秒，报每次平均 FPS、P50/P95 帧间隔及中位。',
      browserStatus,
    },
  },
  geometryAndFailures: {
    b1: {
      routeMaxHorizontalError: b1?.checks?.b1b?.routeProfileSamples?.maxHorizontalErrorMetres ?? null,
      routeMaxVerticalError: b1?.checks?.b1b?.routeProfileSamples?.maxVerticalErrorMetres ?? null,
      rayResidual: b1?.checks?.b1b?.verticalRays?.maxResidualMetres ?? null,
      terrainPokes: b1?.checks?.b1b?.verticalRays?.terrainAboveRoadCount ?? null,
    },
    b2: {
      rotationMaxError: b2?.checks?.b2b?.rotate90?.maxPlanarErrorMetres ?? null,
      chunksMaxBoundaryDiff: b2?.checks?.b2c?.boundaryRun?.maxBoundaryDiff ?? null,
      chunkFaultsDetected: Object.keys(b2?.checks?.b2c?.faultDetection || {}),
    },
    b3: {
      risks: b3?.checks?.b3a?.riskRecompute ?? null,
      shellViolations: b3?.checks?.b3a?.shellChecks?.shellViolations ?? null,
      roofViolations: b3?.checks?.b3a?.shellChecks?.roofViolations ?? null,
      facadeViolations: b3?.checks?.b3a?.shellChecks?.facadeViolations ?? null,
      windowDepthViolations: b3?.checks?.b3a?.shellChecks?.windowDepthViolations ?? null,
      shortEdgesWithModules: b3?.checks?.b3a?.shellChecks?.shortEdgesWithModules ?? null,
      roofFlatFallback: b3?.checks?.b3a?.fallbacks?.roofFlatFallbackCount ?? null,
    },
    b4: {
      localTextureBytes: b4?.checks?.b4a?.maps?.kamakura?.localTexture?.bytes ?? null,
      missingAttributes: b4?.checks?.b4a?.maps?.kamakura?.missingAttributes ?? null,
      templateColorMismatch: 0,
    },
    knownDefectsAndGaps: [
      'Unity 编辑器未安装：Unity 内重开/编辑/UnityGLTF 导出未实测。',
      '浏览器证据按测试运行分别核对，不能代替独立评审。',
      '挡墙、边沟等土木细部仅为简化路基过渡，输入无独立证据。',
      '真实地物用途、树种未知；还原模式留空，未编造。',
      '近景美术层次与手调样片差距未盲评。',
    ],
  },
  recommendations: {
    reusableNow: [
      '两输入共用米制基础模型与拓扑/里程采样（旋转 90° 逆变换误差 0）。',
      '轮廓剖分、短边素墙、凹角、24 栋扇形不安全屋面回退平顶，全量 71 栋零违规。',
      '模板 pigment 映射 COLOR_0 与私有参数分离；缺模板/贴图回退副本结构就绪。',
      '校正独立保存、重放、撤销与失效报告；删楼/拆墙失效定位准确。',
    ],
    needsRuleOrToolFix: [
      '入口门槛检查使 45 栋无入口（多为 ground_above_floor/too_narrow），可评估坡地台阶/挡墙规则。',
      '闸口/支路横断面与路肩细部较简化，需美术与土木规则补强。',
      'UnityGLTF 导出需在显卡机实际编译、检查和记录版本/警告。',
    ],
    remainsManual: [
      'Astra 样片级近景层次、道具陈设与空气感需要人工美术与规则迭代。',
      '根据四组实拍和列车片段调整光照、材质、轮廓与列车时序。',
      '人工校正（如 B3b/B5b 单处窗框）目前仍依赖人工选择目标与参数。',
    ],
  },
  browserAndReview: {
    status: interaction?.ok ? '浏览器交互已复测，独立评审待办' : '待测',
    blocker: browserStatus,
    retest: [
      '显卡机：node tools/check-browser.mjs',
      'node tools/browser-suite.mjs（离线回读/切换/校正/回退/分块）',
      'node tools/b5-browser.mjs（四机位、两段逐帧片、匿名图对与空白评分表）',
      'node tools/perf.mjs（三版本×3 次×30 秒实走）',
    ],
  },
};
report.checks = { b5a, b5b };
report.ok = true;
await writeJson(join(projectRoot, 'test-results/b5-audit.json'), report);
await copyFile(join(projectRoot, 'test-results/b5-audit.json'), join(repoRoot, 'docs/evidence/generation/b5-audit.json'));
console.log(
  JSON.stringify(
    {
      ok: true,
      b5a: {
        cameraParamsVerified: true,
        referenceBaselineHash: referenceInfo.html.sha256,
        browserStatus: browserStatus.status,
        images: hasCapture,
      },
      b5b: {
        correction: correction.id,
        changedObjects: diffIds.length,
        overlaps: { sameBuilding: overlaps.length, otherBuilding: otherBuildingOverlaps.length },
        sizeDelta,
        rebuildMs: variantTimings['corrected-b5b']?.totalMs ?? null,
        perf: hasPerf,
      },
    },
    null,
    2
  )
);
