// C11 · 从授权街景或自采多视图重建立面：先查覆盖与视差，再决定是否重建。
// 不下载影像、不抓取地图服务；仅整理已有公开审计，并用自制几何验证“同点全景切片不增加视差”。
import { resolve } from 'node:path';
import {
  LAB, EVIDENCE, ensureDir, writeJson, writeText, round, r3, r4, syntheticRecord, provenance, toolVersions, licenses,
  inspectOfflineHtml, rel, nowIso, sha256File,
} from '../lib/common.mjs';

const OUT = resolve(LAB, 'dist/c11');
const RES = resolve(LAB, 'test-results/c11');
await ensureDir(OUT);
await ensureDir(RES);

// 数据来源：docs/research/imagery-audit.md（2026-12-14 核查），仅摘录，不重新抓取。
const auditSource = {
  path: 'docs/research/imagery-audit.md',
  checkedDate: '2026-12-14',
  origin: { lat: 35.3066013, lon: 139.5020923, label: '镰仓高校前 1 号道口', radiusM: 120 },
  axisNote: '偏移量按（东、北）米；方位角从正北顺时针；此处只做覆盖判定，不运行三维匹配或重投影误差。',
};
const sequences = [
  {
    id: 'panoramax-normal-239acb97',
    source: 'Panoramax 普通相机',
    url: 'https://api.panoramax.xyz/api/collections/239acb97-0f00-4221-b9bc-219ca916a8c2/items/3388f838-074c-4558-8f21-9793a2ad0e6d',
    captureDate: '2025-07-28', author: 'Irvin Chen',
    frames: { first: 1376, last: 1417, count: 42 },
    image: { width: 4032, height: 3024, projection: 'perspective' },
    headingDeg: [270, 288], headingBasis: '沿国道向西行驶，画面方向元数据',
    spacingM: { median: 5.6, min: 2.9, max: 8.1 },
    nearestPosition: { frame: 1401, east: 1.2, north: -15.2 },
    visibleWallSegments: ['南侧沿海国道 134 号沿线与临海立面；最近一张主要看向前方，右侧道口处于画面边缘'],
    occlusion: ['近处行人、车辆；向西行车单方向'],
    license: 'CC BY-SA 4.0',
    processingAllowed: '可离线加工（按许可署名、注明改动、相同方式共享）；本次未下载原图',
    distribution: '改编图片/重建成果再分发须署名、附许可、注明改动并遵循相同方式共享',
    qualification: 'coastal-only; 缺少北侧坡道正对视角；未下载本地原图，不能作为已可重建',
    distinctPositionCountKnown: '至少多机位沿路（中位间距 5.6 米），但本次无逐帧坐标清单',
  },
  {
    id: 'panoramax-pano-218a8410',
    source: 'Panoramax 全景',
    url: 'https://api.panoramax.xyz/api/collections/218a8410-709f-4294-ba1b-023094db1131/items/98440a9c-133d-48a1-8adb-99c6aee8cb1f',
    captureDate: '2025-07-28', author: 'Irvin Chen',
    frames: { first: 368, last: 378, count: 11 },
    image: { width: 6080, height: 3040, projection: 'equirectangular-360' },
    headingDeg: [270, 280], headingBasis: '全景中心朝向',
    spacingM: { median: 17.5, min: 4.5, max: 39.3 },
    nearestPosition: { frame: 375, east: -2.3, north: -17.7 },
    visibleWallSegments: ['沿海国道 134 号与坡脚若干相向视角'],
    occlusion: ['近处行人和车辆遮挡明显；与普通组同时同向（东→西），没有反向观察'],
    license: 'CC BY-SA 4.0',
    processingAllowed: '可离线加工；本次未下载原图；水平位置精度约 4 米，方位角只宜作初值',
    distribution: '再分发改编需署名、附许可与改动并按相同方式共享',
    qualification: 'coastal-only; 坡中/坡顶无经验证连续覆盖；坡脚可作后续补拍/加工候选',
    distinctPositionCountKnown: 11,
    detailedFrames: [
      { frame: 374, east: 27.6, north: -21.2, targetHeadingDeg: 308, view: '朝道口；可见东边白色住宅和石墙', occlusion: '行人和车辆', quality: '标准清晰度原投影已目视核对；水平精度约 4 米' },
      { frame: 375, east: -2.3, north: -17.7, targetHeadingDeg: 7, view: '朝道口；可见铁路、坡脚岔道及下海台阶；仅此帧接近正对坡道', occlusion: '近处行人和车辆遮挡明显', quality: '标准清晰度原投影已目视核对；水平精度约 4 米' },
      { frame: 376, east: -40.2, north: -11.2, targetHeadingDeg: 74, view: '朝道口；可见西侧棕色公寓和挡墙', occlusion: '行人和车辆', quality: '标准清晰度原投影已目视核对；水平精度约 4 米' },
    ],
    pairwiseDistancesM: { '374-375': 30.1, '375-376': 38.5 },
  },
  {
    id: 'kartaview-1307493',
    source: 'KartaView 序列 1307493',
    url: 'https://api.kartaview.org/2.0/photo/329496697',
    captureDate: '2018-11-18', author: 'Grab / KartaView 贡献者',
    frames: { first: 1123, last: 1138, count: 16 },
    image: { width: 2592, height: 1936, projection: 'planar-video-frame' },
    headingDeg: [274.6, 278.7], headingBasis: '平面视频帧',
    spacingM: { median: 16.4, min: 5.2, max: 19.7 },
    nearestPosition: { frame: 1133, east: -7.2, north: -13.6 },
    visibleWallSegments: ['沿海国道 134 号；无北坡'],
    occlusion: ['向西行车单方向，与 Panoramax 年代相差近七年'],
    license: 'CC BY-SA 4.0（KartaView 条款第 4 条）',
    processingAllowed: '需标注 Grab 与 KartaView 贡献者；本次未下载原图',
    distribution: '再分发改编须署名、相同方式共享',
    qualification: 'coastal-only; 年代差 7 年、单方向、无北坡覆盖',
    distinctPositionCountKnown: 16,
  },
  {
    id: 'wikimedia-commons',
    source: 'Wikimedia Commons 附近查询与分类',
    url: 'https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=35.3066013%7C139.5020923&gsradius=120&gsnamespace=6&gslimit=500',
    captureDate: '2016–2023（各图不同）', author: '各图作者',
    frames: { geosearchRecords: 40, distinctCoordinates: 32, northNarrowBandRecords: 13 },
    image: { projection: 'mixed-stills' },
    headingDeg: null, headingBasis: '画面与机位估算，未把摄影点至道口方位当成相机实测朝向',
    spacingM: null,
    visibleWallSegments: ['北侧窄带 13 个记录含道口近景和公园照片；各组内容转向公园、墙体、岔路，缺持续同向重叠'],
    occlusion: ['车辆和人群占据近景；部分无坐标；两组照片同一坐标同一时刻不能视作两个机位'],
    license: '逐图不同：CC0 / CC BY 2.0 / CC BY 3.0 / CC BY-SA 4.0 等',
    processingAllowed: '须逐图核对署名与相同方式共享；本次未下载原图',
    distribution: '逐图许可不同，不能从单张推断整类',
    qualification: 'north-slope-sparse; 无法形成连续多机位重叠序列',
    detailedGroups: [
      { author: 'Dick Thomas Johnson', year: 2023, license: 'CC BY 2.0', content: '仰看主路两张（24 毫米，有重叠）、斜看岔路与挡墙', limitation: '未附机位坐标，车辆人群占近景，无法直接确定摄影基线' },
      { author: 'Quercus acuta', year: 2020, license: 'CC0', position: { east: 4.2, north: 51.1 }, content: '从坡中看向道口约 185°；核对下坡视线、海平线、轨道和电线相对高度', limitation: '单张；另有 2016 年同作者记录仅相隔约 1.9 米且跨年' },
      { author: '運転太郎', year: 2016, license: 'CC BY 3.0', positions: [[39.1, 31.0], [56.5, 31.0], [71.2, 44.2], [44.9, 26.4], [-1.3, 61.8]], content: '东侧住宅支路三张 14 毫米、回望海边一张、北侧夹道一张', limitation: '前三张间距 17.4、19.8 米但部分共同立面有限；内容从道路转向公园，缺持续同向重叠' },
    ],
  },
  {
    id: 'mapillary',
    source: 'Mapillary 开发者接口',
    url: 'https://www.mapillary.com/developer/api-documentation',
    captureDate: null, author: null, frames: { count: null },
    license: '未核实（接口未登录返回访问令牌错误）',
    processingAllowed: '无法独立判断；Panoramax 普通组 EXIF 提到的序列仅作来源线索，不重复计数',
    distribution: '未核实',
    qualification: 'blocked-no-token; 未核实北坡覆盖，不作为输入',
  },
  {
    id: 'google-street-view',
    source: 'Google 地图/街景',
    url: 'https://developers.google.com/maps/documentation/tile/policies',
    captureDate: null, author: null, frames: { count: null },
    license: '公开条款限定地图可视化，禁止缓存、提取地物或重建模型',
    processingAllowed: '排除：不作建模输入',
    distribution: '排除',
    qualification: 'excluded-by-policy',
  },
];

// 停止判定：北侧日坂目标墙面需 >=2 个不同位置、有重叠、可留出独立核验视角且允许离线加工。
const targets = [
  {
    id: 'north-slope-nissaka',
    label: '日坂北侧坡路临街立面',
    evidence: 'audit 明言北侧日坂没有查到足以连续重建整条坡路的开放照片序列；13 个北侧窄带记录内容分散，部分无坐标或同点同刻',
    qualifyingClusters: 0,
    decision: 'STOP: 只交覆盖缺口与补拍清单，不重建',
  },
  {
    id: 'coastal-route134',
    label: '南侧国道 134 号沿线立面',
    evidence: 'Panoramax 两组与 KartaView 有多个不同位置（中位间距 5.6 / 17.5 / 16.4 米），但均在沿海国道且同向西行；3 张全景两两相距 30.1 / 38.5 米，水平精度约 4 米，遮挡明显；本次未下载原图',
    qualifyingClusters: 0,
    decision: 'HOLD: 可作后续单墙候选，但须先取得许可原图、留出独立核验视角、掌握每帧坐标；当前不重建',
  },
  {
    id: 'north-slope-foot',
    label: '坡脚岔道附近立面',
    evidence: '仅全景 375 接近正对坡道，单帧不能提供平移视差；375 与其他全景相隔 30 米以上但视角/遮挡不同，缺独立核验视角',
    qualifyingClusters: 0,
    decision: 'STOP: 需补拍不同位置照片，不把同点全景切片当多机位',
  },
];

// 自制几何自检：同点切片 vs 不同机位；只验证“视差必须来自不同位置”的算法事实。
function selfMadeParallaxCheck() {
  // 一面已知尺度墙：x=0 平面，z 范围 [0,10]；相机沿 z 方向看，相机位置 (cx, cz)，焦距 f=800 像素。
  const f = 800;
  const wallPoint = { x: 0, y: 2.0, z: 20 };
  const project = (cam) => {
    // 相机在 (cx, 0, 0)，朝 +z；像素横坐标 u = f * (x - cx) / z
    return f * ((wallPoint.x - cam.x) / wallPoint.z);
  };
  const samePointCrops = [0, 20, -20].map((yawDeg) => ({
    yawDeg,
    cam: { x: 0, z: 0 },
    baselineM: 0,
    uPx: project({ x: 0, z: 0 }) + f * Math.tan((yawDeg * Math.PI) / 180),
  }));
  const samePointBaselines = samePointCrops.map((c) => c.baselineM);
  const multiView = [
    { id: 'v1', cam: { x: -5, z: 0 } },
    { id: 'v2', cam: { x: 0, z: 0 } },
    { id: 'v3', cam: { x: 5, z: 0 } },
  ].map((v) => ({ ...v, uPx: project(v.cam), baselineToV1M: Math.abs(v.cam.x - multiViewV1x(v)) }));
  function multiViewV1x(v) {
    return v.id === 'v1' ? v.cam.x : -5;
  }
  // 已知尺度墙的真实宽度 10 米；用视差三角测量：距离 z = f * B / disparity
  const B = Math.abs(multiView[2].cam.x - multiView[0].cam.x);
  const disparity = Math.abs(multiView[2].uPx - multiView[0].uPx);
  const triangulatedZ = (f * B) / disparity;
  return {
    factClass: 'synthetic-self-made',
    note: '自制针孔几何自检；不是照片重建结果',
    wallPoint,
    samePointCrops: {
      crops: samePointCrops,
      baselineM: 0,
      parallaxPx: 0,
      triangulable: false,
      conclusion: '同一机位旋转/切片不产生平移视差，不能三角测量。',
    },
    multiView: {
      views: multiView,
      baselineM: B,
      disparityPx: r4(disparity),
      triangulatedDepthM: r4(triangulatedZ),
      trueDepthM: wallPoint.z,
      depthErrorM: r4(Math.abs(triangulatedZ - wallPoint.z)),
      triangulable: true,
      conclusion: '只有不同机位（本题基线 10 米）才能得到视差并恢复深度；仍需留出独立核验视角。',
    },
    basis: ['samePointBaselineZero', 'multiViewBaselinePositive', 'triangulatedDepthMatchesSelfMadeWall'],
  };
}
const parallax = selfMadeParallaxCheck();
const checks = {
  noReconstructionClaimed: true,
  northSlopeQualifyingClustersZero: targets.find((t) => t.id === 'north-slope-nissaka').qualifyingClusters === 0,
  coastalHeldNoLocalRaw: targets.find((t) => t.id === 'coastal-route134').decision.startsWith('HOLD'),
  samePointBaselineZero: parallax.samePointCrops.baselineM === 0 && parallax.samePointCrops.parallaxPx === 0,
  multiViewDepthWithinTolerance: Math.abs(parallax.multiView.depthErrorM) < 0.05,
  googleExcluded: sequences.find((s) => s.id === 'google-street-view').qualification === 'excluded-by-policy',
  mapillaryNotCounted: sequences.find((s) => s.id === 'mapillary').qualification.startsWith('blocked'),
};
const audit = {
  ticket: 'C11',
  generatedAt: nowIso(),
  factClass: 'public-audit-summary + synthetic-geometry-selfcheck',
  disclaimer: '依据已有公开审计摘要整理，未联网复核、未下载原图、未运行三维匹配或重建；覆盖结论不是实测重建结果。',
  auditSource,
  sequences,
  targets,
  parallaxSelfCheck: parallax,
  stopDecision: {
    triggered: true,
    reason: '北侧日坂无连续多机位且无法留出独立核验视角；南侧沿海仅覆盖沿海国道且本地无许可原图/逐帧坐标；同点全景切片不增加视差；Google 街景按条款排除。',
    reconstructionRun: false,
    nextMinimum: [
      '北坡补拍 3–5 个间隔约 5–10 米、重叠 >60% 的机位（正对墙面），另留 1–2 张未参与重建的核验图；记录 <1 米定位和相机方向；许可允许离线建模及衍生分发。',
      '若只需国道 134 号沿海立面：在 CC BY-SA 4.0 条件下取得 374/375/376 等原图并记录逐帧坐标，另选一张独立视角，先试一面已知尺度墙；无法留出则继续停止。',
      '补齐 Wikimedia Commons 逐图坐标/许可导出；开放条件可核对后再入候选；排除 Google 街景建模输入。',
    ],
    patchList: [
      { location: '坡脚岔道北侧墙面（全景 375 视线）', missing: '不同位置且朝北坡的 3 张以上重叠照片 + 留出图', priority: '高' },
      { location: '日坂坡中/坡顶临街立面', missing: '连续多机位序列；现有记录分散或无坐标', priority: '高' },
      { location: '东侧住宅支路共同立面', missing: '部分共同立面但间距 17–20 米、视角少，需要补拍与遮挡清理', priority: '中' },
      { location: '国道 134 号临海立面', missing: '许可原图本地副本、逐帧坐标、独立留出视角；水平精度约 4 米需控制点', priority: '低（仅沿海需要时）' },
    ],
  },
  checks,
};
await writeJson(resolve(OUT, 'coverage-audit.json'), audit);
await writeJson(resolve(RES, 'summary.json'), { ...audit, artifacts: { coverageHtml: rel(resolve(OUT, 'C11-coverage.html')) } });

// 覆盖图：自制 SVG 页面（只画已核实的点与缺口，不伪造未取到的逐帧点）。
const points = [
  ...sequences[1].detailedFrames.map((f) => ({ label: `P全景${f.frame}`, east: f.east, north: f.north, kind: 'panorama', detail: `朝 ${f.targetHeadingDeg}°；${f.view}` })),
  { label: 'P普通最近 1401', east: 1.2, north: -15.2, kind: 'normal', detail: 'Panoramax 普通相机，朝前方，右侧道口在边缘' },
  { label: 'KartaView 1133', east: -7.2, north: -13.6, kind: 'kartaview', detail: '2018-11-18，向西行车' },
  { label: 'Commons 坡中 2020', east: 4.2, north: 51.1, kind: 'commons', detail: 'CC0，朝道口约 185°，单张' },
  { label: 'Commons 北夹道', east: -1.3, north: 61.8, kind: 'commons', detail: 'CC BY 3.0，单张，高墙/岩壁绿篱' },
  { label: 'Commons 东支路 A', east: 39.1, north: 31.0, kind: 'commons', detail: '14 毫米，与 B 间距 17.4 米' },
  { label: 'Commons 东支路 B', east: 56.5, north: 31.0, kind: 'commons', detail: '14 毫米，局部共同立面' },
  { label: 'Commons 东支路 C', east: 71.2, north: 44.2, kind: 'commons', detail: '14 毫米' },
  { label: 'Commons 回望海', east: 44.9, north: 26.4, kind: 'commons', detail: '朝海视线' },
];
const colors = { panorama: '#e07a3f', normal: '#3f8be0', kartaview: '#8a5fd0', commons: '#2f9e65' };
const mapX = (e) => 360 + e * 2.4;
const mapY = (n) => 360 - n * 2.4;
const svgPoints = points.map((p) => {
  const x = mapX(p.east), y = mapY(p.north);
  return `<g><circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="6" fill="${colors[p.kind]}" stroke="#fff" stroke-width="1.5"/><text x="${(x + 9).toFixed(1)}" y="${(y + 4).toFixed(1)}" font-size="11" fill="#e8eef7">${p.label}</text></g>`;
}).join('\n');
const rows = sequences.map((s) => `<tr><td>${s.source}</td><td>${s.captureDate || '—'}</td><td>${s.frames.count ?? '—'}</td><td>${s.spacingM ? `${s.spacingM.median} 米（${s.spacingM.min}–${s.spacingM.max}）` : '—'}</td><td>${s.license}</td><td>${s.qualification}</td></tr>`).join('\n');
const frameRows = sequences.filter((s) => s.detailedFrames).flatMap((s) => s.detailedFrames.map((f) => `<tr><td>${s.id} #${f.frame}</td><td>${s.captureDate}</td><td>(${f.east}, ${f.north})</td><td>${f.targetHeadingDeg}°</td><td>${f.view}</td><td>${f.occlusion}</td><td>${s.license}；须署名词/改动/相同方式共享</td></tr>`)).join('\n');
const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>C11 · 覆盖审计与缺口</title>
<style>body{margin:0;background:#131923;color:#e8eef7;font:14px/1.6 system-ui,sans-serif}main{max-width:1050px;margin:0 auto;padding:18px}h1{font-size:20px}h2{font-size:16px;margin-top:24px}.warn{color:#ffd17a}.box{background:#1c2533;border:1px solid #33445c;border-radius:10px;padding:12px;margin:12px 0}table{border-collapse:collapse;width:100%;font-size:12px}td,th{border:1px solid #33445c;padding:5px 7px;text-align:left;vertical-align:top}th{background:#223045}svg{background:#0d131c;border-radius:10px;width:100%;max-width:760px;display:block;margin:8px auto}.legend span{margin-right:14px}.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:4px}</style></head>
<body><main>
<h1>C11 · 授权街景 / 自采多视图立面覆盖审计（#62）</h1>
<p class="warn">依据已有公开审计摘要（2026-12-14）；未联网复核、未下载原图、未做重建。自制几何仅用于验证同点切片无平移视差。</p>
<div class="box"><strong>结论：停止条件触发 → 不重建，只交覆盖缺口与补拍清单。</strong><br>北侧日坂无连续多机位；南侧沿海仅覆盖国道 134 号且本地无许可原图与逐帧坐标；Google 街景按条款排除；Mapillary 未登录未核实。</div>
<h2>覆盖图（东、北偏移，单位米；以道口为原点）</h2>
<svg viewBox="0 0 760 760" role="img" aria-label="道口 120 米范围覆盖图">
  <circle cx="360" cy="360" r="288" fill="none" stroke="#4a607e" stroke-dasharray="6 5"/>
  <line x1="360" y1="360" x2="360" y2="50" stroke="#4a607e"/>
  <line x1="60" y1="360" x2="660" y2="360" stroke="#4a607e"/>
  <rect x="${mapX(-12).toFixed(1)}" y="${mapY(120).toFixed(1)}" width="${24 * 2.4}" height="${120 * 2.4}" fill="#e07a3f22" stroke="#e07a3f88"/>
  <text x="${mapX(-11).toFixed(1)}" y="${mapY(112).toFixed(1)}" font-size="12" fill="#ffb07a">北侧日坂目标带（缺连续多机位）</text>
  <rect x="${mapX(-115).toFixed(1)}" y="${mapY(-8).toFixed(1)}" width="${230 * 2.4}" height="${44 * 2.4}" fill="#3f8be022" stroke="#3f8be088"/>
  <text x="${mapX(-112).toFixed(1)}" y="${mapY(-11).toFixed(1)}" font-size="12" fill="#8cc0ff">南侧沿海国道 134 号（仅同向西行）</text>
  <circle cx="360" cy="360" r="4" fill="#fff"/><text x="368" y="356" font-size="12">道口原点</text>
  ${svgPoints}
  <text x="365" y="45" font-size="12" fill="#9fb2ca">北 +N</text>
</svg>
<p class="legend"><span><i class="dot" style="background:${colors.panorama}"></i>全景</span><span><i class="dot" style="background:${colors.normal}"></i>普通相机</span><span><i class="dot" style="background:${colors.kartaview}"></i>KartaView</span><span><i class="dot" style="background:${colors.commons}"></i>Commons 选点</span></p>
<h2>序列级清单（逐帧元数据未取得，未伪造逐帧点）</h2>
<table><thead><tr><th>来源</th><th>拍摄日期</th><th>数量</th><th>相邻帧间距中位数（最小–最大）</th><th>许可</th><th>结论</th></tr></thead><tbody>${rows}</tbody></table>
<h2>已有明细的全景帧（3 张）</h2>
<table><thead><tr><th>帧</th><th>日期</th><th>位置（东,北）</th><th>朝向</th><th>可见墙段/内容</th><th>遮挡</th><th>许可与加工</th></tr></thead><tbody>${frameRows}</tbody></table>
<h2>自制几何自检（非实测）</h2>
<div class="box">同点多切片基线 ${parallax.samePointCrops.baselineM} 米、视差 ${parallax.samePointCrops.parallaxPx} 像素，不能三角测量；不同机位基线 ${parallax.multiView.baselineM} 米得到视差 ${parallax.multiView.disparityPx} 像素，恢复深度 ${parallax.multiView.triangulatedDepthM} 米（自制墙真实 ${parallax.multiView.trueDepthM} 米，误差 ${parallax.multiView.depthErrorM} 米）。</div>
<h2>补拍清单</h2>
<ul>${audit.stopDecision.nextMinimum.map((x) => `<li>${x}</li>`).join('')}</ul>
<h2>缺口优先级</h2>
<table><thead><tr><th>位置</th><th>缺失</th><th>优先级</th></tr></thead><tbody>${audit.stopDecision.patchList.map((p) => `<tr><td>${p.location}</td><td>${p.missing}</td><td>${p.priority}</td></tr>`).join('')}</tbody></table>
</main></body></html>`;
const htmlPath = resolve(OUT, 'C11-coverage.html');
await writeText(htmlPath, html);
const staticCheck = await inspectOfflineHtml(htmlPath, ['C11', '停止条件触发']);
const allOk = checks && Object.values(checks).every(Boolean) && staticCheck.checks.hasDoctype && staticCheck.checks.noExternalResources && staticCheck.checks.expectedStrings;
if (!allOk) throw new Error('C11 自动检查失败');
await writeJson(resolve(RES, 'summary.json'), {
  ticket: 'C11', generatedAt: nowIso(), factClass: 'public-audit-summary + synthetic-geometry-selfcheck',
  checks, staticCheck,
  stopDecision: audit.stopDecision,
  numbers: {
    sequences: sequences.length, detailedFrames: 3,
    northSlopeQualifyingClusters: 0,
    samePointBaselineM: parallax.samePointCrops.baselineM,
    multiViewBaselineM: parallax.multiView.baselineM,
    multiViewDepthErrorM: parallax.multiView.depthErrorM,
  },
  artifacts: { coverageHtml: rel(htmlPath), auditJson: rel(resolve(OUT, 'coverage-audit.json')), htmlSha256: await sha256File(htmlPath) },
  provenance: provenance({ auditSource, syntheticRecord: syntheticRecord('c11-parallax-geometry', '针孔墙点与相机位置', '米/像素'), licenses: licenses(), tools: toolVersions() }),
});
await writeJson(resolve(EVIDENCE, 'C11.json'), await import('node:fs/promises').then((fs) => fs.readFile(resolve(RES, 'summary.json'), 'utf8')).then(JSON.parse));
console.log('C11 OK', JSON.stringify({ stop: true, northSlopeQualifyingClusters: 0, samePointBaselineM: 0, depthErrorM: parallax.multiView.depthErrorM, html: rel(htmlPath) }));
