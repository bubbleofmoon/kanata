#!/usr/bin/env node
// 依次运行 Node 端全部可复跑验证（需要先完成 build）。浏览器测试单独用 verify:browser。
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { PROD_ROOT } from './lib/node-utils.mjs';

const required = [
  ['verify-data.mjs', 'K7a/K7b/K7c 数据与异常'],
  ['verify-scene.mjs', 'K9a/K9b/K9c 场景/材质/规则/时间线'],
  ['verify-controls.mjs', 'K8a/K8b/K10a/K10b 状态与地图投影'],
  ['verify-artifact.mjs', 'K11a/K12a 制品静态审计'],
  ['verify-dom-stub.mjs', '应用启动与 WebGL 缺失提示桩测试'],
  ['rollback-preview.mjs', 'K12a/K12b 本地子路径与回滚预览'],
  ['write-browser-status.mjs', '浏览器/真机/人工未测项汇总'],
];

if (!fs.existsSync(path.join(PROD_ROOT, 'dist', 'Kanata-Production.html'))) {
  console.error('缺少 production/dist/Kanata-Production.html，请先构建：node tools/build.mjs 或 pwsh -File tools/build.ps1');
  process.exit(1);
}

let failed = false;
for (const [file, label] of required) {
  console.log(`\n== ${label} (${file}) ==`);
  const prevExit = process.exitCode;
  process.exitCode = 0;
  try {
    await import(`./${file}`);
  } catch (err) {
    console.error(err?.stack ?? String(err));
    failed = true;
  }
  if (process.exitCode && process.exitCode !== 0) {
    failed = true;
    console.error(`[失败] ${file} exitCode=${process.exitCode}`);
  }
  process.exitCode = prevExit;
}
console.log(failed ? '\n部分验证失败，请查看 docs/evidence/production。' : '\nNode 端验证全部通过；浏览器/真机/人工项见 verification-status-matrix.json。');
process.exitCode = failed ? 1 : 0;
