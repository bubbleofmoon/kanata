// Exercise an anonymous packet without recording a real reviewer or fabricating a review.
import { readFile,readdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname,resolve,join } from 'node:path';
import { fileURLToPath,pathToFileURL } from 'node:url';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import {unblind} from './unblind.mjs';
const home=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const packet=resolve(process.argv[2]||join(home,'dist/彼方-盲评'));
const {chromium}=createRequire(join(home,'examples/character-style/package.json'))('playwright-core');
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
const errors=[];
try{
 const p=await browser.newPage({offline:true,viewport:{width:1440,height:900}});
 p.setDefaultTimeout(7000);
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,240))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 p.on('pageerror',e=>errors.push(e.message));
 const file=join(packet,'开始评审.html');
 const content=await readFile(file,'utf8');
 assert(!/手调|初稿|reference|自动|pairing-key|repaired|auto[-.]/.test(content));
 await p.goto(pathToFileURL(file).href);
 await p.fill('#code','TestOnly');
 await p.click('#save');
 assert((await p.innerText('#hint')).includes('还缺'));
 for(let i=0;i<4;i++){
  await p.locator('#stations button').nth(i).click();
  await p.waitForFunction(()=>[...document.images].every(e=>e.complete&&e.naturalWidth===1440));
  assert.equal(await p.locator('#motion').isVisible(),i%2===1);
  if(i%2===1){
   await p.click('#motion');await p.click('#play');
   await p.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>v.currentTime>.35));
   await p.click('#play');
   await p.locator('#seek').evaluate(e=>{e.value=4;e.dispatchEvent(new Event('input'))});
   await p.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>v.currentTime===1&&v.paused));
   assert((await p.innerText('#where')).includes('第 4 帧'));
  }
  for (const side of ['left','right']){
    await p.selectOption('#'+side,i===1&&side==='left'?'na':side==='left'?'0':'2');
    await p.fill('#'+side+'Text','界面回归用临时输入');
  }
 }
 assert.match(await p.innerText('#progress'),/^4 \/ 4/);
 const [dl]=await Promise.all([p.waitForEvent('download'),p.click('#save')]);
 const sheet=JSON.parse(await readFile(await dl.path(),'utf8'));
 assert.match(sheet.session,/^[0-9a-f]{16}$/);
 const key=JSON.parse(await readFile(join(home,'dist/评审管理/key-'+sheet.session+'.json'),'utf8'));
 const hash=createHash('sha256');
 for(const name of key.files.filter(f=>f.startsWith('画面/')))hash.update(await readFile(join(packet,name)));
 assert.equal(hash.digest('hex').slice(0,16),sheet.session);
 assert.deepEqual((await readdir(join(packet,'画面'))).sort(),key.files.filter(f=>f.startsWith('画面/')).map(f=>f.slice(3)).sort());
 const result=unblind(key,[sheet]);
 assert.equal(result.totals[1].meanDifference,null);
 assert.equal(result.totals[0].meanDifference,key.pairs[0].left==='auto'?-2:2);
 assert.throws(()=>unblind(key,[sheet,sheet]));
 assert.throws(()=>unblind(key,[{...sheet,session:'invalid'}]));
 assert.throws(()=>unblind(key,[]));
 await p.setViewportSize({width:390,height:844});
 assert(await p.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
 assert.deepEqual(errors,[]);
 console.log(JSON.stringify({session:sheet.session,files:key.files.length,stills:4,clips:2,offline:true,roundTrip:true,realReviews:0,errors}));
}finally{await browser.close()}
