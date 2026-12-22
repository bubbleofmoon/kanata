#!/usr/bin/env node
// 生成单文件离线核查可视化 HTML（不引用任何外部脚本、字体、地图瓦片或在线影像）。
// 读取 docs/evidence/sources/data、dist/source-audit/model.json 与小范围裁切产物。
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '../../..');
const DATA = path.join(ROOT, 'docs/evidence/sources/data');
const DIST = path.join(ROOT, 'dist/source-audit');

function readJson(p) {
  return JSON.parse(fs.readFileSync(p, 'utf8'));
}
function fail(message) {
  console.error('[build_viewer] ' + message);
  process.exit(1);
}
function esc(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
function dataUri(file) {
  const p = path.join(DIST, file);
  if (!fs.existsSync(p)) fail(`缺少产物 ${file}；请先运行 prepare_ortho.mjs`);
  const ext = path.extname(file).slice(1);
  const mime = ext === 'webp' ? 'image/webp' : ext === 'png' ? 'image/png' : 'image/jpeg';
  return `data:${mime};base64,` + fs.readFileSync(p).toString('base64');
}
function ringPath(ring) {
  if (!ring || !ring.length) return '';
  return (
    'M' +
    ring.map((p) => `${Number(p[0]).toFixed(3)} ${Number(p[1]).toFixed(3)}`).join(' L ') +
    ' Z'
  );
}
function footprintPath(exterior, holes) {
  return [...(exterior || []), ...(holes || [])].map(ringPath).filter(Boolean).join(' ');
}
function fmt(v, digits = 2) {
  return v === null || v === undefined || Number.isNaN(Number(v))
    ? '缺值'
    : Number(v).toFixed(digits);
}

async function main() {
  for (const f of [
    'ortho-crop.webp',
    'terrain-elevation.webp',
    'terrain-slope.webp',
    'ortho-crop.json',
    'model.json',
  ]) {
    if (!fs.existsSync(path.join(DIST, f))) fail(`缺少 dist/source-audit/${f}`);
  }
  const buildings = readJson(path.join(DATA, 'buildings.json'));
  const route = readJson(path.join(DATA, 'route.json'));
  const terrain = readJson(path.join(DATA, 'terrain.json'));
  const ortho = readJson(path.join(DATA, 'ortho.json'));
  const anomalies = readJson(path.join(DATA, 'anomalies.json'));
  const sources = readJson(path.join(DATA, 'sources.json'));
  const model = readJson(path.join(DIST, 'model.json'));
  const orthoCrop = readJson(path.join(DIST, 'ortho-crop.json'));
  const snapshotPlateau = readJson(path.join(ROOT, 'examples/kamakura/data/plateau.json'));

  const bounds = model.terrain.cropBoundsLocal;
  const overlayBounds = orthoCrop.overlays.elevation.boundsLocal;
  const elevMeta = orthoCrop.overlays.elevation.meta;
  const slopeMeta = orthoCrop.overlays.slope.meta;
  const distanceMap = {};
  for (const e of buildings.circle100m.edgeDistances) {
    distanceMap[e.id] = e;
  }
  const rawBuildings = model.buildings.buildings.map((b) => {
    const edge = distanceMap[b.id] || {};
    return {
      id: b.id,
      uroBuildingId: b.uroBuildingId,
      distanceToOriginMetres: edge.distanceToOriginMetres,
      base: b.base,
      top: b.top,
      measuredHeightRaw: b.measuredHeightRaw,
      measuredHeightStatus: b.measuredHeightStatus,
      effectiveHeight: b.effectiveHeight,
      effectiveHeightSource: b.effectiveHeightSource,
      heightInferred: b.heightInferred,
      heightStatus: b.heightStatus,
      heightInferenceNote: b.heightInferenceNote,
      validationStatus: b.validationStatus,
      footprintExterior: b.footprintExterior,
      footprintInteriorHoles: b.footprintInteriorHoles,
      sourceId: b.sourceId,
      sourceFile: b.sourceFile,
      sourceRecord: b.sourceRecord,
      license: b.license,
      attribution: b.attribution,
      class: b.class,
      usage: b.usage,
      lod2Present: b.lod2Present,
    };
  });
  const snapshotBuildings = snapshotPlateau.buildings.map((b) => ({
    id: b.id,
    footprint: b.footprint,
    base: b.base,
    height: b.height,
  }));
  const targetId = buildings.targetMissingBuilding.id;
  const selectedDefault =
    rawBuildings.find((b) => b.id === targetId) || rawBuildings[0];

  const orthoUri = dataUri('ortho-crop.webp');
  const elevUri = dataUri('terrain-elevation.webp');
  const slopeUri = dataUri('terrain-slope.webp');

  const rawPaths = rawBuildings
    .map((b) => {
      const d = footprintPath(b.footprintExterior, b.footprintInteriorHoles);
      const isMissing = b.measuredHeightStatus !== 'valid';
      const cls = `raw-building${isMissing ? ' missing-height' : ''}`;
      return (
        `<path class="${cls}" data-id="${esc(b.id)}" fill-rule="evenodd" vector-effect="non-scaling-stroke" d="${d}">` +
        `<title>${esc(b.id)} · ${esc(b.measuredHeightStatus)} · 有效高 ${fmt(b.effectiveHeight)} m</title></path>`
      );
    })
    .join('\n');
  const snapshotPaths = snapshotBuildings
    .map(
      (b) =>
        `<path class="snapshot-building" vector-effect="non-scaling-stroke" d="${ringPath(
          b.footprint
        )}"><title>快照（仅对照）：${esc(b.id)} · 高 ${fmt(b.height, 1)} m</title></path>`
    )
    .join('\n');
  const routePath = route.reconstruction.points
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${p.x.toFixed(3)} ${p.z.toFixed(3)}`)
    .join(' ');
  const routeMarkers = route.reconstruction.points
    .map(
      (p) =>
        `<g class="route-node">` +
        `<circle cx="${p.x.toFixed(3)}" cy="${p.z.toFixed(3)}" r="1.7" vector-effect="non-scaling-stroke"></circle>` +
        `<text x="${(p.x + 2.4).toFixed(3)}" y="${(p.z - 1.8).toFixed(3)}" class="map-label">` +
        `${p.order + 1} · ${esc(p.osmNodeId)} · ${fmt(p.mGeodesic, 1)} m</text></g>`
    )
    .join('\n');
  const crossing = route.reconstruction.crossing;
  // 20 米坐标网线与标注。
  const xTickStart = Math.ceil(bounds.xmin / 20) * 20;
  const zTickStart = Math.ceil(bounds.zmin / 20) * 20;
  let coordLines = '';
  for (let x = xTickStart; x <= bounds.xmax; x += 20) {
    coordLines += `<line x1="${x}" y1="${bounds.zmin}" x2="${x}" y2="${bounds.zmax}" vector-effect="non-scaling-stroke"></line>`;
    coordLines += `<text x="${x + 0.8}" y="${bounds.zmin + 5}" class="coord-label">X=${x}</text>`;
  }
  for (let z = zTickStart; z <= bounds.zmax; z += 20) {
    coordLines += `<line x1="${bounds.xmin}" y1="${z}" x2="${bounds.xmax}" y2="${z}" vector-effect="non-scaling-stroke"></line>`;
    coordLines += `<text x="${bounds.xmin + 1.2}" y="${z - 0.9}" class="coord-label">Z=${z}</text>`;
  }
  const legendElev = elevMeta.stops
    .map(
      (s) =>
        `<span class="swatch" style="background:rgb(${s[1][0]},${s[1][1]},${s[1][2]});opacity:.75"></span>`
    )
    .join('');
  const legendSlope = slopeMeta.stops
    .map(
      (s) =>
        `<span class="swatch" style="background:rgb(${s[1][0]},${s[1][1]},${s[1][2]});opacity:.8"></span>`
    )
    .join('');

  const viewerData = {
    bounds,
    overlayBounds,
    elevMeta,
    slopeMeta,
    route: route.reconstruction,
    routePoints: route.reconstruction.points,
    viewpoints: model.viewpoints,
    profile: model.terrain.profileTable,
    profileSummary: model.terrain.profileSummary,
    buildingsRaw: rawBuildings,
    buildingsSnapshot: snapshotBuildings,
    targetId,
    target: buildings.targetMissingBuilding,
    nearestBuilding: buildings.circle100m.nearestBuilding,
    snapshotSummary: buildings.snapshot71Comparison,
    researchChecks: buildings.researchChecks,
    buildingSummary: buildings.summary,
    terrainStats: terrain.stats,
    terrainSnapshot: terrain.snapshotComparison,
    terrainMissing: terrain.missingCellAnomalySamples,
    roadCheck: terrain.roadSurfaceCheck,
    ortho: {
      layer: ortho.layer,
      tfw: ortho.tfw,
      crop: ortho.crop,
      anchorPixel: ortho.anchorPixel,
      registration: ortho.registration,
      dsm: ortho.dsm,
      independentCheckpointError: ortho.independentCheckpointError,
      featureHeightCandidate: ortho.featureHeightCandidate,
      tiff: orthoCrop.tiff,
      errorBudgetPreRegistered: ortho.errorBudgetPreRegistered,
    },
    projection: sources.projectionChecks,
    sources: model.sources,
    anomalies: {
      twoRebuildComparison: anomalies.twoRebuildComparison,
      rows: anomalies.rows.map((r) => ({
        id: r.id,
        layer: r.layer,
        featureId: r.featureId,
        detected: r.detected,
        handling: r.handling,
      })),
    },
    limitations: model.limitations,
    snapshotRefs: sources.snapshotReferences,
    receiptVerifiedAt: sources.receiptVerifiedAt,
    selectedDefault,
  };
  const dataJson = JSON.stringify(viewerData).replace(/</g, '\\u003c');
  const initialInfo = {
    id: selectedDefault.id,
    uroBuildingId: selectedDefault.uroBuildingId,
  };
  const initialJson = JSON.stringify(initialInfo).replace(/</g, '\\u003c');

  const sourceCards = model.sources
    .map(
      (s) =>
        `<div class="source-card">` +
        `<div class="source-head"><span class="tag">${esc(s.layer)}</span><strong>${esc(
          s.id
        )}</strong></div>` +
        `<div class="attr">${esc(s.attribution)}</div>` +
        `<div class="meta">许可：${esc(s.license)}</div>` +
        `<div class="meta">版本：${esc(s.version)}</div>` +
        `<div class="meta">范围：${esc(s.scope)}</div>` +
        (s.verticalDatum ? `<div class="meta">垂直基准：${esc(s.verticalDatum)}</div>` : '') +
        `<div class="meta mono">SHA-256 ${esc(s.sha256.slice(0, 16))}…</div>` +
        `</div>`
    )
    .join('\n');
  const researchRows = buildings.researchChecks
    .map(
      (r) =>
        `<tr><td>${esc(r.item)}</td><td>${esc(
          Array.isArray(r.research) ? r.research.join('–') : r.research
        )}</td><td>${esc(
          Array.isArray(r.actual)
            ? r.actual.map((v) => fmt(v, 2)).join('–')
            : typeof r.actual === 'number'
              ? fmt(r.actual, 3)
              : r.actual
        )}</td><td>${r.match ? '一致' : '差异'}</td></tr>`
    )
    .join('');
  const anomalyRows = anomalies.rows
    .map(
      (r) =>
        `<li><code>${esc(r.id)}</code> <span class="pill">${esc(r.layer)}</span> ${esc(
          r.featureId
        )}：${r.detected ? '已检出' : '未检出'} — ${esc(r.handling)}</li>`
    )
    .join('');
  const profileRows = route.profileTable
    .map(
      (p) =>
        `<tr><td>${p.order + 1}</td><td class="mono">${esc(p.osmNodeId)}</td><td>${fmt(
          p.mGeodesic,
          3
        )}</td><td>${fmt(p.rawBilinearHeight, 3)}</td><td>${fmt(
          p.snapshotReferenceHeight,
          3
        )}</td><td>${fmt(p.verticalDiffRawMinusSnapshot, 3)}</td></tr>`
    )
    .join('');
  const viewpointText = model.viewpoints
    .map(
      (v) =>
        `${v.order + 1}. ${v.label}（m=${fmt(v.mGeodesic, 2)}，下坡切向 ${fmt(
          v.downhillBearingDeg,
          1
        )}°；快照候选 ${v.snapshotViewBearingCandidate ?? '—'}°）`
    )
    .join('；');

  const html = `<!doctype html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>KANATA · 镰仓日坂原始资料核查（K7a/b/c · #60 · #63）</title>
<style>
:root{
  --bg:#07101d; --panel:#0f1a2c; --panel2:#13223a; --line:#263b58; --text:#e7f0fb;
  --muted:#9fb3cc; --accent:#38bdf8; --amber:#fbbf24; --pink:#fb7185; --green:#34d399;
  --mono:ui-monospace,"Cascadia Code",Consolas,monospace;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0;background:radial-gradient(circle at 20% 0%,#12243f 0,#07101d 46%);color:var(--text);font-family:"Segoe UI","Yu Gothic UI","Hiragino Sans","Noto Sans JP",system-ui,sans-serif;line-height:1.55}
a{color:var(--accent)}
.wrap{max-width:1680px;margin:0 auto;padding:20px 22px 34px}
header{display:flex;gap:18px;align-items:flex-end;justify-content:space-between;flex-wrap:wrap;margin-bottom:16px}
h1{font-size:24px;letter-spacing:.02em;margin:0 0 4px;font-weight:700}
.sub{color:var(--muted);font-size:13px;max-width:980px}
.badges{display:flex;gap:8px;flex-wrap:wrap}
.badge{border:1px solid var(--line);background:#0c1729;color:#cfe3fa;border-radius:999px;padding:4px 10px;font-size:12px;white-space:nowrap}
.badge.ok{border-color:#1f6f55;color:#b7f7dd;background:#0c2a24}
.layout{display:grid;grid-template-columns:minmax(0,1fr) 430px;gap:16px;align-items:start}
.map-card,.side-card{background:linear-gradient(180deg,#101d32,#0c1627);border:1px solid var(--line);border-radius:14px;box-shadow:0 12px 34px rgba(0,0,0,.28)}
.map-card{overflow:hidden;position:sticky;top:12px}
.map-head{display:flex;gap:10px;align-items:center;justify-content:space-between;padding:10px 14px;border-bottom:1px solid var(--line);flex-wrap:wrap}
.map-head .title{font-size:13px;color:#d7e7fb;font-weight:600}
.map-tools{display:flex;gap:6px;flex-wrap:wrap}
button{background:#162a46;border:1px solid #315078;color:#e7f0fb;border-radius:8px;padding:5px 10px;font-size:12px;cursor:pointer}
button:hover{background:#1c365a}
.map-stage{position:relative;background:#08111f}
svg#map{display:block;width:100%;height:min(78vh,860px);touch-action:none;cursor:grab;user-select:none}
svg#map:active{cursor:grabbing}
#map .map-label{font-size:3.2px;fill:#fff7dc;stroke:#08111f;stroke-width:1.1px;paint-order:stroke;font-weight:600}
#map .coord-label{font-size:2.9px;fill:#cbd5e1;stroke:#08111f;stroke-width:.8px;paint-order:stroke;opacity:.85}
#layer-coord-lines line{stroke:#dbeafe;stroke-opacity:.24;stroke-width:1}
#layer-coord-lines text{opacity:.8}
#layer-circle circle{fill:rgba(251,191,36,.05);stroke:#fbbf24;stroke-width:1.3;stroke-dasharray:5 4;vector-effect:non-scaling-stroke}
.snapshot-building{fill:none;stroke:#93c5fd;stroke-width:1.15;stroke-dasharray:3 2;opacity:.85}
.raw-building{fill:rgba(56,189,248,.24);stroke:#7dd3fc;stroke-width:1.5;cursor:pointer;transition:fill .12s,stroke .12s}
.raw-building:hover{fill:rgba(56,189,248,.42);stroke:#e0f2fe}
.raw-building.missing-height{fill:rgba(251,113,133,.28);stroke:#fb7185;stroke-width:2}
.raw-building.missing-height:hover{fill:rgba(251,113,133,.45)}
.raw-building.selected{stroke:#fff;stroke-width:2.8;fill:rgba(251,191,36,.4)}
#layer-road .route-line{fill:none;stroke:#fbbf24;stroke-width:3.2;stroke-linecap:round;stroke-linejoin:round;vector-effect:non-scaling-stroke;filter:drop-shadow(0 1px 2px rgba(0,0,0,.5))}
#layer-road .route-node circle{fill:#0b1220;stroke:#fbbf24;stroke-width:2.2;vector-effect:non-scaling-stroke}
#layer-crossing line{stroke:#fb7185;stroke-width:2;vector-effect:non-scaling-stroke}
#layer-crossing circle{fill:none;stroke:#fb7185;stroke-width:1.6;vector-effect:non-scaling-stroke}
.overlay-img{pointer-events:none}
.legend-box{position:absolute;left:12px;bottom:46px;background:rgba(8,17,31,.86);border:1px solid var(--line);border-radius:10px;padding:8px 10px;font-size:11px;color:#dce8f8;backdrop-filter:blur(4px);max-width:280px}
.legend-box .row{display:flex;align-items:center;gap:6px;margin:2px 0}
.swatch{width:16px;height:10px;display:inline-block;border-radius:2px;border:1px solid rgba(255,255,255,.25)}
.north{position:absolute;right:14px;top:14px;background:rgba(8,17,31,.8);border:1px solid var(--line);border-radius:10px;padding:5px 9px;text-align:center;font-size:11px;color:#dce8f8}
.north .arrow{font-size:18px;line-height:1}
.scale-wrap{position:absolute;left:12px;bottom:12px;background:rgba(8,17,31,.8);border:1px solid var(--line);border-radius:8px;padding:5px 8px;font-size:11px;color:#dce8f8}
.scale-bar{height:5px;border-left:2px solid #fff;border-right:2px solid #fff;border-bottom:2px solid #fff;margin-top:2px}
.cursor{position:absolute;right:12px;bottom:12px;background:rgba(8,17,31,.8);border:1px solid var(--line);border-radius:8px;padding:5px 8px;font-size:11px;color:#dce8f8;font-family:var(--mono)}
.side{display:flex;flex-direction:column;gap:14px;min-width:0}
.side-card{padding:14px 15px}
.side-card h2{font-size:14px;margin:0 0 10px;letter-spacing:.02em;color:#f1f7ff;display:flex;align-items:center;gap:7px}
.side-card h2::before{content:"";width:4px;height:14px;border-radius:2px;background:var(--accent);display:inline-block}
.toggles{display:grid;gap:7px}
.toggle{display:flex;gap:8px;align-items:flex-start;font-size:13px;padding:6px 8px;border:1px solid transparent;border-radius:8px;background:#0b1729}
.toggle:hover{border-color:#29486f}
.toggle input{margin-top:3px;accent-color:#38bdf8}
.toggle small{display:block;color:var(--muted);font-size:11px;line-height:1.4}
.legend-row{display:flex;align-items:center;gap:6px;font-size:11px;color:var(--muted);margin-top:7px}
.info-grid{display:grid;grid-template-columns:auto 1fr;gap:4px 9px;font-size:12px}
.info-grid dt{color:var(--muted)}
.info-grid dd{margin:0;word-break:break-word}
.mono{font-family:var(--mono);font-size:11px}
.attr{font-weight:600;color:#ffe9b0;font-size:12.5px;margin:4px 0}
.source-card{border:1px solid #22395a;background:#0b1729;border-radius:10px;padding:9px 10px;margin-bottom:8px}
.source-card:last-child{margin-bottom:0}
.source-head{display:flex;gap:8px;align-items:center;margin-bottom:4px;font-size:12px}
.tag{font-size:10px;padding:2px 6px;border-radius:5px;background:#1a3355;color:#b9dcff;text-transform:uppercase}
.meta{font-size:11px;color:var(--muted);margin-top:2px}
.table-wrap{overflow:auto;max-height:280px;border:1px solid #22395a;border-radius:9px}
table{border-collapse:collapse;width:100%;font-size:11.5px}
th,td{padding:4px 6px;border-bottom:1px solid #1d304b;text-align:right;white-space:nowrap}
th{position:sticky;top:0;background:#10203a;color:#cfe3fa;font-weight:600}
td:first-child,th:first-child,td:nth-child(2),th:nth-child(2){text-align:left}
tr:last-child td{border-bottom:none}
ul.clean{margin:6px 0 0;padding-left:18px;font-size:12px}
ul.clean li{margin:5px 0}
.warn{border-left:3px solid var(--amber);background:#1a2030;padding:8px 10px;border-radius:0 8px 8px 0;font-size:12px;color:#f3e5c2;margin-top:8px}
.danger{border-left:3px solid var(--pink);background:#241924;padding:8px 10px;border-radius:0 8px 8px 0;font-size:12px;color:#ffd9df;margin-top:8px}
.okline{border-left:3px solid var(--green);background:#0f2a25;padding:8px 10px;border-radius:0 8px 8px 0;font-size:12px;color:#c5f7e4;margin-top:8px}
.pill{display:inline-block;font-size:10px;padding:1px 6px;border-radius:999px;background:#1c365a;color:#cfe3fa}
.profile-box{margin-top:8px;background:#0a1526;border:1px solid #22395a;border-radius:10px;padding:8px}
#profile-chart{width:100%;height:auto;display:block}
.chart-axis{stroke:#54708f;stroke-width:1}
.chart-grid{stroke:#213a59;stroke-width:1}
.chart-label{fill:#a9bfd8;font-size:10px;font-family:var(--mono)}
.chart-line-raw{fill:none;stroke:#fbbf24;stroke-width:2.4}
.chart-line-ref{fill:none;stroke:#38bdf8;stroke-width:1.8;stroke-dasharray:5 4}
.chart-dot-raw{fill:#fbbf24}
.chart-dot-ref{fill:#38bdf8}
.small{font-size:11.5px;color:var(--muted)}
code{background:#10223b;padding:1px 5px;border-radius:4px;font-family:var(--mono);font-size:11px}
.footer{margin-top:18px;color:var(--muted);font-size:11.5px;border-top:1px solid var(--line);padding-top:12px}
@media(max-width:1120px){.layout{grid-template-columns:1fr}.map-card{position:relative;top:0}svg#map{height:70vh}}
</style>
</head>
<body>
<div class="wrap">
<header>
  <div>
    <h1>镰仓日坂 · 原始资料重建与离线核查</h1>
    <div class="sub">K7a/b/c（#21–23）原始补测 · 正射/格网 #60 · CityGML 语义 #63。所有几何与数值均由 <code>production/.scratch/raw/</code> 四份真实开放输入重建；既有快照只作对照，不冒充原始重建。单文件离线可查，无外部地图、影像、脚本或字体请求。</div>
  </div>
  <div class="badges">
    <span class="badge ok">离线单文件</span>
    <span class="badge">EPSG:6677 · metre</span>
    <span class="badge">X 东 · Y 上 · Z 南</span>
    <span class="badge">垂直基准 Tokyo Peil（裸地格网）</span>
    <span class="badge mono">receipt ${esc(sources.receiptVerifiedAt)}</span>
  </div>
</header>
<div class="layout">
  <div class="map-card">
    <div class="map-head">
      <div class="title">局部米制视图 · X ${fmt(bounds.xmin, 2)}–${fmt(bounds.xmax, 2)} m · Z ${fmt(bounds.zmin, 2)}–${fmt(bounds.zmax, 2)} m（滚轮缩放 / 拖动平移 / 点击建筑）</div>
      <div class="map-tools">
        <button type="button" id="zoom-in">放大</button>
        <button type="button" id="zoom-out">缩小</button>
        <button type="button" id="reset-view">复位</button>
      </div>
    </div>
    <div class="map-stage">
      <svg id="map" xmlns="http://www.w3.org/2000/svg" viewBox="${bounds.xmin} ${bounds.zmin} ${bounds.xmax - bounds.xmin} ${bounds.zmax - bounds.zmin}" preserveAspectRatio="xMidYMid meet">
        <image id="layer-ortho" class="overlay-img" x="${bounds.xmin}" y="${bounds.zmin}" width="${bounds.xmax - bounds.xmin}" height="${bounds.zmax - bounds.zmin}" href="${orthoUri}" preserveAspectRatio="none"></image>
        <image id="layer-grid-elev" class="overlay-img" x="${overlayBounds.xmin}" y="${overlayBounds.zmin}" width="${overlayBounds.xmax - overlayBounds.xmin}" height="${overlayBounds.zmax - overlayBounds.zmin}" href="${elevUri}" preserveAspectRatio="none" style="display:none"></image>
        <image id="layer-grid-slope" class="overlay-img" x="${overlayBounds.xmin}" y="${overlayBounds.zmin}" width="${overlayBounds.xmax - overlayBounds.xmin}" height="${overlayBounds.zmax - overlayBounds.zmin}" href="${slopeUri}" preserveAspectRatio="none" style="display:none"></image>
        <g id="layer-coord-lines">${coordLines}</g>
        <g id="layer-circle"><circle cx="0" cy="0" r="100"></circle><text x="2" y="-96" class="map-label">100 m 圆 · 道口原点</text></g>
        <g id="layer-buildings-snapshot" style="display:none">${snapshotPaths}</g>
        <g id="layer-buildings-raw">${rawPaths}</g>
        <g id="layer-road"><path class="route-line" d="${routePath}"></path>${routeMarkers}</g>
        <g id="layer-crossing">
          <circle cx="${crossing.x.toFixed(3)}" cy="${crossing.z.toFixed(3)}" r="3.2"></circle>
          <line x1="${(crossing.x - 2.2).toFixed(3)}" y1="${crossing.z.toFixed(3)}" x2="${(crossing.x + 2.2).toFixed(3)}" y2="${crossing.z.toFixed(3)}"></line>
          <line x1="${crossing.x.toFixed(3)}" y1="${(crossing.z - 2.2).toFixed(3)}" x2="${crossing.x.toFixed(3)}" y2="${(crossing.z + 2.2).toFixed(3)}"></line>
          <text x="${(crossing.x + 3.5).toFixed(3)}" y="${(crossing.z + 4.2).toFixed(3)}" class="map-label">道口原点 3937261506 · 可走段外</text>
        </g>
      </svg>
      <div class="north"><div class="arrow">↑</div>北（−Z）</div>
      <div class="legend-box">
        <div class="row"><span class="swatch" style="background:#fbbf24"></span>主路：OSM way 165632713 原始重建（5 节点，92.545 m 测地线）</div>
        <div class="row"><span class="swatch" style="background:rgba(56,189,248,.5);border-color:#7dd3fc"></span>原始建筑轮廓：百米圆 33 栋（LOD0）</div>
        <div class="row"><span class="swatch" style="background:rgba(251,113,133,.5);border-color:#fb7185"></span>缺值楼：measuredHeight=−9999，几何回退 3.0 m（推断）</div>
        <div class="row"><span class="swatch" style="background:none;border-color:#93c5fd;border-style:dashed"></span>快照 71 栋（仅对照，非原始重建）</div>
        <div class="row"><span class="swatch" style="background:linear-gradient(90deg,rgb(46,134,222),rgb(253,231,37),rgb(240,59,32))"></span>格网高程 ${fmt(elevMeta.min, 1)}–${fmt(elevMeta.max, 1)} m（缺值透明）</div>
        <div class="row"><span class="swatch" style="background:linear-gradient(90deg,rgb(34,197,94),rgb(250,204,21),rgb(239,68,68))"></span>派生坡度 0–${fmt(slopeMeta.displayMax, 0)} %（p95=${fmt(slopeMeta.p95, 1)} %，最大 ${fmt(slopeMeta.max, 1)} %）</div>
        <div class="row small">格网/正射仅按 TFW 数学配准，不是独立地面控制点；无 DSM。</div>
      </div>
      <div class="scale-wrap"><span id="scale-text">50 m</span><div class="scale-bar" id="scale-bar" style="width:80px"></div></div>
      <div class="cursor" id="cursor">X — · Z —</div>
    </div>
  </div>
  <div class="side">
    <div class="side-card">
      <h2>图层开关</h2>
      <div class="toggles">
        <label class="toggle"><input type="checkbox" checked data-target="layer-ortho"><span>正射影像（0.25 m/像素，TFW 裁切）<small>同幅 09MD5232；精确拍摄日期未内嵌</small></span></label>
        <label class="toggle"><input type="checkbox" data-target="layer-grid-elev"><span>裸地格网（0.5 m 原始格心高程）<small>透明=缺记录或 −9999；不填海拔 0</small></span></label>
        <label class="toggle"><input type="checkbox" data-target="layer-grid-slope"><span>坡面（由裸地格网派生坡度 %）<small>相邻格心中心差分；仅观察</small></span></label>
        <label class="toggle"><input type="checkbox" data-target="layer-buildings-raw"><span>原始矢量轮廓（百米圆 33 栋）<small>PLATEAU 2024 LOD0 屋檐；保留源 ID</small></span></label>
        <label class="toggle"><input type="checkbox" data-target="layer-buildings-snapshot"><span>快照轮廓（71 栋，仅对照）<small>不是原始重建；较大矩形口径</small></span></label>
        <label class="toggle"><input type="checkbox" checked data-target="layer-road"><span>主路（OSM way 165632713 原始重建）<small>按节点 ID 与 way 连接顺序；道口原点在可走终点外</small></span></label>
        <label class="toggle"><input type="checkbox" checked data-target="layer-circle"><span>100 米研究圆</span></label>
        <label class="toggle"><input type="checkbox" checked data-target="layer-coord-lines"><span>20 m 坐标网（局部 X 东 / Z 南）</span></label>
        <label class="toggle"><input type="checkbox" checked data-target="layer-crossing"><span>道口原点标记 3937261506</span></label>
      </div>
      <div class="legend-row">高程：${legendElev}<span>${fmt(elevMeta.min, 1)}–${fmt(elevMeta.max, 1)} m</span></div>
      <div class="legend-row">坡度：${legendSlope}<span>0–${fmt(slopeMeta.displayMax, 0)} %（封顶）</span></div>
    </div>

    <div class="side-card">
      <h2>选中建筑与源追溯</h2>
      <div id="building-info"></div>
    </div>

    <div class="side-card">
      <h2>五点路线剖面（原始 vs 快照）</h2>
      <div class="profile-box"><svg id="profile-chart" viewBox="0 0 380 185" role="img" aria-label="五点路线高程剖面"></svg></div>
      <div class="small">实线=原始 0.5 m 格网严格双线性；虚线=既有 2 m 快照参考。起终点原始 ${fmt(
        model.terrain.profileSummary.startRawMetres,
        2
      )} / ${fmt(model.terrain.profileSummary.endRawMetres, 2)} m，参照 ${fmt(
        model.terrain.profileSummary.startSnapshotReferenceMetres,
        2
      )} / ${fmt(model.terrain.profileSummary.endSnapshotReferenceMetres, 2)} m，最大差 ${fmt(
        model.terrain.profileSummary.maxAbsDiffMetres,
        3
      )} m；不声称相等。</div>
      <div class="table-wrap" style="margin-top:8px"><table>
        <thead><tr><th>#</th><th>OSM 节点</th><th>里程 m</th><th>原始 m</th><th>快照 m</th><th>差 m</th></tr></thead>
        <tbody>${profileRows}</tbody>
      </table></div>
      <div class="small" style="margin-top:7px">视点与候选朝向：${esc(viewpointText)}。视点朝向为计算/候选值，既有运行时回正约 175°。</div>
    </div>

    <div class="side-card">
      <h2>来源、许可与日文署名</h2>
      ${sourceCards}
      <div class="small" style="margin-top:8px">快照参照（仅对照，不进入原始交付）：${sources.snapshotReferences
        .map((r) => `<code>${esc(r.file)}</code>`)
        .join('、')}</div>
      <div class="small">依赖：Python 3.13.17 标准库；Node.js v26.8.1；sharp 0.35.6（examples/sakura/node_modules，本地已有）。</div>
    </div>

    <div class="side-card">
      <h2>原始 vs 快照（分列）</h2>
      <div class="table-wrap"><table>
        <thead><tr><th>项目</th><th>研究记录</th><th>本次原始重建</th><th>结论</th></tr></thead>
        <tbody>${researchRows}</tbody>
      </table></div>
      <div class="table-wrap" style="margin-top:8px"><table>
        <tbody>
          <tr><td>路线长度</td><td>测地线 ${fmt(route.reconstruction.lengthGeodesicMetres, 6)} m</td><td>参照 ${fmt(route.reconstruction.referenceLengthMetres, 6)} m（差 ${fmt(route.reconstruction.differenceGeodesicVsReferenceMetres, 6)} m）</td></tr>
          <tr><td>路线长度</td><td>EPSG:6677 网格 ${fmt(route.reconstruction.lengthGridMetres, 6)} m</td><td>差 ${fmt(route.reconstruction.differenceGridVsReferenceMetres, 6)} m（k0 比例）</td></tr>
          <tr><td>建筑口径</td><td>百米圆 33 栋（有效高 32，缺值 1）</td><td>快照 71 栋；71/71 源 ID 命中</td></tr>
          <tr><td>建筑几何</td><td>原始 ${buildings.summary.buildingCount} 栋，闭合底面 ${buildings.summary.footprintClosedCount}，壳体流形 ${buildings.summary.shellManifoldCount}</td><td>LOD2 ${buildings.summary.lod2Count} 栋；百米圆内 LOD2 0</td></tr>
          <tr><td>快照差异</td><td>快照含 32/33 圆内建筑</td><td>缺值目标楼被快照筛除；3 栋内洞被快照丢弃；底高四舍五入到 cm</td></tr>
          <tr><td>格网对照</td><td>快照有效 ${terrain.snapshotComparison.snapshotValidCells} 格，最大差 ${fmt(terrain.snapshotComparison.maxAbsDiffMetres, 3)} m</td><td>五点原始双线性最大差 ${fmt(model.terrain.profileSummary.maxAbsDiffMetres, 3)} m</td></tr>
        </tbody>
      </table></div>
    </div>

    <div class="side-card">
      <h2>正射 / 格网配准与推断项</h2>
      <div class="info-grid">
        <dt>正射分辨率</dt><dd>${fmt(ortho.layer.resolutionMetres, 2)} m/像素；4000×3000；TFW 左上像素中心 (${fmt(
          ortho.tfw.centerUpperLeftX,
          3
        )}, ${fmt(ortho.tfw.centerUpperLeftY, 3)})</dd>
        <dt>裁切范围</dt><dd>X ${fmt(ortho.crop.boundsLocal.xmin, 2)}–${fmt(
          ortho.crop.boundsLocal.xmax,
          2
        )} m，Z ${fmt(ortho.crop.boundsLocal.zmin, 2)}–${fmt(
          ortho.crop.boundsLocal.zmax,
          2
        )} m（${ortho.crop.pixelBounds.width}×${ortho.crop.pixelBounds.height}）</dd>
        <dt>原点像素</dt><dd>列 ${fmt(ortho.anchorPixel.colFractional, 3)} / 行 ${fmt(
          ortho.anchorPixel.rowFractional,
          3
        )} → 最近像素 (${ortho.anchorPixel.colNearest}, ${ortho.anchorPixel.rowNearest})</dd>
        <dt>正射时相</dt><dd>${esc(ortho.layer.acquisitionDate)}</dd>
        <dt>影像缺值</dt><dd>${esc(ortho.layer.missingData.embeddedNoData)}；${esc(
          ortho.layer.missingData.mask
        )}</dd>
        <dt>格网缺值</dt><dd>全幅记录 ${terrain.stats.totalRecords} 条，缺记录 ${terrain.stats.absentRecords} 格，标记 −9999 ${terrain.stats.flagCounts['-9999']} 条；采样时任一角缺值即 null</dd>
        <dt>标定性质</dt><dd>TFW 数学配准，<strong>不是独立地面控制点</strong>；独立检查点误差：${esc(
          ortho.independentCheckpointError.status
        )}（${esc(ortho.independentCheckpointError.reason)}）</dd>
        <dt>DSM</dt><dd>缺失；离地高度候选：${esc(
          ortho.featureHeightCandidate.status
        )}（${esc(ortho.featureHeightCandidate.reason)}）</dd>
      </div>
      <div class="danger">推断项：目标楼 <code>${esc(targetId)}</code> 的 measuredHeight 原始值 −9999；有效高度 ${fmt(
        selectedDefault.effectiveHeight,
        3
      )} m 来自 LOD1 顶 19.218 − 底 16.218 = 3.000 m 的几何回退，标记 inferred=true/system degraded，不能当作实测属性。</div>
      <div class="warn">推断/限制：原始 100 m 圆样本 33 栋与快照 71 栋口径不同；快照 71 栋轮廓为原始 EPSG:6677 局部坐标四舍五入到 cm（599/599 顶点一致），但 3 栋建筑内洞被丢弃；快照底高四舍五入到 0.01 m。原始与快照分列，不互相替代。</div>
    </div>

    <div class="side-card">
      <h2>异常注入与可复建性</h2>
      <div class="okline">两次重建按地物 ID 归一化比较：${anomalies.twoRebuildComparison.equal ? '完全一致，差异 0' : '存在差异'}；基线接受 ${anomalies.twoRebuildComparison.baselineAcceptedCount} 栋，拒收 ${anomalies.twoRebuildComparison.baselineRejectedCount} 栋；恢复合法输入后从空输出重建与基线一致。</div>
      <ul class="clean">${anomalyRows}</ul>
      <div class="small" style="margin-top:7px">完整矩阵与样本见 <code>docs/evidence/sources/data/anomalies.json</code>；单次只改变一种条件，原始输入始终只读。</div>
    </div>

    <div class="side-card">
      <h2>限制与未测项（如实标注）</h2>
      <ul class="clean">
        ${model.limitations.map((x) => `<li>${esc(x)}</li>`).join('\n')}
        <li>格网/正射配准与建筑叠加只作数学换算和目视检查；独立控制点平面中误差、DSM 高度候选、立面/背面识别均<strong>未测</strong>。</li>
        <li>浏览器/三维白模四机位连续视角未在本线运行；本页只提供离线二维检查与独立读数。</li>
        <li>路线节点与格网剖面为原始重建；既有 <code>production/src/geo.js</code> 的绝对投影与 EPSG:6677 有约 E −1.16 m / N −7.69 m 偏差，本次未改既有文件，仅报告差异。</li>
      </ul>
    </div>

    <div class="side-card">
      <h2>复测命令</h2>
      <div class="mono" style="white-space:pre-wrap;line-height:1.7">python production/source-audit/run_all.py
node production/source-audit/tools/read_model.mjs</div>
      <div class="small" style="margin-top:6px">证据：docs/evidence/sources/data/*.json + route-profile.csv；测试输出：test-results/source-audit/；产物：dist/source-audit/。所有脚本仅用 Python 3 标准库与本地 sharp，不联网。</div>
    </div>
  </div>
</div>
<div class="footer">数据来源与许可：© OpenStreetMap contributors（ODbL 1.0）；出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。（PDL 1.0 / CC BY 4.0 兼容，模型权利归镰仓市）；データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0（裸地格网与正射影像，裸地格网垂直基准为东京湾平均海面 Tokyo Peil）。本页面为小范围离线核查产物，不包含完整影像或来源原始文件，不用于导航或测量。</div>
</div>
<script id="viewer-data" type="application/json">${dataJson}</script>
<script>
(function(){
  const DATA = JSON.parse(document.getElementById('viewer-data').textContent);
  const INITIAL = ${initialJson};
  const svg = document.getElementById('map');
  const initialView = {x:DATA.bounds.xmin, y:DATA.bounds.zmin, w:DATA.bounds.xmax-DATA.bounds.xmin, h:DATA.bounds.zmax-DATA.bounds.zmin};
  let view = Object.assign({}, initialView);
  function setView(v){
    view = v;
    svg.setAttribute('viewBox', v.x.toFixed(4)+' '+v.y.toFixed(4)+' '+v.w.toFixed(4)+' '+v.h.toFixed(4));
    updateScale();
  }
  function updateScale(){
    const ctm = svg.getScreenCTM();
    const pxPerM = ctm ? Math.abs(ctm.a) : svg.getBoundingClientRect().width / view.w;
    const bar = 50 * pxPerM;
    document.getElementById('scale-bar').style.width = Math.max(8, Math.min(220, bar)).toFixed(1)+'px';
    document.getElementById('scale-text').textContent = '50 m';
  }
  document.getElementById('zoom-in').addEventListener('click', function(){
    const nw = Math.max(18, view.w / 1.5), nh = view.h / 1.5;
    setView({x:view.x + (view.w - nw)/2, y:view.y + (view.h - nh)/2, w:nw, h:nh});
  });
  document.getElementById('zoom-out').addEventListener('click', function(){
    const nw = Math.min(initialView.w * 1.4, view.w * 1.5), nh = view.h * (nw/view.w);
    setView({x:view.x + (view.w - nw)/2, y:view.y + (view.h - nh)/2, w:nw, h:nh});
  });
  document.getElementById('reset-view').addEventListener('click', function(){ setView(Object.assign({}, initialView)); });
  svg.addEventListener('wheel', function(ev){
    ev.preventDefault();
    const p = svgPoint(ev);
    const factor = Math.exp(ev.deltaY * 0.0012);
    const nw = Math.min(initialView.w * 1.5, Math.max(18, view.w * factor));
    const nh = view.h * (nw / view.w);
    const rx = (p.x - view.x) / view.w;
    const ry = (p.y - view.y) / view.h;
    setView({x:p.x - rx * nw, y:p.y - ry * nh, w:nw, h:nh});
  }, {passive:false});
  let dragging = false, moved = false, dragStart = null, viewStart = null;
  svg.addEventListener('pointerdown', function(ev){
    if (ev.button !== 0) return;
    dragging = true; moved = false; dragStart = {x:ev.clientX, y:ev.clientY}; viewStart = Object.assign({}, view);
    try { svg.setPointerCapture(ev.pointerId); } catch(e){}
  });
  svg.addEventListener('pointermove', function(ev){
    const p = svgPoint(ev);
    document.getElementById('cursor').textContent = 'X ' + p.x.toFixed(2) + ' m · Z ' + p.y.toFixed(2) + ' m';
    if (!dragging) return;
    const dx = ev.clientX - dragStart.x, dy = ev.clientY - dragStart.y;
    if (Math.abs(dx) + Math.abs(dy) > 3) moved = true;
    if (!moved) return;
    const ctm = svg.getScreenCTM();
    const sx = ctm ? 1 / Math.abs(ctm.a) : viewStart.w / svg.getBoundingClientRect().width;
    const sy = ctm ? 1 / Math.abs(ctm.d) : viewStart.h / svg.getBoundingClientRect().height;
    setView({x:viewStart.x - dx * sx, y:viewStart.y - dy * sy, w:viewStart.w, h:viewStart.h});
  });
  function endDrag(ev){
    if (!dragging) return;
    dragging = false;
    try { svg.releasePointerCapture(ev.pointerId); } catch(e){}
  }
  svg.addEventListener('pointerup', endDrag);
  svg.addEventListener('pointercancel', endDrag);
  svg.addEventListener('dblclick', function(){ setView(Object.assign({}, initialView)); });
  function svgPoint(ev){
    const pt = svg.createSVGPoint();
    pt.x = ev.clientX; pt.y = ev.clientY;
    const ctm = svg.getScreenCTM();
    if (!ctm) return {x:0, y:0};
    const q = pt.matrixTransform(ctm.inverse());
    return {x:q.x, y:q.y};
  }
  function applyToggles(){
    document.querySelectorAll('input[data-target]').forEach(function(cb){
      const el = document.getElementById(cb.dataset.target);
      if (el) el.style.display = cb.checked ? '' : 'none';
    });
  }
  document.querySelectorAll('input[data-target]').forEach(function(cb){ cb.addEventListener('change', applyToggles); });
  applyToggles();

  const byId = {};
  DATA.buildingsRaw.forEach(function(b){ byId[b.id] = b; });
  function escHtml(s){
    return String(s === null || s === undefined ? '' : s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
  }
  function fmt(v, d){
    if (v === null || v === undefined || Number.isNaN(Number(v))) return '缺值';
    return Number(v).toFixed(d === undefined ? 2 : d);
  }
  function renderBuilding(id){
    const b = byId[id];
    if (!b) return;
    document.querySelectorAll('.raw-building').forEach(function(el){ el.classList.toggle('selected', el.dataset.id === id); });
    const target = b.id === DATA.targetId;
    const html =
      '<div class="info-grid">' +
      '<dt>源 ID</dt><dd class="mono">' + escHtml(b.id) + '</dd>' +
      '<dt>PLATEAU ID</dt><dd class="mono">' + escHtml(b.uroBuildingId) + '</dd>' +
      '<dt>距原点</dt><dd>' + fmt(b.distanceToOriginMetres, 2) + ' m</dd>' +
      '<dt>底面/顶面</dt><dd>' + fmt(b.base, 3) + ' / ' + fmt(b.top, 3) + ' m</dd>' +
      '<dt>measuredHeight</dt><dd>' + escHtml(b.measuredHeightRaw) + ' <span class="pill">' + escHtml(b.measuredHeightStatus) + '</span></dd>' +
      '<dt>有效高度</dt><dd><strong>' + fmt(b.effectiveHeight, 3) + ' m</strong> · ' + escHtml(b.effectiveHeightSource) + '</dd>' +
      '<dt>推断/降级</dt><dd>' + (b.heightInferred ? '<span class="pill" style="background:#5a2331;color:#ffd9df">推断</span> ' + escHtml(b.heightInferenceNote || '') : '否') + '</dd>' +
      '<dt>校验状态</dt><dd>' + escHtml(b.validationStatus) + (b.lod2Present ? ' · 有 LOD2' : ' · 仅 LOD1') + '</dd>' +
      '<dt>用途/类别</dt><dd>' + escHtml(b.class) + ' / ' + escHtml(b.usage) + '</dd>' +
      '<dt>源记录</dt><dd class="mono">' + escHtml(b.sourceRecord) + '</dd>' +
      '<dt>许可/署名</dt><dd>' + escHtml(b.license) + '<br><span class="attr">' + escHtml(b.attribution) + '</span></dd>' +
      '</div>' +
      (target ? '<div class="danger">此栋为原始缺值样本：measuredHeight=−9999，LOD1 上下差 3.000 m 仅作显式推断回退；既有快照不包含此 ID。</div>' : '');
    document.getElementById('building-info').innerHTML = html;
  }
  document.getElementById('layer-buildings-raw').addEventListener('click', function(ev){
    const path = ev.target.closest('.raw-building');
    if (path) renderBuilding(path.dataset.id);
  });
  renderBuilding(INITIAL.id);

  // 五点剖面小图。
  (function drawProfile(){
    const svgEl = document.getElementById('profile-chart');
    const pts = DATA.profile;
    const W = 380, H = 185, L = 42, R = 14, T = 14, B = 30;
    const maxM = Math.max.apply(null, pts.map(function(p){ return p.mGeodesic; }));
    const vals = [];
    pts.forEach(function(p){ vals.push(p.rawBilinearHeight, p.snapshotReferenceHeight); });
    const minY = Math.floor(Math.min.apply(null, vals) - 0.4);
    const maxY = Math.ceil(Math.max.apply(null, vals) + 0.4);
    const X = function(m){ return L + (m / maxM) * (W - L - R); };
    const Y = function(y){ return T + ((maxY - y) / (maxY - minY)) * (H - T - B); };
    let s = '';
    for (let i = 0; i <= 4; i++) {
      const yv = minY + (maxY - minY) * i / 4;
      const yy = Y(yv);
      s += '<line class="chart-grid" x1="' + L + '" y1="' + yy.toFixed(1) + '" x2="' + (W - R) + '" y2="' + yy.toFixed(1) + '"></line>';
      s += '<text class="chart-label" x="' + (L - 4) + '" y="' + (yy + 3).toFixed(1) + '" text-anchor="end">' + yv.toFixed(1) + '</text>';
    }
    for (let i = 0; i <= 4; i++) {
      const mv = maxM * i / 4;
      const xx = X(mv);
      s += '<line class="chart-grid" x1="' + xx.toFixed(1) + '" y1="' + T + '" x2="' + xx.toFixed(1) + '" y2="' + (H - B) + '"></line>';
      s += '<text class="chart-label" x="' + xx.toFixed(1) + '" y="' + (H - B + 13) + '" text-anchor="middle">' + mv.toFixed(0) + 'm</text>';
    }
    s += '<line class="chart-axis" x1="' + L + '" y1="' + (H - B) + '" x2="' + (W - R) + '" y2="' + (H - B) + '"></line>';
    s += '<line class="chart-axis" x1="' + L + '" y1="' + T + '" x2="' + L + '" y2="' + (H - B) + '"></line>';
    const rawPath = pts.map(function(p, i){ return (i ? 'L' : 'M') + X(p.mGeodesic).toFixed(1) + ' ' + Y(p.rawBilinearHeight).toFixed(1); }).join(' ');
    const refPath = pts.map(function(p, i){ return (i ? 'L' : 'M') + X(p.mGeodesic).toFixed(1) + ' ' + Y(p.snapshotReferenceHeight).toFixed(1); }).join(' ');
    s += '<path class="chart-line-raw" d="' + rawPath + '"></path>';
    s += '<path class="chart-line-ref" d="' + refPath + '"></path>';
    pts.forEach(function(p){
      s += '<circle class="chart-dot-raw" cx="' + X(p.mGeodesic).toFixed(1) + '" cy="' + Y(p.rawBilinearHeight).toFixed(1) + '" r="3"></circle>';
      s += '<circle class="chart-dot-ref" cx="' + X(p.mGeodesic).toFixed(1) + '" cy="' + Y(p.snapshotReferenceHeight).toFixed(1) + '" r="2.2"></circle>';
    });
    s += '<text class="chart-label" x="' + (W - R) + '" y="' + (T + 4) + '" text-anchor="end" style="fill:#fbbf24">原始双线性</text>';
    s += '<text class="chart-label" x="' + (W - R) + '" y="' + (T + 16) + '" text-anchor="end" style="fill:#38bdf8">快照参照（虚）</text>';
    svgEl.innerHTML = s;
  })();
  window.addEventListener('resize', updateScale);
  updateScale();
})();
</script>
</body>
</html>
`;
  const outPath = path.join(DIST, 'kamakura-source-audit.html');
  fs.writeFileSync(outPath, html, 'utf8');
  console.log(
    `[build_viewer] 写入 ${path.relative(ROOT, outPath)} (${Buffer.byteLength(html)} B)，` +
      `原始建筑 ${rawBuildings.length}，快照对照 ${snapshotBuildings.length}`
  );
}

main().catch((e) => fail(e.stack || String(e)));
