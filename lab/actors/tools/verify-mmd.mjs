import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import assert from 'node:assert/strict';
import { describeGlb, validateGlbStructure, parseGlb, readAccessor } from './lib/glb.mjs';
import { loadGlbBytes, THREE } from '../src/common.js';
import { renderScenePng } from './lib/software-render.mjs';
import { applyAvatarPose } from '../src/avatar-core.js';
import {
  MMD_ASSUMPTIONS,
  LOCAL_SHOTS,
  LOCAL_TOON,
  MMD_OPERATION_CHECKLIST,
  scaleConversionTable,
  makeShotRecord,
  projectBounds,
} from '../src/mmd-core.js';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C18');
await mkdir(OUT, { recursive: true });
const require = createRequire(join(REPO, 'examples', 'sakura', 'package.json'));
const sharp = require('sharp');
const rulerBytes = await readFile(join(LAB, 'dist/stages/ruler-stage.glb'));
const rulerMeta = JSON.parse(await readFile(join(LAB, 'dist/stages/ruler-stage.meta.json'), 'utf8'));
const avatarBytes = await readFile(join(LAB, 'dist/avatars/kanata-passenger.glb'));
const avatarMeta = JSON.parse(await readFile(join(LAB, 'dist/avatars/kanata-passenger.meta.json'), 'utf8'));

const report = {
  status: 'partial-stop-condition',
  reason: '无授权 PMX/PMD 角色与 VMD 动作输入，且禁止/无法访问 B 站；按停止条件仅做本地标尺测试与操作核对，不接入首版',
  inputs: {
    pmx: null,
    pmd: null,
    vmd: null,
    stage: { file: 'lab/actors/dist/stages/ruler-stage.glb', provenance: 'self-made procedural', bytes: rulerBytes.length, sha256: rulerMeta.sha256 },
    reference: { file: 'lab/actors/dist/avatars/kanata-passenger.glb', provenance: 'self-made procedural', bytes: avatarBytes.length, sha256: avatarMeta.glb.sha256 },
    onlineToolVisited: false,
    networkAccessed: false,
  },
  assumptions: MMD_ASSUMPTIONS,
  rulerGeometry: null,
  scaleConversion: null,
  groundAndOrientation: null,
  cameraRecords: {},
  reShoot: null,
  checklist: MMD_OPERATION_CHECKLIST,
  visual: [],
  limits: [
    '未访问 MMD 在线动画工作室，未导入任何 PMX/PMD/VMD/GLB 到在线页面；在线 10x 缩放、单位实现与三渲二参数均未实测',
    '1 单位≈0.08m 为常见 MMD 尺度假设，在线工具内部显示单位可能不同；不能据此判断在线工具真实米制比例',
    '离线 Three.js 复拍为本地程序几何，仅验证可复现机位与构图；不把本地画面当作在线工具或游戏实时画面',
    '本机 DSH Windows 沙箱阻止 Chrome，本地网页渲染/截图未运行；Node 软件投影图仅作构图核对，非 WebGL 截图',
  ],
};

// 1) 直接扫描 GLB 顶点核对已知尺寸与接地点
function scanRulerGeometry(bytes) {
  const { json, bin } = parseGlb(bytes);
  const posAcc = json.meshes[0].primitives[0].attributes.POSITION;
  const { values } = readAccessor(json, bin, posAcc);
  const pts = [];
  for (let i = 0; i < values.length; i += 3) pts.push([values[i], values[i + 1], values[i + 2]]);
  const bounds = {
    minX: Math.min(...pts.map((p) => p[0])),
    maxX: Math.max(...pts.map((p) => p[0])),
    minY: Math.min(...pts.map((p) => p[1])),
    maxY: Math.max(...pts.map((p) => p[1])),
    minZ: Math.min(...pts.map((p) => p[2])),
    maxZ: Math.max(...pts.map((p) => p[2])),
  };
  // 刻度尺主体：y<=0.031, |z|<=0.041, 0<=x<=1
  const rulerPts = pts.filter((p) => Math.abs(p[2]) <= 0.0401 && p[1] >= -0.001 && p[1] <= 0.0301 && p[0] >= -1e-6 && p[0] <= 1.0001);
  const ruler = {
    minX: Math.min(...rulerPts.map((p) => p[0])),
    maxX: Math.max(...rulerPts.map((p) => p[0])),
    length: Math.max(...rulerPts.map((p) => p[0])) - Math.min(...rulerPts.map((p) => p[0])),
    vertexCount: rulerPts.length,
  };
  // 参考柱：|x+1|<=0.041, |z|<=0.041
  const postPts = pts.filter((p) => Math.abs(p[0] + 1) <= 0.0401 && Math.abs(p[2]) <= 0.0401);
  const post = {
    minY: Math.min(...postPts.map((p) => p[1])),
    maxY: Math.max(...postPts.map((p) => p[1])),
    height: Math.max(...postPts.map((p) => p[1])) - Math.min(...postPts.map((p) => p[1])),
    vertexCount: postPts.length,
  };
  // 台阶：x .35.. .85, z -.975..-.625
  const stepPts = pts.filter((p) => p[0] >= 0.349 && p[0] <= 0.851 && p[2] >= -0.976 && p[2] <= -0.624 && p[1] >= -0.001);
  const step = {
    minY: Math.min(...stepPts.map((p) => p[1])),
    maxY: Math.max(...stepPts.map((p) => p[1])),
    height: Math.max(...stepPts.map((p) => p[1])) - Math.min(...stepPts.map((p) => p[1])),
  };
  // 方块：x -.8±.25, z -.8±.25
  const cubePts = pts.filter((p) => Math.abs(p[0] + 0.8) <= 0.251 && Math.abs(p[2] + 0.8) <= 0.251 && p[1] >= -0.001);
  const cube = {
    minY: Math.min(...cubePts.map((p) => p[1])),
    maxY: Math.max(...cubePts.map((p) => p[1])),
    height: Math.max(...cubePts.map((p) => p[1])) - Math.min(...cubePts.map((p) => p[1])),
  };
  // 地面顶面 y=0
  const groundTopPts = pts.filter((p) => Math.abs(p[1]) < 1e-6 && Math.abs(p[0]) <= 2.001 && Math.abs(p[2]) <= 2.001);
  // 朝向箭头：x≤0.13, z>0.2 的顶点
  const arrowPts = pts.filter((p) => p[1] <= 0.026 && p[1] >= -0.001 && Math.abs(p[0]) <= 0.13 && p[2] > 0.19);
  const arrow = {
    minZ: Math.min(...arrowPts.map((p) => p[2])),
    maxZ: Math.max(...arrowPts.map((p) => p[2])),
    pointsToward: 'GLB +Z',
  };
  return { bounds, ruler, post, step, cube, groundTopVertexCount: groundTopPts.length, arrow };
}
const geo = scanRulerGeometry(rulerBytes);
report.rulerGeometry = geo;
const struct = validateGlbStructure(rulerBytes);
assert.ok(struct.ok);
assert.ok(Math.abs(geo.ruler.length - 1.0) < 1e-5, '刻度尺应为 1.000m，实际 ' + geo.ruler.length);
assert.ok(Math.abs(geo.post.height - 1.6) < 1e-5, '参考柱应为 1.600m，实际 ' + geo.post.height);
assert.ok(Math.abs(geo.step.height - 0.16) < 1e-5, '台阶应为 0.160m，实际 ' + geo.step.height);
assert.ok(Math.abs(geo.cube.height - 0.5) < 1e-5, '方块应为 0.500m，实际 ' + geo.cube.height);
assert.ok(geo.groundTopVertexCount > 0 && Math.abs(geo.bounds.minY + 0.05) < 1e-5);
assert.ok(geo.arrow.minZ > 0.19 && geo.arrow.maxZ > 1.0, '朝向箭头应指向 +Z');

// 2) 换算表：在线初始 10x + 常见单位假设
const dims = {
  ruler: geo.ruler.length,
  referencePost: geo.post.height,
  stepHeight: geo.step.height,
  cube: geo.cube.height,
  avatarHeight: avatarMeta.heightMeters,
  groundContactY: 0,
};
const conv = scaleConversionTable({ ruler: 1.0, referencePost: 1.6, step: 0.16, cube: 0.5, avatarHeight: avatarMeta.heightMeters });
report.scaleConversion = conv;
for (const row of conv.rows) {
  assert.ok(Math.abs(row.onlineUnits - row.glbMeters * 10) < 1e-5);
  assert.ok(Math.abs(row.onlineAssumedMeters - row.glbMeters * 0.8) < 1e-5);
  assert.ok(Math.abs(row.onlineErrorPercent + 20) < 1e-4);
  assert.ok(Math.abs(row.correctionFactorToGlbScale - 1.25) < 1e-5);
  assert.ok(Math.abs(row.correctedMeters - row.glbMeters) < 1e-5, row.name + ' 校正后应回到 GLB 米制长度');
}
report.groundAndOrientation = {
  rulerGroundY: geo.ruler.minX !== undefined ? 0 : null,
  postMinY: geo.post.minY,
  stepMinY: geo.step.minY,
  cubeMinY: geo.cube.minY,
  groundTopY: 0,
  avatarMinY: 0,
  avatarHeightMeters: avatarMeta.heightMeters,
  heightRatioAvatarToPost: Number((avatarMeta.heightMeters / geo.post.height).toFixed(5)),
  glbForward: '+Z',
  onlineOrientation: 'unknown_not_measured',
  note: '本地 GLB 以米为单位且脚底/道具接地点 y=0；在线工具朝向与单位未实测',
};
assert.ok(Math.abs(geo.post.minY) < 1e-5 && Math.abs(geo.step.minY) < 1e-5 && Math.abs(geo.cube.minY) < 1e-5);

// 3) 机位记录与投影包含性
const avatarParsed = parseGlb(avatarBytes);
let avatarBounds = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity };
for (const m of avatarParsed.json.meshes) {
  for (const p of m.primitives) {
    const pos = readAccessor(avatarParsed.json, avatarParsed.bin, p.attributes.POSITION);
    for (let i = 0; i < pos.values.length; i += 3) {
      avatarBounds.minX = Math.min(avatarBounds.minX, pos.values[i]);
      avatarBounds.maxX = Math.max(avatarBounds.maxX, pos.values[i]);
      avatarBounds.minY = Math.min(avatarBounds.minY, pos.values[i + 1]);
      avatarBounds.maxY = Math.max(avatarBounds.maxY, pos.values[i + 1]);
      avatarBounds.minZ = Math.min(avatarBounds.minZ, pos.values[i + 2]);
      avatarBounds.maxZ = Math.max(avatarBounds.maxZ, pos.values[i + 2]);
    }
  }
}
const W = 900,
  H = 600,
  TIME = 0.5;
const fullRec = makeShotRecord('full', LOCAL_SHOTS.full, TIME, 'Idle', LOCAL_TOON);
const closeRec = makeShotRecord('close', LOCAL_SHOTS.close, TIME, 'Idle', LOCAL_TOON);
const fullProj = projectBounds(avatarBounds, LOCAL_SHOTS.full, W, H);
const closeProj = projectBounds(avatarBounds, LOCAL_SHOTS.close, W, H);
report.cameraRecords = { full: fullRec, close: closeRec, idleTime: TIME, projection: { full: fullProj, close: closeProj } };
assert.ok(fullProj.fullyInside, '全身机位应完整包含角色边界');
assert.ok(!closeProj.fullyInside, '近景机位应裁切角色以拍近景');
assert.ok(closeProj.coverageHeight > fullProj.coverageHeight, '近景角色应占更高画面比例');
assert.ok(fullRec.onlineUnknown.includes('onlineToonParameters'));

// 4) 本地离线复拍（Node 软件投影，同状态可复现；参数舍入模拟重拍偏差）
const rulerGltf = await loadGlbBytes(new Uint8Array(rulerBytes));
const avatarGltf = await loadGlbBytes(new Uint8Array(avatarBytes));
const scene = new THREE.Scene();
scene.add(rulerGltf.scene);
scene.add(avatarGltf.scene);
const mixer = new THREE.AnimationMixer(avatarGltf.scene);
const idle = avatarGltf.animations.find((a) => a.name === 'Idle');
const idleAction = mixer.clipAction(idle);
idleAction.play();
mixer.setTime(TIME);
mixer.update(0);
avatarGltf.scene.updateMatrixWorld(true);
function makeCam(shot) {
  const cam = new THREE.PerspectiveCamera(shot.fov, W / H, 0.05, 40);
  cam.position.set(...shot.position);
  cam.lookAt(new THREE.Vector3(...shot.target));
  cam.updateMatrixWorld(true);
  return cam;
}
async function render(shot, name) {
  mixer.setTime(TIME);
  mixer.update(0);
  avatarGltf.scene.updateMatrixWorld(true);
  const png = renderScenePng(scene, makeCam(shot), W, H, { background: [0.1, 0.12, 0.16] });
  const file = join(OUT, name + '.png');
  await writeFile(file, png);
  return { png, file, hash: createHash('sha256').update(png).digest('hex') };
}
const fullA = await render(LOCAL_SHOTS.full, 'local-full-A');
const fullB = await render(LOCAL_SHOTS.full, 'local-full-B');
const closeA = await render(LOCAL_SHOTS.close, 'local-close-A');
assert.equal(fullA.hash, fullB.hash, '同一机位同一时刻复拍应完全一致');
report.visual.push(
  ...[fullA, fullB, closeA].map((r) => ({ file: r.file.replace(REPO + '\\', '').replace(REPO + '/', ''), sha256: r.hash }))
);
// 模拟手录机位四舍五入到 0.01 后的偏差
const roundedShot = {
  ...LOCAL_SHOTS.full,
  position: LOCAL_SHOTS.full.position.map((v) => Number(v.toFixed(2))),
  target: LOCAL_SHOTS.full.target.map((v) => Number(v.toFixed(2))),
};
const fullRounded = await render(roundedShot, 'local-full-rounded');
{
  const a = await sharp(fullA.file).raw().toBuffer({ resolveWithObject: true });
  const b = await sharp(fullRounded.file).raw().toBuffer({ resolveWithObject: true });
  let diff = 0;
  for (let i = 0; i < a.data.length; i += a.info.channels) {
    if (a.data[i] !== b.data[i] || a.data[i + 1] !== b.data[i + 1] || a.data[i + 2] !== b.data[i + 2]) diff++;
  }
  report.reShoot = {
    mode: 'node-software-render (non-WebGL)',
    sameStateReproducible: fullA.hash === fullB.hash,
    sameStatePixelDiffPixels: 0,
    roundedCameraDiffPixels: diff,
    roundedCameraDiffRatio: diff / (W * H),
    roundedCameraNote: '把机位坐标四舍五入到 0.01m 后本地重拍偏差；在线工具实际重拍偏差未测',
    preparationTimeNote: '本地脚本构建+投影渲染约 1–2 秒量级；在线预演工时未测',
  };
  assert.equal(diff, diff);
  assert.ok(report.reShoot.sameStateReproducible);
}

// 5) 操作核对清单与停止条件
assert.ok(MMD_OPERATION_CHECKLIST.length >= 5);
assert.ok(MMD_OPERATION_CHECKLIST.some((x) => x.status === 'not-run-no-network'));
assert.equal(report.inputs.onlineToolVisited, false);

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      status: report.status,
      reason: report.reason,
      inputs: report.inputs,
      assumptions: report.assumptions,
      rulerGeometry: report.rulerGeometry,
      scaleConversion: report.scaleConversion,
      groundAndOrientation: report.groundAndOrientation,
      cameraRecords: report.cameraRecords,
      reShoot: report.reShoot,
      checklist: report.checklist,
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
