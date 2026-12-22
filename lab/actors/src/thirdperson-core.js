/**
 * #55 坡地/台阶第三人称核心：路线地形、碰撞、跟随镜头遮挡与输入映射（浏览器与 Node 共用）。
 */
import { THREE } from './common.js';
import { LocomotionController } from './locomotion-core.js';

export const ROUTE = {
  capsuleRadius: 0.24,
  capsuleHeight: 1.7,
  maxStepHeight: 0.28,
  slopeStartZ: 3.0,
  slopeEndZ: 6.0,
  slopeDeg: 8,
  slopeRise: 3.0 * Math.tan((8 * Math.PI) / 180),
  landingEndZ: 6.6,
  stairStartZ: 6.6,
  stairDepth: 0.3,
  stairHeight: 0.16,
  stairCount: 4,
  stairEndZ: 7.8,
  platformEndZ: 10.2,
  doorZ: 8.5,
  doorThickness: 0.2,
  doorWidth: 0.9,
  doorHeight: 2.2,
  platformY: 3.0 * Math.tan((8 * Math.PI) / 180) + 4 * 0.16,
  corridorHalfWidth: 1.15,
  eyeHeight: 1.55,
  waypoints: [
    [0, 0, 0],
    [0, 2.6, 0],
    [0, 4.2, 0],
    [0, 6.1, 0],
    [0, 7.0, 0],
    [0, 9.6, 0],
  ],
};

export function isCorridor(x) {
  return Math.abs(x) <= ROUTE.corridorHalfWidth;
}

export function routeHeight(x, z) {
  if (!isCorridor(x)) return 0;
  if (z < ROUTE.slopeStartZ) return 0;
  if (z < ROUTE.slopeEndZ) return (z - ROUTE.slopeStartZ) * Math.tan((ROUTE.slopeDeg * Math.PI) / 180);
  if (z < ROUTE.landingEndZ) return ROUTE.slopeRise;
  if (z < ROUTE.stairEndZ) {
    const i = Math.min(ROUTE.stairCount - 1, Math.floor((z - ROUTE.stairStartZ) / ROUTE.stairDepth));
    return ROUTE.slopeRise + (i + 1) * ROUTE.stairHeight;
  }
  return ROUTE.platformY;
}

export function routeSlope(x, z) {
  if (!isCorridor(x)) return 0;
  if (z >= ROUTE.slopeStartZ && z < ROUTE.slopeEndZ) return (ROUTE.slopeDeg * Math.PI) / 180;
  return 0;
}

export const ROUTE_TERRAIN = {
  name: 'slope-stairs-door',
  height: routeHeight,
  slopeAngle: routeSlope,
};

export function routeObstacles() {
  return [
    { name: 'door-wall-left', minX: -1.2, maxX: -ROUTE.doorWidth / 2, minZ: ROUTE.doorZ, maxZ: ROUTE.doorZ + ROUTE.doorThickness, minY: 0, maxY: 3 },
    { name: 'door-wall-right', minX: ROUTE.doorWidth / 2, maxX: 1.2, minZ: ROUTE.doorZ, maxZ: ROUTE.doorZ + ROUTE.doorThickness, minY: 0, maxY: 3 },
    { name: 'rail-flat-right', minX: 1.0, maxX: 1.08, minZ: -0.5, maxZ: 3.0, minY: 0, maxY: 1.0 },
    { name: 'narrow-door-left', minX: -3.4, maxX: -2.6, minZ: 1.8, maxZ: 2.0, minY: 0, maxY: 2.4 },
    { name: 'narrow-door-right', minX: -2.2, maxX: -1.5, minZ: 1.8, maxZ: 2.0, minY: 0, maxY: 2.4 },
    { name: 'track-boundary', minX: -1.2, maxX: 1.2, minZ: ROUTE.platformEndZ, maxZ: ROUTE.platformEndZ + 0.15, minY: 0, maxY: 3 },
    { name: 'slope-rail-left', minX: -1.28, maxX: -1.18, minZ: 3.0, maxZ: ROUTE.platformEndZ, minY: 0, maxY: 3 },
    { name: 'slope-rail-right', minX: 1.18, maxX: 1.28, minZ: 3.0, maxZ: ROUTE.platformEndZ, minY: 0, maxY: 3 },
  ];
}

export function circleIntersectsBox(x, z, radius, box) {
  const cx = Math.max(box.minX, Math.min(x, box.maxX));
  const cz = Math.max(box.minZ, Math.min(z, box.maxZ));
  const dx = x - cx,
    dz = z - cz;
  return dx * dx + dz * dz < radius * radius - 1e-9;
}

export function collidesAt(x, z, radius, obstacles = routeObstacles()) {
  for (const box of obstacles) if (circleIntersectsBox(x, z, radius, box)) return box;
  return null;
}

export function makeCollider(obstacles, radius = ROUTE.capsuleRadius, terrain = ROUTE_TERRAIN) {
  return (from, to) => {
    const curY = terrain.height(from.x, from.z);
    const nextY = terrain.height(to.x, to.z);
    if (nextY - curY > ROUTE.maxStepHeight) return false;
    const hit = collidesAt(to.x, to.z, radius, obstacles);
    if (hit) return false;
    return new THREE.Vector3(to.x, nextY, to.z);
  };
}

export function rayBoxDistance(origin, dir, maxDist, box) {
  let tmin = 0,
    tmax = maxDist;
  const o = [origin.x, origin.y, origin.z];
  const d = [dir.x, dir.y, dir.z];
  const mins = [box.minX, box.minY ?? -Infinity, box.minZ];
  const maxs = [box.maxX, box.maxY ?? Infinity, box.maxZ];
  for (let axis = 0; axis < 3; axis++) {
    if (Math.abs(d[axis]) < 1e-9) {
      if (o[axis] < mins[axis] || o[axis] > maxs[axis]) return null;
      continue;
    }
    let t1 = (mins[axis] - o[axis]) / d[axis];
    let t2 = (maxs[axis] - o[axis]) / d[axis];
    if (t1 > t2) [t1, t2] = [t2, t1];
    tmin = Math.max(tmin, t1);
    tmax = Math.min(tmax, t2);
    if (tmin > tmax) return null;
  }
  return tmin;
}

export function pointInsideBox(point, box, margin = 0.02) {
  return (
    point.x > box.minX + margin &&
    point.x < box.maxX - margin &&
    point.z > box.minZ + margin &&
    point.z < box.maxZ - margin &&
    point.y > (box.minY ?? -Infinity) &&
    point.y < (box.maxY ?? Infinity)
  );
}

export function segmentBlocked(origin, target, obstacles, ignoreNames = []) {
  const delta = new THREE.Vector3().subVectors(target, origin);
  const dist = delta.length();
  if (dist < 1e-6) return null;
  const dir = delta.clone().divideScalar(dist);
  let nearest = null;
  for (const box of obstacles) {
    if (ignoreNames.includes(box.name)) continue;
    const d = rayBoxDistance(origin, dir, dist, box);
    if (d !== null && d > 0.02 && d < dist - 0.01) {
      if (!nearest || d < nearest.distance) nearest = { distance: d, box: box.name };
    }
  }
  return nearest;
}

export class InputMapper {
  constructor() {
    this.keys = new Set();
    this.touch = { x: 0, y: 0 };
    this.background = false;
  }
  setKey(key, down) {
    const k = key.toLowerCase();
    if (down) this.keys.add(k);
    else this.keys.delete(k);
  }
  setTouchStick(x, y) {
    this.touch.x = Math.max(-1, Math.min(1, x));
    this.touch.y = Math.max(-1, Math.min(1, y));
  }
  setBackground(v) {
    this.background = !!v;
    if (this.background) {
      this.keys.clear();
      this.touch.x = 0;
      this.touch.y = 0;
    }
  }
  clear() {
    this.keys.clear();
    this.touch.x = 0;
    this.touch.y = 0;
  }
  /** 返回相机相对的移动向量：x 向右，y 向前（仅平面），magnitude 0..1 */
  moveVector() {
    if (this.background) return { x: 0, y: 0, magnitude: 0 };
    let x = 0,
      y = 0;
    if (this.keys.has('w') || this.keys.has('arrowup')) y += 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) y -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) x += 1;
    if (this.keys.has('a') || this.keys.has('arrowleft')) x -= 1;
    if (Math.hypot(x, y) < 1e-6) {
      x = this.touch.x;
      y = this.touch.y;
    }
    const mag = Math.min(1, Math.hypot(x, y));
    if (mag < 1e-6) return { x: 0, y: 0, magnitude: 0 };
    return { x: x / Math.hypot(x, y), y: y / Math.hypot(x, y), magnitude: mag };
  }
  /** 把相机相对输入换成世界方向 */
  worldDirection(cameraYaw) {
    const v = this.moveVector();
    if (v.magnitude <= 1e-6) return null;
    // 相机前向在水平面为 (sin(camYaw), cos(camYaw))；右向为 (cos(camYaw), -sin(camYaw))
    const fx = Math.sin(cameraYaw),
      fz = Math.cos(cameraYaw);
    const rx = Math.cos(cameraYaw),
      rz = -Math.sin(cameraYaw);
    return {
      dx: fx * v.y + rx * v.x,
      dz: fz * v.y + rz * v.x,
      magnitude: v.magnitude,
    };
  }
}

export class FollowCamera {
  constructor(opts = {}) {
    this.camera = opts.camera;
    this.terrain = opts.terrain || ROUTE_TERRAIN;
    this.obstacles = opts.obstacles || routeObstacles();
    this.distance = opts.distance ?? 3.2;
    this.currentDistance = this.distance;
    this.yaw = opts.yaw ?? 0;
    this.pitch = opts.pitch ?? 0.34;
    this.targetHeight = opts.targetHeight ?? 1.35;
    this.minDistance = opts.minDistance ?? 0.45;
    this.recoveryRate = opts.recoveryRate ?? 5.0;
    this.margin = opts.margin ?? 0.18;
    this.recentering = false;
    this.recenterRate = 6.0;
    this.stats = {
      occludedFrames: 0,
      occludedTime: 0,
      minDistance: this.distance,
      maxJump: 0,
      groundClamps: 0,
      insideWallFrames: 0,
      targetVisibleFrames: 0,
      totalFrames: 0,
      recoveries: 0,
      snapInEvents: 0,
      maxSnapInJump: 0,
    };
    this._prevPos = null;
    this._wasOccluded = false;
    this._recoverStart = null;
  }

  reset() {
    this.currentDistance = this.distance;
    this.recentering = false;
    this._prevPos = null;
    this._wasOccluded = false;
  }

  rotate(deltaYaw, deltaPitch = 0) {
    this.yaw += deltaYaw;
    this.pitch = Math.max(-0.15, Math.min(1.0, this.pitch + deltaPitch));
    this.recentering = false;
  }

  recenter() {
    this.recentering = true;
  }

  update(dt, playerPos, playerYaw, opts = {}) {
    const target = new THREE.Vector3(playerPos.x, playerPos.y + this.targetHeight, playerPos.z);
    if (this.recentering) {
      let diff = playerYaw - this.yaw;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const step = this.recenterRate * dt;
      if (Math.abs(diff) <= step + 1e-4) {
        this.yaw = playerYaw;
        this.recentering = false;
      } else this.yaw += Math.sign(diff) * step;
    }
    const cosP = Math.cos(this.pitch),
      sinP = Math.sin(this.pitch);
    // 角色面向 +Z 时，镜头在其后方 -Z；yaw 控制绕角色的水平方位
    const dir = new THREE.Vector3(
      -Math.sin(this.yaw) * cosP,
      sinP,
      -Math.cos(this.yaw) * cosP
    ).normalize();
    let allowed = this.distance;
    for (const box of this.obstacles) {
      const d = rayBoxDistance(target, dir, this.distance, box);
      if (d !== null && d > 0.01) {
        const clamped = Math.max(this.minDistance, d - this.margin);
        if (clamped < allowed) allowed = clamped;
      }
    }
    const occluded = allowed < this.distance - 1e-4;
    if (occluded) {
      // 遮挡时把镜头限制在墙前，避免穿墙；记录首次遮挡的收近跳变
      if (!this._wasOccluded) {
        this.stats.snapInEvents++;
        this.stats.maxSnapInJump = Math.max(this.stats.maxSnapInJump, Math.abs(this.currentDistance - allowed));
      }
      this.currentDistance = allowed;
      this.stats.occludedFrames++;
      this.stats.occludedTime += dt;
      if (this.currentDistance < this.stats.minDistance) this.stats.minDistance = this.currentDistance;
      this._recoverStart = null;
    } else {
      if (this.currentDistance < allowed) {
        if (this._recoverStart === null) this._recoverStart = this._recoverStart ?? dt;
        this.currentDistance = Math.min(allowed, this.currentDistance + this.recoveryRate * dt);
        if (this.currentDistance >= allowed - 1e-4) this.stats.recoveries++;
      } else {
        this.currentDistance = allowed;
      }
    }
    const pos = target.clone().addScaledVector(dir, this.currentDistance);
    const minGround = this.terrain.height(pos.x, pos.z) + 0.22;
    if (pos.y < minGround) {
      pos.y = minGround;
      this.stats.groundClamps++;
    }
    this.camera.position.copy(pos);
    this.camera.lookAt(target);
    this.camera.updateMatrixWorld(true);
    if (this._prevPos) {
      const jump = pos.distanceTo(this._prevPos);
      if (jump > this.stats.maxJump) this.stats.maxJump = jump;
    }
    this._prevPos = pos.clone();
    this.stats.totalFrames++;
    let inside = false;
    for (const box of this.obstacles) if (pointInsideBox(pos, box)) inside = true;
    if (inside) this.stats.insideWallFrames++;
    const blocked = segmentBlocked(target, pos, this.obstacles);
    if (!blocked) this.stats.targetVisibleFrames++;
    this._wasOccluded = occluded;
    return {
      position: pos.toArray(),
      target: target.toArray(),
      distance: this.currentDistance,
      desiredDistance: this.distance,
      occluded,
      yaw: this.yaw,
      pitch: this.pitch,
      insideWall: inside,
      targetBlockedBy: blocked ? blocked.box : null,
    };
  }
}

export class FirstPersonRig {
  constructor(opts = {}) {
    this.camera = opts.camera;
    this.terrain = opts.terrain || ROUTE_TERRAIN;
    this.eyeHeight = opts.eyeHeight ?? ROUTE.eyeHeight;
    this.yaw = 0;
    this.pitch = 0;
  }
  update(playerPos, yaw = playerPos.yaw ?? 0) {
    this.yaw = yaw;
    const ground = this.terrain.height(playerPos.x, playerPos.z);
    this.camera.position.set(playerPos.x, ground + this.eyeHeight, playerPos.z);
    const look = new THREE.Vector3(
      this.camera.position.x + Math.sin(yaw) * Math.cos(this.pitch),
      this.camera.position.y + Math.sin(this.pitch),
      this.camera.position.z + Math.cos(yaw) * Math.cos(this.pitch)
    );
    this.camera.lookAt(look);
    this.camera.updateMatrixWorld(true);
    return { position: this.camera.position.toArray(), yaw, eyeHeight: this.eyeHeight };
  }
}

export function promptAt(x, z, mode = 'third') {
  if (z < 1.0 && Math.abs(x) < ROUTE.corridorHalfWidth) return '起点：沿坡道前进（W / 触摸摇杆）';
  if (Math.abs(x + 2.5) < 1.0 && z < 1.8) return '窄门测试区：门宽 0.40m 小于角色直径，不可通过';
  if (Math.abs(x) >= ROUTE.corridorHalfWidth) return '侧向测试区：可返回主路线';
  if (z < ROUTE.slopeStartZ) return '平路：继续前往坡道';
  if (z < ROUTE.slopeEndZ) return '8° 坡道：上行';
  if (z < ROUTE.stairStartZ) return '坡顶平台';
  if (z < ROUTE.stairEndZ) return '台阶：共 4 级，每级 0.16m';
  if (z < ROUTE.doorZ) return '上层平台：前方门框净宽 0.90m';
  if (z < ROUTE.doorZ + ROUTE.doorThickness) return '穿过门框';
  if (z < ROUTE.platformEndZ - 0.4) return '平台通道：尽头为轨道边界';
  return '轨道边界：禁止越过（按 S 返回）';
}

export function buildRouteVisual() {
  const group = new THREE.Group();
  group.name = 'RouteVisual';
  const mat = (r, g, b) => new THREE.MeshStandardMaterial({ color: new THREE.Color(r, g, b), roughness: 0.9, metalness: 0, side: THREE.DoubleSide });
  function addBox(minX, maxX, minY, maxY, minZ, maxZ, color) {
    const w = maxX - minX,
      h = maxY - minY,
      d = maxZ - minZ;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat(...color));
    mesh.position.set((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    group.add(mesh);
    return mesh;
  }
  // 平路
  addBox(-1.15, 1.15, -0.08, 0, -1, 3, [0.36, 0.39, 0.45]);
  // 坡道（薄板贴合 y=z*tan8）
  {
    const z0 = ROUTE.slopeStartZ,
      z1 = ROUTE.slopeEndZ;
    const y0 = routeHeight(0, z0) - 0.06,
      y1 = routeHeight(0, z1) - 0.06;
    const geom = new THREE.BufferGeometry();
    const verts = new Float32Array([
      -1.15, y0, z0, 1.15, y0, z0, 1.15, y1, z1, -1.15, y1, z1,
      -1.15, y0 - 0.04, z0, 1.15, y0 - 0.04, z0, 1.15, y1 - 0.04, z1, -1.15, y1 - 0.04, z1,
    ]);
    const idx = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
    geom.setAttribute('position', new THREE.BufferAttribute(verts, 3));
    geom.setIndex(idx);
    geom.computeVertexNormals();
    group.add(new THREE.Mesh(geom, mat(0.4, 0.45, 0.52)));
  }
  // 坡顶平台
  addBox(-1.15, 1.15, ROUTE.slopeRise - 0.06, ROUTE.slopeRise, 6, 6.6, [0.36, 0.39, 0.45]);
  // 台阶
  for (let i = 0; i < ROUTE.stairCount; i++) {
    const z0 = ROUTE.stairStartZ + i * ROUTE.stairDepth;
    const y = ROUTE.slopeRise + (i + 1) * ROUTE.stairHeight;
    addBox(-0.8, 0.8, y - ROUTE.stairHeight, y, z0, z0 + ROUTE.stairDepth, [0.46, 0.5, 0.57]);
  }
  // 上层平台
  addBox(-1.15, 1.15, ROUTE.platformY - 0.06, ROUTE.platformY, 7.8, ROUTE.platformEndZ, [0.38, 0.42, 0.48]);
  // 门框墙与横梁
  addBox(-1.2, -ROUTE.doorWidth / 2, 0, 3, ROUTE.doorZ, ROUTE.doorZ + ROUTE.doorThickness, [0.62, 0.58, 0.52]);
  addBox(ROUTE.doorWidth / 2, 1.2, 0, 3, ROUTE.doorZ, ROUTE.doorZ + ROUTE.doorThickness, [0.62, 0.58, 0.52]);
  addBox(-ROUTE.doorWidth / 2, ROUTE.doorWidth / 2, ROUTE.platformY + ROUTE.doorHeight, ROUTE.platformY + 2.5, ROUTE.doorZ, ROUTE.doorZ + ROUTE.doorThickness, [0.62, 0.58, 0.52]);
  // 栏杆
  addBox(1.0, 1.08, 0, 1.0, -0.5, 3.0, [0.65, 0.42, 0.32]);
  addBox(-1.28, -1.18, ROUTE.slopeRise, ROUTE.platformY + 1.1, 3.0, ROUTE.platformEndZ, [0.55, 0.58, 0.66]);
  addBox(1.18, 1.28, ROUTE.slopeRise, ROUTE.platformY + 1.1, 3.0, ROUTE.platformEndZ, [0.55, 0.58, 0.66]);
  // 窄门反例
  addBox(-3.4, -2.6, 0, 2.4, 1.8, 2.0, [0.6, 0.5, 0.44]);
  addBox(-2.2, -1.5, 0, 2.4, 1.8, 2.0, [0.6, 0.5, 0.44]);
  addBox(-2.6, -2.2, 2.0, 2.4, 1.8, 2.0, [0.6, 0.5, 0.44]);
  // 轨道边界
  addBox(-1.2, 1.2, ROUTE.platformY, ROUTE.platformY + 1.0, ROUTE.platformEndZ, ROUTE.platformEndZ + 0.15, [0.75, 0.32, 0.3]);
  return group;
}

export class ThirdPersonWorld {
  constructor(gltf, opts = {}) {
    this.obstacles = opts.obstacles || routeObstacles();
    this.terrain = opts.terrain || ROUTE_TERRAIN;
    this.controller = new LocomotionController(gltf.scene, gltf, {
      terrain: this.terrain,
      moveSpeed: opts.moveSpeed ?? 1.0,
      syncPhaseToSpeed: true,
      collide: makeCollider(this.obstacles, ROUTE.capsuleRadius, this.terrain),
    });
    this.camera = opts.camera;
    this.follow = new FollowCamera({ camera: this.camera, terrain: this.terrain, obstacles: this.obstacles });
    this.firstPerson = new FirstPersonRig({ camera: this.camera, terrain: this.terrain });
    this.mode = 'third';
    this.mapper = new InputMapper();
    this.lastCamera = null;
    this.lastSnapshot = this.controller.snapshot();
  }

  reset(position = [0, 0], yaw = 0) {
    this.controller.reset(position, yaw);
    this.follow.reset();
    this.follow.yaw = yaw;
    this.lastSnapshot = this.controller.snapshot();
    if (this.camera) this.updateCamera(0);
  }

  setMode(mode) {
    this.mode = mode === 'first' ? 'first' : 'third';
    if (this.camera) this.updateCamera(0);
    return this.mode;
  }

  updateCamera(dt) {
    const p = this.controller.position;
    const yaw = this.controller.yaw;
    if (this.mode === 'first') {
      this.lastCamera = {
        ...this.firstPerson.update({ x: p.x, y: p.y, z: p.z, yaw }, yaw),
        mode: 'first',
        occluded: false,
        target: [p.x, p.y + ROUTE.eyeHeight, p.z],
        targetBlockedBy: null,
        insideWall: false,
      };
    } else {
      this.lastCamera = {
        ...this.follow.update(dt, { x: p.x, y: p.y, z: p.z }, yaw),
        mode: 'third',
      };
    }
    return this.lastCamera;
  }

  update(dt, input, opts = {}) {
    const snap = this.controller.update(dt, input);
    this.lastSnapshot = snap;
    const cam = this.updateCamera(dt);
    return { snap, cam, prompt: promptAt(snap.x, snap.z, this.mode) };
  }

  /** 按世界方向输入走到目标点（用于自动化回放），返回轨迹与到达情况。 */
  driveToward(target, dt = 1 / 60, opts = {}) {
    const dx = target[0] - this.controller.position.x;
    const dz = target[1] - this.controller.position.z;
    const dist = Math.hypot(dx, dz);
    if (dist < (opts.tolerance ?? 0.12)) return { reached: true, remaining: dist, trace: [] };
    const input = { dx: dx / dist, dz: dz / dist, magnitude: 1 };
    const out = this.update(dt, input);
    return { reached: false, remaining: dist, ...out };
  }
}
