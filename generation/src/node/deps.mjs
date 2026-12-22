// 依赖定位：优先使用 generation/node_modules；本工作树复用 examples/sakura 已安装且锁定版本的依赖，只读。
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
export const repoRoot = resolve(projectRoot, '..');

export function findDepsRoot() {
  const candidates = [
    process.env.KANATA_DEPS,
    join(projectRoot, 'node_modules'),
    join(repoRoot, 'examples', 'sakura', 'node_modules'),
  ].filter(Boolean);
  for (const dir of candidates) {
    if (existsSync(join(dir, 'three')) && existsSync(join(dir, 'esbuild'))) return dir;
  }
  throw new Error(
    '未找到锁定依赖目录。请在 generation 运行 npm ci，或保留 examples/sakura/node_modules（Three.js 0.180.0 / esbuild 0.28.2 / playwright-core 1.66.1 / sharp 0.35.6）。'
  );
}

export function depsRequire() {
  const root = findDepsRoot();
  return createRequire(join(root, 'noop.js'));
}

export async function loadEsbuild() {
  return import(pathToFileURL(depsRequire().resolve('esbuild')).href);
}
export async function loadPlaywright() {
  const root = findDepsRoot();
  const m = await import(pathToFileURL(join(root, 'playwright-core', 'index.mjs')).href);
  if (m.chromium) return m;
  return m.default || m;
}
export function loadSharp() {
  return depsRequire()('sharp');
}
export function ffmpegPath() {
  return depsRequire()('@ffmpeg-installer/ffmpeg').path;
}
