import { chromium } from 'playwright-core';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { statSync } from 'node:fs';
import assert from 'node:assert/strict';
import { PROD_ROOT, ROOT, sha256File, writeJson } from './lib/node-utils.mjs';

const html = join(PROD_ROOT, 'dist/Kanata-Production.html');
const quality = process.argv[2] || 'high';
assert(['low','high'].includes(quality));
const errors=[], requests=[];
const browser=await chromium.launch({channel:process.env.CHANNEL || 'chrome',headless:true});
try {
  const page=await browser.newPage({viewport:{width:1440,height:900},deviceScaleFactor:1,offline:true,reducedMotion:'reduce'});
  page.on('pageerror', e => errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
  page.on('request',r=>{if(/^https?:/i.test(r.url()))requests.push(r.url())});
  const t0=performance.now();
  await page.goto(pathToFileURL(html).href+'?quality='+quality);
  await page.click('#btn-enter');
  await page.waitForFunction(()=>document.querySelector('#app').dataset.appState==='street');
  const enterMs=performance.now()-t0;
  await page.waitForTimeout(2800);
  const before=await page.evaluate(()=>window.__KANATA__.getState());
  assert(Number.isFinite(before.firstFrameMs) && before.firstFrameMs >= 0);
  assert.equal(before.quality,quality);
  assert.equal(before.timeLocked,false);
  await page.keyboard.down('w');
  await page.keyboard.down('d');
  const stamps=await page.evaluate(()=>new Promise(resolve=>{
    const times=[];
    function tick(now){
      times.push(now);
      if(now-times[0]<30000)requestAnimationFrame(tick);else resolve(times);
    }
    requestAnimationFrame(tick);
  }));
  await page.keyboard.up('w');await page.keyboard.up('d');
  const after=await page.evaluate(()=>window.__KANATA__.getState());
  const intervals=stamps.slice(1).map((v,i)=>v-stamps[i]).sort((a,b)=>a-b);
  const durationMs=stamps.at(-1)-stamps[0];
  const fps=intervals.length*1000/durationMs;
  const p95=intervals[Math.ceil(intervals.length*.95)-1];
  assert.equal(errors.length,0,JSON.stringify(errors));assert.equal(requests.length,0);
  assert(after.street.m > before.street.m+10 && after.simTime>before.simTime);
  const result={
    browser:browser.version(),recordedAt:new Date().toISOString(),render:after.renderer,
    htmlSha256:sha256File(html),bytes:statSync(html).size, quality,enterMs,firstFrameMs:after.firstFrameMs,
    start:{m:before.street.m,bearing:before.street.bearing,time:before.simTime},
    end:{m:after.street.m,bearing:after.street.bearing,time:after.simTime},
    seconds:durationMs/1000,fps:+fps.toFixed(2),p50:+intervals[Math.floor(intervals.length/2)].toFixed(2),
    p95:+p95.toFixed(2),targetMet:fps>=30&&p95<=50,errors,requests,
    frameTimesMs:stamps.map(x=>+(x-stamps[0]).toFixed(3))
  };
  writeJson(join(ROOT,'docs/evidence/production','k11b-'+quality+'.json'),result);
  console.log(JSON.stringify({...result,frameTimesMs:result.frameTimesMs.length,render:result.render.drawingBuffer}));
} finally {
  await browser.close();
}
