// 公共工具：只读取本工作树既有依赖与只读数据，不写入 lab/geodata 之外。
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { dirname, resolve, relative } from 'node:path';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../../..');
export const LAB = resolve(ROOT, 'lab/geodata');
export const EVIDENCE = resolve(ROOT, process.env.KANATA_GEODATA_PREVIEW === '1'
  ? 'lab/geodata/test-results/local-evidence' : 'docs/evidence/geodata');
export const SAKURA = resolve(ROOT, 'examples/sakura');
export const req = createRequire(resolve(SAKURA, 'package.json'));
export const sharp = req('sharp');
export const esbuild = req('esbuild');
export const { chromium } = req('playwright-core');
export const threePath = resolve(SAKURA, 'node_modules/three/build/three.module.js');
export const threeLicensePath = resolve(SAKURA, 'node_modules/three/LICENSE');
export const esbuildBin = resolve(SAKURA, 'node_modules/@esbuild/win32-x64/esbuild.exe');
export const CHROME = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';

export const nowIso = () => new Date().toISOString();
export const round = (n, d = 3) => (Number.isFinite(n) ? Number(n.toFixed(d)) : n);
export const r3 = (n) => round(n, 3);
export const r4 = (n) => round(n, 4);
export const pct = (a, b) => (b ? round((100 * a) / b, 2) : null);

export async function ensureDir(p) {
  await mkdir(p, { recursive: true });
  return p;
}
export async function readJson(p) {
  return JSON.parse(await readFile(p, 'utf8'));
}
export async function writeJson(p, obj) {
  await ensureDir(dirname(p));
  await writeFile(p, JSON.stringify(obj, null, 2) + '\n');
  return p;
}
export async function writeText(p, text) {
  await ensureDir(dirname(p));
  await writeFile(p, text);
  return p;
}
export async function sha256Buffer(buf) {
  return createHash('sha256').update(buf).digest('hex');
}
export async function sha256File(p) {
  return sha256Buffer(await readFile(p));
}
export async function fileSize(p) {
  return (await stat(p)).size;
}

// 来源记录：把工具、真实输入、自制样例和分发限制分开。
export function provenance(overrides = {}) {
  return {
    checkedAt: nowIso(),
    workspace: 'lab/geodata',
    writeScope: ['lab/geodata/', 'docs/evidence/geodata/'],
    ...overrides,
  };
}
export function syntheticRecord(id, what, units, extra = {}) {
  return {
    id,
    kind: 'synthetic-self-made',
    label: '自制样例（非实测，不可冒充实测）',
    what,
    units,
    origin: '本次由 lab/geodata 脚本按固定种子生成',
    license: '项目自有代码生成，随仓库 LICENSE；不含第三方影像或模型',
    usage: '仅用于验证算法、报错路径与离线页面可检查性',
    ...extra,
  };
}
export function toolVersions() {
  const pkg = (p) => JSON.parse(requireJson(p));
  return {
    node: process.version,
    platform: process.platform,
    three: pkg(resolve(SAKURA, 'node_modules/three/package.json')).version,
    esbuild: esbuild.version,
    sharp: sharp.versions.sharp,
    playwrightCore: pkg(resolve(SAKURA, 'node_modules/playwright-core/package.json')).version,
    chromePath: CHROME,
  };
}
function requireJson(p) {
  return readFileSync(p, 'utf8');
}
export function licenses() {
  return {
    three: { version: '0.180.0', license: 'MIT', path: 'examples/sakura/node_modules/three/LICENSE' },
    esbuild: { version: '0.28.2', license: 'MIT', usage: '仅本机构建，不分发可执行文件' },
    sharp: {
      version: '0.35.6',
      license: 'Apache-2.0',
      usage: '仅本机像素读写；libvips 等随包依赖按各自许可，未随本仓库分发',
    },
    playwrightCore: {
      version: '1.66.1',
      license: 'Apache-2.0',
      usage: '仅本机自动化检查；复用本机 Chrome',
    },
    chrome: { usage: '本机只读浏览器，不下载、不登录、不分发' },
  };
}

// 可复现的伪随机。
export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
export function hashSeed(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

// 离线自包含 HTML：调用本地 esbuild 可执行文件（继承 stdio，避开受限管道），内联产物与许可。
export async function buildOfflineHtml({ entry, template, outFile, defines = {}, alias = {} }) {
  const scratch = await ensureDir(resolve(LAB, '.scratch'));
  const tmp = resolve(scratch, `bundle-${process.pid}-${Date.now()}.js`);
  const args = [
    entry,
    '--bundle',
    '--format=iife',
    '--target=es2022',
    '--minify',
    '--charset=utf8',
    '--legal-comments=inline',
    `--alias:three=${threePath}`,
    '--loader:.png=dataurl',
    '--loader:.webp=dataurl',
    '--loader:.json=json',
    `--outfile=${tmp}`,
  ];
  for (const [k, v] of Object.entries({ ...alias })) args.push(`--alias:${k}=${v}`);
  for (const [k, v] of Object.entries(defines)) {
    // 仅用于小型常量；大块数据请写 viewer-data 模块。
    args.push(`--define:${k}=${JSON.stringify(typeof v === 'string' ? v : JSON.stringify(v))}`);
  }
  const r = spawnSync(esbuildBin, args, { stdio: ['ignore', 'inherit', 'inherit'] });
  if (r.error) throw r.error;
  if (r.status !== 0) throw new Error('esbuild 构建失败，退出码 ' + r.status);
  const js = await readFile(tmp, 'utf8');
  await import('node:fs/promises').then((fs) => fs.rm(tmp, { force: true }));
  const tpl = await readFile(template, 'utf8');
  const [project, notice, three] = await Promise.all([
    readFile(resolve(ROOT, 'LICENSE'), 'utf8'),
    readFile(resolve(ROOT, 'NOTICE'), 'utf8'),
    readFile(threeLicensePath, 'utf8'),
  ]);
  const comment =
    '<!--\nKANATA 地图/影像试验离线页面（自制样例或明确标注来源）\n' +
    'KANATA LICENSE\n' +
    project +
    '\nNOTICE\n' +
    notice +
    '\nThree.js MIT\n' +
    three +
    '\n-->\n';
  const script = js.replace(/<\/script/gi, '<\\/script');
  const html = tpl.replace('<!--notice-->', () => comment).replace('<!--app-->', () => '<script>' + script + '</script>');
  await ensureDir(dirname(outFile));
  await writeFile(outFile, html);
  return { path: outFile, bytes: Buffer.byteLength(html) };
}

export async function launchChrome(extraArgs = []) {
  return chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--enable-webgl', ...extraArgs],
  });
}

// Keep an unavailable browser separate from a failed check in a running browser.
export async function runBrowserOrBlocked(label, fn) {
  let browser;
  try {
    browser = await launchChrome();
  } catch (e) {
    return {
      label,
      available: false,
      status: 'blocked-by-sandbox',
      reason: '浏览器未启动。' + String(e?.message || e).split('\n')[0],
      checks: null,
      note: '在普通本机终端运行同一 node 脚本可执行浏览器检查；本结果不把未运行的浏览器项记为通过。',
    };
  }
  try {
    const checks = await fn(browser);
    if (!checks?.checks || !Object.values(checks.checks).every(Boolean)) throw new Error(label + ' 有浏览器断言未通过 ' + JSON.stringify(checks?.checks));
    if (checks?.errors?.length || checks?.network?.length) throw new Error(label+' 网页检查失败 '+JSON.stringify(checks));
    return { label, available: true, status: 'executed', checks };
  } finally {
    await browser.close();
  }
}

export async function openOfflinePage(browser, file, { width = 1100, height = 700, query = '' } = {}) {
  const page = await browser.newPage({ viewport: { width, height }, offline: true });
  const errors = [];
  const network = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  page.on('request', (rq) => {
    if (/^https?:/i.test(rq.url())) network.push(rq.url());
  });
  const url = pathToFileURL(resolve(file)).href + query;
  await page.goto(url, { waitUntil: 'load' });
  await page.waitForFunction(() => document.body.classList.contains('ready'), null, { timeout: 30000 });
  return { page, errors, network };
}

export function rel(p) {
  return relative(ROOT, p).replaceAll('\\', '/');
}
export function fileUrl(p) {
  return pathToFileURL(p).href;
}

// 离线 HTML 静态核对：无外链、含许可、含自制标注、含脚本。
export async function inspectOfflineHtml(file, expect = []) {
  const html = await readFile(file, 'utf8');
  const external = [...html.matchAll(/(?:src|href)\s*=\s*["'](https?:)?\/\//gi)].map((m) => m[0]);
  const checks = {
    hasDoctype: /^<!doctype html>/i.test(html.trim()),
    hasInlineScript: /<script>/i.test(html),
    noExternalResources: external.length === 0,
    hasThreeLicense: /MIT/i.test(html),
    hasProjectLicense: /KANATA|彼方/.test(html),
    expectedStrings: expect.every((s) => html.includes(s)),
    bytes: Buffer.byteLength(html),
  };
  return { file: rel(file), external, checks };
}
