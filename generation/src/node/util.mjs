// 通用工具：摘要、确定性随机、稳定序列化与命令行参数。
import { createHash } from 'node:crypto';
import { readFile, writeFile, mkdir, stat } from 'node:fs/promises';
import { dirname } from 'node:path';

export const sha256 = (data) => createHash('sha256').update(data).digest('hex');
export const sha256Text = (text) => sha256(Buffer.from(text, 'utf8'));
export async function hashFile(path) {
  return sha256(await readFile(path));
}
export const round = (v, digits = 6) => {
  const k = 10 ** digits;
  return Math.round(v * k) / k;
};
export const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
export const mix = (a, b, t) => a + (b - a) * t;
export const smoothstep = (v, lo, hi) => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const hypot2 = (x, z) => Math.sqrt(x * x + z * z);

export function hash32(text) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}
// 以稳定字符串为种子的确定性随机；每个地物独立派生，不依赖输入顺序。
export function rngFrom(...parts) {
  let state = hash32(parts.join('|')) || 0x9e3779b9;
  const next = () => {
    state |= 0;
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const r = (min = 0, max = 1) => min + (max - min) * next();
  r.next = next;
  r.int = (n) => Math.floor(next() * n);
  r.pick = (list) => list[Math.floor(next() * list.length)];
  return r;
}

export function stableStringify(value, indent = 2) {
  const sort = (v) => {
    if (Array.isArray(v)) return v.map(sort);
    if (v && typeof v === 'object') {
      return Object.fromEntries(
        Object.keys(v)
          .sort()
          .map((k) => [k, sort(v[k])])
      );
    }
    return v;
  };
  return JSON.stringify(sort(value), null, indent);
}

export async function readJson(path) {
  return JSON.parse(await readFile(path, 'utf8'));
}
export async function writeJson(path, value, stable = false) {
  await mkdir(dirname(path), { recursive: true });
  const text = (stable ? stableStringify(value) : JSON.stringify(value, null, 2)) + '\n';
  await writeFile(path, text, 'utf8');
}
export async function ensureDir(path) {
  await mkdir(path, { recursive: true });
}

export async function fileInfo(path) {
  try {
    const s = await stat(path);
    return { bytes: s.size, sha256: await hashFile(path) };
  } catch {
    return null;
  }
}

export function parseArgs(argv = process.argv.slice(2)) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith('--')) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next === undefined || next.startsWith('--')) args[key] = true;
      else {
        args[key] = next;
        i++;
      }
    } else args._.push(a);
  }
  return args;
}

export function sRGBToLinear(c) {
  const v = c / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}
export function hexToLinear(hex) {
  const n = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex;
  return [sRGBToLinear((n >> 16) & 255), sRGBToLinear((n >> 8) & 255), sRGBToLinear(n & 255)];
}
export function hexToSrgb(hex) {
  const n = typeof hex === 'string' ? parseInt(hex.replace('#', ''), 16) : hex;
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
