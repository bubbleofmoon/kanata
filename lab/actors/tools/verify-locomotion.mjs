import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { loadGlbBytes, THREE } from '../src/common.js';
import {
  LocomotionController,
  FLAT_TERRAIN,
  makeSlopeTerrain,
  soleWorldPoint,
  summarizeFootFrames,
  inspectWalkClipNoRootMotion,
  NOMINAL_WALK_SPEED,
} from '../src/locomotion-core.js';
import { renderScenePng } from './lib/software-render.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C02');
await mkdir(OUT, { recursive: true });
const avatarBytes = await readFile(join(LAB, 'dist/avatars/kanata-passenger.glb'));
const meta = JSON.parse(await readFile(join(LAB, 'dist/avatars/kanata-passenger.meta.json'), 'utf8'));

const report = {
  asset: { bytes: avatarBytes.length, sha256: meta.glb.sha256, animations: meta.animations.map((a) => a.name), stride: meta.measurements.strideMeters, cycle: meta.measurements.walkCycleSeconds, nominalSpeed: meta.measurements.nominalWalkSpeed },
  clipCheck: null,
  routes: {},
  turnAndStop: {},
  wallStop: {},
  visual: [],
  limits: [
    '未取得 VRoid AvatarSample A 或 Ekza CC0 VRMA，动作与蒙皮均为 KANATA 自制程序样件；真实 VRM 人形与真实 VRMA 重定向未测',
    '本机 DSH Windows 沙箱阻止 Chrome，浏览器帧间隔/断网重开未测；Node 测试按 60Hz 固定步长验证',
  ],
};

async function fresh() {
  const gltf = await loadGlbBytes(new Uint8Array(avatarBytes));
  return gltf;
}

const baseGltf = await fresh();
report.clipCheck = inspectWalkClipNoRootMotion(baseGltf);
assert.equal(report.clipCheck.hasForwardRootMotion, false, 'Walk 片段不应包含前向根位移');
assert.ok(report.clipCheck.hipsRange.y > 0.005, '髋部应有竖直起伏');
assert.ok(report.clipCheck.hipsRange.x < 1e-6 && report.clipCheck.hipsRange.z < 1e-6);

function makeGround(terrain, xHalf = 2.2, zMin = -2.2, zMax = 2.2) {
  const geom = new THREE.BufferGeometry();
  const vertices = [];
  const steps = 8;
  for (let i = 0; i <= steps; i++) {
    const z = zMin + ((zMax - zMin) * i) / steps;
    const h = terrain.height(0, z);
    vertices.push(-xHalf, h, z, xHalf, h, z);
  }
  const indices = [];
  for (let i = 0; i < steps; i++) {
    const a = i * 2,
      b = i * 2 + 1,
      c = i * 2 + 2,
      d = i * 2 + 3;
    indices.push(a, b, d, a, d, c);
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, new THREE.MeshBasicMaterial({ color: new THREE.Color(0.3, 0.34, 0.4), side: THREE.DoubleSide }));
}

async function simulateRoute(terrain, opts) {
  const gltf = await fresh();
  const controller = new LocomotionController(gltf.scene, gltf, {
    terrain,
    moveSpeed: opts.moveSpeed,
    syncPhaseToSpeed: opts.syncPhaseToSpeed,
  });
  const dt = 1 / 60;
  controller.reset([0, -1.5], 0);
  const frames = [];
  const snapshots = [];
  const startZ = -1.5,
    endZ = 1.5;
  let phase = 'forward';
  let t = 0;
  let stopTimer = 0;
  let stop1StartPos = null;
  let forwardEnd = null;
  let stop2StartPos = null;
  let stop1HoldDrift = null;
  let stop2HoldDrift = null;
  for (let i = 0; i < 60 * 15; i++) {
    if (phase === 'forward' && controller.position.z >= endZ) {
      phase = 'stop1';
      stopTimer = 0;
      stop1StartPos = controller.position.clone();
      forwardEnd = { x: controller.position.x, y: controller.position.y, z: controller.position.z };
    } else if (phase === 'reverse' && controller.position.z <= startZ) {
      phase = 'stop2';
      stopTimer = 0;
      stop2StartPos = controller.position.clone();
    }
    const input =
      phase === 'forward'
        ? { dx: 0, dz: 1, magnitude: 1 }
        : phase === 'reverse'
          ? { dx: 0, dz: -1, magnitude: 1 }
          : null;
    const snap = controller.update(dt, input);
    t += dt;
    const left = soleWorldPoint(gltf.scene, 'left');
    const right = soleWorldPoint(gltf.scene, 'right');
    frames.push({
      time: controller.elapsed,
      left: { x: left.x, y: left.y, z: left.z },
      right: { x: right.x, y: right.y, z: right.z },
      moving: snap.displacement > 0,
      walkPhase: snap.walkPhase,
      walkWeight: snap.walkWeight,
      phase,
    });
    snapshots.push(snap);
    if (phase === 'stop1' || phase === 'stop2') {
      stopTimer += dt;
      if (stopTimer >= 0.6) {
        if (phase === 'stop1') {
          stop1HoldDrift = Math.hypot(
            controller.position.x - stop1StartPos.x,
            controller.position.z - stop1StartPos.z
          );
          phase = 'reverse';
        } else {
          stop2HoldDrift = Math.hypot(
            controller.position.x - stop2StartPos.x,
            controller.position.z - stop2StartPos.z
          );
          break;
        }
      }
    }
  }
  const summary = summarizeFootFrames(frames, terrain);
  const last = snapshots[snapshots.length - 1];
  const movingFrames = frames.filter((f) => f.moving).length;
  function phaseFootShift(phaseName) {
    const seg = frames.filter((f) => f.phase === phaseName);
    if (seg.length < 2) return null;
    const a = seg[0],
      b = seg[seg.length - 1];
    return {
      left: Math.hypot(b.left.x - a.left.x, b.left.z - a.left.z),
      right: Math.hypot(b.right.x - a.right.x, b.right.z - a.right.z),
      frames: seg.length,
    };
  }
  return {
    terrain: terrain.name,
    syncPhaseToSpeed: opts.syncPhaseToSpeed,
    moveSpeed: opts.moveSpeed,
    frames: frames.length,
    movingFrames,
    summary,
    final: { x: controller.position.x, y: controller.position.y, z: controller.position.z, yaw: controller.yaw },
    forwardEnd,
    stopDriftFromRelease: Math.max(stop1HoldDrift ?? 0, stop2HoldDrift ?? 0),
    stop1HoldDrift,
    stop2HoldDrift,
    stopFootShift: { stop1: phaseFootShift('stop1'), stop2: phaseFootShift('stop2') },
    finalWeights: { walk: last.walkWeight, idle: last.idleWeight },
    controller,
    gltf,
  };
}

// 平路与已知 8° 坡各走一个往返：校正前（0.85m/s 且动画相位不随速度）与校正后（相位随速度同步）
const flat = FLAT_TERRAIN;
const slope = makeSlopeTerrain(8);
const slopeRad = (8 * Math.PI) / 180;
const cases = [
  ['flat-before', flat, { moveSpeed: 0.85, syncPhaseToSpeed: false }],
  ['flat-after', flat, { moveSpeed: 0.85, syncPhaseToSpeed: true }],
  ['flat-nominal', flat, { moveSpeed: NOMINAL_WALK_SPEED, syncPhaseToSpeed: true }],
  ['slope-before', slope, { moveSpeed: 0.85, syncPhaseToSpeed: false }],
  ['slope-after', slope, { moveSpeed: 0.85, syncPhaseToSpeed: true }],
  ['slope-nominal', slope, { moveSpeed: NOMINAL_WALK_SPEED, syncPhaseToSpeed: true }],
];
const routeResults = {};
for (const [name, terrain, opts] of cases) {
  const res = await simulateRoute(terrain, opts);
  const s = res.summary;
  routeResults[name] = {
    terrain: res.terrain,
    syncPhaseToSpeed: res.syncPhaseToSpeed,
    moveSpeed: res.moveSpeed,
    frames: res.frames,
    movingFrames: res.movingFrames,
    left: {
      supportFrames: s.left.supportFrames,
      segments: s.left.supportSegments,
      maxHorizontalDrift: s.left.maxHorizontalDrift,
      meanSegmentDrift: s.left.meanSegmentDrift,
      worstSegment: s.left.worstSegment,
      minHeight: s.left.minHeight,
      maxHeight: s.left.maxHeight,
    },
    right: {
      supportFrames: s.right.supportFrames,
      segments: s.right.supportSegments,
      maxHorizontalDrift: s.right.maxHorizontalDrift,
      meanSegmentDrift: s.right.meanSegmentDrift,
      worstSegment: s.right.worstSegment,
      minHeight: s.right.minHeight,
      maxHeight: s.right.maxHeight,
    },
    maxHorizontalDrift: s.maxHorizontalDrift,
    minSoleHeight: s.minSoleHeight,
    maxSoleHeight: s.maxSoleHeight,
    stopDriftFromRelease: res.stopDriftFromRelease,
    stopFootShift: res.stopFootShift,
    finalWeights: res.finalWeights,
    finalPosition: res.final,
    forwardEnd: res.forwardEnd,
  };
  if (name === 'slope-after') {
    routeResults[name].forwardEnd = res.forwardEnd;
    routeResults[name].expectedRise = (res.forwardEnd.z + 1.5) * Math.tan(slopeRad);
    routeResults[name].observedRise = res.forwardEnd.y - slope.height(0, -1.5);
    routeResults[name].rootPitchRad = res.controller.currentSlope;
    assert.ok(Math.abs(routeResults[name].observedRise - routeResults[name].expectedRise) < 1e-6);
    assert.ok(Math.abs(res.controller.currentSlope - slopeRad) < 1e-6);
  }
  assert.ok(res.stopDriftFromRelease !== null && res.stopDriftFromRelease < 0.02, name + ' 松手后不应继续滑行: ' + res.stopDriftFromRelease);
  assert.ok(res.finalWeights.idle > 0.99, name + ' 结束应回到待机');
  assert.ok(s.left.supportFrames > 30 && s.right.supportFrames > 30, name + ' 应识别到左右脚支撑帧');
  assert.ok(s.minSoleHeight > -0.06, name + ' 支撑期脚底不应明显穿入地面: ' + s.minSoleHeight);
  if (name.endsWith('after') || name.endsWith('nominal')) {
    assert.ok(s.maxHorizontalDrift < 0.025, name + ' 校正后足滑应很小: ' + s.maxHorizontalDrift);
  }
  if (name.endsWith('before')) {
    assert.ok(s.maxHorizontalDrift > 0.04, name + ' 校正前应观察到明显足滑: ' + s.maxHorizontalDrift);
  }
  if (name === 'flat-before' || name === 'slope-before') {
    routeResults[name].beforeComparison = true;
  }
  report.routes[name] = routeResults[name];
}

// 转向与停步：输入方向变化后朝向应正确，停步后位置不变
{
  const gltf = await fresh();
  const controller = new LocomotionController(gltf.scene, gltf, { terrain: flat });
  controller.reset([0, 0], 0);
  const dt = 1 / 60;
  const trace = [];
  for (let i = 0; i < 90; i++) {
    const snap = controller.update(dt, { dx: 1, dz: 0, magnitude: 1 });
    trace.push(snap);
  }
  for (let i = 0; i < 30; i++) controller.update(dt, null);
  const stopPos = [controller.position.x, controller.position.z];
  const stopSnap = controller.snapshot();
  for (let i = 0; i < 60; i++) controller.update(dt, null);
  const afterWaitPos = [controller.position.x, controller.position.z];
  const afterWaitSnap = controller.snapshot();
  const facing = [Math.sin(controller.yaw), Math.cos(controller.yaw)];
  report.turnAndStop = {
    targetYaw: Math.PI / 2,
    finalYaw: controller.yaw,
    facingDotTarget: facing[0] * 1 + facing[1] * 0,
    movedX: controller.position.x,
    stopPos,
    afterWaitPos,
    stopHoldDelta: Math.hypot(afterWaitPos[0] - stopPos[0], afterWaitPos[1] - stopPos[1]),
    idleWeightAtStop: stopSnap.idleWeight,
    idleWeightAfterWait: afterWaitSnap.idleWeight,
    sampleTrace: trace.filter((_, i) => i % 15 === 0).map((s) => ({ t: Number(s.time.toFixed(2)), x: Number(s.x.toFixed(3)), z: Number(s.z.toFixed(3)), yaw: Number(s.yaw.toFixed(3)), speed: Number(s.speed.toFixed(3)) })),
  };
  assert.ok(Math.abs(controller.yaw - Math.PI / 2) < 0.02, '转向后应面向 +X');
  assert.ok(controller.position.x > 0.5 && Math.abs(controller.position.z) < 0.05);
  assert.ok(report.turnAndStop.stopHoldDelta < 1e-9, '停步等待期间位置不变');
  assert.ok(afterWaitSnap.idleWeight > 0.99, '停步后恢复到待机');
}

// 撞墙/边界停止：按住输入也不滑行
{
  const gltf = await fresh();
  const controller = new LocomotionController(gltf.scene, gltf, { terrain: flat, bounds: { minX: -2, maxX: 2, minZ: -2, maxZ: 0.5 } });
  controller.reset([0, 0], 0);
  const dt = 1 / 60;
  let hitTime = null;
  for (let i = 0; i < 120; i++) {
    const snap = controller.update(dt, { dx: 0, dz: 1, magnitude: 1 });
    if (snap.blocked && hitTime === null) hitTime = snap.time;
  }
  const posAtEnd = [controller.position.x, controller.position.z];
  let maxDeltaAfterHit = 0;
  for (let i = 0; i < 60; i++) {
    const before = [controller.position.x, controller.position.z];
    controller.update(dt, { dx: 0, dz: 1, magnitude: 1 });
    maxDeltaAfterHit = Math.max(maxDeltaAfterHit, Math.hypot(controller.position.x - before[0], controller.position.z - before[1]));
  }
  report.wallStop = { hitTime, posAtEnd, maxDeltaAfterHit, finalZ: controller.position.z, blocked: controller.snapshot().blocked };
  assert.ok(hitTime !== null, '应检测到边界阻挡');
  assert.ok(controller.position.z <= 0.5 + 1e-6);
  assert.ok(maxDeltaAfterHit < 1e-9, '撞墙后按住输入不应滑行');
}

// Node 软件投影：平路与坡面行走侧视抽查
async function renderRouteShot(name, terrain, controller, gltf) {
  const scene = new THREE.Scene();
  const ground = makeGround(terrain);
  scene.add(ground);
  // 从原 gltf 场景分离并复用（重新创建避免影响原测试）
  const gltf2 = await fresh();
  const c2 = new LocomotionController(gltf2.scene, gltf2, { terrain, moveSpeed: NOMINAL_WALK_SPEED, syncPhaseToSpeed: true });
  c2.reset([0, -1.5], 0);
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) c2.update(dt, { dx: 0, dz: 1, magnitude: 1 });
  scene.add(gltf2.scene);
  scene.updateMatrixWorld(true);
  const cam = new THREE.PerspectiveCamera(34, 800 / 520, 0.05, 40);
  cam.position.set(3.6, 1.0, 0);
  cam.lookAt(new THREE.Vector3(0, 0.65, 0));
  cam.updateMatrixWorld(true);
  const png = renderScenePng(scene, cam, 800, 520, { background: [0.1, 0.12, 0.16] });
  const file = join(OUT, name + '.png');
  await writeFile(file, png);
  report.visual.push({ name, file: file.replace(REPO + '\\', '').replace(REPO + '/', ''), slope: c2.currentSlope, position: c2.position.toArray(), time: c2.elapsed });
  void controller;
  void gltf;
}
await renderRouteShot('walk-flat-side', flat, null, null);
await renderRouteShot('walk-slope8-side', slope, null, null);

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      asset: report.asset,
      clipCheck: report.clipCheck,
      routes: Object.fromEntries(
        Object.entries(report.routes).map(([k, v]) => [
          k,
          {
            maxHorizontalDrift: Number(v.maxHorizontalDrift.toFixed(4)),
            leftMaxDrift: Number(v.left.maxHorizontalDrift.toFixed(4)),
            rightMaxDrift: Number(v.right.maxHorizontalDrift.toFixed(4)),
            leftWorst: v.left.worstSegment,
            rightWorst: v.right.worstSegment,
            minSoleHeight: Number(v.minSoleHeight.toFixed(4)),
            stopDriftFromRelease: Number(v.stopDriftFromRelease.toFixed(6)),
            supportFrames: { left: v.left.supportFrames, right: v.right.supportFrames },
            observedRise: v.observedRise,
          },
        ])
      ),
      turnAndStop: report.turnAndStop,
      wallStop: report.wallStop,
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
