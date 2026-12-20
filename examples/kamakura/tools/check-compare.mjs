import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
const b = await chromium.launch({ channel: process.env.CHANNEL || 'chrome' });
try {
  await mkdir('test-results', { recursive: true });
  const p = await b.newPage({ viewport: { width: 1180, height: 815 }, offline: true });
  p.on('pageerror', (err) => console.error(err.message));
  await p.goto(pathToFileURL(resolve('dist/Kanata-Compare.html')).href);
  await p.screenshot({ path: 'test-results/comparison.jpg', quality: 93 });
  const stage = await p.locator('#stage').boundingBox();
  await p.mouse.move(stage.x + 0.423 * stage.width, stage.y + 50);
  await p.mouse.down();
  await p.mouse.move(stage.x + 0.714 * stage.width, stage.y + 50);
  await p.mouse.up();
  assert.ok(Math.abs(+(await p.locator('#slider').inputValue()) - 71) < 2);
  await p.locator('#slider').press('ArrowLeft');
  for (const btn of await p.locator('nav button').all()) {
    await btn.click();
    for (const id of ['summer', 'spring']) {
      await p.locator('#' + id).click();
      await p.evaluate(() => Promise.all([...document.images].map((i) => i.decode())));
      assert.ok(await p.evaluate(() => [...document.images].every((im) => im.naturalWidth === 1280)));
    }
  }
  await p.setViewportSize({ width: 390, height: 844 });
  assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
  await p.locator('a').click();
  await p.waitForSelector('body.ready');
  console.log('Verified both seasons and all four positions, slider and offline demo link.');
} finally {
  await b.close();
}
