// 写出标准材质 GLB、独立场景说明与校验摘要；分离白模基色与风格模板。
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { writeGlb } from './glb.mjs';
import { applyPalette, materialDefinitions } from './materials.mjs';
import { makeGrainPng } from './png.mjs';
import { hashFile, sha256, sha256Text } from './util.mjs';

export const GRAIN_PNG = makeGrainPng(64, 20261220);

export function compactExtras(o) {
  const e = o.extras || {};
  const out = {
    id: o.id || e.id,
    kind: e.kind ?? o.kind,
    layer: e.layer ?? o.layer,
    geometryHash: o.geometryHash ?? e.geometryHash ?? null,
  };
  if (e.sourceId != null) out.sourceId = e.sourceId;
  if (e.ownerChunk) out.ownerChunk = e.ownerChunk;
  switch (out.kind) {
    case 'building':
      for (const k of [
        'buildingId',
        'source',
        'base',
        'height',
        'top',
        'eave',
        'roofType',
        'roofReason',
        'footprintArea',
        'usage',
        'centroid',
        'wallSegmentCount',
        'shortEdgeCount',
        'concave',
        'fanUnsafe',
        'roofTrianglesInside',
      ])
        if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'facade-module':
      for (const k of [
        'buildingId',
        'moduleId',
        'edgeId',
        'edgeIndex',
        'floor',
        'slot',
        'moduleKind',
        'baseKind',
        'source',
        'correctionId',
        'wallSegment',
      ])
        if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'terrain':
      for (const k of ['grid', 'source', 'missingCount', 'fill', 'rawDecimetresSha256', 'grading'])
        if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'road':
      for (const k of ['roadKind', 'widthMetres', 'lengthMetres']) if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'route':
      for (const k of ['routeId', 'lengthMetres', 'widthMetres', 'surfaceLiftMetres', 'walkable', 'calibrated'])
        if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'rail':
      for (const k of ['widthMetres', 'railGaugeMetres', 'elevationSource']) if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'sea':
      for (const k of ['derivedFromCoast', 'elevationMetres', 'elevationSource']) if (e[k] !== undefined) out[k] = e[k];
      break;
    case 'marker':
      for (const k of ['markerId', 'role', 'expectedPosition', 'toleranceMetres', 'source', 'note'])
        if (e[k] !== undefined) out[k] = e[k];
      break;
    default:
      for (const [k, v] of Object.entries(e)) {
        if (!(k in out) && typeof v !== 'object') out[k] = v;
      }
  }
  return out;
}

export async function writeGlbAndScene({
  outDir,
  mapId,
  geometry,
  sceneBase,
  template,
  styleTemplateMeta,
  masterSeed,
  dressingPlans = null,
  constraints = {},
  writeBase = true,
  writeStyled = true,
  extraScene = {},
}) {
  await mkdir(outDir, { recursive: true });
  const materials = materialDefinitions(template);
  const scene = JSON.parse(JSON.stringify(sceneBase));
  const outputs = {};
  if (writeBase) {
    applyPalette(geometry.objects, { paletteMode: 'base', template, seed: masterSeed });
    const baseGlb = writeGlb({
      mapId,
      generator: 'kanata-generation/1.0.0 node base-model exporter (independent validation artifact; NOT Unity)',
      extras: {
        mapId,
        exportVariant: 'base',
        masterSeed,
        note: 'Node 独立验证件（非 Unity 导出）。标准材质基础模型，不含风格模板配色。',
      },
      nodes: geometry.objects.map((o) => ({ name: o.id, extras: compactExtras(o), parts: o.parts })),
      materials,
      texturePng: constraints.texture === false ? null : GRAIN_PNG,
    });
    const p = join(outDir, 'base.glb');
    await writeFile(p, baseGlb);
    outputs.baseGlb = { path: p, bytes: baseGlb.length, sha256: sha256(baseGlb) };
  }
  let appearance = {};
  if (writeStyled) {
    const styledApplied = applyPalette(geometry.objects, { paletteMode: 'styled', template, seed: masterSeed });
    appearance = styledApplied.appearance;
    const styledGlb = writeGlb({
      mapId,
      generator: 'kanata-generation/1.0.0 node styled-standard-material exporter (independent validation artifact; NOT Unity)',
      extras: {
        mapId,
        exportVariant: 'styled',
        masterSeed,
        note: 'Node 独立验证件（非 Unity 导出）。同一几何套用风格模板 pigment 到 COLOR_0，标准 PBR 材质。',
        styleTemplate: styleTemplateMeta || template?.name || null,
      },
      nodes: geometry.objects.map((o) => ({ name: o.id, extras: compactExtras(o), parts: o.parts })),
      materials,
      texturePng: constraints.texture === false ? null : GRAIN_PNG,
    });
    const p = join(outDir, 'styled.glb');
    await writeFile(p, styledGlb);
    outputs.styledGlb = { path: p, bytes: styledGlb.length, sha256: sha256(styledGlb) };
  }
  scene.style = {
    templateName: template?.name || null,
    templateVersion: template?.version || null,
    templateHash: styleTemplateMeta?.sha256 || null,
    templatePath: styleTemplateMeta?.path || null,
    palette: template?.palette || null,
    variation: template?.variation || null,
    shading: template?.shading || null,
    ink: template?.ink || null,
    fog: template?.fog || null,
    materials: template?.materials || null,
    note: '私有描线/雾效/受光参数独立保存并绑定到网页；标准 GLB 只保留 pigment(COLOR_0)、法线、UV、透明度与内嵌本地贴图。',
  };
  scene.appearance = { paletteMode: 'styled', buildings: appearance, seed: masterSeed };
  scene.localTexture = constraints.texture === false ? null : {
    name: 'kanata_local_grain',
    bytes: GRAIN_PNG.length,
    sha256: sha256(GRAIN_PNG),
    source: 'project-original procedural 64x64 PNG',
  };
  if (dressingPlans) {
    scene.dressing = {
      designId: dressingPlans.designId,
      seed: dressingPlans.seed,
      note: '布景计划与几何/模板/校正分离；网页按模式与季节读取对应计划。',
      modes: {
        restoration: Object.fromEntries(
          Object.entries(dressingPlans.modes.restoration).map(([s, p]) => [
            s,
            { items: p.items.length, optionalItems: p.optionalItems.length, weather: p.weather },
          ])
        ),
        free: Object.fromEntries(
          Object.entries(dressingPlans.modes.free).map(([s, p]) => [
            s,
            { items: p.items.length, optionalItems: p.optionalItems.length, weather: p.weather },
          ])
        ),
      },
    };
  }
  scene.objects = (scene.objects || []).map((o) => ({
    ...o,
    extras: compactExtras({
      id: o.id,
      kind: o.kind,
      layer: o.layer,
      geometryHash: o.geometryHash,
      extras: o.extras || {},
    }),
  }));
  Object.assign(scene, extraScene);
  const sceneText = JSON.stringify(scene, null, 2) + '\n';
  const scenePath = join(outDir, 'scene.json');
  await writeFile(scenePath, sceneText, 'utf8');
  outputs.scene = { path: scenePath, bytes: Buffer.byteLength(sceneText), sha256: sha256Text(sceneText) };
  outputs.sceneObject = scene;
  return outputs;
}
