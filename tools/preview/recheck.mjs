// Offline follow-up for three candidate experiments. Only uses the built samples.
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {createRequire} from 'node:module';
import {execFileSync} from 'node:child_process';
import {readFile,writeFile,mkdir,mkdtemp} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath,pathToFileURL} from 'node:url';
const base=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const req=createRequire(join(base,'examples/sakura/package.json'));
const {chromium}=req('playwright-core');
const sharp=req('sharp');
const ffmpeg=req('@ffmpeg-installer/ffmpeg').path;
const archive=join(base,'docs/evidence/actors/recheck');
const scratch=join(base,'test-results/independent');
await mkdir(archive,{recursive:true});await mkdir(scratch,{recursive:true});
const run=await mkdtemp(join(scratch,'proof-'));
const chrome={channel:'chrome',headless:true};
const errors=[];
function observe(page){
  page.setDefaultTimeout(12000);
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,360))});
  page.on('pageerror',e=>errors.push(e.message));
  page.on('request',r=>{if(/^https?:/i.test(r.url()))errors.push(r.url())});
}
async function save(name,details){
  assert.deepEqual(errors,[]);
  await writeFile(join(archive,name+'.json'),JSON.stringify({offline:true,errors,...details},null,2)+'\n');
  console.log(name,'ok');
}
const href=rel=>pathToFileURL(join(base,rel)).href;
const digest=data=>createHash('sha256').update(data).digest('hex');
const requested=process.argv.slice(2);
const wants=id=>!requested.length||requested.includes(id);
async function saves(){
 const steps=[];
 for (const who of ['bench','platform']){
  const profile=await mkdtemp(join(run,'save-'));
  let previous=null;
  for (const sequence of [['pickup'],['choose-'+who],['deliver','read-letter'],['restart','confirm-no'],['restart','confirm-yes'],[]]){
   const ctx=await chromium.launchPersistentContext(profile,{...chrome,offline:true});
   try {
    const p=ctx.pages()[0]||await ctx.newPage();observe(p);
    await p.goto(href('lab/story/dist/save.html'));await p.waitForFunction(()=>window.saveApp?.ready);
    const start=await p.evaluate(()=>window.saveApp.info());
    if(previous)assert.deepEqual(start.state,previous);
    assert(start.storageAvailable&&!start.letterVisible);
    assert.equal(start.taskStats.deliveryCount,0);
    for(const id of sequence)await p.click('#'+id);
    previous=await p.evaluate(()=>window.saveApp.state());
    if(sequence[0]==='deliver'||sequence[1]==='confirm-no'){
      assert(previous.delivered&&previous.recipient===who);
      assert.deepEqual(previous.letters,[who]);assert.deepEqual(previous.seenLetters,[who]);
    }
    if(!sequence.length)assert.equal(previous.phase,'not-accepted');
    steps.push({who,opened:start.state.phase,sequence,after:previous,restoredCallbacks:start.taskStats.deliveryCount});
   }finally{await ctx.close()}
  }
 }
 await save('save-restart',{profile:'one fresh test profile per route, same local file over six separate browser launches',steps});
}
async function orbit(b){
 const sample=join(base,'examples/character-style/samples/orbit.glb');
 const buf=await readFile(sample);
 const catalog=JSON.parse(await readFile(join(base,'examples/character-style/samples/sources.json'),'utf8'));
 const item=catalog.find(x=>x.file==='orbit.glb');
 assert.equal(buf.length,112728);assert.equal(digest(buf),item.sha256);
 const comparison={},samples=[],states={},fixtures=[];
 let info,timing;
 for(const pass of ['first','reopen']){
  const p=await b.newPage({offline:true,viewport:{width:1152,height:720}});observe(p);
  const start=performance.now();
  await p.goto(href('lab/actors/dist/showcase.html'));
  await p.waitForFunction(()=>window.showcase?.ready);
  const loaded=performance.now();
  await p.setInputFiles('#file-input',sample);
  await p.waitForFunction(()=>window.showcase.info().source?.includes('orbit.glb'));
  if(pass==='first'){
   timing={pageMs:performance.now()-start,importMs:performance.now()-loaded};
   info=await p.evaluate(()=>window.showcase.info());
   assert.equal(info.joints,9);
   for(const name of ['Idle','Wave','Idle']){
    const check=await p.evaluate(name=>{
      window.showcase.setClip(name);
      return window.showcase.sampleClip(name,60,1/60);
    },name);
    assert(check.finite&&check.changedJoints>0);
    await p.evaluate(c=>{
      const v=window.showcase;
      v.setCameraPreset('full');v.setClip(c);v.setTime(.35);v.hideUI(true);v.renderNow();
    },name);
    await p.screenshot({path:join(archive,'orbit-step-'+samples.length+'.png')});
    samples.push({clip:name,count:check.samples,changedJoints:check.changedJoints,finite:check.finite});
   }
   const frames=await Promise.all([0,1,2].map(i=>readFile(join(archive,'orbit-step-'+i+'.png'))));
   assert(frames[0].equals(frames[2])&&!frames[0].equals(frames[1]));
   comparison.returnedToIdle=true;
  }
  for (const mode of ['full','close']){
   const state=await p.evaluate(({mode,prior})=>{
    const v=window.showcase;
    if(prior)v.applyState(prior);
    else{v.setCameraPreset(mode);v.setClip('Wave');v.setTime(.55);}
    v.hideUI(true);v.renderNow();return v.getState();
   },{mode,prior:states[mode]});
   if(pass==='first')states[mode]=state;
   else assert.deepEqual(state,states[mode]);
   const data=await p.screenshot({path:join(archive,'orbit-'+mode+'-'+pass+'.png')});
   if(pass==='reopen'){
    const earlier=await readFile(join(archive,'orbit-'+mode+'-first.png'));
    const rgb=d=>sharp(d).removeAlpha().raw().toBuffer();
    const [v,w]=await Promise.all([rgb(earlier),rgb(data)]);
    assert.equal(v.length,w.length);
    let diff=0;for(let i=0;i<v.length;i++)if(v[i]!==w[i])diff++;
    comparison[mode]={identical:digest(earlier)===digest(data),channelDelta:diff/v.length};
    assert(diff/v.length<.01);
   }
  }
  if(pass==='reopen'){
   for(const [file,msg] of [['missing-resource.glb','缺少外部资源'],['unsupported-draco.glb','缺少解码器']]){
    await p.setInputFiles('#file-input',join(base,'lab/actors/dist/fixtures',file));
    await p.waitForFunction(s=>window.showcase.errorText().includes(s),msg);
    assert((await p.evaluate(()=>window.showcase.info().source)).includes('orbit.glb'));
    fixtures.push({file,msg});
   }
   await p.setInputFiles('#file-input',sample);
   await p.waitForFunction(()=>!window.showcase.errorText()&&window.showcase.info().joints===9);
  }
  await p.close();
 }
 await save('orbit',{browser:b.version(),three:'0.180.0',item,timing,info,samples,states,comparison,fixtures,reimported:true});
}
async function handoff(b){
 const p=await b.newPage({offline:true,viewport:{width:960,height:600}});observe(p);
 await p.goto(href('lab/actors/dist/flower.html'));await p.waitForFunction(()=>window.flowerViewer?.ready);
 const values=await p.evaluate(()=>{
   const v=window.flowerViewer;
   v.reset();const frames=[];
   for(let i=0;i<=240;i++){
     const s=v.seek(i/60);
     frames.push([i,s.time,s.owner,s.giverHandToBouquet,s.receiverHandToBouquet,s.handsDistance,v.info().bouquetInstances]);
   }
   return frames;
 });
 assert(values.every(a=>a[6]===1));
 assert(values.slice(84,97).every(a=>Math.max(a[3],a[4],a[5])<.001));
 assert.equal(values[89][2],'giver');assert.equal(values[90][2],'receiver');
 for(const camera of ['side','front']){
  await p.evaluate(c=>{const v=window.flowerViewer;v.reset();v.setCamera(c);v.renderNow()},camera);
  for(let i=0;i<=60;i++){
   await p.evaluate(i=>window.flowerViewer.seek(i/15),i);
   await p.screenshot({path:join(run,camera+'-'+String(i).padStart(3,'0')+'.png')});
  }
  execFileSync(ffmpeg,['-loglevel','error','-framerate','15','-i',join(run,camera+'-%03d.png'),'-c:v','libx264','-pix_fmt','yuv420p','-crf','17','-movflags','+faststart','-y',join(archive,'handoff-'+camera+'.mp4')],{windowsHide:true});
 }
 await save('handoff',{browser:b.version(),unit:'m',sampleHz:60,videoHz:15,columns:['frame','second','owner','giverDistance','receiverDistance','handsDistance','bouquets'],frames:values});
 await p.close();
}
if(wants('save'))await saves();
if(wants('orbit')||wants('handoff')){
 const b=await chromium.launch(chrome);
 try{if(wants('orbit'))await orbit(b);if(wants('handoff'))await handoff(b);}
 finally{await b.close()}
}
