// 显卡机性能采样脚本（B5b）：同机同画质，参评版本各跑 3 次；每次预热 2.8 秒后实走转头 30 秒。
// 本机沙箱阻断浏览器时只记录阻断，不伪造 FPS。
import { writeFile, mkdir, copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { projectRoot, repoRoot, loadPlaywright } from '../src/node/deps.mjs';

const seconds = Number(process.argv[2] || 30);
const runs = Number(process.argv[3] || 3);
const versions = [
  { id: 'reference', label: '手调参照（新版镰仓样片）', file: 'examples/baselines/Kanata-Kamakura.html', query: '?test&clean' },
  { id: 'auto-draft', label: '自动初稿（干净封存）', file: 'generation/dist/kamakura/index.html', query: '?test&clean&mode=free&season=summer&style=toon' },
  { id: 'single-fix', label: 'B5b 单处手修副本', file: 'generation/dist/corrected-b5b/kamakura/index.html', query: '?test&clean&mode=free&season=summer&style=toon' },
];
const out = { schema: 'kanata.perf-b5/1', startedAt: new Date().toISOString(), seconds, runs, width: 1440, height: 900, results: {}, ok: false };
let browser;
try {
  const { chromium } = await loadPlaywright();
  browser = await chromium.launch({ channel: process.env.CHANNEL || 'chrome', args: ['--ignore-gpu-blocklist', '--enable-webgl'] });
  out.browser = 'Chrome ' + browser.version();
  for (const v of versions) {
    const versionRuns = [];
    for (let run = 1; run <= runs; run++) {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1, offline: true });
      const errors = [];
      page.on('pageerror', (e) => errors.push(String(e)));
      page.on('console', m => { if(m.type()==='error')errors.push(m.text().slice(0,240)); });
      page.on('request', r => { if(/^https?:/i.test(r.url()))errors.push('External request: '+r.url()); });
      const t0 = Date.now();
      await page.goto(pathToFileURL(join(repoRoot, v.file)).href + v.query);
      await page.waitForFunction(() => !!window.demo && !!window.demo.info, null, { timeout: 60000 });
      const initMs = Date.now() - t0;
      const result = await page.evaluate(async (seconds) => {
        const c = document.getElementById('view');
        const gl = c.getContext('webgl2');
        const ext = gl?.getExtension('WEBGL_debug_renderer_info');
        const device = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl?.getParameter(gl.RENDERER);
        const g = window.demo;
        const raf = () => new Promise((resolve) => requestAnimationFrame(resolve));
        const switchAt = performance.now();
        window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyB',key:'b'}));
        window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyB',key:'b'}));
        await raf();await raf();
        const toggled = g.info();
        const switchMs = performance.now()-switchAt;
        window.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyB',key:'b'}));
        window.dispatchEvent(new KeyboardEvent('keyup',{code:'KeyB',key:'b'}));
        await raf();await raf();
        const restored=g.info();
        const switched=(toggled.white===true||toggled.style==='white') && !(restored.white===true||restored.style==='white');
        const key = (code, down) => window.dispatchEvent(new KeyboardEvent(down ? 'keydown' : 'keyup', { code, key: '' }));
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
            const inf = g.info();
            steps.push({ i, m: inf.m, bearing: inf.bearing, triangles: inf.triangles ?? 0 });
          }
          const now = await raf();
          intervals.push(now - then);
          then = now;
        }
        const frames = intervals.length;
        const frameIntervals = intervals.map(x=>Math.round(x*100)/100);
        if(phase >= 0) events[phase].forEach(k=>key(k,false));
        const travelled=Math.max(...steps.map(x=>x.m))-Math.min(...steps.map(x=>x.m));
        const looked=Math.max(...steps.map(x=>x.bearing))-Math.min(...steps.map(x=>x.bearing));
        if(!(travelled>.2 && looked>1 && switched)) throw new Error('移动或原地切换未生效 '+JSON.stringify({steps,switched}));
        intervals.sort((a, b) => a - b);
        return {
          seconds: (then - ts) / 1000,
          device,
          switchMs, switched, travelled, looked, frameIntervals,
          buffer: [c.width, c.height],
          frames,
          averageFPS: Math.round((10000 * frames) / (then - ts)) / 10,
          p95ms: Math.round(intervals[Math.ceil(frames * 0.95) - 1] * 10) / 10,
          p50ms: Math.round(intervals[Math.floor(frames * 0.5)] * 10) / 10,
          steps,
        };
      }, seconds);
      await page.close();
      if (errors.length) throw new Error(v.id+' 浏览器异常 '+errors.join(' | '));
      versionRuns.push({ run, initMs, errors, ...result });
      console.log(v.id,run,result.averageFPS,result.p95ms);
    }
    const med = (list) => {
      const s = list.slice().sort((a, b) => a - b);
      return s[Math.floor(s.length / 2)];
    };
    out.results[v.id] = {
      label: v.label,
      file: v.file,
      runs: versionRuns,
      median: {
        averageFPS: med(versionRuns.map((r) => r.averageFPS)),
        p50ms: med(versionRuns.map((r) => r.p50ms)),
        p95ms: med(versionRuns.map((r) => r.p95ms)),
        initMs: med(versionRuns.map((r) => r.initMs)),
        switchMs: med(versionRuns.map((r) => r.switchMs)),
      },
      device: versionRuns[0]?.device,
      buffer: versionRuns[0]?.buffer,
    };
  }
  out.ok = true;
} catch (err) {
  out.ok = false;
  out.status = 'blocked';
  out.error = { name: err?.name || 'Error', code: err?.code || null, message: String(err?.message || err).slice(0, 1200) };
  process.exitCode = 1;
} finally {
  if (browser) await browser.close().catch(() => {});
  out.finishedAt = new Date().toISOString();
  await mkdir(join(projectRoot, 'test-results'), { recursive: true });
  await writeFile(join(projectRoot, 'test-results/perf-b5.json'), JSON.stringify(out, null, 2) + '\n');
  if (out.ok) await copyFile(join(projectRoot, 'test-results/perf-b5.json'), join(repoRoot, 'docs/evidence/generation/b5-perf.json'));
  console.log(JSON.stringify(out.ok ? { ok: true, results: Object.fromEntries(Object.entries(out.results).map(([k, v]) => [k, v.median])) } : { ok: false, error: out.error }, null, 2));
}
