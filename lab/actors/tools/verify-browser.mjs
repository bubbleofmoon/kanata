/**
 * 真实浏览器验收脚本（需在允许 Chrome 创建命名管道的桌面会话运行）。
 * 本会话若处于 Windows 沙箱，会在启动阶段记录 test-results/actors/browser-blocker.json 并以退出码 2 标记受阻。
 */
import { resolve, join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { launchBrowser, findChrome } from './lib/browser.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'browser');
await mkdir(OUT, { recursive: true });
const require = createRequire(join(REPO, 'examples', 'sakura', 'package.json'));
const sharp = require('sharp');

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
      manualCommand:
        '在允许 Chrome 命名管道的桌面会话运行: node lab/actors/tools/verify-browser.mjs（或设置 CHROME_PATH / CHANNEL）',
    };
    await writeFile(join(REPO, 'test-results', 'actors', 'browser-blocker.json'), JSON.stringify(blocker, null, 2));
    console.error(JSON.stringify(blocker, null, 2));
    process.exit(2);
  }
  throw err;
}

const url = (name) => pathToFileURL(join(LAB, 'dist', name)).href;
const report = { browser: launched.version, pages: {}, errors: [], requests: [], screenshots: [] };
const errors = report.errors;
const requests = report.requests;
async function open(name, readyExpr) {
  const page = await launched.context.newPage();
  page.on('pageerror', (e) => errors.push(name + ': pageerror ' + e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(name + ': console ' + m.text());
  });
  page.on('request', (rq) => {
    if (/^https?:/i.test(rq.url())) requests.push(name + ': ' + rq.url());
  });
  await page.goto(url(name));
  await page.waitForSelector('body.ready', { timeout: 20000 });
  await page.waitForFunction(readyExpr, null, { timeout: 30000 });
  await page.waitForTimeout(150);
  return page;
}
async function shot(page, name) {
  const file = join(OUT, name + '.png');
  await page.screenshot({ path: file });
  report.screenshots.push(file.replace(REPO + '\\', '').replace(REPO + '/', ''));
}
async function diffImages(a, b) {
  const [ia, ib] = await Promise.all([sharp(a).raw().toBuffer({ resolveWithObject: true }), sharp(b).raw().toBuffer({ resolveWithObject: true })]);
  let diff = 0;
  for (let i = 0; i < ia.data.length; i += ia.info.channels) {
    if (Math.abs(ia.data[i] - ib.data[i]) > 2 || Math.abs(ia.data[i + 1] - ib.data[i + 1]) > 2 || Math.abs(ia.data[i + 2] - ib.data[i + 2]) > 2) diff++;
  }
  return diff / (ia.info.width * ia.info.height);
}

// 1) #67 展示台
{
  const page = await open('showcase.html', () => window.showcase?.ready);
  const clips = [];
  for (const clip of ['Idle', 'Wave', 'Idle']) clips.push(await page.evaluate((c) => window.showcase.sampleClip(c, 60, 1 / 60), clip));
  assert.ok(clips.every((s) => s.finite && s.joints === 9 && s.changedJoints > 0));
  await page.click('#clip-wave');
  assert.equal(await page.evaluate(() => window.showcase.getState().clip), 'Wave');
  await page.evaluate(() => {
    window.showcase.setTime(0.55);
    window.showcase.setCameraPreset('full');
    window.showcase.hideUI(true);
  });
  await page.waitForTimeout(100);
  await shot(page, 'showcase-wave-full');
  const state = await page.evaluate(() => window.showcase.saveState());
  await page.evaluate(() => window.showcase.setCameraPreset('close'));
  await shot(page, 'showcase-wave-close');
  const page2 = await open('showcase.html', () => window.showcase?.ready);
  await page2.evaluate((s) => {
    document.getElementById('state-json').value = s;
    window.showcase.applyState(JSON.parse(s));
    window.showcase.hideUI(true);
  }, state);
  await page2.waitForTimeout(100);
  await shot(page2, 'showcase-wave-full-restored');
  const diff = await diffImages(join(OUT, 'showcase-wave-full.png'), join(OUT, 'showcase-wave-full-restored.png'));
  for (const [file, pattern] of [['corrupt.glb', /无法读取|结构损坏/], ['missing-resource.glb', /缺少外部资源/], ['unsupported-draco.glb', /缺少解码器/]]) {
    await page2.setInputFiles('#file-input', join(LAB, 'dist/fixtures', file));
    await page2.waitForTimeout(200);
    assert.match(await page2.evaluate(() => window.showcase.errorText()), pattern);
  }
  await page2.setInputFiles('#file-input', join(LAB, 'dist/stages/showcase-stage.glb'));
  await page2.waitForTimeout(300);
  assert.equal(await page2.evaluate(() => window.showcase.info().joints), 9);
  await page2.close();
  await page.close();
  report.pages.showcase = { clips: clips.map((c) => ({ clip: c.clip, changedJoints: c.changedJoints, finite: c.finite })), restoredSameFrameDiffRatio: diff };
  assert.ok(diff < 0.01);
}

// 2) #52 角色 VRM/GLB
{
  const page = await open('avatar.html', () => window.avatarViewer?.ready);
  const infoVrm = await page.evaluate(() => window.avatarViewer.info());
  assert.equal(infoVrm.format, 'vrm');
  assert.equal(infoVrm.joints, 24);
  assert.ok(infoVrm.mtoonAvailable && infoVrm.mtoonCount === 4 && infoVrm.springAvailable);
  await page.click('#mtoon');
  await page.click('#spring');
  assert.equal(await page.evaluate(() => window.avatarViewer.info().mtoon), true);
  await page.evaluate(() => window.avatarViewer.setPose('raiseArm'));
  await shot(page, 'avatar-raiseArm-vrm-mtoon');
  await page.evaluate(() => window.avatarViewer.setPose('bendKnee'));
  await page.evaluate(() => window.avatarViewer.setCamera('side'));
  await shot(page, 'avatar-bendKnee-side');
  await page.evaluate(() => window.avatarViewer.setPose('blink'));
  await page.evaluate(() => window.avatarViewer.setCamera('face'));
  await shot(page, 'avatar-blink-face');
  await page.evaluate(() => window.avatarViewer.setPose('smile'));
  await shot(page, 'avatar-smile-face');
  await page.click('#fmt-glb');
  const infoGlb = await page.evaluate(() => window.avatarViewer.info());
  assert.equal(infoGlb.format, 'glb');
  assert.equal(infoGlb.mtoonAvailable, false);
  await page.evaluate(() => window.avatarViewer.setPose('relaxed'));
  await page.evaluate(() => window.avatarViewer.setCamera('front'));
  await shot(page, 'avatar-relaxed-glb');
  report.pages.avatar = { infoVrm, infoGlb };
  await page.close();
}

// 3) #53 走停与足滑
{
  const page = await open('locomotion.html', () => window.locomotion?.ready);
  const before = await page.evaluate(() => window.locomotion.measureOn('flat', { syncPhaseToSpeed: false, moveSpeed: 0.85 }));
  const after = await page.evaluate(() => window.locomotion.measureOn('flat', { syncPhaseToSpeed: true, moveSpeed: 0.85 }));
  const slope = await page.evaluate(() => window.locomotion.measureOn('slope', { syncPhaseToSpeed: true, moveSpeed: 0.85 }));
  assert.ok(before.maxHorizontalDrift > after.maxHorizontalDrift);
  assert.ok(after.maxHorizontalDrift < 0.03 && slope.maxHorizontalDrift < 0.03);
  await page.evaluate(() => window.locomotion.setTerrain('slope'));
  await shot(page, 'locomotion-slope');
  report.pages.locomotion = { beforeDrift: before.maxHorizontalDrift, afterDrift: after.maxHorizontalDrift, slopeDrift: slope.maxHorizontalDrift };
  await page.close();
}

// 4) #54 交花
{
  const page = await open('flower.html', () => window.flowerViewer?.ready);
  assert.equal(await page.evaluate(() => window.flowerViewer.info().bouquetInstances), 1);
  await page.evaluate(() => window.flowerViewer.seek(1.5));
  assert.equal(await page.evaluate(() => window.flowerViewer.state().owner), 'receiver');
  await shot(page, 'flower-side-contact');
  await page.evaluate(() => {
    window.flowerViewer.setCamera('front');
    window.flowerViewer.seek(1.5);
  });
  await shot(page, 'flower-front-contact');
  await page.evaluate(() => {
    window.flowerViewer.reset();
    window.flowerViewer.seek(0.8);
    window.flowerViewer.cancel();
  });
  assert.equal(await page.evaluate(() => window.flowerViewer.state().confirmed), false);
  await page.evaluate(() => window.flowerViewer.fallback());
  assert.equal(await page.evaluate(() => window.flowerViewer.state().events.length), 1);
  report.pages.flower = await page.evaluate(() => window.flowerViewer.state());
  await page.close();
}

// 5) #55 第三人称 + 键鼠/双指
{
  const page = await open('thirdperson.html', () => window.thirdPerson?.ready);
  assert.equal(await page.evaluate(() => window.thirdPerson.info().mode), 'third');
  const initialPos=await page.evaluate(()=>window.thirdPerson.info().position);
  for (const id of ['moon','original','sunset','daylight']) {
    await page.selectOption('#character-preset',id);
    const s = await page.evaluate(()=>window.thirdPerson.info());
    assert.equal(s.characterStyle,id);
    assert.deepEqual(s.position,initialPos);
  }
  await page.setInputFiles('#character-json',join(REPO,'examples/character-style/presets/sunset.json'));
  await page.waitForFunction(()=>window.thirdPerson.info().characterStyle==='sunset');
  const importedStyle=await page.evaluate(()=>window.thirdPerson.info().characterPreset);
  assert.equal(importedStyle.name,'暮色');
  assert.deepEqual(await page.evaluate(()=>window.thirdPerson.info().position),initialPos);
  await page.keyboard.down('w');
  await page.waitForTimeout(600);
  await page.keyboard.up('w');
  await page.waitForTimeout(150);
  const posAfterKey = await page.evaluate(() => window.thirdPerson.info().position);
  assert.ok(posAfterKey[2] > 0.15);
  // 双指触摸：左半屏摇杆 + 右半屏镜头拖动
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [
      { x: 160, y: 500, id: 1 },
      { x: 900, y: 300, id: 2 },
    ],
  });
  for (let i = 1; i <= 6; i++) {
    await cdp.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        { x: 160, y: 500 - i * 8, id: 1 },
        { x: 900 + i * 10, y: 300, id: 2 },
      ],
    });
  }
  await page.waitForTimeout(500);
  await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  const posAfterTouch = await page.evaluate(() => window.thirdPerson.info().position);
  assert.ok(Math.hypot(posAfterTouch[0] - posAfterKey[0], posAfterTouch[2] - posAfterKey[2]) > 0.02);
  await page.waitForTimeout(200);
  const stop1 = await page.evaluate(() => window.thirdPerson.info().position);
  await page.waitForTimeout(250);
  const stop2 = await page.evaluate(() => window.thirdPerson.info().position);
  assert.ok(Math.hypot(stop2[0] - stop1[0], stop2[2] - stop1[2]) < 0.01);
  const route = await page.evaluate(() => {
    window.thirdPerson.reset();
    const wps = [[0, 2.6], [0, 4.2], [0, 6.1], [0, 7.0], [0, 9.6], [0, 0]];
    const results = [];
    for (const wp of wps) results.push({ wp, ...window.thirdPerson.driveTo(wp[0], wp[1]) });
    window.thirdPerson.recenter();
    for (let i = 0; i < 60; i++) window.thirdPerson.step(1 / 60);
    return { results: results.map((r) => ({ wp: r.wp, reached: r.reached, frames: r.frames })), info: window.thirdPerson.info() };
  });
  assert.ok(route.results.every((r) => r.reached));
  assert.equal(route.info.followStats.insideWallFrames, 0);
  await page.evaluate(() => {
    window.thirdPerson.reset();
    window.thirdPerson.driveTo(0, 4.2);
  });
  await shot(page, 'thirdperson-slope');
  await page.click('#mode-first');
  assert.equal(await page.evaluate(() => window.thirdPerson.info().mode), 'first');
  await shot(page, 'thirdperson-first-person');
  report.pages.thirdperson = { importedStyle, initialPos, posAfterKey, posAfterTouch, route: { results: route.results, followStats: route.info.followStats } };
  await page.close();
}

// 6) #56 路人外观与同屏开销
{
  const page = await open('crowd.html', () => window.crowd?.ready);
  const measures = [];
  for (const count of [0, 1, 4, 8, 16]) {
    await page.evaluate((c) => window.crowd.setCount(c), count);
    await page.waitForTimeout(120);
    const m = await page.evaluate(() => window.crowd.measureFrames(0.4));
    measures.push({ count, ...m });
  }
  const info16 = await page.evaluate(() => window.crowd.info());
  assert.equal(info16.count, 16);
  const outfit = await page.evaluate(() => window.crowd.changeFirstOutfit());
  assert.equal(outfit.identityPreserved, true);
  await shot(page, 'crowd-16');
  report.pages.crowd = { measures, info16, outfit };
  await page.close();
}

// 7) #68 白名单导出回读
{
  const page = await open('filter-viewer.html', () => window.filterViewer?.ready);
  const insp = await page.evaluate(() => window.filterViewer.inspect());
  assert.deepEqual(insp.animationNames, ['idle', 'nod', 'wave']);
  assert.equal(insp.weightChannels, 0);
  assert.equal(insp.externalUris.length, 0);
  assert.equal(insp.skinJoints, 4);
  const samples = [];
  for (const clip of ['idle', 'nod', 'wave', 'idle']) samples.push(await page.evaluate((c) => window.filterViewer.sampleJoints(c, 30, 1 / 60), clip));
  assert.ok(samples.every((s) => s.finite && s.changedJoints > 0));
  await page.click('[data-clip="wave"]');
  await page.click('[data-clip="idle"]');
  await shot(page, 'filter-viewer-idle');
  report.pages.filter = { inspection: insp, samples };
  await page.close();
}

// 8) #69 MMD 本地标尺/机位
{
  const page = await open('mmd.html', () => window.mmdViewer?.ready);
  const info = await page.evaluate(() => window.mmdViewer.info());
  assert.equal(info.onlineToolVisited, false);
  assert.equal(info.rulerMeta.dimensionsMeters.ruler, 1);
  await page.evaluate(() => {
    window.mmdViewer.setToon(false);
    window.mmdViewer.setCamera('full');
    window.mmdViewer.setTime(0.5);
    window.mmdViewer.hideUI(true);
  });
  await shot(page, 'mmd-local-full');
  const rec = await page.evaluate(() => window.mmdViewer.currentShotRecord());
  await page.evaluate(() => {
    window.mmdViewer.setCamera('close');
    window.mmdViewer.setToon(true);
    window.mmdViewer.hideUI(true);
  });
  await shot(page, 'mmd-local-close-toon');
  await page.evaluate((r) => window.mmdViewer.applyShotRecord(r), rec);
  await shot(page, 'mmd-local-full-restored');
  const diff = await diffImages(join(OUT, 'mmd-local-full.png'), join(OUT, 'mmd-local-full-restored.png'));
  assert.ok(diff < 0.01);
  report.pages.mmd = { info, shotRecord: rec, restoredDiffRatio: diff };
  await page.close();
}

assert.deepEqual(requests, [], '离线页面不应发起 http(s) 请求');
assert.deepEqual(errors, [], '页面不应有控制台错误');
report.pass = true;
await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(JSON.stringify({ pass: true, browser: report.browser, pages: Object.keys(report.pages), screenshots: report.screenshots.length, requests: requests.length, errors: errors.length }, null, 2));
await launched.close();
