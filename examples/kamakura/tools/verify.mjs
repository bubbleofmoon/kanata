import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { route, length, distances } from '../src/geo.js';
import { frame, duration } from '../src/tour.js';

const url = pathToFileURL(resolve('dist/Kanata-Kamakura.html')).href;
const errors = [],
  network = [],
  checks = [];
const b = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const check = (txt) => {
  checks.push(txt);
  console.log('OK', txt);
};
const near = (v, w, tol = 0.0001) => assert.ok(Math.abs(v - w) < tol, v + ' differs from ' + w);
const state = (p) =>
  p.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => resolve(window.demo.info()))));
async function load(options = {}, query = '') {
  const p = await b.newPage({ offline: true, ...options });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) network.push(r.url());
  });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await p.goto(url + '?test&' + query);
  await p.waitForSelector('body.ready');
  await p.waitForTimeout(555);
  return p;
}
function validatePose(info) {
  const p = route(info.m);
  near(info.eye[0], p.x);
  near(info.eye[1], p.y + 1.64);
  near(info.eye[2], p.z);
}
function same(a, d) {
  for (const k of ['m', 'time', 'bearing', 'pitch', 'zoom', 'flight']) near(a[k], d[k]);
  assert.deepEqual(a.eye, d.eye);
}
async function press(p, k) {
  await p.keyboard.press(k);
  await p.waitForTimeout(134);
  return state(p);
}
async function waitMode(p, mode) {
  await p.waitForFunction((m) => window.demo.info().mode === m, mode, { timeout: 10000 });
}
async function drag(p, ax, ay, bx, by) {
  await p.mouse.move(ax, ay);
  await p.mouse.down();
  await p.mouse.move(bx, by, { steps: 6 });
  await p.mouse.up();
  await p.waitForTimeout(131);
}
try {
  await mkdir('test-results', { recursive: true });
  const p = await load({ viewport: { width: 1440, height: 900 } });
  const start = await state(p);
  validatePose(start);
  near(start.m, 58);
  near(start.bearing, 175);
  near(start.pitch, -0.09);
  check('58-m opening view at original eye height and direction');
  const a = await press(p, 'Space');
  assert.ok(a.paused);
  const spring = await press(p, 'j');
  assert.ok(spring.spring);
  same(a, spring);
  const white = await press(p, 'b');
  assert.ok(white.white);
  same(a, white);
  const springAgain = await press(p, 'b');
  same(a, springAgain);
  const original = await press(p, 'j');
  same(a, original);
  check('Locked camera and simulation time across seasons and white model');
  for (let i = 0; i < 5; i++) {
    const s = await press(p, String(i + 1));
    near(s.m, distances[i]);
    validatePose(s);
  }
  await p.keyboard.down('w');
  await p.waitForTimeout(377);
  await p.keyboard.up('w');
  near((await state(p)).m, length);
  await press(p, '1');
  await p.keyboard.down('s');
  await p.waitForTimeout(258);
  await p.keyboard.up('s');
  near((await state(p)).m, 0);
  await p.keyboard.down('w');
  await p.waitForTimeout(508);
  await p.keyboard.up('w');
  const s = await state(p);
  assert.ok(s.m > 1);
  validatePose(s);
  await p.waitForTimeout(235);
  near((await state(p)).m, s.m);
  check('Five original nodes, both bounds, keyboard motion and release');
  await drag(p, 493, 341, 858, 479);
  assert.ok(Math.abs((await state(p)).bearing - 175) > 65);
  const north = await press(p, 'r');
  near(north.bearing, 175);
  near(north.pitch, -0.09);
  await p.mouse.wheel(0, -167);
  await p.waitForTimeout(127);
  assert.ok((await state(p)).zoom > 1);
  await p.locator('#bearing').click();
  near((await state(p)).zoom, 1);
  check('Drag, zoom and reset');
  await p.locator('#mapButton').click();
  const map = await p.locator('#routeMap').boundingBox();
  await drag(
    p,
    map.x + map.width * 0.5,
    map.y + map.height * 0.213,
    map.x + map.width * 0.49,
    map.y + map.height * 0.461
  );
  const at = await state(p);
  assert.ok(at.m > 56 && at.m < 70);
  validatePose(at);
  await p.locator('#stops button').nth(3).click();
  near((await state(p)).m, distances[3]);
  await p.locator('#backPoint').click();
  near((await state(p)).m, distances[2]);
  await p.locator('#nextPoint').click();
  near((await state(p)).m, distances[3]);
  const range = await p.locator('#seek').boundingBox();
  await p.mouse.click(range.x + range.width * 0.5, range.y + range.height * 0.5);
  const atRange = await state(p);
  near(atRange.m, length * 0.5, 1.2);
  validatePose(atRange);
  check('Map drag, stops, previous/next and continuous distance slider');
  await press(p, 't');
  const replay = await state(p);
  assert.ok(replay.time > 5 && replay.time < 7 && replay.m > 80 && !replay.paused);
  await press(p, 'g');
  await p.waitForTimeout(372);
  assert.ok((await state(p)).tour > 0.1);
  await press(p, 'ArrowLeft');
  assert.ok((await state(p)).tour < 0);
  await p.locator('#sound').click();
  assert.equal(await p.locator('#sound').getAttribute('aria-pressed'), 'true');
  await p.locator('#sound').click();
  await p.locator('#help').click();
  await p.locator('#quality').click();
  assert.ok((await state(p)).low);
  check('Replay, tour takeover, audio and quality');
  await press(p, 'Escape');
  await waitMode(p, 'earth');
  await p.waitForTimeout(463);
  assert.ok(await p.locator('#pin').isVisible());
  await drag(p, 784, 332, 556, 381);
  await p.locator('#locate').click();
  await p.locator('#zoomIn').click();
  await p.locator('#enter').click();
  await waitMode(p, 'flight');
  await press(p, 'Escape');
  await waitMode(p, 'earth');
  await p.locator('#enter').click();
  await waitMode(p, 'street');
  validatePose(await state(p));
  near((await state(p)).m, 0);
  await p.emulateMedia({ reducedMotion: 'reduce' });
  for (let i = 1; i <= 4; i++) {
    await p.locator('#world').click();
    await waitMode(p, 'earth');
    await p.locator('#enter').click();
    await waitMode(p, 'street');
    assert.ok((await state(p)).flight === 0);
    near((await state(p)).m, 0);
  }
  check('Cancel fly-in, complete fly-in, repeat four times in reduced motion');
  for (let i = 0; i < duration * 30; i++) {
    const f = frame(i / 30);
    assert.ok(f.m >= 0 && f.m <= length && f.flight >= 0 && f.flight <= 1);
  }
  await p.close();
  const phone = await load({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
    deviceScaleFactor: 2,
    reducedMotion: 'reduce',
  });
  const cd = await phone.context().newCDPSession(phone),
    touch = (type, touchPoints) => cd.send('Input.dispatchTouchEvent', { type, touchPoints });
  const btn = await phone.locator('#advance').boundingBox();
  const hold = { x: btn.x + 15, y: btn.y + 15, id: 1 },
    look = { x: 156, y: 294, id: 2 };
  await touch('touchStart', [hold]);
  await touch('touchStart', [hold, look]);
  for (let j = 1; j <= 8; j++) await touch('touchMove', [hold, { ...look, x: look.x + j * 18 }]);
  await phone.waitForTimeout(432);
  await touch('touchEnd', []);
  const moved = await state(phone);
  assert.ok(moved.m > 59 && moved.bearing > 192);
  validatePose(moved);
  await phone.waitForTimeout(190);
  near((await state(phone)).m, moved.m, 0.05);
  await phone.locator('#mapButton').tap();
  await phone.locator('#stops button').nth(2).tap();
  near((await state(phone)).m, distances[2]);
  await phone.locator('#season').tap();
  assert.ok((await state(phone)).spring);
  await phone.locator('#bearing').tap();
  await phone.waitForTimeout(357);
  const meter = await phone.locator('#meter').boundingBox();
  assert.ok(meter.x >= 0 && meter.width <= 390);
  await phone.screenshot({ path: 'test-results/mobile.png' });
  await phone.locator('#world').tap();
  await waitMode(phone, 'earth');
  await phone.locator('#enter').tap();
  await waitMode(phone, 'street');
  check('390x844 DPR2 simulated touch, dual finger movement and turn, map and flight');
  await phone.close();
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  check('No page errors, console errors or external requests');
  await writeFile(
    'test-results/verified.json',
    JSON.stringify({ browser: b.version(), offline: true, checks, network, errors }, null, 2)
  );
} finally {
  await b.close();
}
