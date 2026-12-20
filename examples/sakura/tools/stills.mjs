import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { mkdir } from 'node:fs/promises';
import sharp from 'sharp';

const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  headless: true,
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
try {
  await mkdir('evidence', { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const path = pathToFileURL(resolve('dist/Sakurazawa.html')).href;
  await page.goto(path + '?test&still&clean');
  await page.waitForFunction(() => window.walkthrough != null);
  await page.waitForTimeout(650);
  const views = [
    ['street', 1, 9],
    ['florist', 2, 9],
    ['plaza', 3, 12],
    ['platform', 4, 8.31],
    ['crossing', 5, 6.87],
    ['sweets', 2, 19, { x: -5.28, z: 25, yaw: 1.61, pitch: -0.17 }],
    ['inside', 2, 18, { x: 8.81, z: 24.02, yaw: 1.625, pitch: -0.047 }],
    ['reverse', 1, 19, { x: 0, z: 24, yaw: Math.PI, pitch: 0.044 }],
  ];
  for (const [key, i, t, o] of views) {
    await page.evaluate(([index, t, o]) => window.walkthrough.pose(index, t, o), [i, t, o]);
    await page.waitForTimeout(130);
    await sharp(await page.screenshot())
      .resize(1280, 720)
      .webp({ quality: 90 })
      .toFile('evidence/' + key + '.webp');
  }
  await page.keyboard.press('b');
  await page.evaluate(() => window.walkthrough.pose(1, 9));
  await page.waitForTimeout(130);
  await sharp(await page.screenshot())
    .resize(1280, 720)
    .webp({ quality: 86 })
    .toFile('evidence/white.webp');
  await page.keyboard.press('b');
  await page.keyboard.press('h');
  await page.evaluate(() => window.walkthrough.pose(1, 9));
  await page.waitForTimeout(400);
  await sharp(await page.screenshot())
    .resize(1280, 720)
    .webp({ quality: 90 })
    .toFile('evidence/play.webp');
  console.log('Captured full-scene stills, interface and white model.');
} finally {
  await browser.close();
}
