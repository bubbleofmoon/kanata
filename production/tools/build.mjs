#!/usr/bin/env node
// 离线单文件构建：验证输入摘要 → 生成模型 → esbuild 打包 Three.js 应用 → 内联 HTML/资源/许可。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import * as esbuild from 'esbuild';
import {
  ROOT,
  PROD_ROOT,
  loadInputs,
  writeJson,
  writeText,
  sha256File,
  sha256Buffer,
  deviceInfo,
} from './lib/node-utils.mjs';
import { buildSceneModel, buildModelReport } from '../src/model-builder.js';

function parseArgs(argv) {
  const args = {
    inputDir: path.join(PROD_ROOT, 'inputs'),
    outDir: path.join(PROD_ROOT, 'dist'),
    overridesPath: null,
    sceneRulesPath: null,
    failOnHashMismatch: true,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input') args.inputDir = path.resolve(argv[++i]);
    else if (a === '--out-dir') args.outDir = path.resolve(argv[++i]);
    else if (a === '--overrides') {
      const v = argv[++i];
      args.overridesPath = v === 'none' ? false : path.resolve(v);
    } else if (a === '--scene-rules') args.sceneRulesPath = path.resolve(argv[++i]);
    else if (a === '--allow-hash-mismatch') args.failOnHashMismatch = false;
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

function readTextSafe(file) {
  try {
    return fs.readFileSync(file, 'utf8');
  } catch {
    return '';
  }
}

function escapeForScript(text) {
  return text.replace(/<\/script/gi, '<\\/script');
}

export async function buildArtifact(args) {
  const started = Date.now();
  let sceneRules = null;
  if (args.sceneRulesPath) sceneRules = JSON.parse(fs.readFileSync(args.sceneRulesPath, 'utf8'));
  const loaded = loadInputs({
    inputDir: args.inputDir,
    overridesPath: args.overridesPath,
    sceneRules,
  });
  if (loaded.errors.length) {
    throw new Error(`输入校验失败：${JSON.stringify(loaded.errors)}`);
  }
  const hashMismatch = loaded.hashChecks.filter((h) => h.status !== 'match');
  if (hashMismatch.length && args.failOnHashMismatch) {
    throw new Error(`输入摘要不符：${JSON.stringify(hashMismatch)}`);
  }
  const model = buildSceneModel({
    kamakura: loaded.kamakura,
    plateau: loaded.plateau,
    terrain: loaded.terrain,
    manifest: loaded.manifest,
    overrides: loaded.overrides,
    options: { sceneRules: loaded.sceneRules ?? {} },
  });
  const modelReport = buildModelReport(model);
  if (!model.route.valid) {
    throw new Error(`路线无效，拒绝交付可走场景：${JSON.stringify(model.route.diagnostics)}`);
  }

  const outDir = args.outDir;
  fs.mkdirSync(outDir, { recursive: true });
  const modelText = JSON.stringify(model, null, 2) + '\n';
  const modelFile = path.join(outDir, 'model.json');
  writeText(modelFile, modelText);
  const modelReportFile = path.join(outDir, 'model-report.json');
  writeJson(modelReportFile, { ...modelReport, inputHashChecks: loaded.hashChecks, modelSha256: sha256Buffer(Buffer.from(modelText, 'utf8')) });

  // 许可与来源文本（只读根仓库与依赖许可）
  const projectLicense = readTextSafe(path.join(ROOT, 'LICENSE'));
  const notice = readTextSafe(path.join(ROOT, 'NOTICE'));
  const threeLicense = readTextSafe(path.join(PROD_ROOT, 'node_modules', 'three', 'LICENSE'));
  const legal = {
    projectLicense: 'PolyForm Noncommercial License 1.0.0',
    projectLicenseUrl: 'https://polyformproject.org/licenses/noncommercial/1.0.0/',
    notice,
    license: projectLicense,
    threeLicense,
    threeVersion: '0.180.0',
  };

  // 嵌入地球底图
  const earthFile = path.join(args.inputDir, 'assets', 'earth.webp');
  if (!fs.existsSync(earthFile)) throw new Error('缺少地球底图输入 assets/earth.webp');
  const earthB64 = fs.readFileSync(earthFile).toString('base64');

  // 打包前端
  let bundleText;
  const prebuilt = process.env.KANATA_PREBUILT_BUNDLE;
  if (prebuilt && fs.existsSync(prebuilt)) {
    // 受限沙箱禁止 Node 启动 esbuild 子进程时，由 tools/build.ps1 先用原生 CLI 生成同一选项的包。
    bundleText = fs.readFileSync(prebuilt, 'utf8');
  } else {
    const bundleResult = await esbuild.build({
      entryPoints: [path.join(PROD_ROOT, 'src', 'main.js')],
      bundle: true,
      format: 'iife',
      target: ['es2020'],
      minify: true,
      charset: 'utf8',
      write: false,
      legalComments: 'none',
      logLevel: 'silent',
      absWorkingDir: PROD_ROOT,
    });
    bundleText = bundleResult.outputFiles[0].text;
  }
  const cssText = fs.readFileSync(path.join(PROD_ROOT, 'src', 'style.css'), 'utf8');
  const template = fs.readFileSync(path.join(PROD_ROOT, 'src', 'index.template.html'), 'utf8');
  const html = template
    .replace('/*__CSS__*/', () => cssText)
    .replace('/*__MODEL__*/', () => escapeForScript(modelText))
    .replace('/*__EARTH__*/', () => earthB64)
    .replace('/*__LEGAL__*/', () => escapeForScript(JSON.stringify(legal)))
    .replace('/*__BUNDLE__*/', () => escapeForScript(bundleText));

  const htmlFile = path.join(outDir, 'Kanata-Production.html');
  writeText(htmlFile, html);
  const htmlSha = sha256Buffer(Buffer.from(html, 'utf8'));

  // 独立许可文本文件
  const licensesText = [
    'Required Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)',
    '',
    '== 项目软件许可 ==',
    projectLicense,
    '',
    '== 第三方声明 / NOTICE ==',
    notice,
    '',
    '== Three.js r180 MIT 许可 ==',
    threeLicense,
    '',
    '== 开放数据与素材署名（不得改套项目许可） ==',
    ...model.sources.map(
      (s) =>
        `- ${s.id}\n  来源：${s.source}\n  版本：${s.version}\n  许可：${s.license}\n  署名：${s.attribution}\n  链接：${s.sourceUrl}\n  摘要：${s.sha256}\n  加工：${s.processing}`,
    ),
  ].join('\n');
  const licensesFile = path.join(outDir, 'LICENSES.txt');
  writeText(licensesFile, licensesText + '\n');

  const lockSha = sha256File(path.join(PROD_ROOT, 'package-lock.json'));
  const manifest = {
    schema: 1,
    candidateName: model.meta.candidateName,
    candidateId: `kanata-production-${htmlSha.slice(0, 12)}`,
    dataVersion: model.meta.dataVersion,
    buildTool: 'production/tools/build.mjs',
    entry: 'production/src/main.js',
    output: {
      html: 'Kanata-Production.html',
      htmlBytes: Buffer.byteLength(html, 'utf8'),
      htmlSha256: htmlSha,
      model: 'model.json',
      modelSha256: sha256Buffer(Buffer.from(modelText, 'utf8')),
      licenses: 'LICENSES.txt',
      licensesSha256: sha256File(licensesFile),
    },
    inputs: loaded.hashChecks,
    manifestSha256: sha256File(path.join(args.inputDir, 'source-manifest.json')),
    lock: {
      packageJsonSha256: sha256File(path.join(PROD_ROOT, 'package.json')),
      packageLockSha256: lockSha,
      threeVersion: '0.180.0',
      esbuildVersion: esbuild.version,
    },
    toolchain: {
      node: process.version,
      esbuild: esbuild.version,
      three: '0.180.0',
      os: process.platform,
    },
    counts: {
      routeLengthMetres: model.route.length,
      buildingsAccepted: model.buildings.length,
      buildingsRejected: model.rejectedBuildings.length,
      viewpoints: model.route.views.length,
      entities: model.entities.length,
    },
    overrides: {
      applied: model.overrides.applied.length,
      stale: model.overrides.stale.length,
      file: loaded.overridesPath ? path.relative(ROOT, loaded.overridesPath) : null,
    },
    offline: {
      singleFile: true,
      externalRequestsAtRuntime: 'none (embedded data, model, earth texture and code)',
      earthTextureEmbedded: true,
    },
  };
  const manifestFile = path.join(outDir, 'build-manifest.json');
  writeJson(manifestFile, manifest);
  const sums = [
    `${htmlSha}  Kanata-Production.html`,
    `${sha256File(modelFile)}  model.json`,
    `${sha256File(licensesFile)}  LICENSES.txt`,
    `${sha256File(manifestFile)}  build-manifest.json`,
  ].join('\n');
  writeText(path.join(outDir, 'SHA256SUMS.txt'), sums + '\n');
  return { htmlFile, manifest, manifestFile, modelFile, licensesFile };
}

async function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('用法: node tools/build.mjs [--input dir] [--out-dir dir] [--overrides file|none] [--scene-rules file]');
    return;
  }
  try {
    const result = await buildArtifact(args);
    console.log(
      JSON.stringify(
        {
          htmlFile: result.htmlFile,
          candidateId: result.manifest.candidateId,
          htmlBytes: result.manifest.output.htmlBytes,
          htmlSha256: result.manifest.output.htmlSha256,
          modelSha256: result.manifest.output.modelSha256,
          outputDir: path.dirname(result.htmlFile),
          counts: result.manifest.counts,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(err?.message ?? String(err));
    process.exitCode = 1;
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
