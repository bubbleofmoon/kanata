import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
export const PROD_ROOT = path.join(ROOT, 'production');

export function sha256Buffer(buf) {
  return crypto.createHash('sha256').update(buf).digest('hex');
}

export function sha256File(file) {
  return sha256Buffer(fs.readFileSync(file));
}

export function readJson(file) {
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

export function writeJson(file, value) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify(value, null, 2) + '\n', 'utf8');
}

export function writeText(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, text, 'utf8');
}

export function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    const out = {};
    for (const k of Object.keys(value).sort()) out[k] = canonicalize(value[k]);
    return out;
  }
  return value;
}

export function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

export function loadInputs({ inputDir = path.join(PROD_ROOT, 'inputs'), manifestPath = null, overridesPath = null, sceneRules = null } = {}) {
  const manifestFile = manifestPath ?? path.join(inputDir, 'source-manifest.json');
  const manifest = readJson(manifestFile);
  const results = { manifest, manifestPath: manifestFile, hashChecks: [], errors: [], inputs: {} };
  const resolveFile = (rel) => path.join(inputDir, rel);
  for (const f of manifest.snapshotFiles) {
    const full = resolveFile(f.file);
    if (!fs.existsSync(full)) {
      results.errors.push({ code: 'input-file-missing', id: f.id, file: f.file });
      results.hashChecks.push({ id: f.id, file: f.file, status: 'missing', expected: f.sha256, actual: null });
      continue;
    }
    const actual = sha256File(full);
    const ok = actual === f.sha256;
    results.hashChecks.push({ id: f.id, file: f.file, status: ok ? 'match' : 'mismatch', expected: f.sha256, actual });
    if (ok) {
      const ext = path.extname(full).toLowerCase();
      if (ext === '.json') results.inputs[f.id] = readJson(full);
    }
  }
  const kamakura = results.inputs['osm-route-snapshot'];
  const plateau = results.inputs['plateau-buildings-snapshot'];
  const terrain = results.inputs['kanagawa-terrain-snapshot'];
  if (!kamakura) results.errors.push({ code: 'missing-kamakura-json' });
  if (!plateau) results.errors.push({ code: 'missing-plateau-json' });
  if (!terrain) results.errors.push({ code: 'missing-terrain-json' });
  let overrides = null;
  const ovPath = overridesPath ?? path.join(inputDir, 'overrides.json');
  if (overridesPath === false) {
    overrides = null;
  } else if (ovPath && fs.existsSync(ovPath)) {
    try {
      overrides = readJson(ovPath);
      results.overridesPath = ovPath;
    } catch (e) {
      results.errors.push({ code: 'overrides-parse-error', message: String(e.message) });
    }
  }
  const rulesPath = path.join(inputDir, 'scene-rules.json');
  if (sceneRules == null && fs.existsSync(rulesPath)) {
    try {
      sceneRules = readJson(rulesPath);
    } catch (e) {
      results.errors.push({ code: 'scene-rules-parse-error', message: String(e.message) });
    }
  }
  return { ...results, kamakura, plateau, terrain, overrides, sceneRules };
}

export function deviceInfo() {
  const os = process.platform + ' ' + process.release.name + ' ' + process.arch;
  return {
    node: process.version,
    npm: process.env.npm_config_user_agent ?? null,
    os,
    platform: process.platform,
  };
}
