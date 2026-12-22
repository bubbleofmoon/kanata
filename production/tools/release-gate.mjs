#!/usr/bin/env node
// 发布闸门：本任务未获发布授权，脚本只核对本地候选与回滚演练证据，不访问网络、不修改线上。
import fs from 'fs';
import path from 'path';
import { PROD_ROOT, ROOT, readJson, writeJson, sha256File } from './lib/node-utils.mjs';

const evidenceDir = path.join(ROOT, 'docs', 'evidence', 'production');
const dist = path.join(PROD_ROOT, 'dist');
const manifest = readJson(path.join(dist, 'build-manifest.json'));
const artifact = readJson(path.join(evidenceDir, 'k12a-artifact-report.json'));
const rollback = readJson(path.join(evidenceDir, 'k12a-rollback-preview.json'));
const subpath = readJson(path.join(evidenceDir, 'k12b-subpath-preview.json'));
const currentHtmlHash = sha256File(path.join(dist, 'Kanata-Production.html'));

const requiredApprovals = [
  { id: 'owner-release-authorization', status: 'missing', detail: '缺少项目负责人对本次候选制品与上线窗口的单独确认；创建工单不构成发布许可。' },
  { id: 'visual-review', status: 'pending', detail: '人工美术评审尚未完成。' },
  { id: 'real-device-performance', status: 'pending', detail: '缺少至少一台真实手机的 30 秒帧间隔采样与触屏复测。' },
  { id: 'release-window', status: 'pending', detail: '上线窗口未确认。' },
];
const decision = requiredApprovals.some((a) => a.status !== 'approved') ? 'blocked' : 'ready';

const report = {
  ticket: 'K12b',
  status: decision === 'blocked' ? 'blocked-not-published' : 'ready-not-published',
  generatedAtUtc: new Date().toISOString(),
  published: false,
  networkRequestsMade: 0,
  releaseAuthorization: {
    authorized: false,
    reason: '依照 K12b 的发布条件，当前未取得候选制品与上线窗口的单独确认。',
    requiredApprovals,
  },
  candidate: {
    candidateId: manifest.candidateId,
    htmlSha256: currentHtmlHash,
    expectedHtmlSha256: manifest.output.htmlSha256,
    hashMatchesManifest: currentHtmlHash === manifest.output.htmlSha256,
    artifactAuditOk: artifact.ok === true,
  },
  identities: {
    experimentLocalBaselineSha256: '51f92b2a0353aeaa37ca6d9880cdef50b47dfc8a263dd07ecd93a1268c984a35',
    documentedOnlineLastAvailableSha256: 'c4988a06747f058a0f6db7ae8121602fe12109e41a7e7acd1ff1716bfc63f1ff',
    candidateSha256: currentHtmlHash,
  },
  publicTarget: {
    url: 'https://bubbleofmoon.github.io/kanata/',
    subpath: '/kanata/',
    status: 'not-deployed-by-this-task',
    localSubpathPreview: subpath.localSubpath,
  },
  rollbackPlan: {
    preparedAndPreviewed: rollback.ok === true,
    steps: [
      '保留候选制品 SHA-256 与上一可用版 SHA-256（本地样片 51f92b...；文档记录的线上 3cc1b7b 为 c4988a...）。',
      '若获授权发布：替换 gh-pages 页面后核对 /kanata/ 返回字节摘要与候选一致，并在未登录浏览器完成主流程。',
      '若公开摘要不符、路径错误或主流程不可用：将 gh-pages 恢复为已确认的最近可用版本，再核对公开摘要与浏览器主流程并保留失败记录。',
      '恢复旧版不代表新版本验收通过；只有发布目标成立才可申请关闭 #34。',
    ],
    localRollbackDrill: rollback.steps,
  },
  knownLimitations: [
    '浏览器复核与源数据审计独立记录。桌面测试不能代替手机实测或人工美术评审。',
    '三维漫游仍基于精简快照，原始数据对照不会自动替换几何或恢复已丢失的内院。',
    '快照数据依据仅覆盖实验裁剪基线；节点高程模型用沿线地形采样，与旧版节点线性剖面存在 ≤0.141 m 的局部差。',
    '轨道为单线视觉基准，1080901866 并行轨未纳入主轨；轨顶/杆件/列车为艺术演绎。',
  ],
  decision,
  exitCode: decision === 'blocked' ? 3 : 0,
};
writeJson(path.join(evidenceDir, 'k12b-release-gate.json'), report);
console.log(JSON.stringify(report, null, 2));
if (decision === 'blocked') process.exitCode = 3;
