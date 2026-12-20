// Optional independent baseline. Requires the small prototype commit in
// local Git history. No checkout or change to the user's working tree.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { build } from 'esbuild';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { route, length } from '../src/geo.js';

const sourceRef = 'b3842817a86fe96ac9e5d293edfab26955c8b3c5:src/route.js';
const archived = execFileSync('git', ['show', sourceRef], { encoding: 'utf8' });
const { outputFiles } = await build({
  stdin: { contents: archived, resolveDir: resolve('src') },
  bundle: true,
  format: 'esm',
  write: false,
});
const baseline = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64')
);
const report = {
  reference: sourceRef,
  referenceLength: baseline.length,
  updatedLength: length,
  checks: 2001,
  maxHorizontalDeltaMeters: 0,
  maxHeightDeltaMeters: 0,
};
for (let i = 0; i < report.checks; i++) {
  const s = (length * i) / (report.checks - 1);
  const [x, z] = baseline.along(s),
    y = baseline.grade(z),
    p = route(s);
  report.maxHorizontalDeltaMeters = Math.max(report.maxHorizontalDeltaMeters, Math.hypot(x - p.x, z - p.z));
  report.maxHeightDeltaMeters = Math.max(report.maxHeightDeltaMeters, Math.abs(p.y - y));
}
assert.equal(baseline.length, length);
assert.ok(report.maxHorizontalDeltaMeters < 1e-9 && report.maxHeightDeltaMeters < 1e-9);
await mkdir('test-results', { recursive: true });
await writeFile('test-results/old-route.json', JSON.stringify(report, null, 2));
console.log(report);
