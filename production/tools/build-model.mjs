#!/usr/bin/env node
// 构建独立场景模型（不依赖渲染器）。默认读取 production/inputs 下固定快照。
import path from 'path';
import { PROD_ROOT, loadInputs, writeJson, writeText, sha256File, sha256Buffer, canonicalJson } from './lib/node-utils.mjs';
import { buildSceneModel, buildModelReport } from '../src/model-builder.js';
import fs from 'fs';

function parseArgs(argv) {
  const args = {
    inputDir: path.join(PROD_ROOT, 'inputs'),
    manifestPath: null,
    overridesPath: null,
    sceneRulesPath: null,
    outDir: path.join(PROD_ROOT, 'dist'),
    reportOut: null,
  };
  for (let i = 2; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--input') args.inputDir = path.resolve(argv[++i]);
    else if (a === '--manifest') args.manifestPath = path.resolve(argv[++i]);
    else if (a === '--overrides') {
      const v = argv[++i];
      args.overridesPath = v === 'none' ? false : path.resolve(v);
    } else if (a === '--scene-rules') args.sceneRulesPath = path.resolve(argv[++i]);
    else if (a === '--out-dir') args.outDir = path.resolve(argv[++i]);
    else if (a === '--report-out') args.reportOut = path.resolve(argv[++i]);
    else if (a === '--help' || a === '-h') args.help = true;
  }
  return args;
}

export function buildModelFromOptions(args) {
  let sceneRules = null;
  if (args.sceneRulesPath) sceneRules = JSON.parse(fs.readFileSync(args.sceneRulesPath, 'utf8'));
  const loaded = loadInputs({
    inputDir: args.inputDir,
    manifestPath: args.manifestPath,
    overridesPath: args.overridesPath,
    sceneRules,
  });
  const model = buildSceneModel({
    kamakura: loaded.kamakura,
    plateau: loaded.plateau,
    terrain: loaded.terrain,
    manifest: loaded.manifest,
    overrides: loaded.overrides,
    options: { sceneRules: loaded.sceneRules ?? {} },
  });
  const report = buildModelReport(model);
  const fullReport = {
    ...report,
    inputHashChecks: loaded.hashChecks,
    inputLoadErrors: loaded.errors,
    overridesFile: loaded.overridesPath ?? null,
    modelSha256: null,
  };
  return { loaded, model, report: fullReport };
}

export function writeModelOutputs({ outDir, model, report, reportOut = null }) {
  fs.mkdirSync(outDir, { recursive: true });
  const modelText = JSON.stringify(model, null, 2) + '\n';
  const modelFile = path.join(outDir, 'model.json');
  writeText(modelFile, modelText);
  report.modelSha256 = sha256Buffer(Buffer.from(modelText, 'utf8'));
  const reportFile = reportOut ?? path.join(outDir, 'model-report.json');
  writeJson(reportFile, report);
  return { modelFile, reportFile, modelSha256: report.modelSha256 };
}

function main() {
  const args = parseArgs(process.argv);
  if (args.help) {
    console.log('用法: node tools/build-model.mjs [--input dir] [--overrides file|none] [--scene-rules file] [--out-dir dir]');
    return;
  }
  const { loaded, model, report } = buildModelFromOptions(args);
  const outputs = writeModelOutputs({ outDir: args.outDir, model, report, reportOut: args.reportOut });
  console.log(
    JSON.stringify(
      {
        modelFile: outputs.modelFile,
        reportFile: outputs.reportFile,
        modelSha256: outputs.modelSha256,
        routeValid: model.route.valid,
        routeLength: model.route.length,
        buildingsAccepted: model.buildings.length,
        buildingsRejected: model.rejectedBuildings.length,
        entityCount: model.entities.length,
        errorCount: report.errorCount,
        overridesApplied: model.overrides.applied.length,
        overridesStale: model.overrides.stale.length,
        inputErrors: loaded.errors.length,
      },
      null,
      2,
    ),
  );
  if (loaded.errors.length || !model.route.valid) process.exitCode = 2;
}

import { fileURLToPath } from 'url';
if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url))) {
  main();
}
