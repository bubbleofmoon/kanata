import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { writeFile, mkdir } from 'node:fs/promises';
import { timetable, cycle } from '../src/train.js';
import { frame, duration } from '../src/tour.js';
import { move, foot } from '../src/world.js';

function near(a, b, tol = 0.035) {
  assert.ok(Math.abs(a - b) < tol, 'Expected ' + b + ' got ' + a);
}
let moving = 0,
  open = 0,
  across = 0;
for (let j = 0; j < cycle * 100; j++) {
  const t = j / 100,
    { x, barrier, door, speed } = timetable(t);
  if (speed > 0) moving++;
  if (door > 0) {
    open++;
    near(speed, 0, 0.0001);
    near(x, -35.5);
  }
  if (x < 3.43 && x + 29.6 > -3.43) {
    across++;
    near(barrier, 1, 0.0001);
  }
}
assert.ok(open > 700 && moving > 2600 && across > 400);
console.log('Train timing OK', { moving, open, across });

const b = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const url = pathToFileURL(resolve('dist/Sakurazawa.html')).href;
const errors = [],
  network = [];
async function load(opt, params) {
  const p = await b.newPage({ ...opt, offline: true });
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('request', (rq) => {
    if (/^https?:/.test(rq.url())) network.push(rq.url());
  });
  await p.goto(url + '?test&' + params);
  await p.waitForSelector('body.ready', { timeout: 15000 });
  await p.waitForFunction(() => window.walkthrough, null, { timeout: 30000 });
  await p.waitForTimeout(610);
  return p;
}
const walk = async (p, ...points) => {
  const result = await p.evaluate((points) => {
    const g = window.walkthrough;
    return points.map(([x, z]) => {
      const { pos } = g.info();
      g.step(x - pos[0], z - pos[2]);
      return g.info().pos;
    });
  }, points);
  for (const [i, p] of result.entries()) {
    near(p[0], points[i][0], 0.09);
    near(p[2], points[i][1], 0.09);
    near(p[1], foot(p[0], p[2]) + 1.58);
  }
  return result;
};
try {
  await mkdir('test-results', { recursive: true });
  const p = await load({ viewport: { width: 1152, height: 720 } }, 'still');
  const { blocks, views } = await p.evaluate(() => ({
    blocks: window.walkthrough.blocks,
    views: window.walkthrough.views,
  }));
  function overlaps(x, z, r = 0.229) {
    return blocks.filter((o) => {
      const sx = x - o.x,
        sz = z - o.z;
      if (o.r) return Math.hypot(sx, sz) < o.r + r;
      const u = Math.abs(sx * o.c - sz * o.s),
        v = Math.abs(sx * o.s + sz * o.c);
      return Math.hypot(Math.max(0, u - o.w), Math.max(0, v - o.d)) < r;
    });
  }
  for (const [name, x, z] of views) assert.deepEqual(overlaps(x, z), [], name + ' is obstructed');
  for (let j = 0; j < duration * 60; j++) {
    const { x, z } = frame(j / 60);
    assert.deepEqual(overlaps(x, z), [], 'Tour obstruction at ' + j / 60);
    const pt = { x, z };
    move(pt, 0.001, 0.001, blocks);
    near(pt.x, x + 0.001, 0.0001);
  }
  const paths = {
    flowers: [
      [0, 24],
      [3.82, 24],
      [5.964, 24],
      [9.218, 24],
      [4.114, 24],
      [0, 24],
    ],
    sweets: [
      [0, 25],
      [-4, 25],
      [-6.131, 25],
      [-9.129, 25],
      [-4, 25],
      [0, 25],
    ],
    platform: [
      [0, 16.2],
      [-8.88, 16.2],
      [-9.173, 12.51],
      [-9.173, 9.38],
      [-9.173, 5.61],
      [-9.173, 3.91],
      [-13.7, 3.91],
    ],
  };
  for (const [key, points] of Object.entries(paths)) {
    let pos = { x: views[0][1], z: views[0][2] };
    for (const [x, z] of points) {
      move(pos, x - pos.x, z - pos.z, blocks);
      if (Math.hypot(pos.x - x, pos.z - z) > 0.06)
        console.log('Collision', key, pos, 'target', x, z, overlaps(pos.x, pos.z, 0.31));
      near(pos.x, x, 0.06);
      near(pos.z, z, 0.06);
    }
    await p.evaluate(() => window.walkthrough.pose(1));
    await walk(p, ...points);
    console.log(key, 'walked', points.length, 'waypoints');
  }
  for (const [x, z, dx, dz, limit] of [
    [0, 9, 0, -25, 3.41],
    [-13, 4, 0, -8, 1.86],
  ]) {
    const pos = { x, z };
    move(pos, dx, dz, blocks);
    assert.ok(pos.z >= limit);
  }
  for (let i = 1; i <= 5; i++) {
    await p.keyboard.press('' + i);
    assert.equal(await p.evaluate(() => window.walkthrough.info().view), i - 1);
  }
  await p.close();
  const live = await load({ viewport: { width: 1152, height: 720 } }, '');
  const state = (page) => page.evaluate(() => window.walkthrough.info());
  await live.keyboard.down('w');
  await live.waitForTimeout(522);
  await live.keyboard.up('w');
  assert.ok((await state(live)).pos[2] < 31.74);
  await live.keyboard.press('Space');
  const t = (await state(live)).t;
  await live.mouse.move(630, 330);
  await live.mouse.down();
  await live.mouse.move(825, 366, { steps: 6 });
  await live.mouse.up();
  assert.ok((await state(live)).yaw < 0);
  near((await state(live)).t, t, 0.001);
  await live.keyboard.press('r');
  near((await state(live)).pos[2], 32.1);
  await live.keyboard.press('Space');
  await live.keyboard.press('g');
  await live.waitForTimeout(320);
  assert.ok((await state(live)).tour > 0);
  await live.keyboard.press('ArrowLeft');
  assert.equal((await state(live)).tour, -1);
  await live.keyboard.press('b');
  await live.keyboard.press('b');
  await live.getByRole('button', { name: '环境音' }).click();
  assert.equal(await live.getByRole('button', { name: '环境音' }).getAttribute('aria-pressed'), 'true');
  await live.getByRole('button', { name: '环境音' }).click();
  await live.locator('[aria-label="操作与设置"]').click();
  await live.locator('#quality').click();
  assert.equal((await state(live)).low, true);
  await live.locator('[aria-label="操作与设置"]').click();
  await live.locator('#replay').click();
  assert.equal((await state(live)).view, 4);
  await live.keyboard.press('h');
  assert.ok(await live.locator('body').evaluate((n) => n.classList.contains('off')));
  await live.close();
  console.log('Desktop keyboard / mouse / buttons OK');
  const mobile = await load(
    { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
    ''
  );
  const session = await mobile.context().newCDPSession(mobile);
  const touch = (type, points) => session.send('Input.dispatchTouchEvent', { type, touchPoints: points });
  const bounds = await mobile.locator('#joy').boundingBox();
  assert.ok(bounds);
  const stick = { x: bounds.x + 50, y: bounds.y + 50, id: 1 };
  const aim = { x: 237, y: 293, id: 2 };
  await touch('touchStart', [stick]);
  await touch('touchStart', [stick, aim]);
  for (let j = 0; j < 6; j++)
    await touch('touchMove', [
      { ...stick, y: stick.y - j * 8 },
      { ...aim, x: aim.x + j * 19 },
    ]);
  await mobile.waitForTimeout(447);
  await touch('touchEnd', []);
  const moved = await state(mobile);
  assert.ok(moved.pos[2] < 32 && moved.yaw < 0);
  await mobile.waitForTimeout(209);
  near((await state(mobile)).pos[2], moved.pos[2], 0.02);
  await mobile.getByRole('button', { name: '花店' }).tap();
  assert.equal((await state(mobile)).view, 1);
  const rect = await mobile.locator('#places').boundingBox();
  assert.ok(rect.x >= 0 && rect.width <= 390);
  await mobile.screenshot({ path: 'test-results/mobile.png' });
  console.log('Touch simulator OK', moved.pos);
  assert.deepEqual(network, []);
  assert.deepEqual(errors, []);
  await writeFile(
    'test-results/verified.json',
    JSON.stringify({ browser: b.version(), offline: true, network, errors, paths, views, blocks: blocks.length }, null, 2)
  );
} finally {
  await b.close();
}
