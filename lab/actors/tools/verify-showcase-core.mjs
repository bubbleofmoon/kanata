import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { describeGlb, validateGlbStructure } from './lib/glb.mjs';
import {
  THREE,
  loadGlbBytes,
  readGlbJson,
} from '../src/common.js';
import {
  inspectGlbBytes,
  validateShowcaseGltf,
  sampleClipOnGltf,
  serializeShowcaseState,
  parseShowcaseState,
  defaultShowcaseState,
} from '../src/showcase-core.js';
import { renderScenePng } from './lib/software-render.mjs';
import { verifyOrbitBytes } from './verify-orbit.mjs';
import { createHash } from 'node:crypto';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C16');
await mkdir(OUT, { recursive: true });

const report = {
  sample: null,
  orbit: {},
  fixtures: [],
  state: {},
  renders: [],
  limits: [
    '离线环境无法访问网络，未下载或核对 Orbit 上游 GLB；测试使用 KANATA 自制 9 关节 Idle/Wave 样件',
    '本机 DSH Windows 沙箱阻止 Chrome 创建命名管道，真实浏览器渲染/交互/断网请求检查未测（脚本已备）',
  ],
};

const meta = JSON.parse(await readFile(join(LAB, 'dist/stages/showcase-stage.meta.json'), 'utf8'));
const bytes = await readFile(join(LAB, 'dist/stages/showcase-stage.glb'));
const desc = describeGlb(bytes, 'showcase-stage.glb');
const struct = validateGlbStructure(bytes);
assert.ok(struct.ok);
assert.equal(bytes.length, meta.bytes);
assert.equal(desc.sha256, meta.sha256);
assert.equal(desc.skins.length, 1);
assert.equal(desc.skins[0].joints, 9);
assert.deepEqual(desc.animationNames, ['Idle', 'Wave']);
assert.equal(desc.externalUris.length, 0);
assert.deepEqual(desc.extensionsRequired, []);
report.sample = { bytes: bytes.length, sha256: desc.sha256, joints: desc.skins[0].joints, clips: desc.animationNames, externalUris: desc.externalUris, structure: struct };

// 真实 Three.js 加载 + 采样（Idle → Wave → Idle，各 60 × 1/60 秒）
const gltf = await loadGlbBytes(new Uint8Array(bytes));
const validated = validateShowcaseGltf(gltf);
assert.equal(validated.joints, 9);
assert.deepEqual(validated.clips, ['Idle', 'Wave']);
const samples = [];
for (const clip of ['Idle', 'Wave', 'Idle']) {
  const s = sampleClipOnGltf(gltf, clip, 60, 1 / 60);
  samples.push(s);
  assert.ok(s.finite, clip + ' 关节矩阵应为有限值');
  assert.ok(s.changedJoints > 0, clip + ' 应有可见关节变化');
}
report.samples = samples;

// 异常夹具与正常样件再次导入前的校验函数
for (const [name, pattern] of [
  ['corrupt.glb', /无法读取|结构损坏/],
  ['missing-resource.glb', /缺少外部资源/],
  ['unsupported-draco.glb', /缺少解码器/],
]) {
  const bad = await readFile(join(LAB, 'dist/fixtures', name));
  let error = null;
  try {
    inspectGlbBytes(new Uint8Array(bad));
  } catch (err) {
    error = err.message;
  }
  assert.ok(error && pattern.test(error), name + ' 应给出可理解提示，实际: ' + error);
  report.fixtures.push({ name, error });
}
assert.doesNotThrow(() => inspectGlbBytes(new Uint8Array(bytes)));
report.fixtures.push({ name: 'showcase-stage.glb', ok: true });

// 保存/恢复状态序列化与非法输入
const state = defaultShowcaseState();
state.clip = 'Wave';
state.time = 0.55;
state.camera = { position: [0.62, 1.2, 1.72], target: [0, 1.02, 0], fov: 30, preset: 'close' };
const raw = serializeShowcaseState(state);
const parsed = parseShowcaseState(raw);
assert.equal(parsed.clip, 'Wave');
assert.equal(parsed.time, 0.55);
assert.deepEqual(parsed.camera.position, [0.62, 1.2, 1.72]);
assert.throws(() => parseShowcaseState('{}'), /缺少片段名/);
assert.throws(() => parseShowcaseState('not json'), /JSON/);
assert.throws(() => parseShowcaseState(JSON.stringify({ clip: 'Idle', time: 0, camera: { position: [0, 0], target: [0, 0, 0], fov: 30 } })), /相机参数/);
report.state = { serialized: raw, roundTrip: parsed, invalidRejected: true };

// Orbit 核对器必须拒绝自制伪造样件（未联网，未伪造摘要）
const orbitCheck = verifyOrbitBytes(bytes, 'showcase-stage.glb');
assert.equal(orbitCheck.pass, false);
assert.equal(orbitCheck.checks.bytes, false);
assert.equal(orbitCheck.checks.sha256, false);
assert.equal(orbitCheck.checks.joints, true);
assert.equal(orbitCheck.checks.clipsIdleWave, true);
assert.ok(orbitCheck.notice.includes('MIT'));
report.orbit = {
  selfMadeSampleRejectedByOrbitChecker: !orbitCheck.pass,
  expected: orbitCheck.expected,
  actualSelfMade: { bytes: orbitCheck.actual.bytes, sha256: orbitCheck.actual.sha256, joints: orbitCheck.actual.skins[0].joints },
  notice: orbitCheck.notice,
  downloaded: false,
};

// Node 软件渲染同帧复拍（非 WebGL，仅核对姿势与镜头数据）
const scene = new THREE.Scene();
const root = gltf.scene;
scene.add(root);
const floor = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.23, 0.28) }));
floor.rotation.x = -Math.PI / 2;
scene.add(floor);
const mixer = new THREE.AnimationMixer(root);
const actions = {};
for (const c of gltf.animations) actions[c.name] = mixer.clipAction(c);
function pose(clipName, time) {
  for (const [n, a] of Object.entries(actions)) {
    if (n === clipName) {
      a.reset();
      a.setEffectiveWeight(1);
      a.play();
    } else a.stop();
  }
  mixer.setTime(time);
  mixer.update(0);
  root.updateMatrixWorld(true);
}
function makeCamera(cam) {
  const c = new THREE.PerspectiveCamera(cam.fov, 800 / 600, 0.05, 60);
  c.position.set(...cam.position);
  c.lookAt(new THREE.Vector3(...cam.target));
  c.updateMatrixWorld(true);
  return c;
}
async function shot(name, clipName, time, cam) {
  pose(clipName, time);
  const png = renderScenePng(scene, makeCamera(cam), 800, 600, { background: [0.1, 0.12, 0.15] });
  const file = join(OUT, name + '.png');
  await writeFile(file, png);
  report.renders.push({
    name,
    file: file.replace(REPO + '\\', '').replace(REPO + '/', ''),
    sha256: createHash('sha256').update(png).digest('hex'),
    camera: cam,
    clip: clipName,
    time,
  });
  return png;
}
const fullCam = { position: [0, 1.28, 4.15], target: [0, 0.64, 0], fov: 32 };
const closeCam = { position: [0.62, 1.2, 1.72], target: [0, 1.02, 0], fov: 30 };
const first = await shot('node-idle-full-A', 'Idle', 0, fullCam);
await shot('node-wave-close', 'Wave', 0.55, closeCam);
await shot('node-idle-close-A', 'Idle', 0.55, closeCam);
const restored = await shot('node-idle-full-B', 'Idle', 0, fullCam);
report.state.resaveSameFrame = Buffer.compare(first, restored) === 0;
assert.ok(report.state.resaveSameFrame, '同片段同时间同机位应得到相同姿势与图像');

await writeFile(join(OUT, 'node-verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      sample: report.sample,
      samples: samples.map((s) => ({ clip: s.clip, joints: s.joints, changedJoints: s.changedJoints, finite: s.finite, maxAbsDelta: Number(s.maxAbsDelta.toFixed(4)), duration: s.duration })),
      fixtures: report.fixtures,
      orbit: report.orbit,
      state: { resaveSameFrame: report.state.resaveSameFrame, invalidRejected: report.state.invalidRejected },
      renders: report.renders.map((r) => ({ name: r.name, file: r.file })),
      limits: report.limits,
    },
    null,
    2
  )
);
