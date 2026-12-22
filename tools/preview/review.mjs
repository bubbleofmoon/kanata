// Keep the version mapping and all labelled inputs outside the reviewer archive.
import {readFile,writeFile,mkdir,copyFile} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../..');
const source=join(root,'docs/evidence/generation/b5');
const out=join(root,'dist/彼方-盲评');
const readJson=async f=>JSON.parse(await readFile(join(source,f),'utf8'));
const capture=await readJson('capture-summary.json');
const key=await readJson('pairing-key.json');
const stations=['hill','middle','reverse','end'];
const rowData=[
  ['坡顶','布局与远景','观察坡势、支路、道口和海平线的相对位置。','0 米 · 朝向 175°'],
  ['坡中','近景与视差','走近窗框和枝叶，再回看墙脚。观察遮挡和前后层次是否连续。','58 米 · 朝向 175°','walk'],
  ['回望','回望与定位','回望时能否通过电杆、墙角和临街物件判断自己的位置。','58 米 · 朝向 355°'],
  ['道口','过车遮挡','观察栏杆、车窗与海面的遮挡顺序，以及车尾离开后的恢复。','路线终点 · 朝向 175°','train']
];
assert(capture.ok&&key.pairs.length===4);
const hash=createHash('sha256');
const files=[];
const rows=[];
await mkdir(join(out,'画面'),{recursive:true});
async function emit(name,data){
  await writeFile(join(out,name),data);
  hash.update(data);
  files.push(name);
}
for (const [i,p] of key.pairs.entries()){
  assert.equal(p.station,stations[i]);
  assert.equal(p.pairId,'pair-0'+(i+1));
  assert.deepEqual([p.left,p.right].sort(),['auto','reference']);
  const [name,title,note,pose,clip]=rowData[i];
  const row={id:p.pairId,name,title,note,pose,frames:[]};
  for(const side of ['left','right']){
    const v=p[side];
    const s=side==='left'?'L':'R';
    assert(capture.cameraChecks.some(c=>c.station===p.station && c.version===v && c.same));
    const still=await readFile(join(source,'stills/'+p.pairId+'-'+s+'.webp'));
    assert(still.equals(await readFile(join(source,'stills/'+v+'-'+p.station+'-summer.webp'))));
    await emit('画面/'+p.pairId+'-'+s+'.webp',still);
    if(clip){
      const entry=capture.motion.find(m=>m.version===v&&m.kind===clip);
      assert(entry && entry.ffmpegExit===0);
      const meta=await readJson(entry.frameMetadata);
      assert.equal(meta.stepSeconds,.25);
      const frames=meta.frames.map(f=>[f.frame,f.time,f.m,f.bearing]);
      assert.equal(frames.length,clip==='walk'?57:67);
      if(side==='left')row.frames=frames;
      else assert.deepEqual(frames,row.frames);
      const video=await readFile(join(source,entry.video));
      assert.equal(video.length,entry.videoBytes);
      await emit('画面/'+p.pairId+'-'+s+'.mp4',video);
    }
  }
  rows.push(row);
}
const session=hash.digest('hex').slice(0,16);
const page=(await readFile(join(here,'review.html'),'utf8')).replace('/*DATA*/',()=>JSON.stringify({session,rows}));
await writeFile(join(out,'开始评审.html'),page);
for(const name of ['LICENSE','NOTICE'])await copyFile(join(root,name),join(out,name+'.txt'));
files.push('开始评审.html','LICENSE.txt','NOTICE.txt');
const admin=join(root,'dist/评审管理');
await mkdir(admin,{recursive:true});
await writeFile(join(admin,'key-'+session+'.json'),JSON.stringify({session,round:key.roundId,files,
  pairs:key.pairs.map((p,i)=>({id:p.pairId,title:rows[i].title,left:p.left,right:p.right}))},null,2)+'\n');
console.log('review',session,files.length,'files',join(out,'开始评审.html'));
