import { build } from 'esbuild';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
const inputs = {
  'data/kamakura.json': '6a2a5f1d406dcd4a27b259d6d8c0a95a539c1b1dbecfb334ebba8f5b8165a193',
  'data/terrain.json': '69ec5886f061d29e0d555863c87142eef28c6fb4cacc34ec94fd90589a9970a3',
  'data/plateau.json': '91bbe32faf5d790055e77e79f57ad74341798d1da8624302a09c3c09a36424b0',
  'assets/earth.webp': 'd3fba2c77d2b8ea0bcd45d899e118f10e2de8e66acf2739ccdd3cd97394496ec',
};
for (const [file, hash] of Object.entries(inputs)) {
  const data = await readFile(file);
  if (createHash('sha256').update(data).digest('hex') !== hash)
    throw Error('Unexpected b384281 snapshot for ' + file);
}
const js = await build({
  entryPoints: ['src/app.js'],
  alias: { three: resolve('node_modules/three/build/three.module.js') },
  loader: { '.webp': 'dataurl', '': 'text' },
  bundle: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  minify: true,
  legalComments: 'inline',
});
const template = await readFile('src/index.html', 'utf8');
const notice = await Promise.all(
  ['../../NOTICE', '../../LICENSE', 'node_modules/three/LICENSE'].map((f) => readFile(f, 'utf8'))
);
const html = template.replace(
  '<!--app-->',
  () =>
    '<!--\n' +
    notice.join('\n') +
    '\n-->\n<script>' +
    js.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') +
    '</script>'
);
await mkdir('dist', { recursive: true });
await writeFile('dist/Kanata-Kamakura.html', html);
console.log(
  'Verified the four original data files. Built dist/Kanata-Kamakura.html,',
  Buffer.byteLength(html),
  'bytes.'
);
