/**
 * #53 走停控制器与足滑测量核心（浏览器与 Node 共用）。
 * 位移分工：控制器负责根节点世界 XZ 位移；Walk 片段只含骨盆竖直起伏，不含前进 Z 平移。
 */
import { THREE } from './common.js';
import { findBone } from './avatar-core.js';

export const NOMINAL_WALK_SPEED = 1.0; // 步幅 0.6m / 支撑半周期 0.6s
export const WALK_CYCLE = 1.2;
export const FOOT_SOLE_OFFSET_Y = 0.09;

export const FLAT_TERRAIN = {
  name: 'flat',
  height: () => 0,
  slopeAngle: () => 0,
};

export function makeSlopeTerrain(deg = 8) {
  const rad = (deg * Math.PI) / 180;
  const tan = Math.tan(rad);
  return {
    name: 'slope-' + deg + 'deg',
    degrees: deg,
    height: (x, z) => z * tan,
    slopeAngle: () => rad,
  };
}

const wrapAngle = (a) => {
  let x = a;
  while (x > Math.PI) x -= Math.PI * 2;
  while (x < -Math.PI) x += Math.PI * 2;
  return x;
};

export class LocomotionController {
  constructor(root, gltf, opts = {}) {
    this.root = root;
    this.gltf = gltf;
    this.terrain = opts.terrain || FLAT_TERRAIN;
    this.nominalSpeed = opts.nominalSpeed ?? NOMINAL_WALK_SPEED;
    this.moveSpeed = opts.moveSpeed ?? this.nominalSpeed;
    this.syncPhaseToSpeed = opts.syncPhaseToSpeed ?? false;
    this.blendIn = opts.blendIn ?? 0.1;
    this.blendOut = opts.blendOut ?? 0.2;
    this.startAtMidStance = opts.startAtMidStance ?? true;
    this.turnRate = opts.turnRate ?? 6.0;
    this.turnThreshold = opts.turnThreshold ?? 0.12;
    this.bounds = opts.bounds || null; // {minX,maxX,minZ,maxZ} 或 collide(from,to)
    this.collide = opts.collide || null;
    this.mixer = new THREE.AnimationMixer(root);
    this.actions = {};
    for (const clip of gltf.animations) {
      const action = this.mixer.clipAction(clip);
      action.loop = THREE.LoopRepeat;
      action.play();
      this.actions[clip.name] = action;
    }
    if (!this.actions.Idle || !this.actions.Walk) throw new Error('角色需要 Idle 与 Walk 片段');
    this.actions.Idle.setEffectiveWeight(1);
    this.actions.Walk.setEffectiveWeight(0);
    this.position = new THREE.Vector3(0, 0, 0);
    this.yaw = 0;
    this.walkWeight = 0;
    this.currentSpeed = 0;
    this.currentSlope = 0;
    this.lastDisplacement = 0;
    this.lastBlocked = false;
    this.elapsed = 0;
    this.wasMoving = false;
    this.root.rotation.order = 'YXZ';
    this.applyRootTransform();
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
  }

  setTerrain(terrain) {
    this.terrain = terrain;
    this.applyRootTransform();
    this.root.updateMatrixWorld(true);
  }

  reset(position = [0, 0], yaw = 0) {
    this.position.set(position[0], this.terrain.height(position[0], position[1]), position[1]);
    this.yaw = yaw;
    this.currentSpeed = 0;
    this.lastDisplacement = 0;
    this.walkWeight = 0;
    this.elapsed = 0;
    this.wasMoving = false;
    this.actions.Walk.stop();
    this.actions.Idle.reset().play();
    this.actions.Idle.setEffectiveWeight(1);
    this.actions.Walk.setEffectiveWeight(0);
    this.mixer.setTime(0);
    this.applyRootTransform();
    this.mixer.update(0);
    this.root.updateMatrixWorld(true);
  }

  applyRootTransform() {
    const x = this.position.x,
      z = this.position.z;
    const y = this.terrain.height(x, z);
    const slope = this.terrain.slopeAngle(x, z);
    this.currentSlope = slope;
    this.position.y = y;
    this.root.position.set(x, y, z);
    // 世界朝向 = 坡面法线对齐（绕世界 X 转 -slope）后绕世界 Y 转向；
    // 这样无论朝上坡还是朝下坡，脚底都贴合坡面。
    const qSlope = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -slope);
    const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), this.yaw);
    this.root.quaternion.copy(qSlope).multiply(qYaw);
  }

  /**
   * input: { dx, dz, magnitude }（世界方向）；null 或 magnitude 0 表示松手停止。
   * 返回本帧快照。
   */
  update(dt, input) {
    const stepDt = Math.max(0, Math.min(0.05, dt));
    this.elapsed += stepDt;
    let targetYaw = this.yaw;
    let targetSpeed = 0;
    let movingInput = false;
    if (input && (input.magnitude ?? 1) > 1e-4) {
      const len = Math.hypot(input.dx || 0, input.dz || 0);
      if (len > 1e-6) {
        targetYaw = Math.atan2(input.dx, input.dz);
        const diff = wrapAngle(targetYaw - this.yaw);
        if (Math.abs(diff) > this.turnThreshold) {
          // 先原地转向，避免侧向滑步
          const maxStep = this.turnRate * stepDt;
          this.yaw = wrapAngle(this.yaw + Math.max(-maxStep, Math.min(maxStep, diff)));
          targetSpeed = 0;
        } else {
          this.yaw = targetYaw;
          targetSpeed = this.moveSpeed * Math.min(1, input.magnitude ?? 1);
          movingInput = true;
        }
      }
    }
    this.lastBlocked = false;
    let displacement = 0;
    if (movingInput && targetSpeed > 0) {
      const facingX = Math.sin(this.yaw),
        facingZ = Math.cos(this.yaw);
      const desired = new THREE.Vector3(
        this.position.x + facingX * targetSpeed * stepDt,
        this.position.y,
        this.position.z + facingZ * targetSpeed * stepDt
      );
      let next = desired;
      if (this.collide) {
        const res = this.collide(this.position, desired);
        if (res === false) {
          next = this.position.clone();
          this.lastBlocked = true;
        } else if (res && res.isVector3) {
          next = res;
          if (Math.hypot(next.x - desired.x, next.z - desired.z) > 1e-5) this.lastBlocked = true;
        }
      } else if (this.bounds) {
        const b = this.bounds;
        next = desired.clone();
        next.x = Math.max(b.minX, Math.min(b.maxX, next.x));
        next.z = Math.max(b.minZ, Math.min(b.maxZ, next.z));
        if (Math.hypot(next.x - desired.x, next.z - desired.z) > 1e-5) this.lastBlocked = true;
      }
      displacement = Math.hypot(next.x - this.position.x, next.z - this.position.z);
      this.position.x = next.x;
      this.position.z = next.z;
      if (this.lastBlocked) {
        // 撞墙/边界后立即停止推进，不沿墙继续滑行
        displacement = 0;
      }
    }
    this.currentSpeed = stepDt > 0 ? displacement / stepDt : 0;
    this.lastDisplacement = displacement;
    // 动画权重：有位移时进入 Walk，松开或受阻时淡回 Idle
    const targetWeight = targetSpeed > 0 && displacement > 0 ? 1 : 0;
    if (targetWeight > this.walkWeight) {
      this.walkWeight = Math.min(1, this.walkWeight + stepDt / this.blendIn);
    } else if (targetWeight < this.walkWeight) {
      this.walkWeight = Math.max(0, this.walkWeight - stepDt / this.blendOut);
    }
    const walk = this.actions.Walk;
    const idle = this.actions.Idle;
    // 起步时从支撑脚位于身体正下方的半蹲相位进入，减少待机到步态的过渡滑步
    if (targetWeight > 0 && !this.wasMoving && this.startAtMidStance) {
      const dur = walk.getClip().duration;
      walk.reset();
      walk.time = 0.25 * dur;
      this.walkWeight = 0;
      walk.setEffectiveWeight(0);
      walk.play();
    }
    this.wasMoving = targetWeight > 0;
    if (targetSpeed > 1e-4) {
      walk.timeScale = this.syncPhaseToSpeed ? targetSpeed / this.nominalSpeed : 1;
    } else {
      // 停步时冻结步态相位并淡回待机，避免循环继续推进造成停步滑行
      walk.timeScale = 0;
    }
    if (!walk.isRunning()) walk.reset().play();
    if (!idle.isRunning()) idle.reset().play();
    walk.setEffectiveWeight(this.walkWeight);
    idle.setEffectiveWeight(1 - this.walkWeight);
    this.mixer.update(stepDt);
    this.applyRootTransform();
    this.root.updateMatrixWorld(true);
    return this.snapshot();
  }

  snapshot() {
    const hips = findBone(this.root, 'hips');
    const walkClip = this.actions.Walk.getClip();
    const walkPhase = ((this.actions.Walk.time % walkClip.duration) + walkClip.duration) % walkClip.duration / walkClip.duration;
    return {
      time: this.elapsed,
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      yaw: this.yaw,
      speed: this.currentSpeed,
      displacement: this.lastDisplacement,
      blocked: this.lastBlocked,
      walkWeight: this.walkWeight,
      idleWeight: 1 - this.walkWeight,
      pelvisLocal: hips
        ? [hips.position.x, hips.position.y, hips.position.z]
        : null,
      walkPhase,
      walkTime: this.actions.Walk.time,
      rootPitch: this.root.rotation.x,
      rootYaw: this.root.rotation.y,
      slope: this.currentSlope,
    };
  }

  dispose() {
    this.mixer.stopAllAction();
    this.mixer.uncacheRoot(this.root);
  }
}

export function soleWorldPoint(root, side) {
  const bone = findBone(root, side + 'Foot');
  if (!bone) throw new Error('缺少脚骨 ' + side + 'Foot');
  root.updateMatrixWorld(true);
  return bone.localToWorld(new THREE.Vector3(0, -FOOT_SOLE_OFFSET_Y, 0));
}

/**
 * 逐帧测量支撑期脚底水平漂移与高度差。
 * frames: [{ time, left:{x,y,z}, right:{x,y,z}, terrain }]
 */
export function summarizeFootFrames(frames, terrain) {
  const result = {};
  for (const side of ['left', 'right']) {
    let segments = [];
    let current = null;
    let supportFrames = 0;
    let maxAbsHeight = 0;
    let minHeight = Infinity;
    let maxHeight = -Infinity;
    let worstTime = null;
    let maxDrift = 0;
    let maxDriftTime = null;
    frames.forEach((f, idx) => {
      const p = f[side];
      const ground = terrain.height(p.x, p.z);
      const h = p.y - ground;
      const drift = Math.hypot(p.x - (f.start?.[side]?.x ?? p.x), p.z - (f.start?.[side]?.z ?? p.z));
      void drift;
      const phase = f.walkPhase;
      const phaseSupport =
        typeof phase === 'number'
          ? side === 'left'
            ? phase < 0.5
            : phase >= 0.5
          : true;
      const isSupport = f.moving !== false && phaseSupport && h <= 0.03 && h >= -0.06;
      if (isSupport) {
        supportFrames++;
        maxAbsHeight = Math.max(maxAbsHeight, Math.abs(h));
        if (h < minHeight) minHeight = h;
        if (h > maxHeight) maxHeight = h;
        if (Math.abs(h) > Math.abs(maxAbsHeight)) worstTime = f.time;
        if (!current) {
          current = { startTime: f.time, endTime: f.time, start: p, points: [p], frames: 1 };
        } else {
          current.endTime = f.time;
          current.frames++;
          current.points.push(p);
          // 继续同一次支撑段的条件：时间连续且仍贴近地面
          const segDrift = Math.hypot(p.x - current.start.x, p.z - current.start.z);
          if (segDrift > maxDrift) {
            maxDrift = segDrift;
            maxDriftTime = f.time;
          }
        }
      } else if (current) {
        // 计算本段总漂移
        let segMax = 0;
        let segMaxT = current.startTime;
        for (let i = 0; i < current.points.length; i++) {
          const pt = current.points[i];
          const d = Math.hypot(pt.x - current.start.x, pt.z - current.start.z);
          if (d > segMax) {
            segMax = d;
            segMaxT = current.startTime + i / 60;
          }
        }
        current.maxDrift = segMax;
        current.maxDriftTime = segMaxT;
        segments.push(current);
        current = null;
      }
    });
    if (current) {
      let segMax = 0;
      for (const pt of current.points) segMax = Math.max(segMax, Math.hypot(pt.x - current.start.x, pt.z - current.start.z));
      current.maxDrift = segMax;
      segments.push(current);
    }
    const driftValues = segments.map((s) => s.maxDrift);
    const worstSeg = segments.reduce((best, s) => (!best || s.maxDrift > best.maxDrift ? s : best), null);
    result[side] = {
      supportFrames,
      supportSegments: segments.length,
      maxHorizontalDrift: driftValues.length ? Math.max(...driftValues) : null,
      meanSegmentDrift: driftValues.length ? driftValues.reduce((a, b) => a + b, 0) / driftValues.length : null,
      worstSegment: worstSeg
        ? {
            startTime: worstSeg.startTime,
            endTime: worstSeg.endTime,
            frames: worstSeg.frames,
            maxDrift: worstSeg.maxDrift,
            maxDriftTime: worstSeg.maxDriftTime,
          }
        : null,
      minHeight,
      maxHeight,
      maxAbsHeight,
    };
  }
  result.maxHorizontalDrift = Math.max(
    result.left.maxHorizontalDrift ?? 0,
    result.right.maxHorizontalDrift ?? 0
  );
  result.minSoleHeight = Math.min(result.left.minHeight, result.right.minHeight);
  result.maxSoleHeight = Math.max(result.left.maxHeight, result.right.maxHeight);
  return result;
}

export function inspectWalkClipNoRootMotion(gltf) {
  const clip = gltf.animations.find((c) => c.name === 'Walk');
  if (!clip) return null;
  const hipsTracks = clip.tracks.filter((t) => /hips\.position$/i.test(t.name) || /hips\.translation$/i.test(t.name));
  let minX = Infinity,
    maxX = -Infinity,
    minY = Infinity,
    maxY = -Infinity,
    minZ = Infinity,
    maxZ = -Infinity;
  for (const track of hipsTracks) {
    for (let i = 0; i < track.values.length; i += 3) {
      const x = track.values[i],
        y = track.values[i + 1],
        z = track.values[i + 2];
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      minZ = Math.min(minZ, z);
      maxZ = Math.max(maxZ, z);
    }
  }
  return {
    clip: 'Walk',
    duration: clip.duration,
    hipsTrackCount: hipsTracks.length,
    hipsRange: { x: maxX - minX, y: maxY - minY, z: maxZ - minZ },
    hasForwardRootMotion: maxZ - minZ > 1e-6 || maxX - minX > 1e-6,
  };
}
