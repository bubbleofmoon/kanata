import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { launchBrowser, newOfflinePage } from './lib/browser.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C16');
await mkdir(OUT, { recursive: true });
const url = pathToFileURL(join(LAB, 'dist', 'showcase.html')).href;
const require = createRequire(join(REPO, 'examples', 'sakura', 'package.json'));
const sharp = require('sharp');
const report = {
  url,
  browser: null,
  gpu: null,
  samples: [],
  state: null,
  screenshots: [],
  compare: {},
  errors: [],
  network: [],
  fixtures: [],
  checks: {},
};

const launched = await launchBrowser();
report.browser = launched.version;
const errors = [];
const network = [];
async function newPage(ctx, viewport = { width: 1152, height: 720 }) {
  const page = await newOfflinePage(ctx, viewport);
  page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push('console: ' + m.text());
  });
  page.on('request', (rq) => {
    if (/^https?:/i.test(rq.url())) network.push(rq.url());
  });
  return page;
}
async function waitReady(page) {
  await page.goto(url);
  await page.waitForSelector('body.ready', { timeout: 20000 });
  await page.waitForFunction(() => window.showcase && window.showcase.ready, null, { timeout: 20000 });
  await page.waitForTimeout(200);
}
async function hashFile(path) {
  return createHash('sha256').update(await readFile(path)).digest('hex');
}
async function compareImages(a, b) {
  const [ia, ib] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
  assert.equal(ia.info.width, ib.info.width);
  assert.equal(ia.info.height, ib.info.height);
  let diffPixels = 0;
  let maxDiff = 0;
  for (let i = 0; i < ia.data.length; i += ia.info.channels) {
    let d = 0;
    for (let c = 0; c < 3; c++) d = Math.max(d, Math.abs(ia.data[i + c] - ib.data[i + c]));
    if (d > 0) diffPixels++;
    if (d > maxDiff) maxDiff = d;
  }
  const total = ia.info.width * ia.info.height;
  return { diffPixels, total, diffRatio: diffPixels / total, maxDiff };
}

try {
  const context = launched;
  const page = await newPage(context);
  await waitReady(page);
  const info = await page.evaluate(() => window.showcase.info());
  report.gpu = info.gpu;
  report.info = info;
  report.checks.embeddedSampleLoaded = info.source?.includes('showcase-stage.glb') && info.joints === 9;
  assert.ok(report.checks.embeddedSampleLoaded);

  // 60 次、1/60 秒采样：Idle → Wave → Idle
  for (const clip of ['Idle', 'Wave', 'Idle']) {
    const s = await page.evaluate(([c]) => window.showcase.sampleClip(c, 60, 1 / 60), [clip]);
    report.samples.push(s);
  }
  report.checks.samplesFinite = report.samples.every((s) => s.finite && s.samples === 60);
  report.checks.sampleMotion = report.samples.every((s) => s.changedJoints > 0);
  assert.ok(report.checks.samplesFinite && report.checks.sampleMotion);

  // 真实按钮：Idle → Wave → Idle
  await page.click('#clip-idle');
  assert.equal(await page.evaluate(() => window.showcase.getState().clip), 'Idle');
  await page.click('#clip-wave');
  assert.equal(await page.evaluate(() => window.showcase.getState().clip), 'Wave');
  await page.click('#clip-idle');
  assert.equal(await page.evaluate(() => window.showcase.getState().clip), 'Idle');
  // 播放/暂停
  await page.click('#play');
  await page.waitForTimeout(260);
  const tPlaying = await page.evaluate(() => window.showcase.getState().time);
  await page.click('#pause');
  const tPaused = await page.evaluate(() => window.showcase.getState().time);
  await page.waitForTimeout(180);
  const tPaused2 = await page.evaluate(() => window.showcase.getState().time);
  report.checks.playAdvances = tPlaying > 0.08;
  report.checks.pauseHolds = Math.abs(tPaused2 - tPaused) < 0.002;
  assert.ok(report.checks.playAdvances && report.checks.pauseHolds);

  // 保存同帧状态与截图
  await page.evaluate(() => {
    window.showcase.setCameraPreset('full');
    window.showcase.setClip('Wave');
    window.showcase.setTime(0.55);
    window.showcase.hideUI(true);
  });
  await page.waitForTimeout(100);
  const fullA = join(OUT, 'saved-full-A.png');
  await page.screenshot({ path: fullA });
  const saved = await page.evaluate(() => window.showcase.saveState());
  report.state = JSON.parse(saved);
  assert.equal(report.state.camera.preset, 'full');
  await page.evaluate(() => window.showcase.setCameraPreset('close'));
  await page.waitForTimeout(100);
  const closeA = join(OUT, 'saved-close-A.png');
  await page.screenshot({ path: closeA });
  await page.evaluate(() => window.showcase.hideUI(false));
  await page.screenshot({ path: join(OUT, 'ui-and-closeup.png') });
  await page.close();

  // 重开新页面，用保存的状态恢复同帧复拍
  const page2 = await newPage(context);
  await waitReady(page2);
  let restoredVia = 'localStorage';
  const stored = await page2.evaluate(() => {
    try {
      return localStorage.getItem('kanata.showcase.state.v1');
    } catch {
      return null;
    }
  });
  if (stored) {
    await page2.click('#restore-state');
  } else {
    restoredVia = 'saved-json-textarea';
    await page2.evaluate((s) => {
      document.getElementById('state-json').value = s;
      window.showcase.applyState(JSON.parse(s));
    }, saved);
  }
  const stateAfter = await page2.evaluate(() => window.showcase.getState());
  report.restoredVia = restoredVia;
  report.checks.stateRestored =
    stateAfter.clip === report.state.clip &&
    stateAfter.camera.preset === 'full' && stateAfter.paused === true &&
    stateAfter.camera.target.every((v, i) => Math.abs(v - report.state.camera.target[i]) < 1e-6) &&
    Math.abs(stateAfter.time - report.state.time) < 1e-5 &&
    stateAfter.camera.position.every((v, i) => Math.abs(v - report.state.camera.position[i]) < 1e-6) &&
    stateAfter.camera.fov === report.state.camera.fov;
  assert.ok(report.checks.stateRestored);
  await page2.evaluate(() => window.showcase.hideUI(true));
  await page2.waitForTimeout(100);
  const fullB = join(OUT, 'saved-full-B.png');
  await page2.screenshot({ path: fullB });
  await page2.evaluate(() => window.showcase.setCameraPreset('close'));
  await page2.waitForTimeout(100);
  const closeB = join(OUT, 'saved-close-B.png');
  await page2.screenshot({ path: closeB });
  report.compare.full = await compareImages(fullA, fullB);
  report.compare.close = await compareImages(closeA, closeB);
  report.compare.fullHashSame = (await hashFile(fullA)) === (await hashFile(fullB));
  report.compare.closeHashSame = (await hashFile(closeA)) === (await hashFile(closeB));
  report.screenshots = [fullA, closeA, fullB, closeB].map((p) => p.replace(REPO + '\\', '').replace(REPO + '/', ''));
  report.checks.resaveMatch = report.compare.full.diffRatio < 0.01 && report.compare.close.diffRatio < 0.01;
  assert.ok(report.checks.resaveMatch);

  // 异常夹具：损坏、缺外部资源、缺解码器，然后再次导入正常样件
  const fixtures = [
    ['corrupt.glb', /无法读取|结构损坏/],
    ['missing-resource.glb', /缺少外部资源/],
    ['unsupported-draco.glb', /缺少解码器/],
  ];
  for (const [name, pattern] of fixtures) {
    await page2.setInputFiles('#file-input', join(LAB, 'dist', 'fixtures', name));
    await page2.waitForTimeout(250);
    const res = await page2.evaluate(() => ({
      error: window.showcase.errorText(),
      source: window.showcase.info().source,
      joints: window.showcase.info().joints,
    }));
    const matched = pattern.test(res.error);
    report.fixtures.push({ name, ...res, matched });
    assert.ok(matched, name + ' 提示不符合预期: ' + res.error);
    assert.ok(res.source?.includes('showcase-stage.glb'), '失败导入不应破坏现有样件');
  }
  // 再次导入正常样件（文件选择路径）
  await page2.setInputFiles('#file-input', join(LAB, 'dist', 'stages', 'showcase-stage.glb'));
  await page2.waitForTimeout(350);
  const reload = await page2.evaluate(() => {
    const before = window.showcase.getState();
    window.showcase.setClip('Idle');
    window.showcase.setClip('Wave');
    window.showcase.setClip('Idle');
    const s = window.showcase.sampleClip('Wave', 10, 1 / 60);
    return { error: window.showcase.errorText(), source: window.showcase.info().source, clip: window.showcase.getState().clip, before, s };
  });
  report.checks.reimportNormalWorks = reload.source?.includes('showcase-stage.glb') && reload.s.finite && reload.error === '';
  assert.ok(report.checks.reimportNormalWorks);
  await page2.evaluate(() => window.showcase.hideUI(false));
  await page2.evaluate(() => window.showcase.setCameraPreset('full'));
  await page2.screenshot({ path: join(OUT, 'after-reimport.png') });
  await page2.close();

  report.errors = errors;
  report.network = network;
  report.checks.noNetwork = network.length === 0;
  report.checks.noConsoleErrors = errors.length === 0;
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
  console.log(
    JSON.stringify(
      {
        pass: true,
        browser: report.browser,
        gpu: report.gpu,
        sampleChangedJoints: report.samples.map((s) => s.changedJoints),
        sampleMaxDelta: report.samples.map((s) => Number(s.maxAbsDelta.toFixed(4))),
        restoredVia: report.restoredVia,
        compare: report.compare,
        fixtures: report.fixtures.map((f) => ({ name: f.name, matched: f.matched, error: f.error })),
        checks: report.checks,
        network: report.network,
        errors: report.errors,
      },
      null,
      2
    )
  );
} finally {
  await launched.close();
}
