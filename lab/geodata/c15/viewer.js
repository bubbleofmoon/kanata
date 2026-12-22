import * as THREE from 'three';
import data from '../dist/c15/viewer-data.js';
import { makeTreeGeometry, treePlacementState, lodVisibility } from './library.mjs';
const status = document.getElementById('stats');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x1a232c);
const camera = new THREE.PerspectiveCamera(55, innerWidth / innerHeight, 0.1, 400);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.1));
const sun = new THREE.DirectionalLight(0xffffff, 2.2);
sun.position.set(-10, 50, 30);
sun.castShadow = true;
sun.shadow.mapSize.set(1024, 1024);
scene.add(sun);
const groundAt = (x) => {
  const s = data.ground.samples;
  const i = Math.max(0, Math.min(s.length - 2, Math.floor(x)));
  const f = Math.max(0, Math.min(1, x - i));
  return s[i] * (1 - f) + s[i + 1] * f;
};
// 地面与路边示意
{
  const verts = [], idx = [];
  for (let x = 0; x <= data.ground.routeLen; x += 2) {
    const y = groundAt(x) - 0.02;
    verts.push(x, y, -12, x, y, 12);
    const k = Math.floor(x / 2);
    if (k > 0) { const a = (k - 1) * 2, b = a + 1, c = k * 2, d = c + 1; idx.push(a, b, c, b, d, c); }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x7d8c6a, roughness: 1 })));
  const road = new THREE.Mesh(new THREE.PlaneGeometry(data.ground.routeLen, 5), new THREE.MeshStandardMaterial({ color: 0x596068, roughness: 0.95 }));
  road.rotation.x = -Math.PI / 2;
  road.position.set(data.ground.routeLen / 2, 10.05, 0);
  scene.add(road);
}

const STYLE_PALETTES = {
  white: { wood: 0xdedad0, broadleaf: 0xe7e4dc, conifer: 0xdeddd6, blossom: 0xf0eee8, ground: 0xe6e2d8 },
  restored: { wood: 0x6b4c3a, broadleaf: 0x4f8b54, conifer: 0x3d6e4f, blossom: 0xf0a4bf, ground: 0x7d8c6a },
  free: { wood: 0x74513e, broadleaf: 0x5a9d63, conifer: 0x467a57, blossom: 0xf5b3c7, ground: 0x879676 },
};
function buildBuffers(part) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(part.positions, 3));
  geo.setIndex(part.indices);
  geo.computeVertexNormals();
  return geo;
}
const materials = { wood: new THREE.MeshStandardMaterial({ color: 0x6b4c3a, roughness: 0.9 }), broadleaf: new THREE.MeshStandardMaterial({ color: 0x4f8b54, roughness: 0.9, side: THREE.DoubleSide }), conifer: new THREE.MeshStandardMaterial({ color: 0x3d6e4f, roughness: 0.9, side: THREE.DoubleSide }), blossom: new THREE.MeshStandardMaterial({ color: 0xf0a4bf, roughness: 0.9, side: THREE.DoubleSide }), ground: new THREE.MeshStandardMaterial({ color: 0x7d8c6a, roughness: 1 }) };
const trees = new Map();
const treeRoot = new THREE.Group();
scene.add(treeRoot);
for (const p of data.placements) {
  if (!p.template) continue;
  const group = new THREE.Group();
  group.name = p.id;
  group.position.set(p.x, p.y, p.z);
  const lods = {};
  for (const lod of ['near', 'far']) {
    const g = makeTreeGeometry({ template: p.template, age: p.age, seed: p.seed, lod });
    const lg = new THREE.Group();
    lg.name = 'lod-' + lod;
    const wood = new THREE.Mesh(buildBuffers(g.parts.wood), materials.wood);
    wood.castShadow = true; wood.receiveShadow = true;
    const foliageMat = p.template === 'conifer' ? materials.conifer : materials.broadleaf;
    const foliage = new THREE.Mesh(buildBuffers(g.parts.foliage), foliageMat);
    foliage.castShadow = true; foliage.receiveShadow = true;
    lg.add(wood, foliage);
    let blossoms = null;
    if (g.parts.blossoms.indices.length) {
      blossoms = new THREE.Mesh(buildBuffers(g.parts.blossoms), materials.blossom);
      blossoms.castShadow = true;
      blossoms.visible = false;
      lg.add(blossoms);
    }
    lods[lod] = { group: lg, blossoms };
    group.add(lg);
  }
  treeRoot.add(group);
  trees.set(p.id, { placement: p, group, lods });
}
// 落瓣：仅开花株在花期显示
const petalPositions = [];
for (const p of data.placements) if (p.id === 'tree-6') {
  for (let i = 0; i < 24; i++) petalPositions.push(p.x + (i % 6 - 2.5) * 0.55, p.y + 2 + (i % 5) * 0.5, p.z + ((i * 7) % 5 - 2) * 0.45);
}
const petalGeo = new THREE.BufferGeometry();
petalGeo.setAttribute('position', new THREE.Float32BufferAttribute(petalPositions, 3));
const petals = new THREE.Points(petalGeo, new THREE.PointsMaterial({ color: 0xf4b0c8, size: 0.22, transparent: true, opacity: 0.9 }));
petals.visible = false;
scene.add(petals);

const state = { season: 'summer', style: 'restored', x: 6, yaw: 0, viewName: '近看' };
function applyStyle() {
  const pal = STYLE_PALETTES[state.style];
  materials.wood.color.setHex(pal.wood);
  materials.broadleaf.color.setHex(pal.broadleaf);
  materials.conifer.color.setHex(pal.conifer);
  materials.blossom.color.setHex(pal.blossom);
}
function update() {
  const placementState = treePlacementState(data.placements, { season: state.season, style: state.style, cameraX: state.x });
  for (const s of placementState) {
    const t = trees.get(s.id);
    if (!t) continue;
    const lod = s.lod;
    for (const l of ['near', 'far']) t.lods[l].group.visible = l === lod;
    const showBloom = s.blossomVisible;
    for (const l of ['near', 'far']) if (t.lods[l].blossoms) {
      t.lods[l].blossoms.visible = showBloom && l === lod;
      t.lods[l].blossoms.castShadow = s.blossomCastShadow && l === lod;
    }
  }
  petals.visible = data.placements.some((p) => p.id === 'tree-6' && treePlacementState([p], { season: state.season, cameraX: state.x })[0].petalsActive);
  const bloom = treePlacementState(data.placements, { season: state.season, cameraX: state.x }).filter((s) => s.bloom).map((s) => s.id);
  const positions = data.placements.map((p) => ({ id: p.id, x: p.x, y: p.y, z: p.z }));
  const lodRows = lodVisibility(data.placements, state.x, 34);
  camera.position.set(state.x, groundAt(state.x) + 1.65, 1.8);
  const bearing = state.yaw + .42;
  camera.lookAt(state.x + Math.cos(bearing) * 5, groundAt(state.x) + 2.02, 1.8 + Math.sin(bearing) * 5);
  const rows = treePlacementState(data.placements, { season: state.season, cameraX: state.x });
  const lodVisibleCounts = lodRows.filter((r) => r.visibleCount > 0).map((r) => r.visibleCount);
  status.textContent =
    `季节: ${state.season === 'spring' ? '春' : '夏'} | 画风: ${state.style} | 位置 x=${state.x} yaw=${state.yaw.toFixed(2)}\n` +
    `开花株: ${bloom.join(', ') || '无'}（落瓣与投影同步: ${rows.every((s) => s.blossomVisible === s.petalsActive && s.petalsActive === s.blossomCastShadow)}）\n` +
    `每株可见 LOD 数: ${[...new Set(lodVisibleCounts)].join(', ') || '无'}；未知/对照留空: ${rows.filter((s) => s.blank).map((s) => s.id).join(', ') || '无'}\n` +
    `模板: 阔叶/针叶 × 幼/成 × 近/远；同形复用/多形包体见 Node 结果\n` +
    `draw calls（本机浏览器）: ${renderer.info.render.calls}；帧间隔/显存未由 Node 测量`;
  state.lodVisibleCounts = lodVisibleCounts;
  state.bloom = bloom;
  state.positions = positions;
  state.blossomSync = rows.every((s) => s.blossomVisible === s.petalsActive && s.petalsActive === s.blossomCastShadow);
  state.petalsActive = petals.visible;
}
function setSeason(season) { state.season = season; update(); return window.c15.state(); }
function setStyle(style) { state.style = style; applyStyle(); update(); return window.c15.state(); }
function moveTo(x) { state.x = Math.max(0, Math.min(data.ground.routeLen, x)); state.yaw = 0; update(); return window.c15.state(); }
function lookBack() { state.yaw = Math.PI; update(); return window.c15.state(); }
function setView(i) {
  const v = data.routeViews[i];
  state.x = v.x; state.yaw = v.yaw; state.viewName = v.name; update();
  return window.c15.state();
}
for (const b of document.querySelectorAll('button[data-season]')) b.addEventListener('click', () => setSeason(b.dataset.season));
for (const b of document.querySelectorAll('button[data-style]')) b.addEventListener('click', () => setStyle(b.dataset.style));
for (const b of document.querySelectorAll('button[data-view]')) b.addEventListener('click', () => setView(Number(b.dataset.view)));
applyStyle();
update();
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
window.c15 = {
  ready: true,
  state: () => ({
    season: state.season, style: state.style, position: state.x, yaw: state.yaw,
    bloomIds: [...state.bloom], positions: state.positions,
    lodVisibleCounts: [...state.lodVisibleCounts], blossomSync: state.blossomSync,
    petalsActive: state.petalsActive,
    drawCalls: renderer.info.render.calls,
    forward: camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize().toArray(),
  }),
  setSeason, setStyle, moveTo, lookBack, setView,
};
document.body.classList.add('ready');
