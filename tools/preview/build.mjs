// Gather only named output files. No server, repository traversal or external fetches.
import {readFile,writeFile,mkdir,copyFile,stat} from 'node:fs/promises';
import {createHash} from 'node:crypto';
import {fileURLToPath} from 'node:url';
import {dirname,join,resolve} from 'node:path';
const here=dirname(fileURLToPath(import.meta.url));
const root=resolve(here,'../..');
const out=join(root,'dist','彼方-试制');
const files=new Map();
async function copy(src,dst){
  const from=join(root,src), to=join(out,dst);
  await mkdir(dirname(to),{recursive:true});
  await copyFile(from,to); files.set(dst,src);
}
async function make(dst,html){
  await writeFile(join(out,dst),html);
  files.set(dst,'tools/preview');
}
async function present(src){
  try{return (await stat(join(root,src))).isFile()}catch{return false}
}

const highlights=[
 ['examples/character-style/dist/character-studio.html','彼方-角色着色室.html','角色着色室 · 汐','切换表情、看侧脸，导出带动作的 GLB。也可以切回岚，对照两版人物。','docs/evidence/character-style/desktop.png'],
 ['examples/sakura/dist/Sakurazawa.html','樱花车站-送花委托.html','樱花车站 · 送花','沿坡进右手的原田花店，在柜台前按 E。两位收花人各有一封回信。','docs/evidence/flower/desktop-r1-guide.png'],
 ['production/dist/Kanata-Production.html','镰仓日坂-漫游.html','镰仓日坂 · 漫游','从地球进入，W / S 沿坡行走，拖动回望。按 B 查看白模。','docs/evidence/production/images/fixed-mid-summer-t10.2.png']
];
const groups=[
 ['地图生成',[
  ['generation/dist/kamakura/index.html','生成-日坂.html','日坂 · 自动初稿','真实地图快照 · Node 生成'],
  ['generation/dist/drawn/index.html','生成-内陆.html','自绘图 · 内陆弯道','同一套生成规则'],
  ['generation/dist/drawn/chunks/index.html','生成-相邻分块.html','跨块漫游','两个相邻块同时预载'],
  ['generation/dist/corrected-b5b/kamakura/index.html','生成-单窗校正.html','日坂 · 单窗校正','保留初稿，独立修改'],
  ['examples/baselines/Kanata-Kamakura.html','镰仓-手调参照.html','镰仓 · 手调参照','与自动版使用相同机位'],
  ['dist/source-audit/kamakura-source-audit.html','原始数据-日坂.html','日坂 · 实测资料核对','正射图、路线、建筑与格网']
 ]],
 ['人物与动作',[
  ['thirdperson','坡地第三人称','试用着色室的模板 · WASD 移动'],
  ['avatar','自制乘客','VRM 与 GLB 的骨架和表情'],
  ['locomotion','行走与停步','平路、坡面与脚底滑动'],
  ['flower','双人交花','交接、取消与重播'],
  ['crowd','路人配方','不同人数的同屏开销'],
  ['showcase','双动作查看器','可导入样例目录中的 Orbit'],
  ['filter-viewer','动作筛选','合成样本的基础动作回读'],
  ['mmd','镜头标尺','本地机位预演，未接入在线 MMD']
 ].map(([id,name,note])=>['lab/actors/dist/'+id+'.html','人物-'+id+'.html',name,note])],
 ['剧情与进度',[
  ['lab/story/dist/branches.html','剧情-分支.html','两条分支','对话走向和结局'],
  ['lab/story/dist/save.html','剧情-存档.html','存档迁移','独立测试页，不改变车站的刷新行为']
 ]],
 ['地图制作试验',[
  ['08','junction','从图像提取路口','自制栅格与校正路网'],
  ['09','ortho-layers','正射图与高程','自制样本 · 实测资料见地图生成区'],
  ['10','stereo','立体测量','自制像对 · 误差与空洞'],
  ['11','coverage','街景覆盖','拍摄视角和缺口，未重建立面'],
  ['12','city-model','城市模型','真实建筑快照与语义对照'],
  ['13','scenes','第二地区','模拟样区和日坂快照'],
  ['14','streaming','多块按需加载','五块自制路线 · 加载和卸载'],
  ['15','vegetation','植被与季节','自制树形 · 切换季节和远近']
 ].map(([n,id,name,note])=>['lab/geodata/dist/c'+n+'/C'+n+'-'+id+'.html','地图-C'+n+'.html',name,note])]
];
const hero=[], panels=[];
for (const [i,[src,dst,title,caption,pic]] of highlights.entries()){
  await copy(src,dst);
  const img='预览/'+i+'.png';
  const hasImg=await present(pic);
  if(hasImg) await copy(pic,img);
  hero.push(`<a class="feature" href="`+dst+`">`+(hasImg?`<img alt="" src="`+img+`">`:'')+
    '<div><h3>'+title+'</h3><p>'+caption+'</p></div></a>');
}
for(const [title,items] of groups){
  const links=[];
  for(const [src,dst,label,detail] of items){
    if(src.startsWith('dist/source-audit')&&!await present(src))continue;
    await copy(src,dst);
    links.push('<a class="item" href="'+dst+'"><b>'+label+'</b><span>'+detail+'</span></a>');
  }
  panels.push('<section><h2>'+title+'</h2><div class="links">'+links.join('')+'</div></section>');
}
for(const m of ['kamakura','drawn']){
  for(const name of ['base.glb','styled.glb','scene.json'])await copy('generation/dist/'+m+'/'+name,'模型/'+m+'/'+name);
}
for(const f of ['idle.vrma','walk.vrma','run.vrma','orbit.glb','sources.json','LICENSE-Ekza.md','LICENSE-Orbit.txt'])
  await copy('examples/character-style/samples/'+f,'样例/'+f);
for(const f of ['daylight.json','moon.json','sunset.json'])await copy('examples/character-style/presets/'+f,'样例/风格模板/'+f);
for(const ext of ['glb','vrm','meta.json'])await copy('lab/actors/dist/avatars/kanata-passenger.'+ext,'样例/kanata-passenger.'+ext);
const shioModel='examples/character-style/models/Kanata-Shio.glb';
const shioRecord=JSON.parse(await readFile(join(root,'docs/evidence/character-style/shio.json'),'utf8'));
if(!shioRecord.pass || createHash('sha256').update(await readFile(join(root,shioModel))).digest('hex')!==shioRecord.file.sha256)
  throw new Error('Shio sample and validated export differ');
await copy(shioModel,'模型/Kanata-Shio.glb');
await copy('examples/character-style/models/README.md','模型/汐的说明.md');
for(const f of ['NOTICE','LICENSE'])await copy(f,f+'.txt');
await copy('examples/character-style/vendor/toonlab/LICENSE','样例/LICENSE-ToonLab.txt');

const comparison='docs/evidence/generation/b5/';
const hasComparison=await present(comparison+'capture-summary.json');
if(hasComparison){
  for(const tag of ['reference','auto','repaired']){
    for(const station of ['hill','middle','reverse','end'])
      await copy(comparison+'stills/'+tag+'-'+station+'-summer.webp','对照/'+tag+'-'+station+'.webp');
    for(const motion of ['walk','train'])
      await copy(comparison+'motion/'+tag+'-'+motion+'.mp4','对照/'+tag+'-'+motion+'.mp4');
  }
  await make('同机位对照.html',await readFile(join(here,'compare.html'),'utf8'));
}
const home=(await readFile(join(here,'home.html'),'utf8'))
  .replace('<!--features-->',hero.join(''))
  .replace('<!--panels-->',panels.join(''))
  .replace('<!--compare-->',hasComparison?'<a class="compare" href="同机位对照.html"><b>同机位对照</b> 镰仓 · 手调、自动初稿与单窗校正 <span>拖动对比　→</span></a>':'');
await make('开始.html',home);
const hashes=[];
for(const [name,source] of files){
  const data=await readFile(join(out,name));
  hashes.push({name,source,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});
}
await writeFile(join(out,'manifest.json'), JSON.stringify(hashes,null,2)+'\n');
console.log('Offline entry: '+join(out,'开始.html')+' · '+hashes.length+' files');
const portable=join(root,'dist/彼方-人物风格模板');
const kit=[
  [shioModel,'模型/Kanata-Shio.glb'],
  ['examples/character-style/models/README.md','模型/汐的说明.md'],
  ['examples/character-style/dist/kanata-character-style.mjs','kanata-character-style.mjs'],
  ['examples/character-style/PORTABLE.md','使用说明.md'],
  ['examples/character-style/dist/character-studio.html','角色着色室.html'],
  ...['LICENSE.txt','NOTICE.txt','样例/LICENSE-ToonLab.txt','样例/LICENSE-Ekza.md','样例/LICENSE-Orbit.txt',
    '样例/kanata-passenger.vrm','样例/kanata-passenger.meta.json','样例/kanata-passenger.glb','样例/sources.json',
    '样例/orbit.glb','样例/idle.vrma','样例/walk.vrma','样例/run.vrma'].map(name=>[files.get(name),name]),
  ...['daylight.json','sunset.json','moon.json'].map(f=>['examples/character-style/presets/'+f,'presets/'+f])
];
const portableHashes=[];
for(const [src,dst] of kit){
  const dest=join(portable,dst);
  await mkdir(dirname(dest),{recursive:true});
  await copyFile(join(root,src),dest);
  const data=await readFile(dest);
  portableHashes.push({name:dst,bytes:data.length,sha256:createHash('sha256').update(data).digest('hex')});
}
await writeFile(join(portable,'manifest.json'),JSON.stringify(portableHashes,null,2)+'\n');
console.log('Standalone template kit:',portable);
