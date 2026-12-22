// 制作流水线编排：读取输入、生成基础几何、套模板导出 GLB/场景说明、生成查看器、分块与冻结记录。
import { readFile, writeFile, mkdir, rm, cp, lstat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { projectRoot, repoRoot } from './deps.mjs';
import { readJson, writeJson, hashFile, sha256, sha256Text, round } from './util.mjs';
import { readKamakura } from './read-kamakura.mjs';
import { readTiled } from './read-tiled.mjs';
import { buildGeometryModel, partitionObjectsForChunks, chunkScene } from './build-scene.mjs';
import { buildDressingPlans } from './dressing.mjs';
import { writeGlbAndScene } from './export.mjs';
import { writeViewerHtml } from './viewer-build.mjs';
import { nearestOnPolyline } from './geom.mjs';

export const GENERATOR_NAME = 'kanata-generation';
export const GENERATOR_VERSION = '1.0.0';

export async function loadConfigs() {
  const inputs = await readJson(join(projectRoot, 'config/inputs.json'));
  const freeze = await readJson(join(projectRoot, 'config/freeze.json'));
  const templatePath = join(projectRoot, freeze.templates.style);
  const rulesPath = join(projectRoot, freeze.templates.dressingRules);
  const template = await readJson(templatePath);
  const rules = await readJson(rulesPath);
  const designs = {};
  for (const mapId of ['kamakura', 'drawn']) {
    const p = join(projectRoot, freeze.design[mapId]);
    designs[mapId] = await readJson(p);
    designs[mapId]._path = freeze.design[mapId];
  }
  return {
    inputs,
    freeze,
    template,
    rules,
    designs,
    hashes: {
      styleTemplate: { path: freeze.templates.style, sha256: await hashFile(templatePath) },
      dressingRules: { path: freeze.templates.dressingRules, sha256: await hashFile(rulesPath) },
      packageLock: { path: 'package-lock.json', sha256: await hashFile(join(projectRoot, 'package-lock.json')) },
    },
  };
}

export function assertSafeOutput(path) {
  const resolved = resolve(path);
  const roots = [join(projectRoot, 'dist'), join(projectRoot, 'test-results'), join(projectRoot, '.scratch')].map((p) =>
    resolve(p)
  );
  if (!roots.some((r) => resolved === r || resolved.startsWith(r + sep))) {
    throw new Error('拒绝写入未授权输出目录：' + resolved);
  }
  return resolved;
}

export async function cleanOutput(path) {
  const resolved = assertSafeOutput(path);
  // Reject an output root and paths redirected through links or Windows junctions.
  const parts = resolved.slice(resolve(projectRoot).length+1).split(sep);
  if (parts.length < 2) throw new Error('只允许重建指定子目录');
  let current=resolve(projectRoot);
  for (const part of parts) {
    current=join(current,part);
    const st=await lstat(current).catch(err=>{if(err.code!=='ENOENT')throw err; return null;});
    if(st?.isSymbolicLink()) throw new Error('不能沿目录链接清理输出 '+current);
  }
  await rm(resolved, { recursive: true, force: true });
  await mkdir(resolved, { recursive: true });
}

function defaultInitialView(model) {
  if (model.mapId === 'drawn') {
    const v = model.viewpoints?.[0];
    return { m: v?.m ?? 0, bearing: v?.bearingDeg ?? 0, pitch: -0.09 };
  }
  return { m: Math.min(58, model.routes?.[0]?.route?.length || 0), bearing: 175, pitch: -0.09 };
}

export async function buildMapArtifacts({
  mapId,
  outDir,
  configs,
  corrections = [],
  masterSeed = null,
  verifyHashes = true,
  files = null,
  allowErrors = false,
  allowUnscaled = false,
  writeBase = true,
  writeStyled = true,
  writeViewer = true,
  initialView = null,
  omitTemplateInViewer = false,
  omitTexture = false,
  modelOverride = null,
  viewerFileName = 'index.html',
  extraScene = {},
  timings = null,
  syncUnity = false,
}) {
  const t0 = performance.now();
  const { inputs, freeze, template, rules, hashes } = configs;
  const seed = masterSeed ?? freeze.masterSeed;
  const design = configs.designs[mapId];
  let model = modelOverride;
  if (!model) {
    const readStart = performance.now();
    model =
      mapId === 'kamakura'
        ? await readKamakura({ repoRoot, inputsConfig: inputs, verifyHashes, files })
        : await readTiled({ repoRoot, inputsConfig: inputs, verifyHashes, filePath: files?.map || null });
    if (timings) timings.readMs = round(performance.now() - readStart, 2);
  }
  const errors = (model.diagnostics || []).filter((d) => d.severity === 'error');
  const blocking = errors.filter((d) => !(allowUnscaled && d.code === 'missing_scale'));
  if (blocking.length && !allowErrors) {
    const err = new Error(`输入校验失败（${mapId}）：` + blocking.map((e) => e.code + ':' + (e.message || '')).join('; '));
    err.diagnostics = model.diagnostics;
    throw err;
  }
  if (!allowUnscaled && !model.calibrated) {
    const err = new Error('输出未校准；拒绝生成正式米制产物');
    err.diagnostics = model.diagnostics;
    throw err;
  }
  if (!model.routes?.[0]?.route?.walkable && !allowErrors && !(allowUnscaled && !model.calibrated)) {
    const err = new Error('路线断开或不可走；拒绝假装连续路线');
    err.diagnostics = model.diagnostics;
    throw err;
  }
  const geomStart = performance.now();
  const geometry = buildGeometryModel(model, { masterSeed: seed, corrections });
  if (timings) timings.geometryMs = round(performance.now() - geomStart, 2);
  const dressingStart = performance.now();
  const dressingPlans = buildDressingPlans({ model, rules, design, seed });
  if (timings) timings.dressingMs = round(performance.now() - dressingStart, 2);
  const sceneBase = geometry.sceneBase;
  sceneBase.viewer.initialView = initialView || defaultInitialView(model);
  sceneBase.freeze = {
    roundId: freeze.roundId,
    generator: `${GENERATOR_NAME}/${GENERATOR_VERSION}`,
    masterSeed: seed,
    styleTemplate: hashes.styleTemplate,
    dressingRules: hashes.dressingRules,
    packageLock: hashes.packageLock,
    review: freeze.review,
    tolerances: freeze.tolerances,
  };
  Object.assign(sceneBase, extraScene);

  const exportStart = performance.now();
  const outputs = await writeGlbAndScene({
    outDir,
    mapId,
    geometry,
    sceneBase,
    template,
    styleTemplateMeta: hashes.styleTemplate,
    masterSeed: seed,
    dressingPlans,
    constraints: { texture: !omitTexture },
    writeBase,
    writeStyled,
    extraScene,
  });
  if (timings) timings.exportMs = round(performance.now() - exportStart, 2);
  let viewer = null;
  if (writeViewer && outputs.styledGlb) {
    const vStart = performance.now();
    const glbBase64 = (await readFile(outputs.styledGlb.path)).toString('base64');
    viewer = await writeViewerHtml(outDir, viewerFileName, {
      scene: outputs.sceneObject,
      template: omitTemplateInViewer ? null : template,
      glbBase64,
      dressingPlans,
      design,
      rules,
    });
    if (timings) timings.viewerMs = round(performance.now() - vStart, 2);
  }
  if (timings) timings.totalMs = round(performance.now() - t0, 2);
  return { model, geometry, sceneBase, outputs, viewer, dressingPlans, diagnostics: model.diagnostics };
}

export async function buildSampleArtifacts({ full, configs, outDir, targetId, timings = null }) {
  const { template, rules, designs, freeze, hashes } = configs;
  const seed = freeze.masterSeed;
  const target = full.model.buildings.find((b) => b.id === targetId);
  if (!target) throw new Error('样楼目标不存在：' + targetId);
  const keepIds = new Set(
    full.geometry.objects
      .filter((o) => o.kind === 'marker' || o.extras.buildingId === targetId || o._ownerBuildingId === targetId)
      .map((o) => o.id)
  );
  const objects = full.geometry.objects.filter((o) => keepIds.has(o.id));
  const cloned = JSON.parse(JSON.stringify(full.sceneBase));
  cloned.mapId = 'kamakura-sample';
  cloned.title = '镰仓日坂 · 样楼 ' + targetId;
  cloned.objects = cloned.objects.filter((o) => keepIds.has(o.id));
  cloned.buildings = cloned.buildings.filter((b) => b.id === targetId);
  cloned.buildingAnalysis = cloned.buildingAnalysis.filter((b) => b.buildingId === targetId);
  cloned.buildingRisks = { ...cloned.buildingRisks, note: '样楼输出仅保留目标建筑与方向标记；全量统计见 dist/kamakura。' };
  cloned.layers = {
    ...cloned.layers,
    geometryObjects: objects.reduce((acc, o) => {
      acc[o.layer] = (acc[o.layer] || 0) + 1;
      return acc;
    }, {}),
  };
  // 样楼查看器初始机位：从最近路线位置看向目标建筑。
  const route = full.model.routes[0].route;
  const xs = target.footprint.map((p) => p[0]);
  const zs = target.footprint.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2;
  const cz = (Math.min(...zs) + Math.max(...zs)) / 2;
  let bestM = 0,
    bestD = Infinity;
  for (let m = 0; m <= route.length; m += 0.5) {
    const p = route.at(m);
    const d = Math.hypot(p.x - cx, p.z - cz);
    if (d < bestD) {
      bestD = d;
      bestM = m;
    }
  }
  const rp = route.at(bestM);
  const bearing = ((Math.atan2(cx - rp.x, -(cz - rp.z)) * 180) / Math.PI + 360) % 360;
  cloned.viewer.initialView = { m: bestM, bearing, pitch: -0.03 };
  cloned.freeze = { ...full.sceneBase.freeze, note: '样楼输出，用于 B1a 最短链路验证' };
  // 直接导出样楼，避免重跑全量几何。
  const geom = { ...full.geometry, objects };
  const outputs = await writeGlbAndScene({
    outDir,
    mapId: 'kamakura-sample',
    geometry: geom,
    sceneBase: cloned,
    template,
    styleTemplateMeta: hashes.styleTemplate,
    masterSeed: seed,
    dressingPlans: full.dressingPlans,
    writeBase: true,
    writeStyled: true,
  });
  const glbBase64 = (await readFile(outputs.styledGlb.path)).toString('base64');
  const viewer = await writeViewerHtml(outDir, 'index.html', {
    scene: outputs.sceneObject,
    template,
    glbBase64,
    dressingPlans: full.dressingPlans,
    design: designs.kamakura,
    rules,
  });
  return { objects, outputs, viewer, target, initialView: cloned.viewer.initialView };
}

export async function buildChunkArtifacts({
  model,
  configs,
  outDir,
  boundaryX,
  fault = null,
  masterSeed = null,
  writeViewer = true,
  timings = null,
}) {
  const { template, rules, designs, freeze, hashes } = configs;
  const seed = masterSeed ?? freeze.masterSeed;
  const design = designs[model.mapId] || designs.drawn;
  const geometry = buildGeometryModel(model, { masterSeed: seed });
  const dressingPlans = buildDressingPlans({ model, rules, design, seed });
  const sceneBase = geometry.sceneBase;
  sceneBase.viewer.initialView = defaultInitialView(model);
  sceneBase.freeze = {
    roundId: freeze.roundId,
    generator: `${GENERATOR_NAME}/${GENERATOR_VERSION}`,
    masterSeed: seed,
    styleTemplate: hashes.styleTemplate,
    dressingRules: hashes.dressingRules,
    packageLock: hashes.packageLock,
    review: freeze.review,
    tolerances: freeze.tolerances,
  };
  sceneBase.viewer.chunkMode = { boundaryX, note: '两块同时预载验证接缝；非整城流送' };
  const sides = partitionObjectsForChunks(geometry.objects, boundaryX, fault);
  const sideMeta = {};
  const sideScenes = {};
  for (const side of ['left', 'right']) {
    const other = side === 'left' ? 'right' : 'left';
    const sc = chunkScene(sceneBase, sides[side], side, boundaryX, other, { fault });
    sideScenes[side] = sc;
    const sideDir = join(outDir, `chunk-${side}`);
    const geom = { ...geometry, objects: sides[side] };
    const outputs = await writeGlbAndScene({
      outDir: sideDir,
      mapId: 'drawn',
      geometry: geom,
      sceneBase: sc,
      template,
      styleTemplateMeta: hashes.styleTemplate,
      masterSeed: seed,
      dressingPlans,
      writeBase: false,
      writeStyled: true,
      constraints: { texture: true },
    });
    sideMeta[side] = {
      dir: sideDir,
      outputs,
      ownedBuildingIds: sc.chunkMeta.ownedBuildingIds,
      ownedFacadeIds: sc.chunkMeta.ownedFacadeIds,
      clippedObjectIds: sc.chunkMeta.clippedObjectIds,
      objectCount: sides[side].length,
      triangles: sides[side].reduce((s, o) => s + o.triangles, 0),
    };
  }
  let viewer = null;
  if (writeViewer) {
    const chunks = [];
    for (const side of ['left', 'right']) {
      chunks.push({
        id: side,
        side,
        glbBase64: (await readFile(sideMeta[side].outputs.styledGlb.path)).toString('base64'),
      });
    }
    const combinedScene = JSON.parse(JSON.stringify(sceneBase));
    combinedScene.viewer.chunkMode = {
      boundaryX,
      note: '两块同时预载验证接缝；非整城流送',
      chunks: {
        left: {
          ownedBuildingIds: sideMeta.left.ownedBuildingIds,
          clippedObjectIds: sideMeta.left.clippedObjectIds,
        },
        right: {
          ownedBuildingIds: sideMeta.right.ownedBuildingIds,
          clippedObjectIds: sideMeta.right.clippedObjectIds,
        },
      },
    };
    viewer = await writeViewerHtml(outDir, 'index.html', {
      scene: combinedScene,
      template,
      chunks,
      dressingPlans,
      design,
      rules,
    });
  }
  // 汇总边界与归属清单。
  const summary = {
    schema: 'kanata.chunk-summary/1',
    mapId: 'drawn',
    boundary: { axis: 'x', value: boundaryX },
    fault: fault || null,
    sharedOrigin: model.coordinateSystem.origin,
    inputSha256: model.inputs[0].sha256,
    chunks: {
      left: {
        ownedBuildingIds: sideMeta.left.ownedBuildingIds,
        ownedFacadeCount: sideMeta.left.ownedFacadeIds.length,
        clippedObjectIds: sideMeta.left.clippedObjectIds,
        objectCount: sideMeta.left.objectCount,
        triangles: sideMeta.left.triangles,
        glbBytes: sideMeta.left.outputs.styledGlb.bytes,
        glbSha256: sideMeta.left.outputs.styledGlb.sha256,
      },
      right: {
        ownedBuildingIds: sideMeta.right.ownedBuildingIds,
        ownedFacadeCount: sideMeta.right.ownedFacadeIds.length,
        clippedObjectIds: sideMeta.right.clippedObjectIds,
        objectCount: sideMeta.right.objectCount,
        triangles: sideMeta.right.triangles,
        glbBytes: sideMeta.right.outputs.styledGlb.bytes,
        glbSha256: sideMeta.right.outputs.styledGlb.sha256,
      },
    },
    model,
    geometry,
    sides,
    sideMeta,
    sideScenes,
    viewer,
    dressingPlans,
    sceneBase,
  };
  if (writeViewer) {
    await writeJson(join(outDir, 'chunk-summary.json'), {
      ...summary,
      model: undefined,
      geometry: undefined,
      sides: undefined,
      sideMeta: undefined,
      sideScenes: undefined,
      dressingPlans: undefined,
      sceneBase: undefined,
    }, true);
  }
  return summary;
}

export async function syncUnityInputs(configs) {
  const dir = join(projectRoot, 'unity/KanataGenerator/Assets/StreamingAssets/inputs');
  await mkdir(join(dir, 'kamakura'), { recursive: true });
  const manifest = {
    schema: 'kanata.unity-input-manifest/1',
    note: '由 generation 同步的只读输入副本；Unity 工程从 StreamingAssets/inputs 读取。原始文件及哈希记录在 config/inputs.json。',
    files: {},
  };
  for (const [key, spec] of Object.entries(configs.inputs.kamakura.files)) {
    if (key === 'earth-reference') continue;
    const src = resolve(repoRoot, spec.path);
    const dst = join(dir, 'kamakura', key + '.json');
    const buf = await readFile(src);
    const h = sha256(buf);
    if (h !== spec.sha256) throw new Error('同步 Unity 输入时摘要不符：' + spec.path);
    await writeFile(dst, buf);
    manifest.files['kamakura/' + key + '.json'] = {
      sha256: h,
      bytes: buf.length,
      source: spec.path,
      license: spec.license,
      attribution: spec.attribution,
      role: spec.role,
    };
  }
  for (const key of ['map', 'notes']) {
    const spec = configs.inputs.drawn.files[key];
    const src = resolve(repoRoot, spec.path);
    const buf = await readFile(src);
    const h = sha256(buf);
    if (h !== spec.sha256) throw new Error('同步 Unity 输入时摘要不符：' + spec.path);
    const dst = join(dir, key === 'map' ? 'drawn-map.json' : 'drawn-map.notes.json');
    await writeFile(dst, buf);
    manifest.files[key === 'map' ? 'drawn-map.json' : 'drawn-map.notes.json'] = {
      sha256: h,
      bytes: buf.length,
      source: spec.path,
      license: spec.license,
      attribution: spec.attribution,
      role: spec.role,
    };
  }
  // 同步配置、风格模板、布景规则、设计文件与校正记录，供 Unity 编辑器离线读取。
  const extraFiles = [
    ['config/freeze.json', 'config/freeze.json'],
    ['config/inputs.json', 'config/inputs.json'],
    ['templates/style/toon.json', 'config/toon.json'],
    ['templates/dressing/rules.json', 'config/rules.json'],
    ['design/kamakura.free.json', 'config/design/kamakura.free.json'],
    ['design/drawn.free.json', 'config/design/drawn.free.json'],
    ['corrections/kamakura.b3b.json', 'config/corrections/kamakura.b3b.json'],
    ['corrections/kamakura.b5b.json', 'config/corrections/kamakura.b5b.json'],
  ];
  for (const [srcRel, dstRel] of extraFiles) {
    const src = join(projectRoot, srcRel);
    const buf = await readFile(src);
    const dst = join(dir, dstRel);
    await mkdir(join(dst, '..'), { recursive: true });
    await writeFile(dst, buf);
    manifest.files[dstRel] = {
      sha256: sha256(buf),
      bytes: buf.length,
      source: 'generation/' + srcRel,
      role: 'Unity 离线配置/模板/校正副本',
    };
  }
  await writeJson(join(dir, 'input-manifest.json'), manifest, true);
  return { dir, manifest };
}

export function computeDependencyVersions() {
  const deps = join(repoRoot, 'examples/sakura/node_modules');
  return {
    node: process.version,
    platform: process.platform,
    arch: process.arch,
    three: '0.180.0',
    esbuild: '0.28.2',
    playwrightCore: '1.66.1',
    sharp: '0.35.6',
    ffmpegInstaller: '1.1.0',
  };
}
