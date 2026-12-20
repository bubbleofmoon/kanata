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
  const url = pathToFileURL(resolve('dist/Kanata-Kamakura.html'));
  await p.goto(url.href + '?test&still&' + (process.env.QUERY ?? 'clean'));
  await p.waitForFunction(() => window.demo != null, null, { timeout: 10000 });
  await p.waitForTimeout(560);
  await mkdir('test-results', { recursive: true });
  for (const input of process.argv.slice(2)) {
    const res = await p.evaluate((a) => {
      const g = window.demo;
      g.pose(...a);
      const rest = g.info();
      delete rest.nodes;
      return rest;
    }, input.split(',').map(Number));
    console.log(input, JSON.stringify(res));
    await p.waitForTimeout(80);
    await p.screenshot({ path: 'test-results/' + (process.env.NAME || '') + input + '.jpg', quality: 94 });
  }
} finally {
  await b.close();
}
