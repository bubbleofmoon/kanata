// 汇总执行 Node 层自动化核验；浏览器不可用时只记录真实阻断，不伪造结果。
import { writeFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot } from '../src/node/deps.mjs';

const steps = [
  ['build-variants', './build-variants.mjs'],
  ['browser-probe', './check-browser.mjs'],
  ['b1', './verify-b1.mjs'],
  ['b2', './verify-b2.mjs'],
  ['b3', './verify-b3.mjs'],
  ['b4', './verify-b4.mjs'],
  ['b5-static', './verify-b5.mjs'],
];
const summary = { schema: 'kanata.verify-all/1', startedAt: new Date().toISOString(), steps: {}, ok: false };
for (const [name, path] of steps) {
  const t0 = performance.now();
  try {
    await import(path);
    summary.steps[name] = { ok: true, ms: Math.round(performance.now() - t0) };
  } catch (err) {
    summary.steps[name] = { ok: false, ms: Math.round(performance.now() - t0), error: String(err?.message || err) };
    console.error(`步骤 ${name} 失败：`, err?.message || err);
  }
}
summary.ok = Object.values(summary.steps).every((s) => s.ok);
summary.finishedAt = new Date().toISOString();
summary.note =
  '此命令核验 Node 生成与读回。浏览器、实走、独立评审和 Unity 结果单独记录。';
await mkdir(join(projectRoot, 'test-results'), { recursive: true });
await writeFile(join(projectRoot, 'test-results/verify-all.json'), JSON.stringify(summary, null, 2) + '\n');
console.log(JSON.stringify(summary, null, 2));
if (!summary.ok) process.exitCode = 1;
