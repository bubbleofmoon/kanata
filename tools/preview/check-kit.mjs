// Import the packed module and the documented adapter into a minimal third-party Three host.
import {createRequire} from 'node:module';
import {readFile} from 'node:fs/promises';
import {resolve,dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';

const root=resolve(dirname(fileURLToPath(import.meta.url)),'../..');
const kit=resolve(process.argv[2]||join(root,'dist/彼方-人物风格模板'));
const project=join(root,'examples/character-style');
const req=createRequire(join(project,'package.json'));
const {build}=req('esbuild');
const {chromium}=req('playwright-core');
const files=JSON.parse(await readFile(join(kit,'manifest.json'),'utf8'));
for (const f of files) {
  const a=await readFile(join(kit,f.name));
  assert.equal(f.bytes,a.length);
  assert.equal(f.sha256,createHash('sha256').update(a).digest('hex'));
}
const doc=await readFile(join(kit,'使用说明.md'),'utf8');
const example=doc.split(String.fromCharCode(96).repeat(3)+'js')[1].split(String.fromCharCode(96).repeat(3))[0];
const source=example+`
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
window.renderSample=async(bytes,docs)=>{
  const char=(await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer,'')).scene;
  const scene=new THREE.Scene(), renderer=new THREE.WebGLRenderer({preserveDrawingBuffer:true});
  const camera=new THREE.PerspectiveCamera(39,1,.05,25);
  renderer.setSize(400,400);
  document.body.append(renderer.domElement);
  const light=new THREE.DirectionalLight(0xffeecc,1.7);
  light.position.set(1,3,2);
  scene.add(light,light.target,new THREE.HemisphereLight(0xffffff,0x555555,1.2));
  const group=new THREE.Group();
  group.add(char);scene.add(group);
  const bounds=new THREE.Box3().setFromObject(group);
  const mid=bounds.getCenter(new THREE.Vector3());
  camera.position.copy(mid);camera.position.z+=bounds.getSize(new THREE.Vector3()).y*1.72;
  camera.lookAt(mid);
  const sources=[];
  group.traverse(m=>{if(m.isMesh)sources.push([m,m.geometry,m.material])});
  const look=attachLook(group);
  const frames=[];
  for(const json of docs){
    look.applyJson(json);
    look.update(light,renderer.domElement);
    renderer.render(scene,camera);
    frames.push(renderer.domElement.toDataURL());
  }
  const report=look.report;
  look.showOriginal(true);
  look.dispose();
  const restored=sources.every(([m,g,b])=>m.geometry===g&&m.material===b);
  renderer.dispose();
  return {three:THREE.REVISION,faceBake:report.face,slots:report.slots.length,pictures:new Set(frames).size,restored};
};
`;
const bundle=await build({stdin:{contents:source,resolveDir:kit},nodePaths:[join(project,'node_modules')],bundle:true,write:false,format:'iife',metafile:true});
assert.equal(Object.keys(bundle.metafile.inputs).filter(f=>f.endsWith('three.module.js')).length,1);
assert(!Object.keys(bundle.metafile.inputs).some(f=>f.includes('character-style/src/') || f.includes('@pixiv/')));
const browser=await chromium.launch(process.env.CHROME_PATH?{executablePath:process.env.CHROME_PATH}:{channel:'chrome'});
try{
 const page=await browser.newPage({offline:true});
 const errors=[];
 page.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 page.on('console',c=>{if(c.type()==='error')errors.push(c.text().slice(0,300))});
 page.on('pageerror',e=>errors.push(e.message));
 await page.addScriptTag({content:bundle.outputFiles[0].text});
 const model=await readFile(join(kit,'样例/kanata-passenger.glb'));
 const presets=await Promise.all(['daylight','sunset','moon'].map(k=>readFile(join(kit,'presets',k+'.json'),'utf8')));
 const rendered=await page.evaluate(([bytes,docs])=>window.renderSample(bytes,docs),[Array.from(model),presets]);
 console.log(JSON.stringify({browser:browser.version(),files:files.length,...rendered,errors}));
 assert.deepEqual(errors,[]);
 assert(rendered.faceBake&&rendered.three==='180'&&rendered.pictures===3&&rendered.restored);
}finally{await browser.close()}
