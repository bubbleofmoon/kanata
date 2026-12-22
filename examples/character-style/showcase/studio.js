import * as T from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { shioGLB } from '../shio/export.js';
import { shio } from '../shio/shio.js';
import { actor } from './actor.js';
import { loadLocal } from './model.js';
import { bindCharacter, presets, readPreset, roles } from '../src/index.js';

const $ = id => document.getElementById(id);
const all = selector => [...document.querySelectorAll(selector)];
const roleNames = ['通用','布料','皮肤','面部','头发','金属','皮革','眼睛','保留原材质'];
const glyphs = {
  camera:'M3 7h4l2-3h6l2 3h4a1 1 0 0 1 1 1v11H2V8Z M16 12.7a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  box:'M2 7 12 2l10 5v10l-10 5-10-5z M2 7l10 5 10-5 M12 12v10 M7 4.5l10 5',
  save:'M12 3v12 M7 10l5 5 5-5 M3 15v5h18v-5',
  import:'M12 16V3 M7 8l5-5 5 5 M3 15v5h18v-5',
  home:'M3 8V4h4 M17 4h4v4 M3 16v4h4 M17 20h4v-4 M16 12a4 4 0 1 1-8 0 4 4 0 1 1 8 0',
  orbit:'M7 7c-3 .8-5 2.6-5 5s4.4 5 10 5 10-2.5 10-5-2-4.2-5-5 M7 13l4 4-4 4 M12 9V3',
  sun:'M16 12a4 4 0 1 0-8 0 4 4 0 0 0 8 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5M17.5 17.5 19 19M5 19l1.5-1.5M17.5 6.5 19 5',
  layers:'M2 7l10-5 10 5-10 5zM2 12l10 5 10-5M2 17l10 5 10-5',
  reset:'M4 10a8 8 0 1 1 1 7M4 4v6h6',
  pause:'M8 5v14M16 5v14',
  play:'M7 4v16l12-8z',
  split:'M12 2v20M8 5H3v14h5M16 5h5v14h-5',
  check:'M5 12l4 4L19 6',
  close:'M5 5l14 14 M19 5 5 19',
  back:'M20 12H4m7-7-7 7 7 7'
};
function icon(name) {
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',glyphs[name]);svg.append(path);
  return svg;
}
for(const btn of all('[data-icon]')) btn.prepend(icon(btn.dataset.icon));
const canvas=$('view'), stage=$('stage'), dialog=$('bindings');
const scene=new T.Scene(), camera=new T.PerspectiveCamera(29,1,.025,40);
let renderer;
try {
  renderer=new T.WebGLRenderer({canvas,antialias:true,alpha:true,preserveDrawingBuffer:true});
} catch(error){
  $('busy').hidden=true;
  $('failure').hidden=false;$('failure').textContent='需要 WebGL 2，请开启浏览器图形加速后重新打开。';
  throw error;
}
renderer.autoClear=false;
renderer.shadowMap.enabled=true;
renderer.shadowMap.type=T.PCFSoftShadowMap;
const orbit=new OrbitControls(camera,canvas);
orbit.enableDamping=true;
orbit.dampingFactor=.17;
orbit.enablePan=true;
orbit.minDistance=.3;
orbit.maxDistance=8.4;
orbit.minPolarAngle=.36;orbit.maxPolarAngle=Math.PI*.86;
const sun=new T.DirectionalLight(0xfff4df,2.02);
sun.castShadow=true;
Object.assign(sun.shadow.camera,{left:-1.4,right:1.4,top:1.35,bottom:-1.35,near:.3,far:10});
sun.shadow.mapSize.set(1024,1024);
sun.shadow.bias=-.0006;sun.shadow.normalBias=.002;
sun.target.position.set(0,1.1,0);
const sky=new T.HemisphereLight(0xe8f3ff,0xffd7bd,1.58);
const kicker=new T.DirectionalLight(0xd3eeff,1.35);kicker.position.set(2,2,-3);
scene.add(sun,sun.target,sky,kicker);
const floor=new T.Mesh(new T.PlaneGeometry(11,11),new T.ShadowMaterial({opacity:.126,depthWrite:false}));
floor.rotation.x=-Math.PI/2;floor.receiveShadow=true;floor.position.y=-.007;
scene.add(floor);
const demo=shio(), direction=new T.Vector3();
let first;
let target=demo, style, current=presets.daylight, sourcePreset=current;
let mode='styled', view='half', action=0, paused=false, sweep=false, spin=false, t=0, azimuth=-41, turn=-.22;
let width=1,height=1,dpr=1,frames=0, divider=.50, overrides={}, temp={}, token=0;
let timer;
function notify(msg){
  const box=$('message');
  (dialog.open?dialog:document.body).append(box);box.textContent=msg;box.hidden=false;
  clearTimeout(timer);timer=setTimeout(()=>box.hidden=true,3400);
}
function selectGroup(name,value) {
  for(const b of all('[data-'+name+']')){
    b.classList.toggle('on',b.dataset[name]===value);
    b.setAttribute('aria-pressed',String(b.classList.contains('on')));
  }
}
function compare(display) {
  mode=display;$('split').hidden=mode!=='split';
  selectGroup('display',display);
  style?.enable(mode!=='original');
}
function fit(name){
  view=name;
  const aspect=width/height;
  const [y,span]=target===demo?(name==='portrait'?[1.586,.463]:name==='half'?[1.371,.942]:[.827,2.183]):name==='portrait'?[1.605,.69]:name==='half'?[1.364,1.21]:[.96,2.23];
  stage.dataset.photo=name;
  const zoom=Math.min(1,aspect/(name==='full'?.56:.88));
  const dist=span/(2*Math.tan(T.MathUtils.degToRad(camera.fov*.5)))/zoom;
  orbit.target.set(0,y,0);
  camera.position.set(0,y+.024*dist,dist);
  orbit.update();selectGroup('frame',name);
}
function resize(){
  width=Math.max(1,stage.clientWidth);height=Math.max(1,stage.clientHeight);
  dpr=Math.min(1.75,window.devicePixelRatio||1);
  renderer.setPixelRatio(dpr);renderer.setSize(width,height,false);
  camera.aspect=width/height;camera.updateProjectionMatrix();
}
new ResizeObserver(resize).observe(stage);resize();
const presetsEn={daylight:'Daylight',sunset:'Sundown',moon:'Moonlight'};
for (const p of Object.values(presets)){
  const btn=document.createElement('button');btn.dataset.look=p.id;
  const colors=document.createElement('span');colors.className='tints';
  for (const c of [p.ink,p.shadow,p.hairShine,p.sun]){
    const strip=document.createElement('i');strip.style.background=c;colors.append(strip);
  }
  const title=document.createElement('span');title.textContent=p.name;
  const en=document.createElement('small');en.textContent=presetsEn[p.id];title.append(en);
  btn.append(colors,title,icon('check'));
  btn.onclick=()=>pick(p);$('looks').append(btn);
}
function rangeFill(input) {
  const percent=(Number(input.value)-Number(input.min))*100/(Number(input.max)-Number(input.min));
  input.style.setProperty('--progress',percent+'%');
}
const settings=[
  ['depth','阴影深度',0,1,.01],
  ['softness','明暗过渡',.004,.5,.001],
  ['highlight','高光强度',0,2,.01],
  ['outline','描边宽度',0,4,.01],
  ['rim','边缘光',0,2,.01]
];
function formatControl(k){
  const input=$(k), value=Number(input.value);
  rangeFill(input);
  $('out-'+k).textContent=k==='outline'?value.toFixed(2)+' px':Math.round(value*100)+'%';
}
for (const [key,label,min,max,step] of settings){
  const block=document.createElement('div');block.className='param';
  block.innerHTML=`<div class="row"><label for="`+key+`">`+label+`</label><output id="out-`+key+`"></output></div>`;
  const input=document.createElement('input');input.type='range';input.id=key;
  Object.assign(input,{min,max,step});
  input.oninput=()=>{
    current=readPreset({...current,[key]:+input.value});
    style.setPreset(current);
    if (mode==='original') compare('styled');
    formatControl(key);
  };
  block.append(input);$('parameters').append(block);
}
function pick(p){
  current=readPreset(p);sourcePreset=p;
  style?.setPreset(current);
  $('lookName').textContent=current.name;
  $('custom').hidden=Object.values(presets).includes(p);
  $('customName').textContent=current.name;
  selectGroup('look',$('custom').hidden?p.id:'');
  for (const [k] of settings){$(k).value=current[k];formatControl(k);}
  if(mode==='original') compare('styled');
}
function lightUI(){
  $('angle').textContent=Math.round(azimuth)+'°';$('light').value=azimuth;
  rangeFill($('light'));
}
function rotateSun(on){
  sweep=on;$('sweep').setAttribute('aria-pressed',String(on));
}
function rotateActor(on){
  spin=on;$('spin').setAttribute('aria-pressed',String(on));
}
function pause(on) {
  paused=on;$('pause').replaceChildren(icon(paused?'play':'pause'));
  $('pause').title=paused?'播放':'暂停';$('pause').setAttribute('aria-label',$('pause').title);
}
function home(){
  rotateSun(false);rotateActor(false);azimuth=-58;lightUI();turn=target===demo?-.28:target===first?-.15:0;fit(view);
}
for(const b of all('[data-frame]')) b.onclick=()=>fit(b.dataset.frame);
for(const b of all('[data-display]')) b.onclick=()=>compare(b.dataset.display);
$('light').oninput=()=>{rotateSun(false);azimuth=+$('light').value;lightUI();};
$('home').onclick=home;
canvas.ondblclick=home;
$('pause').onclick=()=>pause(!paused);
$('spin').onclick=()=>rotateActor(!spin);
$('sweep').onclick=()=>rotateSun(!sweep);
$('reset').onclick=()=>{pick(sourcePreset);rotateSun(false);azimuth=-58;lightUI();};
$('divider').oninput=()=>{divider=+$('divider').value/100;$('split').style.setProperty('--x',100*divider+'%');};
$('action').onchange=()=>{action=+$('action').value;pause(false);};
function actions(){
  $('action').replaceChildren(...target.actions.map((s,i)=>new Option(s,i)));
  $('action').value=action;
}

const bind = (a,slots={}) => bindCharacter(a.root, {
  preset: current, slots, head: a.face?.root ?? a.head, faceBake: 128
});
function roleText() {
  const {face,unrecognized,textureSize}=style.report;
  $('roleStatus').textContent=(face?'脸影 '+textureSize+'²':'通用色阶')+' · '+(unrecognized?'待确认 '+unrecognized+' 项':'已匹配部位');
}
function setActor(next) {
  const h=bind(next);
  clearTimeout(timer);$('message').hidden=true;
  if(style) {
    style.dispose();
    scene.remove(target.root);
    if(target!==demo&&target!==first) target.dispose();
  }
  style=h;target=next;overrides={};scene.add(target.root);
  floor.position.y=next===demo?-.00025:-.007;
  action=0;t=0;actions();pause(false);roleText();
  $('actorName').textContent=next===first?'岚':next.title;
  $('subtitle').textContent=next===demo?next.job:next===first?'旅拍摄影师':next.isVrm?'VRM 人形':'GLB 模型';
  $('profile').textContent=next===demo?'02　/　SHIO':next===first?'01　/　ARASHI':'03　/　LOCAL';
  $('sample').hidden=next===demo||next===first;
  $('shioTools').hidden=!$('sample').hidden;
  $('expression').hidden=next!==demo;
  $('downloadShio').hidden=next!==demo;
  $('cast').textContent=next===demo?'切换到岚':'切换到汐';
  view=next===demo||next===first?view:'full';home();compare(mode);
}
async function importFile(file){
  if(!file)return;
  const request=++token;
  $('busy').hidden=false;$('busy').textContent='正在读取文件…';
  try{
    if(/\.vrma$/i.test(file.name)){
      if(!target.isVrm)throw Error('请先打开 VRM 人形角色，再添加 VRMA 动作。');
      const n=await target.addMotion(file);
      if(request!==token)return;
      action=n;actions();pause(false);notify('已载入动作');
    } else {
      const loaded=await loadLocal(file);
      if(request!==token){loaded.dispose();return;}
      try{setActor(loaded);}catch(e){loaded.dispose();throw e;}
      notify('已导入角色，可在材质分配中检查部位');
    }
  }catch(e){notify(e.message);}
  finally{if(request===token)$('busy').hidden=true;}
}
$('sample').onclick=()=>{token++;$('busy').hidden=true;view='half';setActor(demo);};
$('expression').onchange=()=>{demo.setExpression($('expression').value);demo.pose(0,t,action);};
$('cast').onclick=()=>{token++;$('busy').hidden=true;setActor(target===demo?(first??=actor()):demo);};
$('import').onclick=()=>$('model').click();
$('model').onchange=()=>{importFile($('model').files[0]);$('model').value='';};
document.ondragover=e=>e.preventDefault();
document.ondrop=e=>{
  e.preventDefault();
  const f=e.dataTransfer.files[0];if(!f)return;
  if(/\.json$/i.test(f.name))loadJson(f);else importFile(f);
};
function download(blob, name){
  const link=document.createElement('a');
  link.href=URL.createObjectURL(blob);link.download=name;
  document.body.append(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(link.href),10000);
}
function json(value,name) {download(new Blob([JSON.stringify(value,null,2)+'\n'],{type:'application/json'}),name);}
$('downloadShio').onclick=async()=>{
  const button=$('downloadShio');button.disabled=true;
  try{
    const bytes=await shioGLB();
    download(new Blob([bytes],{type:'model/gltf-binary'}),'Kanata-Shio.glb');
    notify('已导出汐的模型、面部形态键和动作。画风可另存为 JSON。');
  }catch(e){notify('导出失败。'+e.message)}
  finally{button.disabled=false}
};
$('savePreset').onclick=()=>json(current,'kanata-'+current.id.replace(/[^\w-]/g,'_')+'.json');
$('openPreset').onclick=()=>$('presetFile').click();
$('presetFile').onchange=()=>{loadJson($('presetFile').files[0]);$('presetFile').value='';};
$('loadSlots').onclick=()=>$('slotFile').click();
$('slotFile').onchange=()=>{loadJson($('slotFile').files[0],true);$('slotFile').value='';};
function identity(){
  return JSON.stringify(style.report.slots.map(s=>[s.key,s.label]));
}
async function loadJson(file, asSlots=false){
  if(!file)return;
  try{
    if(file.size>2e6)throw Error('模板或映射文件太大。');
    const data=JSON.parse(await file.text());
    if(asSlots || data.type==='kanata-slots') {
      if(data.version!==1 || data.type!=='kanata-slots' || data.identity!==identity() || !data.slots)
        throw Error('映射与当前模型的材质列表不匹配。');
      const valid=new Set(style.report.slots.map(x=>x.key));
      for (const [key,role] of Object.entries(data.slots))
        if(!valid.has(key)||!roles.includes(role))throw Error('映射包含无效的材质部位。');
      temp={...data.slots};fillSlots();if(!dialog.open)dialog.showModal();
      notify('映射已读入，确认后应用');
    } else {
      const p=readPreset(data);pick(p);notify('已应用模板 · '+p.name);
    }
  }catch(e){notify(e.message);}
}
// The mapping belongs to one model, independent of the interchangeable paint preset.
function fillSlots(){
  const groups=new Map();
  for(const slot of style.report.slots){
    const role=temp[slot.key]??slot.role;
    const label=target===demo ? roleNames[roles.indexOf(slot.role)] : slot.label;
    const group=target===demo ? label+' / '+role : slot.key;
    if(!groups.has(group))groups.set(group,{label,role,slots:[]});
    groups.get(group).slots.push(slot);
  }
  const list=$('slotList');list.replaceChildren();
  for(const {label,role,slots} of groups.values()){
    const row=document.createElement('label'), field=document.createElement('select'), text=document.createElement('span');
    text.textContent=label+(slots.length>1?' × '+slots.length:'');
    field.replaceChildren(...roles.map((key,i)=>new Option(roleNames[i],key)));
    field.value=role;
    field.onchange=()=>{for(const s of slots)temp[s.key]=field.value;};
    row.append(text,field);list.append(row);
  }
}
$('openRoles').onclick=()=>{temp={...overrides};fillSlots();dialog.showModal();};
$('closeRoles').onclick=()=>dialog.close();
$('saveSlots').onclick=()=>json({type:'kanata-slots',version:1,identity:identity(),slots:temp},'kanata-slots.json');
function remap(next) {
  const old=overrides;style.dispose();
  try{
    style=bind(target,next);overrides={...next};
  }catch(e){
    style=bind(target,old);notify(e.message);return;
  }
  dialog.close();roleText();compare('styled');
  notify(style.report.warnings[0] || '已应用部位映射');
}
$('confirmRoles').onclick=()=>remap(temp);
$('clearRoles').onclick=()=>remap({});
function draw(){
  const angle=azimuth*Math.PI/180;
  direction.set(Math.sin(angle),.59,Math.cos(angle)).normalize();
  sun.position.copy(sun.target.position).addScaledVector(direction,4.8);
  target.root.rotation.y=turn;
  style.update({direction,width,height});
  renderer.setScissorTest(false);
  renderer.clear();
  if(mode==='split'){
    const x=Math.round(width*divider);
    renderer.setScissorTest(true);renderer.setScissor(0,0,x,height);
    style.enable(false);renderer.render(scene,camera);
    renderer.setScissor(x,0,width-x,height);
    style.enable(true);renderer.render(scene,camera);
    renderer.setScissorTest(false);
  } else {
    renderer.render(scene,camera);
  }
}
$('shot').onclick=()=>{
  draw();
  canvas.toBlob(blob=>{if(blob)download(blob,'kanata-'+mode+'.png');else notify('截图失败');},'image/png');
};
window.addEventListener('keydown',e=>{
  if(dialog.open || e.target.matches('input,select,button') || e.repeat) return;
  if(e.code==='Space'){e.preventDefault();pause(!paused);}
  if(e.key==='r'||e.key==='R')home();
});
let last=0;
function frame(ms) {
  const dt=Math.min(.05,(ms-last)/1000);last=ms;
  if(!paused){t+=dt;target.pose(dt,t,action,.77,dt);}
  if(sweep){azimuth=(azimuth+dt*36+540)%360-180;lightUI();}
  if(spin)turn=(turn+dt*.47)%(Math.PI*2);
  orbit.update();draw();frames++;
  $('busy').hidden=true;
  requestAnimationFrame(frame);
}
setActor(demo);pick(presets.daylight);
if(location.search.includes('check')) {
  window.studioProbe={
    status:()=>({frames,azimuth,turn,mode,view,action,t,id:current.id,slots:style.report.slots.length,
      unrecognized:style.report.unrecognized,nativeMToon:style.report.nativeMToon,face:style.report.face,covered:style.report.coveredTexels,
      expression:target.expression,actor:target===demo?'sample':target===first?'arashi':target.isVrm?'vrm':'glb',
      programs:renderer.info.programs.length,calls:renderer.info.render.calls,
      materials:renderer.info.memory,angle:camera.position.toArray(),renderer:renderer.getContext().getParameter(renderer.getContext().VERSION)}),
    seek:(time,index=0)=>{pause(true);t=time;action=index;actions();if(target.seek)target.seek(t,index);else target.pose(0,t,index,.77,0);},
    setAngle:(d)=>{azimuth=d;lightUI();}, setTurn:(v)=>{turn=v;},
    rigStats:()=>{
      const box=new T.Box3(),p=new T.Vector3();
      const sole={FootL:Infinity,FootR:Infinity};
      let verts=0,mixed=0,defect=0;
      target.root.updateMatrixWorld(true);
      target.root.traverse(m=>{
        if(!m.isSkinnedMesh||m.userData.isKanataOutline)return;
        const {skinWeight:sw,skinIndex:si}=m.geometry.attributes;
        for(let i=0;i<sw.count;i++){
          m.getVertexPosition(i,p).applyMatrix4(m.matrixWorld);box.expandByPoint(p);
          verts++;
          if(sw.getY(i)>.001)mixed++;
          defect=Math.max(defect,Math.abs(sw.getX(i)+sw.getY(i)+sw.getZ(i)+sw.getW(i)-1));
          if(p.y>.1)continue;
          const bone=m.skeleton.bones[si.getX(i)].name;
          if(Object.hasOwn(sole,bone))sole[bone]=Math.min(sole[bone],p.y);
        }
      });
      return {size:box.getSize(p).toArray(),sole,verts,mixed,defect};
    },
    weights:()=>{
      const channels={};
      target.root.traverse(o=>{
        if(o.userData.isKanataOutline||!o.morphTargetDictionary)return;
        for(const [key,i] of Object.entries(o.morphTargetDictionary)){
          (channels[key]??=[]).push(o.morphTargetInfluences[i]);
        }
      });
      return channels;
    },
    joints:()=> {
      target.root.updateMatrixWorld(true);
      const mesh=target.nodes?.find(n=>n.isSkinnedMesh)??target.root.children.find(n=>n.isSkinnedMesh);
      return mesh?.skeleton.bones.map(b => [b.name, ...b.matrixWorld.elements]) ?? [];
    },
    samplePixel:()=>canvas.toDataURL('image/png').length
  };
}
requestAnimationFrame(frame);
