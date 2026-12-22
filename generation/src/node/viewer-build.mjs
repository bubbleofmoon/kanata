// 用 esbuild 把原生 JS/Three.js r180 离线查看器打成单个 HTML；数据与 GLB 内嵌，无外链资源。
import {readFile, writeFile, mkdir} from 'node:fs/promises';
import {join} from 'node:path';
import {findDepsRoot, loadEsbuild, projectRoot, repoRoot} from './deps.mjs';
import {sha256, sha256Text} from './util.mjs';

let bundlePromise;
export async function buildViewerBundle() {
  bundlePromise ??= (async () => {
    const esbuild = await loadEsbuild();
    const result = await esbuild.build({
      entryPoints: [join(projectRoot,'src/viewer/app.js')],
      bundle: true, minify: true, charset: 'utf8', target: 'es2022', format: 'iife',
      write: false, legalComments: 'inline', nodePaths: [findDepsRoot()],
    });
    return result.outputFiles[0].text;
  })();
  return bundlePromise;
}

export async function buildViewerHtml({
  scene,
  template,
  glbBase64 = null,
  chunks = null,
  dressingPlans = null,
  design = null,
  rules = null,
  extra = {},
}) {
  const [bundle, htmlTemplate, license, notice, threeLicense] = await Promise.all([
    buildViewerBundle(),
    readFile(join(projectRoot, 'src/viewer/index.html'), 'utf8'),
    readFile(join(repoRoot, 'LICENSE'), 'utf8'),
    readFile(join(repoRoot, 'NOTICE'), 'utf8'),
    readFile(join(findDepsRoot(), 'three/LICENSE'), 'utf8'),
  ]);
  const data = { scene, template, glbBase64, chunks, dressingPlans, design, rules, ...extra };
  let dataJson = JSON.stringify(data);
  dataJson = dataJson.replace(/</g, '\\u003c').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  const dataScript = `<script>window.__KANATA__=${dataJson};</script>`;
  const banner = `<!--\nRequired Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n${license}\n${notice}\nThree.js r180 (MIT):\n${threeLicense}\n-->`;
  const appScript = `<script>${bundle.replace(/<\/script/gi, '<\\/script')}</script>`;
  let html = htmlTemplate.replace('<!--data-->', () => dataScript);
  html = html.replace('<!--app-->', () => banner + '\n' + appScript);
  return html;
}

export async function writeViewerHtml(outDir, fileName, options) {
  await mkdir(outDir, { recursive: true });
  const html = await buildViewerHtml(options);
  const path = join(outDir, fileName);
  await writeFile(path, html, 'utf8');
  return { path, bytes: Buffer.byteLength(html), sha256: sha256Text(html) };
}
