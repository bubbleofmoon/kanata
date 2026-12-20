import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdir } from 'node:fs/promises';
const uri = pathToFileURL(resolve('dist/Kanata-Kamakura.html')).href;
const browser = await chromium.launch({ channel: 'chrome' });
await mkdir('test-results', { recursive: true });
try {
  for (const [width, height] of [
    [1100, 635],
    [390, 844],
    [812, 375],
  ]) {
    const page = await browser.newPage({
      viewport: { width, height },
      offline: true,
      hasTouch: width < 1000,
      isMobile: width < 1000,
    });
    page.on('pageerror', (e) => console.error(e.message));
    const shot = async (name) => {
      await page.waitForTimeout(450);
      await page.screenshot({ path: 'test-results/' + name + width + '.jpg', quality: 93 });
    };
    await page.goto(uri + '?test&t=11.72');
    await page.waitForSelector('body.ready');
    await shot('live');
    await page.locator('#mapButton').click();
    await shot('map');
    await page.locator('#fold').click();
    await page.locator('#world').click();
    await page.waitForTimeout(440);
    await shot('globe');
    await page.close();
  }
} finally {
  await browser.close();
}
