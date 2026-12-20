import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import sharp from 'sharp';
import { length } from '../src/geo.js';

const browser = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--enable-webgl', '--ignore-gpu-blocklist'],
});
const viewport = { width: 1440, height: 900 };
const pageAt = async (path) => {
  const p = await browser.newPage({ viewport, offline: true, reducedMotion: 'reduce' });
  await p.goto(pathToFileURL(resolve(path)).href + (path.startsWith('dist/') ? '?test&still&clean' : ''));
  return p;
};
const settle = (page) =>
  page.evaluate(() => new Promise((end) => requestAnimationFrame(() => requestAnimationFrame(() => end()))));
async function save(p, name) {
  await settle(p);
  await sharp(await p.screenshot())
    .resize(1280, 800)
    .webp({ quality: 91 })
    .toFile('evidence/' + name + '.webp');
}
const cuts = [
  ['hill', '日坂坡顶', 0, 175],
  ['middle', '沿海下坡', 58, 175],
  ['reverse', '回望坡顶', 58, 355],
  ['end', '道口前', length, 175],
];
await mkdir('evidence', { recursive: true });
try {
  const p = await pageAt('dist/Kanata-Kamakura.html');
  await p.waitForSelector('body.ready');
  await p.waitForTimeout(610);
  const pose = (...args) => p.evaluate((a) => window.demo.pose(...a), args);
  for (const [id, , m, az] of cuts) {
    await pose(m, 4.6, az, -0.09, 0, 0, 0);
    await save(p, id);
    await pose(m, 4.6, az, -0.09, 0, 1, 0);
    await save(p, id + '-spring');
  }
  for (const [id, ...a] of [
    ['enoden', 63, 13.21, 177, -0.074, 0, 0, 0, 1.24],
    ['sakura', 66, 12.89, 178, -0.092, 0, 1, 0, 1.181],
    ['white', 58, 4.6, 175, -0.09, 0, 0, 1],
    ['crossing', 82.2, 18.24, 180, -0.037, 0, 0, 0],
    ['train', 90.4, 11.62, 222, -0.058, 0, 0, 0, 1.17],
    ['aerial', 0, 8, 175, -0.09, 1, 0, 0],
  ]) {
    await pose(...a);
    await save(p, id);
  }
  await pose(58, 13.17, 175, -0.09, 0, 0, 0);
  await p.keyboard.press('h');
  await p.waitForTimeout(411);
  await save(p, 'play');
  await p.locator('#mapButton').click();
  await save(p, 'map');
  await p.close();
  const old = await pageAt('../../Kanata-Demo.html');
  await old.locator('#enter').click();
  await old.locator('#stage').waitFor();
  await old.waitForFunction(() => !document.getElementById('street').hidden);
  // Hide controls only for the comparison frames, leaving the demo source
  // and its scene untouched. The earlier slider snaps to 0.01 m.
  await old.addStyleTag({ content: '#street,#style,#help,#full,#back,#flight{visibility:hidden!important}' });
  for (const [id, , m, az] of cuts) {
    await old.keyboard.press('r');
    await old.locator('#distance').evaluate((range, meters) => {
      range.value = String(meters);
      range.dispatchEvent(new Event('input', { bubbles: true }));
    }, m);
    if (az === 355) {
      await old.mouse.move(1120, 400);
      await old.mouse.down();
      await old.mouse.move(1120 - 180 / 0.22, 400, { steps: 2 });
      await old.mouse.up();
    }
    await settle(old);
    const info = await old.locator('#viewCount').textContent();
    assert.ok(info.includes(az + '°'), info);
    console.log(id, info);
    await save(old, id + '-base');
  }
  await old.close();
} finally {
  await browser.close();
}

const out = await Promise.all(
  cuts.map(async ([id, name, m, az]) => {
    const images = await Promise.all(
      ['-base', '', '-spring'].map(
        async (suffix) =>
          'data:image/webp;base64,' + (await readFile('evidence/' + id + suffix + '.webp')).toString('base64')
      )
    );
    return { name, m, az, images };
  })
);
const html = await readFile('tools/compare.html', 'utf8');
await writeFile(
  'dist/Kanata-Compare.html',
  html.replace('/* SNAPSHOTS */', () => JSON.stringify(out))
);
console.log('Comparison ready');
