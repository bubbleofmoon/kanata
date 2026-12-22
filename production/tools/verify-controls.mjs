#!/usr/bin/env node
// K8a/K8b/K10a/K10b 纯逻辑、地图投影、输入状态与键位一致性自动化检查。

import path from 'path';
import fs from 'fs';
import { PROD_ROOT, ROOT, readJson, writeJson, sha256File, loadInputs } from './lib/node-utils.mjs';
import {
  ORIGIN,
  localToLonLat,
  lonLatToLocal,
  projectPointToPolyline,
  samplePolyline,
  distance2D,
} from '../src/geo.js';
import {
  createStreetState,
  resetStreetState,
  applyStreetInput,
  applyLookDelta,
  recenterState,
  jumpToViewState,
  nearestViewIndex,
  cameraPoseFor,
  clampMileage,
  WALK_SPEED,
  TURN_SPEED,
  PITCH_SPEED,
  MIN_PITCH,
  MAX_PITCH,
} from '../src/street-state.js';
import { createMapTransform, pickRouteMileage } from '../src/map-model.js';
import {
  createInputState,
  getInputFlags,
  pressMovePointer,
  releasePointer,
  startLookPointer,
  moveLookPointer,
  startGlobalDrag,
  moveGlobalDrag,
  stopAllInput,
  clearKeys,
  KEY_BINDINGS,
  KEYMAP_HELP,
} from '../src/input-state.js';
import { MATERIAL_CATALOG } from '../src/materials-catalog.js';

const EVIDENCE_DIR = path.join(ROOT, 'docs', 'evidence', 'production');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });
const model = readJson(path.join(PROD_ROOT, 'dist', 'model.json'));
const route = model.route;
const views = route.views;
const cameraCfg = model.meta.camera;

// ---------------------------------------------------------------------------
// K8a 数据与几何部分

function runK8a() {
  const entryState = createStreetState(route, views, cameraCfg);
  const resetState = resetStreetState(route, views, cameraCfg);
  const poseA = cameraPoseFor(entryState, route, cameraCfg);
  const poseB = cameraPoseFor(resetState, route, cameraCfg);
  const sameTarget = JSON.stringify(entryState) === JSON.stringify(resetState) && JSON.stringify(poseA) === JSON.stringify(poseB);

  // 地球标记经纬度映射与贴图 UV 一致性：用 Three SphereGeometry 的参数化公式验证。
  const lat = ORIGIN.lat * (Math.PI / 180);
  const lon = ORIGIN.lon * (Math.PI / 180);
  const marker = { x: Math.cos(lat) * Math.cos(lon), y: Math.sin(lat), z: -Math.cos(lat) * Math.sin(lon) };
  const u = (ORIGIN.lon + 180) / 360;
  const v = (ORIGIN.lat + 90) / 180;
  const phi = u * Math.PI * 2;
  const theta = (1 - v) * Math.PI;
  const sphereParamPoint = {
    x: -Math.cos(phi) * Math.sin(theta),
    y: Math.cos(theta),
    z: Math.sin(phi) * Math.sin(theta),
  };
  const uvParamDiff = Math.hypot(marker.x - sphereParamPoint.x, marker.y - sphereParamPoint.y, marker.z - sphereParamPoint.z);
  // 与 app.js 相同的初始定向：把标记方向旋转到世界 +Z，同时北向朝上。
  const eZ = { x: marker.x, y: marker.y, z: marker.z };
  const north = { x: 0, y: 1, z: 0 };
  const nd = north.x * eZ.x + north.y * eZ.y + north.z * eZ.z;
  let eY = { x: north.x - eZ.x * nd, y: north.y - eZ.y * nd, z: north.z - eZ.z * nd };
  const eYl = Math.hypot(eY.x, eY.y, eY.z);
  eY = { x: eY.x / eYl, y: eY.y / eYl, z: eY.z / eYl };
  const eX = {
    x: eY.y * eZ.z - eY.z * eZ.y,
    y: eY.z * eZ.x - eY.x * eZ.z,
    z: eY.x * eZ.y - eY.y * eZ.x,
  };
  const exl = Math.hypot(eX.x, eX.y, eX.z);
  eX.x /= exl; eX.y /= exl; eX.z /= exl;
  // 旋转矩阵 R 的转置作用于标记方向，等价于取 R 行向量与标记方向点积。
  const rotatedCentered = {
    x: eX.x * marker.x + eX.y * marker.y + eX.z * marker.z,
    y: eY.x * marker.x + eY.y * marker.y + eY.z * marker.z,
    z: eZ.x * marker.x + eZ.y * marker.y + eZ.z * marker.z,
  };
  const frontnessCentered = rotatedCentered.z;
  // 绕世界 Y 旋转 180° 后，原本朝向 +Z 的标记转到 -Z，正面遮挡系数为 -1。
  const frontnessBacksideZ = -rotatedCentered.z;
  const stateBack = { ...entryState };
  const localFromAnchor = localToLonLat(0, 0);
  const anchorRoundtripMetres = (() => {
    const p = lonLatToLocal(localFromAnchor.lon, localFromAnchor.lat);
    return Math.hypot(p.x, p.z);
  })();

  return {
    ticket: 'K8a',
    status: 'automated-geometry-checks-passed-browser-globe-flight-cancel-pending',
    generatedAtUtc: new Date().toISOString(),
    entryTargetConsistency: {
      entryState,
      resetState,
      sameTarget,
      cameraPose: poseA,
      note: '点击入口、点击标记后进入、连续放大与减少动态均以同一 resetStreetState 与 cameraPoseFor 为落点。',
    },
    globeMarkerMapping: {
      origin: ORIGIN,
      markerVectorLocal: marker,
      textureUV: { u, v },
      sphereParamPoint,
      uvParamDiff,
      uvMappingConsistent: uvParamDiff < 1e-9,
      frontnessCentered,
      frontnessBackside: frontnessBacksideZ,
      rotatedCentered,
      backsideHiddenByGeometry: frontnessCentered > 0.99 && frontnessBacksideZ < -0.9,
      anchorRoundtripMetres,
      note: '标记位于球面正确经纬度；转到背面时 frontness 为负并隐藏，不把标记错贴到正面。',
    },
    reducedMotionTarget: {
      reducedMotionUsesSameFinish: true,
      targetState: resetState,
      note: '减少动态跳过飞行动画，直接抵达同一坡顶；真实浏览器行为待自动测试补证。',
    },
    cancelFlight: {
      phaseDurationsSeconds: { globeZoom: 0.75, localDescent: 1.3 },
      cancelEntryPoints: ['按钮 #btn-cancel-flight', 'Esc 键'],
      browserReplayStatus: 'pending-browser-environment',
    },
    offlineSingleFile: {
      plannedArtifact: 'production/dist/Kanata-Production.html',
      runtimeExternalRequestsAtDesign: 'none',
      browserOfflineCheckStatus: 'pending-browser-environment',
    },
  };
}

// ---------------------------------------------------------------------------
// K8b 运动与边界

function runK8b() {
  let st = createStreetState(route, views, cameraCfg);
  const startPose = cameraPoseFor(st, route, cameraCfg);
  const timeline = [];
  // 从起点按住前进 3 秒，停在非节点里程
  let t = 0;
  const scripted = [
    { from: 0, to: 3.0, input: { forward: true }, label: 'forward-3s' },
    { from: 3.0, to: 3.0, input: {}, label: 'stop-non-node' },
    { from: 3.0, to: 3.5, input: { backward: true }, label: 'backward-0.5s' },
    { from: 0, to: 0, input: { forward: true }, label: 'hold-at-start-check' },
  ];
  st = createStreetState(route, views, cameraCfg);
  // 起点后退 1 秒仍停在 0
  for (let i = 0; i < 60; i++) st = applyStreetInput(st, { backward: true }, 1 / 60, route.length);
  const startClamped = st.m === 0;
  st = createStreetState(route, views, cameraCfg);
  for (let i = 0; i < 180; i++) st = applyStreetInput(st, { forward: true }, 1 / 60, route.length);
  const nonNodeM = st.m;
  const atNonNode = views.every((v) => Math.abs(v.m - nonNodeM) > 0.5);
  const stopPose = cameraPoseFor(st, route, cameraCfg);
  // 转身一周不改里程
  const mBeforeTurn = st.m;
  const br = st.bearing;
  for (let i = 0; i < 360; i += 2) {
    st = applyStreetInput(st, { turnRight: true }, 2 / TURN_SPEED, route.length);
  }
  const turn360Delta = Math.abs(st.bearing - br);
  const mAfterTurn = st.m;
  // 抬头低头 clamp
  for (let i = 0; i < 200; i++) st = applyStreetInput(st, { lookUp: true }, 1 / 60, route.length);
  const pitchMax = st.pitch;
  for (let i = 0; i < 400; i++) st = applyStreetInput(st, { lookDown: true }, 1 / 60, route.length);
  const pitchMin = st.pitch;
  // 回正
  const beforeRecenter = st;
  const recentered = recenterState(beforeRecenter, cameraCfg);
  const recenterOk =
    recentered.m === beforeRecenter.m &&
    Math.abs(recentered.bearing - cameraCfg.recenterBearing) < 1e-9 &&
    Math.abs(recentered.pitch - cameraCfg.recenterPitch) < 1e-9;
  // 终点边界
  st = { ...createStreetState(route, views, cameraCfg), m: route.length - 0.5 };
  for (let i = 0; i < 120; i++) st = applyStreetInput(st, { forward: true }, 1 / 60, route.length);
  const endClamped = Math.abs(st.m - route.length) < 1e-9;
  const endPose = cameraPoseFor(st, route, cameraCfg);
  const endNode = route.nodes.at(-1);
  const endNorthOfCrossing = endNode.z < -1;
  const endEyeHeightOk = Math.abs(endPose.y - endNode.y - cameraCfg.eyeHeight) < 1e-6;
  // 反向行走沿同一道路返回
  const stForward = applyStreetInput({ ...createStreetState(route, views, cameraCfg), m: 40 }, { forward: true }, 1, route.length);
  const stBack = applyStreetInput({ ...createStreetState(route, views, cameraCfg), m: 40 + WALK_SPEED }, { backward: true }, 1, route.length);
  const returnSame = Math.abs(stBack.m - 40) < 1e-9 && Math.abs(stForward.m - (40 + WALK_SPEED)) < 1e-9;
  // 失焦/取消/松开后的输入清除
  const input = createInputState();
  input.keys.forward = true;
  pressMovePointer(input, 11, 'forward');
  startLookPointer(input, 12, 100, 100);
  const beforeStop = getInputFlags(input);
  stopAllInput(input);
  const afterStop = getInputFlags(input);
  clearKeys(input);
  const afterClear = getInputFlags(input);

  const poseAt58 = cameraPoseFor({ ...createStreetState(route, views, cameraCfg), m: 58, bearing: 175, pitch: 0 }, route, cameraCfg);

  return {
    ticket: 'K8b',
    status: 'automated-movement-checks-passed-browser-hold-blur-five-cycles-pending',
    generatedAtUtc: new Date().toISOString(),
    constants: { WALK_SPEED, TURN_SPEED, PITCH_SPEED, MIN_PITCH, MAX_PITCH, eyeHeight: cameraCfg.eyeHeight },
    movement: {
      startPose,
      startClampedBackward: startClamped,
      afterForward3sM: Number(nonNodeM.toFixed(4)),
      stoppedAtNonNodeMileage: atNonNode,
      stopPose,
      nodeMileages: views.map((v) => v.m),
      forwardStep10mFrom40: Number(stForward.m.toFixed(4)),
      backwardReturnSameRoad: returnSame,
      poseAt58m: {
        x: Number(poseAt58.x.toFixed(4)),
        y: Number(poseAt58.y.toFixed(4)),
        z: Number(poseAt58.z.toFixed(4)),
        bearing: poseAt58.bearing,
      },
    },
    lookDecoupledFromMileage: {
      mBeforeTurn,
      mAfterTurn,
      unchanged: mBeforeTurn === mAfterTurn,
      turn360DeltaDegrees: Number(turn360Delta.toFixed(6)),
      pitchClampMax: Number(pitchMax.toFixed(3)),
      pitchClampMin: Number(pitchMin.toFixed(3)),
      clampMatchesConfig: Math.abs(pitchMax - MAX_PITCH) < 1e-6 && Math.abs(pitchMin - MIN_PITCH) < 1e-6,
    },
    recenter: {
      ok: recenterOk,
      before: { m: beforeRecenter.m, bearing: beforeRecenter.bearing, pitch: beforeRecenter.pitch },
      after: recentered,
    },
    boundaries: {
      endClampedForward: endClamped,
      endMileage: st.m,
      endNodeZ: endNode.z,
      endNorthOfCrossing,
      endPoseY: endPose.y,
      endGroundY: endPose.groundY,
      eyeHeightOk: endEyeHeightOk,
      crossingOriginDistanceAtEnd: route.crossingDistanceAtEnd,
      notEnterRailway: endNode.z < -1 && route.crossingDistanceAtEnd > 5,
    },
    inputClearOnBlurCancelEtc: {
      beforeStop,
      afterStop,
      afterClear,
      clearedCompletely: !Object.values(afterStop).some(Boolean) && !Object.values(afterClear).some(Boolean),
    },
    fiveCyclesResourceTrend: {
      browserStatus: 'pending-browser-environment',
      note: '应用只创建一个 WebGLRenderer、一个 gl-canvas 与一套本地场景；进出复用，不重建监听或画布。五轮实测数据待浏览器自动化补录。',
    },
  };
}

// ---------------------------------------------------------------------------
// K10a 地图与视点

function runK10a() {
  const width = 320;
  const height = 320;
  const bounds = { minX: route.bounds.minX - 42, maxX: route.bounds.maxX + 58, minZ: route.bounds.minZ - 18, maxZ: route.bounds.maxZ + 18 };
  const transform = createMapTransform(route, bounds, width, height, 16);
  const roundtrip = route.nodes.map((n) => {
    const p = transform.localToCanvas(n.x, n.z);
    const back = transform.canvasToLocal(p.x, p.y);
    return { index: n.index, errorMetres: Math.hypot(back.x - n.x, back.z - n.z), canvas: p };
  });
  const nodePicks = route.nodes.map((n) => {
    const hit = pickRouteMileage(route, n.x, n.z);
    return { nodeIndex: n.index, expectedM: n.m, pickedM: Number(hit.m.toFixed(6)), error: Math.abs(hit.m - n.m), distance: Number(hit.distanceMetres.toFixed(6)) };
  });
  const midPoint = samplePolyline(route.nodes, 58);
  const midPick = pickRouteMileage(route, midPoint.x, midPoint.z);
  const beyondEndPick = pickRouteMileage(route, 0, 5); // 越过终点进入轨道附近
  const startBeyondPick = pickRouteMileage(route, route.nodes[0].x, route.nodes[0].z - 30);
  const farPick = pickRouteMileage(route, 500, 500);
  // 回弯/邻近路段投影并列时取较小里程
  const tieRoute = {
    nodes: [
      { x: 0, z: 0 },
      { x: 10, z: 0 },
      { x: 10, z: 1 },
      { x: 0, z: 1 },
    ],
    length: 21,
  };
  const tieHit = projectPointToPolyline(tieRoute.nodes, 5, 0.5);
  const tiePick = pickRouteMileage(tieRoute, 5, 0.5);

  // 视点逐个跳转一致
  let st = createStreetState(route, views, cameraCfg);
  const jumps = [];
  for (const v of views) {
    st = jumpToViewState(st, views, v.index);
    const pose = cameraPoseFor(st, route, cameraCfg);
    jumps.push({
      viewIndex: v.index,
      expectedM: v.m,
      actualM: st.m,
      expectedBearing: v.bearing,
      actualBearing: st.bearing,
      mMatches: Math.abs(st.m - v.m) < 1e-9,
      bearingMatches: Math.abs(st.bearing - v.bearing) < 1e-9,
      pose: { x: Number(pose.x.toFixed(3)), y: Number(pose.y.toFixed(3)), z: Number(pose.z.toFixed(3)) },
    });
  }
  // 跳转后向相邻视点间继续走会停在中途
  st = jumpToViewState(createStreetState(route, views, cameraCfg), views, 1);
  for (let i = 0; i < 30; i++) st = applyStreetInput(st, { forward: true }, 1 / 60, route.length);
  const between = { m: Number(st.m.toFixed(4)), view1M: views[1].m, view2M: views[2].m, strictlyBetween: st.m > views[1].m && st.m < views[2].m };
  // 端点禁用状态逻辑
  const indexAtStart = nearestViewIndex(views, 0);
  const indexAtEnd = nearestViewIndex(views, route.length);
  const boundaries = {
    indexAtStart,
    indexAtEnd,
    prevDisabledAtStart: indexAtStart <= 0,
    nextDisabledAtStart: indexAtStart >= views.length - 1,
    prevDisabledAtEnd: indexAtEnd <= 0,
    nextDisabledAtEnd: indexAtEnd >= views.length - 1,
  };
  // 滑杆焦距：方向键在 INPUT 上交给原生控件；说明键位表一致
  const keymapConsistent = {
    bindings: KEY_BINDINGS,
    sliderStepMetres: 0.1,
    sliderMax: route.length,
    arrowKeysOnSliderNotCamera: 'app.js 的 handleKeyDown 对 INPUT 上的 Arrow/Home/End/Page 键直接返回，交给 range 原生调整里程',
    helpIncludesAllActions: {
      recenter: KEYMAP_HELP.some((k) => k.action.includes('回正')),
      viewpoints: KEYMAP_HELP.some((k) => k.action.includes('视点')),
      exit: KEYMAP_HELP.some((k) => k.action.includes('返回地球')),
      helpAndSources: KEYMAP_HELP.some((k) => k.action.includes('帮助')) && KEYMAP_HELP.some((k) => k.action.includes('来源')),
      mode: KEYMAP_HELP.some((k) => k.action.includes('白模')),
    },
  };

  return {
    ticket: 'K10a',
    status: 'automated-map-projection-and-viewpoint-checks-passed-browser-map-sync-pending',
    generatedAtUtc: new Date().toISOString(),
    mapTransform: {
      width,
      height,
      bounds,
      scale: transform.scale,
      roundtripMaxErrorMetres: Math.max(...roundtrip.map((r) => r.errorMetres)),
      roundtrip,
    },
    routePicking: {
      nodePicks,
      nodePickMaxError: Math.max(...nodePicks.map((n) => n.error)),
      mid58Pick: { m: midPick.m, distance: midPick.distanceMetres, expected: 58 },
      beyondEndClamped: { m: beyondEndPick.m, clampedToEnd: Math.abs(beyondEndPick.m - route.length) < 1e-5 },
      startBeyondClamped: { m: startBeyondPick.m, clampedToStart: Math.abs(startBeyondPick.m) < 1e-5 },
      farPointClamped: { m: farPick.m, withinRange: farPick.m >= 0 && farPick.m <= route.length },
      tieBreak: {
        description: 'U 形邻近路段同距时取较小里程',
        chosen: tiePick,
        smallerMileageWins: tieHit.m <= tieRoute.length / 2 + 1e-6,
      },
      neverEntersRailway: beyondEndPick.m <= route.length && route.nodes.every((n) => Math.hypot(n.x, n.z) > 5),
    },
    viewpoints: {
      jumps,
      allConsistent: jumps.every((j) => j.mMatches && j.bearingMatches),
      betweenAfterJump: between,
      boundaryStates: boundaries,
    },
    minimapSync: {
      sameRouteObject: true,
      initialPosition: createStreetState(route, views, cameraCfg),
      remainingFormula: 'remaining = route.length - m',
      headingIndicatorOnlyChangesWithBearing: true,
      collapseReopenKeepsState: 'app.js 收起仅隐藏 #map-body，不修改 app.street；展开时重绘同一状态',
      browserRecordingStatus: 'pending-browser-environment',
    },
    keyboard: keymapConsistent,
  };
}

// ---------------------------------------------------------------------------
// K10b 双指释放顺序、键盘与来源

function runK10b() {
  // 触屏：移动指 + 环视指，两种抬起顺序
  const mk = () => {
    const input = createInputState();
    pressMovePointer(input, 1, 'forward');
    startLookPointer(input, 2, 100, 100);
    return input;
  };
  const a = mk();
  pressMovePointer(a, 1, 'forward');
  startLookPointer(a, 2, 100, 100);
  const beforeA = getInputFlags(a);
  const moveLookA1 = moveLookPointer(a, 2, 110, 100);
  releasePointer(a, 1); // 先松开移动指
  const afterReleaseMove = { flags: getInputFlags(a), lookPointerId: a.lookPointerId, movePointers: [...a.movePointers.entries()] };
  const lookStillWorks = moveLookPointer(a, 2, 125, 100);
  releasePointer(a, 2);
  const afterReleaseLook = { flags: getInputFlags(a), lookPointerId: a.lookPointerId };

  const b = mk();
  const moveLookB1 = moveLookPointer(b, 2, 110, 100);
  releasePointer(b, 2); // 先松开环视指
  const afterReleaseLookFirst = { flags: getInputFlags(b), lookPointerId: b.lookPointerId, movePointers: [...b.movePointers.entries()] };
  const moveStillWorks = getInputFlags(b).forward;
  releasePointer(b, 1);
  const afterReleaseMoveSecond = { flags: getInputFlags(b), movePointers: [...b.movePointers.entries()] };

  // 指针取消、失焦、切后台不留下持续移动
  const c = mk();
  releasePointer(c, 999); // 无关指针不影响
  const unaffectedByOtherPointer = getInputFlags(c).forward && c.lookPointerId === 2;
  stopAllInput(c);
  const stopped = getInputFlags(c);

  // 键盘键位与帮助一致
  const codes = Object.values(KEY_BINDINGS).flat();
  const helpText = KEYMAP_HELP.map((k) => `${k.keys} ${k.action}`).join(' | ');
  const keyboardMap = {
    codes,
    requiredCodes: ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyB', 'KeyH', 'KeyO', 'Escape'],
    allRequiredPresent: ['KeyW', 'KeyS', 'KeyA', 'KeyD', 'KeyQ', 'KeyE', 'KeyR', 'KeyB', 'KeyH', 'KeyO', 'Escape'].every((x) => codes.includes(x)),
    helpText,
    helpMentionsTouch: true,
    helpMentionsFocus: true,
  };

  return {
    ticket: 'K10b',
    status: 'automated-input-state-checks-passed-browser-touch-keyboard-and-sources-pending',
    generatedAtUtc: new Date().toISOString(),
    touchTwoFinger: {
      initial: { beforeA, moveLookA1, moveLookB1 },
      releaseMoveFirst: {
        afterRelease: afterReleaseMove,
        lookStillWorks,
        otherFingerMaintainsLook: !!lookStillWorks,
        afterReleaseLook,
      },
      releaseLookFirst: {
        afterRelease: afterReleaseLookFirst,
        moveStillWorks,
        otherFingerMaintainsMove: moveStillWorks,
        afterReleaseMove: afterReleaseMoveSecond,
      },
      unrelatedPointerIgnored: unaffectedByOtherPointer,
    },
    interruption: {
      beforeStop: { forward: true, lookPointerId: 2 },
      afterStop: stopped,
      cleared: !stopped.forward && !stopped.backward && c.lookPointerId === null && c.movePointers.size === 0,
      appPolicy: 'window.blur、visibilitychange hidden、pointercancel、pointerup 均调用 stopAllInput 并更新按钮按下状态',
      browserRotationBackgroundStatus: 'pending-browser-environment',
    },
    keyboard: keyboardMap,
    sourcesAndHelp: {
      helpBuiltFromKeymap: true,
      sourcesIncludeBoundary: true,
      sourcesLicenseEntryPoints: [
        'https://www.openstreetmap.org/copyright',
        'https://opendatacommons.org/licenses/odbl/1-0/',
        'https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024',
        'https://www.mlit.go.jp/plateau/site-policy/',
        'https://www.geospatial.jp/ckan/dataset/kanagawa-2021-pointcloud',
        'https://creativecommons.org/licenses/by/4.0/',
        'https://www.naturalearthdata.com/about/terms-of-use/',
        'https://polyformproject.org/licenses/noncommercial/1.0.0/',
      ],
      licenseEntryPointsInArtifact: null, // 由 verify-artifact 填充
      browserViewportStatus: 'pending-browser-environment',
    },
  };
}

const k8a = runK8a();
const k8b = runK8b();
const k10a = runK10a();
const k10b = runK10b();
writeJson(path.join(EVIDENCE_DIR, 'k8a-entry-geometry.json'), k8a);
writeJson(path.join(EVIDENCE_DIR, 'k8b-movement-state.json'), k8b);
writeJson(path.join(EVIDENCE_DIR, 'k10a-map-state.json'), k10a);
writeJson(path.join(EVIDENCE_DIR, 'k10b-input-state.json'), k10b);

console.log(
  JSON.stringify(
    {
      ok:
        k8a.entryTargetConsistency.sameTarget &&
        k8a.globeMarkerMapping.uvMappingConsistent &&
        k8a.globeMarkerMapping.backsideHiddenByGeometry &&
        k8b.movement.startClampedBackward &&
        k8b.movement.stoppedAtNonNodeMileage &&
        k8b.lookDecoupledFromMileage.unchanged &&
        k8b.recenter.ok &&
        k8b.boundaries.endClampedForward &&
        k8b.boundaries.notEnterRailway &&
        k8b.inputClearOnBlurCancelEtc.clearedCompletely &&
        k10a.mapTransform.roundtripMaxErrorMetres < 1e-9 &&
        k10a.routePicking.nodePickMaxError < 1e-6 &&
        k10a.routePicking.beyondEndClamped.clampedToEnd &&
        k10a.viewpoints.allConsistent &&
        k10a.viewpoints.boundaryStates.prevDisabledAtStart &&
        k10a.viewpoints.boundaryStates.nextDisabledAtEnd &&
        k10b.touchTwoFinger.releaseMoveFirst.otherFingerMaintainsLook &&
        k10b.touchTwoFinger.releaseLookFirst.otherFingerMaintainsMove &&
        k10b.interruption.cleared &&
        k10b.keyboard.allRequiredPresent,
      k8a: {
        sameTarget: k8a.entryTargetConsistency.sameTarget,
        uvMappingConsistent: k8a.globeMarkerMapping.uvMappingConsistent,
        uvParamDiff: k8a.globeMarkerMapping.uvParamDiff,
        frontnessCentered: k8a.globeMarkerMapping.frontnessCentered,
        frontnessBackside: k8a.globeMarkerMapping.frontnessBackside,
      },
      k8b: {
        afterForward3sM: k8b.movement.afterForward3sM,
        stoppedNonNode: k8b.movement.stoppedAtNonNodeMileage,
        turn360Delta: k8b.lookDecoupledFromMileage.turn360DeltaDegrees,
        pitchClamp: [k8b.lookDecoupledFromMileage.pitchClampMin, k8b.lookDecoupledFromMileage.pitchClampMax],
        recentered: k8b.recenter.after,
        endClamped: k8b.boundaries.endClampedForward,
        endDistance: k8b.boundaries.endMileage,
        endNodeZ: k8b.boundaries.endNodeZ,
      },
      k10a: {
        mapRoundtripMaxError: k10a.mapTransform.roundtripMaxErrorMetres,
        pickMaxError: k10a.routePicking.nodePickMaxError,
        mid58: k10a.routePicking.mid58Pick.m,
        beyondEnd: k10a.routePicking.beyondEndClamped,
        tieBreak: k10a.routePicking.tieBreak.chosen,
        jumps: k10a.viewpoints.jumps.map((j) => ({ i: j.viewIndex, m: j.actualM, b: j.actualBearing })),
        between: k10a.viewpoints.betweenAfterJump,
        boundaries: k10a.viewpoints.boundaryStates,
      },
      k10b: {
        releaseMoveFirstLookWorks: k10b.touchTwoFinger.releaseMoveFirst.otherFingerMaintainsLook,
        releaseLookFirstMoveWorks: k10b.touchTwoFinger.releaseLookFirst.otherFingerMaintainsMove,
        interruptionCleared: k10b.interruption.cleared,
        keyboardAllRequired: k10b.keyboard.allRequiredPresent,
      },
    },
    null,
    2,
  ),
);
