#!/usr/bin/env node
// 独立本地预览：验证 /kanata/ 子路径、制品摘要与“候选→上一可用版→候选”恢复演练。
// 只在本机 127.0.0.1 临时端口服务 .scratch 预览目录，不改动线上页面或仓库设置。

import fs from 'fs';
import path from 'path';
import http from 'http';
import { PROD_ROOT, ROOT, writeJson, sha256File, sha256Buffer, readJson } from './lib/node-utils.mjs';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
const PREVIEW_DIR = path.join(PROD_ROOT, '.scratch', 'preview-rollback');
const candidateFile = path.join(PROD_ROOT, 'dist', 'Kanata-Production.html');
const previousFile = path.join(ROOT, 'examples', 'baselines', 'Kanata-Kamakura.html');

function htmlSummary(html) {
  const title = (html.match(/<title>([^<]*)<\/title>/i) || [])[1] || '(无 title)';
  return {
    title,
    hasCanvas: /<canvas/i.test(html),
    hasScriptSrc: /<script[^>]+\bsrc\s*=/i.test(html),
    hasStylesheetLink: /<link[^>]+rel\s*=\s*["']stylesheet["']/i.test(html),
    hasRootRelativeAsset: /\b(?:src|href)\s*=\s*["']\/(?!\/)/i.test(html),
    hasInlineScript: /<script(?![^>]*\bsrc\s*=)[^>]*>/i.test(html),
  };
}

function fetchLocal(port, urlPath) {
  return new Promise((resolve, reject) => {
    const req = http.get({ host: '127.0.0.1', port, path: urlPath, timeout: 5000 }, (res) => {
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        resolve({ status: res.statusCode, headers: res.headers, buffer: buf, sha256: sha256Buffer(buf) });
      });
    });
    req.on('error', reject);
    req.on('timeout', () => {
      req.destroy(new Error('timeout'));
    });
  });
}

async function main() {
  if (!fs.existsSync(candidateFile)) throw new Error('缺少候选制品 dist/Kanata-Production.html，请先 build');
  if (!fs.existsSync(previousFile)) throw new Error('缺少用于演练的上一可用本地样片 examples/baselines/Kanata-Kamakura.html');
  fs.rmSync(PREVIEW_DIR, { recursive: true, force: true });
  fs.mkdirSync(path.join(PREVIEW_DIR, 'kanata'), { recursive: true });
  fs.mkdirSync(path.join(PREVIEW_DIR, 'kanata-prev'), { recursive: true });
  const candidateBuf = fs.readFileSync(candidateFile);
  const previousBuf = fs.readFileSync(previousFile);
  const candidateSha = sha256Buffer(candidateBuf);
  const previousSha = sha256Buffer(previousBuf);
  const candidateHtml = candidateBuf.toString('utf8');
  const previousHtml = previousBuf.toString('utf8');

  // 初始预览根 /kanata/ 指向候选版；/kanata-prev/ 指向本地上一可用版。
  fs.writeFileSync(path.join(PREVIEW_DIR, 'kanata', 'index.html'), candidateBuf);
  fs.writeFileSync(path.join(PREVIEW_DIR, 'kanata-prev', 'index.html'), previousBuf);

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    if (url.pathname === '/kanata/' || url.pathname === '/kanata/index.html') {
      const file = path.join(PREVIEW_DIR, 'kanata', 'index.html');
      if (!fs.existsSync(file)) {
        res.writeHead(404);
        res.end('not found');
        return;
      }
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(file));
      return;
    }
    if (url.pathname === '/kanata-prev/' || url.pathname === '/kanata-prev/index.html') {
      const file = path.join(PREVIEW_DIR, 'kanata-prev', 'index.html');
      res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
      res.end(fs.readFileSync(file));
      return;
    }
    res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
    res.end('not found');
  });

  const report = {
    tool: 'rollback-preview',
    note: '仅本地独立预览与恢复演练；未发布、未改动线上 Pages 或仓库设置。',
    generatedAtUtc: new Date().toISOString(),
    previewRoot: path.relative(ROOT, PREVIEW_DIR),
    identities: {
      experimentVersion: {
        label: '独立实验样片本地基线（examples/baselines/Kanata-Kamakura.html）',
        sha256: previousSha,
        bytes: previousBuf.length,
      },
      documentedOnlineLastAvailable: {
        label: 'docs/demo-validation.md 记录的线上 Pages 制品（3cc1b7b）',
        sha256: 'c4988a06747f058a0f6db7ae8121602fe12109e41a7e7acd1ff1716bfc63f1ff',
        note: '仅文档记录；本次不访问线上、不下载或替换线上制品。',
      },
      candidate: {
        label: '本次正式候选制品',
        sha256: candidateSha,
        bytes: candidateBuf.length,
      },
    },
    steps: [],
    localSubpathChecks: {},
    browserFlowStatus: 'pending-browser-environment',
  };

  let port = null;
  try {
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(0, '127.0.0.1', () => resolve());
    });
    port = server.address().port;
    report.previewServer = { host: '127.0.0.1', port, ephemeral: true };

    // 1) 候选版 /kanata/
    const s1 = await fetchLocal(port, '/kanata/');
    report.steps.push({
      step: 1,
      action: '打开 /kanata/ 预览候选版',
      status: s1.status,
      sha256: s1.sha256,
      matchesCandidate: s1.sha256 === candidateSha,
      bytesMatch: s1.buffer.length === candidateBuf.length,
    });
    // 2) 切回上一可用版（覆盖预览 /kanata/index.html）
    fs.writeFileSync(path.join(PREVIEW_DIR, 'kanata', 'index.html'), previousBuf);
    const s2 = await fetchLocal(port, '/kanata/');
    report.steps.push({
      step: 2,
      action: '独立预览切换到上一可用版并重新请求 /kanata/',
      status: s2.status,
      sha256: s2.sha256,
      matchesPreviousAvailable: s2.sha256 === previousSha,
      bytesMatch: s2.buffer.length === previousBuf.length,
      html: htmlSummary(s2.buffer.toString('utf8')),
    });
    // 3) 恢复候选版
    fs.writeFileSync(path.join(PREVIEW_DIR, 'kanata', 'index.html'), candidateBuf);
    const s3 = await fetchLocal(port, '/kanata/');
    report.steps.push({
      step: 3,
      action: '独立预览恢复候选版并重新请求 /kanata/',
      status: s3.status,
      sha256: s3.sha256,
      matchesCandidate: s3.sha256 === candidateSha,
      html: htmlSummary(s3.buffer.toString('utf8')),
    });
    const prevDirect = await fetchLocal(port, '/kanata-prev/');
    report.steps.push({
      step: 4,
      action: '直接请求 /kanata-prev/ 对照版本',
      status: prevDirect.status,
      sha256: prevDirect.sha256,
      matchesPreviousAvailable: prevDirect.sha256 === previousSha,
    });
    report.localSubpathChecks = {
      subpath: '/kanata/',
      candidateStatus: s1.status,
      candidateSha256Matches: s1.sha256 === candidateSha,
      candidateHtml: htmlSummary(candidateHtml),
      previousHtml: htmlSummary(previousHtml),
      candidateNoRootRelativeAssetRefs: !htmlSummary(candidateHtml).hasRootRelativeAsset,
      candidateNoExternalScriptOrStylesheet: !htmlSummary(candidateHtml).hasScriptSrc && !htmlSummary(candidateHtml).hasStylesheetLink,
      candidateSingleFile: candidateHtml.includes('id="kanata-model"') && candidateHtml.includes('id="earth-texture-b64"'),
      note: '候选版为单文件 HTML，全部脚本、模型、地球底图与许可文本内嵌；/kanata/ 子路径下无需根路径资源。',
    };
  } catch (err) {
    report.previewServerError = String(err?.message ?? err);
  } finally {
    await new Promise((resolve) => server.close(() => resolve()));
  }

  // 恢复预览根为候选版，保持演练后状态明确
  fs.writeFileSync(path.join(PREVIEW_DIR, 'kanata', 'index.html'), candidateBuf);

  report.ok =
    report.steps.length === 4 &&
    report.steps[0].matchesCandidate &&
    report.steps[1].matchesPreviousAvailable &&
    report.steps[2].matchesCandidate &&
    report.steps[3].matchesPreviousAvailable &&
    report.localSubpathChecks.candidateNoRootRelativeAssetRefs;
  writeJson(path.join(EVIDENCE_DIR, 'k12a-rollback-preview.json'), report);
  writeJson(path.join(EVIDENCE_DIR, 'k12b-subpath-preview.json'), {
    ticket: 'K12b',
    status: 'blocked-not-published-local-subpath-preview-only',
    generatedAtUtc: new Date().toISOString(),
    localSubpath: report.localSubpathChecks,
    recoverySteps: report.steps,
    publishAuthorized: false,
    published: false,
    note: '未收到项目负责人对本次制品与上线窗口的单独确认；仅做本地 /kanata/ 子路径与回滚预览，不替换公开页面。',
  });
  console.log(
    JSON.stringify(
      {
        ok: report.ok,
        previewServer: report.previewServer ?? report.previewServerError,
        steps: report.steps.map((s) => ({ step: s.step, status: s.status, sha256: s.sha256, match: s.matchesCandidate ?? s.matchesPreviousAvailable })),
        subpath: report.localSubpathChecks,
      },
      null,
      2,
    ),
  );
  if (!report.ok) process.exitCode = 2;
}

await main().catch((err) => {
  console.error(err?.stack ?? String(err));
  process.exitCode = 1;
});
