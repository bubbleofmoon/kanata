import * as THREE from 'three';
import data from '../dist/c08/viewer-data.js';
const status = document.getElementById('stats');
const extent = data.extentM;
const half = extent / 2;
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1b2430);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
const camera = new THREE.PerspectiveCamera(65, innerWidth / innerHeight, 0.05, 400);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(40, 80, 20);
scene.add(sun);

// 地面
const groundMat = new THREE.MeshStandardMaterial({ color: 0xd9cfb8, roughness: 0.95 });
const ground = new THREE.Mesh(new THREE.PlaneGeometry(extent, extent), groundMat);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);

// 道路带状网格
function ribbon(road) {
  const pts = road.points;
  const verts = [], idx = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
    const tx = next[0] - prev[0], tz = next[1] - prev[1];
    const L = Math.hypot(tx, tz) || 1;
    const nx = -tz / L, nz = tx / L;
    const w = road.widthM / 2;
    verts.push(p[0] + nx * w, 0.03, p[1] + nz * w, p[0] - nx * w, 0.03, p[1] - nz * w);
    if (i > 0) {
      const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color: road.correctionId ? 0x6f86a8 : 0x5f6368, roughness: 0.9, side: THREE.DoubleSide }));
  m.userData.id = road.id;
  scene.add(m);
}
for (const r of data.roads) ribbon(r);

// 建筑（含院落空洞）
const outer = data.buildings.filter((b) => !b.isHole);
const holes = data.buildings.filter((b) => b.isHole);
const buildingStyle = { 'building-self-1': 0xc97850, 'building-self-2': 0xb9875f, 'building-self-3': 0x9c835f };
for (const b of outer) {
  const shape = new THREE.Shape();
  b.points.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
  shape.closePath();
  for (const h of holes.filter((h) => h.holeOf === b.id)) {
    const path = new THREE.Path();
    h.points.forEach(([x, z], i) => (i ? path.lineTo(x, z) : path.moveTo(x, z)));
    shape.holes.push(path);
  }
  const geo = new THREE.ExtrudeGeometry(shape, { depth: b.heightM, bevelEnabled: false });
  geo.rotateX(-Math.PI / 2);
  // Shape 坐标 (x,z) 旋转后 z 取反，调整回来；保持与道路一致
  geo.scale(1, 1, -1);
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: buildingStyle[b.id] || 0xb08060, roughness: 0.85, side: THREE.DoubleSide }));
  mesh.position.y = 0;
  mesh.userData.id = b.id;
  scene.add(mesh);
}
// 树
for (const t of data.trees) {
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.22, 2.2, 8), new THREE.MeshStandardMaterial({ color: 0x6b4c3a }));
  trunk.position.set(t.world[0], 1.1, t.world[1]);
  const crown = new THREE.Mesh(new THREE.SphereGeometry(t.r * 0.2, 12, 8), new THREE.MeshStandardMaterial({ color: 0x4f9a58 }));
  crown.position.set(t.world[0], 3.2, t.world[1]);
  scene.add(trunk, crown);
}
// 树冠半径按像素 0.2 米换算过小？保留几何示意并标注为示意树。

// 可走性与碰撞
const ROAD_MARKER = [];
function distSeg(px, pz, a, b) {
  const dx = b[0] - a[0], dz = b[1] - a[1], L2 = dx * dx + dz * dz;
  const t = L2 ? Math.max(0, Math.min(1, ((px - a[0]) * dx + (pz - a[1]) * dz) / L2)) : 0;
  return Math.hypot(px - (a[0] + t * dx), pz - (a[1] + t * dz));
}
function pointInPoly(px, pz, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i][0], zi = poly[i][1], xj = poly[j][0], zj = poly[j][1];
    if ((zi > pz) !== (zj > pz) && px < ((xj - xi) * (pz - zi)) / (zj - zi) + xi) inside = !inside;
  }
  return inside;
}
function walkable(x, z) {
  if (Math.abs(x) > half - 0.2 || Math.abs(z) > half - 0.2) return false;
  for (const b of outer) {
    if (pointInPoly(x, z, b.points)) {
      const inHole = holes.some((h) => h.holeOf === b.id && pointInPoly(x, z, h.points));
      if (!inHole) return false;
    }
  }
  let ok = false;
  for (const r of data.roads) {
    for (let i = 1; i < r.points.length; i++) {
      if (distSeg(x, z, r.points[i - 1], r.points[i]) <= r.widthM / 2 - 0.15) { ok = true; break; }
    }
    if (ok) break;
  }
  return ok;
}
const player = { x: data.selfTestRoute.start[0], z: data.selfTestRoute.start[1], yaw: 0 };
function setPos(x, z) {
  if (walkable(x, z)) { player.x = x; player.z = z; return true; }
  return false;
}
function step(dx, dz) {
  const nx = player.x + dx, nz = player.z + dz;
  if (walkable(nx, nz)) { player.x = nx; player.z = nz; return true; }
  // 沿單轴滑动
  if (walkable(nx, player.z)) { player.x = nx; return true; }
  if (walkable(player.x, nz)) { player.z = nz; return true; }
  return false;
}
function followPath(points) {
  let junctionVisited = false, allWalkable = true;
  const pathLog = [];
  for (const target of points) {
    let guard = 0;
    while (guard++ < 2000) {
      const dx = target[0] - player.x, dz = target[1] - player.z;
      const d = Math.hypot(dx, dz);
      if (d < 0.25) break;
      const stepLen = Math.min(0.18, d);
      const ok = setPos(player.x + (dx / d) * stepLen, player.z + (dz / d) * stepLen);
      if (!ok) {
        // 尝试微调横向避免卡在路缘
        const nx = -dz / d, nz = dx / d;
        const ok2 = setPos(player.x + (dx / d) * stepLen + nx * 0.06, player.z + (dz / d) * stepLen + nz * 0.06) ||
          setPos(player.x + (dx / d) * stepLen - nx * 0.06, player.z + (dz / d) * stepLen - nz * 0.06);
        if (!ok2) { allWalkable = false; break; }
      }
      if (!walkable(player.x, player.z)) allWalkable = false;
      if (Math.hypot(player.x - data.selfTestRoute.fork[0], player.z - data.selfTestRoute.fork[1]) < 0.8) junctionVisited = true;
      if (pathLog.length < 20000) pathLog.push([Number(player.x.toFixed(2)), Number(player.z.toFixed(2))]);
    }
  }
  const atEnd = Math.hypot(player.x - data.selfTestRoute.branchEnd[0], player.z - data.selfTestRoute.branchEnd[1]) < 0.8;
  return { allWalkable, junctionVisited, reachedBranchEnd: atEnd, steps: pathLog.length, end: [Number(player.x.toFixed(2)), Number(player.z.toFixed(2))] };
}
function runSelfTest() {
  player.x = data.selfTestRoute.start[0]; player.z = data.selfTestRoute.start[1];
  const R = data.selfTestRoute;
  const res = followPath(R.path);
  return {
    passed: res.allWalkable && res.junctionVisited && res.reachedBranchEnd,
    ...res,
    objects: data.roads.map((r) => r.id).concat(data.junctions.map((j) => j.id)),
    crossableByGraph: data.junctions.filter((j) => j.kind === 'ambiguous-planar-crossing').every((j) => j.autoConnected === false),
  };
}
function updateCamera() {
  camera.position.set(player.x, 1.62, player.z);
  const fx = Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  camera.lookAt(player.x + fx, 1.62, player.z + fz);
}
function lookBack() {
  player.yaw += Math.PI;
  updateCamera();
  return player.yaw;
}
function lookDir(x, z) {
  const dx = x - player.x, dz = z - player.z;
  player.yaw = Math.atan2(dx, -dz);
  updateCamera();
}
const keys = new Set();
let guided = null;
let summary = '';
addEventListener('blur', () => { keys.clear(); guided = null; });
addEventListener('keydown', () => { guided = null; summary = ''; });
addEventListener('keydown', (e) => keys.add(e.key.toLowerCase()));
addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
function tick(dt) {
  if (guided) {
    const [x,z] = guided[0];
    const distance = Math.hypot(x-player.x,z-player.z);
    if (distance < .075) {
      guided.shift();
      if (!guided.length) {
        guided=null;
        lookDir(...data.selfTestRoute.fork);
        summary='已沿校正路网到达北端，回望岔口';
      }
    } else {
      const ratio = Math.min(.22 / distance, 8 * dt / distance, 1);
      lookDir(x,z);
      if(!setPos(player.x+(x-player.x)*ratio,player.z+(z-player.z)*ratio)) {
        guided=null;summary='路段不可达，已停下';
      }
    }
  }
  const s = 3.2 * dt;
  if (keys.has('w') || keys.has('arrowup')) step(Math.sin(player.yaw) * s, -Math.cos(player.yaw) * s);
  if (keys.has('s') || keys.has('arrowdown')) step(-Math.sin(player.yaw) * s, Math.cos(player.yaw) * s);
  if (keys.has('a') || keys.has('arrowleft')) step(Math.sin(player.yaw - Math.PI / 2) * s, -Math.cos(player.yaw - Math.PI / 2) * s);
  if (keys.has('d') || keys.has('arrowright')) step(Math.sin(player.yaw + Math.PI / 2) * s, -Math.cos(player.yaw + Math.PI / 2) * s);
  if (keys.has('q')) player.yaw -= dt * 1.8;
  if (keys.has('e')) player.yaw += dt * 1.8;
  updateCamera();
}
function refreshStats(extra = '') {
  status.innerHTML =
    `位置 x=${player.x.toFixed(2)} z=${player.z.toFixed(2)} yaw=${((player.yaw * 180) / Math.PI).toFixed(0)}°<br>` +
    `可走=${walkable(player.x, player.z)}<br>` +
    `道路 ${data.roads.length} 条 / 岔口 ${data.junctions.length} / 建筑 ${outer.length}（院落 ${holes.length}）<br>` +
    `弯道/遮挡边已按修正记录连通：${!data.junctions.some((j) => j.kind === 'ambiguous-planar-crossing' && j.autoConnected)}<br>` +
    (extra || '');
}
const selfTest = runSelfTest();
player.x = data.selfTestRoute.start[0]; player.z = data.selfTestRoute.start[1]; player.yaw = 0;
updateCamera();
document.getElementById('walk').addEventListener('click', () => {
  player.x = data.selfTestRoute.start[0]; player.z = data.selfTestRoute.start[1];
  guided=data.selfTestRoute.path.slice(1);
  summary='沿校正路网前往岔口与支路北端';
});
document.getElementById('reset').addEventListener('click', () => {
  guided=null;summary='';
  player.x = data.selfTestRoute.start[0]; player.z = data.selfTestRoute.start[1]; player.yaw = 0; refreshStats('已回到起点');
});
refreshStats(selfTest.passed ? '自检：穿过岔口并到达支路北端，已通过' : '自检未通过');
let last = performance.now();
function loop(now) {
  tick(Math.min(0.05, (now - last) / 1000));
  last = now;
  renderer.render(scene, camera);
  refreshStats(summary);
  requestAnimationFrame(loop);
}
requestAnimationFrame(loop);
window.c08 = {
  ready: true,
  get selfTest() {
    return selfTest;
  },
  state: () => ({ x: player.x, z: player.z, yaw: player.yaw, walkable: walkable(player.x, player.z) }),
  walkRoute: () => {
    player.x = data.selfTestRoute.start[0]; player.z = data.selfTestRoute.start[1];
    const R = data.selfTestRoute;
    return followPath(R.path);
  },
  lookBack,
  step,
  walkable,
};
document.body.classList.add('ready');
