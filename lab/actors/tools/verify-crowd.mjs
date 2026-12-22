import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { loadGlbBytes, THREE, readGlbJson } from '../src/common.js';
import {
  STYLE_PRESETS,
  OUTFIT_PALETTES,
  bakeRecipe,
  resolveCrowdRecipe,
  buildCrowd,
  buildCrowdCharacter,
  updateCrowd,
  measureCrowdUpdate,
  crowdStaticStats,
  changeOutfit,
} from '../src/crowd-core.js';
import { renderScenePng } from './lib/software-render.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C05');
await mkdir(OUT, { recursive: true });
const avatarBytes = await readFile(join(LAB, 'dist/avatars/kanata-passenger.glb'));
const meta = JSON.parse(await readFile(join(LAB, 'dist/avatars/kanata-passenger.meta.json'), 'utf8'));
const rawJson = readGlbJson(avatarBytes);

const report = {
  source: {
    file: 'lab/actors/dist/avatars/kanata-passenger.glb',
    bytes: avatarBytes.length,
    sha256: meta.glb.sha256,
    baseHeightMeters: meta.heightMeters,
    bones: meta.jointCount,
    embeddedImages: rawJson.images?.length || 0,
    embeddedTextures: rawJson.textures?.length || 0,
    clothHasTexture: !!rawJson.materials.find((m) => m.name === 'Cloth')?.pbrMetallicRoughness?.baseColorTexture,
  },
  recipeDeterminism: null,
  outfitChange: null,
  counts: [],
  budget: null,
  visual: [],
  limits: [
    '未安装 Unity，也未下载 UMA 3.1.7 或任何 UMA 内容；UMA 配方、Unity 版本/管线、UMAGltfExporter 与 UnityGLTF 动画导出均未验证',
    '未在真实浏览器/目标设备测 GPU 绘制调用、内存与帧间隔（本机 DSH Windows 沙箱阻止 Chrome）；Node 侧给出 CPU 更新开销与静态图元统计',
    '路人为 KANATA 自制样件，非 UMA 衣橱；按停止条件建议首版保留少量固定外观（4 套）',
  ],
};

const baseGltf = await loadGlbBytes(new Uint8Array(avatarBytes));

// 1) 配方可保存、可复建
{
  const recipes = STYLE_PRESETS.map((p) => bakeRecipe(p));
  const saved = JSON.parse(JSON.stringify(recipes));
  const rebuilt = saved.map((r) => resolveCrowdRecipe(r, meta.heightMeters));
  const direct = recipes.map((r) => resolveCrowdRecipe(r, meta.heightMeters));
  const hashes = rebuilt.map((r) => r.hash);
  assert.deepEqual(hashes, direct.map((r) => r.hash), '同一配方重算应得到相同组合');
  assert.equal(new Set(hashes).size, recipes.length, '4 套配方应互不相同');
  // 种子配方同样稳定
  const seedA = bakeRecipe({ seed: 4242 });
  const seedB = bakeRecipe({ seed: 4242 });
  const seedC = bakeRecipe({ seed: 4243 });
  assert.deepEqual(seedA, seedB);
  assert.notEqual(seedA.recipeId, seedC.recipeId);
  report.recipeDeterminism = {
    presets: rebuilt.map((r) => ({ recipeId: r.recipeId, hash: r.hash, heightMeters: r.heightMeters, outfitId: r.outfitId, palette: r.materials.Cloth.color })),
    savedJsonBytes: JSON.stringify(saved).length,
    seeded: { a: seedA, bSame: JSON.stringify(seedA) === JSON.stringify(seedB), cId: seedC.recipeId },
  };
}

// 2) 换装不改变身份、路线与任务
{
  const chars = STYLE_PRESETS.map((p, i) => buildCrowdCharacter(baseGltf, bakeRecipe(p), i, { baseHeightMeters: meta.heightMeters }));
  const first = chars[0];
  const identityBefore = JSON.stringify(first.identity);
  const boneCountBefore = (() => {
    let n = 0;
    first.root.traverse((o) => {
      if (o.isSkinnedMesh && !n) n = o.skeleton.bones.length;
    });
    return n;
  })();
  const newRecipe = bakeRecipe({ seed: 777, styleId: 'student', outfitIndex: 2 });
  const oldResolved = first.recipe;
  changeOutfit(first, newRecipe, meta.heightMeters);
  const identityAfter = JSON.stringify(first.identity);
  let boneCountAfter = 0;
  let skinnedMeshes = 0;
  let hasMorph = false;
  first.root.traverse((o) => {
    if (o.isSkinnedMesh) {
      skinnedMeshes++;
      if (!boneCountAfter) boneCountAfter = o.skeleton.bones.length;
      if (o.morphTargetDictionary) hasMorph = true;
    }
  });
  report.outfitChange = {
    identityBefore,
    identityAfter,
    identityPreserved: identityBefore === identityAfter,
    boneCountBefore,
    boneCountAfter,
    skinnedMeshes,
    hasMorph,
    recipeBefore: { recipeId: oldResolved.recipeId, hash: oldResolved.hash, outfitId: oldResolved.outfitId },
    recipeAfter: { recipeId: first.recipe.recipeId, hash: first.recipe.hash, outfitId: first.recipe.outfitId },
    changed: oldResolved.hash !== first.recipe.hash,
  };
  assert.equal(identityBefore, identityAfter, '换装不应改变人物标识/路线/任务');
  assert.notEqual(oldResolved.hash, first.recipe.hash);
  assert.equal(boneCountBefore, boneCountAfter);
  assert.equal(skinnedMeshes, 4);
  assert.ok(hasMorph);
}

// 3) 同屏人数增量开销（0/1/4/8/16/24）
const recipes = STYLE_PRESETS.map((p) => bakeRecipe(p));
for (const count of [0, 1, 4, 8, 16, 24]) {
  const heapBefore = process.memoryUsage().heapUsed;
  const t0 = performance.now();
  const crowd = buildCrowd(baseGltf, count, { recipes, baseHeightMeters: meta.heightMeters });
  const buildMs = performance.now() - t0;
  const stats = crowdStaticStats(baseGltf, count);
  const measure = measureCrowdUpdate(crowd.characters, 120, 1 / 60);
  const heapAfter = process.memoryUsage().heapUsed;
  // 校验每个实例骨架与权重属性存在
  let allSkinnedValid = true;
  for (const ch of crowd.characters) {
    let found = 0;
    ch.root.traverse((o) => {
      if (o.isSkinnedMesh) {
        found++;
        if (o.skeleton.bones.length !== meta.jointCount) allSkinnedValid = false;
        if (!o.geometry.attributes.skinIndex || !o.geometry.attributes.skinWeight) allSkinnedValid = false;
      }
    });
    if (found !== 4) allSkinnedValid = false;
  }
  report.counts.push({
    count,
    buildMs,
    update: measure,
    static: stats,
    heapDeltaBytes: heapAfter - heapBefore,
    allSkinnedValid,
    recipeIds: crowd.recipes.map((r) => r.recipeId),
  });
  assert.ok(allSkinnedValid, '每个路人实例应保留 4 个蒙皮网格、24 关节与权重属性');
  assert.equal(stats.totalDrawCalls, 4 * count);
  assert.equal(stats.bonesPerCharacter, 24);
}

// 预算判断（仅按可见图元与 Node CPU 帧更新；GPU/真实浏览器未测）
{
  const target = report.counts.find((c) => c.count === 16);
  const budget = { targetCharacters: 16, drawCallsLimit: 80, cpuUpdateP95MsLimit: 5, bundleLimitKB: 1500 };
  const pass = {
    drawCalls: target.static.totalDrawCalls <= budget.drawCallsLimit,
    cpuUpdate: target.update.p95Ms <= budget.cpuUpdateP95MsLimit,
  };
  report.budget = { ...budget, observedAt16: { drawCalls: target.static.totalDrawCalls, triangles: target.static.totalTriangles, cpuUpdateP95Ms: target.update.p95Ms, heapDeltaBytes: target.heapDeltaBytes }, pass, gpuMeasured: false };
  assert.ok(pass.drawCalls && pass.cpuUpdate, '自制 16 人应在静态预算内');
}

// 4) 软件投影抽查：4 套固定外观
{
  const scene = new THREE.Scene();
  const crowd = buildCrowd(baseGltf, 4, { recipes, baseHeightMeters: meta.heightMeters, spacingX: 0.95, spacingZ: 0 });
  for (const ch of crowd.characters) ch.root.position.z = 0;
  crowd.characters.forEach((ch, i) => {
    ch.root.position.x = (i - 1.5) * 0.95;
    ch.root.position.z = 0;
  });
  scene.add(crowd.group);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.33, 0.39), side: THREE.DoubleSide })
  );
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  for (const ch of crowd.characters) updateCrowd([ch], 0.4);
  scene.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(32, 900 / 560, 0.05, 40);
  cam.position.set(0, 1.45, 4.4);
  cam.lookAt(new THREE.Vector3(0, 0.9, 0));
  cam.updateMatrixWorld(true);
  const png = renderScenePng(scene, cam, 900, 560, { background: [0.1, 0.12, 0.16] });
  const file = join(OUT, 'crowd-4-presets.png');
  await writeFile(file, png);
  report.visual.push({ file: file.replace(REPO + '\\', '').replace(REPO + '/', ''), recipes: crowd.recipes.map((r) => ({ recipeId: r.recipeId, heightMeters: r.heightMeters, outfitId: r.outfitId })) });
}

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      source: report.source,
      recipeDeterminism: report.recipeDeterminism,
      outfitChange: report.outfitChange,
      counts: report.counts.map((c) => ({
        count: c.count,
        buildMs: Number(c.buildMs.toFixed(2)),
        updateAvgMs: Number(c.update.avgMs.toFixed(3)),
        updateP95Ms: Number(c.update.p95Ms.toFixed(3)),
        drawCalls: c.static.totalDrawCalls,
        triangles: c.static.totalTriangles,
        vertices: c.static.totalVertices,
        heapDeltaKB: Math.round(c.heapDeltaBytes / 1024),
        allSkinnedValid: c.allSkinnedValid,
      })),
      budget: report.budget,
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
