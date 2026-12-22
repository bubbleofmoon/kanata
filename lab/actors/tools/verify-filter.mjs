import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import { describeGlb, validateGlbStructure, parseGlb, sha256 } from './lib/glb.mjs';
import { loadGlbBytes, THREE } from '../src/common.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C17');
await mkdir(OUT, { recursive: true });
const sourceBytes = await readFile(join(LAB, 'dist/filter/mixed-source.glb'));
const filteredBytes = await readFile(join(LAB, 'dist/filter/filtered.glb'));
const nomorphBytes = await readFile(join(LAB, 'dist/filter/filtered-nomorph.glb'));
const sourceMeta = JSON.parse(await readFile(join(LAB, 'dist/filter/mixed-source.meta.json'), 'utf8'));
const manifest = JSON.parse(await readFile(join(LAB, 'dist/filter/filtered.manifest.json'), 'utf8'));
const noMorphManifest = JSON.parse(await readFile(join(LAB, 'dist/filter/filtered-nomorph.manifest.json'), 'utf8'));

const report = {
  source: null,
  filtered: null,
  nomorph: null,
  reproducibility: null,
  webReadbackNode: null,
  limits: [
    '未下载、未读取 DeepFish 混合文件（用户禁止且环境离线）；导出器仅用 KANATA 自造混合样本实测',
    '本机 DSH Windows 沙箱阻止 Chrome，独立网页 UI 的切换/恢复未在真实浏览器实测；filter-viewer.html 已构建，Node 用同一 Three r180 加载器验证',
    '许可清单仅为自制合成数据；若将来对获准的上游文件运行，仍须逐件核对模型、贴图、动作许可与署名',
  ],
};

// 1) 源混合样本确实包含未获准内容
const srcDesc = describeGlb(sourceBytes, 'mixed-source.glb');
const src = parseGlb(sourceBytes);
const srcExtrasText = JSON.stringify(src.json.extras || {});
const sourceForbidden = ['victory', 'newOutfit', 'summon', 'heroes'];
assert.deepEqual(srcDesc.animationNames, ['idle', 'nod', 'wave', ...sourceForbidden]);
assert.equal(srcDesc.morphWeightChannels, 5);
assert.equal(srcDesc.externalUris.length, 2);
assert.ok(srcDesc.extensionsUsed.includes('KHR_audio_emitter'));
assert.equal(validateGlbStructure(sourceBytes).ok, true);
assert.ok(/borrowedVideos/.test(srcExtrasText) && /voiceClips/.test(srcExtrasText));
report.source = {
  bytes: sourceBytes.length,
  sha256: sha256(sourceBytes),
  animations: srcDesc.animationNames,
  morphWeightChannels: srcDesc.morphWeightChannels,
  morphTargets: srcDesc.meshes.map((m) => m.morphTargets),
  externalUris: srcDesc.externalUris,
  extensionsUsed: srcDesc.extensionsUsed,
  skinJoints: srcDesc.skins[0].joints,
  hasForbiddenExtras: true,
};

// 2) 重跑导出器，核对可复现
const recheckOut = join(REPO, '.scratch', 'filter-recheck.glb');
const recheckManifest = join(REPO, '.scratch', 'filter-recheck.manifest.json');
execFileSync(
  process.execPath,
  [
    join(LAB, 'tools/filter-glb.mjs'),
    join(LAB, 'dist/filter/mixed-source.glb'),
    recheckOut,
    '--allow', 'idle,nod,wave',
    '--manifest', recheckManifest,
  ],
  { cwd: REPO, stdio: 'ignore' }
);
const recheckBytes = await readFile(recheckOut);
assert.equal(sha256(recheckBytes), sha256(filteredBytes), '同一输入重复导出应得到相同字节');
report.reproducibility = { sameSha: sha256(recheckBytes) === sha256(filteredBytes), sha256: sha256(filteredBytes), bytes: filteredBytes.length };

// 3) 解析导出物：白名单、剔除项、蒙皮与形态键
function inspectFiltered(bytes, label, expectMorph) {
  const desc = describeGlb(bytes, label);
  const parsed = parseGlb(bytes);
  const jsonText = JSON.stringify(parsed.json);
  const struct = validateGlbStructure(bytes);
  assert.ok(struct.ok, label + ' 结构应有效');
  assert.deepEqual(desc.animationNames, ['idle', 'nod', 'wave']);
  for (const bad of sourceForbidden) assert.ok(!jsonText.includes(bad), label + ' 不应残留 ' + bad);
  assert.equal(desc.morphWeightChannels, 0, label + ' 不应有形态键权重轨道');
  assert.equal(desc.externalUris.length, 0, label + ' 不应有外部 URI');
  assert.ok(!(parsed.json.extensionsUsed || []).length, label + ' 不应保留音频扩展');
  assert.ok(!parsed.json.extensions, label + ' 根扩展应清理');
  assert.equal((parsed.json.buffers || []).length, 1);
  assert.equal(parsed.json.buffers[0].uri, undefined);
  assert.equal((parsed.json.images || []).length, 1);
  assert.equal(parsed.json.images[0].uri, undefined);
  assert.ok(parsed.json.images[0].bufferView >= 0);
  assert.equal(desc.skins.length, 1);
  assert.equal(desc.skins[0].joints, 4);
  assert.ok(desc.meshes.every((m) => m.skinned));
  assert.equal(desc.meshes[0].morphTargets, expectMorph ? 2 : 0);
  for (const anim of parsed.json.animations) {
    for (const ch of anim.channels) assert.notEqual(ch.target.path, 'weights');
  }
  assert.ok(!/audio|voice|lip|video|sound|borrowed/i.test(jsonText), label + ' 不应残留媒体/口音字段');
  // 安全标注仍保留
  assert.equal(parsed.json.extras?.safeNote, 'keep-me');
  // 仅指向外部借用贴图的未用材质已移除，内嵌贴图材质保留
  const matExternal = (parsed.json.materials || []).find((m) => m.name === 'BorrowedExternalMat');
  assert.ok(!matExternal, label + ' 应移除仅含外部贴图的未用材质');
  const matMain = parsed.json.materials.find((m) => m.name === 'CharacterMat');
  assert.ok(matMain.pbrMetallicRoughness.baseColorTexture);
  return {
    label,
    bytes: bytes.length,
    sha256: sha256(bytes),
    structure: struct,
    animations: desc.animationNames,
    channelPaths: [...new Set((parsed.json.animations || []).flatMap((a) => a.channels.map((c) => c.target.path)))],
    morphWeightChannels: desc.morphWeightChannels,
    morphTargets: desc.meshes.map((m) => m.morphTargets),
    morphTargetNames: desc.meshes[0].morphTargetNames,
    externalUris: desc.externalUris,
    extensionsUsed: desc.extensionsUsed || [],
    images: (parsed.json.images || []).length,
    buffers: parsed.json.buffers.length,
    materials: parsed.json.materials.map((m) => m.name),
    extras: parsed.json.extras,
    skinJoints: desc.skins[0].joints,
  };
}
report.filtered = {
  inspection: inspectFiltered(filteredBytes, 'filtered.glb', true),
  manifest: {
    checks: manifest.checks,
    pass: manifest.pass,
    removedAnimations: manifest.removedAnimations,
    removedMorphWeightChannels: manifest.removedMorphWeightChannels,
    removedExternalImages: manifest.removedExternalImages,
    removedExternalBuffers: manifest.removedExternalBuffers,
    removedExtensions: manifest.removedExtensions,
    removedMaterials: manifest.removedMaterials,
    strippedExtras: manifest.strippedExtras,
    sourceSha: manifest.source.sha256,
    outputSha: manifest.output.sha256,
  },
};
assert.ok(manifest.pass);
assert.equal(manifest.output.sha256, report.filtered.inspection.sha256);
assert.deepEqual(manifest.removedAnimations.map((a) => a.name), sourceForbidden);
assert.equal(manifest.removedMorphWeightChannels.length, 1);
assert.equal(manifest.removedExternalImages.length, 1);
assert.equal(manifest.removedExternalBuffers.length, 1);
report.nomorph = {
  inspection: inspectFiltered(nomorphBytes, 'filtered-nomorph.glb', false),
  manifest: { checks: noMorphManifest.checks, pass: noMorphManifest.pass, prunedMorphTargets: noMorphManifest.prunedMorphTargets },
};
assert.ok(noMorphManifest.pass);
assert.equal(report.nomorph.inspection.morphTargets[0], 0);

// 4) 独立回读（Three r180 加载器，与网页同一版本）：基础动作切换与恢复
{
  const gltf = await loadGlbBytes(new Uint8Array(filteredBytes));
  const clipNames = gltf.animations.map((c) => c.name);
  assert.deepEqual(clipNames, ['idle', 'nod', 'wave']);
  let skinned = null;
  let morphMesh = null;
  gltf.scene.traverse((o) => {
    if (o.isSkinnedMesh && !skinned) skinned = o;
    if (o.isMesh && o.morphTargetDictionary) morphMesh = o;
  });
  assert.ok(skinned && skinned.skeleton.bones.length === 4);
  assert.ok(morphMesh && Object.keys(morphMesh.morphTargetDictionary).sort().join(',') === 'angry,smile');
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  for (const c of gltf.animations) {
    const a = mixer.clipAction(c);
    a.loop = THREE.LoopRepeat;
    actions[c.name] = a;
  }
  const bones = skinned.skeleton.bones;
  const evaluate = (name, t) => {
    for (const [n, a] of Object.entries(actions)) {
      if (n === name) {
        a.reset();
        a.setEffectiveWeight(1);
        a.play();
      } else a.stop();
    }
    mixer.setTime(t);
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    return bones.map((b) => b.matrixWorld.toArray());
  };
  const sequence = [];
  for (const clip of ['idle', 'nod', 'wave', 'idle']) {
    const duration = actions[clip].getClip().duration;
    const initial = evaluate(clip, 0);
    let finite = true,
      maxDelta = 0;
    const changed = new Set();
    for (let s = 1; s <= 60; s++) {
      const now = evaluate(clip, (s / 60 * 1) % duration);
      now.forEach((m, bi) => {
        m.forEach((v, k) => {
          if (!Number.isFinite(v)) finite = false;
          const d = Math.abs(v - initial[bi][k]);
          if (d > maxDelta) maxDelta = d;
          if (d > 1e-4) changed.add(bi);
        });
      });
    }
    // 恢复 idle 0 秒与初始 idle 对比（切换后复位）
    if (clip === 'idle' && sequence.length === 3) {
      const idle0 = evaluate('idle', 0);
      let restoreMax = 0;
      idle0.forEach((m, bi) => m.forEach((v, k) => (restoreMax = Math.max(restoreMax, Math.abs(v - sequence[0].initialIdle[bi][k])))));
      sequence.push({ clip, duration, samples: 60, joints: bones.length, changedJoints: changed.size, finite, maxDelta, restoreMax });
    } else {
      sequence.push({ clip, duration, samples: 60, joints: bones.length, changedJoints: changed.size, finite, maxDelta, initialIdle: sequence.length === 0 ? initial : undefined });
    }
    assert.ok(finite, clip + ' 关节矩阵应有限');
    assert.ok(changed.size > 0, clip + ' 应有动作变化');
  }
  const last = sequence[sequence.length - 1];
  assert.ok(last.restoreMax < 1e-6, '切换回 idle 后姿势应恢复');
  report.webReadbackNode = {
    threeVersion: THREE.REVISION,
    clips: clipNames,
    joints: bones.length,
    morphTargets: Object.keys(morphMesh.morphTargetDictionary).sort(),
    sequence: sequence.map((s) => ({ clip: s.clip, duration: s.duration, samples: s.samples, changedJoints: s.changedJoints, finite: s.finite, maxDelta: s.maxDelta, restoreMax: s.restoreMax })),
    restoredToIdle: true,
  };
  assert.equal(sequence.length, 4);
}

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      source: report.source,
      filtered: { inspection: report.filtered.inspection, manifestSummary: { checks: manifest.checks, pass: manifest.pass, removedAnimations: manifest.removedAnimations.map((a) => a.name), removedWeightChannels: manifest.removedMorphWeightChannels.length, removedExternalImages: manifest.removedExternalImages.length, removedExternalBuffers: manifest.removedExternalBuffers.length, removedExtensions: manifest.removedExtensions, strippedExtras: manifest.strippedExtras } },
      nomorph: { morphTargets: report.nomorph.inspection.morphTargets, pass: noMorphManifest.pass },
      reproducibility: report.reproducibility,
      webReadbackNode: report.webReadbackNode,
      limits: report.limits,
    },
    null,
    2
  )
);
