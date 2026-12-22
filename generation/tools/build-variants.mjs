// 构建独立副本：B3b 校正、B5b 单处手修、缺模板/缺贴图回退样例；不覆盖干净初稿。
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { projectRoot } from '../src/node/deps.mjs';
import { loadConfigs, buildMapArtifacts, cleanOutput, assertSafeOutput } from '../src/node/pipeline.mjs';
import { writeJson, round } from '../src/node/util.mjs';

const configs = await loadConfigs();
const seed = configs.freeze.masterSeed;
const timings = {};

async function loadCorrections(path) {
  const data = JSON.parse(await readFile(join(projectRoot, path), 'utf8'));
  return data.corrections || [];
}

const b3bCorr = await loadCorrections(configs.freeze.corrections.b3b);
const b5bCorr = await loadCorrections(configs.freeze.corrections.b5b);

for (const [name, corrections] of [
  ['corrected-b3b', b3bCorr],
  ['corrected-b5b', b5bCorr],
]) {
  const outDir = assertSafeOutput(join(projectRoot, 'dist', name, 'kamakura'));
  await cleanOutput(outDir);
  const t = performance.now();
  const timing = {};
  const res = await buildMapArtifacts({
    mapId: 'kamakura',
    outDir,
    configs,
    corrections,
    masterSeed: seed,
    writeBase: true,
    writeStyled: true,
    writeViewer: true,
    timings: timing,
  });
  timings[name] = { ...timing, wallMs: round(performance.now() - t, 2), applied: res.sceneBase.corrections.applied.length, invalid: res.sceneBase.corrections.invalid.length };
}

const fbDir = assertSafeOutput(join(projectRoot, 'dist/fallback/kamakura'));
await cleanOutput(fbDir);
{
  const t = performance.now();
  const timing = {};
  const res = await buildMapArtifacts({
    mapId: 'kamakura',
    outDir: fbDir,
    configs,
    masterSeed: seed,
    writeBase: true,
    writeStyled: true,
    writeViewer: true,
    omitTemplateInViewer: true,
    omitTexture: true,
    timings: timing,
  });
  timings.fallback = { ...timing, wallMs: round(performance.now() - t, 2), localTexture: res.outputs.sceneObject.localTexture };
}
await writeJson(join(projectRoot, 'test-results/build-variants-timings.json'), timings);
console.log(JSON.stringify({ ok: true, timings }, null, 2));
