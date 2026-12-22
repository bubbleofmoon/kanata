import assert from 'node:assert/strict';
import * as T from 'three';
import {loadLocal} from '../showcase/model.js';
import {assets} from './fixtures.mjs';
import {readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const {bindCharacter,presets,readPreset} = process.argv.includes('--portable')
  ? await import('../dist/kanata-character-style.mjs') : await import('../src/index.js');

for (const [key, p] of Object.entries(presets)) {
  const raw = await readFile('presets/'+key+'.json','utf8');
  assert.deepEqual(readPreset(JSON.parse(raw)), p);
}
assert.throws(()=>readPreset({...presets.moon,outline:-1}));
assert.throws(()=>readPreset({...presets.sunset,ink:'bad'}));
assert.throws(()=>readPreset({...presets.moon,version:3}));
assert.equal(readPreset({...presets.sunset,uri:'http://invalid/'}).uri, undefined);
assert.throws(()=>bindCharacter(new T.Scene()));
const scene = new T.Scene();
const root = new T.Group(), head = new T.Group();
scene.add(root); root.add(head);
const skin = new T.MeshStandardMaterial({color:0xe8c4ae});
const original = new T.SphereGeometry(.3,48,32);
const face = new T.Mesh(original,skin);
face.name='face';head.add(face);
const other = new T.Mesh(original,skin);
other.name='shoes'; scene.add(other);
const shared = new T.Mesh(original,skin);
shared.name='金属';shared.position.y=-1;root.add(shared);
const multi = new T.Mesh(new T.BoxGeometry(), Array.from({length:6},()=>skin));
multi.name='衣袖';root.add(multi);
const count = root.children.length;
const sig = () => createHash('sha256').update(Buffer.from(original.attributes.position.array.buffer)).digest('hex');
const digest = sig();
for (let i=0;i<4;i++) {
  const h = bindCharacter(root,{head,preset:'daylight'});
  assert.equal(h.report.face,true);
  assert.ok(h.report.coveredTexels>1024);
  assert.equal(h.report.slots.find(v=>v.label==='金属').role,'metal');
  assert.ok(face.geometry.attributes.toonBake);
  assert.equal(original.attributes.toonBake,undefined);
  assert.equal(other.geometry,original);assert.equal(other.material,skin);
  assert.notEqual(shared.material,face.material);
  assert.throws(()=>bindCharacter(root));
  const mat=face.material;
  head.rotation.y=0.2;
  h.update({direction:[1,.4,-.2],color:0xffeacc,strength:1,width:1280,height:720});
  h.setPreset('moon');assert.equal(face.material,mat);
  assert.throws(()=>h.setPreset({version:0}));assert.equal(h.preset.id,'moon');
  h.enable(false);assert.equal(face.material,skin);assert.equal(face.geometry,original);
  assert.equal(multi.material.length,6);
  h.enable(true);assert.equal(face.material,mat);
  h.dispose();h.dispose();
  assert.equal(root.children.length,count);
  assert.equal(face.children.length,0);
  assert.equal(face.material,skin);
  assert.equal(original.userData.toonHasFaceUv,undefined);
  assert.equal(sig(),digest);
  assert.throws(()=>h.update());
}
const bad = new T.Mesh(new T.PlaneGeometry(),skin);
bad.name='face';
const m=bindCharacter(bad);assert.equal(m.report.face,false);
assert.ok(m.report.warnings.length);m.dispose();
const data = await assets();
for(const ext of ['glb','vrm']){
  const model=await loadLocal(new File([data[ext]],'actor.'+ext));
  const mesh=model.nodes.find(x=>x.isSkinnedMesh);
  assert.ok(mesh);
  const source = mesh.material;
  const h=bindCharacter(model.root,{head:model.head});
  assert.equal(h.report.face,true);
  const edge = mesh.children.find(o => o.userData.isKanataOutline);
  if(ext==='vrm'){
    assert.ok(h.report.nativeMToon >= 2);
    assert.equal(edge,undefined);
    assert.ok(mesh.material[0].isMToonMaterial);
    assert.ok(mesh.material[1].isOutline);
    assert.notEqual(mesh.material[0],source[0]);
    assert.ok(Math.abs(source[0].shadingToonyFactor-.85)<1e-5);
  } else assert.equal(edge.skeleton,mesh.skeleton);
  const hips = mesh.skeleton.bones[0].position.clone();
  const before = mesh.skeleton.bones.map(x=>x.quaternion.clone());
  if(ext==='vrm') await model.addMotion(new File([data.vrma],'test.vrma'));
  const idx=model.actions.length-1;
  for(let i=0;i<50;i++){
    model.pose(.016,i*.016,idx,0);
    h.update({direction:[Math.sin(i*.1),.4,.82]});
    if(i===15) h.setPreset('sunset');
  }
  assert.ok(mesh.skeleton.bones.some((b,n)=>b.quaternion.angleTo(before[n])>1e-5));
  assert.ok(mesh.skeleton.bones[0].position.distanceTo(hips)>1e-5);
  h.dispose();assert.equal(mesh.material,source);
  model.dispose();
}
console.log('OK: presets, material arrays, shared geometry, face bake, fallback, restore, GLB and VRM + VRMA');
