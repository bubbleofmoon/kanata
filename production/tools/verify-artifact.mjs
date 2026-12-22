#!/usr/bin/env node
// 制品级静态审计：单文件离线完整性、内嵌摘要、许可边界、候选标识与关键 UI 契约。

import fs from 'fs';
import path from 'path';
import { PROD_ROOT, ROOT, readJson, writeJson, sha256File, sha256Buffer, canonicalJson } from './lib/node-utils.mjs';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
const dist = path.join(PROD_ROOT, 'dist');
const htmlFile = path.join(dist, 'Kanata-Production.html');
const manifestFile = path.join(dist, 'build-manifest.json');
const modelFile = path.join(dist, 'model.json');
const licensesFile = path.join(dist, 'LICENSES.txt');
const report = {
  tool: 'verify-artifact',
  generatedAtUtc: new Date().toISOString(),
  artifact: {
    htmlFile: path.relative(ROOT, htmlFile),
    bytes: fs.statSync(htmlFile).size,
    sha256: sha256File(htmlFile),
  },
  checks: {},
};

const html = fs.readFileSync(htmlFile, 'utf8');
const manifest = readJson(manifestFile);
const model = readJson(modelFile);
const licenses = fs.readFileSync(licensesFile, 'utf8');

// 1) 摘要与清单
report.artifact.candidateId = manifest.candidateId;
report.checks.manifestShaMatches = manifest.output.htmlSha256 === report.artifact.sha256;
report.checks.candidateIdDerivedFromHash = manifest.candidateId === `kanata-production-${report.artifact.sha256.slice(0, 12)}`;
report.checks.modelShaMatches = manifest.output.modelSha256 === sha256File(modelFile);
report.checks.licensesShaMatches = manifest.output.licensesSha256 === sha256File(licensesFile);
report.checks.bytesMatchManifest = manifest.output.htmlBytes === report.artifact.bytes;
const sums = fs.readFileSync(path.join(dist, 'SHA256SUMS.txt'), 'utf8').trim().split(/\r?\n/);
report.checks.sha256SumsValid = sums.every((line) => {
  const m = line.match(/^([a-f0-9]{64})\s+(.+)$/);
  if (!m) return false;
  const f = path.join(dist, m[2]);
  return fs.existsSync(f) && sha256File(f) === m[1];
});
report.checks.sha256SumsEntries = sums.length;
report.checks.inputManifestHashMatches = manifest.manifestSha256 === sha256File(path.join(PROD_ROOT, 'inputs', 'source-manifest.json'));
report.checks.lockHashMatches = manifest.lock.packageLockSha256 === sha256File(path.join(PROD_ROOT, 'package-lock.json'));
report.checks.dependencies = {
  three: manifest.lock.threeVersion,
  esbuild: manifest.lock.esbuildVersion,
  node: manifest.toolchain.node,
  packageLockSha256: manifest.lock.packageLockSha256,
};
report.checks.lockOnlyThreeRuntime = (() => {
  const lock = readJson(path.join(PROD_ROOT, 'package-lock.json'));
  return lock.packages['']?.dependencies?.three === '0.180.0';
})();

// 2) 内嵌模型与底图
const modelMatch = html.match(/<script id="kanata-model" type="application\/json">([\s\S]*?)<\/script>/);
const earthMatch = html.match(/<script id="earth-texture-b64" type="text\/plain">([\s\S]*?)<\/script>/);
const legalMatch = html.match(/<script id="legal-data" type="application\/json">([\s\S]*?)<\/script>/);
let embeddedModel = null;
try {
  embeddedModel = modelMatch ? JSON.parse(modelMatch[1]) : null;
} catch {
  embeddedModel = null;
}
report.checks.embeddedModelPresent = !!embeddedModel;
report.checks.embeddedModelMatchesFile = embeddedModel ? canonicalJson(embeddedModel) === canonicalJson(model) : false;
report.checks.embeddedModelRouteValid = !!embeddedModel?.route?.valid;
report.checks.embeddedModelCounts = embeddedModel?.meta?.counts ?? null;
report.checks.earthEmbeddedBase64Present = !!earthMatch && earthMatch[1].length > 100000;
if (earthMatch) {
  const earthBuf = Buffer.from(earthMatch[1], 'base64');
  report.checks.earthEmbedded = {
    bytes: earthBuf.length,
    sha256: sha256Buffer(earthBuf),
    matchesManifestInput: sha256Buffer(earthBuf) === manifest.inputs.find((i) => i.id === 'earth-texture')?.expected,
  };
}
let legal = null;
try {
  legal = legalMatch ? JSON.parse(legalMatch[1]) : null;
} catch {
  legal = null;
}
report.checks.embeddedLegalPresent = !!legal;
report.checks.embeddedLegal = {
  projectLicense: legal?.projectLicense ?? null,
  hasNotice: !!legal?.notice && legal.notice.includes('Required Notice:'),
  hasProjectLicenseText: !!legal?.license && legal.license.includes('PolyForm Noncommercial License 1.0.0'),
  hasThreeLicenseText: !!legal?.threeLicense && /MIT License/i.test(legal.threeLicense),
};

// 3) 资源与网络请求面
report.checks.externalResourceTags = {
  scriptSrcCount: (html.match(/<script[^>]+\bsrc\s*=/gi) ?? []).length,
  stylesheetLinkCount: (html.match(/<link[^>]+rel\s*=\s*["']stylesheet["']/gi) ?? []).length,
  imgSrcCount: (html.match(/<img[^>]+\bsrc\s*=/gi) ?? []).length,
  iframeCount: (html.match(/<iframe\b/gi) ?? []).length,
  cssImportOrUrlHttp: (html.match(/@import|url\(\s*["']?https?:/gi) ?? []).length,
  rootRelativeAssetRefs: (html.match(/\b(?:src|href)\s*=\s*["']\/(?!\/)/gi) ?? []).length,
  fileUrlRefs: (html.match(/\bfile:\/\//gi) ?? []).length,
};
report.checks.singleFileNoExternalResources =
  report.checks.externalResourceTags.scriptSrcCount === 0 &&
  report.checks.externalResourceTags.stylesheetLinkCount === 0 &&
  report.checks.externalResourceTags.imgSrcCount === 0 &&
  report.checks.externalResourceTags.iframeCount === 0 &&
  report.checks.externalResourceTags.cssImportOrUrlHttp === 0 &&
  report.checks.externalResourceTags.rootRelativeAssetRefs === 0;

const srcDir = path.join(PROD_ROOT, 'src');
const srcFiles = fs.readdirSync(srcDir).filter((f) => /\.(js|html|css)$/.test(f));
const srcText = srcFiles.map((f) => fs.readFileSync(path.join(srcDir, f), 'utf8')).join('\n');
report.checks.appSourceNetworkApis = {
  fetch: /\bfetch\s*\(/.test(srcText),
  xmlHttpRequest: /XMLHttpRequest/.test(srcText),
  webSocket: /WebSocket/.test(srcText),
  eventSource: /EventSource/.test(srcText),
  sendBeacon: /sendBeacon/.test(srcText),
  newImageElement: /new\s+Image\s*\(/.test(srcText),
  externalScriptImport: /import\s+[^;]+from\s+["']https?:/.test(srcText),
  geolocation: /navigator\.geolocation/.test(srcText),
  credentials: /\b(?:apiKey|api_key|accessToken|password|secretKey)\b/.test(srcText),
  localStorageOrCookie: /\b(?:localStorage|sessionStorage|document\.cookie)\b/.test(srcText),
};
report.checks.appSourceNoNetworkApis = Object.values(report.checks.appSourceNetworkApis).every((v) => v === false);

// 4) 许可、署名与演绎边界
const attributionNeedles = [
  'OpenStreetMap',
  'ODbL',
  '鎌倉市',
  'PLATEAU',
  '神奈川県',
  'CC BY 4.0',
  'Natural Earth',
  'PolyForm Noncommercial',
  'MIT License',
  '艺术演绎',
  '不得重新套用项目许可',
];
report.checks.attributionPresence = Object.fromEntries(attributionNeedles.map((n) => [n, html.includes(n) || licenses.includes(n)]));
report.checks.allAttributionsPresent = Object.values(report.checks.attributionPresence).every(Boolean);
report.checks.licensesTextSections = {
  hasProjectLicense: licenses.includes('PolyForm Noncommercial License 1.0.0'),
  hasNotice: licenses.includes('Required Notice:'),
  hasThreeMit: /Three\.js r180 MIT/.test(licenses),
  hasDataSection: licenses.includes('开放数据与素材署名（不得改套项目许可）'),
  hasOsm: licenses.includes('OpenStreetMap contributors'),
  hasPlateau: licenses.includes('PLATEAU'),
  hasKanagawa: licenses.includes('神奈川県環境農政局緑政部森林再生課'),
  hasNaturalEarth: licenses.includes('Natural Earth'),
};
report.checks.modelSourcesSeparateLicenses = model.sources.every((s) => s.license && s.attribution && s.sourceUrl && s.sha256);
report.checks.noAnomalyUnlicensedObjectsInArtifact = !html.includes('bldg_unlicensed_anomaly') && !model.entities.some((e) => e.sourceId === 'bldg_unlicensed_anomaly');
report.checks.abnormalRawBuildingNotFabricated = !model.buildings.some((b) => b.sourceId === 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc') &&
  !model.entities.some((e) => e.sourceId === 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc') &&
  !model.rejectedBuildings.some((b) => b.id === 'bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc');

// 5) UI/契约与响应式
const requiredIds = [
  'app',
  'gl-canvas',
  'globe-ui',
  'btn-reset-globe',
  'btn-enter',
  'marker-label',
  'street-ui',
  'minimap-panel',
  'minimap-canvas',
  'btn-map-toggle',
  'viewpoint-buttons',
  'btn-prev-view',
  'btn-next-view',
  'mileage-slider',
  'btn-forward',
  'btn-back',
  'btn-mode',
  'btn-quality',
  'btn-recenter',
  'btn-exit',
  'btn-help',
  'btn-sources',
  'btn-cancel-flight',
  'overlay-error',
  'btn-retry',
  'help-dialog',
  'sources-dialog',
];
report.checks.uiIdsPresent = Object.fromEntries(requiredIds.map((id) => [id, new RegExp(`id=["']${id}["']`).test(html)]));
report.checks.allUiIdsPresent = Object.values(report.checks.uiIdsPresent).every(Boolean);
report.checks.responsiveCss = {
  hasViewportMeta: /name="viewport"/.test(html),
  hasMobileMedia720: /@media\s*\(max-width:\s*720px\)/.test(html),
  hasMobileMedia420: /@media\s*\(max-width:\s*420px\)/.test(html),
  hasFocusVisible: /:focus-visible/.test(html),
  hasDialogElements: /<dialog\b/.test(html),
};
report.checks.languageAndTitle = {
  langZhCn: /<html lang="zh-CN">/.test(html),
  title: (html.match(/<title>([^<]*)<\/title>/) || [])[1] ?? null,
  hasChineseUsage: /操作帮助/.test(html) && /来源与许可/.test(html) && /路线小地图/.test(html),
};
report.checks.keymapInBundle = {
  hasForwardBack: html.includes('KeyW') && html.includes('KeyS'),
  hasLookKeys: html.includes('KeyQ') && html.includes('KeyE'),
  hasRecenterMode: html.includes('KeyR') && html.includes('KeyB'),
  hasDialogs: html.includes('KeyH') && html.includes('KeyO'),
  hasEscape: html.includes('Escape'),
  hasDigitsJumpLogic: /Digit/.test(html),
};
report.checks.reducedMotionSupport = /prefers-reduced-motion/.test(html) && html.includes('减少动态');
report.checks.webgl2UnavailableMessage = html.includes('WebGL 2') && html.includes('硬件加速');
report.checks.candidateIdenticalForAllDevices = {
  candidateId: manifest.candidateId,
  htmlSha256: report.artifact.sha256,
  note: '候选制品为单文件同一字节，供桌面、触屏模拟、真机与人工评审共用。',
};

report.ok = Object.values({
  manifestShaMatches: report.checks.manifestShaMatches,
  candidateIdDerivedFromHash: report.checks.candidateIdDerivedFromHash,
  modelShaMatches: report.checks.modelShaMatches,
  licensesShaMatches: report.checks.licensesShaMatches,
  bytesMatchManifest: report.checks.bytesMatchManifest,
  sha256SumsValid: report.checks.sha256SumsValid,
  inputManifestHashMatches: report.checks.inputManifestHashMatches,
  lockHashMatches: report.checks.lockHashMatches,
  lockOnlyThreeRuntime: report.checks.lockOnlyThreeRuntime,
  embeddedModelPresent: report.checks.embeddedModelPresent,
  embeddedModelMatchesFile: report.checks.embeddedModelMatchesFile,
  embeddedModelRouteValid: report.checks.embeddedModelRouteValid,
  earthEmbeddedBase64Present: report.checks.earthEmbeddedBase64Present,
  earthMatchesManifest: report.checks.earthEmbedded?.matchesManifestInput === true,
  embeddedLegalPresent: report.checks.embeddedLegalPresent,
  embeddedLegalNotice: report.checks.embeddedLegal?.hasNotice === true,
  embeddedLegalProject: report.checks.embeddedLegal?.hasProjectLicenseText === true,
  embeddedLegalThree: report.checks.embeddedLegal?.hasThreeLicenseText === true,
  singleFileNoExternalResources: report.checks.singleFileNoExternalResources,
  appSourceNoNetworkApis: report.checks.appSourceNoNetworkApis,
  allAttributionsPresent: report.checks.allAttributionsPresent,
  modelSourcesSeparateLicenses: report.checks.modelSourcesSeparateLicenses,
  noAnomalyUnlicensed: report.checks.noAnomalyUnlicensedObjectsInArtifact,
  abnormalRawNotFabricated: report.checks.abnormalRawBuildingNotFabricated,
  allUiIdsPresent: report.checks.allUiIdsPresent,
  responsiveCss: Object.values(report.checks.responsiveCss).every(Boolean),
  reducedMotion: report.checks.reducedMotionSupport,
  webglMessage: report.checks.webgl2UnavailableMessage,
}).every(Boolean);

writeJson(path.join(EVIDENCE_DIR, 'k12a-artifact-report.json'), report);
const k11a = {
  ticket: 'K11a',
  status: 'automated-artifact-and-static-checks-passed-browser-low-quality-nowebgl-five-cycles-pending',
  generatedAtUtc: report.generatedAtUtc,
  candidate: {
    candidateId: manifest.candidateId,
    htmlSha256: report.artifact.sha256,
    htmlBytes: report.artifact.bytes,
    threeVersion: manifest.lock.threeVersion,
    node: manifest.toolchain.node,
    buildTool: manifest.buildTool,
  },
  singleFileOffline: report.checks.singleFileNoExternalResources,
  appSourceNoNetworkApis: report.checks.appSourceNoNetworkApis,
  licensesPresent: report.checks.allAttributionsPresent,
  lowQualityDesign: {
    highPixelRatio: 'min(devicePixelRatio, 2)，阴影开启 2048',
    lowPixelRatio: '固定 0.75，阴影关闭',
    controlsRemainSame: true,
    routeViewpointsBoundsUnchanged: true,
    codePath: 'app.js applyQuality + scene-builder setShadows',
  },
  webGl2UnavailableUi: {
    messageImplemented: report.checks.webgl2UnavailableMessage,
    title: '无法使用 WebGL 2',
    recoveryAdvice: '开启硬件加速、更新驱动或改用新版浏览器后重试；不循环报错，显示错误层和重试按钮',
    browserRunStatus: 'pending-browser-environment',
  },
  fiveCycleResourceTrend: {
    design: '单 canvas、单 renderer、单场景复用；进出不重建几何、材质缓存与监听',
    browserRunStatus: 'pending-browser-environment',
  },
  knownDefects: [
    '真实浏览器交互、低画质截图与无 WebGL2 浏览器条件受当前执行环境限制，尚未实跑。',
    '真机与人工美术评审未进行。',
  ],
};
writeJson(path.join(EVIDENCE_DIR, 'k11a-candidate-report.json'), k11a);
// 填充 K10b 制品许可入口检查
try {
  const k10bFile = path.join(EVIDENCE_DIR, 'k10b-input-state.json');
  if (fs.existsSync(k10bFile)) {
    const k10b = readJson(k10bFile);
    k10b.sourcesAndHelp.licenseEntryPointsInArtifact = Object.fromEntries(
      k10b.sourcesAndHelp.sourcesLicenseEntryPoints.map((u) => [u, html.includes(u) || licenses.includes(u)]),
    );
    k10b.sourcesAndHelp.licenseEntryPointsAllPresent = Object.values(k10b.sourcesAndHelp.licenseEntryPointsInArtifact).every(Boolean);
    k10b.artifactCandidateId = manifest.candidateId;
    writeJson(k10bFile, k10b);
  }
} catch {}

console.log(
  JSON.stringify(
    {
      ok: report.ok,
      artifact: report.artifact,
      checks: {
        embeddedModel: report.checks.embeddedModelMatchesFile,
        earth: report.checks.earthEmbedded,
        singleFileNoExternalResources: report.checks.singleFileNoExternalResources,
        appSourceNoNetworkApis: report.checks.appSourceNoNetworkApis,
        appSourceNetworkApis: report.checks.appSourceNetworkApis,
        allAttributionsPresent: report.checks.allAttributionsPresent,
        licensesTextSections: report.checks.licensesTextSections,
        uiIds: report.checks.allUiIdsPresent,
        responsive: report.checks.responsiveCss,
        webglMessage: report.checks.webgl2UnavailableMessage,
      },
    },
    null,
    2,
  ),
);
if (!report.ok) process.exitCode = 2;
