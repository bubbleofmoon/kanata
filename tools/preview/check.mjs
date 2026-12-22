// Validate an unpacked preview in an isolated, offline browser. No local server.
import { createRequire } from 'node:module';
import { readFile, stat } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { dirname, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';
const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const out = resolve(process.argv[2] || resolve(root,'dist/彼方-试制'));
const {chromium} = createRequire(resolve(root, 'examples/character-style/package.json'))('playwright-core');
function local(name){
  const path = resolve(out,name);
  assert(path.startsWith(out+sep), name);
  return path;
}
const manifest = JSON.parse(await readFile(local('manifest.json'), 'utf8'));
const set = new Set(manifest.map(f=>f.name));
assert.equal(set.size,manifest.length);
for(const f of manifest){
  const data = await readFile(local(f.name));
  assert.equal(data.length, f.bytes, f.name);
  assert.equal(createHash('sha256').update(data).digest('hex'), f.sha256, f.name);
}
const browser = await chromium.launch(process.env.CHROME_PATH ? {executablePath:process.env.CHROME_PATH} : {channel:'chrome'});
const errors = [], pages = [];
let exported, verified = false;
const url = name=>pathToFileURL(local(name)).href;
try {
  const context = await browser.newContext({viewport:{width:1440,height:900}, offline:true, serviceWorkers:'block'});
  context.on('page', page=>{
    page.on('pageerror',e=>errors.push([page.url(),e.message.slice(0,280)]));
    page.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push([page.url(),r.url().slice(0,180)])});
    page.on('console',msg=>{if(msg.type()==='error')errors.push([page.url(),msg.text().slice(0,250)])});
    page.on('crash',()=>errors.push([page.url(),'crash']));
  });
  const start=await context.newPage();
  await start.goto(url('开始.html'));
  const links=await start.locator('a').evaluateAll(a=>a.map(l=>l.getAttribute('href')));
  for (const link of links) {
    assert(set.has(link)||link==='manifest.json',link);
    assert((await stat(local(link))).isFile(), link);
  }
  assert(links.length>=30);
  await start.setViewportSize({width:390,height:844});
  assert(await start.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
  const studio='彼方-角色着色室.html';
  assert(set.has(studio));
  for (const f of [studio,...[...set].filter(name=>name!==studio)]) {
    if(!f.endsWith('.html') || f==='开始.html')continue;
    const page=await context.newPage();
    await page.goto(url(f),{waitUntil:'load',timeout:30000});
    await page.waitForFunction(()=>document.body && (document.body.innerText.trim() || document.querySelector('canvas')),null,{timeout:5000});
    await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>done())))));
    if(f===studio){
      assert.equal(await page.innerText('#actorName'),'汐');
      await page.selectOption('#expression','wink');
      await page.click('#cast');
      assert.equal(await page.innerText('#actorName'),'岚');
      await page.click('#cast');
      await page.selectOption('#expression','soft');
      await page.click('[data-look=sunset]');
      await page.locator('#depth').evaluate(el=>{
        el.value='0.57';
        el.dispatchEvent(new Event('input',{bubbles:true}));
      });
      const [download]=await Promise.all([page.waitForEvent('download'),page.click('#savePreset')]);
      exported=await readFile(await download.path());
      const saved=JSON.parse(exported);
      assert.equal(saved.id,'sunset');
      assert.equal(saved.depth,.57);
      await page.setInputFiles('#model',local('模型/Kanata-Shio.glb'));
      await page.waitForFunction(()=>document.getElementById('actorName').textContent==='Kanata-Shio');
      assert.equal(await page.locator('#action option').count(),6);
      await page.selectOption('#action',{label:'闭目'});
      await page.setInputFiles('#model',local('样例/kanata-passenger.vrm'));
      await page.waitForFunction(()=>document.querySelector('#subtitle').textContent==='VRM 人形',null,{timeout:6000});
      await page.setInputFiles('#model',local('样例/walk.vrma'));
      await page.waitForFunction(()=>document.querySelector('#action').selectedOptions[0]?.text==='walk');
    }
    if(f==='人物-thirdperson.html'){
      await page.waitForFunction(()=>window.thirdPerson?.ready);
      const before=await page.evaluate(()=>window.thirdPerson.info().position);
      await page.setInputFiles('#character-json',{name:'custom.json',mimeType:'application/json',buffer:exported});
      await page.waitForFunction(()=>window.thirdPerson.info().characterPreset?.depth===.57,null,{timeout:5000});
      const after=await page.evaluate(()=>window.thirdPerson.info());
      assert.deepEqual(after.characterPreset,JSON.parse(exported));
      assert.deepEqual(after.position,before);
      verified=true;
    }
    if(f==='同机位对照.html'){
      await page.waitForFunction(()=>[...document.images].every(i=>i.naturalWidth===1440));
      await page.selectOption('#b','repaired');
      await page.click('[data-id=train]');
      await page.click('#play');
      await page.waitForFunction(()=>[...document.querySelectorAll('video')].every(v=>v.currentTime>.35),null,{timeout:7000});
      await page.click('#play');
      await page.click('[data-id=reverse]');
      await page.waitForFunction(()=>[...document.images].every(i=>i.naturalWidth===1440));
      await page.setViewportSize({width:390,height:844});
      assert(await page.evaluate(()=>document.documentElement.scrollWidth===innerWidth));
    }
    pages.push(f);
    console.log('loaded', f);
    await page.close();
  }
  await context.close();
} finally {await browser.close()}
console.log(JSON.stringify({version:browser.version(),files:set.size,html:pages.length+1,templateTransfer:verified,errors},null,2));
assert(verified);
assert.deepEqual(errors,[]);
