// 记录本机浏览器可用性探针；不可用时只如实写阻断原因，不伪造浏览器结果。
import { writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot, repoRoot } from '../src/node/deps.mjs';
import { loadPlaywright } from '../src/node/deps.mjs';
import { computeDependencyVersions } from '../src/node/pipeline.mjs';

const out = {
  schema: 'kanata.browser-status/1',
  checkedAt: new Date().toISOString(),
  environment: computeDependencyVersions(),
  status: 'unknown',
};
try {
  const { chromium } = await loadPlaywright();
  const browser = await chromium.launch({
    channel: process.env.CHANNEL || 'chrome',
    args: ['--enable-webgl', '--ignore-gpu-blocklist'],
  });
  const version = browser.version();
  const page = await browser.newPage({ viewport: { width: 320, height: 200 }, offline: true });
  await page.goto('about:blank');
  const gl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    const g = c.getContext('webgl2') || c.getContext('webgl');
    if (!g) return null;
    const ext = g.getExtension('WEBGL_debug_renderer_info');
    return ext ? g.getParameter(ext.UNMASKED_RENDERER_WEBGL) : g.getParameter(g.RENDERER);
  });
  out.status = gl ? 'available' : 'no-webgl';
  out.browser = 'Chrome ' + version;
  out.webglRenderer = gl;
  await browser.close();
} catch (err) {
  out.status = 'blocked';
  out.error = { name: err?.name || 'Error', code: err?.code || null, message: String(err?.message || err).slice(0, 2000) };
  out.reason = '本次探测未能启动浏览器或读取图形环境，具体原因见错误摘要。';
  out.retest = '在显卡机（允许浏览器启动）运行 node tools/check-browser.mjs、node tools/browser-suite.mjs、node tools/b5-browser.mjs、node tools/perf.mjs。';
}
await mkdir(join(projectRoot, 'test-results'), { recursive: true });
await writeFile(join(projectRoot, 'test-results/browser-status.json'), JSON.stringify(out, null, 2) + '\n');
await mkdir(join(repoRoot, 'docs/evidence/generation'), { recursive: true });
await copyFile(join(projectRoot, 'test-results/browser-status.json'), join(repoRoot, 'docs/evidence/generation/browser-status.json'));
console.log(JSON.stringify(out, null, 2));
