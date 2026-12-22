// Save real WebGL renders from the studio at the same pose clock, no external assets.
import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const dir = resolve('test-results');
await mkdir(dir, { recursive: true });
const b = await chromium.launch({ channel: 'chrome' });
const errors = [],
  captures = [];
try {
  const page = await b.newPage({ offline: true, viewport: { width: 1440, height: 920 }, deviceScaleFactor: 1.6 });
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/^https?:/i.test(r.url())) errors.push(r.url());
  });
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 280));
  });
  await page.goto(pathToFileURL(resolve('dist/character-studio.html')).href + '?check');
  await page.waitForFunction(() => window.studioProbe?.status().frames > 5);
  await page.click('#pause');
  await page.addStyleTag({
    content: '#stage{position:fixed!important;left:0;top:0}#stage canvas{width:100%!important;height:100%!important}',
  });
  async function render(
    { frame = 'portrait', angle = -0.2, azimuth = -54, preset = 'daylight', mood = 'soft', time = 0.61, motion = 0 },
    w,
    h
  ) {
    const setting = await page.evaluate(
      async (data) => {
        const { frame, angle, azimuth, preset, mood, time, motion, w, h } = data;
        const stage = document.getElementById('stage');
        stage.style.width = w + 'px';
        stage.style.height = h + 'px';
        const wait = () => new Promise((r) => requestAnimationFrame(r));
        await wait();
        await wait();
        document.querySelector('[data-frame="' + frame + '"]').click();
        document.querySelector('[data-look="' + preset + '"]').click();
        const menu = document.querySelector('#expression');
        menu.value = mood;
        menu.dispatchEvent(new Event('change'));
        const probe = window.studioProbe;
        probe.seek(time, motion);
        probe.setAngle(azimuth);
        probe.setTurn(angle);
        await wait();
        await wait();
        await wait();
        const { view, id, turn, t, face, expression, covered, renderer } = probe.status();
        return {
          data: document.querySelector('#view').toDataURL('image/png'),
          report: { view, id, turn, t, face, expression, covered, renderer, azimuth },
        };
      },
      { frame, angle, azimuth, preset, mood, time, motion, w, h }
    );
    assert(setting.report.face && setting.report.t === time && setting.report.expression === mood);
    captures.push(setting.report);
    return setting.data;
  }
  async function sheet(filename, title, series, w, h) {
    const pictures = [];
    for (const [label, params] of series) pictures.push({ label, data: await render(params, w, h) });
    const width = 40 + w * pictures.length + (pictures.length - 1) * 12;
    const p = await b.newPage({ offline: true, viewport: { width, height: h + 98 } });
    await p.setContent(
      '<!doctype html><meta charset="utf-8"><style>' +
        '*{box-sizing:border-box}body{margin:0;padding:0 20px 20px;color:#1e383f;font:16px/1.4 "Microsoft YaHei",sans-serif;background:#f5f6f2}' +
        'header{height:78px;display:flex;align-items:center;gap:18px}header b{font-size:24px;font-weight:600}header span{font:600 15px "Segoe UI",sans-serif;letter-spacing:.16em;color:#49666f}header i{display:inline-block;width:30px;height:4px;background:#e06746}header small{margin-left:auto;font-size:16px;color:#4b636c}' +
        'main{display:flex;gap:12px}section{position:relative;overflow:hidden;border-radius:15px;background:radial-gradient(ellipse at 36% 30%,#eef0db 7%,#b8d8d3 58%,#89b3bd)}' +
        'main.poses section{background:linear-gradient(164deg,#d4e3e4,#eae9de 78%,#bfdbcf)}main.faces section:nth-child(2){background:radial-gradient(ellipse at 41% 38%,#fff5d9,#f0bfa0 80%,#df9899)}main.faces section:last-child{background:radial-gradient(ellipse at 70% 30%,#9199c3,#344974)}' +
        'section img{display:block}section span{position:absolute;bottom:14px;left:14px;background:#122f39db;padding:7px 14px;color:white;border-radius:6px;font-size:16px}' +
        '</style><header><i></i><b>汐</b><span>SHIO</span><b>海岸测绘师</b><small></small></header><main></main>'
    );
    await p.evaluate(
      async ({ w, h, pictures, title, filename }) => {
        document.querySelector('header small').textContent = title;
        const main = document.querySelector('main');
        main.className = filename;
        for (const { label, data } of pictures) {
          const s = document.createElement('section'),
            img = new Image(),
            caption = document.createElement('span');
          img.src = data;
          img.width = w;
          img.height = h;
          await img.decode();
          caption.textContent = label;
          s.append(img, caption);
          main.append(s);
        }
      },
      { w, h, pictures, title, filename }
    );
    await p.screenshot({ path: resolve(dir, 'shio-' + filename + '.png') });
    await p.close();
  }
  await sheet(
    'faces',
    '彼方　/　角色着色室　·　WebGL 2 实拍',
    [
      ['晴空　·　浅笑', { angle: -0.043, azimuth: -56 }],
      ['暮色　·　微笑', { angle: -0.64, azimuth: -51, preset: 'sunset', mood: 'happy' }],
      ['月白　·　眨眼', { angle: 0.24, azimuth: 43, preset: 'moon', mood: 'wink' }],
    ],
    490,
    568
  );
  await sheet(
    'angles',
    '同一表情　/　正面、斜侧与两侧轮廓',
    [
      ['正面', { angle: -0.045, azimuth: -44 }],
      ['斜侧', { angle: -0.71, azimuth: -34 }],
      ['左侧', { angle: -1.51, azimuth: -55 }],
      ['右侧', { angle: 1.44, azimuth: 55 }],
    ],
    418,
    492
  );
  await sheet(
    'poses',
    '同一模型　/　全身与姿态',
    [
      ['正面', { frame: 'full', angle: -0.1 }],
      ['侧面', { frame: 'full', angle: 1.42, azimuth: 55 }],
      ['背面', { frame: 'full', angle: 2.94, azimuth: 138 }],
      ['招手', { frame: 'full', angle: -0.28, azimuth: -58, motion: 1, time: 1.72 }],
    ],
    386,
    738
  );
  assert.deepEqual(errors, []);
  await writeFile(
    resolve(dir, 'shio-cameras.json'),
    JSON.stringify({ browser: b.version(), captures, errors }, null, 2) + '\n'
  );
  console.log('Rendered', captures.length, 'camera and expression checks');
} finally {
  await b.close();
}
