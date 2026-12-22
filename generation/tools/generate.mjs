// 干净输入一条命令构建：V
import { readdir, readFile, writeFile, mkdir } from 'node:fs/promises';
import { join, relative } from 'node:path';
import { parseArgs, hashFile, sha256Text, writeJson, stableStringify, round } from '../src/node/util.mjs';
import { projectRoot } from '../src/node/deps.mjs';
import {
  buildChunkArtifacts,
  buildMapArtifacts,
  buildSampleArtifacts,
  cleanOutput,
  computeDependencyVersions,
  loadConfigs,
  syncUnityInputs,
} from '../src/node/pipeline.mjs';

const args = parseArgs();
const configs = await loadConfigs();
const seed = configs.freeze.masterSeed;
const timings = { startedAt: new Date().toISOString(), maps: {} };

async function buildProof() {
  const t0 = performance.now();
  const tm = {};
  if (args.clean) {
    for (const dir of ['dist/kamakura', 'dist/kamakura-sample', 'dist/drawn']) {
      await cleanOutput(join(projectRoot, dir));
    }
  }
  await mkdir(join(projectRoot, 'dist'), { recursive: true });
  await mkdir(join(projectRoot, 'test-results'), { recursive: true });
  const only = args.only || null;

  let kamakuraFull = null;
  if (!only || only === 'kamakura' || only === 'all') {
    const t = performance.now();
    const fullTiming = {};
    kamakuraFull = await buildMapArtifacts({
      mapId: 'kamakura',
      outDir: join(projectRoot, 'dist/kamakura'),
      configs,
      masterSeed: seed,
      writeBase: true,
      writeStyled: true,
      writeViewer: true,
      timings: fullTiming,
    });
    tm.kamakura = { ...fullTiming, wallMs: round(performance.now() - t, 2) };
    const t2 = performance.now();
    const sampleTiming = {};
    const sample = await buildSampleArtifacts({
      full: kamakuraFull,
      configs,
      outDir: join(projectRoot, 'dist/kamakura-sample'),
      targetId: 'bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8',
      timings: sampleTiming,
    });
    tm.kamakuraSample = { ...sampleTiming, wallMs: round(performance.now() - t2, 2), objects: sample.objects.length, target: sample.target.id, initialView: sample.initialView };
  }
  let drawnFull = null;
  if (!only || only === 'drawn' || only === 'all') {
    const t = performance.now();
    const fullTiming = {};
    drawnFull = await buildMapArtifacts({
      mapId: 'drawn',
      outDir: join(projectRoot, 'dist/drawn'),
      configs,
      masterSeed: seed,
      writeBase: true,
      writeStyled: true,
      writeViewer: true,
      timings: fullTiming,
    });
    tm.drawn = { ...fullTiming, wallMs: round(performance.now() - t, 2) };
    const t2 = performance.now();
    const chunkTiming = {};
    const boundaryX = 27.0;
    const chunks = await buildChunkArtifacts({
      model: drawnFull.model,
      configs,
      outDir: join(projectRoot, 'dist/drawn/chunks'),
      boundaryX,
      masterSeed: seed,
      writeViewer: true,
      timings: chunkTiming,
    });
    tm.drawnChunks = {
      ...chunkTiming,
      wallMs: round(performance.now() - t2, 2),
      boundaryX,
      leftBuildingIds: chunks.sideMeta.left.ownedBuildingIds,
      rightBuildingIds: chunks.sideMeta.right.ownedBuildingIds,
      leftBytes: chunks.sideMeta.left.outputs.styledGlb.bytes,
      rightBytes: chunks.sideMeta.right.outputs.styledGlb.bytes,
    };
  }
  const unitySync = await syncUnityInputs(configs);
  tm.unitySync = { files: Object.keys(unitySync.manifest.files).length };
  tm.totalWallMs = round(performance.now() - t0, 2);
  timings.maps = tm;
  timings.finishedAt = new Date().toISOString();
  await writeJson(join(projectRoot, 'test-results/build-timings.json'), timings);

  // 产物清单（不含时间，便于同输入复建核对）。
  async function listFiles(dir) {
    const out = [];
    async function walk(d) {
      for (const e of await readdir(d, { withFileTypes: true })) {
        const p = join(d, e.name);
        if (e.isDirectory()) await walk(p);
        else {
          const buf = await readFile(p);
          out.push({
            path: relative(projectRoot, p).replaceAll('\\', '/'),
            bytes: buf.length,
            sha256: sha256Text(buf.toString('utf8')) === (await hashFile(p)) ? await hashFile(p) : await hashFile(p),
          });
        }
      }
    }
    await walk(dir);
    out.sort((a, b) => (a.path < b.path ? -1 : 1));
    return out;
  }
  const manifest = {
    schema: 'kanata.dist-manifest/1',
    generator: `${configs.freeze.generator}`,
    roundId: configs.freeze.roundId,
    masterSeed: seed,
    configHashes: configs.hashes,
    inputHashes: {
      ...Object.fromEntries(Object.entries(configs.inputs.kamakura.files).map(([k, v]) => [`kamakura/${k}`, v.sha256])),
      ...Object.fromEntries(Object.entries(configs.inputs.drawn.files).map(([k, v]) => [`drawn/${k}`, v.sha256])),
    },
    environment: computeDependencyVersions(),
    outputs: {},
  };
  for (const dir of ['dist/kamakura', 'dist/kamakura-sample', 'dist/drawn']) {
    try {
      manifest.outputs[dir] = await listFiles(join(projectRoot, dir));
    } catch {}
  }
  await writeFile(join(projectRoot, 'dist/manifest.json'), stableStringify(manifest, 2) + '\n', 'utf8');
  console.log(JSON.stringify({ ok: true, timings: tm, manifest: 'dist/manifest.json' }, null, 2));
}

try {
  await buildProof();
} catch (err) {
  console.error('生成失败：' + (err?.message || err));
  if (err.diagnostics) console.error(JSON.stringify(err.diagnostics, null, 2));
  process.exitCode = 1;
}
