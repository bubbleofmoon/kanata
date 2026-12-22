import * as THREE from 'three';
import data from '../dist/c13/viewer-data.js';
const status = document.getElementById('stats');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x18212b);
const camera = new THREE.PerspectiveCamera(48, innerWidth / innerHeight, 0.1, 2000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(60, 120, 40);
scene.add(sun);

const state = { mapId: 'second', mode: 'restored', treeIds: [], treePositions: [], camera: null, buildingCount: 0 };
let mapRoot = new THREE.Group();
scene.add(mapRoot);
let current = null;
let terrainMat, roadMats = [], buildingMats = [];
let vegGroup = new THREE.Group(), decoGroup = new THREE.Group();

function terrainAt(x, z) {
  const t = current.terrainData;
  const u = Math.max(0, Math.min(t.rows[0].length - 1.001, (x - t.xmin) / t.step));
  const v = Math.max(0, Math.min(t.rows.length - 1.001, (z - t.zmin) / t.step));
  const i = Math.floor(u), j = Math.floor(v), fx = u - i, fz = v - j;
  const g = (di, dj) => t.rows[j + dj]?.[i + di] ?? 0;
  return g(0, 0) * (1 - fx) * (1 - fz) + g(1, 0) * fx * (1 - fz) + g(0, 1) * (1 - fx) * fz + g(1, 1) * fx * fz;
}
function clearGroup(g) {
  for (const child of [...g.children]) {
    g.remove(child);
    child.traverse?.((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose?.();
    });
  }
}
function addTerrain(map) {
  const t = map.terrainData;
  const cols = t.rows[0].length, rows = t.rows.length;
  const width = (cols - 1) * t.step, depth = (rows - 1) * t.step;
  const geo = new THREE.PlaneGeometry(width, depth, cols - 1, rows - 1);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const cx = t.xmin + width / 2, cz = t.zmin + depth / 2;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) + cx, z = pos.getZ(i) + cz;
    pos.setXYZ(i, x, terrainAt(x, z), z);
  }
  geo.computeVertexNormals();
  terrainMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.98 });
  const mesh = new THREE.Mesh(geo, terrainMat);
  mesh.name = 'terrain';
  mapRoot.add(mesh);
  return mesh;
}
function addRoads(map) {
  roadMats = [];
  for (const r of map.roads) {
    const pts = r.points;
    const verts = [], idx = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i], prev = pts[Math.max(0, i - 1)], next = pts[Math.min(pts.length - 1, i + 1)];
      const tx = next[0] - prev[0], tz = next[1] - prev[1], L = Math.hypot(tx, tz) || 1;
      const nx = -tz / L, nz = tx / L, w = r.widthM / 2;
      const ax = p[0] + nx * w, az = p[1] + nz * w, bx = p[0] - nx * w, bz = p[1] - nz * w;
      verts.push(ax, terrainAt(ax, az) + 0.08, az, bx, terrainAt(bx, bz) + 0.08, bz);
      if (i > 0) {
        const a = (i - 1) * 2, b = a + 1, c = i * 2, d = c + 1;
        idx.push(a, b, c, b, d, c);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide });
    roadMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.name = 'road-' + r.id;
    mesh.userData.roadId = r.id;
    mapRoot.add(mesh);
  }
}
function addBuildings(map) {
  buildingMats = [];
  for (const b of map.buildings) {
    const shape = new THREE.Shape();
    b.footprint.forEach(([x, z], i) => (i ? shape.lineTo(x, z) : shape.moveTo(x, z)));
    shape.closePath();
    const geo = new THREE.ExtrudeGeometry(shape, { depth: b.height, bevelEnabled: false });
    geo.rotateX(-Math.PI / 2);
    geo.scale(1, 1, -1);
    const mat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, side: THREE.DoubleSide });
    buildingMats.push(mat);
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.y = b.base;
    mesh.name = 'bldg-' + b.id;
    mesh.userData.sourceId = b.id;
    mapRoot.add(mesh);
  }
}
function treeMesh(v) {
  const g = new THREE.Group();
  const h = v.form === 'conifer' ? 7.5 : v.form === 'small-maple' ? 4.2 : 5.6;
  const r = v.form === 'conifer' ? 1.5 : v.form === 'small-maple' ? 2.0 : 2.5;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.26, h * 0.55, 7), new THREE.MeshStandardMaterial({ color: 0x63483a }));
  trunk.position.set(v.x, v.y + h * 0.275, v.z);
  const crown = new THREE.Mesh(
    v.form === 'conifer' ? new THREE.ConeGeometry(r, h * 0.8, 10) : new THREE.SphereGeometry(r, 12, 8),
    new THREE.MeshStandardMaterial({ color: v.color ?? 0x4f8b54, roughness: 0.9 })
  );
  crown.position.set(v.x, v.y + (v.form === 'conifer' ? h * 0.7 : h * 0.72), v.z);
  g.add(trunk, crown);
  g.userData.treeId = v.id;
  return g;
}
function rebuildVegetationAndDecorations() {
  clearGroup(vegGroup);
  clearGroup(decoGroup);
  const m = current.modes[state.mode];
  for (const v of m.vegetation) {
    const t = treeMesh(v);
    vegGroup.add(t);
  }
  for (const d of m.decorations) {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.0, 0.5), new THREE.MeshStandardMaterial({ color: 0xc7a45d }));
    mesh.position.set(d.x, terrainAt(d.x, d.z) + 1.0, d.z);
    mesh.userData.decorationId = d.id;
    decoGroup.add(mesh);
  }
  state.treeIds = m.vegetation.map((v) => v.id);
  state.treePositions = m.vegetation.map((v) => ({ id: v.id, x: v.x, z: v.z, y: v.y }));
}
function applyMode(mode) {
  state.mode = mode;
  const palette = current.modes[mode].palette;
  if (terrainMat) terrainMat.color.setHex(palette.terrain);
  for (const mat of roadMats) mat.color.setHex(palette.road);
  for (const mat of buildingMats) mat.color.setHex(palette.building);
  rebuildVegetationAndDecorations();
  refreshUI();
}
function setupCamera(map) {
  const t = map.terrainData;
  const cx = (t.xmin + t.xmin + (t.rows[0].length - 1) * t.step) / 2;
  const cz = (t.zmin + t.zmin + (t.rows.length - 1) * t.step) / 2;
  const span = Math.max((t.rows[0].length - 1) * t.step, (t.rows.length - 1) * t.step);
  camera.position.set(cx - span * 0.42, 55 + span * 0.24, cz + span * 0.55);
  camera.lookAt(cx, 18, cz);
}
function refreshUI() {
  state.camera = camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6)));
  const m = current.modes[state.mode];
  const yes = m.vegetation.map((v) => v.id).join(', ') || '无';
  status.textContent =
    `地图: ${current.label}（${current.factClass}）\n` +
    `模式: ${m.label} | 相机位置不变\n` +
    `建筑 ${current.buildings.length} / 道路 ${current.roads.length} / 路线 ${current.route.lengthM} m\n` +
    `植被: ${yes}\n` +
    `省略/留空: ${m.omittedVegetation.map((o) => o.id + '(' + o.reason + ')').join(', ') || '无'}\n` +
    `装饰: ${m.decorations.map((d) => d.id).join(', ') || '无'}`;
  document.querySelectorAll('button[data-mode]').forEach((b) => b.classList.toggle('on', b.dataset.mode === state.mode));
  document.querySelectorAll('button[data-map]').forEach((b) => b.classList.toggle('on', b.dataset.map === state.mapId));
}
function loadMap(id) {
  state.mapId = id;
  current = data.maps[id];
  clearGroup(mapRoot);
  mapRoot = new THREE.Group();
  scene.add(mapRoot);
  vegGroup = new THREE.Group();
  decoGroup = new THREE.Group();
  terrainMat = null; roadMats = []; buildingMats = [];
  addTerrain(current);
  addRoads(current);
  addBuildings(current);
  state.buildingCount = current.buildings.length;
  setupCamera(current);
  camera.updateMatrixWorld();
  mapRoot.add(vegGroup, decoGroup);
  applyMode(state.mode);
}
for (const btn of document.querySelectorAll('button[data-mode]')) btn.addEventListener('click', () => applyMode(btn.dataset.mode));
for (const btn of document.querySelectorAll('button[data-map]')) btn.addEventListener('click', () => loadMap(btn.dataset.map));
loadMap('second');
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
window.c13 = {
  ready: true,
  state: () => ({
    mapId: current.id, mode: state.mode, buildingCount: state.buildingCount,
    treeIds: [...state.treeIds], treePositions: state.treePositions.map((p) => ({ ...p })),
    camera: [...state.camera],
  }),
  setMode: (mode) => { applyMode(mode); return window.c13.state(); },
  setMap: (id) => { loadMap(id); return window.c13.state(); },
};
document.body.classList.add('ready');
