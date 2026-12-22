import { chromium } from 'playwright-core';
import assert from 'node:assert/strict';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir, writeFile, copyFile, readFile, rm } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { FLOWER_TARGETS, FLOWER_RECIPIENTS } from '../src/flower.js';
import {
  STREET_TO_COUNTER,
  COUNTER_TO_BENCH,
  COUNTER_TO_PLATFORM,
  BENCH_TO_PLATFORM,
  PLATFORM_TO_BENCH,
  FLOWER_START,
} from './flower-routes.mjs';

const outDir = resolve('test-results/flower');
const standaloneDir = resolve('.scratch/flower-standalone');
const standaloneFile = resolve(standaloneDir, 'Sakurazawa.html');
const results = {
  ok: false,
  model: 'deepseek-flash',
  startedAt: new Date().toISOString(),
  offline: true,
  standalone: standaloneFile,
  steps: [],
  screenshots: [],
  errors: [],
  network: [],
  device: {},
  realPhoneTested: false,
};
let browser = null;
let currentScope = 'setup';

const pause = (page, ms) => page.waitForTimeout(ms);
const info = (page) => page.evaluate(() => window.walkthrough.info());
const flowerOf = async (page) => (await info(page)).flower;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function step(name, fn) {
  const started = Date.now();
  const detail = await fn();
  results.steps.push({ name, ok: true, ms: Date.now() - started, detail });
  console.log('PASS', name, detail === undefined ? '' : JSON.stringify(detail));
  return detail;
}

async function shot(page, name) {
  const file = resolve(outDir, name + '.png');
  await page.waitForTimeout(90);
  await page.screenshot({ path: file });
  results.screenshots.push('test-results/flower/' + name + '.png');
}

async function openPage(options = {}, params = '') {
  const { scope = 'page', ...contextOptions } = options;
  currentScope = scope;
  const context = await browser.newContext({ offline: true, ...contextOptions });
  const page = await context.newPage();
  page.on('pageerror', (e) =>
    results.errors.push({ scope: currentScope, type: 'pageerror', message: e.message })
  );
  page.on('console', (m) => {
    if (m.type() === 'error')
      results.errors.push({ scope: currentScope, type: 'console', message: m.text() });
  });
  page.on('request', (rq) => {
    if (/^https?:/i.test(rq.url()))
      results.network.push({ scope: currentScope, url: rq.url() });
  });
  await page.goto(pathToFileURL(standaloneFile).href + '?test&' + params);
  await page.waitForSelector('body.ready', { timeout: 15000 });
  await page.waitForFunction(() => window.walkthrough, null, { timeout: 30000 });
  await page.waitForTimeout(650);
  return { context, page };
}

async function expectFlower(page, expected, message = '') {
  const s = await flowerOf(page);
  for (const [key, value] of Object.entries(expected)) {
    assert.deepEqual(s[key], value, (message ? message + ': ' : '') + key + ' ' + JSON.stringify(s));
  }
  return s;
}

async function pose(page, x, z, custom = {}) {
  await page.evaluate(
    ([x, z, custom]) => {
      const t = window.walkthrough.info().t;
      window.walkthrough.pose(1, t, { x, z, ...custom });
    },
    [x, z, custom]
  );
  await page.waitForTimeout(90);
}

const normAngle = (a) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};

async function pulseKey(page, key, ms) {
  await page.keyboard.down(key);
  await page.waitForTimeout(ms);
  await page.keyboard.up(key);
  await page.waitForTimeout(30);
}

async function navKeyboard(page, waypoints) {
  for (const [index, target] of waypoints.entries()) {
    let stuck = 0;
    let reached = false;
    for (let iter = 0; iter < 180; iter++) {
      const s = await info(page);
      const dx = target[0] - s.pos[0],
        dz = target[1] - s.pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        reached = true;
        break;
      }
      const err = normAngle(Math.atan2(-dx, -dz) - s.yaw);
      if (Math.abs(err) > 0.055) {
        const ms = Math.max(24, Math.min(160, (Math.abs(err) / 1.62) * 1000 * 0.55));
        await pulseKey(page, err > 0 ? 'ArrowLeft' : 'ArrowRight', ms);
        continue;
      }
      const ms = Math.max(30, Math.min(110, (dist / 2.45) * 1000 * 0.62));
      await page.keyboard.down('w');
      await page.waitForTimeout(ms);
      await page.keyboard.up('w');
      await page.waitForTimeout(30);
      const now = await info(page);
      const moved = Math.hypot(now.pos[0] - s.pos[0], now.pos[2] - s.pos[2]);
      if (moved < 0.012) {
        stuck++;
        if (stuck > 5)
          throw new Error(
            '键盘行走卡住：路段 ' + index + ' 目标 ' + target + ' 位置 ' + now.pos
          );
      } else stuck = 0;
    }
    assert.ok(reached, '键盘未到达路段 ' + index + ' ' + target.join(','));
  }
}

async function touchDrag(page, session, from, to, steps = 6) {
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: from.x, y: from.y, id: 2 }],
  });
  for (let i = 1; i <= steps; i++) {
    await session.send('Input.dispatchTouchEvent', {
      type: 'touchMove',
      touchPoints: [
        {
          x: from.x + ((to.x - from.x) * i) / steps,
          y: from.y + ((to.y - from.y) * i) / steps,
          id: 2,
        },
      ],
    });
    await page.waitForTimeout(16);
  }
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(40);
}

async function turnTouch(page, session, err) {
  for (let i = 0; i < 12; i++) {
    const dx = Math.max(-145, Math.min(145, -err / 0.0037));
    const start = { x: 230, y: 430 };
    await touchDrag(page, session, start, { x: start.x + dx, y: start.y }, 6);
    const s = await info(page);
    err = normAngle(err - (-dx * 0.0037));
    if (Math.abs(err) < 0.05) return;
  }
  throw new Error('触屏转向未收敛');
}

async function joyPulse(page, session, bounds, ms) {
  const cx = bounds.x + bounds.width / 2;
  const cy = bounds.y + bounds.height / 2;
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchStart',
    touchPoints: [{ x: cx, y: cy, id: 1 }],
  });
  await session.send('Input.dispatchTouchEvent', {
    type: 'touchMove',
    touchPoints: [{ x: cx, y: cy - 40, id: 1 }],
  });
  await page.waitForTimeout(ms);
  await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await page.waitForTimeout(40);
}

async function navTouch(page, session, bounds, waypoints) {
  for (const [index, target] of waypoints.entries()) {
    let stuck = 0;
    let reached = false;
    for (let iter = 0; iter < 180; iter++) {
      const s = await info(page);
      const dx = target[0] - s.pos[0],
        dz = target[1] - s.pos[2];
      const dist = Math.hypot(dx, dz);
      if (dist < 0.13) {
        reached = true;
        break;
      }
      const err = normAngle(Math.atan2(-dx, -dz) - s.yaw);
      if (Math.abs(err) > 0.055) {
        await turnTouch(page, session, err);
        continue;
      }
      const ms = Math.max(32, Math.min(110, (dist / 2.45) * 1000 * 0.62));
      await joyPulse(page, session, bounds, ms);
      const now = await info(page);
      const moved = Math.hypot(now.pos[0] - s.pos[0], now.pos[2] - s.pos[2]);
      if (moved < 0.012) {
        stuck++;
        if (stuck > 5)
          throw new Error(
            '触屏行走卡住：路段 ' + index + ' 目标 ' + target + ' 位置 ' + now.pos
          );
      } else stuck = 0;
    }
    assert.ok(reached, '触屏未到达路段 ' + index + ' ' + target.join(','));
  }
}

async function tap(page, selector) {
  const loc = page.locator(selector);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  await loc.tap();
  await page.waitForTimeout(90);
}

async function click(page, selector) {
  const loc = page.locator(selector);
  await loc.waitFor({ state: 'visible', timeout: 5000 });
  await loc.click();
  await page.waitForTimeout(90);
}

async function visible(page, selector) {
  return page.locator(selector).isVisible();
}

async function activeId(page) {
  return page.evaluate(() => document.activeElement?.id || '');
}

async function narrowLayout(page, checkAction = false) {
  const layout = await page.evaluate(() => {
    const out = {};
    for (const id of ['quest', 'places', 'joy', 'actions', 'act']) {
      const node = document.getElementById(id);
      const r = node.getBoundingClientRect();
      out[id] = {
        x: r.x,
        y: r.y,
        w: r.width,
        h: r.height,
        shown: !node.hidden && getComputedStyle(node).display !== 'none',
      };
    }
    return out;
  });
  for (const id of ['quest', 'places', 'joy', 'actions']) {
    const r = layout[id];
    assert.ok(r.x >= -1 && r.x + r.w <= 391, id + ' 超出窄屏横向范围 ' + JSON.stringify(r));
    assert.ok(r.y >= -1 && r.y + r.h <= 845, id + ' 超出窄屏纵向范围 ' + JSON.stringify(r));
  }
  if (checkAction) {
    const a = layout.act;
    assert.ok(a.shown, '交付按钮应可见');
    assert.ok(a.x >= -1 && a.x + a.w <= 391 && a.y >= -1 && a.y + a.h <= 845, '交付按钮超出窄屏');
    for (const id of ['places', 'joy']) {
      const b = layout[id];
      const overlap =
        a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
      assert.ok(!overlap, '交付按钮与 ' + id + ' 重叠 ' + JSON.stringify({ a, b }));
    }
  }
  return layout;
}

async function deviceInfo(page) {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    let gpu = null;
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      gpu = {
        version: gl.getParameter(gl.VERSION),
        vendor: ext ? gl.getParameter(ext.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
        renderer: ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      };
    }
    return {
      width: innerWidth,
      height: innerHeight,
      dpr: devicePixelRatio,
      coarse: matchMedia('(pointer: coarse)').matches,
      gpu,
    };
  });
}

try {
  await mkdir(outDir, { recursive: true });
  await rm(standaloneDir, { recursive: true, force: true });
  await mkdir(standaloneDir, { recursive: true });
  const built = await readFile(resolve('dist/Sakurazawa.html'));
  await copyFile(resolve('dist/Sakurazawa.html'), standaloneFile);
  const copied = await readFile(standaloneFile);
  const sha256 = createHash('sha256').update(copied).digest('hex');
  assert.equal(sha256, createHash('sha256').update(built).digest('hex'));
  results.artifact = {
    path: 'dist/Sakurazawa.html',
    bytes: built.length,
    sha256,
    standaloneCopy: standaloneFile,
  };

  browser = await chromium.launch({
    channel: process.env.CHANNEL || 'chrome',
    args: ['--enable-webgl', '--ignore-gpu-blocklist', '--disable-breakpad', '--no-first-run'],
  });
  results.browser = browser.version();

  // 1. 桌面键鼠两轮：先长椅后站台，全程实际输入。
  await step('desktop-keyboard-two-rounds', async () => {
    const { context, page } = await openPage({ scope: 'desktop', viewport: { width: 1280, height: 800 } });
    try {
      results.device.desktop = await deviceInfo(page);
      await expectFlower(page, {
        stage: 'idle',
        recipient: null,
        bouquets: 0,
        dialog: null,
        action: null,
      });
      assert.ok((await page.locator('#q-title').textContent()).includes('原田花店'));
      await shot(page, 'desktop-r1-guide');
      await navKeyboard(page, STREET_TO_COUNTER);
      await expectFlower(page, { stage: 'idle', zone: 'counter', action: '取花' });
      await shot(page, 'desktop-r1-counter-before-pick');
      await page.keyboard.press('e');
      await pause(page, 120);
      await expectFlower(page, {
        stage: 'held',
        recipient: null,
        bouquets: 1,
        dialog: 'pick',
      });
      assert.ok(await visible(page, '#pickPanel'));
      assert.equal(await activeId(page), 'choose-bench');
      await shot(page, 'desktop-r1-pick-panel');
      await page.keyboard.press('Escape');
      await pause(page, 120);
      await expectFlower(page, { stage: 'held', recipient: null, dialog: null, bouquets: 1 });
      assert.ok(await visible(page, '#q-choose'));
      await click(page, '#q-choose');
      assert.ok(await visible(page, '#pickPanel'));
      assert.equal(await activeId(page), 'choose-bench');
      await page.keyboard.press('Enter');
      await pause(page, 120);
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null, bouquets: 1 });
      assert.ok((await page.locator('#q-title').textContent()).includes('站前长椅'));
      await shot(page, 'desktop-r1-bench-selected');
      await navKeyboard(page, COUNTER_TO_PLATFORM);
      await expectFlower(page, { stage: 'held', recipient: 'bench', zone: 'platform', action: null });
      assert.ok(await visible(page, '#q-warn'));
      assert.ok((await page.locator('#q-warn').textContent()).includes('站前长椅'));
      await shot(page, 'desktop-r1-wrong-platform');
      await page.keyboard.press('e');
      await pause(page, 120);
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null, bouquets: 1 });
      assert.ok(!(await visible(page, '#letterPanel')));
      await navKeyboard(page, PLATFORM_TO_BENCH);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        zone: 'bench',
        action: '把花交给站前长椅上的乘客',
      });
      await shot(page, 'desktop-r1-bench-before-deliver');
      await page.keyboard.press('e');
      await pause(page, 150);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'bench',
        bouquets: 0,
        letter: 'bench',
        dialog: 'letter',
      });
      assert.ok(await visible(page, '#letterPanel'));
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.bench.letter
      );
      await shot(page, 'desktop-r1-letter-bench');
      await page.keyboard.press('e');
      await pause(page, 120);
      await expectFlower(page, { stage: 'delivered', dialog: 'letter', letter: 'bench' });
      await click(page, '#letter-close');
      await expectFlower(page, { dialog: null, stage: 'delivered', letter: 'bench' });
      assert.ok(await visible(page, '#q-read'));
      await click(page, '#q-read');
      assert.ok(await visible(page, '#letterPanel'));
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.bench.letter
      );
      await page.keyboard.press('Escape');
      await pause(page, 120);
      await expectFlower(page, { dialog: null, stage: 'delivered' });
      // 设置与列车时段在重开前后保留。
      await page.keyboard.press('b');
      await page.keyboard.press('b');
      await click(page, '[aria-label="操作与设置"]');
      await click(page, '#quality');
      const lowBefore = (await info(page)).low;
      assert.equal(lowBefore, true);
      await click(page, '[aria-label="环境音"]');
      assert.equal(
        await page.locator('[aria-label="环境音"]').getAttribute('aria-pressed'),
        'true'
      );
      await page.keyboard.press('Space');
      await pause(page, 120);
      const frozen = await info(page);
      assert.equal(frozen.paused, true);
      await pause(page, 260);
      assert.ok(Math.abs((await info(page)).t - frozen.t) < 0.01);
      await click(page, '#q-read');
      await pause(page, 360);
      await click(page, '#letter-replay');
      assert.ok(await visible(page, '#confirmPanel'));
      assert.ok(await visible(page, '#letterPanel'));
      await shot(page, 'desktop-r1-replay-confirm');
      await pause(page, 360);
      await click(page, '#confirm-cancel');
      assert.ok(!(await visible(page, '#confirmPanel')));
      assert.ok(await visible(page, '#letterPanel'));
      await expectFlower(page, { stage: 'delivered', recipient: 'bench', dialog: 'letter' });
      await pause(page, 360);
      await click(page, '#letter-replay');
      await pause(page, 360);
      await click(page, '#confirm-ok');
      await pause(page, 160);
      await expectFlower(page, {
        stage: 'idle',
        recipient: null,
        bouquets: 0,
        letter: null,
        dialog: null,
      });
      assert.ok(!(await visible(page, '#letterPanel')));
      assert.ok(!(await visible(page, '#pickPanel')));
      assert.ok(!(await visible(page, '#q-read')));
      assert.ok((await page.locator('#q-title').textContent()).includes('原田花店'));
      const after = await info(page);
      assert.ok(Math.hypot(after.pos[0] - FLOWER_START[0], after.pos[2] - FLOWER_START[1]) < 0.3);
      assert.equal(after.view, 0);
      assert.equal(after.low, true);
      assert.equal(after.paused, true);
      assert.ok(Math.abs(after.t - frozen.t) < 0.01);
      assert.equal(
        await page.locator('[aria-label="环境音"]').getAttribute('aria-pressed'),
        'true'
      );
      await shot(page, 'desktop-r1-after-replay');
      await page.keyboard.press('Space');
      await pause(page, 120);
      assert.equal((await info(page)).paused, false);
      // 第二轮：站台。
      await navKeyboard(page, STREET_TO_COUNTER);
      await expectFlower(page, { stage: 'idle', zone: 'counter', action: '取花' });
      await page.keyboard.press('e');
      await pause(page, 140);
      assert.ok(await visible(page, '#pickPanel'));
      assert.equal(await activeId(page), 'choose-bench');
      await page.keyboard.press('Tab');
      assert.equal(await activeId(page), 'choose-platform');
      await page.keyboard.press('Enter');
      await pause(page, 120);
      await expectFlower(page, { stage: 'held', recipient: 'platform', dialog: null });
      assert.ok((await page.locator('#q-title').textContent()).includes('站台的旅人'));
      await navKeyboard(page, COUNTER_TO_BENCH);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        zone: 'bench',
        action: null,
      });
      assert.ok((await page.locator('#q-warn').textContent()).includes('站台'));
      await shot(page, 'desktop-r2-wrong-bench');
      await page.keyboard.press('e');
      await pause(page, 100);
      await expectFlower(page, { stage: 'held', recipient: 'platform', dialog: null });
      await navKeyboard(page, BENCH_TO_PLATFORM);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        zone: 'platform',
        action: '把花交给站台的旅人',
      });
      await shot(page, 'desktop-r2-platform-before-deliver');
      await page.keyboard.press('e');
      await pause(page, 150);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'platform',
        letter: 'platform',
        dialog: 'letter',
      });
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.platform.letter
      );
      assert.notEqual(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.bench.letter
      );
      await shot(page, 'desktop-r2-letter-platform');
      await page.keyboard.press('e');
      await pause(page, 120);
      await expectFlower(page, { dialog: 'letter', stage: 'delivered', letter: 'platform' });
      await click(page, '#letter-close');
      await click(page, '#q-read');
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.platform.letter
      );
      await page.keyboard.press('Escape');
      return { letters: ['bench', 'platform'], rounds: 2 };
    } finally {
      await context.close();
    }
  });

  // 2. 触屏模拟两轮：先站台后长椅，全程实际触摸输入。
  await step('touch-simulator-two-rounds', async () => {
    const { context, page } = await openPage({
      scope: 'mobile',
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    try {
      results.device.mobile = await deviceInfo(page);
      const session = await context.newCDPSession(page);
      const bounds = await page.locator('#joy').boundingBox();
      assert.ok(bounds && bounds.width > 0, '摇杆不可见');
      assert.equal((await info(page)).low, true);
      await expectFlower(page, { stage: 'idle', recipient: null, action: null });
      await narrowLayout(page);
      await shot(page, 'mobile-r1-guide');
      await navTouch(page, session, bounds, STREET_TO_COUNTER);
      await expectFlower(page, { stage: 'idle', zone: 'counter', action: '取花' });
      await narrowLayout(page, true);
      await shot(page, 'mobile-r1-counter-before-pick');
      await tap(page, '#act');
      await expectFlower(page, { stage: 'held', recipient: null, dialog: 'pick', bouquets: 1 });
      assert.ok(await visible(page, '#pickPanel'));
      await shot(page, 'mobile-r1-pick-panel');
      await pause(page, 360);
      await tap(page, '#pick-close');
      await expectFlower(page, { stage: 'held', recipient: null, dialog: null, bouquets: 1 });
      assert.ok(await visible(page, '#q-choose'));
      await tap(page, '#q-choose');
      await pause(page, 360);
      await tap(page, '#choose-platform');
      await expectFlower(page, { stage: 'held', recipient: 'platform', dialog: null });
      assert.equal(await activeId(page), 'view');
      await navTouch(page, session, bounds, COUNTER_TO_BENCH);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        zone: 'bench',
        action: null,
      });
      assert.ok((await page.locator('#q-warn').textContent()).includes('站台'));
      await shot(page, 'mobile-r1-wrong-bench');
      await navTouch(page, session, bounds, BENCH_TO_PLATFORM);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        zone: 'platform',
        action: '把花交给站台的旅人',
      });
      await narrowLayout(page, true);
      await shot(page, 'mobile-r1-platform-before-deliver');
      await tap(page, '#act');
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'platform',
        letter: 'platform',
        dialog: 'letter',
        bouquets: 0,
      });
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.platform.letter
      );
      await shot(page, 'mobile-r1-letter-platform');
      await pause(page, 360);
      await tap(page, '#letter-close');
      await tap(page, '#q-read');
      await pause(page, 360);
      assert.ok(await visible(page, '#letterPanel'));
      await tap(page, '#letter-replay');
      assert.ok(await visible(page, '#confirmPanel'));
      await shot(page, 'mobile-r1-replay-confirm');
      await pause(page, 360);
      await tap(page, '#confirm-cancel');
      assert.ok(!(await visible(page, '#confirmPanel')));
      assert.ok(await visible(page, '#letterPanel'));
      await expectFlower(page, { stage: 'delivered', recipient: 'platform', dialog: 'letter' });
      await pause(page, 360);
      await tap(page, '#letter-replay');
      await pause(page, 360);
      await tap(page, '#confirm-ok');
      await pause(page, 150);
      await expectFlower(page, {
        stage: 'idle',
        recipient: null,
        letter: null,
        dialog: null,
        bouquets: 0,
      });
      const reset = await info(page);
      assert.ok(Math.hypot(reset.pos[0] - FLOWER_START[0], reset.pos[2] - FLOWER_START[1]) < 0.3);
      assert.equal(reset.view, 0);
      assert.equal(reset.low, true);
      assert.ok(!(await visible(page, '#letterPanel')));
      await shot(page, 'mobile-r1-after-replay');
      // 第二轮：长椅。
      await navTouch(page, session, bounds, STREET_TO_COUNTER);
      await expectFlower(page, { stage: 'idle', zone: 'counter', action: '取花' });
      await tap(page, '#act');
      await pause(page, 360);
      await tap(page, '#choose-bench');
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await navTouch(page, session, bounds, COUNTER_TO_PLATFORM);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        zone: 'platform',
        action: null,
      });
      assert.ok((await page.locator('#q-warn').textContent()).includes('长椅'));
      await shot(page, 'mobile-r2-wrong-platform');
      await navTouch(page, session, bounds, PLATFORM_TO_BENCH);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        zone: 'bench',
        action: '把花交给站前长椅上的乘客',
      });
      await narrowLayout(page, true);
      await shot(page, 'mobile-r2-bench-before-deliver');
      await tap(page, '#act');
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'bench',
        letter: 'bench',
        dialog: 'letter',
      });
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.bench.letter
      );
      assert.notEqual(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.platform.letter
      );
      await shot(page, 'mobile-r2-letter-bench');
      await pause(page, 360);
      await tap(page, '#letter-close');
      return { letters: ['platform', 'bench'], rounds: 2 };
    } finally {
      await context.close();
    }
  });

  // 3. 隔窗、先到站、导览、跳转、隐藏界面、刷新。
  await step('rejections-tour-and-hidden', async () => {
    const { context, page } = await openPage({ scope: 'edge-rejections', viewport: { width: 1280, height: 800 } });
    try {
      await expectFlower(page, { stage: 'idle', recipient: null, action: null });
      await page.keyboard.press('2');
      await pause(page, 100);
      assert.equal((await info(page)).view, 1);
      await expectFlower(page, { stage: 'idle', action: null });
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'idle', dialog: null });
      await pose(page, 4.4, 25.8, { yaw: -1.57, pitch: 0 });
      await expectFlower(page, { stage: 'idle', zone: null, action: null });
      assert.ok(!(await visible(page, '#act')));
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'idle', dialog: null });
      await page.evaluate(() => document.getElementById('act').click());
      await expectFlower(page, { stage: 'idle', dialog: null });
      await shot(page, 'edge-window-outside');
      await pose(page, FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z);
      await expectFlower(page, { stage: 'idle', zone: 'bench', action: null });
      await page.keyboard.press('e');
      await pause(page, 80);
      assert.ok((await page.locator('#toast').textContent()).includes('原田花店'));
      await expectFlower(page, { stage: 'idle', dialog: null });
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await expectFlower(page, { stage: 'idle', zone: 'counter', action: '取花' });
      await page.keyboard.press('g');
      await pause(page, 260);
      assert.ok((await info(page)).tour > 0);
      await expectFlower(page, { tour: true, stage: 'idle', action: null });
      assert.ok(!(await visible(page, '#act')));
      await page.keyboard.press('e');
      await page.evaluate(() => document.getElementById('act').click());
      await expectFlower(page, { stage: 'idle', dialog: null });
      await shot(page, 'edge-tour-hidden-quest');
      await page.keyboard.press('ArrowLeft');
      await pause(page, 120);
      assert.equal((await info(page)).tour, -1);
      await page.keyboard.press('b');
      await page.keyboard.press('b');
      await page.keyboard.press('h');
      await pause(page, 100);
      assert.ok(await page.locator('body').evaluate((n) => n.classList.contains('off')));
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await expectFlower(page, { stage: 'idle', action: null, hidden: true });
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'idle', dialog: null });
      await page.keyboard.press('h');
      await pause(page, 120);
      await expectFlower(page, { action: '取花', hidden: false });
      await page.keyboard.press('t');
      await pause(page, 120);
      assert.equal((await info(page)).view, 4);
      await expectFlower(page, { stage: 'idle' });
      await page.keyboard.press('r');
      await pause(page, 120);
      assert.equal((await info(page)).view, 0);
      await expectFlower(page, { stage: 'idle' });
      await page.keyboard.down('w');
      await pause(page, 180);
      const beforeBlur = await info(page);
      await page.evaluate(() => window.dispatchEvent(new Event('blur')));
      await pause(page, 220);
      const afterBlur = await info(page);
      assert.ok(
        Math.hypot(afterBlur.pos[0] - beforeBlur.pos[0], afterBlur.pos[2] - beforeBlur.pos[2]) <
          0.02,
        '失焦后仍在移动'
      );
      await page.keyboard.up('w');
      await page.keyboard.down('w');
      await pause(page, 180);
      const beforeVis = await info(page);
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await pause(page, 220);
      const afterVis = await info(page);
      assert.ok(
        Math.hypot(afterVis.pos[0] - beforeVis.pos[0], afterVis.pos[2] - beforeVis.pos[2]) < 0.02,
        '可见性变化后仍在移动'
      );
      await page.keyboard.up('w');
      await page.reload();
      await page.waitForSelector('body.ready', { timeout: 15000 });
      await page.waitForFunction(() => window.walkthrough, null, { timeout: 30000 });
      await pause(page, 300);
      await expectFlower(page, {
        stage: 'idle',
        recipient: null,
        bouquets: 0,
        letter: null,
        dialog: null,
      });
      return { window: true, earlyStation: true, tour: true, hidden: true, refresh: true };
    } finally {
      await context.close();
    }
  });

  // 4. 重复键、双击、离开范围、认错人、遮挡与已交付后重复操作。
  await step('repeat-double-and-wrong-person', async () => {
    const { context, page } = await openPage({ scope: 'edge-repeat', viewport: { width: 1280, height: 800 } });
    try {
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      assert.ok(await visible(page, '#act'));
      const box = await page.locator('#act').boundingBox();
      assert.ok(box);
      await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
      await pause(page, 520);
      await expectFlower(page, {
        stage: 'held',
        recipient: null,
        bouquets: 1,
        dialog: 'pick',
      });
      await page.evaluate(() =>
        window.dispatchEvent(
          new KeyboardEvent('keydown', { code: 'KeyE', key: 'e', repeat: true, bubbles: true })
        )
      );
      await page.keyboard.down('e');
      await pause(page, 420);
      await page.keyboard.up('e');
      await expectFlower(page, { stage: 'held', recipient: null, dialog: 'pick', bouquets: 1 });
      await shot(page, 'edge-double-pick');
      await click(page, '#pick-close');
      await expectFlower(page, { stage: 'held', recipient: null, dialog: null, bouquets: 1 });
      await click(page, '#q-choose');
      await pause(page, 360);
      await click(page, '#choose-bench');
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await pose(page, 0.18, 25.8);
      await expectFlower(page, { stage: 'held', recipient: 'bench', action: null });
      await page.evaluate(() => document.getElementById('act').click());
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'held', recipient: 'bench', bouquets: 1, dialog: null });
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await expectFlower(page, { stage: 'held', recipient: 'bench', action: null });
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'held', recipient: 'bench', bouquets: 1, dialog: null });
      await pose(page, FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z, { yaw: -1.7 });
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        zone: 'platform',
        action: null,
      });
      assert.ok((await page.locator('#q-warn').textContent()).includes('站前长椅'));
      await shot(page, 'edge-wrong-platform');
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await pose(page, -15.74, 19.45);
      await expectFlower(page, { stage: 'held', zone: null, action: null });
      await page.keyboard.press('e');
      await page.evaluate(() => document.getElementById('act').click());
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await pose(page, -17.732, 4.7);
      await expectFlower(page, { stage: 'held', zone: null, action: null });
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await pose(page, FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z, { yaw: 2.9 });
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        zone: 'bench',
        action: '把花交给站前长椅上的乘客',
      });
      const deliverBox = await page.locator('#act').boundingBox();
      assert.ok(deliverBox);
      await page.mouse.dblclick(deliverBox.x + deliverBox.width / 2, deliverBox.y + deliverBox.height / 2);
      await pause(page, 520);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'bench',
        letter: 'bench',
        dialog: 'letter',
        bouquets: 0,
      });
      assert.ok(await visible(page, '#letterPanel'));
      await shot(page, 'edge-double-deliver-letter');
      await page.keyboard.press('e');
      await expectFlower(page, { dialog: 'letter', letter: 'bench', stage: 'delivered' });
      await click(page, '#letter-close');
      await pose(page, FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z, { yaw: -1.7 });
      await page.keyboard.press('e');
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'bench',
        letter: 'bench',
        dialog: null,
      });
      await shot(page, 'edge-after-delivered-platform');
      await pose(page, FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z, { yaw: 2.9 });
      await page.keyboard.press('e');
      await expectFlower(page, { stage: 'delivered', letter: 'bench', dialog: null });
      await click(page, '#q-read');
      await pause(page, 360);
      assert.equal(
        await page.locator('#letterBody').textContent(),
        FLOWER_RECIPIENTS.bench.letter
      );
      await click(page, '#letter-close');
      return { doublePick: true, longPress: true, wrongPerson: true, doubleDeliver: true };
    } finally {
      await context.close();
    }
  });

  // 5. 导览中不可交付、跳转保进度、暂停中交付。
  await step('tour-held-jump-and-paused-deliver', async () => {
    const { context, page } = await openPage({ scope: 'edge-tour-held', viewport: { width: 1280, height: 800 } });
    try {
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await page.keyboard.press('e');
      await pause(page, 120);
      await pause(page, 360);
      await click(page, '#choose-platform');
      await expectFlower(page, { stage: 'held', recipient: 'platform', dialog: null });
      await pose(page, FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z, { yaw: -1.7 });
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        action: '把花交给站台的旅人',
      });
      await page.keyboard.press('g');
      await pause(page, 260);
      assert.ok((await info(page)).tour > 0);
      await expectFlower(page, { tour: true, action: null, stage: 'held', recipient: 'platform' });
      assert.ok(!(await visible(page, '#act')));
      await page.keyboard.press('e');
      await page.evaluate(() => document.getElementById('act').click());
      await expectFlower(page, {
        stage: 'held',
        recipient: 'platform',
        dialog: null,
        bouquets: 1,
      });
      await shot(page, 'edge-tour-held');
      await page.keyboard.press('ArrowLeft');
      await pause(page, 140);
      assert.equal((await info(page)).tour, -1);
      await expectFlower(page, { stage: 'held', recipient: 'platform' });
      await page.keyboard.press('2');
      await pause(page, 80);
      await expectFlower(page, { stage: 'held', recipient: 'platform' });
      await page.keyboard.press('t');
      await pause(page, 100);
      assert.equal((await info(page)).view, 4);
      await expectFlower(page, { stage: 'held', recipient: 'platform' });
      await page.keyboard.press('r');
      await pause(page, 100);
      assert.equal((await info(page)).view, 0);
      await expectFlower(page, { stage: 'held', recipient: 'platform' });
      await pose(page, FLOWER_TARGETS.platform.x, FLOWER_TARGETS.platform.z, { yaw: -1.7 });
      await page.keyboard.press('Space');
      await pause(page, 120);
      const paused = await info(page);
      assert.equal(paused.paused, true);
      await pause(page, 260);
      assert.ok(Math.abs((await info(page)).t - paused.t) < 0.01);
      await page.keyboard.press('e');
      await pause(page, 140);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'platform',
        letter: 'platform',
        dialog: 'letter',
      });
      assert.ok(await visible(page, '#letterPanel'));
      await shot(page, 'edge-paused-deliver');
      await click(page, '#letter-close');
      await page.keyboard.press('t');
      await pause(page, 100);
      assert.equal((await info(page)).view, 4);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'platform',
        letter: 'platform',
        dialog: null,
      });
      return { tour: true, jump: true, replayTrain: true, pausedDeliver: true };
    } finally {
      await context.close();
    }
  });

  // 6. 等待超过完整 42 秒列车周期后再交付。
  await step('cross-train-cycle-deliver', async () => {
    const { context, page } = await openPage({ scope: 'edge-cycle', viewport: { width: 1280, height: 800 } });
    try {
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await page.keyboard.press('e');
      await pause(page, 120);
      await pause(page, 360);
      await click(page, '#choose-bench');
      await expectFlower(page, { stage: 'held', recipient: 'bench', dialog: null });
      await pose(page, FLOWER_TARGETS.bench.x, FLOWER_TARGETS.bench.z, { yaw: 2.9 });
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        action: '把花交给站前长椅上的乘客',
      });
      const t0 = (await info(page)).t;
      await page.waitForFunction(
        (start) => window.walkthrough.info().t - start > 42,
        t0,
        { timeout: 70000, polling: 500 }
      );
      const waited = await info(page);
      assert.ok(waited.t - t0 > 42);
      await expectFlower(page, {
        stage: 'held',
        recipient: 'bench',
        action: '把花交给站前长椅上的乘客',
        dialog: null,
      });
      await page.keyboard.press('e');
      await pause(page, 160);
      await expectFlower(page, {
        stage: 'delivered',
        recipient: 'bench',
        letter: 'bench',
        dialog: 'letter',
      });
      assert.ok(await visible(page, '#letterPanel'));
      await shot(page, 'edge-after-train-cycle');
      return { elapsedGameSeconds: Number((waited.t - t0).toFixed(2)) };
    } finally {
      await context.close();
    }
  });

  // 7. 触屏双指同时移动与环视、触摸取消、面板独占焦点。
  await step('touch-multitouch-cancel-and-focus', async () => {
    const { context, page } = await openPage({
      scope: 'mobile-controls',
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    try {
      const session = await context.newCDPSession(page);
      const bounds = await page.locator('#joy').boundingBox();
      assert.ok(bounds);
      const cx = bounds.x + bounds.width / 2;
      const cy = bounds.y + bounds.height / 2;
      const aim = { x: 230, y: 430 };
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: cx, y: cy, id: 1 }],
      });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [
          { x: cx, y: cy, id: 1 },
          { x: aim.x, y: aim.y, id: 2 },
        ],
      });
      for (let j = 1; j <= 6; j++) {
        await session.send('Input.dispatchTouchEvent', {
          type: 'touchMove',
          touchPoints: [
            { x: cx, y: cy - j * 7, id: 1 },
            { x: aim.x + j * 15, y: aim.y, id: 2 },
          ],
        });
        await pause(page, 16);
      }
      await pause(page, 360);
      await session.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
      await pause(page, 80);
      const moved = await info(page);
      assert.ok(moved.pos[2] < 31.9, '双指移动未前进 ' + moved.pos);
      assert.ok(moved.yaw < -0.08, '双指环视未转向 ' + moved.yaw);
      await pause(page, 240);
      const stopped = await info(page);
      assert.ok(
        Math.hypot(stopped.pos[0] - moved.pos[0], stopped.pos[2] - moved.pos[2]) < 0.02,
        '松开双指后仍在移动'
      );
      // 触摸取消后停止移动并复位摇杆。
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchStart',
        touchPoints: [{ x: cx, y: cy, id: 1 }],
      });
      await session.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: [{ x: cx, y: cy - 40, id: 1 }],
      });
      await pause(page, 180);
      await session.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
      await pause(page, 80);
      const cancelled = await info(page);
      await pause(page, 240);
      const afterCancel = await info(page);
      assert.ok(
        Math.hypot(
          afterCancel.pos[0] - cancelled.pos[0],
          afterCancel.pos[2] - cancelled.pos[2]
        ) < 0.02,
        '触摸取消后仍在移动'
      );
      assert.equal(
        await page.locator('#joy i').evaluate((n) => n.style.transform),
        ''
      );
      // 面板打开时不带动镜头，关闭后焦点回到画布。
      await pose(page, FLOWER_TARGETS.counter.x, FLOWER_TARGETS.counter.z, { yaw: -1.45 });
      await tap(page, '#act');
      assert.ok(await visible(page, '#pickPanel'));
      const beforeModal = await info(page);
      await page.keyboard.down('ArrowLeft');
      await page.waitForTimeout(180);
      await page.keyboard.up('ArrowLeft');
      await page.keyboard.down('w');
      await page.waitForTimeout(180);
      await page.keyboard.up('w');
      const duringModal = await info(page);
      assert.ok(Math.abs(duringModal.yaw - beforeModal.yaw) < 0.01, '面板打开时镜头转动');
      assert.ok(
        Math.hypot(
          duringModal.pos[0] - beforeModal.pos[0],
          duringModal.pos[2] - beforeModal.pos[2]
        ) < 0.01,
        '面板打开时角色移动'
      );
      await pause(page, 360);
      await tap(page, '#pick-close');
      await pause(page, 120);
      assert.equal(await activeId(page), 'view');
      const afterModal = await info(page);
      await touchDrag(page, session, { x: 230, y: 430 }, { x: 320, y: 430 }, 4);
      const looked = await info(page);
      assert.ok(looked.yaw < afterModal.yaw - 0.05, '关闭面板后无法环视');
      return { simultaneous: true, touchCancel: true, focusTrap: true };
    } finally {
      await context.close();
    }
  });

  assert.deepEqual(results.errors, []);
  assert.deepEqual(results.network, []);
  results.ok = true;
  console.log('flower browser verification OK');
} catch (err) {
  results.error = err?.stack || String(err);
  results.ok = false;
  console.error('flower verification failed:', results.error);
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  results.finishedAt = new Date().toISOString();
  try {
    await mkdir(outDir, { recursive: true });
    await writeFile(resolve(outDir, 'results.json'), JSON.stringify(results, null, 2));
    if (!results.ok) await writeFile(resolve(outDir, 'failure.json'), JSON.stringify(results, null, 2));
  } catch (e) {
    console.error('写入结果失败', e);
  }
}
