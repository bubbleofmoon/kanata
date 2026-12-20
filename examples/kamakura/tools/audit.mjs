import { chromium } from 'playwright-core';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import {
  railZ,
  route,
  center,
  highwayZ,
  sample,
  ground,
  length,
  distances,
  nodes,
  buildings,
  coastZ,
  features,
  openEdge,
} from '../src/geo.js';
import { service, carriagePose, span } from '../src/motion.js';
// Reference values evaluated from the original trimmed data and local
// projection. The baseline remains fixed when the renderer is changed.
const baseline = [
  [-6.030427403433858, -98.7635849105957, 20.177299013578],
  [-4.3186227230373575, -69.9336607716666, 17.4928376475273],
  [-0.9800790855136685, -46.1019281627838, 15.0101928162784],
  [1.6123455069671526, -16.8141260579595, 11.82921356885291],
  [0.6047187072745092, -6.665875637460412, 10.73329378187302],
];
const original = JSON.parse(await readFile('data/kamakura.json', 'utf8'));
const check = (x, y, tol = 1e-7) => assert.ok(Math.abs(x - y) <= tol, 'Expected ' + y + ' got ' + x);
check(length, 92.54560596748617);
check(railZ(0), 0);
check(highwayZ(-0.933), 11.2, 0.04);
check(coastZ(0), 53.745, 0.002);
check(sample(0, 0), 10.3);
assert.equal(buildings.length, 71);
assert.equal(sample(-20, 64), null);
assert.ok(buildings.every((b) => b.height > 0 && b.height < 100 && b.id.length > 8));
assert.equal(new Set(buildings.map((b) => b.id)).size, 71);
const main = original.features.find((f) => f.id === 165632713).points;
for (const [j, [x, z, h]] of baseline.entries()) {
  check(nodes[j].x, x);
  check(nodes[j].z, z);
  check(nodes[j].h, h);
  const exact = main.find((a) => a[0] === original.path[j][0] && a[1] === original.path[j][1]);
  assert.ok(exact);
  const a = route(nodes[j].m);
  check(a.x, x);
  check(a.y, h);
  check(a.z, z);
}
const critical = [670830281, 436897489, 1340191882, 390569674, 379988026, 1080901865, 130990598];
const openings = [
  [-99, 1],
  [-41, 1],
  [-18, 1],
  [-7, -1],
];
for (const [z, s] of openings) assert.ok(openEdge(s, z), 'Side street closed at z=' + z);
for (const id of critical) {
  const f = features.find((q) => q.id === id);
  assert.ok(f);
  if (id !== 130990598)
    assert.ok(
      f.points.some(([x, z]) => z > -101 && z < 12 && Math.abs(x - center(z)) < 0.04),
      'Disconnected feature ' + id
    );
}
let maxProfileError = 0;
for (let i = 0; i < 4; i++)
  for (let k = 0; k <= 100; k++) {
    const f = k / 100,
      p = route(distances[i] + f * (distances[i + 1] - distances[i]));
    const [x, z, h] = baseline[i].map((v, k) => v * (1 - f) + baseline[i + 1][k] * f);
    maxProfileError = Math.max(maxProfileError, Math.hypot(p.x - x, p.z - z, p.y - h));
    check(ground(p.x, p.z), p.y);
  }
assert.ok(maxProfileError < 1e-9);
let maxRailOffset = 0;
for (let i = 0; i < 2 * span * 100; i++) {
  const s = service(i * 0.01);
  if (Math.abs(s.x) < 17.6) check(s.gate, 1);
  if (s.gate > 0.02 && s.phase < 16) assert.ok(s.flash);
  for (const sign of [-1, 1]) {
    const mid = s.x + (sign * 6.55) / Math.hypot(1, (railZ(s.x + 5) - railZ(s.x - 5)) * 0.1);
    const a = carriagePose(mid);
    for (const d of [-4.461, 4.461]) {
      const x = mid + d * Math.cos(a.yaw);
      const z = a.z - d * Math.sin(a.yaw);
      maxRailOffset = Math.max(maxRailOffset, Math.abs(z - railZ(x)));
    }
  }
}
assert.ok(maxRailOffset < 0.0001);
const browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
try {
  const page = await browser.newPage({ viewport: { width: 960, height: 540 }, offline: true });
  await page.goto(pathToFileURL(resolve('dist/Kanata-Kamakura.html')).href + '?test&still&clean');
  await page.waitForFunction(() => window.demo);
  const data = await page.evaluate(() => window.demo.snapshot());
  assert.equal(data.houses.length, 71);
  assert.equal(data.carBounds.length, 2);
  for (const car of data.carBounds) {
    assert.ok(
      Math.max(Math.abs(car.min[0]), Math.abs(car.max[0])) <= 6.61 && car.min[2] >= -1.36 && car.max[2] <= 1.36,
      'Body outside loading gauge ' + JSON.stringify(car)
    );
  }
  for (const b of buildings) assert.ok(data.houses.includes('PLATEAU ' + b.id + '/paint'));
  for (const id of critical.slice(0, 4)) assert.ok(data.ways.includes('way ' + id + '/paint'));
  console.log('Rendered ways', data.ways.length, 'buildings', data.houses.length);
  const bad = data.samples.filter(
    (p) =>
      p.street == null || p.terrain == null || Math.abs(p.street - p.y - 0.01) > 0.002 || p.terrain > p.street
  );
  if (bad.length) console.log('Anomalies', bad.length, bad.slice(0, 5));
  assert.equal(bad.length, 0);
  const summary = {
    reference: 'b3842817a86fe96ac9e5d293edfab26955c8b3c5',
    lengthMetres: length,
    datumNodes: data.junctions,
    matchedProfilePoints: 404,
    maxProfileDeviationMetres: maxProfileError,
    meshRays: data.samples.length,
    streetSurfaceLiftMetres: 0.01,
    maxSurfaceLiftResidualMetres: Math.max(...data.samples.map((p) => Math.abs(p.street - p.y - 0.01))),
    maxBogieToPolylineResidualMetres: maxRailOffset,
    footprintCount: data.houses.length,
    carBounds: data.carBounds,
    wayIds: data.ways.map((w) => +w.match(/\d+/)[0]),
    railway: 1080901865,
    highway: 379988026,
    coastline: 130990598,
  };
  console.log(JSON.stringify(summary));
  await mkdir('test-results', { recursive: true });
  await writeFile('test-results/geography.json', JSON.stringify(summary, null, 2));
} finally {
  await browser.close();
}
