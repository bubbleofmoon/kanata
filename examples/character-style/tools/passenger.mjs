// Optional interoperability check with the independently generated actor.
import { chromium } from 'playwright-core';
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import {pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
import assert from 'node:assert/strict';

const dir=resolve(process.argv[2]||'../../lab/actors/dist/avatars');
await mkdir('test-results',{recursive:true});
const b=await chromium.launch({channel:process.env.CHANNEL||'chrome',headless:true});
const p=await b.newPage({offline:true,viewport:{width:1280,height:800}});
const errors=[],http=[],runs=[];
p.on('pageerror',e=>errors.push(e.message));
p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,300))});
p.on('request',r=>{if(/^https?:/.test(r.url()))http.push(r.url())});
const state=()=>p.evaluate(()=>window.studioProbe.status());
try{
  await p.goto(pathToFileURL(resolve('dist/character-studio.html')).href+'?check');
  await p.waitForFunction(()=>window.studioProbe?.status().frames>3);
  for(const ext of ['glb','vrm']){
    const name='kanata-passenger.'+ext,path=resolve(dir,name);
    await p.setInputFiles('#model',path);
    await p.waitForFunction(x=>window.studioProbe.status().actor===x,ext,{timeout:7000});
    await p.selectOption('#action',{label:'Walk'});
    await p.waitForFunction(()=>window.studioProbe.status().t>.34);
    await p.click('#pause');
    await p.click('[data-frame=half]');
    const config=await state();
    assert(config.action===1);
    if(ext==='vrm')assert(config.nativeMToon>0);
    for(const look of ['daylight','sunset','moon']){
      await p.click('[data-look='+look+']');
      await p.waitForFunction(x=>window.studioProbe.status().frames>x, (await state()).frames+1);
      const now=await state();assert.equal(config.t,now.t);
      assert.equal(now.id,look);
      await p.screenshot({path:'test-results/passenger-'+ext+'-'+look+'.png'});
    }
    const r={file:name,sha256:createHash('sha256').update(await readFile(path)).digest('hex'),
      nativeMToon:config.nativeMToon,face:config.face,slots:config.slots,unrecognized:config.unrecognized,time:config.t};
    runs.push(r);console.log(r);
  }
  assert.deepEqual(errors,[]);assert.deepEqual(http,[]);
} finally{
  console.log({errors,http});
  await writeFile('test-results/passenger.json', JSON.stringify({runs,errors,http},null,2)+'\n');
  await b.close();
}
