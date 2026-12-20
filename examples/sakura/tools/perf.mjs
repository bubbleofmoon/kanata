import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { writeFile, mkdir } from 'node:fs/promises';

const seconds = Number(process.argv[2] || 30);
const query = process.argv[3] || '';
const b = await chromium.launch({
  channel: process.env.CHANNEL || 'chrome',
  args: ['--ignore-gpu-blocklist', '--enable-webgl'],
});
try {
  const width = 1440,
    height = 900,
    p = await b.newPage({ viewport: { width, height } });
  p.on('pageerror', (e) => console.log(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text());
  });
  const t0 = Date.now();
  await p.goto(pathToFileURL(resolve('dist/Sakurazawa.html')).href + '?test&clean&' + query);
  await p.waitForFunction(() => !!window.walkthrough, null, { timeout: 20000 });
  const init = Date.now() - t0;
  const result = await p.evaluate(async (seconds) => {
    const c = document.getElementById('view'),
      gl = c.getContext('webgl2');
    const device = gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info').UNMASKED_RENDERER_WEBGL);
    const g = window.walkthrough,
      raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
    const key = (code, down) =>
      window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: '' }));
    const start = await raf();
    while ((await raf()) - start < 2800) {}
    let then = await raf(),
      ts = then,
      intervals = [],
      phase = -1;
    const events = [
      ['KeyW'],
      ['KeyW', 'ArrowRight'],
      ['KeyA'],
      ['KeyA', 'ArrowLeft'],
      ['KeyS', 'ArrowLeft'],
      ['KeyS'],
      ['KeyW', 'ArrowRight'],
      ['KeyS', 'ArrowRight'],
      ['KeyD'],
      ['KeyW', 'ArrowLeft'],
    ];
    const steps = [];
    while (then - ts < seconds * 1000) {
      const i = Math.min(9, Math.floor(((then - ts) * 0.01) / seconds));
      if (phase !== i) {
        if (phase >= 0) events[phase].forEach((k) => key(k, false));
        phase = i;
        events[i].forEach((k) => key(k, true));
        const { pos, triangles } = g.info();
        steps.push({ i, pos, triangles });
      }
      const now = await raf();
      intervals.push(now - then);
      then = now;
    }
    const frames = intervals.length;
    intervals.sort((a, b) => a - b);
    return {
      seconds: (then - ts) / 1000,
      device,
      buffer: [c.width, c.height],
      frames,
      averageFPS: Math.round((10000 * frames) / (then - ts)) / 10,
      p95ms: Math.round(intervals[Math.ceil(frames * 0.95) - 1] * 10) / 10,
      p50ms: Math.round(intervals[Math.floor(frames * 0.5)] * 10) / 10,
      steps,
    };
  }, seconds);
  console.log({ init, version: b.version(), ...result });
  await mkdir('test-results', { recursive: true });
  await writeFile(
    'test-results/perf-' + (query ? 'low' : 'high') + '.json',
    JSON.stringify({ browser: 'Chrome ' + b.version(), width, height, query, init, ...result }, null, 2)
  );
} finally {
  await b.close();
}
