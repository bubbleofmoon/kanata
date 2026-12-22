import { build } from 'esbuild';
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import {createHash} from 'node:crypto';
const notices=new Map();
for(const name of ['three',...(await readdir('node_modules/@pixiv')).filter(n=>n.startsWith('three-vrm')).map(n=>'@pixiv/'+n)]){
  const license=(await readFile('node_modules/'+name+'/LICENSE','utf8')).trim();
  if (!notices.has(license)) notices.set(license,[]);
  notices.get(license).push(name);
}
const credits='Required Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n'
  + await readFile('../../LICENSE','utf8')+'\n\n'
  + [...notices].map(([license,names])=>names.join(', ')+'\n'+license).join('\n\n')
  +'\n\nToonLab 0.5.1 (face shadow baker and dependencies)\n'+await readFile('vendor/toonlab/LICENSE','utf8');
const src = await readFile('showcase/index.html','utf8');
const css = await readFile('showcase/studio.css','utf8');
const result=await build({entryPoints:['showcase/studio.js'],bundle:true,write:false,minify:true,charset:'utf8',legalComments:'inline',target:'es2022',format:'iife',metafile:true});
const inputs=Object.keys(result.metafile.inputs);
if(inputs.filter(x=>x.endsWith('three.module.js')).length!==1)throw Error('Three.js dependency mismatch');
const html=src.replace('/*style*/',()=>css).replace('<!--studio-->',()=>
  '<!--\n'+credits+'\n-->\n<script>'+result.outputFiles[0].text.replace(/<\/script/gi,'<\\/script')+'</script>');
await mkdir('dist',{recursive:true});
await writeFile('dist/character-studio.html',html);
console.log('dist/character-studio.html',Buffer.byteLength(html),'bytes',createHash('sha256').update(html).digest('hex'));

// A drop-in ESM module can share the host copy of Three. Do not bundle a second renderer.
const library=await build({
  entryPoints:['src/index.js'],bundle:true,external:['three'],write:false,metafile:true,
  target:'es2022',format:'esm',charset:'utf8',legalComments:'inline',
  banner:{js:'/*!\nRequired Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n'
    +await readFile('../../LICENSE','utf8')+'\nToonLab face shadow baker and dependencies\n'
    +await readFile('vendor/toonlab/LICENSE','utf8')+'\n*/'}
});
const imports=Object.values(library.metafile.outputs).flatMap(o=>o.imports);
if(!imports.length || imports.some(i=>!i.external || i.path!=='three'))throw new Error('Portable module must only import three');
await writeFile('dist/kanata-character-style.mjs',library.outputFiles[0].contents);
console.log('dist/kanata-character-style.mjs',library.outputFiles[0].contents.length,'bytes · peer: three');
