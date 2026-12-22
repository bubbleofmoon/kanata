import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const STORY = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(STORY, '..', '..');
const ESBUILD = join(REPO, 'examples', 'sakura', 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe');
const args = process.argv.slice(2);
let source = join(STORY, 'content', 'flowers.story');
let outDir = join(STORY, 'dist');
let only = null;
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--source') source = resolve(args[++i]);
  else if (args[i] === '--out-dir') outDir = resolve(args[++i]);
  else if (args[i] === '--only') only = args[++i];
  else throw new Error('未知参数: ' + args[i]);
}

const { compileFile, preflight } = await import('./compiler.mjs');
const { finalizeCompiled } = await import('./compile.mjs');
const { CONTENT_VERSION, SAVE_SCHEMA_VERSION } = await import('../src/versions.js');

const compiled = finalizeCompiled(await compileFile(source), CONTENT_VERSION);
const check = preflight(compiled);
if (!check.ok) {
  console.error(JSON.stringify(check, null, 2));
  process.exit(1);
}
await mkdir(outDir, { recursive: true });
await writeFile(join(outDir, 'story.json'), JSON.stringify(compiled, null, 2));

const fixtures = {
  corrupt: await readFile(join(STORY, 'fixtures/corrupt-save.txt'), 'utf8'),
  v1: await readFile(join(STORY, 'fixtures/old-save-v1.json'), 'utf8'),
  missing: await readFile(join(STORY, 'fixtures/missing-character-save.json'), 'utf8'),
};
const assetMaps = {
  branches: { storyJson: compiled, contentVersion: CONTENT_VERSION, saveSchemaVersion: SAVE_SCHEMA_VERSION },
  save: { storyJson: compiled, contentVersion: CONTENT_VERSION, saveSchemaVersion: SAVE_SCHEMA_VERSION, fixtures },
};
const entries = ['branches', 'save'].filter((n) => !only || only === n);
const projectLicense = await readFile(join(REPO, 'LICENSE'), 'utf8');
const generated = join(STORY, 'src', 'assets.generated.js');

for (const name of entries) {
  const htmlPath = join(STORY, 'src', name + '.html');
  const jsPath = join(STORY, 'src', name + '.js');
  await writeFile(generated, 'export const assets = ' + JSON.stringify(assetMaps[name]) + ';\n');
  const bundleOut = join(outDir, '.bundle-' + name + '.js');
  try {
    execFileSync(
      ESBUILD,
      [jsPath, '--bundle', '--format=iife', '--target=es2021', '--minify', '--legal-comments=inline', '--charset=utf8', '--outfile=' + bundleOut],
      { cwd: REPO, stdio: 'inherit' }
    );
  } finally {
    await rm(generated, { force: true });
  }
  const bundle = await readFile(bundleOut, 'utf8');
  await rm(bundleOut, { force: true });
  const template = await readFile(htmlPath, 'utf8');
  const notice = '<!--\nRequired Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n' + projectLicense + '\n-->\n';
  const html = template.replace('<!--app-->', () => notice + '<script>' + bundle.replace(/<\/script/gi, '<\\/script') + '</script>');
  const outFile = join(outDir, name + '.html');
  await writeFile(outFile, html);
  console.log('Built', outFile.replace(REPO + '\\', '').replace(REPO + '/', ''), (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB');
}
