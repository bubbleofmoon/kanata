#!/usr/bin/env node
// 原始来源接收与核对流程。
// 当前环境不下载外部资料；维护者把公开原始文件放入 --raw-dir 后运行本脚本，
// 脚本核对摘要、节点 ID/连通关系、异常建筑与快照差异，不伪造缺失数据。

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PROD_ROOT, readJson, writeJson, sha256File } from './lib/node-utils.mjs';
import { lonLatToLocal } from '../src/geo.js';

function parseArgs(argv) {
  const args = { rawDir: path.join(PROD_ROOT, 'inputs', 'raw'), out: null, requireAll: false };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--raw-dir') args.rawDir = path.resolve(argv[++i]);
    else if (a === '--out') args.out = path.resolve(argv[++i]);
    else if (a === '--require-all') args.requireAll = true;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

const EXPECTED_NODES_NORTH_TO_SOUTH = [
  { id: 6282054869, indexFromHilltop: 0 },
  { id: 6717865188, indexFromHilltop: 1 },
  { id: 4347526780, indexFromHilltop: 2 },
  { id: 4347526786, indexFromHilltop: 3 },
  { id: 3937277730, indexFromHilltop: 4 },
];
const ORIGIN_NODE_ID = 3937261506;

function findOsmFile(dir) {
  for (const name of ['osm-way-165632713.json', 'osm.json', 'overpass.json']) {
    const p = path.join(dir, name);
    if (fs.existsSync(p)) return p;
  }
  return null;
}

function verifyOsm(file, snapshotPath) {
  const raw = readJson(file);
  const elements = Array.isArray(raw.elements) ? raw.elements : [];
  const nodes = new Map();
  const ways = new Map();
  for (const el of elements) {
    if (el.type === 'node') nodes.set(el.id, el);
    else if (el.type === 'way') ways.set(el.id, el);
  }
  const way = ways.get(165632713);
  const report = {
    id: 'osm-way-165632713',
    file,
    sha256: sha256File(file),
    status: 'checked',
    nodeCount: nodes.size,
    wayFound: !!way,
    nodeIdChecks: [],
    connectivity: null,
    snapshotComparison: null,
    errors: [],
  };
  if (!way) {
    report.errors.push('way-165632713-not-found');
    report.status = 'failed';
    return report;
  }
  const wayNodes = way.nodes ?? [];
  const positions = EXPECTED_NODES_NORTH_TO_SOUTH.map((n) => ({
    ...n,
    wayIndex: wayNodes.indexOf(n.id),
    node: nodes.get(n.id) ?? null,
  }));
  for (const p of positions) {
    const ok = p.wayIndex >= 0 && p.node && typeof p.node.lat === 'number' && typeof p.node.lon === 'number';
    report.nodeIdChecks.push({
      id: p.id,
      indexFromHilltop: p.indexFromHilltop,
      presentInWay: p.wayIndex >= 0,
      wayIndex: p.wayIndex,
      node: p.node ? { lat: p.node.lat, lon: p.node.lon, version: p.node.version ?? null, timestamp: p.node.timestamp ?? null } : null,
      ok,
    });
    if (!ok) report.errors.push(`expected-node-missing:${p.id}`);
  }
  // 从坡顶往南，在 way 节点序列中应连续递减（way 原始顺序由南向北）。
  const idxs = positions.map((p) => p.wayIndex);
  let contiguous = idxs.every((v, i) => v >= 0 && (i === 0 || idxs[i - 1] - v === 1));
  const originIndex = wayNodes.indexOf(ORIGIN_NODE_ID);
  const originNode = nodes.get(ORIGIN_NODE_ID) ?? null;
  const originOutsideWalkable = originIndex >= 0 && idxs.every(i => i >= 0) &&
    (originIndex < Math.min(...idxs) || originIndex > Math.max(...idxs));
  const originAdjacent = originIndex >= 0 && Math.abs(originIndex - idxs[4]) === 1;
  report.connectivity = {
    wayNodeCount: wayNodes.length,
    walkableNodeIndicesDescending: idxs,
    contiguousNorthToSouth: contiguous,
    originNodeId: ORIGIN_NODE_ID,
    originNodePresent: originIndex >= 0,
    originWayIndex: originIndex,
    originNode: originNode ? { lat: originNode.lat, lon: originNode.lon } : null,
    originOutsideWalkable,
    originAdjacentToWalkableEnd: originAdjacent,
  };
  if (!contiguous) report.errors.push('walkable-nodes-not-contiguous');
  if (!originOutsideWalkable) report.errors.push('origin-inside-walkable-range');
  if (snapshotPath && fs.existsSync(snapshotPath)) {
    const snap = readJson(snapshotPath);
    const snapPath = snap.path ?? [];
    const diffs = positions.map((p, i) => {
      if (!p.node) return null;
      const local = lonLatToLocal(p.node.lon, p.node.lat);
      const snapLocal = lonLatToLocal(snapPath[i]?.[0], snapPath[i]?.[1]);
      return {
        indexFromHilltop: i,
        nodeId: p.id,
        lat: p.node.lat,
        lon: p.node.lon,
        snapshotLat: snapPath[i]?.[1] ?? null,
        snapshotLon: snapPath[i]?.[0] ?? null,
        planarDifferenceMetres:
          snapPath[i] && p.node ? Math.hypot(local.x - snapLocal.x, local.z - snapLocal.z) : null,
      };
    });
    report.snapshotComparison = {
      snapshotHasNodeIds: Array.isArray(snap.nodeIds) || (Array.isArray(snap.path) && typeof snap.path[0] === 'object' && snap.path[0] !== null && 'node' in snap.path[0]),
      expectedOrderMatchesSnapshot: diffs.every((d) => d && d.planarDifferenceMetres != null && d.planarDifferenceMetres < 0.05),
      diffs,
    };
    if (!report.snapshotComparison.expectedOrderMatchesSnapshot) report.errors.push('snapshot-path-order-or-coordinates-differ');
  }
  report.status = report.errors.length ? 'failed' : 'ok';
  return report;
}

function verifyGml(file, rawDir, snapshotPath) {
  const expected = '109e4299a8ea1b27f99e63582b1a474e1ac811890b0791d622d619d6ed3a8cfd';
  const actual = sha256File(file);
  const text = fs.readFileSync(file, 'utf8');
  const targetId = 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc';
  const targetIdx = text.indexOf(targetId);
  const buildingMatches = text.match(/<bldg:Building\b/g) ?? [];
  const lod2Matches = text.match(/lod2/i) ?? [];
  const targetSnippet = targetIdx >= 0 ? text.slice(targetIdx, targetIdx + 5000) : '';
  const targetHasHeight = targetIdx >= 0 && /-9999/.test(targetSnippet);
  const snapshot = snapshotPath && fs.existsSync(snapshotPath) ? readJson(snapshotPath) : null;
  const snapshotIds = new Set((snapshot?.buildings ?? []).map((b) => b.id));
  const report = {
    id: 'plateau-2024-bldg-gml',
    file,
    sha256: actual,
    expectedSha256: expected,
    hashMatch: actual === expected,
    status: actual === expected ? 'checked' : 'hash-mismatch',
    buildingElementCount: buildingMatches.length,
    lod2TokenCount: lod2Matches.length,
    targetBuilding: {
      id: targetId,
      foundInGml: targetIdx >= 0,
      measuredHeightMinus9999Found: targetHasHeight,
      presentInSnapshot: snapshotIds.has(targetId),
      snapshotDisposition: snapshotIds.has(targetId) ? 'present' : 'absent-from-snapshot-needs-documented-rejection-or-fallback',
    },
    notes: [
      'GML 摘要与 input-checks 记录比对；若公开包更新导致不一致，记录下载日期与差异再决定是否升级整组基线。',
      '目标建筑 -9999 属性高度与 LOD1 上下差 3 米不得作为有效实测属性；正式导入应保留拒收或回退依据。',
    ],
    errors: [],
  };
  if (!report.hashMatch) report.errors.push('gml-sha256-mismatch');
  if (!report.targetBuilding.foundInGml) report.errors.push('target-building-not-found');
  if (report.targetBuilding.foundInGml && !snapshotIds.has(targetId)) {
    report.snapshotDifference = 'snapshot-dropped-target-building-without-rejection-record';
  }
  if (report.errors.length && report.status === 'checked') report.status = 'failed';
  return report;
}

function verifyTerrainZip(file) {
  const expected = 'ed514bbb72e625770b5c092829063572209ea94280c5f4304077397d0bc30269';
  const actual = sha256File(file);
  return {
    id: 'kanagawa-grid-2021-09md5232',
    file,
    sha256: actual,
    expectedSha256: expected,
    hashMatch: actual === expected,
    status: actual === expected ? 'checked' : 'hash-mismatch',
    note: 'ZIP 摘要核对通过后，可按 README 解压 0.5 米格网 CSV，重采样到 2 米分米格网并与快照逐格比较。',
    errors: actual === expected ? [] : ['zip-sha256-mismatch'],
  };
}

export function runRawIntake({ rawDir, manifestPath = null, snapshotDir = null } = {}) {
  const inputDir = path.join(PROD_ROOT, 'inputs');
  const manifest = readJson(manifestPath ?? path.join(inputDir, 'source-manifest.json'));
  const snapDir = snapshotDir ?? path.join(inputDir, 'snapshot');
  const report = {
    schema: 1,
    tool: 'raw-intake',
    rawDir,
    status: 'awaiting-raw-files',
    checkedAtUtc: new Date().toISOString(),
    sources: [],
    missing: [],
    snapshotDir: snapDir,
    notes: [
      '本工具只读取本地原始文件，不下载、不登录、不上传。',
      '公开链接与预期摘要来自 docs/research/input-checks.md；若原始文件更新，按摘要差异记录后决定是否升级整组基线。',
    ],
    errors: [],
  };
  const osmFile = findOsmFile(rawDir);
  const gmlFile = path.join(rawDir, '52397460_bldg_6697_op.gml');
  const zipFile = path.join(rawDir, '09MD5232.zip');
  if (osmFile) report.sources.push(verifyOsm(osmFile, path.join(snapDir, 'kamakura.json')));
  else report.missing.push({ id: 'osm-way-165632713', expectedFile: 'osm-way-165632713.json', sourceUrl: manifest.rawSources.find((r) => r.id === 'osm-way-165632713')?.sourceUrl });
  if (fs.existsSync(gmlFile)) report.sources.push(verifyGml(gmlFile, rawDir, path.join(snapDir, 'plateau.json')));
  else report.missing.push({ id: 'plateau-2024-bldg-gml', expectedFile: '52397460_bldg_6697_op.gml', sourceUrl: manifest.rawSources.find((r) => r.id === 'plateau-2024-bldg-gml')?.sourceUrl });
  if (fs.existsSync(zipFile)) report.sources.push(verifyTerrainZip(zipFile));
  else report.missing.push({ id: 'kanagawa-grid-2021-09md5232', expectedFile: '09MD5232.zip', sourceUrl: manifest.rawSources.find((r) => r.id === 'kanagawa-grid-2021-09md5232')?.sourceUrl });
  const failed = report.sources.some((s) => s.status !== 'checked' && s.status !== 'ok');
  if (failed) report.status = 'failed';
  else if (report.missing.length === 0) report.status = 'checked';
  else report.status = 'awaiting-raw-files';
  for (const s of report.sources) report.errors.push(...(s.errors ?? []).map((e) => `${s.id}:${e}`));
  return report;
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('用法: node tools/raw-intake.mjs [--raw-dir production/inputs/raw] [--out path] [--require-all]');
    return;
  }
  const report = runRawIntake({ rawDir: args.rawDir });
  if (args.out) writeJson(args.out, report);
  console.log(JSON.stringify({ status: report.status, sources: report.sources.map((s) => ({ id: s.id, status: s.status })), missing: report.missing.map((m) => m.id), errors: report.errors }, null, 2));
  if (args.requireAll && report.status !== 'checked') process.exitCode = 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
