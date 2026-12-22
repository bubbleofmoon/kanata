import { chromium } from 'playwright-core';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import * as path from 'node:path';
import {pathToFileURL} from 'node:url';
import {assets} from './fixtures.mjs';
import assert from 'node:assert/strict';
import sharp from 'sharp';

const out='test-results';
await mkdir(out,{recursive:true});
const file=pathToFileURL(path.resolve('dist/character-studio.html')).href;
const inputs=await assets();
const browser=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true});
const status={browser:browser.version(),network:[],errors:[],checks:[]};
const info=p=>p.evaluate(()=>window.studioProbe.status());
async function tick(p,n=2){
  const {frames}=await info(p);
  await p.waitForFunction(f=>window.studioProbe.status().frames>=f,frames+n);
}
async function create(options) {
  const p=await browser.newPage({offline:true,...options});
  p.on('pageerror',e=>status.errors.push(e.message));
  p.on('console',msg=>{if(msg.type()==='error')status.errors.push(msg.text().slice(0,1200))});
  p.on('request',r=>{if(/^https?:/.test(r.url())) status.network.push(r.url())});
  await p.goto(file+'?check');
  await p.waitForFunction(()=>window.studioProbe?.status().frames>=4);
  await p.click('#pause');
  await tick(p);
  const gl=await p.evaluate(()=>{
    const gl=document.getElementById('view').getContext('webgl2');
    const debug=gl.getExtension('WEBGL_debug_renderer_info');
    return debug ? gl.getParameter(debug.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
  });
  console.log('Renderer',gl);
  status.renderer=gl;
  return p;
}
async function capture(p,name,viewOnly=false){
  await tick(p);
  if (!viewOnly) return p.screenshot({path:out+'/'+name+'.png'});
  // The camera and display buttons are layered over the canvas, with a hover
  // transition. Compare the WebGL buffer itself, never the composited buttons.
  const raw=await p.locator('#view').evaluate(el=>el.toDataURL('image/png').split(',')[1]);
  const bytes=Buffer.from(raw,'base64');
  await writeFile(out+'/'+name+'.png',bytes);
  return bytes;
}
async function change(p,field,v){
  await p.locator('#'+field).evaluate((e,v)=>{
    e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));
  },v);
  await tick(p);
}
async function imported(p, data, name, field='model'){
  await p.setInputFiles('#'+field,{name,mimeType:name.endsWith('json')?'application/json':'application/octet-stream',buffer:data});
  await tick(p,4);
}
async function exportButton(p,button,filename){
  const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#'+button)]);
  const f=path.resolve(out,filename);
  await dl.saveAs(f);return readFile(f);
}
async function averageDifference(a,b) {
  const bytes=async buf=>sharp(buf).removeAlpha().raw().toBuffer();
  const x=await bytes(a),y=await bytes(b);
  assert.equal(x.length,y.length);
  let sum=0;for(let i=0;i<x.length;i++)sum+=Math.abs(x[i]-y[i]);
  return +(sum/x.length).toFixed(4);
}
const ok=msg=>{status.checks.push(msg);console.log('OK',msg)};
try {
  const p=await create({viewport:{width:1440,height:900}});
  const sample=await info(p);
  status.sample=sample;
  assert(sample.face&&sample.covered>1024&&sample.slots===17&&sample.unrecognized===0);
  assert.equal(await p.locator('#actorName').innerText(),'汐');
  assert.equal(await p.locator('#savePreset').evaluate(e=>e.getBoundingClientRect().bottom<=innerHeight),true);
  await capture(p,'desktop');ok('Desktop controls and face-bake coverage');
  const daylight=await capture(p,'daylight',true);
  await p.click('[data-display=original]');
  const original=await capture(p,'original',true);
  await p.click('[data-look=sunset]');
  const warm=await capture(p,'sunset',true);
  await p.click('[data-look=moon]');
  const moon=await capture(p,'moon',true);
  await p.click('[data-display=original]');
  const reset=await capture(p,'restored',true);
  const delta={
    daylight:await averageDifference(daylight,original),
    warm:await averageDifference(daylight,warm),
    moon:await averageDifference(daylight,moon),
    restore:await averageDifference(original,reset)
  };
  status.rgbDelta=delta;
  assert(delta.daylight>1 && delta.warm>1 && delta.moon>1 && delta.restore<.05,JSON.stringify(delta));
  assert.equal((await info(p)).t,sample.t);assert.deepEqual((await info(p)).angle,sample.angle);
  ok('Three distinct palettes; paused pose and camera remain fixed; source image restored');
  await p.click('[data-look=daylight]');
  await p.click('[data-frame=portrait]');
  await capture(p,'close');
  await p.evaluate(()=>{window.studioProbe.seek(.6);window.studioProbe.setTurn(0)});
  await change(p,'light',-81);
  const left=await capture(p,'light-left',true);
  await change(p,'light',81);
  const right=await capture(p,'light-right',true);
  // Fixed 1440 x 900 viewport, Shio at 0.6 s. Sample the opaque cheek patches
  // below the eyelids, well away from lashes, hair tips and the central nose.
  const cheek=async(buf,x)=> (await sharp(buf).extract({left:x,top:464,width:34,height:25}).removeAlpha().resize(1,1).raw().toBuffer())[1];
  const lightDelta=[await cheek(left,448)-await cheek(left,617),await cheek(right,448)-await cheek(right,617)];
  status.cheekGreenDifference=lightDelta;
  assert(lightDelta[0]>20 && lightDelta[1]<-20,JSON.stringify(lightDelta));
  await p.click('#home');await p.click('[data-display=split]');
  await change(p,'divider',49);await capture(p,'split');
  assert.equal((await info(p)).mode,'split');ok('Left and right face illumination switches; split comparison');
  await p.click('[data-display=styled]');await p.click('[data-frame=half]');
  await change(p,'depth',.47);
  const pData=await exportButton(p,'savePreset','custom.json');
  assert.equal(JSON.parse(pData).depth,.47);
  await p.click('[data-look=moon]');await imported(p,pData,'saved.json','presetFile');
  assert.equal(await p.inputValue('#depth'),'0.47');
  await imported(p,Buffer.from('{"version":2}'),'bad.json','presetFile');
  assert.match(await p.textContent('#message'),/版本/);assert.equal(await p.inputValue('#depth'),'0.47');
  const png=await exportButton(p,'shot','transparent.png');
  const shot=await sharp(png).metadata();assert(shot.hasAlpha && shot.width>900);
  await p.click('#openRoles');
  const mapping=await exportButton(p,'saveSlots','slots.json');
  await p.click('#closeRoles');
  await p.click('#reset');
  await p.click('[data-look=daylight]');
  ok('Image and JSON export; valid template round trip; malformed template rejected');
  await imported(p,inputs.glb,'sample.glb');
  assert.equal((await info(p)).actor,'glb');
  await p.click('#openRoles');
  await imported(p,mapping,'wrong.json','slotFile');
  assert.match(await p.textContent('#message'),/不匹配/);
  await p.locator('#slotList select').first().selectOption('metal');
  const saved=await exportButton(p,'saveSlots','slots2.json');
  assert(Object.values(JSON.parse(saved).slots).includes('metal'));
  await p.click('#confirmRoles');await tick(p);
  await imported(p,saved,'match.json','slotFile');await p.click('#confirmRoles');
  await p.click('[data-look=sunset]');
  await capture(p,'glb');
  ok('Independent material map import, assignment and mismatch rejection on GLB');
  await imported(p,inputs.vrm,'sample.vrm');
  const mtoon=await info(p);status.vrm=mtoon;
  assert(mtoon.actor==='vrm' && mtoon.nativeMToon>=2,mtoon.actor);
  await imported(p,inputs.vrma,'wave.vrma');
  assert.equal((await info(p)).action,1);
  await p.click('[data-look=moon]');await capture(p,'vrm');
  await imported(p,inputs.external,'external.glb');
  assert.match(await p.textContent('#message'),/外部文件/);assert.equal((await info(p)).actor,'vrm');
  await p.click('#sample');await p.click('#pause');await tick(p,3);
  assert.equal((await info(p)).actor,'sample');
  ok('VRM native MToon and outline, VRMA, external resource rejection, switch back');
  await p.click('#cast');await tick(p,2);
  const legacy=await info(p);assert(legacy.actor==='arashi'&&legacy.face&&legacy.slots>100);
  assert(await p.locator('#downloadShio').isHidden());
  await p.click('#cast');await tick(p,3);
  assert.equal((await info(p)).actor,'sample');
  await p.click('[data-frame=portrait]');
  const emotions={};
  for (const mood of ['soft','neutral','happy','wink','rest']) {
    await p.selectOption('#expression',mood);
    await p.evaluate(()=>window.studioProbe.seek(.6,0));
    await tick(p);
    emotions[mood]=await capture(p,'shio-'+mood,true);
  }
  const stats={};
  for(const mood of ['neutral','happy','wink','rest']){
    stats[mood]=await averageDifference(emotions.soft,emotions[mood]);
    assert(stats[mood]>0,mood);
  }
  status.expressionDeltas=stats;
  await p.selectOption('#expression','soft');
  await p.click('[data-frame=half]');
  await p.click('#pause');
  ok('Switch original actors, verify face expressions and return to idle');
  const metrics=await p.evaluate(async()=>{
    const initial=window.studioProbe.status(),times=[];
    let start=performance.now(),last=start;
    for(let i=0;i<72;i++){
      await new Promise(r=>requestAnimationFrame(r));
      const now=performance.now();times.push(now-last);last=now;
    }
    times.sort((a,b)=>a-b);
    return {sampleFrames:times.length,meanFps:+(times.length*1000/(last-start)).toFixed(1),
      p50Ms:+times[35].toFixed(2),p95Ms:+times[68].toFixed(2),calls:initial.calls};
  });
  status.shortSample=metrics;
  console.log('Short sample only',metrics);await p.close();
  const m=await create({viewport:{width:390,height:844},isMobile:true,hasTouch:true,deviceScaleFactor:1});
  await capture(m,'mobile');
  assert(await m.evaluate(()=>document.body.scrollWidth===innerWidth));
  await m.tap('[data-look=moon]');await m.tap('[data-frame=full]');
  assert.equal((await info(m)).id,'moon');
  await m.tap('#sweep');await tick(m,6);await m.tap('#sweep');
  assert.notEqual((await info(m)).azimuth,-58);await capture(m,'mobile-full');
  await m.tap('#openRoles');await m.tap('#closeRoles');await m.close();
  ok('390x844 emulated touch, palette, framing, light sweep and role dialog');
  assert.deepEqual(status.errors,[]);assert.deepEqual(status.network,[]);
  ok('No console errors or external HTTP requests');status.pass=true;
} finally {
  console.log(status.errors.join('\n').slice(0,1100));
  await writeFile(out+'/review.json',JSON.stringify(status,null,2)+'\n');
  await browser.close();
}
