import { chromium } from 'playwright-core';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';
const actors=resolve(process.argv[2]||'../../lab/actors/dist');
const catalog=JSON.parse(await readFile('samples/sources.json','utf8'));
for(const asset of catalog){
  const bytes=await readFile('samples/'+asset.file);
  assert.equal(createHash('sha256').update(bytes).digest('hex'),asset.sha256);
}
await mkdir('test-results',{recursive:true});
const b=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true});
const p=await b.newPage({offline:true,viewport:{width:1280,height:800}});
const errors=[], network=[], runs=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',msg=>{if(msg.type()==='error')errors.push(msg.text().slice(0,220))});
p.on('request',r=>{if(/^https?:/.test(r.url()))network.push(r.url())});
try{
  await p.goto(pathToFileURL(resolve('dist/character-studio.html')).href+'?check');
  await p.waitForFunction(()=>window.studioProbe?.status().frames>4);
  await p.setInputFiles('#model',resolve(actors,'avatars/kanata-passenger.vrm'));
  await p.waitForFunction(()=>window.studioProbe.status().actor==='vrm');
  for(const file of ['idle','walk','run']){
    await p.setInputFiles('#model',resolve('samples/'+file+'.vrma'));
    await p.waitForFunction(name=>{
      const drop=document.querySelector('#action');
      return drop.selectedOptions[0]?.text===name;
    },file,{timeout:5000});
    const motion=await p.evaluate(async()=>{
      const s=window.studioProbe, frames=[];
      for(let j=0;j<30;j++) {
        await new Promise(r=>requestAnimationFrame(r));
        frames.push(s.joints());
      }
      return {
        joints:frames[0].length,
        finite:frames.every(row=>row.every(b=>b.slice(1).every(Number.isFinite))),
        moving:frames[0].filter((b,i)=>frames.some(row=>row[i].slice(1).some((v,k)=>Math.abs(v-b[k+1])>1e-4))).map(b=>b[0]),
        frames:frames.length,clip:document.querySelector('#action').selectedOptions[0].text
      };
    });
    console.log(file,motion.joints,motion.moving.length);
    assert(motion.joints===24 && motion.finite && motion.moving.length>0);
    runs.push(motion);
    await p.screenshot({path:'test-results/ekza-'+file+'.png'});
  }
  await p.goto(pathToFileURL(resolve(actors,'showcase.html')).href);
  await p.waitForFunction(()=>window.showcase?.ready);
  await p.setInputFiles('#file-input',resolve('samples/orbit.glb'));
  await p.waitForFunction(()=>window.showcase.info().source?.includes('orbit.glb'),null,{timeout:5000});
  for (const clip of ['Idle','Wave','Idle']) {
    const s=await p.evaluate(name=>window.showcase.sampleClip(name,60,1/60),clip);
    assert(s.finite && s.changedJoints>0);
    runs.push({clip,samples:s.samples,changedJoints:s.changedJoints});
  }
  await p.evaluate(()=>{window.showcase.setCameraPreset('full');window.showcase.setClip('Wave');window.showcase.setTime(.55);});
  await p.screenshot({path:'test-results/orbit.png'});
  assert.deepEqual(errors,[]);assert.deepEqual(network,[]);
  console.log('PASS: 3 VRMA clips on the generated VRM, real Orbit GLB Idle/Wave/Idle.');
} finally {
  console.log({errors,network});
  await writeFile('test-results/clip-review.json',JSON.stringify({browser:b.version(),runs,errors,network},null,2)+'\n');
  await b.close();
}
