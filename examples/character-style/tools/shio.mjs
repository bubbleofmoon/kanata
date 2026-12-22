import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { validateBytes } from 'gltf-validator';
import assert from 'node:assert/strict';
const path = resolve('dist/Kanata-Shio.glb');
await mkdir('test-results', { recursive: true });
const errors = [],
  network = [];
const browser = await chromium.launch({ channel: 'chrome' });
const report = { browser: browser.version(), errors, network };
try {
  const page = await browser.newPage({ viewport: { width: 1370, height: 900 }, offline: true });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 420));
  });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) network.push(r.url());
  });
  await page.goto(pathToFileURL(resolve('dist/character-studio.html')).href + '?check');
  await page.waitForFunction(() => window.studioProbe?.status().frames > 3);
  report.rig = await page.evaluate(() => {
    studioProbe.seek(0.6);
    return studioProbe.rigStats();
  });
  console.log('rig', report.rig);
  assert(
    report.rig.size[1] > 1.65 && report.rig.size[1] < 1.87 && report.rig.mixed > 1000 && report.rig.defect < 1e-5
  );
  assert(
    Object.values(report.rig.sole).every((y) => Number.isFinite(y) && Math.abs(y) < 0.0005),
    'boot height'
  );
  const [download] = await Promise.all([
    page.waitForEvent('download', { timeout: 18000 }),
    page.click('#downloadShio'),
  ]);
  await download.saveAs(path);
  const bytes = await readFile(path);
  const metadata = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  const result = await validateBytes(new Uint8Array(bytes), { maxIssues: 24 });
  const info = {
    file: 'Kanata-Shio.glb',
    sha256: createHash('sha256').update(bytes).digest('hex'),
    bytes: bytes.length,
    skins: metadata.skins.length,
    joints: metadata.skins[0].joints.length,
    parts: metadata.meshes.length,
    animations: metadata.animations.map((c) => c.name),
    shapes: [...new Set(metadata.meshes.flatMap((m) => m.extras?.targetNames || []))],
    triangles: metadata.meshes.reduce(
      (sum, m) => sum + m.primitives.reduce((s, q) => s + metadata.accessors[q.indices].count / 3, 0),
      0
    ),
    errors: result.issues.numErrors,
    warnings: result.issues.numWarnings,
    infos: result.issues.numInfos,
  };
  report.file = info;
  console.log(info);
  report.validation = result.issues;
  assert.equal(info.skins, 1);
  assert(info.joints >= 27);
  assert.equal(info.animations.length, 6);
  assert(info.shapes.includes('Smile') && info.shapes.includes('BlinkLeft') && info.shapes.includes('BlinkRight'));
  await page.setInputFiles('#model', path);
  await page.waitForFunction(() => window.studioProbe.status().actor === 'glb', null, { timeout: 9000 });
  const reload = await page.evaluate(() => window.studioProbe.status());
  assert(reload.face && reload.unrecognized === 0);
  report.readback = { face: reload.face, slots: reload.slots, unrecognized: reload.unrecognized };
  await page.click('[data-frame=portrait]');
  await page.evaluate(() => studioProbe.seek(0.6, 0));
  await page.waitForSelector('#message', { state: 'hidden' });
  await page.screenshot({ path: 'test-results/shio-readback.png' });
  report.clips = [];
  for (let i = 0; i < 6; i++) {
    const res = await page.evaluate((i) => {
      const s = window.studioProbe;
      s.seek(0.2, i);
      const a = s.joints();
      s.seek(1.55, i);
      const b = s.joints();
      return {
        count: b.length,
        moved: a.some((j, k) => j.slice(1).some((v, idx) => Math.abs(v - b[k][idx + 1]) > 0.00001)),
        valid: b.every((r) => r.slice(1).every(Number.isFinite)),
        weights: s.weights(),
      };
    }, i);
    assert(res.count === info.joints && res.moved && res.valid, JSON.stringify(res));
    for (const [key, values] of Object.entries(res.weights)) {
      assert(values.length > 0 && values.every((v) => v >= 0 && v <= 1 && Math.abs(v - values[0]) < 0.0001), key);
    }
    if (i === 3) assert(res.weights.Smile.every((v) => v > 0.99));
    if (i === 4)
      assert(res.weights.BlinkRight.every((v) => v > 0.99) && res.weights.BlinkLeft.every((v) => v < 0.01));
    if (i === 5) assert([...res.weights.BlinkLeft, ...res.weights.BlinkRight].every((v) => v > 0.99));
    report.clips.push({ clip: info.animations[i], ...res });
  }
  report.blink = await page.evaluate(() =>
    [3.0, 3.29, 3.6].map((t) => {
      studioProbe.seek(t, 0);
      return studioProbe.weights().BlinkLeft[0];
    })
  );
  assert(report.blink[0] < 0.01 && report.blink[1] > 0.93 && report.blink[2] < 0.01);
  assert.deepEqual(errors, []);
  assert.deepEqual(network, []);
  assert.equal(info.errors, 0);
  assert.equal(info.warnings, 0);
  report.pass = true;
} finally {
  await writeFile('test-results/shio.json', JSON.stringify(report, null, 2) + '\n');
  await browser.close();
}
