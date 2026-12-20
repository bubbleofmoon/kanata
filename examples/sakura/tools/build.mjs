import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';

const bundle = await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'iife',
  target: 'es2021',
  minify: true,
  write: false,
  legalComments: 'inline',
  charset: 'utf8',
});
const template = await readFile('src/index.html', 'utf8');
const three = await readFile('node_modules/three/LICENSE', 'utf8');
const project = await readFile('../../LICENSE', 'utf8');
const notice =
  'Required Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n' +
  project +
  '\nThree.js\n' +
  three;
const html = template.replace(
  '<!--app-->',
  () =>
    '<!--\n' +
    notice +
    '\n-->\n<script>' +
    bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script>'
);
await mkdir('dist', { recursive: true });
await writeFile('dist/Sakurazawa.html', html);
console.log('Built dist/Sakurazawa.html', (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB');
