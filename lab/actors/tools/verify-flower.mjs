import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { resolve, join } from 'node:path';
import assert from 'node:assert/strict';
import { loadGlbBytes, THREE } from '../src/common.js';
import { FlowerHandoff, HANDOFF } from '../src/flower-core.js';
import { findBone } from '../src/avatar-core.js';
import { renderScenePng } from './lib/software-render.mjs';

const REPO = resolve(import.meta.dirname, '..', '..', '..');
const LAB = join(REPO, 'lab', 'actors');
const OUT = join(REPO, 'test-results', 'actors', 'C03');
await mkdir(OUT, { recursive: true });
const avatarBytes = await readFile(join(LAB, 'dist/avatars/kanata-passenger.glb'));
const meta = JSON.parse(await readFile(join(LAB, 'dist/avatars/kanata-passenger.meta.json'), 'utf8'));

const report = {
  asset: { bytes: avatarBytes.length, sha256: meta.glb.sha256, giverHeight: meta.heightMeters, receiverHeight: meta.heightMeters * HANDOFF.receiverScale, receiverScale: HANDOFF.receiverScale },
  timeline: HANDOFF,
  playback: null,
  keyframes: [],
  cancelBefore: null,
  interruptAfter: null,
  replayFlow: null,
  platformRecipient: null,
  visual: [],
  limits: [
    '两名角色复用同一套 KANATA 自制骨架，接收方仅缩放 0.94；缺少第二套不同骨架/真实 VRM 与授权动作，跨骨架重定向未测',
    '没有自录手部参考素材（未取得授权视频），握点与关键帧为程序定义',
    '本机 DSH Windows 沙箱阻止 Chrome，浏览器界面与录像未测；自动化在 Node + Three r180 中执行同一核心模块',
  ],
};

async function loadPair() {
  const [g, r] = await Promise.all([
    loadGlbBytes(new Uint8Array(avatarBytes)),
    loadGlbBytes(new Uint8Array(avatarBytes)),
  ]);
  const scene = new THREE.Scene();
  scene.add(g.scene, r.scene);
  return { scene, g, r };
}
function countBouquets(scene) {
  let n = 0;
  scene.traverse((o) => {
    if (o.name === 'Bouquet') n++;
  });
  return n;
}

// 1) 完整播放：侧视/正视关键帧、握点误差、花束连续性
{
  const { scene, g, r } = await loadPair();
  const handoff = new FlowerHandoff(scene, g.scene, r.scene, { recipient: 'bench' });
  assert.equal(countBouquets(scene), 1, '场景中花束只能有一份');
  handoff.play();
  const dt = 1 / 60;
  const frames = [];
  let prevBouquet = null;
  let transferDelta = null;
  let prevTime = 0;
  for (let i = 0; i <= 240; i++) {
    if (i > 0) handoff.update(dt);
    const snap = handoff.snapshot();
    const bp = new THREE.Vector3(...snap.bouquet);
    const delta = prevBouquet ? bp.distanceTo(prevBouquet) : 0;
    if (prevTime < HANDOFF.transferTime && snap.time >= HANDOFF.transferTime) transferDelta = delta;
    frames.push({
      time: snap.time,
      owner: snap.owner,
      bouquet: snap.bouquet,
      bouquetDelta: delta,
      giverHandToBouquet: snap.giverHandToBouquet,
      receiverHandToBouquet: snap.receiverHandToBouquet,
      handsDistance: snap.handsDistance,
      reachError: snap.reachError,
      giverHand: snap.giverHand,
      receiverHand: snap.receiverHand,
      confirmed: snap.confirmed,
      events: snap.events.length,
    });
    prevBouquet = bp;
    prevTime = snap.time;
    if (snap.time >= HANDOFF.duration) break;
  }
  const snapEnd = handoff.snapshot();
  const contactFrames = frames.filter((f) => f.time >= HANDOFF.contactStart && f.time <= HANDOFF.releaseTime);
  const maxBouquetDelta = Math.max(...frames.map((f) => f.bouquetDelta));
  const maxContactGiver = Math.max(...contactFrames.map((f) => f.giverHandToBouquet));
  const maxContactReceiver = Math.max(...contactFrames.map((f) => f.receiverHandToBouquet));
  const maxContactHands = Math.max(...contactFrames.map((f) => f.handsDistance));
  const maxReachError = Math.max(...frames.map((f) => Math.max(f.reachError.giver, f.reachError.receiver)));
  const anyClamped = frames.some((f) => f.reachError.clamped);
  const preFrames = frames.filter((f) => f.time < HANDOFF.transferTime - 1e-6);
  const postFrames = frames.filter((f) => f.time > HANDOFF.releaseTime + 1e-6);
  const last = frames[Math.max(0, frames.length - 1)];
  const prev = frames[Math.max(0, frames.length - 2)];
  const endStable = Math.hypot(
    last.giverHand[0] - prev.giverHand[0],
    last.giverHand[1] - prev.giverHand[1],
    last.giverHand[2] - prev.giverHand[2]
  ) + Math.hypot(
    last.receiverHand[0] - prev.receiverHand[0],
    last.receiverHand[1] - prev.receiverHand[1],
    last.receiverHand[2] - prev.receiverHand[2]
  );
  report.playback = {
    frames: frames.length,
    duration: HANDOFF.duration,
    dt,
    bouquetInstances: countBouquets(scene),
    ownerBeforeTransfer: [...new Set(preFrames.map((f) => f.owner))],
    ownerAfterTransfer: [...new Set(postFrames.map((f) => f.owner))],
    finalOwner: snapEnd.owner,
    confirmed: snapEnd.confirmed,
    events: snapEnd.events,
    eventCount: snapEnd.events.length,
    contactWindow: { start: HANDOFF.contactStart, end: HANDOFF.releaseTime },
    maxContactGiverHandToBouquet: maxContactGiver,
    maxContactReceiverHandToBouquet: maxContactReceiver,
    maxContactHandsDistance: maxContactHands,
    transferBouquetDelta: transferDelta,
    maxBouquetFrameDelta: maxBouquetDelta,
    maxReachError,
    anyReachClamped: anyClamped,
    endStableDelta: endStable,
    finalStatus: snapEnd.status,
    contactFrames: contactFrames.length,
  };
  assert.equal(countBouquets(scene), 1);
  assert.deepEqual(report.playback.ownerBeforeTransfer, ['giver']);
  assert.deepEqual(report.playback.ownerAfterTransfer, ['receiver']);
  assert.equal(snapEnd.owner, 'receiver');
  assert.equal(snapEnd.confirmed, true);
  assert.equal(snapEnd.events.length, 1);
  assert.equal(snapEnd.events[0].source, 'performance');
  assert.equal(snapEnd.events[0].recipient, 'bench');
  assert.ok(maxContactGiver < 0.005, '接触期递花手到花束距离应很小: ' + maxContactGiver);
  assert.ok(maxContactReceiver < 0.005, '接触期接花手到花束距离应很小: ' + maxContactReceiver);
  assert.ok(maxContactHands < 0.005, '接触期双手应重合: ' + maxContactHands);
  assert.ok(transferDelta !== null && transferDelta < 1e-4, '交接帧花束不应瞬移: ' + transferDelta);
  assert.ok(maxBouquetDelta < 0.05, '相邻帧花束位移应连续: ' + maxBouquetDelta);
  assert.ok(!anyClamped, '关键帧目标应全部可达');
  assert.ok(endStable < 1e-5, '结束时双方手部应稳定: ' + endStable);

  // 关键帧记录
  for (const t of [0, HANDOFF.giverReachStart, HANDOFF.receiverReachStart, HANDOFF.contactStart, HANDOFF.transferTime, HANDOFF.releaseTime, HANDOFF.receiverHoldTime, HANDOFF.giverRetractDone, 3.9]) {
    const f = frames.reduce((best, x) => (Math.abs(x.time - t) < Math.abs(best.time - t) ? x : best), frames[0]);
    report.keyframes.push({
      targetTime: t,
      sampleTime: Number(f.time.toFixed(4)),
      owner: f.owner,
      giverHand: f.giverHand.map((v) => Number(v.toFixed(4))),
      receiverHand: f.receiverHand.map((v) => Number(v.toFixed(4))),
      bouquet: f.bouquet.map((v) => Number(v.toFixed(4))),
      giverHandToBouquet: Number(f.giverHandToBouquet.toFixed(5)),
      receiverHandToBouquet: Number(f.receiverHandToBouquet.toFixed(5)),
      handsDistance: Number(f.handsDistance.toFixed(5)),
      confirmed: f.confirmed,
      events: f.events,
    });
  }

  // 软件投影：侧视与正视在 5 个关键时刻
  const viewScene = new THREE.Scene();
  viewScene.add(g.scene, r.scene, handoff.bouquet);
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(4, 4),
    new THREE.MeshBasicMaterial({ color: new THREE.Color(0.28, 0.32, 0.38), side: THREE.DoubleSide })
  );
  ground.rotation.x = -Math.PI / 2;
  viewScene.add(ground);
  const cams = {
    side: { position: [3.1, 1.22, 0], target: [0, 1.05, 0], fov: 34 },
    // 两人面对面站立时，纯轴向正视为一人背面；采用斜前 40° 保留双方脸部、双手与花束
    front: { position: [2.2, 1.5, 2.4], target: [0, 1.05, 0], fov: 34 },
  };
  const shotTimes = [0, 0.9, 1.5, 2.0, 3.9];
  for (const [camName, def] of Object.entries(cams)) {
    const cam = new THREE.PerspectiveCamera(def.fov, 720 / 520, 0.05, 40);
    cam.position.set(...def.position);
    cam.lookAt(new THREE.Vector3(...def.target));
    cam.updateMatrixWorld(true);
    for (const t of shotTimes) {
      handoff.seek(t);
      const png = renderScenePng(viewScene, cam, 720, 520, { background: [0.1, 0.12, 0.16] });
      const file = join(OUT, `flower-${camName}-t${t.toFixed(1)}.png`);
      await writeFile(file, png);
      report.visual.push({ file: file.replace(REPO + '\\', '').replace(REPO + '/', ''), camera: camName, time: t, owner: handoff.owner, state: def });
    }
  }
}

// 2) 交接前取消 + 文本回退
{
  const { scene, g, r } = await loadPair();
  const handoff = new FlowerHandoff(scene, g.scene, r.scene, { recipient: 'bench' });
  handoff.play();
  for (let i = 0; i < 48; i++) handoff.update(1 / 60); // 0.8s
  const before = handoff.snapshot();
  const canceled = handoff.cancelBeforeHandoff();
  const fallback = handoff.failAndFallbackText();
  const fallbackAgain = handoff.failAndFallbackText();
  report.cancelBefore = {
    timeAtCancel: before.time,
    beforeConfirmed: before.confirmed,
    canceledState: { owner: canceled.owner, confirmed: canceled.confirmed, events: canceled.events.length, status: canceled.status },
    fallback: { owner: fallback.owner, confirmed: fallback.confirmed, events: fallback.events, fallbackConfirmedNow: fallback.fallbackConfirmedNow, status: fallback.status },
    fallbackAgain: { confirmed: fallbackAgain.confirmed, events: fallbackAgain.events.length, fallbackConfirmedNow: fallbackAgain.fallbackConfirmedNow },
  };
  assert.equal(before.confirmed, false);
  assert.equal(canceled.owner, 'giver');
  assert.equal(canceled.confirmed, false);
  assert.equal(canceled.events.length, 0);
  assert.equal(canceled.status, 'canceled-before-handoff');
  assert.equal(fallback.confirmed, true);
  assert.equal(fallback.events.length, 1);
  assert.equal(fallback.events[0].source, 'text-fallback');
  assert.equal(fallback.fallbackConfirmedNow, true);
  assert.equal(fallbackAgain.events.length, 1);
  assert.equal(fallbackAgain.fallbackConfirmedNow, false);
}

// 3) 交接后中断 + 重复播放不重复确认
{
  const { scene, g, r } = await loadPair();
  const handoff = new FlowerHandoff(scene, g.scene, r.scene, { recipient: 'platform' });
  handoff.play();
  for (let i = 0; i < 120; i++) handoff.update(1 / 60); // 2.0s
  const atInterrupt = handoff.snapshot();
  const interrupted = handoff.interrupt();
  const replay = handoff.replay();
  // 重播完整跑完
  for (let i = 0; i < 240; i++) {
    handoff.update(1 / 60);
    if (!handoff.playing) break;
  }
  const afterReplay = handoff.snapshot();
  report.interruptAfter = {
    atInterrupt: { time: atInterrupt.time, owner: atInterrupt.owner, confirmed: atInterrupt.confirmed, events: atInterrupt.events },
    interrupted: { owner: interrupted.owner, confirmed: interrupted.confirmed, events: interrupted.events.length, status: interrupted.status, playing: interrupted.playing },
    replayStart: { owner: replay.owner, confirmed: replay.confirmed, eventsBefore: replay.eventsBefore, confirmedBefore: replay.confirmedBefore },
    afterReplay: { time: afterReplay.time, owner: afterReplay.owner, confirmed: afterReplay.confirmed, events: afterReplay.events, status: afterReplay.status, bouquetInstances: countBouquets(scene) },
  };
  assert.equal(atInterrupt.owner, 'receiver');
  assert.equal(atInterrupt.confirmed, true);
  assert.equal(atInterrupt.events.length, 1);
  assert.equal(interrupted.confirmed, true);
  assert.equal(interrupted.events.length, 1);
  assert.equal(interrupted.playing, false);
  assert.equal(replay.owner, 'giver');
  assert.equal(replay.confirmed, true);
  assert.equal(replay.eventsBefore, 1);
  assert.equal(afterReplay.confirmed, true);
  assert.equal(afterReplay.events.length, 1);
  assert.equal(afterReplay.events[0].recipient, 'platform');
  assert.equal(countBouquets(scene), 1);
}

// 4) 全新任务取消后重播到结局：只确认一次
{
  const { scene, g, r } = await loadPair();
  const handoff = new FlowerHandoff(scene, g.scene, r.scene, { recipient: 'bench' });
  handoff.play();
  for (let i = 0; i < 30; i++) handoff.update(1 / 60);
  handoff.cancelBeforeHandoff();
  handoff.replay();
  for (let i = 0; i < 260; i++) {
    handoff.update(1 / 60);
    if (!handoff.playing) break;
  }
  const s1 = handoff.snapshot();
  handoff.replay();
  for (let i = 0; i < 260; i++) {
    handoff.update(1 / 60);
    if (!handoff.playing) break;
  }
  const s2 = handoff.snapshot();
  report.replayFlow = { afterFirstRun: { confirmed: s1.confirmed, events: s1.events }, afterSecondRun: { confirmed: s2.confirmed, events: s2.events } };
  assert.equal(s1.confirmed, true);
  assert.equal(s1.events.length, 1);
  assert.equal(s2.confirmed, true);
  assert.equal(s2.events.length, 1);
}

await writeFile(join(OUT, 'verify.json'), JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      pass: true,
      asset: report.asset,
      playback: report.playback,
      keyframes: report.keyframes,
      cancelBefore: report.cancelBefore,
      interruptAfter: report.interruptAfter,
      replayFlow: report.replayFlow,
      visual: report.visual,
      limits: report.limits,
    },
    null,
    2
  )
);
