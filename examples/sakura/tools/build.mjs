import { build } from 'esbuild';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';

let code;
try {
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
  code = bundle.outputFiles[0].text;
} catch (err) {
  // 受限执行环境禁止 Node 匿名管道时，改由 esbuild 可执行文件落盘后再读入。
  if (process.platform !== 'win32') throw err;
  const bin = 'node_modules/@esbuild/win32-x64/esbuild.exe';
  const tmp = '.scratch/build-bundle.js';
  await mkdir('.scratch', { recursive: true });
  const run = spawnSync(
    bin,
    [
      'src/main.js',
      '--bundle',
      '--format=iife',
      '--target=es2021',
      '--minify',
      '--legal-comments=inline',
      '--charset=utf8',
      '--outfile=' + tmp,
    ],
    { stdio: 'ignore' }
  );
  if (run.status !== 0) throw err;
  code = await readFile(tmp, 'utf8');
}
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
    code.replace(/<\/script/gi, '<\\/script') +
    '</script>'
);
await mkdir('dist', { recursive: true });
await writeFile('dist/Sakurazawa.html', html);
console.log('Built dist/Sakurazawa.html', (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB');
