import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import {
  describeGlb,
  validateGlbStructure,
  parseGlb,
  readAccessor,
} from './lib/glb.mjs';
import { renderScenePng } from './lib/software-render.mjs';
import {
  THREE,
  loadGlbBytes,
  readGlbJson,
  createMToonRig,
  makeSpringRig,
} from '../src/common.js';
import {
  applyAvatarPose,
  setAvatarMorph,
  getFaceMesh,
  findBone,
  setAvatarYaw,
  AVATAR_CAMERAS,
  AVATAR_POSES,
} from '../src/avatar-core.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C01');
const AVATAR_DIR = join(LAB, 'dist', 'avatars');
await mkdir(OUT, { recursive: true });

const report = {
  files: {},
  structure: {},
  skinWeights: null,
  vrm: null,
  glb: null,
  sampling: [],
  poses: {},
  visual: { kind: 'node-software-render (non-WebGL)', files: [] },
  limits: [
    '未使用 VRoid AvatarSample A 或 pixiv three-vrm 运行时（当前离线，未下载库或样例）',
    '本机 DSH Windows 沙箱阻止 Chrome 创建命名管道，真实浏览器截图与 GPU 穿透检查未测',
    '未安装 Unity/Blender，未做外部编辑器重开验证',
    'MToon 为本地简化两段着色预览，非官方 three-vrm 实现',
  ],
};

const vrmBytes = await readFile(join(AVATAR_DIR, 'kanata-passenger.vrm'));
const glbBytes = await readFile(join(AVATAR_DIR, 'kanata-passenger.glb'));
const pngBytes = await readFile(join(AVATAR_DIR, 'textures', 'cloth.png'));
const meta = JSON.parse(await readFile(join(AVATAR_DIR, 'kanata-passenger.meta.json'), 'utf8'));
report.files = {
  vrm: { bytes: vrmBytes.length, sha256: describeGlb(vrmBytes).sha256 },
  glb: { bytes: glbBytes.length, sha256: describeGlb(glbBytes).sha256 },
  png: { bytes: pngBytes.length },
  metaBytes: JSON.stringify(meta).length,
};
assert.equal(report.files.vrm.sha256, meta.vrm.sha256);
assert.equal(report.files.glb.sha256, meta.glb.sha256);
assert.ok(pngBytes.length > 0);

const vrmDesc = describeGlb(vrmBytes, 'kanata-passenger.vrm');
const glbDesc = describeGlb(glbBytes, 'kanata-passenger.glb');
const vrmStruct = validateGlbStructure(vrmBytes);
const glbStruct = validateGlbStructure(glbBytes);
report.structure = { vrm: vrmDesc, glb: glbDesc, vrmValid: vrmStruct, glbValid: glbStruct };
assert.ok(vrmStruct.ok && glbStruct.ok);
assert.equal(vrmDesc.skins.length, 1);
assert.equal(vrmDesc.skins[0].joints, 24);
assert.equal(glbDesc.skins[0].joints, 24);
assert.deepEqual(vrmDesc.animationNames, ['Idle', 'Walk']);
assert.deepEqual(glbDesc.animationNames, ['Idle', 'Walk']);
assert.equal(vrmDesc.externalUris.length, 0);
assert.equal(glbDesc.externalUris.length, 0);
assert.ok(vrmDesc.extensionsUsed.includes('VRMC_vrm'));
assert.ok(vrmDesc.extensionsUsed.includes('VRMC_materials_mtoon'));
assert.ok(vrmDesc.extensionsUsed.includes('VRMC_springBone'));
assert.deepEqual(glbDesc.extensionsUsed, []);
assert.deepEqual(vrmDesc.meshes[1].morphTargetNames, ['blink', 'happy']);
assert.deepEqual(glbDesc.meshes[1].morphTargetNames, ['blink', 'happy']);

const vrmParsed = parseGlb(vrmBytes);
const glbParsed = parseGlb(glbBytes);
// 贴图内嵌字节与本地 PNG 一致
const img = vrmParsed.json.images[0];
const imgView = vrmParsed.json.bufferViews[img.bufferView];
const embeddedPng = vrmParsed.bin.subarray(imgView.byteOffset || 0, (imgView.byteOffset || 0) + imgView.byteLength);
assert.ok(Buffer.compare(embeddedPng, pngBytes) === 0, '内嵌贴图应与本地 PNG 相同');

// 蒙皮权重与顶点边界
function checkSkinWeights(parsed, label) {
  const { json, bin } = parsed;
  const joints = json.skins[0].joints;
  let totalVerts = 0;
  let badWeightRows = 0;
  let badJointIndex = 0;
  let maxWeightSumErr = 0;
  let minY = Infinity,
    maxY = -Infinity,
    minX = Infinity,
    maxX = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  let finite = true;
  for (const mesh of json.meshes) {
    for (const prim of mesh.primitives) {
      const pos = readAccessor(json, bin, prim.attributes.POSITION);
      const j = readAccessor(json, bin, prim.attributes.JOINTS_0);
      const w = readAccessor(json, bin, prim.attributes.WEIGHTS_0);
      assert.equal(pos.count, j.count);
      assert.equal(pos.count, w.count);
      totalVerts += pos.count;
      for (let i = 0; i < pos.count; i++) {
        for (let c = 0; c < 3; c++) {
          const v = pos.values[i * 3 + c];
          if (!Number.isFinite(v)) finite = false;
          if (c === 0) {
            minX = Math.min(minX, v);
            maxX = Math.max(maxX, v);
          } else if (c === 1) {
            minY = Math.min(minY, v);
            maxY = Math.max(maxY, v);
          } else {
            minZ = Math.min(minZ, v);
            maxZ = Math.max(maxZ, v);
          }
        }
        let sum = 0;
        let nonZero = 0;
        for (let k = 0; k < 4; k++) {
          const wi = w.values[i * 4 + k];
          const ji = j.values[i * 4 + k];
          if (!Number.isFinite(wi)) finite = false;
          if (wi > 0) {
            nonZero++;
            if (ji < 0 || ji >= joints.length) badJointIndex++;
            sum += wi;
          }
        }
        if (nonZero === 0) badWeightRows++;
        const err = Math.abs(sum - 1);
        if (err > maxWeightSumErr) maxWeightSumErr = err;
        if (err > 1e-4) badWeightRows++;
      }
    }
  }
  return {
    label,
    jointCount: joints.length,
    totalVerts,
    badWeightRows,
    badJointIndex,
    maxWeightSumErr,
    finite,
    bounds: { minX, maxX, minY, maxY, minZ, maxZ, height: maxY - minY },
  };
}
const wVrm = checkSkinWeights(vrmParsed, 'vrm');
const wGlb = checkSkinWeights(glbParsed, 'glb');
report.skinWeights = { vrm: wVrm, glb: wGlb };
assert.equal(wVrm.badWeightRows, 0);
assert.equal(wVrm.badJointIndex, 0);
assert.ok(wVrm.maxWeightSumErr < 1e-4);
assert.ok(wVrm.finite && wGlb.finite);
assert.ok(wVrm.bounds.height > 1.6 && wVrm.bounds.height < 1.8);

// VRM 扩展字段检查
const vrmJson = readGlbJson(vrmBytes);
const glbJson = readGlbJson(glbBytes);
const vrmExt = vrmJson.extensions.VRMC_vrm;
const humanoidNames = Object.keys(vrmExt.humanoid.humanBones);
const nodeNameByIndex = (idx) => vrmJson.nodes[idx]?.name;
const humanoidResolved = Object.fromEntries(
  humanoidNames.map((k) => [k, nodeNameByIndex(vrmExt.humanoid.humanBones[k].node)])
);
const requiredHumanBones = [
  'hips', 'spine', 'head', 'leftUpperLeg', 'leftLowerLeg', 'leftFoot',
  'rightUpperLeg', 'rightLowerLeg', 'rightFoot', 'leftUpperArm', 'leftLowerArm',
  'leftHand', 'rightUpperArm', 'rightLowerArm', 'rightHand',
];
for (const b of requiredHumanBones) assert.ok(humanoidResolved[b], '缺少 VRM 人形骨映射 ' + b);
const expr = vrmExt.expressions.preset;
assert.deepEqual(Object.keys(expr).sort(), ['blink', 'happy']);
for (const [name, def] of Object.entries(expr)) {
  const bind = def.morphTargetBinds[0];
  assert.equal(nodeNameByIndex(bind.node), 'PassengerFace');
  assert.equal(['blink', 'happy'].indexOf(name), bind.index);
}
assert.equal(vrmJson.extensions.VRMC_vrm.meta.licenseUrl, 'https://vrm.dev/licenses/1.0/');
assert.equal(vrmJson.extensions.VRMC_vrm.meta.modification, 'allowModification');
const springJson = vrmJson.extensions.VRMC_springBone.springs[0];
assert.equal(springJson.joints.length, 3);
assert.deepEqual(springJson.joints.map((j) => nodeNameByIndex(j.node)), ['hairTailA', 'hairTailB', 'hairTailC']);
const mtoonMats = vrmJson.materials.filter((m) => m.extensions?.VRMC_materials_mtoon?.specVersion === '1.0');
assert.equal(mtoonMats.length, 4);
report.vrm = {
  specVersion: vrmExt.specVersion,
  meta: vrmExt.meta,
  humanoidBones: humanoidResolved,
  expressions: expr,
  springJoints: springJson.joints.length,
  mtoonMaterials: mtoonMats.map((m) => m.name),
};
report.glb = {
  extensionsUsed: glbDesc.extensionsUsed,
  joints: glbDesc.skins[0].joints,
  morphTargets: glbDesc.meshes[1].morphTargetNames,
};

// 在 Node 中用 Three.js 回读（与浏览器同一 Three r180 加载器）
const t0 = performance.now();
const vrmGltf = await loadGlbBytes(new Uint8Array(vrmBytes));
const t1 = performance.now();
const glbGltf = await loadGlbBytes(new Uint8Array(glbBytes));
const t2 = performance.now();
report.load = { vrmMs: t1 - t0, glbMs: t2 - t1, threeVersion: THREE.REVISION };

const vrmSkinned = [];
vrmGltf.scene.traverse((o) => {
  if (o.isSkinnedMesh) vrmSkinned.push(o);
});
assert.equal(vrmSkinned.length, 4);
const skinnedBones = vrmSkinned[0].skeleton.bones.map((b) => b.name);
assert.equal(skinnedBones.length, 24);
const faceMesh = getFaceMesh(glbGltf.scene);
assert.ok(faceMesh?.morphTargetDictionary);
assert.deepEqual(Object.keys(faceMesh.morphTargetDictionary).sort(), ['blink', 'happy']);

// MToon 与弹簧骨开关（本地实现）
const vrmMtoon = createMToonRig(vrmGltf.scene, vrmJson);
const glbMtoon = createMToonRig(glbGltf.scene, glbJson);
assert.ok(vrmMtoon.hasMToon);
assert.equal(vrmMtoon.mtoonCount, 4);
assert.equal(glbMtoon.hasMToon, false);
const vrmMatBefore = vrmSkinned[0].material;
assert.ok(vrmMtoon.setMToon(true));
const vrmMatAfter = vrmSkinned[0].material;
assert.notEqual(vrmMatBefore, vrmMatAfter);
assert.equal(vrmSkinned[0].material.name.includes('MToon'), true);
const toonParams = vrmMtoon.entries.filter((e) => e.hasMToon).map((e) => ({
  name: e.standard.name,
  shade: e.toon.userData.mtoonExt.shadeColorFactor,
  outlineWidthFactor: e.toon.userData.outlineWidthFactor,
}));
vrmMtoon.setMToon(false);
assert.equal(vrmSkinned[0].material, vrmMatBefore);
const vrmSpring = makeSpringRig(vrmGltf.scene, vrmJson);
const glbSpring = makeSpringRig(glbGltf.scene, glbJson);
assert.ok(vrmSpring.hasSpring && vrmSpring.jointCount === 3);
assert.equal(glbSpring.hasSpring, false);
vrmSpring.setEnabled(true);
const hairA = findBone(vrmGltf.scene, 'hairTailA');
const restHairQ = hairA.quaternion.clone();
vrmSpring.update(0.5, 0.6, 1.0);
const movedHairQ = hairA.quaternion.clone();
assert.ok(!restHairQ.equals(movedHairQ), '弹簧骨开关开启后发束应有摆动');
vrmSpring.setEnabled(false);
assert.ok(hairA.quaternion.equals(restHairQ));
report.mtoon = { vrmHasMToon: vrmMtoon.hasMToon, glbHasMToon: glbMtoon.hasMToon, mtoonCount: vrmMtoon.mtoonCount, toonParams };
report.spring = {
  vrmHasSpring: vrmSpring.hasSpring,
  glbHasSpring: glbSpring.hasSpring,
  joints: vrmSpring.jointCount,
  swingDetected: !restHairQ.equals(movedHairQ),
};

// 动作采样（60 步 × 1/60 秒）与循环连续性
function sampleGltf(gltf, clips, steps = 60, dt = 1 / 60) {
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  for (const clip of gltf.animations) {
    const a = mixer.clipAction(clip);
    a.loop = THREE.LoopRepeat;
    actions[clip.name] = a;
  }
  gltf.scene.updateMatrixWorld(true);
  let skinned = null;
  gltf.scene.traverse((o) => {
    if (!skinned && o.isSkinnedMesh) skinned = o;
  });
  const bones = skinned.skeleton.bones;
  const snap = () => bones.map((b) => b.matrixWorld.toArray());
  const evaluate = (name, t) => {
    for (const [n, a] of Object.entries(actions)) {
      if (n === name) {
        a.reset().setEffectiveWeight(1).play();
      } else a.stop();
    }
    mixer.setTime(t);
    mixer.update(0);
    gltf.scene.updateMatrixWorld(true);
    return snap();
  };
  const out = [];
  for (const { clip: name } of clips) {
    const start = evaluate(name, 0);
    let finite = true;
    let maxAbs = 0;
    const changed = new Set();
    for (let s = 1; s <= steps; s++) {
      const t = s * dt;
      const now = evaluate(name, t);
      now.forEach((m, bi) => {
        for (let k = 0; k < 16; k++) {
          if (!Number.isFinite(m[k])) finite = false;
          const d = Math.abs(m[k] - start[bi][k]);
          if (d > maxAbs) maxAbs = d;
          if (d > 1e-4) changed.add(bi);
        }
      });
    }
    const duration = gltf.animations.find((c) => c.name === name).duration;
    const end = evaluate(name, duration);
    let loopMax = 0;
    end.forEach((m, bi) => {
      for (let k = 0; k < 16; k++) loopMax = Math.max(loopMax, Math.abs(m[k] - start[bi][k]));
    });
    out.push({
      clip: name,
      steps,
      dt,
      duration,
      joints: bones.length,
      changedJoints: changed.size,
      finite,
      maxAbsDelta: maxAbs,
      loopMaxDelta: loopMax,
    });
  }
  return { out, actions, mixer, bones };
}
const vrmSamples = sampleGltf(vrmGltf, [{ clip: 'Idle' }, { clip: 'Walk' }, { clip: 'Idle' }]);
const glbSamples = sampleGltf(glbGltf, [{ clip: 'Idle' }, { clip: 'Walk' }, { clip: 'Idle' }]);
report.sampling = { vrm: vrmSamples.out, glb: glbSamples.out };
for (const s of [...vrmSamples.out, ...glbSamples.out]) {
  assert.ok(s.finite && s.changedJoints > 0, '采样应产生有限变换');
  assert.ok(s.loopMaxDelta < 0.002, '动作首尾应连续: ' + s.clip + ' ' + s.loopMaxDelta);
}

// 姿势与表情实测
function bonePos(root, name) {
  root.updateMatrixWorld(true);
  return findBone(root, name).getWorldPosition(new THREE.Vector3());
}
function poseMetrics(root, poseName) {
  applyAvatarPose(root, poseName);
  root.updateMatrixWorld(true);
  for (const m of root.getObjectsByProperty('isSkinnedMesh', true)) m.skeleton?.update?.();
  root.updateMatrixWorld(true);
  const leftHand = bonePos(root, 'leftHand');
  const leftLower = bonePos(root, 'leftLowerArm');
  const rightFoot = bonePos(root, 'rightFoot');
  const rightKnee = bonePos(root, 'rightLowerLeg');
  const head = bonePos(root, 'head');
  const face = getFaceMesh(root);
  const eyeVerts = [],
    mouthVerts = [];
  const colors = face.geometry.attributes.color;
  for (let i = 0; i < face.geometry.attributes.position.count; i++) {
    const r = colors.getX(i),
      g = colors.getY(i),
      b = colors.getZ(i);
    if (Math.abs(r - 0.18) < 0.02 && Math.abs(g - 0.12) < 0.02) eyeVerts.push(i);
    if (Math.abs(r - 0.62) < 0.03 && Math.abs(g - 0.26) < 0.03) mouthVerts.push(i);
  }
  const eyePts = eyeVerts.map((i) => face.getVertexPosition(i, new THREE.Vector3()));
  const mouthPts = mouthVerts.map((i) => face.getVertexPosition(i, new THREE.Vector3()));
  const eyeSpreadY = Math.max(...eyePts.map((p) => p.y)) - Math.min(...eyePts.map((p) => p.y));
  const mouthSpreadY = Math.max(...mouthPts.map((p) => p.y)) - Math.min(...mouthPts.map((p) => p.y));
  const mouthCornerY = (() => {
    const maxAbsX = Math.max(...mouthPts.map((p) => Math.abs(p.x - head.x)));
    const corners = mouthPts.filter((p) => Math.abs(Math.abs(p.x - head.x) - maxAbsX) < 0.002);
    return corners.reduce((s, p) => s + p.y, 0) / corners.length;
  })();
  return {
    pose: poseName,
    leftHand: leftHand.toArray(),
    leftLowerArm: leftLower.toArray(),
    rightFoot: rightFoot.toArray(),
    rightKnee: rightKnee.toArray(),
    morphs: face.morphTargetInfluences.slice(),
    eyeSpreadY,
    mouthSpreadY,
    mouthCornerY,
  };
}
const poseNames = ['relaxed', 'raiseArm', 'bendElbow', 'bendKnee', 'smile', 'blink', 'smileBlink', 'tpose'];
for (const p of poseNames) report.poses[p] = poseMetrics(glbGltf.scene, p);
assert.ok(report.poses.relaxed.leftHand[1] < report.poses.relaxed.leftLowerArm[1] - 0.15, '待机时手应下垂');
assert.ok(report.poses.relaxed.leftHand[1] < 1.0, '待机时手部应低于肩部');
assert.ok(report.poses.raiseArm.leftHand[1] > report.poses.relaxed.leftHand[1] + 0.35, '抬臂应抬高左手');
assert.ok(report.poses.raiseArm.leftHand[0] > 0.45, '抬臂手应伸向左侧');
assert.ok(report.poses.bendElbow.leftHand[2] > report.poses.relaxed.leftHand[2] + 0.15, '屈肘手应前移');
assert.ok(report.poses.bendKnee.rightFoot[1] > report.poses.relaxed.rightFoot[1] + 0.08, '屈膝应抬起右脚');
assert.ok(report.poses.bendKnee.rightKnee[2] > 0.1, '屈膝膝盖应前移');
assert.ok(report.poses.blink.eyeSpreadY < report.poses.relaxed.eyeSpreadY * 0.25, '眨眼睛区应压扁');
assert.ok(report.poses.smile.mouthCornerY > report.poses.relaxed.mouthCornerY + 0.004, '微笑嘴角应上扬');
assert.ok(report.poses.smileBlink.eyeSpreadY < report.poses.relaxed.eyeSpreadY * 0.25);
assert.ok(Math.abs(report.poses.smileBlink.mouthCornerY - report.poses.smile.mouthCornerY) < 1e-4);

// Node 软件投影图（非 WebGL，仅作形体/姿势自查）
const renderScene = new THREE.Scene();
const avatarRoot = glbGltf.scene;
renderScene.add(avatarRoot);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4, 4),
  new THREE.MeshBasicMaterial({ color: new THREE.Color(0.32, 0.36, 0.42) })
);
ground.rotation.x = -Math.PI / 2;
renderScene.add(ground);
function makeCamera(preset) {
  const c = AVATAR_CAMERAS[preset];
  const cam = new THREE.PerspectiveCamera(c.fov, 640 / 720, 0.05, 40);
  cam.position.set(...c.position);
  cam.lookAt(new THREE.Vector3(...c.target));
  cam.updateMatrixWorld(true);
  return cam;
}
const shots = [
  ['relaxed-front', 'relaxed', 'front', 0],
  ['relaxed-side', 'relaxed', 'side', 0],
  ['relaxed-back', 'relaxed', 'back', 0],
  ['raiseArm-front', 'raiseArm', 'front', 0],
  ['bendElbow-front', 'bendElbow', 'front', 0],
  ['bendKnee-side', 'bendKnee', 'side', 0],
  ['smile-face', 'smile', 'face', 0],
  ['blink-face', 'blink', 'face', 0],
  ['threeQuarter-yaw35', 'raiseArm', 'threeQuarter', 35],
];
for (const [name, pose, camPreset, yaw] of shots) {
  applyAvatarPose(avatarRoot, pose);
  setAvatarYaw(avatarRoot, yaw);
  avatarRoot.updateMatrixWorld(true);
  for (const o of renderScene.getObjectsByProperty('isSkinnedMesh', true)) o.skeleton?.update?.();
  const png = renderScenePng(renderScene, makeCamera(camPreset), 640, 720, { background: [0.11, 0.13, 0.17] });
  const file = join(OUT, name + '.png');
  await writeFile(file, png);
  report.visual.files.push(file.replace(REPO + '\\', '').replace(REPO + '/', ''));
}
setAvatarYaw(avatarRoot, 0);

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      files: report.files,
      height: wVrm.bounds.height,
      boundsMinY: wVrm.bounds.minY,
      maxWeightSumErr: wVrm.maxWeightSumErr,
      load: report.load,
      sampling: report.sampling,
      mtoon: report.mtoon,
      spring: report.spring,
      poses: Object.fromEntries(
        Object.entries(report.poses).map(([k, v]) => [
          k,
          {
            leftHand: v.leftHand.map((x) => Number(x.toFixed(3))),
            rightFoot: v.rightFoot.map((x) => Number(x.toFixed(3))),
            eyeSpreadY: Number(v.eyeSpreadY.toFixed(4)),
            mouthCornerY: Number(v.mouthCornerY.toFixed(4)),
          },
        ])
      ),
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
