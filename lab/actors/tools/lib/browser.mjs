// Launch a fresh offline browser context, independent of user browser profiles.
import { existsSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createRequire } from 'node:module';

const REPO = resolve(import.meta.dirname, '..', '..', '..', '..');
const require = createRequire(join(REPO, 'examples', 'sakura', 'package.json'));
const { chromium } = require('playwright-core');

export function findChrome() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    process.env.LOCALAPPDATA ? join(process.env.LOCALAPPDATA, 'Google', 'Chrome', 'Application', 'chrome.exe') : null,
  ].filter(Boolean);
  for (const p of candidates) if (existsSync(p)) return p;
  throw new Error('未找到本机 Chrome，可用 CHROME_PATH 指定');
}
// 标准 Playwright 启动（真实浏览器环境应使用此路径；本会话 Windows 沙箱阻止命名管道时抛出明确错误）
export async function launchBrowser(opts = {}) {
  const channel = opts.channel || process.env.CHANNEL || 'chrome';
  const args = opts.args || ['--enable-webgl'];
  let browser;
  try {
    browser = await chromium.launch({ channel, headless: opts.headless !== false, args });
  } catch (err) {
    const wrapped = new Error(
      'BROWSER_LAUNCH_FAILED: 无法启动本机 Chrome/Chromium（' +
        (err?.message || err) +
        '）。若在 Windows 沙箱/AppContainer 中，Chrome 创建 Mojo 命名管道会被拒绝；请在允许命名管道的真实桌面会话运行本脚本。'
    );
    wrapped.code = 'BROWSER_BLOCKED';
    wrapped.cause = err;
    throw wrapped;
  }
  const context = await browser.newContext({ offline: true, viewport: opts.viewport || { width: 1152, height: 720 } });
  return {
    browser,
    context,
    channel,
    version: browser.version(),
    async close() {
      await browser.close();
    },
  };
}

export async function newOfflinePage(ctx, viewport = { width: 1152, height: 720 }) {
  const context = ctx && typeof ctx.newPage === 'function' ? ctx : ctx.context;
  const page = await context.newPage();
  await page.setViewportSize(viewport);
  return page;
}
