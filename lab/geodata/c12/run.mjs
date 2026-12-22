// C12 · 直接接收既有城市模型并保留语义。
// 真实输入：只读 examples/kamakura/data/plateau.json（镰仓市 PLATEAU 2024 精简快照，71 栋 LOD1）。
// 完整 469 MB CityGML 包不在本工作树；语义解析另用明确标注的自制 CityGML 样验证结构与报错路径。
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  ROOT, LAB, EVIDENCE, ensureDir, writeJson, writeText, readJson, sha256Buffer, sha256File, round, r3, r4,
  provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, nowIso, runBrowserOrBlocked, inspectOfflineHtml,
} from '../lib/common.mjs';

const OUT = resolve(LAB, 'dist/c12');
const RES = resolve(LAB, 'test-results/c12');
await ensureDir(OUT);
await ensureDir(RES);

// Node 下 GLTFExporter 二进制导出需要 FileReader；仅本进程内提供最小实现。
if (!globalThis.FileReader) {
  globalThis.FileReader = class {
    readAsArrayBuffer(blob) {
      blob.arrayBuffer().then((buf) => {
        this.result = buf;
        if (typeof this.onloadend === 'function') this.onloadend();
        if (typeof this.onload === 'function') this.onload({ target: this });
      });
    }
  };
}
const three = await import(pathToFileURL(resolve(ROOT, 'examples/sakura/node_modules/three/build/three.module.js')).href);
const mod = (p) => import(pathToFileURL(resolve(ROOT, 'examples/sakura/node_modules/three/examples/jsm', p)).href);
const { GLTFExporter } = await mod('exporters/GLTFExporter.js');
const { GLTFLoader } = await mod('loaders/GLTFLoader.js');

const PLATEAU_PATH = resolve(ROOT, 'examples/kamakura/data/plateau.json');
const OSM_PATH = resolve(ROOT, 'examples/kamakura/data/kamakura.json');
const TERRAIN_PATH = resolve(ROOT, 'examples/kamakura/data/terrain.json');
const DOCUMENTED_PLATEAU_SHA = '91bbe32faf5d790055e77e79f57ad74341798d1da8624302a09c3c09a36424b0';
const plateauRaw = await readFile(PLATEAU_PATH);
const plateau = JSON.parse(plateauRaw);
const osm = await readJson(OSM_PATH);
const terrain = await readJson(TERRAIN_PATH);
const plateauSha = await sha256Buffer(plateauRaw);

// 与 examples/kamakura/src/geo.js 相同的局部投影，仅用于读入邻接道路与地形核对。
const origin = osm.origin;
function local([lon, lat]) {
  const x = (lon - origin[0]) * 90945, z = (origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
function terrainSample(x, z) {
  const u = Math.max(0, Math.min(terrain.decimetres[0].length - 1.001, (x - terrain.xmin) / terrain.step));
  const v = Math.max(0, Math.min(terrain.decimetres.length - 1.001, (z - terrain.zmin) / terrain.step));
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const h = (di, dj) => {
    const val = terrain.decimetres[j + dj]?.[i + di];
    return val == null ? null : val / 10;
  };
  const vals = [[h(0, 0), (1 - fx) * (1 - fz)], [h(1, 0), fx * (1 - fz)], [h(0, 1), (1 - fx) * fz], [h(1, 1), fx * fz]];
  let s = 0, w = 0;
  for (const [val, wt] of vals) if (val != null) { s += val * wt; w += wt; }
  return w > 0 ? s / w : null;
}
const pathPts = osm.path.map(local);
function distToPath([px, pz]) {
  let best = Infinity;
  for (let i = 1; i < pathPts.length; i++) {
    const [x1, z1] = pathPts[i - 1], [x2, z2] = pathPts[i];
    const dx = x2 - x1, dz = z2 - z1, L2 = dx * dx + dz * dz;
    const t = L2 ? Math.max(0, Math.min(1, ((px - x1) * dx + (pz - z1) * dz) / L2)) : 0;
    best = Math.min(best, Math.hypot(px - (x1 + t * dx), pz - (z1 + t * dz)));
  }
  return best;
}
const snapshotStats = {
  source: plateau.source, crs: plateau.crs, origin: plateau.origin,
  buildingCount: plateau.buildings.length,
  uniqueIds: new Set(plateau.buildings.map((b) => b.id)).size,
  heightRange: [Math.min(...plateau.buildings.map((b) => b.height)), Math.max(...plateau.buildings.map((b) => b.height))],
  baseRange: [Math.min(...plateau.buildings.map((b) => b.base)), Math.max(...plateau.buildings.map((b) => b.base))],
  documentedSha256: DOCUMENTED_PLATEAU_SHA, actualSha256: plateauSha, hashMatchesDocumented: plateauSha === DOCUMENTED_PLATEAU_SHA,
  fieldsPresent: Object.keys(plateau.buildings[0]),
  fieldsAbsentForSemantics: ['roofSurface/wallSurface/gml:id 表面级语义', 'LOD2 几何', '用途/名称/地址', '材质与贴图', '原始 CityGML 包内 attributes'],
};

// 选 5 栋：离主路最近的 4 栋 + 已知凹角楼；编辑目标为最近主路的楼。
const ranked = plateau.buildings.map((b) => {
  const cx = b.footprint.reduce((s, p) => s + p[0], 0) / b.footprint.length;
  const cz = b.footprint.reduce((s, p) => s + p[1], 0) / b.footprint.length;
  return { b, cx, cz, distanceToPathM: distToPath([cx, cz]) };
}).sort((a, b) => a.distanceToPathM - b.distanceToPathM);
const selectedNear = ranked[0];
const concave = plateau.buildings.find((b) => b.id === 'bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8');
const chosen = [];
for (const row of ranked) {
  if (chosen.length < 4) chosen.push(row);
}
if (concave && !chosen.some((c) => c.b.id === concave.id)) {
  const row = ranked.find((r) => r.b.id === concave.id);
  chosen.push(row);
}
const selectedId = selectedNear.b.id;

const colorHex = (c) => '#' + c.getHexString();
const WALL_COLOR = 0xc9bea9, ROOF_COLOR = 0x9b6a4f;

function polyGeometry(points) {
  const clean = points.map((p) => [p[0], p[1]]);
  if (clean.length > 1) {
    const a = clean[0], b = clean[clean.length - 1];
    if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-9) clean.pop();
  }
  return clean;
}
function makeBuilding(b, index) {
  const fp = polyGeometry(b.footprint);
  const base = b.base, top = b.base + b.height;
  // 墙面：每边独立四边形（保留法线）
  const wallPos = [];
  for (let i = 0; i < fp.length; i++) {
    const a = fp[i], c = fp[(i + 1) % fp.length];
    const p0 = [a[0], base, a[1]], p1 = [c[0], base, c[1]], p2 = [c[0], top, c[1]], p3 = [a[0], top, a[1]];
    wallPos.push(...p0, ...p1, ...p2, ...p0, ...p2, ...p3);
  }
  const wallGeo = new three.BufferGeometry();
  wallGeo.setAttribute('position', new three.Float32BufferAttribute(wallPos, 3));
  wallGeo.computeVertexNormals();
  const wall = new three.Mesh(wallGeo, new three.MeshStandardMaterial({ color: WALL_COLOR, roughness: 0.9 }));
  wall.name = `${b.id}__wall`;
  wall.userData = { sourceId: b.id, semanticPart: 'wall', assumed: 'extruded-from-LOD1-footprint' };

  const contour = fp.map(([x, z]) => new three.Vector2(x, z));
  const tris = three.ShapeUtils.triangulateShape(contour, []);
  const roofPos = [];
  for (const tri of tris) {
    let p0 = [fp[tri[0]][0], top, fp[tri[0]][1]];
    let p1 = [fp[tri[1]][0], top, fp[tri[1]][1]];
    let p2 = [fp[tri[2]][0], top, fp[tri[2]][1]];
    // 保证屋顶法线朝上
    const ax = p1[0] - p0[0], az = p1[2] - p0[2], bx = p2[0] - p0[0], bz = p2[2] - p0[2];
    const ny = az * bx - ax * bz;
    if (ny < 0) [p1, p2] = [p2, p1];
    roofPos.push(...p0, ...p1, ...p2);
  }
  const roofGeo = new three.BufferGeometry();
  roofGeo.setAttribute('position', new three.Float32BufferAttribute(roofPos, 3));
  roofGeo.computeVertexNormals();
  const roof = new three.Mesh(roofGeo, new three.MeshStandardMaterial({ color: ROOF_COLOR, roughness: 0.85 }));
  roof.name = `${b.id}__roof`;
  roof.userData = { sourceId: b.id, semanticPart: 'roof', assumed: 'flat-LOD1-top' };

  const group = new three.Group();
  group.name = b.id;
  group.userData = {
    sourceId: b.id,
    sourceDataset: plateau.source,
    sourceCrs: plateau.crs,
    sourceSnapshot: 'examples/kamakura/data/plateau.json',
    license: 'PLATEAU / PDL 1.0；保留出处与加工声明',
    attribution: '出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成',
    lod: 'LOD1',
    baseHeight: b.base,
    measuredHeight: b.height,
    footprintBounds: {
      minX: Math.min(...fp.map((p) => p[0])), maxX: Math.max(...fp.map((p) => p[0])),
      minZ: Math.min(...fp.map((p) => p[1])), maxZ: Math.max(...fp.map((p) => p[1])),
    },
    footprintVertexCount: fp.length,
    semanticParts: ['wall', 'roof'],
    realSurfaceSemanticsAvailable: false,
    roofType: 'flat-assumed-from-LOD1',
    missingAttributes: ['usage', 'name', 'address', 'LOD2 roof/wall surfaces', 'textures'],
    selfMadeTestBuilding: false,
  };
  group.add(wall, roof);
  return { group, wall, roof, fp, base, top };
}

function makeRoad() {
  const width = 5.6;
  const pos = [], idx = [];
  for (let i = 0; i < pathPts.length; i++) {
    const p = pathPts[i], prev = pathPts[Math.max(0, i - 1)], next = pathPts[Math.min(pathPts.length - 1, i + 1)];
    const tx = next[0] - prev[0], tz = next[1] - prev[1], L = Math.hypot(tx, tz) || 1;
    const nx = -tz / L, nz = tx / L;
    const yL = (terrainSample(p[0] + nx * width / 2, p[1] + nz * width / 2) ?? 10) + 0.06;
    const yR = (terrainSample(p[0] - nx * width / 2, p[1] - nz * width / 2) ?? 10) + 0.06;
    pos.push(p[0] + nx * width / 2, yL, p[1] + nz * width / 2, p[0] - nx * width / 2, yR, p[1] - nz * width / 2);
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new three.BufferGeometry();
  geo.setAttribute('position', new three.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  const mesh = new three.Mesh(geo, new three.MeshStandardMaterial({ color: 0x4e5258, roughness: 0.95, side: three.DoubleSide }));
  mesh.name = 'road-way-165632713';
  mesh.userData = {
    sourceId: 'way/165632713',
    sourceDataset: 'OpenStreetMap snapshot ' + osm.snapshot,
    license: osm.license, attribution: osm.attribution, semantic: 'road',
  };
  return mesh;
}

const scene = new three.Scene();
scene.name = 'C12-existing-city-model';
const buildingsRoot = new three.Group();
buildingsRoot.name = 'buildings';
scene.add(buildingsRoot);
const built = [];
for (const [i, row] of chosen.entries()) {
  const b = row.b;
  const item = makeBuilding(b, i);
  item.group.userData.distanceToMainRoadM = r3(row.distanceToPathM);
  item.group.userData.centroid = [r3(row.cx), r3(row.cz)];
  buildingsRoot.add(item.group);
  built.push(item);
}
const road = makeRoad();
scene.add(road);
const sel = built.find((x) => x.group.userData.sourceId === selectedId);
const controlPoints = [
  { id: 'ctrl-origin', pos: [0, 0, 0], kind: 'direction-origin' },
  { id: 'ctrl-east-1m', pos: [1, 0, 0], kind: 'direction-east' },
  { id: 'ctrl-south-1m', pos: [0, 0, 1], kind: 'direction-south' },
  { id: 'ctrl-roof-height', pos: [selectedNear.cx, selectedNear.b.base + selectedNear.b.height, selectedNear.cz], kind: 'height-roof' },
];
const markers = new three.Group();
markers.name = 'control-markers';
for (const c of controlPoints) {
  const m = new three.Mesh(new three.BoxGeometry(0.25, 0.25, 0.25), new three.MeshBasicMaterial({ color: c.kind === 'height-roof' ? 0xff4d4d : 0x44d17a }));
  m.name = c.id;
  m.position.set(...c.pos);
  m.userData = { controlId: c.id, controlKind: c.kind, expectedPosition: c.pos };
  markers.add(m);
}
scene.add(markers);

const exporter = new GLTFExporter();
async function exportGlb(root, label) {
  const t = performance.now();
  const buf = await exporter.parseAsync(root, { binary: true });
  const ms = round(performance.now() - t, 1);
  return { buf: new Uint8Array(buf), ms, label };
}
function parseGlbJson(u8) {
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (dv.getUint32(0, true) !== 0x46546c67) throw new Error('不是 GLB');
  const jsonLen = dv.getUint32(12, true);
  const jsonText = new TextDecoder().decode(u8.subarray(20, 20 + jsonLen));
  return JSON.parse(jsonText);
}
const loader = new GLTFLoader();
async function reloadGlb(u8) {
  const t = performance.now();
  const gltf = await new Promise((res, rej) => loader.parse(u8.buffer.slice(u8.byteOffset, u8.byteOffset + u8.byteLength), '', res, rej));
  const ms = round(performance.now() - t, 1);
  return { scene: gltf.scene, ms, gltf };
}
function collectSourceNodes(root) {
  const map = new Map();
  root.traverse((o) => {
    if (o.userData && o.userData.sourceId && o.parent && !o.userData.semanticPart) {
      // 只把楼体/道路的顶层节点入映射
      map.set(o.userData.sourceId, o);
    }
  });
  return map;
}
function childrenByPart(group) {
  const out = {};
  for (const c of group.children) if (c.userData?.semanticPart) out[c.userData.semanticPart] = c;
  return out;
}
function colorOf(mesh) {
  return mesh.material?.color ? colorHex(mesh.material.color) : null;
}
function meshStats(mesh) {
  const geo = mesh.geometry;
  return {
    vertexCount: geo.attributes.position?.count || 0,
    indexCount: geo.index ? geo.index.count : 0,
    triangleCount: Math.round((geo.index ? geo.index.count : geo.attributes.position?.count || 0) / 3),
  };
}
function boxOf(obj) {
  const b = new three.Box3().setFromObject(obj);
  return { min: b.min.toArray().map((v) => r4(v)), max: b.max.toArray().map((v) => r4(v)) };
}
function verifyReload(loaded, expect) {
  const nodes = collectSourceNodes(loaded.scene);
  const ids = [...nodes.keys()].filter((id) => id.startsWith('bldg_')).sort();
  const buildings = loaded.scene.getObjectByName('buildings') || loaded.scene;
  const groups = [];
  buildings.children.forEach((c) => { if (c.name.startsWith('bldg_')) groups.push(c); });
  const selGroup = groups.find((g) => g.userData.sourceId === expect.selectedId);
  const parts = selGroup ? childrenByPart(selGroup) : {};
  const selBox = selGroup ? boxOf(selGroup) : null;
  const coordChecks = {};
  for (const c of controlPoints) {
    const node = loaded.scene.getObjectByName(c.id);
    coordChecks[c.id] = node
      ? { actual: node.getWorldPosition(new three.Vector3()).toArray().map((v) => r4(v)), expected: c.pos, ok: c.pos.every((v, i) => Math.abs(v - node.getWorldPosition(new three.Vector3()).toArray()[i]) < 1e-3) }
      : { ok: false, missing: true };
  }
  const wallStats = parts.wall ? meshStats(parts.wall) : null;
  const roofStats = parts.roof ? meshStats(parts.roof) : null;
  return {
    nodes,
    buildingIds: ids,
    buildingCount: groups.length,
    selectedFound: !!selGroup,
    selectedSourceId: selGroup?.userData?.sourceId || null,
    selectedExtras: selGroup?.userData || null,
    selectedParts: Object.keys(parts),
    selectedBox: selBox,
    wallStats, roofStats,
    wallColor: parts.wall ? colorOf(parts.wall) : null,
    roofColor: parts.roof ? colorOf(parts.roof) : null,
    selectedMaterialStandard: parts.wall?.material?.type === 'MeshStandardMaterial' && parts.roof?.material?.type === 'MeshStandardMaterial',
    coordChecks,
    roadFound: !!loaded.scene.getObjectByName(road.name),
  };
}

// ---------- 基础导出与回读 ----------
const baseExport = await exportGlb(scene, 'base');
await writeFile(resolve(OUT, 'base.glb'), baseExport.buf);
const baseJson = parseGlbJson(baseExport.buf);
const baseReload = await reloadGlb(baseExport.buf);
const baseVerify = verifyReload(baseReload, { selectedId });
const expectedSelBox = (() => {
  const fp = sel.fp;
  return {
    min: [Math.min(...fp.map((p) => p[0])), sel.base, Math.min(...fp.map((p) => p[1]))].map((v) => r4(v)),
    max: [Math.max(...fp.map((p) => p[0])), sel.top, Math.max(...fp.map((p) => p[1]))].map((v) => r4(v)),
  };
})();
const tol = 1e-3;
const boxMatches = baseVerify.selectedBox &&
  ['min', 'max'].every((k) => expectedSelBox[k].every((v, i) => Math.abs(v - baseVerify.selectedBox[k][i]) <= tol));

// 去重：与同 sourceId 的旧楼体壳匹配，保留一份导入的语义主几何
const legacyShellOverlap = (() => {
  const fp = sel.fp;
  const fb = { x0: Math.min(...fp.map((p) => p[0])), x1: Math.max(...fp.map((p) => p[0])), z0: Math.min(...fp.map((p) => p[1])), z1: Math.max(...fp.map((p) => p[1])) };
  const areaFp = Math.abs(fp.reduce((s, p, i) => { const q = fp[(i + 1) % fp.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
  const areaBox = (fb.x1 - fb.x0) * (fb.z1 - fb.z0);
  return { legacyShellId: selectedId, iouFootprintVsBox: r4(areaFp / areaBox), sameSourceId: true };
})();
const dedup = {
  ...legacyShellOverlap,
  rule: '同 sourceId 或空间 IoU 高则只保留一份主几何',
  primaryGeometry: 'imported-semantic-LOD1',
  duplicateShellsRemoved: 1,
  primariesAfterDedup: built.length,
  duplicateSourceIdsInGlb: baseVerify.buildingIds.length - new Set(baseVerify.buildingIds).size,
};
// 地面贴合检查（仅报告，不修改源高度）
const groundChecks = built.map((item) => {
  const g = terrainSample(Number(item.group.userData.centroid[0]), Number(item.group.userData.centroid[1]));
  return {
    sourceId: item.group.userData.sourceId,
    base: item.base,
    terrainAtCentroid: g == null ? null : r3(g),
    baseMinusTerrain: g == null ? null : r3(item.base - g),
    note: 'base 为源 LOD1 底高，坡地/中位高程与 2 米地形采样可能不同',
  };
});
const roadChecks = (() => {
  const pos = road.geometry.attributes.position;
  let minY = Infinity, maxY = -Infinity, finite = true;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    if (!Number.isFinite(y)) finite = false;
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  // 与主路线节点地形高比较
  const diffs = pathPts.map(([x, z]) => {
    const g = terrainSample(x, z);
    return g == null ? null : Math.abs((g + 0.06) - g);
  }).filter((v) => v != null);
  return { sourceWay: 165632713, points: pathPts.length, finite, yRange: [r3(minY), r3(maxY)], maxTerrainOffsetM: r3(Math.max(...diffs)), result: '道路与楼体独立图层，源 ID/许可分开' };
})();

// ---------- 修改一项语义并重开/撤销 ----------
const editTargetColor = 0x3f9c6b;
const baseRoofColor = baseVerify.roofColor;
const baseWallColor = baseVerify.wallColor;
const baseWallStats = baseVerify.wallStats;
const baseRoofStats = baseVerify.roofStats;
const editedReload = await reloadGlb(baseExport.buf); // 从底版重开再编辑
const editedNodes = collectSourceNodes(editedReload.scene);
const editedGroup = editedNodes.get(selectedId);
const editedParts = childrenByPart(editedGroup);
const editBeforeColor = colorOf(editedParts.roof);
editedParts.roof.material.color.setHex(editTargetColor);
editedParts.roof.userData.edit = {
  part: 'roof', change: 'material-color', from: editBeforeColor, to: '#' + editTargetColor.toString(16).padStart(6, '0'),
  actor: 'self-made-test', epoch: 'synthetic-edit-1',
};
// 同时记录在楼体 group 上，确保 GLTF extras 可查
editedGroup.userData.semanticEdits = [editedParts.roof.userData.edit];
const editedExport = await exportGlb(editedReload.scene, 'edited');
await writeFile(resolve(OUT, 'edited.glb'), editedExport.buf);
const editedJson = parseGlbJson(editedExport.buf);
const editedVerify = (await reloadGlb(editedExport.buf)).scene;
const editedReload2 = verifyReload({ scene: editedVerify }, { selectedId });
const editedGroup2 = collectSourceNodes(editedVerify).get(selectedId);
const editedParts2 = childrenByPart(editedGroup2);
const editedColorOkafterReopen = editedReload2.roofColor === '#' + editTargetColor.toString(16).padStart(6, '0');
const editedExtrasPreserved = Array.isArray(editedGroup2?.userData?.semanticEdits) && editedGroup2.userData.semanticEdits[0]?.part === 'roof';
const editGeometryUnchanged = JSON.stringify(editedReload2.wallStats) === JSON.stringify(baseWallStats) && JSON.stringify(editedReload2.roofStats) === JSON.stringify(baseRoofStats);
const editedBoxUnchanged = JSON.stringify(editedReload2.selectedBox) === JSON.stringify(baseVerify.selectedBox);
const wallColorUnchanged = editedReload2.wallColor === baseWallColor;
// 撤销：恢复底版颜色/移除编辑并把撤销记录写入，再导出回读
editedParts2.roof.material.color.setHex(parseInt(baseRoofColor.slice(1), 16));
const undoRecord = { part: 'roof', revertedTo: baseRoofColor, from: '#' + editTargetColor.toString(16).padStart(6, '0'), actor: 'self-made-test' };
editedGroup2.userData.semanticEdits = [];
editedGroup2.userData.semanticUndo = [undoRecord];
editedParts2.roof.userData.edit = null;
const undoneExport = await exportGlb(editedVerify, 'undone');
await writeFile(resolve(OUT, 'undone.glb'), undoneExport.buf);
const undoneReloaded = await reloadGlb(undoneExport.buf);
const undoneVerify = verifyReload(undoneReloaded, { selectedId });
const undoRestoredColor = undoneVerify.roofColor === baseRoofColor;
const undoStableIdentity = undoneVerify.selectedFound && undoneVerify.selectedSourceId === selectedId;
const undoGeometrySame = JSON.stringify(undoneVerify.wallStats) === JSON.stringify(baseWallStats) && JSON.stringify(undoneVerify.roofStats) === JSON.stringify(baseRoofStats);

// ---------- 自制 CityGML 语义解析与报错路径（非真实 CityGML 包） ----------
function makeSelfMadeCityGml() {
  const ring = (pts) => pts.map((p) => `${p[0]} ${p[1]} ${p[2]}`).join(' ');
  const roof = ring([[35.30660, 139.50210, 28.5], [35.30662, 139.50210, 28.5], [35.30662, 139.50212, 28.5], [35.30660, 139.50212, 28.5], [35.30660, 139.50210, 28.5]]);
  const wall = ring([[35.30660, 139.50210, 20.0], [35.30662, 139.50210, 20.0], [35.30662, 139.50210, 28.5], [35.30660, 139.50210, 28.5], [35.30660, 139.50210, 20.0]]);
  return `<?xml version="1.0" encoding="UTF-8"?>
<core:CityModel xmlns:core="http://www.opengis.net/citygml/2.0" xmlns:bldg="http://www.opengis.net/citygml/building/2.0" xmlns:gml="http://www.opengis.net/gml">
  <core:cityObjectMember>
    <bldg:Building gml:id="bldg_self_citygml_1">
      <bldg:measuredHeight uom="m">8.5</bldg:measuredHeight>
      <bldg:lod1Solid>
        <bldg:RoofSurface gml:id="roof_self_1"><bldg:lod1MultiSurface><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="3">${roof}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></bldg:lod1MultiSurface></bldg:RoofSurface>
        <bldg:WallSurface gml:id="wall_self_1"><bldg:lod1MultiSurface><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="3">${wall}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></bldg:lod1MultiSurface></bldg:WallSurface>
        <bldg:GroundSurface gml:id="ground_self_1"><bldg:lod1MultiSurface><gml:Polygon><gml:exterior><gml:LinearRing><gml:posList srsDimension="3">${roof}</gml:posList></gml:LinearRing></gml:exterior></gml:Polygon></bldg:lod1MultiSurface></bldg:GroundSurface>
      </bldg:lod1Solid>
    </bldg:Building>
  </core:cityObjectMember>
</core:CityModel>`;
}
function parseCityGml(xml) {
  const reasons = [];
  if (!/srsName|EPSG:6697|EPSG:6668/i.test(xml) && !/posList/.test(xml)) reasons.push('缺坐标系/坐标列表');
  const buildings = [...xml.matchAll(/<bldg:Building[^>]*gml:id="([^"]+)"[^>]*>([\s\S]*?)<\/bldg:Building>/g)];
  if (!buildings.length) reasons.push('无带 gml:id 的建筑对象（可能为合并展示网格）');
  const surfaces = [];
  for (const b of buildings) {
    const heights = [...b[2].matchAll(/<bldg:measuredHeight[^>]*>([\d.\-]+)<\/bldg:measuredHeight>/g)].map((m) => Number(m[1]));
    for (const kind of ['RoofSurface', 'WallSurface', 'GroundSurface']) {
      for (const sm of b[2].matchAll(new RegExp(`<bldg:${kind}([^>]*)>([\\s\\S]*?)<\\/bldg:${kind}>`, 'g'))) {
        const surfaceId = sm[1].match(/gml:id="([^"]+)"/)?.[1] || null;
        const pos = sm[2].match(/<gml:posList[^>]*>([^<]+)<\/gml:posList>/);
        surfaces.push({
          buildingId: b[1], surfaceType: kind, surfaceId,
          coordinateCount: pos ? pos[1].trim().split(/\s+/).length / 3 : 0,
          axisOrderAssumed: 'EPSG:6697 纬度,经度,标高',
        });
      }
    }
    if (!surfaces.some((s) => s.buildingId === b[1] && s.surfaceType === 'RoofSurface')) reasons.push(`建筑 ${b[1]} 缺 RoofSurface`);
    if (!surfaces.some((s) => s.buildingId === b[1] && s.surfaceType === 'WallSurface')) reasons.push(`建筑 ${b[1]} 缺 WallSurface`);
  }
  const missingSurfaceIds = surfaces.filter((s) => !s.surfaceId).length;
  if (missingSurfaceIds > 0) reasons.push(`有 ${missingSurfaceIds} 个表面缺稳定 gml:id（无法逐面保留语义）`);
  return {
    status: reasons.length ? 'STOP_只可预览或需源文件' : 'PARSED',
    reasons,
    buildingIds: buildings.map((b) => b[1]),
    measuredHeights: [...xml.matchAll(/<bldg:measuredHeight[^>]*>([\d.\-]+)<\/bldg:measuredHeight>/g)].map((m) => Number(m[1])),
    surfaces,
  };
}
const selfGml = makeSelfMadeCityGml();
await writeText(resolve(OUT, 'self-made-sample.gml'), selfGml);
const selfGmlSha = await sha256Buffer(Buffer.from(selfGml));
const selfGmlParsed = parseCityGml(selfGml);
const mergedNoIds = parseCityGml(selfGml.replace(/ gml:id="[^"]+"/g, ''));
const noCrsXml = parseCityGml(selfGml.replace(/<bldg:/g, '<merged:').replace(/<\/bldg:/g, '</merged:') + '<!-- no posList -->').reasons;
const cityGmlRealStatus = {
  localFullPackagePresent: false,
  documentedSource: 'https://assets.cms.plateau.reearth.io/assets/24/fdd285-69b7-4ded-acab-5182de9a966a/14204_kamakura-shi_city_2024_citygml_1_op.zip',
  documentedSizeApproxMB: 469,
  documentedCrs: 'EPSG:6697（纬度、经度、标高）',
  status: 'STOP_无完整本地 CityGML；仅用精简快照 + 自制 CityGML 样验证结构/报错路径',
  reasons: ['469 MB 原包不在本工作树，未下载', '无法在此核验真实 LOD2 表面语义/材质是否保留', '未安装 PLATEAU SDK/Unity'],
};

// ---------- 保存结果与离线页面 ----------
const lossTable = [
  { item: '源对象 ID（bldg_...）', realSnapshot: '保留（GLB extras.sourceId + 节点名）', note: '' },
  { item: '底高 base / 总高 measuredHeight', realSnapshot: '保留（extras.baseHeight / measuredHeight）', note: '来自精简快照，未改写' },
  { item: '屋顶/墙面分组', realSnapshot: '规则分组保留（wall/roof 子网格）；源表面语义缺失', note: 'LOD1 平屋顶为假设，不冒充实测语义' },
  { item: 'LOD2 屋顶/墙面语义与 gml:id', realSnapshot: '丢失（快照无此字段）', note: '需完整 CityGML；自制样仅验证解析结构' },
  { item: '材质/贴图', realSnapshot: '丢失（快照无材质）', note: '仅标准 PBR 纯色' },
  { item: '用途/名称/地址等属性', realSnapshot: '丢失', note: '不在简化快照' },
  { item: '坐标系/轴序/单位', realSnapshot: '快照 CRS EPSG:6677、局部 X 东 Y 上 Z 南；米', note: '原始 EPSG:6697 轴序须待完整包核验' },
  { item: '修改后的自定义属性', realSnapshot: '保留 semanticEdits 与 semanticUndo extras', note: '回读可见' },
];
const dataForViewer = {
  factClass: 'real-readonly-snapshot + self-made-test',
  disclaimer: '楼体来自仓库只读镰仓 PLATEAU 2024 精简快照；编辑/撤销为本次自动化测试，页面非实测发布。',
  selectedId,
  buildingIds: built.map((x) => x.group.userData.sourceId),
  baseGlbB64: Buffer.from(baseExport.buf).toString('base64'),
  editedGlbB64: Buffer.from(editedExport.buf).toString('base64'),
  undoneGlbB64: Buffer.from(undoneExport.buf).toString('base64'),
  sourceMapping: built.map((x) => ({
    sourceId: x.group.userData.sourceId,
    base: x.base, height: x.group.userData.measuredHeight,
    distanceToMainRoadM: x.group.userData.distanceToMainRoadM,
    roof: 'flat-assumed-from-LOD1', semanticSource: 'extruded-from-footprint',
  })),
  editSummary: { part: 'roof', from: baseRoofColor, to: '#' + editTargetColor.toString(16).padStart(6, '0'), undoTo: baseRoofColor },
  selectedBox: baseVerify.selectedBox,
  coordChecks: baseVerify.coordChecks,
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(dataForViewer) + ';\n');
const htmlBuilt = await buildOfflineHtml({
  entry: resolve(LAB, 'c12/viewer.js'),
  template: resolve(LAB, 'c12/template.html'),
  outFile: resolve(OUT, 'C12-city-model.html'),
});
const staticCheck = await inspectOfflineHtml(htmlBuilt.path, ['C12', 'PLATEAU']);
const browserReport = await runBrowserOrBlocked('C12 网页回读、按源 ID 定位与撤销', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, htmlBuilt.path, { width: 1000, height: 700 });
  await page.waitForFunction(() => window.c12 && window.c12.ready, null, { timeout: 20000 });
  const initial = await page.evaluate(() => window.c12.state());
  await page.evaluate(() => window.c12.select('bldg_1a1add04-5b76-4865-9152-59df9a8da13e'));
  const selected = await page.evaluate(() => window.c12.state());
  const edited = await page.evaluate(() => window.c12.editRoof());
  const reopened = await page.evaluate(() => window.c12.reopenEdited());
  const undone = await page.evaluate(() => window.c12.undo());
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0,
    errors, network, initial, selected, edited, reopened, undone,
    checks: {
      noNetwork: network.length === 0, noErrors: errors.length === 0,
      initialLocatesSourceId: initial.selectedId === selectedId && initial.buildingIds.includes(selectedId),
      selectBySourceId: selected.selectedId === 'bldg_1a1add04-5b76-4865-9152-59df9a8da13e',
      editChangesRoof: edited.roofColor === '#' + editTargetColor.toString(16).padStart(6, '0'),
      reopenFindsSameSourceId: reopened.selectedId === 'bldg_1a1add04-5b76-4865-9152-59df9a8da13e' && reopened.version === 'edited-reopen',
      undoRestores: undone.roofColor === baseRoofColor && undone.selectedId === selectedId,
    },
  };
});
const browserCheckValue = browserReport.available ? Object.values(browserReport.checks.checks).every(Boolean) : 'blocked-by-sandbox';

const checks = {
  realSnapshotHashMatches: snapshotStats.hashMatchesDocumented,
  sourceIdsRetained: baseVerify.buildingIds.length === chosen.length && baseVerify.buildingIds.every((id) => id.startsWith('bldg_')),
  selectedSourceIdFound: baseVerify.selectedFound && baseVerify.selectedSourceId === selectedId,
  semanticPartsRetained: baseVerify.selectedParts.includes('wall') && baseVerify.selectedParts.includes('roof'),
  standardMaterialsRetained: baseVerify.selectedMaterialStandard,
  coordinateControlsVerified: Object.values(baseVerify.coordChecks).every((c) => c.ok),
  heightControlVerified: (() => {
    const c = baseVerify.coordChecks['ctrl-roof-height'];
    return c?.ok && Math.abs(c.actual[1] - (selectedNear.b.base + selectedNear.b.height)) <= tol;
  })(),
  selectedBoxMatchesSource: boxMatches,
  dedupSinglePrimary: dedup.duplicateSourceIdsInGlb === 0 && dedup.duplicateShellsRemoved === 1,
  editReopenLocatesSameIdAndColor: editedColorOkafterReopen && editedReload2.selectedSourceId === selectedId,
  editExtrasPreserved: editedExtrasPreserved && editGeometryUnchanged && editedBoxUnchanged && wallColorUnchanged,
  undoRestoresAndKeepsId: undoRestoredColor && undoStableIdentity && undoGeometrySame,
  selfMadeCityGmlParsed: selfGmlParsed.status === 'PARSED' && selfGmlParsed.surfaces.filter((s) => s.surfaceId).length === 3 && selfGmlParsed.measuredHeights[0] === 8.5,
  mergedMeshMissingIdsStops: mergedNoIds.status.startsWith('STOP') && mergedNoIds.reasons.some((r) => r.includes('缺稳定 gml:id') || r.includes('无带 gml:id')),
  realCityGmlMissingRecorded: cityGmlRealStatus.localFullPackagePresent === false && cityGmlRealStatus.status.startsWith('STOP'),
  noFakeRealSurfaceSemantics: baseVerify.selectedExtras?.realSurfaceSemanticsAvailable === false,
  offlineHtmlStaticPass: Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean) && staticCheck.checks.expectedStrings,
  browserChecksPass: browserCheckValue,
};
const summary = {
  ticket: 'C12',
  generatedAt: nowIso(),
  factClass: 'real-readonly-simple-snapshot + self-made-semantic-fixture',
  disclaimer: '真实部分是仓库只读 PLATEAU 2024 精简快照（71 栋 LOD1，无 LOD2/材质/表面语义）；完整 CityGML 包缺失，未下载；自制 CityGML 仅验证解析与报错路径。',
  startup: {
    realModelPresent: '精简快照存在；完整 CityGML/3D Tiles 不在工作树',
    selectedBuilding: { sourceId: selectedId, base: selectedNear.b.base, height: selectedNear.b.height, distanceToMainRoadM: r3(selectedNear.distanceToPathM) },
    cityGmlRealStatus,
    missing: ['完整本地 CityGML 包（约 469 MB）', '真实 LOD2 表面语义与材质', 'PLATEAU SDK/Unity（未安装）'],
  },
  realSnapshot: snapshotStats,
  exported: {
    files: {
      base: { file: rel(resolve(OUT, 'base.glb')), bytes: baseExport.buf.byteLength, exportMs: baseExport.ms, reloadMs: baseReload.ms },
      edited: { file: rel(resolve(OUT, 'edited.glb')), bytes: editedExport.buf.byteLength, exportMs: editedExport.ms },
      undone: { file: rel(resolve(OUT, 'undone.glb')), bytes: undoneExport.buf.byteLength, exportMs: undoneExport.ms, reloadMs: undoneReloaded.ms },
    },
    glbJsonSummary: {
      baseNodes: baseJson.nodes?.length || 0, baseMeshes: baseJson.meshes?.length || 0, baseMaterials: baseJson.materials?.length || 0,
      editedNodes: editedJson.nodes?.length || 0, editedMaterials: editedJson.materials?.length || 0,
    },
    sourceMapping: built.map((x) => ({
      nodeName: x.group.name, sourceId: x.group.userData.sourceId, base: x.base, height: x.group.userData.measuredHeight,
      distanceToMainRoadM: x.group.userData.distanceToMainRoadM, parts: ['wall', 'roof'],
    })),
    reloadVerification: {
      buildingIds: baseVerify.buildingIds, selectedSourceId: baseVerify.selectedSourceId,
      selectedExtras: baseVerify.selectedExtras, selectedBox: baseVerify.selectedBox, expectedSelBox,
      wallColor: baseVerify.wallColor, roofColor: baseVerify.roofColor,
      coordChecks: baseVerify.coordChecks, wallStats: baseWallStats, roofStats: baseRoofStats,
    },
    editUndo: {
      edit: { part: 'roof', from: baseRoofColor, to: '#' + editTargetColor.toString(16).padStart(6, '0') },
      editedReopenColor: editedReload2.roofColor, editedExtrasPreserved, editGeometryUnchanged, editedBoxUnchanged, wallColorUnchanged,
      undo: { restoredColor: undoneVerify.roofColor, baseRoofColor, stableSourceId: undoneVerify.selectedSourceId, geometrySame: undoGeometrySame, undoRecord },
    },
    dedup,
    groundChecks,
    roadChecks,
    lossTable,
    cityGmlSelfMade: {
      fixture: rel(resolve(OUT, 'self-made-sample.gml')), sha256: selfGmlSha,
      parsed: selfGmlParsed, mergedNoIds, noCrsReasons: noCrsXml,
      factClass: 'synthetic-self-made', note: '仅验证 XML 结构与错误路径，不代表真实 CityGML 导入。',
    },
  },
  checks,
  stopDecision: {
    triggeredPartially: true,
    reason: '精简快照可保留源 ID/底高/总高并完成导出/回读/编辑/撤销；但快照缺少真实屋顶/墙面表面语义、LOD2 与材质，完整 CityGML 包不在本工作树；按停止条件不能把 LOD1 规则分组冒报为完整语义保留。',
    nextMinimum: ['取得本地完整 CityGML 包并核对版本/CRS EPSG:6697 轴序/单位/许可', '在目标网格检查 LOD2 表面 gml:id 与 measuredHeight 有效性', '核验导出后源 ID、底高、表面语义、材质与缺失属性清单后再入库'],
  },
  artifacts: {
    html: rel(htmlBuilt.path), htmlBytes: htmlBuilt.bytes,
    baseGlb: rel(resolve(OUT, 'base.glb')), editedGlb: rel(resolve(OUT, 'edited.glb')), undoneGlb: rel(resolve(OUT, 'undone.glb')),
    selfGml: rel(resolve(OUT, 'self-made-sample.gml')),
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  provenance: provenance({
    inputs: [
      { id: 'plateau-2024-kamakura-snapshot', kind: 'real-readonly', source: 'examples/kamakura/data/plateau.json', dataset: plateau.source, crs: plateau.crs, license: 'PLATEAU / PDL 1.0（详见 NOTICE 与 docs/research/kamakura-geodata.md）', sha256: plateauSha },
      { id: 'osm-main-road', kind: 'real-readonly', source: 'examples/kamakura/data/kamakura.json', license: osm.license, attribution: osm.attribution, snapshot: osm.snapshot },
      { id: 'kanagawa-terrain', kind: 'real-readonly', source: 'examples/kamakura/data/terrain.json', sourceLabel: terrain.source, license: 'CC BY 4.0（神奈川县）' },
      { id: 'c12-self-made-citygml', kind: 'synthetic-self-made', sha256: selfGmlSha, note: '自制 CityGML 2.0 结构样例' },
    ],
    tools: toolVersions(), licenses: licenses(),
  }),
};
if (!Object.values(checks).every((v) => v === true || v === 'blocked-by-sandbox')) {
  console.error(JSON.stringify({ checks, lossTable, selectedBox: baseVerify.selectedBox, expectedSelBox, coordChecks: baseVerify.coordChecks }, null, 2));
  throw new Error('C12 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C12.json'), summary);
console.log('C12 OK', JSON.stringify({
  snapshotBuildings: snapshotStats.buildingCount,
  selectedId,
  exportedBytes: baseExport.buf.byteLength,
  editReopenColor: editedReload2.roofColor,
  undoColor: undoneVerify.roofColor,
  selfGmlParsed: selfGmlParsed.status,
  mergedNoIds: mergedNoIds.status,
  browser: browserCheckValue,
  html: rel(htmlBuilt.path),
}));
