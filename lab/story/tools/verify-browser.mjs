/**
 * 故事分支/存档离线网页真实浏览器验收脚本。
 * 在受沙箱限制无法启动 Chrome 时记录受阻证据并以退出码 2 结束。
 */
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { launchBrowser, findChrome } from '../../actors/tools/lib/browser.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const STORY = join(REPO, 'lab', 'story');
const OUT = join(REPO, 'test-results', 'actors', 'story-browser');
await mkdir(OUT, { recursive: true });

let launched;
try {
  launched = await launchBrowser();
} catch (err) {
  if (err.code === 'BROWSER_BLOCKED') {
    const blocker = {
      blocked: true,
      code: err.code,
      message: err.message,
      chrome: (() => {
        try {
          return findChrome();
        } catch {
          return null;
        }
      })(),
      node: process.version,
      platform: process.platform,
      at: new Date().toISOString(),
      manualCommand: '在允许 Chrome 命名管道的桌面会话运行: node lab/story/tools/verify-browser.mjs',
    };
    await writeFile(join(REPO, 'test-results', 'actors', 'story-browser-blocker.json'), JSON.stringify(blocker, null, 2));
    console.error(JSON.stringify(blocker, null, 2));
    process.exit(2);
  }
  throw err;
}

const report = { browser: launched.version, pages: {}, errors: [], requests: [], screenshots: [] };
const errors = report.errors;
const requests = report.requests;
async function openPage(file, readyExpr) {
  const page = await launched.context.newPage();
  page.on('pageerror', (e) => errors.push(file + ': pageerror ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(file + ': console ' + m.text());
  });
  page.on('request', (rq) => {
    if (/^https?:/i.test(rq.url())) requests.push(file + ': ' + rq.url());
  });
  await page.goto(pathToFileURL(join(STORY, 'dist', file)).href);
  await page.waitForSelector('body.ready', { timeout: 15000 });
  await page.waitForFunction(readyExpr, null, { timeout: 25000 });
  return page;
}
async function clickChoice(page, text) {
  const btn = page.locator('#choices button', { hasText: text }).first();
  await btn.click();
}

// #57 分支离线网页
{
  const page = await openPage('branches.html', () => window.storyApp?.ready);
  await clickChoice(page, '去站前长椅');
  await clickChoice(page, '把花束交给长椅乘客');
  let v = await page.evaluate(() => window.storyApp.view());
  assert.equal(v.state.phase, 'delivered');
  assert.equal(v.state.recipient, 'bench');
  assert.equal(v.ended, true);
  await page.click('#collapse');
  assert.equal(await page.evaluate(() => window.storyApp.view().hidden), true);
  await page.click('#expand');
  await page.click('#back');
  assert.equal(await page.evaluate(() => window.storyApp.state().delivered), true);
  await page.click('#restart');
  const stats = await page.evaluate(() => window.storyApp.state());
  assert.equal(stats.deliveryCount ?? 0, 0);
  assert.equal(await page.evaluate(() => window.storyApp.info().taskStats.deliveryCount), 1);
  await page.screenshot({ path: join(OUT, 'branches-delivered.png') });
  report.screenshots.push('test-results/actors/story-browser/branches-delivered.png');
  report.pages.branches = await page.evaluate(() => ({
    state: window.storyApp.state(),
    stats: window.storyApp.info().taskStats,
    nodes: window.storyApp.info().compiled.nodes.length,
  }));
  await page.close();
}

// #58 存档离线网页（同一 context 跨页面模拟重开；file:// 下 localStorage 行为按浏览器实测记录）
{
  const page = await openPage('save.html', () => window.saveApp?.ready);
  await page.click('#pickup');
  await page.click('#choose-bench');
  await page.click('#deliver');
  await page.click('#read-letter');
  let info = await page.evaluate(() => window.saveApp.info());
  assert.equal(info.state.phase, 'delivered');
  assert.equal(info.state.recipient, 'bench');
  assert.deepEqual(info.state.seenLetters, ['bench']);
  await page.screenshot({ path: join(OUT, 'save-delivered.png') });
  report.screenshots.push('test-results/actors/story-browser/save-delivered.png');
  await page.close();
  const page2 = await openPage('save.html', () => window.saveApp?.ready);
  const reopened = await page2.evaluate(() => window.saveApp.info());
  const persisted = reopened.state.phase === 'delivered' && reopened.state.recipient === 'bench';
  if (persisted) {
    assert.equal(reopened.letterVisible, false, '重开后旧信件不应自动复现');
    assert.equal(reopened.taskStats.deliveryCount, 0, '读档恢复不应重复交付回调');
  }
  // 损坏/旧版/丢失人物样本提示与安全回退
  await page2.click('#import-corrupt');
  assert.equal(await page2.evaluate(() => window.saveApp.info().warningVisible), true);
  const corruptWarning = await page2.locator('#warning').innerText();
  assert.match(corruptWarning, /损坏/);
  await page2.screenshot({ path: join(OUT, 'save-corrupt-warning.png') });
  report.screenshots.push('test-results/actors/story-browser/save-corrupt-warning.png');
  await page2.click('#import-v1');
  assert.equal(await page2.evaluate(() => window.saveApp.state().phase), 'holding');
  await page2.click('#import-missing');
  const missingState = await page2.evaluate(() => window.saveApp.state());
  assert.equal(missingState.phase, 'holding');
  assert.equal(missingState.recipient, null);
  // 重开确认：取消保持进度，确认重置
  await page2.click('#choose-platform');
  await page2.click('#deliver');
  await page2.click('#restart');
  await page2.click('#confirm-no');
  assert.equal(await page2.evaluate(() => window.saveApp.state().phase), 'delivered');
  await page2.click('#restart');
  await page2.click('#confirm-yes');
  assert.equal(await page2.evaluate(() => window.saveApp.state().phase), 'not-accepted');
  report.pages.save = {
    persistedAcrossPages: persisted,
    reopenedInfo: { state: reopened.state, letterVisible: reopened.letterVisible, taskStats: reopened.taskStats, storageAvailable: reopened.storageAvailable },
    corruptWarning,
    missingState,
    restartCancelPreserved: true,
    restartConfirmReset: true,
  };
  await page2.close();
  // 存储不可用
  const page3 = await launched.context.newPage();
  await page3.addInitScript(() => {
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      get() {
        throw new Error('storage denied');
      },
    });
  });
  await page3.goto(pathToFileURL(join(STORY, 'dist', 'save.html')).href);
  await page3.waitForSelector('body.ready', { timeout: 15000 });
  await page3.waitForFunction(() => window.saveApp?.ready, null, { timeout: 20000 });
  assert.equal(await page3.evaluate(() => window.saveApp.info().storageAvailable), false);
  await page3.click('#pickup');
  await page3.click('#choose-platform');
  await page3.click('#deliver');
  assert.equal(await page3.evaluate(() => window.saveApp.state().phase), 'delivered');
  report.pages.save.storageUnavailableSingleSession = true;
  await page3.close();
}

assert.deepEqual(requests, []);
assert.deepEqual(errors, []);
report.pass = true;
await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: true, browser: report.browser, pages: Object.keys(report.pages), screenshots: report.screenshots.length }, null, 2));
await launched.close();
