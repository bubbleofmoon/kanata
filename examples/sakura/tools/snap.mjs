import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
const b = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
try {
  const width = +(process.env.W || 1100),
    height = +(process.env.H || 640);
  const p = await b.newPage({ viewport: { width, height } });
  p.on('pageerror', (e) => console.log(e.stack));
  p.on('console', (m) => {
    if (m.type() !== 'debug') console.log(m.text().slice(0, 1700));
  });
  const url = pathToFileURL(resolve('dist/Sakurazawa.html'));
  await p.goto(url.href + '?test&still&' + (process.env.QUERY ?? 'clean'));
  await p.waitForFunction(() => window.walkthrough != null, null, { timeout: 4000 });
  await p.waitForTimeout(560);
  await mkdir('test-results', { recursive: true });
  for (const input of process.argv.slice(2)) {
    const [index, time, x, z, yaw, pitch] = input.split(',').map(Number);
    const res = await p.evaluate(
      (a) => {
        const g = window.walkthrough;
        g.pose(a.index, a.time, { x: a.x, z: a.z, yaw: a.yaw, pitch: a.pitch });
        return g.info();
      },
      { index, time, x, z, yaw, pitch }
    );
    console.log(input, JSON.stringify(res));
    await p.waitForTimeout(80);
    await p.screenshot({ path: 'test-results/' + (process.env.NAME || '') + input + '.jpg', quality: 94 });
  }
} finally {
  await b.close();
}
