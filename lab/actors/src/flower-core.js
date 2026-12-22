/**
 * #54 交花双人表演核心：自制程序角色与花束、两段手臂 IK、单一时钟与任务确认状态。
 * 浏览器与 Node 自动化共用。
 */
import { THREE } from './common.js';
import { applyAvatarPose, findBone } from './avatar-core.js';

export const HANDOFF = {
  duration: 4.0,
  giverReachStart: 0.6,
  receiverReachStart: 0.9,
  contactStart: 1.4,
  transferTime: 1.5,
  releaseTime: 1.6,
  receiverHoldTime: 2.2,
  giverRetractDone: 2.3,
  meetingPoint: [0, 1.2, 0],
  giverRoot: [0, 0, -0.39],
  receiverRoot: [0, 0, 0.39],
  receiverScale: 0.94,
  holdPoint: [0, 1.12, 0.15],
};

const smooth = (t) => {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
};
const lerpV = (a, b, t) => new THREE.Vector3().lerpVectors(a, b, t);

export function createBouquet() {
  const root = new THREE.Group();
  root.name = 'Bouquet';
  const stemMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.22, 0.5, 0.24), roughness: 0.8 });
  const paperMat = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.93, 0.88, 0.76), roughness: 0.9 });
  const flowerMatA = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.86, 0.32, 0.42), roughness: 0.75 });
  const flowerMatB = new THREE.MeshStandardMaterial({ color: new THREE.Color(0.95, 0.76, 0.3), roughness: 0.75 });
  const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.014, 0.22, 8), stemMat);
  stem.position.y = 0.11;
  root.add(stem);
  const paper = new THREE.Mesh(new THREE.ConeGeometry(0.11, 0.2, 12, 1, true), paperMat);
  paper.position.y = 0.22;
  root.add(paper);
  const offsets = [
    [0, 0.33, 0],
    [0.055, 0.29, 0.02],
    [-0.05, 0.3, -0.02],
  ];
  offsets.forEach(([x, y, z], i) => {
    const bloom = new THREE.Mesh(new THREE.SphereGeometry(0.038, 10, 8), i === 0 ? flowerMatA : i === 1 ? flowerMatB : flowerMatA);
    bloom.position.set(x, y, z);
    root.add(bloom);
  });
  root.userData.gripLocal = new THREE.Vector3(0, 0, 0);
  return root;
}

/** 把一条手臂的两段骨骼对准世界目标点，返回实际手部位置。 */
export function reachArm(root, side, targetWorld, opts = {}) {
  root.updateMatrixWorld(true);
  const upper = findBone(root, side + 'UpperArm');
  const lower = findBone(root, side + 'LowerArm');
  const hand = findBone(root, side + 'Hand');
  if (!upper || !lower || !hand) throw new Error('缺少手臂骨骼 ' + side);
  const scale = new THREE.Vector3();
  root.getWorldScale(scale);
  const s = scale.x;
  const shoulder = upper.getWorldPosition(new THREE.Vector3());
  const L1 = lower.position.length() * s;
  const L2 = hand.position.length() * s;
  const dVec = new THREE.Vector3().subVectors(targetWorld, shoulder);
  let d = dVec.length();
  const maxReach = L1 + L2 - 0.001;
  const minReach = Math.abs(L1 - L2) + 0.001;
  let clamped = false;
  if (d > maxReach) {
    d = maxReach;
    clamped = true;
  }
  if (d < minReach) {
    d = minReach;
    clamped = true;
  }
  const dir = dVec.clone().normalize();
  const pole =
    opts.pole ||
    new THREE.Vector3(side === 'left' ? 0.45 : -0.45, -1, -0.1).normalize();
  const perp = pole.clone().sub(dir.clone().multiplyScalar(pole.dot(dir)));
  if (perp.lengthSq() < 1e-6) perp.set(0, -1, 0).sub(dir.clone().multiplyScalar(dir.y * -1));
  perp.normalize();
  const a = (L1 * L1 - L2 * L2 + d * d) / (2 * d);
  const h = Math.sqrt(Math.max(0, L1 * L1 - a * a));
  const elbow = shoulder.clone().addScaledVector(dir, a).addScaledVector(perp, h);
  const handTarget = shoulder.clone().addScaledVector(dir, d);

  // 上臂：把本地子骨方向对准 肩→肘
  const upperParentQ = upper.parent.getWorldQuaternion(new THREE.Quaternion());
  const restUpperDir = lower.position.clone().normalize();
  const desiredUpperLocal = elbow.clone().sub(shoulder).normalize().applyQuaternion(upperParentQ.clone().invert());
  upper.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(restUpperDir, desiredUpperLocal));
  root.updateMatrixWorld(true);
  // 前臂：把本地子骨方向对准 肘→手
  const lowerParentQ = upper.getWorldQuaternion(new THREE.Quaternion());
  const restLowerDir = hand.position.clone().normalize();
  const desiredLowerLocal = handTarget.clone().sub(elbow).normalize().applyQuaternion(lowerParentQ.clone().invert());
  lower.quaternion.copy(new THREE.Quaternion().setFromUnitVectors(restLowerDir, desiredLowerLocal));
  hand.quaternion.identity();
  root.updateMatrixWorld(true);
  return {
    hand: hand.getWorldPosition(new THREE.Vector3()),
    elbow,
    shoulder,
    clamped,
    reachError: hand.getWorldPosition(new THREE.Vector3()).distanceTo(targetWorld),
  };
}

export class FlowerHandoff {
  constructor(scene, giverRoot, receiverRoot, opts = {}) {
    this.scene = scene;
    this.giverRoot = giverRoot;
    this.receiverRoot = receiverRoot;
    this.recipient = opts.recipient || 'bench';
    this.taskId = opts.taskId || 'flower-order-1';
    giverRoot.position.set(...HANDOFF.giverRoot);
    giverRoot.rotation.set(0, 0, 0);
    receiverRoot.position.set(...HANDOFF.receiverRoot);
    receiverRoot.rotation.set(0, Math.PI, 0);
    receiverRoot.scale.setScalar(HANDOFF.receiverScale);
    this.bouquet = createBouquet();
    scene.add(this.bouquet);
    this.time = 0;
    this.playing = false;
    this.owner = 'giver';
    this.transferred = false;
    this.canceled = false;
    this.confirmed = false;
    this.events = [];
    this.status = 'ready';
    this.lastGiverReach = null;
    this.lastReceiverReach = null;
    this.evaluate(0);
  }

  targets(t) {
    applyAvatarPose(this.giverRoot, 'relaxed');
    applyAvatarPose(this.receiverRoot, 'relaxed');
    this.giverRoot.updateMatrixWorld(true);
    this.receiverRoot.updateMatrixWorld(true);
    const giverRest = findBone(this.giverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const receiverRest = findBone(this.receiverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const meeting = new THREE.Vector3(...HANDOFF.meetingPoint);
    const hold = new THREE.Vector3(...HANDOFF.holdPoint);
    let giverTarget;
    if (t <= HANDOFF.giverReachStart) giverTarget = giverRest.clone();
    else if (t < HANDOFF.contactStart) giverTarget = lerpV(giverRest, meeting, smooth((t - HANDOFF.giverReachStart) / (HANDOFF.contactStart - HANDOFF.giverReachStart)));
    else if (t <= HANDOFF.releaseTime) giverTarget = meeting.clone();
    else if (t < HANDOFF.giverRetractDone) giverTarget = lerpV(meeting, giverRest, smooth((t - HANDOFF.releaseTime) / (HANDOFF.giverRetractDone - HANDOFF.releaseTime)));
    else giverTarget = giverRest.clone();
    let receiverTarget;
    if (t <= HANDOFF.receiverReachStart) receiverTarget = receiverRest.clone();
    else if (t < HANDOFF.contactStart) receiverTarget = lerpV(receiverRest, meeting, smooth((t - HANDOFF.receiverReachStart) / (HANDOFF.contactStart - HANDOFF.receiverReachStart)));
    else if (t <= HANDOFF.releaseTime) receiverTarget = meeting.clone();
    else if (t < HANDOFF.receiverHoldTime) receiverTarget = lerpV(meeting, hold, smooth((t - HANDOFF.releaseTime) / (HANDOFF.receiverHoldTime - HANDOFF.releaseTime)));
    else receiverTarget = hold.clone();
    return { giverTarget, receiverTarget, giverRest, receiverRest, meeting, hold };
  }

  evaluate(t) {
    const tg = this.targets(t);
    this.giverRoot.updateMatrixWorld(true);
    this.receiverRoot.updateMatrixWorld(true);
    const gReach = reachArm(this.giverRoot, 'right', tg.giverTarget, { pole: new THREE.Vector3(-0.45, -1, -0.1) });
    const rReach = reachArm(this.receiverRoot, 'right', tg.receiverTarget, { pole: new THREE.Vector3(-0.45, -1, -0.1) });
    this.lastGiverReach = gReach;
    this.lastReceiverReach = rReach;
    const giverHand = findBone(this.giverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const receiverHand = findBone(this.receiverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const ownerHand = this.owner === 'giver' ? giverHand : receiverHand;
    this.bouquet.position.copy(ownerHand);
    this.bouquet.rotation.set(0, 0, 0);
    this.bouquet.updateMatrixWorld(true);
    return this.snapshot(giverHand, receiverHand, gReach, rReach);
  }

  snapshot(giverHand, receiverHand, gReach, rReach) {
    const gh = giverHand || findBone(this.giverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const rh = receiverHand || findBone(this.receiverRoot, 'rightHand').getWorldPosition(new THREE.Vector3());
    const bp = this.bouquet.position.clone();
    return {
      time: this.time,
      owner: this.owner,
      transferred: this.transferred,
      playing: this.playing,
      canceled: this.canceled,
      confirmed: this.confirmed,
      status: this.status,
      recipient: this.recipient,
      events: this.events.map((e) => ({ ...e })),
      bouquet: bp.toArray(),
      giverHand: gh.toArray(),
      receiverHand: rh.toArray(),
      giverHandToBouquet: gh.distanceTo(bp),
      receiverHandToBouquet: rh.distanceTo(bp),
      handsDistance: gh.distanceTo(rh),
      reachError: {
        giver: gReach ? gReach.reachError : 0,
        receiver: rReach ? rReach.reachError : 0,
        clamped: !!(gReach?.clamped || rReach?.clamped),
      },
    };
  }

  // Only an explicit new trial clears the delivery event. Replaying does not.
  resetTrial() {
    this.confirmed = false;
    this.events.length = 0;
    this.play();
    this.playing = false;
    this.status = 'ready';
    return this.snapshot();
  }

  play() {
    this.time = 0;
    this.owner = 'giver';
    this.transferred = false;
    this.canceled = false;
    this.playing = true;
    this.status = 'performing';
    return this.evaluate(0);
  }

  seek(t) {
    this.time = Math.max(0, Math.min(HANDOFF.duration, t));
    if (this.time >= HANDOFF.transferTime) {
      this.transferred = true;
      this.owner = 'receiver';
      this.confirmOnce('performance', HANDOFF.transferTime);
    } else {
      this.transferred = false;
      this.owner = 'giver';
    }
    return this.evaluate(this.time);
  }

  confirmOnce(source, atTime = this.time) {
    if (this.confirmed) return false;
    this.confirmed = true;
    this.status = 'delivered';
    this.events.push({
      type: 'deliver',
      source,
      taskId: this.taskId,
      recipient: this.recipient,
      time: atTime,
    });
    return true;
  }

  update(dt) {
    if (!this.playing) return this.snapshot();
    this.time = Math.min(HANDOFF.duration, this.time + Math.max(0, dt));
    if (!this.transferred && this.time >= HANDOFF.transferTime - 1e-9) {
      this.transferred = true;
      this.owner = 'receiver';
      this.confirmOnce('performance', HANDOFF.transferTime);
    }
    if (this.transferred && this.owner !== 'receiver') this.owner = 'receiver';
    if (this.time >= HANDOFF.duration) {
      this.playing = false;
      if (!this.canceled && !this.transferred) {
        // 完整播放到结尾必然已过交接时刻
      }
      if (this.status === 'performing') this.status = this.confirmed ? 'delivered' : 'ended-without-delivery';
    }
    return this.evaluate(this.time);
  }

  cancelBeforeHandoff() {
    if (this.time >= HANDOFF.transferTime || this.transferred) {
      return this.interrupt();
    }
    this.canceled = true;
    this.playing = false;
    this.owner = 'giver';
    this.status = 'canceled-before-handoff';
    return this.evaluate(this.time);
  }

  interrupt() {
    this.playing = false;
    if (this.transferred && !this.confirmed) this.confirmOnce('performance', HANDOFF.transferTime);
    this.status = this.confirmed ? 'delivered' : 'interrupted-before-handoff';
    return this.evaluate(this.time);
  }

  failAndFallbackText() {
    this.playing = false;
    this.canceled = true;
    const created = this.confirmOnce('text-fallback', this.time);
    if (created) this.owner = 'receiver';
    this.status = this.confirmed ? 'delivered' : 'failed';
    return { ...this.evaluate(this.time), fallbackConfirmedNow: created };
  }

  replay() {
    // 重复播放只重置表演画面与道具持有者，不重置任务确认或事件
    const beforeEvents = this.events.length;
    const beforeConfirmed = this.confirmed;
    this.play();
    return {
      ...this.snapshot(),
      eventsBefore: beforeEvents,
      confirmedBefore: beforeConfirmed,
    };
  }
}
