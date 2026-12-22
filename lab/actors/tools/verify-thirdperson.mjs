import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { loadGlbBytes, THREE } from '../src/common.js';
import {
  ROUTE,
  ROUTE_TERRAIN,
  routeHeight,
  routeObstacles,
  ThirdPersonWorld,
  InputMapper,
  FollowCamera,
  FirstPersonRig,
  promptAt,
  segmentBlocked,
  pointInsideBox,
  buildRouteVisual,
} from '../src/thirdperson-core.js';
import { renderScenePng } from './lib/software-render.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C04');
await mkdir(OUT, { recursive: true });
const avatarBytes = await readFile(join(LAB, 'dist/avatars/kanata-passenger.glb'));
const meta = JSON.parse(await readFile(join(LAB, 'dist/avatars/kanata-passenger.meta.json'), 'utf8'));

const report = {
  route: {
    capsule: { radius: ROUTE.capsuleRadius, height: ROUTE.capsuleHeight, avatarHeight: meta.heightMeters },
    slopeDeg: ROUTE.slopeDeg,
    slopeRise: ROUTE.slopeRise,
    stairs: { count: ROUTE.stairCount, rise: ROUTE.stairHeight, depth: ROUTE.stairDepth },
    door: { width: ROUTE.doorWidth, height: ROUTE.doorHeight, thickness: ROUTE.doorThickness },
    platformY: ROUTE.platformY,
    narrowDoorWidth: 0.4,
    railHeight: 1.0,
    waypoints: ROUTE.waypoints,
    expected: { start: [0, 0, 0], topAfterDoor: [0, ROUTE.platformY, 9.6] },
  },
  routeRun: null,
  doorOcclusion: null,
  wallOcclusion: null,
  rotateRecenter: null,
  counterexamples: {},
  inputMapper: null,
  backgroundStop: null,
  firstPerson: null,
  modeSwitch: null,
  visibilityCompare: [],
  visual: [],
  limits: [
    '未在真实浏览器中执行键鼠/双指 CDP 事件（本机 DSH Windows 沙箱阻止 Chrome）；Node 侧验证输入映射与控制器，页面含键鼠/触摸处理待浏览器复测',
    '角色为 KANATA 自制程序样件（1.70m），路线为程序灰盒，不代表日坂真实地形或碰撞',
  ],
};

async function freshWorld(camera) {
  const gltf = await loadGlbBytes(new Uint8Array(avatarBytes));
  const world = new ThirdPersonWorld(gltf, { camera });
  return { gltf, world };
}
function makeCamera() {
  return new THREE.PerspectiveCamera(55, 1152 / 720, 0.05, 80);
}

// 1) 主路线往返（第三人称 + 镜头偏转 0.55 rad 以触发门框遮挡）
{
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  world.reset([0, 0], 0);
  world.follow.yaw = 0.55;
  world.follow.pitch = 0.34;
  world.updateCamera(0);
  const waypoints = [
    [0, 2.6],
    [0, 4.2],
    [0, 6.1],
    [0, 7.0],
    [0, 9.6],
    [0, 7.0],
    [0, 6.1],
    [0, 4.2],
    [0, 2.6],
    [0, 0],
  ];
  const dt = 1 / 60;
  const trace = [];
  let blockedHits = 0;
  let maxGroundError = 0;
  let minY = Infinity,
    maxY = -Infinity;
  let reachedAll = true;
  let stepFrames = 0;
  for (const wp of waypoints) {
    let reached = false;
    let guard = 0;
    while (guard++ < 60 * 8) {
      const dx = wp[0] - world.controller.position.x;
      const dz = wp[1] - world.controller.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        reached = true;
        break;
      }
      const res = world.update(dt, { dx: dx / dist, dz: dz / dist, magnitude: 1 });
      stepFrames++;
      if (res.snap.blocked) blockedHits++;
      const err = Math.abs(res.snap.y - routeHeight(res.snap.x, res.snap.z));
      maxGroundError = Math.max(maxGroundError, err);
      minY = Math.min(minY, res.snap.y);
      maxY = Math.max(maxY, res.snap.y);
      trace.push({
        t: res.snap.time,
        x: res.snap.x,
        y: res.snap.y,
        z: res.snap.z,
        blocked: res.snap.blocked,
        camDistance: res.cam.distance,
        camOccluded: res.cam.occluded,
        camInsideWall: res.cam.insideWall,
        targetBlockedBy: res.cam.targetBlockedBy,
        prompt: res.prompt,
      });
    }
    if (!reached) reachedAll = false;
  }
  // 停步并回正镜头
  for (let i = 0; i < 60; i++) {
    const res = world.update(dt, null);
    if (res.snap.blocked) blockedHits++;
  }
  world.follow.recenter();
  const yawBefore = world.follow.yaw;
  for (let i = 0; i < 90; i++) world.update(dt, null);
  const yawAfter = world.follow.yaw;
  const finalDist = world.follow.currentDistance;
  const stats = { ...world.follow.stats };
  const prompts = [...new Set(trace.map((f) => f.prompt))];
  report.routeRun = {
    reachedAll,
    waypoints: waypoints.length,
    frames: stepFrames,
    simulatedSeconds: Number((stepFrames / 60).toFixed(2)),
    blockedHits,
    maxGroundError,
    minY,
    maxY,
    finalPosition: world.controller.position.toArray(),
    finalIdleWeight: world.controller.snapshot().idleWeight,
    cameraStats: stats,
    cameraDistanceAfterRecenter: finalDist,
    cameraYawBeforeRecenter: yawBefore,
    cameraYawAfterRecenter: yawAfter,
    promptsSeen: prompts,
    sampleTrace: trace.filter((_, i) => i % 90 === 0),
  };
  assert.ok(reachedAll, '第三人称应完成主路线往返');
  assert.equal(blockedHits, 0, '主路线不应撞墙阻挡');
  assert.ok(maxGroundError < 1e-6, '脚下高度应贴合路线地形');
  assert.ok(minY <= 1e-6 && maxY >= ROUTE.platformY - 1e-4, '应经过平路与上层平台高度');
  assert.ok(stats.occludedTime > 0, '偏转镜头穿过门框时应发生遮挡');
  assert.equal(stats.insideWallFrames, 0, '镜头不应进入障碍体');
  assert.equal(stats.targetVisibleFrames, stats.totalFrames, '角色目标点不应被遮挡');
  assert.ok(Math.abs(finalDist - world.follow.distance) < 0.02, '离开遮挡后镜头距离应恢复');
  assert.ok(Math.abs(yawAfter - world.controller.yaw) < 0.02, '回正后镜头应跟随角色朝向');
  assert.ok(world.controller.snapshot().idleWeight > 0.99, '停步后应回到待机');
  assert.ok(prompts.length >= 6, '路线提示应随位置变化');
}

// 2) 靠墙遮挡与门框后恢复
{
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  // 玩家在门后平台，镜头偏转使期望机位穿入门框墙体
  world.reset([0, 9.3], 0);
  world.follow.yaw = 0.65;
  world.follow.pitch = 0.34;
  world.updateCamera(0);
  const dt = 1 / 60;
  const frames = [];
  for (let i = 0; i < 40; i++) {
    const res = world.update(dt, null);
    frames.push({ distance: res.cam.distance, occluded: res.cam.occluded, inside: res.cam.insideWall, blocked: res.cam.targetBlockedBy, pos: res.cam.position });
  }
  const occludedFrames = frames.filter((f) => f.occluded).length;
  const minDist = Math.min(...frames.map((f) => f.distance));
  assert.ok(occludedFrames > 0, '靠墙时镜头应收到遮挡限制');
  assert.ok(minDist < 2.5, '遮挡时镜头应明显收近');
  assert.ok(frames.every((f) => !f.inside), '遮挡时镜头不应进入墙体');
  assert.ok(frames.every((f) => f.blocked === null), '镜头收近后目标点仍可见');
  // 回正恢复
  world.follow.recenter();
  let recoveredAt = null;
  let maxStep = 0;
  let prev = frames[frames.length - 1].pos;
  for (let i = 0; i < 120; i++) {
    const res = world.update(dt, null);
    const step = Math.hypot(
      res.cam.position[0] - prev[0],
      res.cam.position[1] - prev[1],
      res.cam.position[2] - prev[2]
    );
    maxStep = Math.max(maxStep, step);
    prev = res.cam.position;
    if (recoveredAt === null && Math.abs(res.cam.distance - world.follow.distance) < 0.02) recoveredAt = i / 60;
  }
  report.wallOcclusion = {
    occludedFrames,
    minDistance: minDist,
    desiredDistance: world.follow.distance,
    insideWallFrames: world.follow.stats.insideWallFrames,
    recoveredAtSeconds: recoveredAt,
    maxCameraStepDuringRecovery: maxStep,
    finalDistance: world.follow.currentDistance,
    finalYaw: world.follow.yaw,
  };
  assert.ok(recoveredAt !== null && recoveredAt < 1.2, '回正后镜头距离应在 1.2s 内恢复');
  assert.ok(maxStep < 0.8, '恢复过程镜头不应大幅跳变: ' + maxStep);

  // 穿过门框：起始在平台前，向门内走，镜头保持偏转
  world.reset([0, 7.9], 0);
  world.follow.yaw = 0.65;
  world.updateCamera(0);
  const trace = [];
  let insideFrames = 0,
    blockedTargets = 0,
    occluded = 0,
    minD = Infinity;
  for (let i = 0; i < 60 * 4; i++) {
    const dz = 9.6 - world.controller.position.z;
    if (Math.abs(dz) < 0.1) break;
    const res = world.update(dt, { dx: 0, dz: Math.sign(dz), magnitude: 1 });
    if (res.cam.insideWall) insideFrames++;
    if (res.cam.targetBlockedBy) blockedTargets++;
    if (res.cam.occluded) occluded++;
    minD = Math.min(minD, res.cam.distance);
    trace.push({ z: res.snap.z, distance: res.cam.distance, occluded: res.cam.occluded, inside: res.cam.insideWall, blocked: res.cam.targetBlockedBy });
  }
  // 回正并远离
  world.follow.recenter();
  for (let i = 0; i < 120; i++) world.update(dt, null);
  report.doorOcclusion = {
    finalZ: world.controller.position.z,
    frames: trace.length,
    occludedFrames: occluded,
    insideWallFrames: insideFrames,
    targetBlockedFrames: blockedTargets,
    minDistance: minD,
    finalDistance: world.follow.currentDistance,
    finalYaw: world.follow.yaw,
  };
  assert.ok(Math.abs(world.controller.position.z - 9.6) < 0.15, '应穿过门框到达平台 (z=9.6)');
  assert.equal(insideFrames, 0);
  assert.equal(blockedTargets, 0);
  assert.ok(occluded > 0);
  assert.ok(Math.abs(world.follow.currentDistance - world.follow.distance) < 0.02);
}

// 3) 旋转与回正
{
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  world.reset([0, 0], 0);
  world.update(dtSafe(), null);
  const dt = 1 / 60;
  world.follow.rotate(1.2, 0.2);
  for (let i = 0; i < 30; i++) world.update(dt, null);
  const yawAfterRotate = world.follow.yaw;
  const pitchAfterRotate = world.follow.pitch;
  let maxStep = 0,
    prev = world.follow.camera.position.clone();
  world.follow.recenter();
  for (let i = 0; i < 90; i++) {
    world.update(dt, null);
    maxStep = Math.max(maxStep, world.follow.camera.position.distanceTo(prev));
    prev = world.follow.camera.position.clone();
  }
  report.rotateRecenter = {
    yawAfterRotate,
    pitchAfterRotate,
    yawAfterRecenter: world.follow.yaw,
    playerYaw: world.controller.yaw,
    maxStepDuringRecenter: maxStep,
    finalPitch: world.follow.pitch,
  };
  assert.ok(Math.abs(yawAfterRotate - 1.2) < 1e-6);
  assert.ok(Math.abs(pitchAfterRotate - 0.54) < 1e-6);
  assert.ok(Math.abs(world.follow.yaw - world.controller.yaw) < 0.02);
  assert.ok(maxStep < 0.8);
}
function dtSafe() {
  return 1 / 60;
}

// 4) 反例：窄门、栏杆、轨道边界
{
  const dt = 1 / 60;
  async function runCounter(name, start, inputDir, frames = 180, expect) {
    const camera = makeCamera();
    const { world } = await freshWorld(camera);
    world.reset(start, 0);
    let blockedFrames = 0;
    let lastPos = world.controller.position.clone();
    let maxStepAfterBlock = 0;
    for (let i = 0; i < frames; i++) {
      const res = world.update(dt, { dx: inputDir[0], dz: inputDir[1], magnitude: 1 });
      if (res.snap.blocked) {
        blockedFrames++;
        maxStepAfterBlock = Math.max(maxStepAfterBlock, Math.hypot(res.snap.x - lastPos.x, res.snap.z - lastPos.z));
      }
      lastPos.set(res.snap.x, res.snap.y, res.snap.z);
    }
    const final = world.controller.position.toArray();
    const prompt = promptAt(final[0], final[2], 'third');
    const out = { name, start, final, blockedFrames, maxStepAfterBlock, finalYaw: world.controller.yaw, prompt, expect };
    report.counterexamples[name] = out;
    expect(out, final);
    return out;
  }
  await runCounter('narrowDoor', [-2.5, 0], [0, 1], 180, (out, final) => {
    assert.ok(final[2] < 1.8, '窄门反例应被 0.40m 门洞挡住，实际 z=' + final[2]);
    assert.ok(out.blockedFrames > 0);
    assert.ok(out.maxStepAfterBlock < 1e-9, '顶住门框后不应继续滑行');
  });
  await runCounter('rail', [0.5, 0.5], [1, 0], 180, (out, final) => {
    assert.ok(final[0] < 0.8 && final[0] > 0.65, '栏杆反例应停在栏杆前，实际 x=' + final[0]);
    assert.ok(out.blockedFrames > 0);
    assert.ok(out.maxStepAfterBlock < 1e-9);
  });
  await runCounter('trackBoundary', [0, 8.9], [0, 1], 180, (out, final) => {
    assert.ok(final[2] < 10.0 && final[2] > 9.7, '轨道边界应挡住，实际 z=' + final[2]);
    assert.ok(Math.abs(final[1] - ROUTE.platformY) < 1e-5);
    assert.ok(out.blockedFrames > 0);
    assert.ok(out.maxStepAfterBlock < 1e-9);
  });
  // 主路线门框可通过（对照）
  await runCounter('mainDoorPass', [0, 7.9], [0, 1], 180, (out, final) => {
    assert.ok(final[2] > 8.8, '主路线 0.90m 门框应可通过，实际 z=' + final[2]);
  });
}

// 5) 输入映射：键盘、触摸摇杆、切后台停止
{
  const mapper = new InputMapper();
  mapper.setKey('w', true);
  const keyFwd = { move: mapper.moveVector(), world: mapper.worldDirection(0) };
  mapper.setKey('d', true);
  const keyDiag = { move: mapper.moveVector(), world: mapper.worldDirection(Math.PI / 2) };
  mapper.clear();
  mapper.setTouchStick(0.5, 0.5);
  const touch = { move: mapper.moveVector(), world: mapper.worldDirection(0) };
  mapper.setTouchStick(0, 1);
  const touchForward = { move: mapper.moveVector(), world: mapper.worldDirection(Math.PI / 2) };
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  world.reset([0, 0], 0);
  // 键鼠映射控制往返
  mapper.clear();
  mapper.setKey('w', true);
  const dt = 1 / 60;
  let reachedTop = false;
  for (let i = 0; i < 60 * 12; i++) {
    const dir = mapper.worldDirection(world.follow.yaw);
    const res = world.update(dt, dir);
    if (res.snap.z >= 9.6) {
      reachedTop = true;
      break;
    }
  }
  mapper.clear();
  mapper.setKey('s', true);
  let reachedStart = false;
  for (let i = 0; i < 60 * 12; i++) {
    const dir = mapper.worldDirection(world.follow.yaw);
    const res = world.update(dt, dir);
    if (res.snap.z <= 0.12) {
      reachedStart = true;
      break;
    }
  }
  mapper.clear();
  for (let i = 0; i < 30; i++) world.update(dt, null);
  const posAfterKey = world.controller.position.toArray();
  // 触摸摇杆（双指之一，另指用于镜头拖动在页面中实现）
  mapper.setTouchStick(0, 1);
  let touchReached = false;
  for (let i = 0; i < 60 * 8; i++) {
    const dir = mapper.worldDirection(world.follow.yaw);
    const res = world.update(dt, dir);
    if (res.snap.z >= 4.0) {
      touchReached = true;
      break;
    }
  }
  mapper.clear();
  const touchStopSpeed = world.update(dt, null).snap.speed;
  report.inputMapper = {
    keyFwd,
    keyDiag,
    touch,
    touchForward,
    keyboardRoundTrip: reachedTop && reachedStart,
    posAfterKeyboardStop: posAfterKey,
    touchReachedSlope: touchReached,
    touchStopSpeed,
  };
  assert.ok(reachedTop && reachedStart, '键盘输入应完成主路线往返');
  assert.ok(touchReached, '触摸摇杆输入应能走到坡道');
  assert.ok(Math.abs(touch.move.magnitude - Math.SQRT1_2) < 1e-6);
  assert.ok(Math.abs(keyFwd.world.dx) < 1e-9 && Math.abs(keyFwd.world.dz - 1) < 1e-9);
  assert.ok(Math.abs(keyDiag.move.magnitude - 1) < 1e-6);
  assert.ok(Math.abs(touchForward.world.dx - 1) < 1e-9);
  assert.equal(touchStopSpeed, 0);
}
// 切后台停止：移动中清空输入并停步
{
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  world.reset([0, 0], 0);
  const mapper = new InputMapper();
  mapper.setKey('w', true);
  const dt = 1 / 60;
  for (let i = 0; i < 60; i++) world.update(dt, mapper.worldDirection(world.follow.yaw));
  const movingPos = world.controller.position.clone();
  const movingSpeed = world.controller.snapshot().speed;
  mapper.setBackground(true);
  const dirAfter = mapper.worldDirection(world.follow.yaw);
  let maxStep = 0;
  for (let i = 0; i < 60; i++) {
    const res = world.update(dt, dirAfter);
    maxStep = Math.max(maxStep, Math.hypot(res.snap.x - movingPos.x, res.snap.z - movingPos.z));
    movingPos.set(res.snap.x, res.snap.y, res.snap.z);
  }
  report.backgroundStop = {
    movingSpeedBefore: movingSpeed,
    directionAfterBackground: dirAfter,
    maxStepAfterBackground: maxStep,
    idleWeightAfter: world.controller.snapshot().idleWeight,
    moveVectorAfter: mapper.moveVector(),
  };
  assert.ok(Math.abs(movingSpeed - 1) < 1e-6, '移动速度应接近 1 m/s: ' + movingSpeed);
  assert.equal(dirAfter, null);
  assert.ok(maxStep < 1e-9, '切后台后不应继续滑行');
  assert.ok(world.controller.snapshot().idleWeight > 0.99);
}

// 6) 第一人称与模式切换、可见性对照
{
  const camera = makeCamera();
  const { world } = await freshWorld(camera);
  world.reset([0, 0], 0);
  world.setMode('first');
  const dt = 1 / 60;
  const forward = [
    [0, 2.6],
    [0, 4.2],
    [0, 6.1],
    [0, 7.0],
    [0, 9.6],
  ];
  const back = [
    [0, 7.0],
    [0, 6.1],
    [0, 4.2],
    [0, 2.6],
    [0, 0],
  ];
  let firstEyeOk = true;
  let firstRouteOk = true;
  let blockedOnFirstRoute = 0;
  const prompts = new Set();
  const visibility = [];
  for (const wp of [...forward, ...back]) {
    let guard = 0;
    let reached = false;
    while (guard++ < 60 * 8) {
      const dx = wp[0] - world.controller.position.x;
      const dz = wp[1] - world.controller.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) {
        reached = true;
        break;
      }
      const res = world.update(dt, { dx: dx / dist, dz: dz / dist, magnitude: 1 });
      prompts.add(res.prompt);
      if (res.snap.blocked) blockedOnFirstRoute++;
      const expectedEye = routeHeight(res.snap.x, res.snap.z) + ROUTE.eyeHeight;
      if (Math.abs(res.cam.position[1] - expectedEye) > 1e-4) firstEyeOk = false;
    }
    if (!reached) firstRouteOk = false;
  }
  for (let i = 0; i < 30; i++) world.update(dt, null);
  const firstRouteEnd = {
    position: world.controller.position.toArray(),
    idleWeight: world.controller.snapshot().idleWeight,
    yaw: world.controller.yaw,
  };
  // 可见性对照（在 5 个位置比较第一人称视线与第三人称镜头/目标）
  world.reset([0, 0], 0);
  world.setMode('third');
  world.follow.yaw = 0.65;
  for (const wp of forward) {
    let guard = 0;
    while (guard++ < 60 * 10) {
      const dx = wp[0] - world.controller.position.x;
      const dz = wp[1] - world.controller.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) break;
      world.update(dt, { dx: dx / dist, dz: dz / dist, magnitude: 1 });
    }
    const p = world.controller.position;
    const eye = new THREE.Vector3(p.x, routeHeight(p.x, p.z) + ROUTE.eyeHeight, p.z);
    const nextTarget = new THREE.Vector3(wp[0], routeHeight(wp[0], wp[1]) + 1.0, wp[1]);
    const fpBlocked = segmentBlocked(eye, nextTarget, routeObstacles());
    const tp = world.updateCamera(dt);
    const fpRig = new FirstPersonRig({ camera: makeCamera(), terrain: ROUTE_TERRAIN });
    const fp = fpRig.update({ x: p.x, y: p.y, z: p.z, yaw: world.controller.yaw }, world.controller.yaw);
    visibility.push({
      position: [Number(p.x.toFixed(3)), Number(p.z.toFixed(3))],
      firstPersonEye: fp.position.map((v) => Number(v.toFixed(3))),
      firstPersonNextWaypointBlocked: fpBlocked ? fpBlocked.box : null,
      thirdPersonCamera: tp.position.map((v) => Number(v.toFixed(3))),
      thirdPersonDistance: Number(tp.distance.toFixed(3)),
      thirdPersonOccluded: tp.occluded,
      thirdPersonTargetBlockedBy: tp.targetBlockedBy,
      prompt: promptAt(p.x, p.z, 'first'),
    });
  }
  // 切回第三人称，确认位置/路线/提示保持，再切回第一人称
  const posBefore = world.controller.position.toArray();
  const yawBefore = world.controller.yaw;
  world.setMode('third');
  const posAfterThird = world.controller.position.toArray();
  const promptAfterThird = promptAt(world.controller.position.x, world.controller.position.z, 'third');
  world.setMode('first');
  const posAfterFirst = world.controller.position.toArray();
  const promptAfterFirst = promptAt(world.controller.position.x, world.controller.position.z, 'first');
  report.firstPerson = {
    routeRoundTrip: firstRouteOk,
    eyeHeight: ROUTE.eyeHeight,
    eyeHeightMatchesGround: firstEyeOk,
    blockedOnRoute: blockedOnFirstRoute,
    promptsSeen: [...prompts],
    routeEnd: firstRouteEnd,
  };
  report.modeSwitch = {
    positionPreservedThird: posBefore.every((v, i) => Math.abs(v - posAfterThird[i]) < 1e-9),
    positionPreservedFirst: posBefore.every((v, i) => Math.abs(v - posAfterFirst[i]) < 1e-9),
    yawPreserved: Math.abs(yawBefore - world.controller.yaw) < 1e-9,
    promptAfterThird,
    promptAfterFirst,
  };
  report.visibilityCompare = visibility;
  assert.ok(firstRouteOk, '第一人称应完成主路线往返');
  assert.ok(firstEyeOk, '第一人称视点高度应等于地面 + 1.55m');
  assert.equal(blockedOnFirstRoute, 0);
  assert.ok(firstRouteEnd.idleWeight > 0.99, '第一人称路线结束时也回到待机');
  assert.ok(report.modeSwitch.positionPreservedThird && report.modeSwitch.positionPreservedFirst);
  assert.ok(report.modeSwitch.promptAfterThird.length > 0 && report.modeSwitch.promptAfterFirst.length > 0);
  assert.ok(visibility.every((v) => v.firstPersonNextWaypointBlocked === null), '第一人称沿主路线到下一路点应无遮挡');
  assert.ok(visibility.every((v) => v.thirdPersonTargetBlockedBy === null), '第三人称目标点不应被遮挡');
}

// 7) 软件投影抽查（非 WebGL）
{
  const gltf = await loadGlbBytes(new Uint8Array(avatarBytes));
  const camera = makeCamera();
  const world = new ThirdPersonWorld(gltf, { camera });
  const scene = new THREE.Scene();
  scene.add(buildRouteVisual());
  scene.add(gltf.scene);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(8, 14),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.2, 0.23, 0.28), side: THREE.DoubleSide })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(0, -0.12, 5);
  scene.add(ground);
  const shots = [
    ['third-start', [0, 0], 0, 0.0, 0.34],
    ['third-slope', [0, 4.5], 0, 0.0, 0.34],
    ['third-door-occluded', [0, 9.3], 0, 0.65, 0.34],
    ['third-platform-recentered', [0, 9.4], 0, 0.0, 0.34],
  ];
  for (const [name, start, yaw, camYaw, pitch] of shots) {
    world.reset(start, yaw);
    world.follow.yaw = camYaw;
    world.follow.pitch = pitch;
    world.update(1 / 60, null);
    world.updateCamera(1 / 60);
    const renderCam = new THREE.PerspectiveCamera(55, 900 / 600, 0.05, 80);
    renderCam.position.copy(camera.position);
    renderCam.quaternion.copy(camera.quaternion);
    renderCam.updateMatrixWorld(true);
    const png = renderScenePng(scene, renderCam, 900, 600, { background: [0.1, 0.12, 0.16] });
    const file = join(OUT, name + '.png');
    await writeFile(file, png);
    report.visual.push({ file: file.replace(REPO + '\\', '').replace(REPO + '/', ''), start, camYaw, cameraPosition: camera.position.toArray(), distance: world.follow.currentDistance });
  }
}

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      route: report.route,
      routeRun: {
        reachedAll: report.routeRun.reachedAll,
        frames: report.routeRun.frames,
        simulatedSeconds: report.routeRun.simulatedSeconds,
        blockedHits: report.routeRun.blockedHits,
        maxGroundError: report.routeRun.maxGroundError,
        minY: report.routeRun.minY,
        maxY: report.routeRun.maxY,
        cameraStats: report.routeRun.cameraStats,
        cameraDistanceAfterRecenter: report.routeRun.cameraDistanceAfterRecenter,
        promptsSeen: report.routeRun.promptsSeen,
      },
      wallOcclusion: report.wallOcclusion,
      doorOcclusion: report.doorOcclusion,
      rotateRecenter: report.rotateRecenter,
      counterexamples: report.counterexamples,
      inputMapper: report.inputMapper,
      backgroundStop: report.backgroundStop,
      firstPerson: report.firstPerson,
      modeSwitch: report.modeSwitch,
      visibilityCompare: report.visibilityCompare,
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
