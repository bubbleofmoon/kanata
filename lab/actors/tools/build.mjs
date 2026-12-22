import { execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, access, rm } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const LAB = join(dirname(fileURLToPath(import.meta.url)), '..');
const REPO = resolve(LAB, '..', '..');
const SAKURA = join(REPO, 'examples', 'sakura');
const NODE = process.execPath;
const ESBUILD = join(SAKURA, 'node_modules', '@esbuild', 'win32-x64', 'esbuild.exe');
const GENERATED_ASSETS = join(LAB, 'src', 'assets.generated.js');

function run(script, args = []) {
  execFileSync(NODE, [join(LAB, 'tools', script), ...args], { cwd: REPO, stdio: 'inherit' });
}

// 1) 生成所有自制资产与夹具（dist/ 在版本库外，可重建）
run('make-avatar.mjs');
run('make-stage.mjs');
run('make-ruler-stage.mjs');
run('make-mixed.mjs');
run('make-bad-samples.mjs');
run('filter-glb.mjs', [
  join(LAB, 'dist/filter/mixed-source.glb'),
  join(LAB, 'dist/filter/filtered.glb'),
  '--allow', 'idle,nod,wave',
  '--manifest', join(LAB, 'dist/filter/filtered.manifest.json'),
]);
run('filter-glb.mjs', [
  join(LAB, 'dist/filter/mixed-source.glb'),
  join(LAB, 'dist/filter/filtered-nomorph.glb'),
  '--allow', 'idle,nod,wave',
  '--prune-morph-targets',
  '--manifest', join(LAB, 'dist/filter/filtered-nomorph.manifest.json'),
]);

async function exists(p) {
  try {
    await access(p);
    return true;
  } catch {
    return false;
  }
}
async function b64(rel) {
  return (await readFile(join(LAB, rel))).toString('base64');
}
async function json(rel) {
  return JSON.parse(await readFile(join(LAB, rel), 'utf8'));
}

const ENTRIES = [
  {
    name: 'showcase',
    title: '离线 GLB 展示台 #67',
    async assets() {
      return {
        stageGlb: await b64('dist/stages/showcase-stage.glb'),
        stageMeta: await json('dist/stages/showcase-stage.meta.json'),
      };
    },
    noticeExtra:
      'Almighty Orbit 结构参考 https://github.com/founden-bot/almighty-orbit-threejs commit 5551c78635c0f3703109cfeb42fc88346da70e80。页面内嵌 KANATA 自制几何，另可导入单独附带许可的 Orbit 样例。',
  },
  {
    name: 'filter-viewer',
    title: '白名单 GLB 回读 #68',
    async assets() {
      return {
        filteredGlb: await b64('dist/filter/filtered.glb'),
        filteredManifest: await json('dist/filter/filtered.manifest.json'),
      };
    },
  },
  {
    name: 'mmd',
    title: 'MMD 本地标尺预演 #69',
    async assets() {
      return {
        rulerGlb: await b64('dist/stages/ruler-stage.glb'),
        rulerMeta: await json('dist/stages/ruler-stage.meta.json'),
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
  {
    name: 'avatar',
    title: '自制角色 VRM / GLB 回读 #52',
    async assets() {
      return {
        avatarVrm: await b64('dist/avatars/kanata-passenger.vrm'),
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
  {
    name: 'locomotion',
    title: '人形走停与足滑 #53',
    async assets() {
      return {
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
  {
    name: 'flower',
    title: '交花双人表演 #54',
    async assets() {
      return {
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
  {
    name: 'thirdperson',
    title: '坡地第三人称 #55',
    noticeExtra: 'ToonLab face bake\n'+await readFile(join(REPO,'examples/character-style/vendor/toonlab/LICENSE'),'utf8'),
    async assets() {
      return {
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
  {
    name: 'crowd',
    title: '路人外观与同屏开销 #56',
    async assets() {
      return {
        avatarGlb: await b64('dist/avatars/kanata-passenger.glb'),
        avatarMeta: await json('dist/avatars/kanata-passenger.meta.json'),
      };
    },
  },
];

const threeLicense = await readFile(join(SAKURA, 'node_modules/three/LICENSE'), 'utf8');
const projectLicense = await readFile(join(REPO, 'LICENSE'), 'utf8');

for (const entry of ENTRIES) {
  const htmlPath = join(LAB, 'src', entry.name + '.html');
  const jsPath = join(LAB, 'src', entry.name + '.js');
  if (!(await exists(htmlPath)) || !(await exists(jsPath))) {
    console.log('跳过尚未实现的入口:', entry.name);
    continue;
  }
  const assetMap = await entry.assets();
  // esbuild 在 Windows 沙箱内不能通过 Node 管道运行服务；直接调用原生 CLI，stdio 继承。
  await writeFile(GENERATED_ASSETS, 'export const assets = ' + JSON.stringify(assetMap) + ';\n');
  const bundleOut = join(LAB, 'dist', '.bundle-' + entry.name + '.js');
  await mkdir(join(LAB, 'dist'), { recursive: true });
  try {
    execFileSync(
      ESBUILD,
      [
        jsPath,
        '--bundle',
        '--format=iife',
        '--target=es2021',
        '--alias:three=' + join(SAKURA, 'node_modules/three/build/three.module.js'),
        '--minify',
        '--legal-comments=inline',
        '--charset=utf8',
        '--outfile=' + bundleOut,
      ],
      {
        cwd: REPO,
        stdio: 'inherit',
        env: { ...process.env, NODE_PATH: join(SAKURA, 'node_modules') },
      }
    );
  } finally {
    await rm(GENERATED_ASSETS, { force: true });
  }
  const bundle = { outputFiles: [{ text: await readFile(bundleOut, 'utf8') }] };
  await rm(bundleOut, { force: true });
  const template = await readFile(htmlPath, 'utf8');
  const notice =
    '<!--\nRequired Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)\n' +
    projectLicense +
    '\nThree.js ' +
    threeLicense +
    (entry.noticeExtra ? '\n' + entry.noticeExtra + '\n' : '\n') +
    '-->\n';
  const html =
    template.replace('<!--app-->', () => notice + '<script>' + bundle.outputFiles[0].text.replace(/<\/script/gi, '<\\/script') + '</script>');
  await mkdir(join(LAB, 'dist'), { recursive: true });
  const outFile = join(LAB, 'dist', entry.name + '.html');
  await writeFile(outFile, html);
  console.log('Built', 'lab/actors/dist/' + entry.name + '.html', (Buffer.byteLength(html) / 1024).toFixed(0) + ' KB');
}
