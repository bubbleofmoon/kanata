import * as THREE from 'three';
import data from '../dist/c09/viewer-data.js';
const status = document.getElementById('stats');
const state = {
  layerEnabled: false,
  orthoVisible: false,
  visibleBuildingIds: [],
  duplicateIds: 0,
  camera: null,
};
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x202838);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 800);
camera.position.set(-38, 78, 118);
camera.lookAt(48, 12, 48);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(-60, 100, 40);
scene.add(sun);

function groundH(x, z) {
  const n = data.ground.length;
  const gx = Math.max(0, Math.min(n - 1.001, x));
  const gz = Math.max(0, Math.min(n - 1.001, z));
  const i = Math.floor(gx), j = Math.floor(gz);
  const fx = gx - i, fz = gz - j;
  const g = data.ground;
  return g[j][i] * (1 - fx) * (1 - fz) + g[j][i + 1] * fx * (1 - fz) + g[j + 1][i] * (1 - fx) * fz + g[j + 1][i + 1] * fx * fz;
}
const extent = data.extent;
const seg = 48;
const geo = new THREE.PlaneGeometry(extent, extent, seg, seg);
geo.rotateX(-Math.PI / 2);
const pos = geo.attributes.position;
for (let i = 0; i < pos.count; i++) {
  const x = pos.getX(i) + extent / 2;
  const z = pos.getZ(i) + extent / 2;
  pos.setY(i, groundH(x, z));
  pos.setX(i, x);
  pos.setZ(i, z);
}
geo.computeVertexNormals();
const groundMat = new THREE.MeshStandardMaterial({ color: 0xb9ad96, roughness: 0.95 });
scene.add(new THREE.Mesh(geo, groundMat));

// 道路（自制示意）
function ribbon(x0, z0, x1, z1, w, color) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const g = new THREE.PlaneGeometry(len, w, Math.max(2, Math.round(len / 3)), 1);
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  const nx = -(z1 - z0) / len, nz = (x1 - x0) / len;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + len / 2;
    const v = p.getZ(i);
    const x = x0 + (x1 - x0) * (u / len) + nx * v;
    const z = z0 + (z1 - z0) * (u / len) + nz * v;
    p.setXYZ(i, x, groundH(Math.max(0, Math.min(extent, x)), Math.max(0, Math.min(extent, z))) + 0.05, z);
  }
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.9 }));
  scene.add(m);
  return m;
}
ribbon(0, 47, extent, 47, 6, 0x4e5156);
ribbon(45, 0, 45, 47, 6, 0x4e5156);

// 既有楼体
const buildingsGroup = new THREE.Group();
scene.add(buildingsGroup);
const buildingMeshes = new Map();
function addBox(id, rect, h, color) {
  const [x0, z0, x1, z1] = rect;
  const base = Math.min(groundH(x0, z0), groundH(x1, z0), groundH(x0, z1), groundH(x1, z1)) - 0.2;
  const g = new THREE.BoxGeometry(x1 - x0, h + 0.2, z1 - z0);
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, roughness: 0.8 }));
  m.position.set((x0 + x1) / 2, base + (h + 0.2) / 2, (z0 + z1) / 2);
  m.userData.id = id;
  buildingsGroup.add(m);
  buildingMeshes.set(id, m);
  return m;
}
for (const b of data.buildings) addBox(b.id, b.rect, b.height, 0xd3c7b2);
// 候选新增层：B2 与正射叠加面
const layerGroup = new THREE.Group();
layerGroup.visible = false;
scene.add(layerGroup);
const roofs = { 'roof-blue': 0x4c749c, 'roof-red': 0xb06048, 'roof-light': 0x9b9992 };
for (const a of data.added) {
  const fp = a.footprint;
  const xs = fp.map((p) => p[0]), zs = fp.map((p) => p[1]);
  const rect = [Math.min(...xs), Math.min(...zs), Math.max(...xs), Math.max(...zs)];
  const color = roofs['roof-blue'] || 0x4c749c;
  const mesh = addBox(a.id, rect, a.heightAboveGround, color);
  buildingsGroup.remove(mesh);
  layerGroup.add(mesh);
}
// 正射叠加面：贴合裸地坡面
let textureLoaded = false;
const tex = new THREE.TextureLoader().load(data.orthoDataUrl, () => {
  textureLoaded = true;
});
tex.colorSpace = THREE.SRGBColorSpace;
const ogeo = new THREE.PlaneGeometry(extent, extent, 48, 48);
ogeo.rotateX(-Math.PI / 2);
const op = ogeo.attributes.position;
for (let i = 0; i < op.count; i++) {
  const x = op.getX(i) + extent / 2;
  const z = op.getZ(i) + extent / 2;
  op.setXYZ(i, x, groundH(x, z) + 0.12, z);
}
ogeo.computeVertexNormals();
const orthoMesh = new THREE.Mesh(ogeo, new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.96 }));
layerGroup.add(orthoMesh);

// 树冠排除区标记
for (const t of data.trees) {
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(t.r - 0.18, t.r, 40),
    new THREE.MeshBasicMaterial({ color: 0x5bbd63, side: THREE.DoubleSide, transparent: true, opacity: 0.85 })
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.set(t.cx, groundH(t.cx, t.cz) + 0.5, t.cz);
  layerGroup.add(ring);
}

function refresh() {
  layerGroup.visible = state.layerEnabled;
  const ids = [];
  for (const [id, mesh] of buildingMeshes) {
    const visible = mesh.parent && mesh.parent.visible !== false;
    if (visible) ids.push(id);
  }
  state.visibleBuildingIds = ids;
  state.duplicateIds = ids.length - new Set(ids).size;
  state.orthoVisible = state.layerEnabled && orthoMesh.visible;
  state.camera = camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6)));
  status.innerHTML =
    `层: ${state.layerEnabled ? '启用' : '撤销'}<br>` +
    `可见楼体: ${ids.length} [${ids.join(', ')}]<br>` +
    `重复 ID: ${state.duplicateIds}<br>` +
    `正射叠加: ${state.orthoVisible ? '开' : '关'}<br>` +
    `自制检查点最大误差: ${data.registration.maxM} m（错位区保留）`;
}
document.getElementById('toggle-layer').addEventListener('click', () => {
  state.layerEnabled = !state.layerEnabled;
  refresh();
});
refresh();
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
window.c09 = {
  ready: true,
  get textureLoaded() {
    return textureLoaded;
  },
  state: () => ({
    layerEnabled: state.layerEnabled,
    orthoVisible: state.orthoVisible,
    visibleBuildingIds: [...state.visibleBuildingIds],
    duplicateIds: state.duplicateIds,
  }),
  cameraState: () => camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6))),
  setLayer(v) {
    state.layerEnabled = !!v;
    refresh();
  },
};
document.body.classList.add('ready');
