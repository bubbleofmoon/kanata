#!/usr/bin/env node
// 独立校验：核对原始摘要、独立重算路线长度、CityGML 计数、TFW 映射、离线 HTML 与交付清单。
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const require = createRequire(import.meta.url);
const sharp = require(path.join(ROOT, 'examples/sakura/node_modules/sharp'));
const RAW = path.join(ROOT, 'production/.scratch/raw');
const DATA = path.join(ROOT, 'docs/evidence/sources/data');
const DIST = path.join(ROOT, 'dist/source-audit');
const TEST_RESULTS = path.join(ROOT, 'test-results/source-audit');

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail: detail === undefined ? null : detail });
  if (!ok) console.error(`[verify] FAIL ${name}: ${JSON.stringify(detail)}`);
}
function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function sha256File(p) {
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}
function fail(message) {
  console.error('[verify] ' + message);
  process.exit(1);
}

// 独立 JS 投影实现（EPSG:6677，GRS80）与 Vincenty 测地线。
const A = 6378137.0;
const INVF = 298.257222101;
const F = 1 / INVF;
const E2 = F * (2 - F);
const K0 = 0.9999;
const LAT0 = (36.0 * Math.PI) / 180;
const LON0 = ((139 + 50 / 60) * Math.PI) / 180;
const DEG = Math.PI / 180;
function meridianArc(phi) {
  const e2 = E2, e4 = e2 * e2, e6 = e4 * e2;
  return A * (
    (1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
    ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
    ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
    ((35 * e6) / 3072) * Math.sin(6 * phi)
  );
}
function projectAbs(lat, lon) {
  const phi = lat * DEG, lam = lon * DEG;
  const n = A / Math.sqrt(1 - E2 * Math.sin(phi) ** 2);
  const t = Math.tan(phi);
  const eta2 = (E2 / (1 - E2)) * Math.cos(phi) ** 2;
  const at = (lam - LON0) * Math.cos(phi);
  const north = K0 * (meridianArc(phi) - meridianArc(LAT0)) + K0 * n * t * (
    at ** 2 / 2 +
    ((5 - t * t + 9 * eta2 + 4 * eta2 * eta2) * at ** 4) / 24 +
    ((61 - 58 * t * t + t ** 4 + 270 * eta2 - 330 * t * t * eta2) * at ** 6) / 720
  );
  const east = K0 * n * (
    at + ((1 - t * t + eta2) * at ** 3) / 6 +
    ((5 - 18 * t * t + t ** 4 + 14 * eta2 - 58 * t * t * eta2) * at ** 5) / 120
  );
  return { north, east };
}
const ORIGIN = { lat: 35.3066013, lon: 139.5020923 };
const ANCHOR = projectAbs(ORIGIN.lat, ORIGIN.lon);
function toLocal(lon, lat) {
  const p = projectAbs(lat, lon);
  return { x: p.east - ANCHOR.east, z: -(p.north - ANCHOR.north) };
}
function vincenty(lat1, lon1, lat2, lon2) {
  const a = A, f = F, b = (1 - f) * a;
  const phi1 = lat1 * DEG, phi2 = lat2 * DEG, L = (lon2 - lon1) * DEG;
  const U1 = Math.atan((1 - f) * Math.tan(phi1));
  const U2 = Math.atan((1 - f) * Math.tan(phi2));
  const sinU1 = Math.sin(U1), cosU1 = Math.cos(U1), sinU2 = Math.sin(U2), cosU2 = Math.cos(U2);
  let lam = L, lamPrev = 0, sinSigma = 0, cosSigma = 0, sigma = 0, sinAlpha = 0, cos2Alpha = 0, cos2SigmaM = 0;
  for (let i = 0; i < 200; i++) {
    const sinLam = Math.sin(lam), cosLam = Math.cos(lam);
    sinSigma = Math.sqrt((cosU2 * sinLam) ** 2 + (cosU1 * sinU2 - sinU1 * cosU2 * cosLam) ** 2);
    if (sinSigma === 0) return 0;
    cosSigma = sinU1 * sinU2 + cosU1 * cosU2 * cosLam;
    sigma = Math.atan2(sinSigma, cosSigma);
    sinAlpha = (cosU1 * cosU2 * sinLam) / sinSigma;
    cos2Alpha = 1 - sinAlpha * sinAlpha;
    cos2SigmaM = cos2Alpha !== 0 ? cosSigma - (2 * sinU1 * sinU2) / cos2Alpha : 0;
    const C = (f / 16) * cos2Alpha * (4 + f * (4 - 3 * cos2Alpha));
    lamPrev = lam;
    lam = L + (1 - C) * f * sinAlpha * (sigma + C * sinSigma * (cos2SigmaM + C * cosSigma * (-1 + 2 * cos2SigmaM ** 2)));
    if (Math.abs(lam - lamPrev) < 1e-13) break;
  }
  const u2 = (cos2Alpha * (a * a - b * b)) / (b * b);
  const Am = 1 + (u2 / 16384) * (4096 + u2 * (-768 + u2 * (320 - 175 * u2)));
  const Bm = (u2 / 1024) * (256 + u2 * (-128 + u2 * (74 - 47 * u2)));
  const dSigma = Bm * sinSigma * (
    cos2SigmaM + (Bm / 4) * (
      cosSigma * (-1 + 2 * cos2SigmaM ** 2) -
      (Bm / 6) * cos2SigmaM * (-3 + 4 * sinSigma ** 2) * (-3 + 4 * cos2SigmaM ** 2)
    )
  );
  return b * Am * (sigma - dSigma);
}

async function main() {
  fs.mkdirSync(TEST_RESULTS, { recursive: true });
  const config = readJson(path.join(ROOT, 'production/source-audit/config/sources.json'));
  const receipt = readJson(path.join(RAW, 'source-receipt.json'));
  const receiptByFile = Object.fromEntries(receipt.files.map((f) => [f.file, f]));
  const manifest = readJson(path.join(ROOT, 'production/inputs/source-manifest.json'));
  const manifestExpected = Object.fromEntries(
    manifest.rawSources.map((s) => [s.expectedFile, s.expectedSha256])
  );
  const sources = readJson(path.join(DATA, 'sources.json'));
  for (const src of config.rawSources) {
    const p = path.join(RAW, src.file);
    const hash = sha256File(p);
    const size = fs.statSync(p).size;
    check(`raw:${src.file}:receipt`, receiptByFile[src.file].sha256 === hash && receiptByFile[src.file].size === size, { hash, size });
    if (manifestExpected[src.file]) {
      check(`raw:${src.file}:manifest`, manifestExpected[src.file] === hash, { expected: manifestExpected[src.file], hash });
    }
    const ev = sources.rawFiles.find((f) => f.file.endsWith('/' + src.file));
    check(`raw:${src.file}:evidence`, ev && ev.sha256 === hash && ev.bytes === size, ev && { evHash: ev.sha256, hash });
  }
  check('origin:epsg6677-matches-manifest-origin', Math.abs(ANCHOR.east - (-30122.206285009186)) < 1e-4 && Math.abs(ANCHOR.north - (-76876.36540315981)) < 1e-4, { anchor: ANCHOR });

  // 独立重建 OSM 路线。
  const routeEv = readJson(path.join(DATA, 'route.json'));
  const osmDoc = readJson(path.join(RAW, 'osm-way-165632713.json'));
  const nodes = Object.fromEntries(osmDoc.elements.filter((e) => e.type === 'node').map((e) => [e.id, e]));
  const way = osmDoc.elements.find((e) => e.type === 'way' && e.id === 165632713);
  const expectedIds = [6282054869, 6717865188, 4347526780, 4347526786, 3937277730];
  const ci = way.nodes.indexOf(3937261506);
  const ei = way.nodes.indexOf(6282054869);
  const seq = way.nodes.slice(ci + 1, ei + 1).reverse();
  check('route:sequence-from-way-ids', JSON.stringify(seq) === JSON.stringify(expectedIds), seq);
  check('route:origin-node-outside-walkable', !seq.includes(3937261506), { crossing: 3937261506 });
  const jsPoints = seq.map((id) => ({ id, ...nodes[id], ...toLocal(nodes[id].lon, nodes[id].lat) }));
  let gridLen = 0, geoLen = 0;
  for (let i = 0; i < jsPoints.length - 1; i++) {
    const a = jsPoints[i], b = jsPoints[i + 1];
    gridLen += Math.hypot(b.x - a.x, b.z - a.z);
    geoLen += vincenty(a.lat, a.lon, b.lat, b.lon);
  }
  const evRec = routeEv.reconstruction;
  check('route:js-grid-length-matches-evidence', Math.abs(gridLen - evRec.lengthGridMetres) < 1e-6, { js: gridLen, py: evRec.lengthGridMetres });
  check('route:js-geodesic-length-matches-evidence', Math.abs(geoLen - evRec.lengthGeodesicMetres) < 1e-6, { js: geoLen, py: evRec.lengthGeodesicMetres });
  check('route:length-matches-reference', Math.abs(geoLen - evRec.referenceLengthMetres) < 0.002, { js: geoLen, ref: evRec.referenceLengthMetres });
  check('route:points-match-evidence', jsPoints.every((p, i) => Math.abs(p.x - evRec.points[i].x) < 1e-9 && Math.abs(p.z - evRec.points[i].z) < 1e-9), null);
  check('route:reorder-invariant', routeEv.reorderTest.canonicalEqual === true && routeEv.reorderTest.canonicalHashBefore === routeEv.reorderTest.canonicalHashAfter, routeEv.reorderTest);
  check('route:broken-link-detected', routeEv.brokenTests.brokenLink.status === 'broken' && routeEv.brokenTests.brokenLink.usable === false && routeEv.brokenTests.brokenLink.brokenLinks.length > 0, routeEv.brokenTests.brokenLink);
  check('route:missing-node-detected', routeEv.brokenTests.missingNodeRecord.status === 'broken' && routeEv.brokenTests.missingNodeRecord.usable === false, routeEv.brokenTests.missingNodeRecord);
  const snapRoute = readJson(path.join(ROOT, 'examples/kamakura/data/kamakura.json'));
  check('route:snapshot-path-lonlat-equals-raw', snapRoute.path.every((p, i) => Math.abs(p[0] - jsPoints[i].lon) < 1e-12 && Math.abs(p[1] - jsPoints[i].lat) < 1e-12), null);

  // 格网/地形证据一致性。
  const terrain = readJson(path.join(DATA, 'terrain.json'));
  const model = readJson(path.join(DIST, 'model.json'));
  check('terrain:profile-five-points', terrain.profileTable.length === 5 && terrain.profileTable.every((p) => Number.isFinite(p.rawBilinearHeight)), terrain.profileTable.length);
  check('terrain:raw-not-equal-snapshot', terrain.profileSummary.maxAbsDiffMetres > 0.01, terrain.profileSummary.maxAbsDiffMetres);
  check('terrain:missing-policy', terrain.samplingPolicy.includes('缺') && terrain.samplingPolicy.includes('不填 0'), terrain.samplingPolicy);
  const blank = terrain.missingCellAnomalySamples.blankCell;
  check('terrain:blank-cell-returns-missing-not-zero', blank.afterHeight === null && blank.afterStatus === 'missing' && blank.afterReason === 'absent-cell' && blank.zeroFillApplied === false, blank);
  const sentinel = terrain.missingCellAnomalySamples.sentinelFlag;
  check('terrain:sentinel-flag-returns-missing', sentinel.afterHeight === null && sentinel.afterReason === 'sentinel-flag--9999', sentinel);
  check('terrain:snapshot-center-total-covers-grid', terrain.snapshotComparison.snapshotValidCells + terrain.snapshotComparison.snapshotNullCells === 129 * 111, terrain.snapshotComparison);
  check('terrain:raw-grid-stats', terrain.stats.totalRecords === 1724752 && terrain.stats.flagCounts['-9999'] === 22071 && terrain.stats.absentRecords === 575248, terrain.stats);
  check('terrain:overlay-sizes', terrain.overlay.width === 601 && terrain.overlay.height === 641 && terrain.overlay.elevationMetres.max > terrain.overlay.elevationMetres.min, terrain.overlay);
  check('model:degrees/units', model.coordinateSystem.horizontalUnit === 'metre' && model.coordinateSystem.axes.includes('X=east') && model.coordinateSystem.axes.includes('Z=south'), model.coordinateSystem);

  // 正射/TFW 元数据与图像产物。
  const orthoMeta = readJson(path.join(DATA, 'ortho.json'));
  const orthoCrop = readJson(path.join(DIST, 'ortho-crop.json'));
  const tfw = orthoCrop.tfw;
  const expectedCol = (ANCHOR.east - tfw.centerUpperLeftX) / tfw.pixelSizeX;
  const expectedRow = (ANCHOR.north - tfw.centerUpperLeftY) / tfw.pixelSizeY;
  check('ortho:anchor-pixel-matches-docs', Math.round(expectedCol) === 3511 && Math.round(expectedRow) === 1505, { col: expectedCol, row: expectedRow });
  check('ortho:tfw-resolution', tfw.resolutionMetres === 0.25 && tfw.pixelSizeY === -0.25, tfw);
  check('ortho:tiff-metadata', orthoCrop.tiff.width === 4000 && orthoCrop.tiff.height === 3000 && orthoCrop.tiff.channels === 3 && orthoCrop.tiff.format === 'tiff', orthoCrop.tiff);
  const cropPx = orthoCrop.crop.pixelBounds;
  const expXmin = tfw.centerUpperLeftX + tfw.pixelSizeX * (cropPx.left - 0.5) - ANCHOR.east;
  const expXmax = tfw.centerUpperLeftX + tfw.pixelSizeX * (cropPx.rightExclusive - 0.5) - ANCHOR.east;
  const expZmin = ANCHOR.north - (tfw.centerUpperLeftY + tfw.pixelSizeY * (cropPx.top - 0.5));
  const expZmax = ANCHOR.north - (tfw.centerUpperLeftY + tfw.pixelSizeY * (cropPx.bottomExclusive - 0.5));
  const cb = orthoCrop.crop.boundsLocal;
  check('ortho:crop-bounds-from-tfw', Math.abs(expXmin - cb.xmin) < 1e-6 && Math.abs(expXmax - cb.xmax) < 1e-6 && Math.abs(expZmin - cb.zmin) < 1e-6 && Math.abs(expZmax - cb.zmax) < 1e-6, { exp: [expXmin, expXmax, expZmin, expZmax], cb });
  check('ortho:not-independent-gcp', orthoMeta.registration.isIndependentGroundControl === false, orthoMeta.registration);
  check('ortho:dsm-absent', orthoMeta.dsm.available === false && orthoMeta.featureHeightCandidate.status === 'not_tested', orthoMeta.dsm);
  const cropImgMeta = await sharp(path.join(DIST, 'ortho-crop.webp')).metadata();
  check('ortho:crop-webp-dimensions', cropImgMeta.width === cropPx.width && cropImgMeta.height === cropPx.height, { w: cropImgMeta.width, h: cropImgMeta.height });
  const elevImgMeta = await sharp(path.join(DIST, 'terrain-elevation.webp')).metadata();
  const slopeImgMeta = await sharp(path.join(DIST, 'terrain-slope.webp')).metadata();
  check('ortho:overlay-webp-dimensions', elevImgMeta.width === terrain.overlay.width && elevImgMeta.height === terrain.overlay.height && slopeImgMeta.width === terrain.overlay.width && slopeImgMeta.height === terrain.overlay.height, { elev: [elevImgMeta.width, elevImgMeta.height], slope: [slopeImgMeta.width, slopeImgMeta.height] });

  // CityGML 原文独立核对。
  const buildings = readJson(path.join(DATA, 'buildings.json'));
  const gml = fs.readFileSync(path.join(RAW, '52397460_bldg_6697_op.gml'), 'utf8');
  const buildingIds = [...gml.matchAll(/<bldg:Building gml:id="([^"]+)"/g)].map((m) => m[1]);
  check('gml:662-buildings', buildingIds.length === 662 && new Set(buildingIds).size === 662, { count: buildingIds.length, unique: new Set(buildingIds).size });
  const rawIdSet = new Set(buildingIds);
  check('gml:minus9999-count', (gml.match(/<bldg:measuredHeight uom="m">-9999<\/bldg:measuredHeight>/g) || []).length === 13, null);
  check('gml:lod2-count', (gml.match(/<bldg:lod2Solid>/g) || []).length === 96, null);
  const targetStart = gml.indexOf('gml:id="bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc"');
  const targetEnd = gml.indexOf('</bldg:Building>', targetStart);
  const targetSnippet = gml.slice(targetStart, targetEnd);
  check('gml:target-minus9999-and-3m', targetSnippet.includes('<bldg:measuredHeight uom="m">-9999</bldg:measuredHeight>') && targetSnippet.includes('16.218') && targetSnippet.includes('19.218'), null);
  const targetEv = buildings.targetMissingBuilding;
  check('gml:target-evidence', targetEv.measuredHeightRaw === '-9999' && targetEv.lod1Base === 16.218 && targetEv.lod1Top === 19.218 && Math.abs(targetEv.geometryHeight - 3.0) < 1e-9 && targetEv.inferred === true && targetEv.snapshotIncludesTarget === false, targetEv);
  check('buildings:circle-33-valid-32-range', buildings.circle100m.count === 33 && buildings.circle100m.validMeasuredHeightCount === 32 && buildings.circle100m.measuredHeightRange[0] === 3.8 && buildings.circle100m.measuredHeightRange[1] === 15.9, buildings.circle100m);
  check('buildings:circle-record-ids-in-raw', buildings.circle100m.records.every((b) => rawIdSet.has(b.id)) && buildings.circle100m.records.length === 33, null);
  const snapPlateau = readJson(path.join(ROOT, 'examples/kamakura/data/plateau.json'));
  const snapIds = snapPlateau.buildings.map((b) => b.id);
  check('buildings:snapshot71-all-found-raw', snapIds.length === 71 && snapIds.every((id) => rawIdSet.has(id)), { count: snapIds.length });
  check('buildings:snapshot71-evidence', buildings.snapshot71Comparison.idsFoundInRaw === 71 && buildings.snapshot71Comparison.snapshotInsideRaw100mCircle === 32 && buildings.snapshot71Comparison.rawCircle33NotInSnapshot.includes('bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc'), buildings.snapshot71Comparison);
  check('buildings:all-closed-and-manifold', buildings.summary.footprintClosedCount === 662 && buildings.summary.shellManifoldCount === 662 && buildings.summary.rejectedCount === 0, buildings.summary);
  check('buildings:research-checks-all-match', buildings.researchChecks.every((c) => c.match === true), buildings.researchChecks.filter((c) => !c.match));
  const anomalies = readJson(path.join(DATA, 'anomalies.json'));
  check('anomalies:all-detected', anomalies.rows.length >= 8 && anomalies.rows.every((r) => r.detected === true), anomalies.rows.map((r) => [r.id, r.detected]));
  const byAnom = Object.fromEntries(anomalies.rows.map((r) => [r.id, r]));
  check('anomalies:missing-license-excluded-neighbor-kept', byAnom['missing-license-object'].sample.unlicensedIdInAccepted === false && byAnom['missing-license-object'].sample.legalNeighbor && byAnom['missing-license-object'].sample.legalNeighbor.license && byAnom['missing-license-object'].sample.legalNeighbor.attribution && byAnom['missing-license-object'].sample.restoreEqualsBaseline === true, byAnom['missing-license-object'].sample);
  check('anomalies:unknown-source-excluded', byAnom['unknown-source-object'].sample.unknownIdInAccepted === false && byAnom['unknown-source-object'].sample.legalNeighborIncluded === true && byAnom['unknown-source-object'].sample.restoreEqualsBaseline === true, byAnom['unknown-source-object'].sample);
  check('anomalies:missing-face-rejected', byAnom['missing-lod1-face'].sample.validationStatus === 'rejected' && byAnom['missing-lod1-face'].sample.legalNeighborIncluded === true && byAnom['missing-lod1-face'].sample.restoreEqualsBaseline === true, byAnom['missing-lod1-face'].sample);
  check('anomalies:bad-height-degraded', byAnom['bad-building-height'].sample.measuredHeightStatus === 'invalid-out-of-range' && byAnom['bad-building-height'].sample.inferred === true && byAnom['bad-building-height'].sample.includedInDeliverable === true, byAnom['bad-building-height'].sample);
  check('anomalies:two-rebuild-zero-diff', anomalies.twoRebuildComparison.equal === true && anomalies.twoRebuildComparison.normalizedDiffCount === 0, anomalies.twoRebuildComparison);
  check('model:deliverable-33-valid', model.buildings.count === 33 && model.buildings.buildings.every((b) => b.license && b.attribution && b.footprintClosed && b.sourceRecord), model.buildings.count);

  // HTML 离线结构与数据一致性。
  const htmlPath = path.join(DIST, 'kamakura-source-audit.html');
  const html = fs.readFileSync(htmlPath, 'utf8');
  const requiredStrings = [
    '© OpenStreetMap contributors',
    '出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。',
    'データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0',
    'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc',
    'DSM',
    '不是独立地面控制点',
  ];
  check('html:required-attribution-and-inference', requiredStrings.every((s) => html.includes(s)), requiredStrings.filter((s) => !html.includes(s)));
  const forbiddenPatterns = [
    /<script[^>]+src=/i,
    /<link[^>]+href=["']https?:/i,
    /<img[^>]+src=["']https?:/i,
    /\bfetch\s*\(/,
    /\bXMLHttpRequest\b/,
    /\bWebSocket\b/,
    /\bEventSource\b/,
    /\bimport\s*\(/,
  ];
  check('html:no-external-resource-loading', forbiddenPatterns.every((re) => !re.test(html)), forbiddenPatterns.filter((re) => re.test(html)).map(String));
  check('html:embedded-webp-images', (html.match(/data:image\/webp;base64,/g) || []).length >= 3, (html.match(/data:image\/webp;base64,/g) || []).length);
  check('html:toggles-present', ['layer-buildings-raw', 'layer-road', 'layer-grid-elev', 'layer-grid-slope', 'layer-buildings-snapshot'].every((id) => html.includes(`data-target="${id}"`)), null);
  const viewerMatch = html.match(/<script id="viewer-data" type="application\/json">([\s\S]*?)<\/script>/);
  check('html:viewer-data-json', Boolean(viewerMatch), null);
  let viewerData = null;
  if (viewerMatch) {
    viewerData = JSON.parse(viewerMatch[1]);
    check('html:viewer-data-matches-model', viewerData.buildingsRaw.length === 33 && viewerData.buildingsSnapshot.length === 71 && viewerData.profile.length === 5 && viewerData.targetId === 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc' && viewerData.route.lengthGeodesicMetres === routeEv.reconstruction.lengthGeodesicMetres, { raw: viewerData.buildingsRaw.length, snap: viewerData.buildingsSnapshot.length });
  }
  const htmlWithoutData = html.replace(
    /<script id="viewer-data" type="application\/json">[\s\S]*?<\/script>/,
    ''
  );
  const scripts = [...htmlWithoutData.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/g)]
    .map((m) => m[1])
    .filter((s) => s.trim().length > 0);
  let jsSyntaxOk = scripts.length > 0;
  let jsSyntaxError = null;
  for (const s of scripts) {
    try { new vm.Script(s, { filename: 'kamakura-source-audit.inline.js' }); } catch (e) { jsSyntaxOk = false; jsSyntaxError = String(e); }
  }
  check('html:inline-js-syntax', jsSyntaxOk, jsSyntaxError);
  const htmlHasLinks = /<a\s[^>]*href=/i.test(html);
  check('html:no-anchor-network-needed', !htmlHasLinks, null);

  // 产物清单与哈希。
  const artifactFiles = [
    'kamakura-source-audit.html',
    'model.json',
    'ortho-crop.webp',
    'terrain-elevation.webp',
    'terrain-slope.webp',
    'ortho-crop.json',
  ];
  const artifacts = artifactFiles.map((f) => {
    const p = path.join(DIST, f);
    return { file: `dist/source-audit/${f}`, bytes: fs.statSync(p).size, sha256: sha256File(p) };
  });
  const manifestOut = {
    schema: 1,
    artifacts,
    note: '小范围离线产物；原始文件与完整影像不在产物中。',
  };
  fs.writeFileSync(path.join(DIST, 'manifest.json'), JSON.stringify(manifestOut, null, 2) + '\n', 'utf8');
  const artifactsDoc = {
    schema: 1,
    generatedBy: 'tools/verify_outputs.mjs',
    artifacts: [...manifestOut.artifacts, { file: 'dist/source-audit/manifest.json', bytes: fs.statSync(path.join(DIST, 'manifest.json')).size, sha256: sha256File(path.join(DIST, 'manifest.json')) }],
    orthoImage: orthoCrop,
    offlineCheck: {
      externalResourcePatternsChecked: forbiddenPatterns.map(String),
      requiredAttributionPresent: true,
      inlineJsSyntaxOk: jsSyntaxOk,
      headlessBrowserScreenshot: 'not_run',
      note: '未启动图形界面浏览器；已检查单文件无外部资源引用、内联脚本语法与数据一致性。',
    },
    verification: {
      checkCount: checks.length,
      failedCount: checks.filter((c) => !c.ok).length,
      passed: checks.every((c) => c.ok),
    },
  };
  fs.writeFileSync(path.join(DATA, 'artifacts.json'), JSON.stringify(artifactsDoc, null, 2) + '\n', 'utf8');
  const result = {
    schema: 1,
    checkCount: checks.length,
    failedCount: checks.filter((c) => !c.ok).length,
    passed: checks.every((c) => c.ok),
    checks,
  };
  fs.writeFileSync(path.join(TEST_RESULTS, 'verify.json'), JSON.stringify(result, null, 2) + '\n', 'utf8');
  if (!result.passed) fail(`${result.failedCount}/${result.checkCount} 项校验失败`);
  console.log(`[verify] ${result.checkCount} 项检查全部通过`);
}

main().catch((e) => fail(e.stack || String(e)));
