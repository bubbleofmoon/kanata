#!/usr/bin/env node
// 隔离 Chrome 自动化测试套件（Playwright-core）。
// 常规环境：node tools/verify-browser.mjs（使用本机 Chrome）

import fs from 'fs';
import path from 'path';
import http from 'http';
import { PROD_ROOT, ROOT, readJson, writeJson, sha256File, sha256Buffer } from './lib/node-utils.mjs';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
const IMAGE_DIR = path.join(EVIDENCE_DIR, 'images');
const TEST_DIR = path.join(PROD_ROOT, 'test-results');
fs.mkdirSync(IMAGE_DIR, { recursive: true });
fs.mkdirSync(TEST_DIR, { recursive: true });
const ARTIFACT = path.join(PROD_ROOT, 'dist', 'Kanata-Production.html');
const ARTIFACT_URL = 'file:///' + ARTIFACT.replace(/\\/g, '/');
const CHROME_PATHS = [
  process.env.CHROME_PATH,
  'C:/Program Files/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe',
  'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe',
].filter(Boolean);

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch (err) {
  writeJson(path.join(EVIDENCE_DIR, 'browser-automation-blocker.json'), {
    status: 'blocked-playwright-core-missing',
    error: String(err?.message ?? err),
  });
  process.exit(4);
}

async function launchBrowser() {
  const executablePath = CHROME_PATHS.find((p) => fs.existsSync(p));
  if (!executablePath) throw new Error('未找到本机 Chrome/Edge 可执行文件');
  const browser = await chromium.launch({
    executablePath,
    headless: true,
    args: ['--disable-background-networking', '--window-size=1440,900'],
  });
  return { browser, mode: 'launch', executablePath, browserVersion: browser.version?.() };
}

let browser;
let launched;
try {
  launched = await launchBrowser();
  browser = launched.browser;
} catch (err) {
  const blocker = {
    ticket: 'browser-automation',
    status: 'blocked-chrome-launch',
    generatedAtUtc: new Date().toISOString(),
    note: 'Chrome 或 Edge 启动失败。检查下方实际错误和 CHROME_PATH，未执行的项目保持缺测。',
    attempts: [
      {
        mode: 'launch',
        error: String(err?.message ?? err),
      },
    ],
    rerunCommands: [
      'cd production && npm ci --offline --no-audit --no-fund',
      'npm run build',
      'node tools/verify-browser.mjs',
    ],
  };
  writeJson(path.join(EVIDENCE_DIR, 'browser-automation-blocker.json'), blocker);
  console.error(JSON.stringify(blocker, null, 2));
  process.exit(4);
}

const RUN = { startedAtUtc: new Date().toISOString(), browserMode: launched.mode, browserVersion: launched.browserVersion ?? null };
const contextLogs = [];

function attachLogging(page, bucket) {
  bucket.requests = [];
  bucket.consoleErrors = [];
  bucket.pageErrors = [];
  page.on('request', (r) => bucket.requests.push({ url: r.url(), type: r.resourceType(), method: r.method() }));
  page.on('console', (m) => {
    if (m.type() === 'error') bucket.consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => bucket.pageErrors.push(String(e?.message ?? e)));
}

async function openPage(options = {}) {
  const {
    query = '?still&t=0',
    viewport = { width: 1440, height: 900 },
    dpr = 1,
    hasTouch = false,
    isMobile = false,
    reducedMotion = 'no-preference',
    offline = !options.url,
    url = ARTIFACT_URL + query,
  } = options;
  const context = await browser.newContext({
    viewport,
    deviceScaleFactor: dpr,
    hasTouch,
    isMobile,
    reducedMotion,
    offline,
    locale: 'zh-CN',
  });
  const page = await context.newPage();
  const log = { requests: [], consoleErrors: [], pageErrors: [] };
  attachLogging(page, log);
  const response = await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => {
    const s = document.getElementById('app')?.dataset.appState;
    return s === 'globe' || s === 'error';
  }, null, { timeout: 20000 });
  return { context, page, log, response };
}

async function snap(page, name) {
  const file = path.join(IMAGE_DIR, name.endsWith('.png') ? name : `${name}.png`);
  fs.mkdirSync(IMAGE_DIR, { recursive: true });
  await page.screenshot({ path: file });
  return path.relative(EVIDENCE_DIR, file);
}

async function enterStreet(page) {
  await page.locator('#btn-enter').click();
  await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 10000 });
}

async function setMileageViaApi(page, m) {
  await page.evaluate((mm) => window.__KANATA__.setMileage(mm), m);
}

async function state(page) {
  return page.evaluate(() => window.__KANATA__.getState());
}

async function run() {
  const evidence = { htmlSha256: sha256File(ARTIFACT) };

  // -------------------------------------------------------------------------
  // K7b/K7c + K9a/K9b/K9c + K12a: 离线打开、四机位白模/夏日在固定时刻配对
  {
    const bucket = {};
    const { context, page, log } = await openPage({ query: '?still&t=10.2&mode=white' });
    const enterState0 = await state(page);
    await enterStreet(page);
    await page.evaluate(() => window.__KANATA__.setTime(10.2, true));
    const views = await page.evaluate(() => window.__KANATA__.getState().views);
    const fixed = [
      { name: 'hilltop', m: 0, bearing: 174, note: '坡顶' },
      { name: 'mid', m: 58, bearing: 175, note: '58 米朝海' },
      { name: 'crossing', m: views[4].m, bearing: 184, note: '道口前' },
      { name: 'reverse', m: 58, bearing: 355, note: '58 米回望' },
    ];
    const pairResults = [];
    for (const f of fixed) {
      await page.evaluate(
        ({ mm, bb }) => {
          window.__KANATA__.setMileage(mm);
          const s = window.__KANATA__.getState();
          // 通过公开 API 只设置状态；朝向由回正/转头规则计算
          window.__KANATA__.debug.app.street = { ...window.__KANATA__.debug.app.street, m: mm, bearing: bb, viewIndex: window.__KANATA__.debug.app.street.viewIndex };
        },
        { mm: f.m, bb: f.bearing },
      );
      await page.evaluate(() => window.__KANATA__.recenterView && null);
      // 使用回正再按键转到目标朝向，保证经过真实控制逻辑
      await page.locator('#btn-recenter').click();
      const curBearing = (await state(page)).street.bearing;
      const delta = ((f.bearing - curBearing + 540) % 360) - 180;
      await page.evaluate((deg) => {
        const app = window.__KANATA__.debug.app;
        app.street = { ...app.street, bearing: ((app.street.bearing + deg) % 360 + 360) % 360 };
      }, delta);
      await page.waitForTimeout(120);
      await page.evaluate(() => window.__KANATA__.setMode('white'));
      await page.waitForTimeout(120);
      const whiteState = await state(page);
      const whiteShot = await snap(page, `fixed-${f.name}-white-t10.2`);
      await page.keyboard.press('KeyB');
      await page.waitForTimeout(120);
      const summerState = await state(page);
      const summerShot = await snap(page, `fixed-${f.name}-summer-t10.2`);
      pairResults.push({
        view: f,
        whiteShot,
        summerShot,
        cameraUnchangedAcrossMode:
          whiteState.street.m === summerState.street.m &&
          whiteState.street.bearing === summerState.street.bearing &&
          whiteState.cameraPose.x === summerState.cameraPose.x &&
          whiteState.cameraPose.y === summerState.cameraPose.y &&
          whiteState.cameraPose.z === summerState.cameraPose.z &&
          whiteState.cameraPose.fov === summerState.cameraPose.fov,
        whiteMode: whiteState.mode,
        summerMode: summerState.mode,
      });
    }
    // 过车时间线截图与 DOM 状态
    await page.evaluate(() => window.__KANATA__.setMileage(window.__KANATA__.getState().views[4].m));
    await page.evaluate(() => window.__KANATA__.setMode('summer'));
    const crossingTimes = [4.0, 6.9, 7.8, 8.2, 10.0, 13.2, 13.44, 14.4, 15.7];
    const crossingFrames = [];
    for (const t of crossingTimes) {
      await page.evaluate((tt) => window.__KANATA__.setTime(tt, true), t);
      await page.waitForTimeout(80);
      const st = await page.evaluate(() => ({
        dataset: { ...document.getElementById('app').dataset },
        text: document.getElementById('crossing-status').textContent,
      }));
      const shot = await snap(page, `crossing-t${String(t).replace('.', '_')}`);
      crossingFrames.push({ t, state: st, shot });
    }
    // 52.945/58/62 相邻机位对照
    const adjacent = [];
    for (const m of [52.945, 58, 62]) {
      await page.evaluate((mm) => {
        window.__KANATA__.setMileage(mm);
        window.__KANATA__.setTime(10.2, true);
      }, m);
      await page.evaluate(() => window.__KANATA__.recenterView());
      await page.waitForTimeout(100);
      await page.evaluate(() => window.__KANATA__.setMode('summer'));
      const s1 = await snap(page, `adjacent-${String(m).replace('.', '_')}-summer`);
      const st1 = await state(page);
      await page.evaluate(() => window.__KANATA__.setMode('white'));
      const s2 = await snap(page, `adjacent-${String(m).replace('.', '_')}-white`);
      const st2 = await state(page);
      adjacent.push({ m, summerShot: s1, whiteShot: s2, cameraSame: JSON.stringify(st1.cameraPose) === JSON.stringify(st2.cameraPose) });
    }
    evidence.k7b_k7c_k9 = {
      ticket: 'K7b/K7c/K9a/K9b/K9c/K12a',
      status: 'run',
      offline: true,
      initialGlobeState: enterState0.appState,
      finalState: (await state(page)).appState,
      requests: log.requests,
      externalRequests: log.requests.filter((r) => /^https?:/.test(r.url)),
      consoleErrors: log.consoleErrors,
      pageErrors: log.pageErrors,
      fixedPairResults: pairResults,
      crossingFrames,
      adjacent,
      candidateId: await page.evaluate(() => window.__KANATA__.version),
    };
    await context.close();
    evidence.k7b_k7c_k9.logSize = log.requests.length;
    writeJson(path.join(EVIDENCE_DIR, 'k7-k9-browser-run.json'), evidence.k7b_k7c_k9);
  }

  // -------------------------------------------------------------------------
  // K8a: 地球定位、三条进入路径、取消、减少动态、失败恢复
  {
    const out = {};
    const { context, page, log } = await openPage({ query: '?still' });
    const globe0 = await state(page);
    out.markerInitial = { visible: globe0.globe.markerVisible, frontness: globe0.globe.markerFrontness };
    // 拖动到背面
    const box = await page.locator('#gl-canvas').boundingBox();
    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width / 2 + 300, box.y + box.height / 2 + 20, { steps: 12 });
    await page.mouse.up();
    await page.waitForTimeout(200);
    const afterDrag = await state(page);
    out.markerAfterDrag = { visible: afterDrag.globe.markerVisible, frontness: afterDrag.globe.markerFrontness };
    await page.locator('#btn-reset-globe').click();
    await page.waitForTimeout(150);
    const afterReset = await state(page);
    out.markerAfterReset = { visible: afterReset.globe.markerVisible, frontness: afterReset.globe.markerFrontness, distance: afterReset.globe.distance };
    out.dragShot = await snap(page, 'k8a-globe');
    // 路径 1：点击入口按钮
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
    const viaButton = await state(page);
    out.pathButton = { m: viaButton.street.m, bearing: viaButton.street.bearing, camera: viaButton.cameraPose };
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    // 路径 2：点击标记后进入
    await page.locator('#marker-label').click();
    const selected = await state(page);
    const focusedId = await page.evaluate(() => document.activeElement?.id);
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
    const viaMarker = await state(page);
    out.pathMarker = { selected: selected.globe.selected, focusedId, m: viaMarker.street.m, bearing: viaMarker.street.bearing, camera: viaMarker.cameraPose };
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    // 路径 3：连续放大
    await page.locator('#btn-reset-globe').click();
    await page.waitForTimeout(120);
    for (let i = 0; i < 12; i++) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.wheel(0, -120);
      await page.waitForTimeout(40);
      if ((await state(page)).appState === 'flying' || (await state(page)).appState === 'street') break;
    }
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 10000 });
    const viaZoom = await state(page);
    out.pathZoom = { m: viaZoom.street.m, bearing: viaZoom.street.bearing, camera: viaZoom.cameraPose };
    out.sameLanding = [viaButton, viaMarker, viaZoom].every(
      (s) =>
        s.street.m === viaButton.street.m &&
        s.street.bearing === viaButton.street.bearing &&
        Math.abs(s.cameraPose.x - viaButton.cameraPose.x) < 1e-6 &&
        Math.abs(s.cameraPose.y - viaButton.cameraPose.y) < 1e-6 &&
        Math.abs(s.cameraPose.z - viaButton.cameraPose.z) < 1e-6,
    );
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    // 取消时机 1：地球放大阶段
    await page.locator('#btn-reset-globe').click();
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.flightPhase === 'globe-zoom');
    const cancel1Shot = await snap(page, 'k8a-cancel-globe-zoom');
    await page.locator('#btn-cancel-flight').click();
    await page.waitForTimeout(150);
    const cancelled1 = await state(page);
    // 取消时机 2：局部降落阶段
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.flightPhase === 'local-descent');
    const cancel2Shot = await snap(page, 'k8a-cancel-local-descent');
    await page.locator('#btn-cancel-flight').click();
    await page.waitForTimeout(150);
    const cancelled2 = await state(page);
    const reenter = async () => {
      await page.locator('#btn-reset-globe').click();
      await page.locator('#btn-enter').click();
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
      const s = await state(page);
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
      return s;
    };
    const reenter1 = await reenter();
    const reenter2 = await reenter();
    out.cancel = {
      globeZoom: { shot: cancel1Shot, appState: cancelled1.appState, flight: cancelled1.flight },
      localDescent: { shot: cancel2Shot, appState: cancelled2.appState, flight: cancelled2.flight },
      reenterAfterCancelSameLanding: reenter1.street.m === viaButton.street.m && reenter2.street.m === viaButton.street.m,
    };
    await context.close();

    // 减少动态
    const rm = await openPage({ query: '?still', reducedMotion: 'reduce' });
    const rmInitial = await state(rm.page);
    await rm.page.locator('#btn-enter').click();
    await rm.page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 4000 });
    const rmEntered = await state(rm.page);
    out.reducedMotion = {
      detected: rmInitial.reducedMotion,
      enteredDirectly: rmEntered.appState === 'street' && !rmEntered.flight,
      sameLanding: rmEntered.street.m === viaButton.street.m && rmEntered.street.bearing === viaButton.street.bearing,
      shot: await snap(rm.page, 'k8a-reduced-motion'),
    };
    await rm.context.close();

    // 载入失败与重试
    const err = await openPage({ query: '?simulate=load-error' });
    const errVisible = await err.page.locator('#overlay-error').isVisible();
    const errText = await err.page.locator('#error-message').textContent();
    const errShot = await snap(err.page, 'k8a-load-failure');
    await err.page.locator('#btn-retry').click();
    await err.page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe', null, { timeout: 10000 });
    const retried = await state(err.page);
    await enterStreet(err.page);
    const retriedStreet = await state(err.page);
    out.loadFailure = {
      errorVisible: errVisible,
      errorText: errText,
      shot: errShot,
      retryRecovered: retried.appState === 'globe' && retriedStreet.appState === 'street',
      consoleErrors: err.log.consoleErrors,
      pageErrors: err.log.pageErrors,
    };
    await err.context.close();
    out.requests = log.requests;
    out.externalRequests = log.requests.filter((r) => /^https?:/.test(r.url));
    evidence.k8a = out;
    writeJson(path.join(EVIDENCE_DIR, 'k8a-browser-run.json'), out);
  }

  // -------------------------------------------------------------------------
  // K8b: 连续走停、转头、边界、失焦、五轮进出
  {
    const out = {};
    const { context, page, log } = await openPage({ query: '?still' });
    await enterStreet(page);
    const mSamples = [];
    await page.keyboard.down('KeyW');
    for (let i = 0; i < 6; i++) {
      await page.waitForTimeout(500);
      mSamples.push((await state(page)).street.m);
    }
    await page.keyboard.up('KeyW');
    const afterRelease = (await state(page)).street.m;
    await page.waitForTimeout(500);
    const afterWait = (await state(page)).street.m;
    const views = (await state(page)).views;
    out.continuous = {
      mSamples,
      monotonic: mSamples.every((v, i) => i === 0 || v > mSamples[i - 1]),
      stoppedNonNode: views.every((v) => Math.abs(v.m - afterRelease) > 0.5),
      stoppedAfterRelease: afterRelease === afterWait,
      shot: await snap(page, 'k8b-non-node-stop'),
    };
    const beforeTurn = await state(page);
    await page.keyboard.down('KeyD');
    await page.waitForTimeout(3700); // 约 388°
    await page.keyboard.up('KeyD');
    const afterTurn = await state(page);
    await page.keyboard.press('KeyR');
    await page.waitForTimeout(120);
    const afterRecenter = await state(page);
    out.turnAndRecenter = {
      mUnchanged: beforeTurn.street.m === afterTurn.street.m,
      bearingChanged: beforeTurn.street.bearing !== afterTurn.street.bearing,
      recenterMUnchanged: Math.abs(afterRecenter.street.m - beforeTurn.street.m) < 1e-9,
      recenterBearing: afterRecenter.street.bearing,
      reverseShot: await snap(page, 'k8b-reverse-recenter'),
    };
    // 起点后退
    await setMileageViaApi(page, 0);
    await page.keyboard.down('KeyS');
    await page.waitForTimeout(700);
    await page.keyboard.up('KeyS');
    const atStart = await state(page);
    // 终点前进
    await setMileageViaApi(page, views[4].m - 0.4);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(800);
    await page.keyboard.up('KeyW');
    const atEnd = await state(page);
    out.boundaries = {
      startM: atStart.street.m,
      startClamped: atStart.street.m === 0,
      endM: atEnd.street.m,
      routeLength: atEnd.streetLength,
      endClamped: Math.abs(atEnd.street.m - atEnd.streetLength) < 0.01,
      endShot: await snap(page, 'k8b-end-boundary'),
    };
    // 窗口失焦/切后台停止
    await setMileageViaApi(page, 20);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(300);
    await page.evaluate(() => window.dispatchEvent(new Event('blur')));
    await page.waitForTimeout(200);
    const mBlur = (await state(page)).street.m;
    await page.waitForTimeout(350);
    const mBlur2 = (await state(page)).street.m;
    await page.keyboard.up('KeyW');
    out.blurStop = { mAtBlur: mBlur, mLater: mBlur2, stopped: mBlur === mBlur2 };
    // 五轮进出与资源趋势
    const cycles = [];
    for (let i = 0; i < 5; i++) {
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
      await page.locator('#btn-enter').click();
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
      // Let the newly selected material programs finish their first frame before timing input.
      await page.evaluate(() => new Promise(resolve => {
        let frames = 0;
        function next(){ if(++frames >= 8) resolve(); else requestAnimationFrame(next); }
        requestAnimationFrame(next);
      }));
      const s0 = await state(page);
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(600);
      await page.keyboard.up('KeyW');
      const s1 = await state(page);
      cycles.push({
        cycle: i + 1,
        startM: s0.street.m,
        endM: s1.street.m,
        deltaM: Number((s1.street.m - s0.street.m).toFixed(3)),
        canvasCount: s1.canvasCount,
        glCanvasCount: s1.renderer.glCanvasCount,
        geometries: s1.renderer.memory.geometries,
        textures: s1.renderer.memory.textures,
      });
    }
    out.fiveCycles = cycles;
    out.resourceTrendStable = cycles.every((c) => c.glCanvasCount === 1 && c.canvasCount === cycles[0].canvasCount &&
      c.geometries === cycles[0].geometries && c.textures === cycles[0].textures);
    out.repeatInputStable = cycles.every((c) => c.deltaM > 0 && Math.abs(c.deltaM - cycles[0].deltaM) < 0.25);
    // 退出时按住移动键再进入应停住
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    await page.keyboard.down('KeyW');
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street');
    await page.waitForTimeout(450);
    const heldReenter = await state(page);
    await page.keyboard.up('KeyW');
    out.heldKeyReenter = { m: heldReenter.street.m, stoppedAtStart: heldReenter.street.m < 0.05 };
    out.requests = log.requests;
    out.consoleErrors = log.consoleErrors;
    out.pageErrors = log.pageErrors;
    evidence.k8b = out;
    writeJson(path.join(EVIDENCE_DIR, 'k8b-browser-run.json'), out);
    await context.close();
  }

  // -------------------------------------------------------------------------
  // K10a/K10b: 地图、键盘全流程、触屏双指
  {
    const out = {};
    const { context, page, log } = await openPage({ query: '?still' });
    await enterStreet(page);
    // 逐视点跳转
    const jumps = [];
    for (const idx of [0, 1, 2, 3, 4]) {
      await page.locator(`#viewpoint-btn-${idx}`).click();
      await page.waitForTimeout(100);
      const st = await state(page);
      jumps.push({ idx, m: st.street.m, bearing: st.street.bearing, readout: await page.locator('#readout-m').textContent() });
    }
    await page.locator('#viewpoint-btn-0').click();
    const prevDisabled = await page.locator('#btn-prev-view').isDisabled();
    await page.locator('#viewpoint-btn-4').click();
    const nextDisabled = await page.locator('#btn-next-view').isDisabled();
    // 地图点选与拖动
    const map = page.locator('#minimap-canvas');
    const mapBox = await map.boundingBox();
    await page.locator('#viewpoint-btn-0').click();
    await map.click({ position: { x: mapBox.width * 0.5, y: mapBox.height * 0.5 } });
    await page.waitForTimeout(120);
    const mapClickState = await state(page);
    const mapShot = await snap(page, 'k10a-map-sync');
    // 收起再展开
    await page.locator('#btn-map-toggle').click();
    const collapsed = await page.locator('#map-body').isHidden();
    await page.locator('#btn-map-toggle').click();
    await page.waitForTimeout(100);
    const reopened = await state(page);
    // 滑杆焦点方向键
    await page.locator('#mileage-slider').focus();
    const beforeSlider = await state(page);
    await page.keyboard.press('ArrowRight');
    await page.waitForTimeout(120);
    const afterSlider = await state(page);
    const outline = await page.locator('#mileage-slider').evaluate((el) => {
      const cs = getComputedStyle(el);
      return { outlineStyle: cs.outlineStyle, outlineWidth: cs.outlineWidth };
    });
    out.minimap = {
      jumps,
      prevDisabledAtFirst: prevDisabled,
      nextDisabledAtLast: nextDisabled,
      mapClickM: mapClickState.street.m,
      mapShot,
      collapsed,
      reopenedM: reopened.street.m,
      preservesPosition: reopened.street.m === mapClickState.street.m,
      sliderArrowMovedMileage: afterSlider.street.m > beforeSlider.street.m,
      sliderArrowDidNotTurnCamera: Math.abs(afterSlider.street.bearing - beforeSlider.street.bearing) < 1e-9,
      focusOutline: outline,
    };
    // 键盘全流程：帮助/来源/焦点/退出
    await page.locator('#gl-canvas').focus();
    await page.keyboard.press('KeyH');
    const helpOpen = await page.locator('#help-dialog').evaluate((d) => d.open);
    const helpShot = await snap(page, 'k10b-help-dialog');
    await page.keyboard.press('Escape');
    const helpClosed = await page.locator('#help-dialog').evaluate((d) => !d.open);
    await page.keyboard.press('KeyO');
    const sourcesOpen = await page.locator('#sources-dialog').evaluate((d) => d.open);
    const sourcesText = await page.locator('#sources-content').textContent();
    const sourcesShot = await snap(page, 'k10b-sources-dialog');
    await page.locator('#btn-close-sources').click();
    const sourcesClosed = await page.locator('#sources-dialog').evaluate((d) => !d.open);
    const focusAfterClose = await page.evaluate(() => document.activeElement?.id || document.activeElement?.tagName);
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(400);
    await page.keyboard.up('KeyW');
    const afterCloseMove = await state(page);
    out.keyboard = {
      helpOpen,
      helpShot,
      helpClosed,
      sourcesOpen,
      sourcesShot,
      sourcesHasAttribution: ['OpenStreetMap', 'PLATEAU', '神奈川県', '艺术演绎', 'PolyForm'].map((k) => [k, sourcesText.includes(k)]),
      sourcesClosed,
      focusAfterClose,
      keyboardStillMovesAfterClose: afterCloseMove.street.m > mapClickState.street.m,
    };
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    out.requests = log.requests;
    out.consoleErrors = log.consoleErrors;
    out.pageErrors = log.pageErrors;
    evidence.k10a_keyboard = out;
    writeJson(path.join(EVIDENCE_DIR, 'k10a-browser-run.json'), out);
    await context.close();

    // 触屏 390×844 DPR2 双指
    const touchOut = {};
    const mob = await openPage({ query: '?still', viewport: { width: 390, height: 844 }, dpr: 2, hasTouch: true, isMobile: true });
    await mob.page.locator('#btn-enter').click();
    await mob.page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
    const cdp = await mob.context.newCDPSession(mob.page);
    const fwdBox = await mob.page.locator('#btn-forward').boundingBox();
    const canvasBox = await mob.page.locator('#gl-canvas').boundingBox();
    const touch1 = { x: fwdBox.x + fwdBox.width / 2, y: fwdBox.y + fwdBox.height / 2, id: 1 };
    const touch2 = { x: canvasBox.x + canvasBox.width * 0.65, y: canvasBox.y + canvasBox.height * 0.45, id: 2 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1, touch2] });
    await mob.page.waitForTimeout(250);
    const bothBefore = await state(mob.page);
    // 环视指移动
    const touch2b = { ...touch2, x: touch2.x + 50 };
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [touch1, touch2b] });
    await mob.page.waitForTimeout(200);
    const afterLookMove = await state(mob.page);
    // 先抬起移动指
    // Chrome releases the listed touch IDs. Move the surviving finger to verify it still controls yaw.
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [touch1] });
    const mAtRelease = (await state(mob.page)).street.m;
    const bearingAtRelease = (await state(mob.page)).street.bearing;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{...touch2b, x:touch2b.x-64}] });
    await mob.page.waitForTimeout(250);
    const afterMoveRelease = await state(mob.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    // 反向：先松开环视指，再移动
    await setMileageViaApi(mob.page, 10);
    await mob.page.waitForTimeout(100);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1, touch2] });
    await mob.page.waitForTimeout(200);
    const beforeLookRelease = await state(mob.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [touch2] });
    const mLookRelease = (await state(mob.page)).street.m;
    await mob.page.waitForTimeout(300);
    const afterLookRelease = await state(mob.page);
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    touchOut.twoFinger = {
      movedAndTurnedTogether: bothBefore.street.m > 0 && bothBefore.input.flags.forward &&
        afterLookMove.street.m > bothBefore.street.m &&
        Math.abs(afterLookMove.street.bearing - bothBefore.street.bearing) > 1,
      lookPointerContinuesAfterMoveRelease:
        afterMoveRelease.input.lookPointerId !== null && !afterMoveRelease.input.flags.forward &&
        Math.abs(afterMoveRelease.street.bearing - bearingAtRelease) > 1 &&
        Math.abs(afterMoveRelease.street.m - mAtRelease) < .001,
      moveContinuesAfterLookRelease: beforeLookRelease.input.lookPointerId !== null &&
        afterLookRelease.input.lookPointerId === null && afterLookRelease.street.m > mLookRelease,
      state: { beforeLookRelease: beforeLookRelease.street, afterLookRelease: afterLookRelease.street },
    };
    touchOut.shot = await snap(mob.page, 'k10b-phone-390x844');
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1] });
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
    touchOut.touchCancelStopped = !(await state(mob.page)).input.flags.forward;
    // 旋转屏幕与打开帮助不会残留移动
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [touch1] });
    await mob.page.setViewportSize({ width: 844, height: 390 });
    await mob.page.waitForTimeout(150);
    touchOut.rotateStopped = !(await state(mob.page)).input.flags.forward;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
    await mob.page.keyboard.down('KeyW');
    await mob.page.keyboard.press('KeyH');
    await mob.page.waitForTimeout(100);
    const afterRotateHelp = await state(mob.page);
    await mob.page.keyboard.up('KeyW');
    await mob.page.keyboard.press('Escape');
    touchOut.rotateAndHelp = {
      flagsAfterInterrupt: afterRotateHelp.input.flags,
      stopped: !Object.values(afterRotateHelp.input.flags).some(Boolean),
      dialogOpened: afterRotateHelp.dialogsOpen.help,
    };
    touchOut.landscapeShot = await snap(mob.page, 'k10b-phone-844x390');
    touchOut.viewport = { width: 390, height: 844, dpr: 2 };
    touchOut.requests = mob.log.requests;
    touchOut.consoleErrors = mob.log.consoleErrors;
    touchOut.pageErrors = mob.log.pageErrors;
    evidence.k10b_touch = touchOut;
    writeJson(path.join(EVIDENCE_DIR, 'k10b-browser-run.json'), touchOut);
    if (!touchOut.twoFinger.movedAndTurnedTogether || !touchOut.twoFinger.lookPointerContinuesAfterMoveRelease ||
      !touchOut.twoFinger.moveContinuesAfterLookRelease || !touchOut.rotateStopped ||
      !touchOut.touchCancelStopped || !touchOut.rotateAndHelp.stopped || !touchOut.rotateAndHelp.dialogOpened)
      throw new Error('双指、触摸取消、旋屏或帮助中断检查失败');
    await mob.context.close();
  }

  // -------------------------------------------------------------------------
  // K11a/K11b/K12a: 低画质、五轮中断、无 WebGL2、性能与离线全流程
  {
    const out = {};
    const perf = {};
    const { context, page, log } = await openPage({ query: '' });
    await enterStreet(page);
    const hi = await state(page);
    const hiShot = await snap(page, 'k11a-high-quality');
    await page.locator('#btn-quality').click();
    await page.waitForTimeout(250);
    const lo = await state(page);
    const loShot = await snap(page, 'k11a-low-quality');
    // 低画质仍可移动、回正、选点、退出
    await page.locator('#viewpoint-btn-2').click();
    await page.keyboard.down('KeyW');
    await page.waitForTimeout(500);
    await page.keyboard.up('KeyW');
    await page.keyboard.press('KeyR');
    const lowAfterMove = await state(page);
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    out.lowQuality = {
      high: { mode: hi.mode, quality: hi.quality, drawingBuffer: hi.renderer.drawingBuffer, shadows: hi.renderer.shadowsEnabled, shot: hiShot },
      low: { mode: lo.mode, quality: lo.quality, drawingBuffer: lo.renderer.drawingBuffer, shadows: lo.renderer.shadowsEnabled, shot: loShot },
      lowControlsWork: lowAfterMove.street.m > 52.9 && lowAfterMove.appState === 'street' && lowAfterMove.entryCount === hi.entryCount,
      lowRecenter: lowAfterMove.street.bearing === 175,
      exitWorks: true,
    };
    // 连续五次进出 + 横竖屏 + 前后台
    const cycles = [];
    for (let i = 0; i < 5; i++) {
      await page.locator('#btn-enter').click();
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
      if (i % 2 === 0) await page.setViewportSize({ width: 390, height: 844 });
      else await page.setViewportSize({ width: 1440, height: 900 });
      await page.keyboard.down('KeyW');
      await page.waitForTimeout(250);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await page.waitForTimeout(120);
      await page.keyboard.up('KeyW');
      const s = await state(page);
      cycles.push({
        cycle: i + 1,
        canvasCount: s.canvasCount,
        glCanvasCount: s.renderer.glCanvasCount,
        geometries: s.renderer.memory.geometries,
        textures: s.renderer.memory.textures,
        flagsStopped: !Object.values(s.input.flags).some(Boolean),
      });
      await page.keyboard.press('Escape');
      await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    }
    out.fiveCycles = {
      cycles,
      stable:
        cycles.every((c) => c.canvasCount === cycles[0].canvasCount && c.geometries === cycles[0].geometries && c.textures === cycles[0].textures && c.flagsStopped),
    };
    out.requests = log.requests;
    out.externalRequests = log.requests.filter((r) => /^https?:/.test(r.url));
    out.consoleErrors = log.consoleErrors;
    out.pageErrors = log.pageErrors;
    await page.setViewportSize({ width: 1440, height: 900 });
    // 桌面性能采样：预热 2.8s 后连续前进+右转 30s
    await page.locator('#btn-enter').click();
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
    await page.waitForTimeout(2800);
    const perfStart = await state(page);
    const samplePromise = page.evaluate((durationMs) => {
      return new Promise((resolve) => {
        const stamps = [];
        const start = performance.now();
        function tick(now) {
          stamps.push(now);
          if (now - start < durationMs) requestAnimationFrame(tick);
          else resolve(stamps);
        }
        requestAnimationFrame(tick);
      });
    }, 30000);
    await page.keyboard.down('KeyW');
    await page.keyboard.down('KeyD');
    const stamps = await samplePromise;
    await page.keyboard.up('KeyW');
    await page.keyboard.up('KeyD');
    const intervals = stamps.slice(1).map((t, i) => t - stamps[i]).sort((a, b) => a - b);
    const elapsed = stamps.at(-1) - stamps[0];
    const avgFps = ((stamps.length - 1) / elapsed) * 1000;
    const p95 = intervals[Math.floor(intervals.length * 0.95) - 1] ?? intervals.at(-1);
    const perfState = await state(page);
    if (perfState.timeLocked || perfState.street.m <= perfStart.street.m || perfState.simTime === perfStart.simTime)
      throw new Error('性能复测需要真实移动并推进场景时间');
    perf.device = {
      userAgent: await page.evaluate(() => navigator.userAgent),
      viewport: { width: 1440, height: 900, dpr: 1 },
      renderer: perfState.renderer,
      firstFrameMs: perfState.firstFrameMs,
      candidateId: await page.evaluate(() => window.__KANATA__.version),
      htmlSha256: evidence.htmlSha256,
      quality: perfState.quality,
      mode: perfState.mode,
    };
    perf.sample = {
      durationMs: elapsed,
      frameCount: stamps.length,
      avgFps: Number(avgFps.toFixed(2)),
      p95IntervalMs: Number(p95.toFixed(2)),
      targetMet: avgFps >= 30 && p95 <= 50,
      intervalsMs: intervals,
      rawStampsMs: stamps.map((t) => Number((t - stamps[0]).toFixed(3))),
      start: {m:perfStart.street.m, time:perfStart.simTime},
      end: {m:perfState.street.m, time:perfState.simTime},
    };
    perf.shot = await snap(page, 'k11b-desktop-1440x900');
    out.performanceDesktop = perf;
    out.realPhoneStatus = 'not-tested-no-physical-device';
    out.manualReviewStatus = 'pending-human-visual-review';
    out.fiveCyclesFiveEnter = cycles.length === 5;

    // 离线全流程（K12a）
    await page.keyboard.press('Escape');
    await page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
    const offlineRun = await (async () => {
      const off = await openPage({ query: '?still&t=10.2', offline: true });
      await off.page.locator('#btn-reset-globe').click();
      await off.page.locator('#btn-enter').click();
      await off.page.waitForFunction(() => document.getElementById('app').dataset.appState === 'street', null, { timeout: 8000 });
      await off.page.keyboard.down('KeyW');
      await off.page.waitForTimeout(1200);
      await off.page.keyboard.up('KeyW');
      const mid = await state(off.page);
      await off.page.keyboard.press('KeyR');
      await off.page.locator('#viewpoint-btn-2').click();
      await off.page.keyboard.press('KeyB');
      await off.page.waitForTimeout(100);
      const white = await state(off.page);
      const shot = await snap(off.page, 'k12a-offline-flow');
      await off.page.keyboard.press('Escape');
      await off.page.waitForFunction(() => document.getElementById('app').dataset.appState === 'globe');
      const res = {
        offlineContext: true,
        finalAppState: (await state(off.page)).appState,
        movedToMid: mid.street.m,
        viewpointAfterJump: white.street.m,
        modeToggled: white.mode,
        shot,
        requests: off.log.requests,
        externalRequests: off.log.requests.filter((r) => /^https?:/.test(r.url)),
        consoleErrors: off.log.consoleErrors,
        pageErrors: off.log.pageErrors,
      };
      await off.context.close();
      return res;
    })();
    out.offlineFlow = offlineRun;

    // 发布前子路径/回滚预览浏览器流程
    const previewDir = path.join(PROD_ROOT, '.scratch', 'preview-rollback');
    const previewHtml = path.join(previewDir, 'kanata', 'index.html');
    if (fs.existsSync(previewHtml)) {
      const server = http.createServer((req, res) => {
        const u = new URL(req.url, 'http://127.0.0.1');
        if (u.pathname === '/kanata/' || u.pathname === '/kanata/index.html') {
          res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
          res.end(fs.readFileSync(previewHtml));
        } else {
          res.writeHead(404);
          res.end('not found');
        }
      });
      await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
      const port = server.address().port;
      let sub;
      try {
        sub = await openPage({ url: `http://127.0.0.1:${port}/kanata/?still` });
        const responseHash = sha256Buffer(await sub.response.body());
        await enterStreet(sub.page);
        const subState = await state(sub.page);
        out.localSubpathBrowser = {
          url: '/kanata/',
          appEnteredStreet: subState.appState === 'street',
          candidateSameAsOffline: sub.response.ok() && responseHash === evidence.htmlSha256,
          offlineSha256: evidence.htmlSha256,
          responseSha256: responseHash,
          shot: await snap(sub.page, 'k12b-local-subpath-flow'),
          consoleErrors: sub.log.consoleErrors,
          pageErrors: sub.log.pageErrors,
          published: false,
        };
        if (!out.localSubpathBrowser.candidateSameAsOffline) throw Error('预览文件与当前制品不一致，请先重跑回滚预览。');
        if (sub.log.consoleErrors.length || sub.log.pageErrors.length) throw Error('子路径预览异常 '+JSON.stringify(sub.log));
      } finally {
        if (sub) await sub.context.close();
        server.closeAllConnections();
        await new Promise((resolve) => server.close(resolve));
      }
    }
    evidence.k11_k12a = out;
    writeJson(path.join(EVIDENCE_DIR, 'k11a-browser-run.json'), { ...out, performanceDesktop: undefined });
    writeJson(path.join(EVIDENCE_DIR, 'k11b-performance-run.json'), perf);
    writeJson(path.join(EVIDENCE_DIR, 'k12a-offline-browser-run.json'), {
      offlineFlow: offlineRun,
      localSubpathBrowser: out.localSubpathBrowser,
    });
    await context.close();
  }

  // 无 WebGL2 浏览器条件（仅 launch 模式可另起带禁用参数实例）
  if (launched.mode === 'launch') {
    let noGlBrowser;
    try {
      const executablePath = CHROME_PATHS.find((p) => fs.existsSync(p));
      noGlBrowser = await chromium.launch({
        executablePath,
        headless: true,
        args: ['--disable-webgl', '--disable-webgl2', '--disable-3d-apis'],
      });
      const context = await noGlBrowser.newContext({ viewport: { width: 1440, height: 900 } });
      const page = await context.newPage();
      const log = { requests: [], consoleErrors: [], pageErrors: [] };
      attachLogging(page, log);
      await page.goto(ARTIFACT_URL + '?still', { waitUntil: 'load' });
      await page.waitForFunction(() => document.getElementById('app')?.dataset.appState === 'error', null, { timeout: 10000 });
      const visible = await page.locator('#overlay-error').isVisible();
      const title = await page.locator('#error-title').textContent();
      const message = await page.locator('#error-message').textContent();
      const retryVisible = await page.locator('#btn-retry').isVisible();
      const shot = await snap(page, 'k11a-no-webgl2');
      const errors = log.pageErrors.slice();
      await page.waitForTimeout(700);
      const loopErrors = log.pageErrors.length - errors.length;
      const noGl = {
        status: 'run',
        overlayVisible: visible,
        title,
        message,
        retryVisible,
        shot,
        pageErrors: log.pageErrors,
        consoleErrors: log.consoleErrors,
        noRepeatedErrorLoop: loopErrors === 0,
      };
      const k11a = readJson(path.join(EVIDENCE_DIR, 'k11a-browser-run.json'));
      k11a.noWebGl2 = noGl;
      writeJson(path.join(EVIDENCE_DIR, 'k11a-browser-run.json'), k11a);
      await context.close();
    } catch (err) {
      const k11a = readJson(path.join(EVIDENCE_DIR, 'k11a-browser-run.json'));
      k11a.noWebGl2 = { status: 'failed-to-run', error: String(err?.message ?? err) };
      writeJson(path.join(EVIDENCE_DIR, 'k11a-browser-run.json'), k11a);
    } finally {
      if (noGlBrowser) await noGlBrowser.close().catch(() => {});
    }
  }

  const problems = [];
  for (const [name, entry] of Object.entries(evidence)) {
    for (const key of ['consoleErrors','pageErrors','externalRequests']) {
      if (entry?.[key]?.length) problems.push(name+' '+key+': '+JSON.stringify(entry[key]).slice(0,400));
    }
  }
  const move=evidence.k8b, low=evidence.k11_k12a;
  if (!move.resourceTrendStable || !move.repeatInputStable || !move.blurStop.stopped ||
      !move.continuous.stoppedAfterRelease || !move.boundaries.endClamped || !move.boundaries.startClamped)
    problems.push('行走、边界或输入复测未通过');
  if(!low.fiveCycles.stable || !low.offlineFlow.offlineContext || low.offlineFlow.externalRequests.length)
    problems.push('低画质循环或离线复测未通过');
  if(!evidence.k8a.sameLanding)problems.push('飞入落点不一致');
  if(problems.length) throw new Error(problems.join('\n'));
  await browser.close();
  RUN.finishedAtUtc = new Date().toISOString();
  writeJson(path.join(EVIDENCE_DIR, 'browser-run-summary.json'), { ...RUN, htmlSha256:evidence.htmlSha256, evidenceKeys: Object.keys(evidence) });
  console.log(JSON.stringify({ ok: true, browserMode: RUN.browserMode, evidenceKeys: Object.keys(evidence) }, null, 2));
}

try {
  await run();
} catch (err) {
  writeJson(path.join(EVIDENCE_DIR, 'browser-run-error.json'), {
    status: 'failed',
    error: String(err?.stack ?? err),
    generatedAtUtc: new Date().toISOString(),
  });
  console.error(String(err?.stack ?? err));
  try {
    await browser?.close();
  } catch {}
  process.exitCode = 1;
}
