// C14 · 按需加载并卸载多块场景，核对远近切换、双向折返、失败恢复与资源计数。
// 真实目标数据与设备预算缺失：使用明确标注的自制连续多块路线 + 本机 Node 自动化；浏览器项另记。
import { resolve } from 'node:path';
import { writeFile, readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import {
  ROOT, LAB, EVIDENCE, ensureDir, writeJson, writeText, readJson, sha256Buffer, sha256File, round, r3, r4,
  syntheticRecord, provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, nowIso,
  runBrowserOrBlocked, inspectOfflineHtml,
} from '../lib/common.mjs';
import { StreamController } from './stream.mjs';

const OUT = resolve(LAB, 'dist/c14');
const RES = resolve(LAB, 'test-results/c14');
await ensureDir(OUT);
await ensureDir(RES);
await ensureDir(resolve(OUT, 'chunks'));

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
const { GLTFExporter } = await import(pathToFileURL(resolve(ROOT, 'examples/sakura/node_modules/three/examples/jsm/exporters/GLTFExporter.js')).href);

// ---------- 自制连续多块路线（明确标注非真实数据） ----------
const CHUNK_LEN = 48, CHUNK_COUNT = 5, ROUTE_LEN = CHUNK_LEN * CHUNK_COUNT;
const groundAt = (x) => 10 + 0.05 * x + 0.8 * Math.sin(x / 18);
const BUILDINGS = [
  { id: 'bldg-c0-a', x0: 10, x1: 18, z0: 7, z1: 14, h: 6.0, chunk: 0 },
  { id: 'bldg-c1-a', x0: 58, x1: 68, z0: 8, z1: 15, h: 7.0, chunk: 1 },
  { id: 'bldg-c2-straddle', x0: 94, x1: 102, z0: 7, z1: 13, h: 8.0, chunk: 2, note: '跨 96 米分块边界，归属按重心唯一指定给 c2' },
  { id: 'bldg-c3-a', x0: 150, x1: 160, z0: -15, z1: -8, h: 5.5, chunk: 3 },
  { id: 'bldg-c4-a', x0: 205, x1: 214, z0: 7, z1: 14, h: 6.5, chunk: 4 },
];
const TREES = [];
for (let k = 0; k < 20; k++) {
  const x = 6 + 12 * k;
  TREES.push({ id: `tree-${String(k).padStart(2, '0')}`, x, z: k % 2 ? 5.2 : -5.2, chunk: Math.min(4, Math.max(0, Math.floor(x / CHUNK_LEN))) });
}
const chunksMeta = [];
let allObjectIds = [];
for (let i = 0; i < CHUNK_COUNT; i++) {
  const start = i * CHUNK_LEN, end = (i + 1) * CHUNK_LEN;
  const objects = [
    `road-c${i}`,
    ...BUILDINGS.filter((b) => b.chunk === i).map((b) => b.id),
    ...TREES.filter((t) => t.chunk === i).map((t) => t.id),
  ];
  const def = {
    id: `c${i}`, index: i, start, end, center: (start + end) / 2,
    boundarySamples: [
      { x: start, y: r4(groundAt(start)), z: 0 },
      { x: end, y: r4(groundAt(end)), z: 0 },
    ],
    objects,
    style: 'kanata-lab-roadside-1',
    far: null,
    near: null,
  };
  chunksMeta.push(def);
  allObjectIds.push(...objects);
}
const seamDefects = [];
for (let i = 0; i < CHUNK_COUNT - 1; i++) {
  const a = chunksMeta[i].boundarySamples[1];
  const b = chunksMeta[i + 1].boundarySamples[0];
  if (Math.abs(a.x - b.x) > 1e-9 || Math.abs(a.y - b.y) > 1e-4 || Math.abs(a.z - b.z) > 1e-9) seamDefects.push({ boundary: a.x, a, b });
}

// ---------- 生成每块近/远 GLB 与整包 GLB（真实几何字节数） ----------
function makeMaterial(color) { return new three.MeshStandardMaterial({ color, roughness: 0.9, side: three.DoubleSide }); }
function roadGeometry(start, end, stepX) {
  const verts = [], idx = [];
  const xs = [];
  for (let x = start; x < end - 1e-9; x += stepX) xs.push(x);
  xs.push(end);
  for (let k = 0; k < xs.length; k++) {
    const x = xs[k], y = groundAt(x) + 0.04;
    verts.push(x, y, -3, x, y, 3);
    if (k > 0) {
      const a = (k - 1) * 2, b = a + 1, c = k * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new three.BufferGeometry();
  g.setAttribute('position', new three.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}
function buildingMesh(b) {
  const w = b.x1 - b.x0, d = b.z1 - b.z0;
  const geo = new three.BoxGeometry(w, b.h, d);
  const mesh = new three.Mesh(geo, makeMaterial(0xc8b28f));
  const cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2;
  mesh.position.set(cx, groundAt(cx) + 0.04 + b.h / 2, cz);
  mesh.name = b.id;
  mesh.userData = { objectId: b.id, type: 'building', stableId: b.id };
  return mesh;
}
function treeMesh(t, lod) {
  const g = new three.Group();
  g.name = t.id;
  g.userData = { objectId: t.id, type: 'tree', stableId: t.id };
  const y = groundAt(t.x);
  if (lod === 'near') {
    const trunk = new three.Mesh(new three.CylinderGeometry(0.16, 0.22, 2.4, 7), makeMaterial(0x6a4c3a));
    trunk.position.set(t.x, y + 1.2, t.z);
    const crown = new three.Mesh(new three.SphereGeometry(1.6, 10, 7), makeMaterial(0x4f8b54));
    crown.position.set(t.x, y + 3.8, t.z);
    g.add(trunk, crown);
  } else {
    const crown = new three.Mesh(new three.ConeGeometry(1.5, 4.4, 5), makeMaterial(0x4f8b54));
    crown.position.set(t.x, y + 2.2, t.z);
    g.add(crown);
  }
  return g;
}
function buildChunkScene(i, lod) {
  const g = new three.Group();
  g.name = `chunk-c${i}-${lod}`;
  const start = i * CHUNK_LEN, end = (i + 1) * CHUNK_LEN;
  const road = new three.Mesh(roadGeometry(start, end, lod === 'near' ? 2 : 8), makeMaterial(0x5f646a));
  road.name = `road-c${i}`;
  road.userData = { objectId: `road-c${i}`, type: 'road', stableId: `road-c${i}` };
  g.add(road);
  for (const b of BUILDINGS.filter((q) => q.chunk === i)) g.add(buildingMesh(b));
  for (const t of TREES.filter((q) => q.chunk === i)) g.add(treeMesh(t, lod));
  return g;
}
function buildFullScene() {
  const g = new three.Group();
  g.name = 'full-package-near';
  for (let i = 0; i < CHUNK_COUNT; i++) {
    const c = buildChunkScene(i, 'near');
    for (const child of [...c.children]) g.add(child);
  }
  return g;
}
function countGeometry(root) {
  let triangles = 0, vertices = 0, meshes = 0;
  root.traverse((o) => {
    if (!o.isMesh) return;
    meshes++;
    const g = o.geometry;
    const posCount = g.attributes.position?.count || 0;
    const tri = g.index ? g.index.count / 3 : posCount / 3;
    triangles += tri;
    vertices += posCount;
  });
  return { triangles: Math.round(triangles), vertices, meshes };
}
const exporter = new GLTFExporter();
async function exportScene(root, fileName) {
  const t0 = performance.now();
  const buf = new Uint8Array(await exporter.parseAsync(root, { binary: true }));
  const ms = round(performance.now() - t0, 1);
  const path = resolve(OUT, 'chunks', fileName);
  await writeFile(path, buf);
  return { path: rel(path), file: fileName, bytes: buf.byteLength, exportMs: ms, ...countGeometry(root), buf };
}
const chunkBuffers = {};
for (const c of chunksMeta) {
  for (const lod of ['far', 'near']) {
    const scene = buildChunkScene(c.index, lod);
    const meta = await exportScene(scene, `${c.id}-${lod}.glb`);
    delete meta.buf;
    c[lod] = { ...meta, objectIds: [...c.objects] };
    chunkBuffers[`${c.id}-${lod}`] = Buffer.from(await readFile(resolve(OUT, 'chunks', `${c.id}-${lod}.glb`)));
  }
}
const fullExport = await exportScene(buildFullScene(), 'full.glb');
const fullBuffer = fullExport.buf;
delete fullExport.buf;
const fullPackageMeta = { ...fullExport, objectIds: [...allObjectIds] };
await writeJson(resolve(OUT, 'chunks.json'), { chunks: chunksMeta, full: fullPackageMeta, routeLen: ROUTE_LEN });

// ---------- Node 自动化驱动共用流送控制器 ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function makePayloadTables() {
  const table = {};
  for (const c of chunksMeta) {
    table[c.id] = {
      far: { ...c.far },
      near: { ...c.near },
    };
  }
  return table;
}
function makeLoader(table, { baseMs = 1, byteDivisor = 30000, failChunks = new Set(), gateChunks = new Map() } = {}) {
  let disposed = 0;
  const attempts = [];
  const loadChunk = async (id, lod) => {
    attempts.push({ id, lod });
    if (gateChunks.has(id)) await gateChunks.get(id).promise;
    if (failChunks.has(id)) throw new Error('模拟读取失败 ' + id + ':' + lod);
    const p = table[id]?.[lod];
    if (!p) throw new Error('未知块 ' + id + ':' + lod);
    await sleep(baseMs + p.bytes / byteDivisor);
    return {
      bytes: p.bytes, triangles: p.triangles, vertices: p.vertices, objectIds: [...p.objectIds], lod,
      dispose() { disposed++; },
    };
  };
  return { loadChunk, attempts, disposed: () => disposed };
}
function makeGate() {
  let resolve, reject;
  const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
  return { promise, resolve, reject };
}
const table = makePayloadTables();
const fullPackageFn = async () => {
  await sleep(2 + fullPackageMeta.bytes / 30000);
  return { bytes: fullPackageMeta.bytes, triangles: fullPackageMeta.triangles, vertices: fullPackageMeta.vertices, objectIds: [...fullPackageMeta.objectIds] };
};
function chunkDefsForController() {
  return chunksMeta.map((c) => ({
    id: c.id, start: c.start, end: c.end, center: c.center,
    boundarySamples: c.boundarySamples, objects: [...c.objects],
  }));
}
async function walkRoute(ctrl, fromX, toX, step = 1.5, onState = null) {
  const log = [];
  const dir = Math.sign(toX - fromX);
  let guard = 0;
  while (Math.abs(ctrl.position - toX) > 1e-9 && guard++ < 2000) {
    const next = ctrl.position + dir * Math.min(step, Math.abs(toX - ctrl.position));
    let r = ctrl.tryMoveTo(next);
    if (!r.moved && r.reason === 'waiting') {
      await ctrl.waitForChunk(r.waitingFor);
      r = ctrl.tryMoveTo(next);
    }
    if (!r.moved) {
      log.push({ blocked: true, at: ctrl.position, reason: r.reason, waitingFor: r.waitingFor, hint: r.hint, failed: !!r.failed });
      break;
    }
    const st = ctrl.state();
    log.push({ x: Number(ctrl.position.toFixed(3)), y: Number(ctrl.groundAt(ctrl.position).toFixed(3)), chunk: st.chunkId, active: st.activeChunkIds, dup: st.duplicateObjectIds, residentBytes: st.residentBytes, displayedBytes: st.displayedBytes, tris: st.displayedTriangles });
    onState?.(st, ctrl);
  }
  return log;
}
function continuity(log) {
  let maxStep = 0, maxGroundJump = 0, maxSlope = 0;
  for (let i = 1; i < log.length; i++) {
    if (log[i].blocked || log[i - 1].blocked) continue;
    const dx = Math.abs(log[i].x - log[i - 1].x);
    const dy = Math.abs(log[i].y - log[i - 1].y);
    maxStep = Math.max(maxStep, dx);
    maxGroundJump = Math.max(maxGroundJump, dy);
    if (dx > 1e-9) maxSlope = Math.max(maxSlope, dy / dx);
  }
  return { maxStepM: r4(maxStep), maxGroundJumpM: r4(maxGroundJump), maxSlope: r4(maxSlope) };
}

// 1) 整包
const fullLoader = makeLoader(table, { baseMs: 1, byteDivisor: 30000 });
const fullCtrl = new StreamController({
  chunks: chunkDefsForController(), mode: 'full', loadChunk: fullLoader.loadChunk, groundAt, fullPackage: fullPackageFn,
});
const tFull = performance.now();
await fullCtrl.start(6);
const fullFirstMs = round(performance.now() - tFull, 2);
const fullFwdLog = await walkRoute(fullCtrl, 6, 234);
const fullState = fullCtrl.state();
const fullResult = {
  firstWalkableMs: fullFirstMs,
  bytesTransferred: fullState.bytesTransferred,
  peakResidentBytes: fullState.peakResidentBytes,
  idleResidentBytes: fullState.residentBytes,
  displayedTriangles: fullState.displayedTriangles,
  activeChunks: fullState.activeChunkIds.length,
  unloadCount: fullState.unloadCount,
  duplicateObjectIds: fullState.duplicateObjectIds,
  continuity: continuity(fullFwdLog),
  steps: fullFwdLog.length,
  reachedEnd: Math.abs(fullCtrl.position - 234) < 1e-6,
};

// 2) 同时预载全部块
const preLoader = makeLoader(table, { baseMs: 1, byteDivisor: 30000 });
const preCtrl = new StreamController({
  chunks: chunkDefsForController(), mode: 'preload-all', loadChunk: preLoader.loadChunk, groundAt,
});
const tPre = performance.now();
await preCtrl.start(6);
const preFirstMs = round(performance.now() - tPre, 2);
const preFwdLog = await walkRoute(preCtrl, 6, 234);
await preCtrl.settle();
const preState = preCtrl.state();
const preResult = {
  firstWalkableMs: preFirstMs,
  bytesTransferred: preState.bytesTransferred,
  peakResidentBytes: preState.peakResidentBytes,
  idleResidentBytes: preState.residentBytes,
  displayedTriangles: preState.displayedTriangles,
  activeChunks: preState.activeChunkIds.length,
  unloadCount: preState.unloadCount,
  reloadCount: preState.reloadCount,
  duplicateObjectIds: preState.duplicateObjectIds,
  continuity: continuity(preFwdLog),
  steps: preFwdLog.length,
  nearReplaceEvents: preState.nearReplaceEvents,
  reachedEnd: Math.abs(preCtrl.position - 234) < 1e-6,
};

// 3) 按需加载
const odLoader = makeLoader(table, { baseMs: 1, byteDivisor: 30000 });
const odCtrl = new StreamController({
  chunks: chunkDefsForController(), mode: 'on-demand', loadChunk: odLoader.loadChunk, groundAt,
});
const tOd = performance.now();
await odCtrl.start(6);
const odFirstMs = round(performance.now() - tOd, 2);
const curve = [];
const recordAt = new Set([6, 30, 47, 48, 90, 96, 98, 144, 192, 234]);
const odFwdLog = await walkRoute(odCtrl, 6, 234, 1.5, (st) => {
  const k = Math.round(ctrlPositionProxy(odCtrl));
  if (recordAt.has(k) && !curve.some((p) => p.x === k)) {
    curve.push({
      x: k, activeChunkIds: st.activeChunkIds, displayedLodByChunk: st.displayedLodByChunk,
      residentBytes: st.residentBytes, displayedBytes: st.displayedBytes,
      residentTriangles: st.residentTriangles, displayedTriangles: st.displayedTriangles,
      residentVertices: st.residentVertices, objectCount: st.visibleObjectCount, duplicateObjectIds: st.duplicateObjectIds,
    });
  }
});
function ctrlPositionProxy(ctrl) { return ctrl.position; }
const odForwardState = odCtrl.state();
const odFwdContinuity = continuity(odFwdLog);
// 到终点后应只剩 c4
const odAtEndActive = [...odCtrl.state().activeChunkIds];
// 反向折返
const odRevLog = await walkRoute(odCtrl, 234, 6);
const odReverseState = odCtrl.state();
const odRevContinuity = continuity(odRevLog);
const odFwdObjIds = new Set(odFwdLog.flatMap((r) => r.chunk ? [r.chunk] : []));
// 反复跨界 + 掉头（96 米边界）
await odCtrl.start(90);
await odCtrl.settle();
let maxDupTurn = 0, maxActiveTurn = 0, turnCrossings = 0;
const turnObjectLog = [];
for (let k = 0; k < 6; k++) {
  const target = k % 2 === 0 ? 102 : 90;
  while (Math.abs(odCtrl.position - target) > 1e-9) {
    const r = await odCtrl.stepToward(target, 1.5);
    if (!r.moved) break;
    const st = odCtrl.state();
    maxDupTurn = Math.max(maxDupTurn, st.duplicateObjectIds);
    maxActiveTurn = Math.max(maxActiveTurn, st.activeChunkIds.length);
    if (Math.round(odCtrl.position) === 96 || Math.round(odCtrl.position) === 95 || Math.round(odCtrl.position) === 97) {
      turnCrossings++;
      turnObjectLog.push({ x: round(odCtrl.position, 2), visible: st.visibleObjectCount, dup: st.duplicateObjectIds });
    }
  }
}
await odCtrl.settle();
const ctrlTurnState = odCtrl.state();
// 失败/慢块恢复
const failGate = makeGate();
let failMode = true;
const failAttempts = [];
const customLoader = async (id, lod) => {
  failAttempts.push({ id, lod });
  if (id === 'c2' && failMode) {
    await failGate.promise;
    throw new Error('模拟读取失败 c2:' + lod);
  }
  const p = table[id]?.[lod];
  await sleep(1 + p.bytes / 30000);
  return { bytes: p.bytes, triangles: p.triangles, vertices: p.vertices, objectIds: [...p.objectIds], lod, dispose() {} };
};
const failCtrl = new StreamController({
  chunks: chunkDefsForController(), mode: 'on-demand', loadChunk: customLoader, groundAt,
});
await failCtrl.start(6);
// 走到 95（c1 内），c2 已预取但被 gate 卡住
while (failCtrl.position < 95 - 1e-9) {
  const r = await failCtrl.stepToward(95, 1.5);
  if (!r.moved) break;
}
const beforeBlock = failCtrl.state();
const blockedAttempt = failCtrl.tryMoveTo(96.5);
const duringWait = failCtrl.state();
const waitHint = blockedAttempt.hint;
// 让慢块失败
failGate.reject(new Error('模拟读取失败 c2'));
await sleep(5);
await failCtrl.settle();
const afterFail = failCtrl.state();
const failedAttempt = failCtrl.tryMoveTo(98);
// 重试成功
failMode = false;
await failCtrl.retryChunk('c2');
const afterRetry = failCtrl.state();
const retryMove = failCtrl.tryMoveTo(96.5);
// 继续走到 110 检查无跌落/瞬移
const failWalkLog = [];
while (failCtrl.position < 110 - 1e-9) {
  const r = await failCtrl.stepToward(110, 1.5);
  if (!r.moved) { failWalkLog.push({ blocked: true, at: failCtrl.position, reason: r.reason, hint: r.hint }); break; }
  failWalkLog.push({ x: round(failCtrl.position, 3), y: round(failCtrl.groundAt(failCtrl.position), 3), chunk: failCtrl.state().chunkId });
}
const failureRecovery = {
  beforeBlock: { x: beforeBlock.position, y: beforeBlock.y, active: beforeBlock.activeChunkIds },
  blocked: { moved: blockedAttempt.moved, reason: blockedAttempt.reason, waitingFor: blockedAttempt.waitingFor, hint: waitHint, positionUnchanged: duringWait.position === beforeBlock.position, y: duringWait.y },
  failed: { failedChunks: afterFail.failedChunks, moved: failedAttempt.moved, reason: failedAttempt.reason, hint: failedAttempt.hint, position: failedAttempt.position },
  retried: { failedChunks: afterRetry.failedChunks, moved: retryMove.moved, position: retryMove.position },
  continued: { reached110: Math.abs(failCtrl.position - 110) < 1e-6, finalX: round(failCtrl.position, 3), finalY: round(failCtrl.groundAt(failCtrl.position), 3), log: failWalkLog.length },
  maxStepDuringRecovery: (() => {
    const xs = [beforeBlock.position, retryMove.position, ...failWalkLog.filter((r) => !r.blocked).map((r) => r.x)];
    let m = 0;
    for (let i = 1; i < xs.length; i++) m = Math.max(m, Math.abs(xs[i] - xs[i - 1]));
    return r3(m);
  })(),
  hintUnderstandable: /等待|失败|重试/.test(waitHint || '') && /失败/.test(failedAttempt.hint || ''),
};
// 跳转（去/回）
const jumpCtrl = new StreamController({
  chunks: chunkDefsForController(), mode: 'on-demand', loadChunk: makeLoader(table, { baseMs: 1, byteDivisor: 30000 }).loadChunk, groundAt,
});
await jumpCtrl.start(6);
await jumpCtrl.settle();
const jumpBefore = jumpCtrl.state();
const jump1 = jumpCtrl.jumpTo(220);
const jumpWaitingPos = jumpCtrl.position;
await jumpCtrl.settle();
const jumpAfter = jumpCtrl.state();
const jump2 = jumpCtrl.jumpTo(12);
const jumpBackWaitingPos = jumpCtrl.position;
await jumpCtrl.settle();
const jumpBack = jumpCtrl.state();
const jumpTest = {
  forward: {
    requested: 220, immediatelyJumped: jump1.jumped, positionDuringLoad: jumpWaitingPos,
    finalPosition: jumpAfter.position, active: jumpAfter.activeChunkIds, y: jumpAfter.y, groundExpected: r3(groundAt(220)),
    unloadedOld: !jumpAfter.activeChunkIds.includes('c0'),
  },
  back: {
    requested: 12, immediatelyJumped: jump2.jumped, positionDuringLoad: jumpBackWaitingPos,
    finalPosition: jumpBack.position, active: jumpBack.activeChunkIds, y: jumpBack.y, groundExpected: r3(groundAt(12)),
  },
  noFallOrTeleportBeforeReady: jumpWaitingPos === jumpBefore.position && jumpBackWaitingPos === jumpAfter.position,
};
const odResult = {
  firstWalkableMs: odFirstMs,
  bytesTransferredForward: odForwardState.bytesTransferred,
  peakResidentBytes: Math.max(odForwardState.peakResidentBytes, odReverseState.peakResidentBytes),
  peakDisplayedBytes: Math.max(odForwardState.peakDisplayedBytes, odReverseState.peakDisplayedBytes),
  idleResidentBytesAtEnd: odForwardState.residentBytes,
  idleDisplayedBytesAtEnd: odForwardState.displayedBytes,
  activeAtEnd: odAtEndActive,
  afterReverse: {
    position: odReverseState.position, active: odReverseState.activeChunkIds,
    bytesTransferred: odReverseState.bytesTransferred, residentBytes: odReverseState.residentBytes,
    unloadCount: odReverseState.unloadCount, reloadCount: odReverseState.reloadCount,
    duplicateObjectIds: odReverseState.duplicateObjectIds,
  },
  totalUnloadCount: odCtrl.unloadCount,
  totalReloadCount: odCtrl.reloadCount,
  lodSwitchEvents: odCtrl.lodSwitchEvents,
  nearReplaceEvents: odCtrl.nearReplaceEvents,
  duplicateObjectIdsMax: Math.max(...odFwdLog.map((r) => r.dup || 0), ...odRevLog.map((r) => r.dup || 0), odReverseState.duplicateObjectIds),
  forwardContinuity: odFwdContinuity,
  reverseContinuity: odRevContinuity,
  reachedEnd: odForwardState.position === 234,
  returnedStart: odReverseState.position === 6,
  resourceCurve: curve,
  turnaround: {
    crossings: turnCrossings, maxDuplicateObjectIds: maxDupTurn, maxActiveChunks: maxActiveTurn,
    unloadCount: ctrlTurnState.unloadCount, reloadCount: ctrlTurnState.reloadCount,
    sample: turnObjectLog.slice(0, 10),
  },
  failureRecovery,
  jumpTest,
  events: odCtrl.events.filter((e) => ['near-replaces-far-after-ready', 'unload-chunk', 'activate-chunk', 'jump-complete'].includes(e.type)).slice(0, 80),
};

// ---------- 自检与汇总 ----------
const checks = {
  fullPackageReachedEnd: fullResult.reachedEnd && fullResult.duplicateObjectIds === 0,
  preloadReachedEnd: preResult.reachedEnd && preResult.duplicateObjectIds === 0,
  onDemandReachedEndAndReturned: odResult.reachedEnd && odResult.returnedStart,
  bidirectionalUnloadReloadObserved: odResult.totalUnloadCount >= 4 && odResult.totalReloadCount >= 4 && odResult.idleResidentBytesAtEnd < odResult.peakResidentBytes,
  maxActiveChunksBelowFull: odResult.peakResidentBytes < preResult.peakResidentBytes,
  lodSwitchObserved: odResult.lodSwitchEvents > 0 && odResult.nearReplaceEvents > 0,
  noDuplicateObjects: odResult.duplicateObjectIdsMax === 0 && odResult.turnaround.maxDuplicateObjectIds === 0 && fullResult.duplicateObjectIds === 0 && preResult.duplicateObjectIds === 0,
  seamlessBoundaries: seamDefects.length === 0 && odResult.forwardContinuity.maxGroundJumpM <= 0.26 && odResult.reverseContinuity.maxGroundJumpM <= 0.26,
  noTeleportWhileWalking: odResult.forwardContinuity.maxStepM <= 1.5001 && odResult.reverseContinuity.maxStepM <= 1.5001,
  failureWaitHintAndStablePosition: failureRecovery.blocked.moved === false && failureRecovery.blocked.positionUnchanged && failureRecovery.hintUnderstandable,
  failureThenRetryRecovers: failureRecovery.failed.failedChunks.includes('c2') && failureRecovery.retried.moved === true && failureRecovery.continued.reached110 && failureRecovery.maxStepDuringRecovery <= 1.5001,
  jumpWaitsForChunkThenMoves: jumpTest.forward.immediatelyJumped === false && jumpTest.forward.finalPosition === 220 && jumpTest.back.immediatelyJumped === false && jumpTest.back.finalPosition === 12 && jumpTest.noFallOrTeleportBeforeReady,
  onDemandSavingsVsPreload: odResult.peakResidentBytes < preResult.peakResidentBytes && odResult.idleResidentBytesAtEnd < preResult.idleResidentBytes,
  selfMadeNotReal: true,
};
// 构建离线页面数据与页面
const glbB64 = {};
for (const c of chunksMeta) for (const lod of ['far', 'near']) glbB64[`${c.id}-${lod}`] = chunkBuffers[`${c.id}-${lod}`].toString('base64');
const groundSamples = Array.from({ length: ROUTE_LEN + 1 }, (_, i) => r4(groundAt(i)));
const viewerData = {
  factClass: 'synthetic-self-made',
  disclaimer: '自制连续多块路线；非真实目标数据，未测浏览器帧间隔与显存。',
  chunks: chunksMeta.map((c) => ({
    id: c.id, start: c.start, end: c.end, center: c.center, boundarySamples: c.boundarySamples,
    objects: c.objects, style: c.style,
    far: { bytes: c.far.bytes, triangles: c.far.triangles, vertices: c.far.vertices, file: c.far.file, objectIds: c.objects },
    near: { bytes: c.near.bytes, triangles: c.near.triangles, vertices: c.near.vertices, file: c.near.file, objectIds: c.objects },
  })),
  full: { bytes: fullPackageMeta.bytes, triangles: fullPackageMeta.triangles, vertices: fullPackageMeta.vertices, file: fullPackageMeta.file, objectIds: fullPackageMeta.objectIds },
  glbB64, fullGlbB64: fullBuffer.toString('base64'), routeLen: ROUTE_LEN, groundSamples,
  dimensions: { chunkLen: CHUNK_LEN, chunkCount: CHUNK_COUNT, baselineBytes: preResult.peakResidentBytes, onDemandPeakBytes: odResult.peakResidentBytes },
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(viewerData) + ';\n');
const htmlBuilt = await buildOfflineHtml({
  entry: resolve(LAB, 'c14/viewer.js'),
  template: resolve(LAB, 'c14/template.html'),
  outFile: resolve(OUT, 'C14-streaming.html'),
});
const staticCheck = await inspectOfflineHtml(htmlBuilt.path, ['C14', '自制']);
const browserReport = await runBrowserOrBlocked('C14 离线流送页面往返与失败恢复', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, htmlBuilt.path, { width: 1000, height: 700 });
  await page.waitForFunction(() => window.c14 && window.c14.ready, null, { timeout: 30000 });
  const initial = await page.evaluate(() => window.c14.state());
  const fwd = await page.evaluate(() => window.c14.walkTo(234));
  const rev = await page.evaluate(() => window.c14.walkTo(6));
  const jump = await page.evaluate(() => window.c14.jump(220));
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0,
    errors, network, initial, fwd, rev, jump,
    checks: {
      noNetwork: network.length === 0, noErrors: errors.length === 0,
      reachedEnd: fwd.position === 234, returned: rev.position === 6,
      jumpReached: jump.position === 220, unloadObserved: rev.unloadCount >= 4, reloadObserved: rev.reloadCount >= 4,
      noDuplicates: fwd.duplicateObjectIds === 0 && rev.duplicateObjectIds === 0,
    },
  };
});
const browserCheckValue = browserReport.available ? Object.values(browserReport.checks.checks).every(Boolean) : 'blocked-by-sandbox';
checks.offlineHtmlStaticPass = Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean) && staticCheck.checks.expectedStrings;
checks.browserChecksPass = browserCheckValue;
const summary = {
  ticket: 'C14',
  generatedAt: nowIso(),
  factClass: 'synthetic-self-made',
  disclaimer: '自制 5 块连续路线（240 米）与模拟延迟/失败；真实目标数据、设备预算和浏览器帧间隔/GPU 内存未测。',
  startup: {
    realTargetDataPresent: false,
    targetDeviceBudgetKnown: false,
    missing: ['真实大地图整包/分块 GLB 对照', '目标设备与内存/网络预算', '真实跨块人工校正与地物归属清单'],
    syntheticFallback: '固定种子生成 5 块、240 米路线、跨边界建筑与共享道路边界；Node 驱动共用流送控制器',
  },
  data: syntheticRecord('c14-chunks', '自制连续多块路线与近/远 GLB', '米/字节/三角面', {
    chunkLengthM: CHUNK_LEN, chunkCount: CHUNK_COUNT, routeLengthM: ROUTE_LEN,
    objects: allObjectIds.length, straddlingBuilding: 'bldg-c2-straddle', seamDefects,
    glbSizes: Object.fromEntries(chunksMeta.map((c) => [c.id, { far: c.far.bytes, near: c.near.bytes }])),
    fullGlbBytes: fullPackageMeta.bytes,
  }),
  modes: { full: fullResult, preloadAll: preResult, onDemand: odResult },
  comparison: {
    firstWalkableMs: { full: fullResult.firstWalkableMs, preloadAll: preResult.firstWalkableMs, onDemand: odResult.firstWalkableMs },
    bytesTransferred: { full: fullResult.bytesTransferred, preloadAll: preResult.bytesTransferred, onDemand: odResult.afterReverse.bytesTransferred },
    peakResidentBytes: { full: fullResult.peakResidentBytes, preloadAll: preResult.peakResidentBytes, onDemand: odResult.peakResidentBytes },
    idleResidentBytesAfterUnload: { full: fullResult.idleResidentBytes, preloadAll: preResult.idleResidentBytes, onDemand: odResult.idleResidentBytesAtEnd },
    displayedTriangles: { full: fullResult.displayedTriangles, preloadAll: preResult.displayedTriangles, onDemand: odResult.resourceCurve.at(-1)?.displayedTriangles ?? null },
    frameIntervalMs: null,
    frameIntervalNote: '浏览器/WebGL 帧间隔未测：浏览器检查交互，Node 测逻辑与数据量。',
    recommendation: '按需加载在峰值常驻字节与卸载后占用上优于同时预载；若真实目标数据包不大且首屏预算允许，简单分块即可，引入 3D Tiles 前先测真实数据首屏/内存收益。',
  },
  checks,
  stopDecision: {
    triggeredPartially: true,
    reason: '缺少真实大地图整包/分块对照与目标设备预算，且浏览器帧间隔/显存未在本会话实测；按需流送仅以自制数据验证机制与失败恢复，不宣称真机性能达标。',
    nextMinimum: ['取得相同内容的真实整包与相邻分块 GLB', '记录目标设备、网络/离线缓存和可接受首帧/内存预算', '在浏览器或真机复测往返、失败恢复、帧间隔、GPU 内存与接缝'],
  },
  artifacts: {
    html: rel(htmlBuilt.path), htmlBytes: htmlBuilt.bytes,
    chunksJson: rel(resolve(OUT, 'chunks.json')),
    chunksDir: rel(resolve(OUT, 'chunks')),
    viewerData: rel(resolve(OUT, 'viewer-data.js')),
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  provenance: provenance({
    inputs: [syntheticRecord('c14-chunks', '自制裁样连续多块路线', '局部米制/GLB')],
    tools: toolVersions(), licenses: licenses(),
  }),
};
if (!Object.values(checks).every((v) => v === true || v === 'blocked-by-sandbox')) {
  console.error(JSON.stringify({ checks, fullResult, preResult, odResult, failureRecovery, jumpTest }, null, 2));
  throw new Error('C14 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C14.json'), summary);
console.log('C14 OK', JSON.stringify({
  firstWalkableMs: summary.comparison.firstWalkableMs,
  bytesTransferred: summary.comparison.bytesTransferred,
  peakResidentBytes: summary.comparison.peakResidentBytes,
  idleResidentBytes: summary.comparison.idleResidentBytesAfterUnload,
  unloadCount: odResult.totalUnloadCount, reloadCount: odResult.totalReloadCount,
  nearReplaceEvents: odResult.nearReplaceEvents,
  failureRecovery: { waitHint: failureRecovery.blocked.hint, failedHint: failureRecovery.failed.hint, continued: failureRecovery.continued.reached110 },
  jump: { forward: jumpTest.forward.finalPosition, back: jumpTest.back.finalPosition },
  browser: browserCheckValue,
  html: rel(htmlBuilt.path),
}));
