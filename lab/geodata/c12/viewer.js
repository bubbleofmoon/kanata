import * as THREE from 'three';
import { GLTFLoader } from '../../../examples/sakura/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import data from '../dist/c12/viewer-data.js';
const status = document.getElementById('stats');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171e27);
const camera = new THREE.PerspectiveCamera(45, innerWidth / innerHeight, 0.1, 2000);
// 固定机位：看向所选楼的局部包围盒中心
const sb = data.selectedBox;
const target = new THREE.Vector3((sb.min[0] + sb.max[0]) / 2, (sb.min[1] + sb.max[1]) / 2, (sb.min[2] + sb.max[2]) / 2);
camera.position.set(target.x + 28, target.y + 22, target.z + 34);
camera.lookAt(target);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.15));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(target.x + 30, target.y + 60, target.z + 20);
scene.add(sun);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(400, 400), new THREE.MeshStandardMaterial({ color: 0x2b3644, roughness: 1 }));
ground.rotation.x = -Math.PI / 2;
ground.position.y = sb.min[1] - 2;
scene.add(ground);

const loader = new GLTFLoader();
const state = {
  version: 'base',
  selectedId: data.selectedId,
  model: null,
  buildingIds: [],
  roofColor: null,
  baseRoofColors: new Map(),
  camera: camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6))),
};
const b64ToArrayBuffer = (b64) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};
const loaderParse = (buf) => new Promise((res, rej) => loader.parse(buf, '', res, rej));
function collectIds(root) {
  const ids = [];
  root.traverse((o) => {
    if (o.name && o.name.startsWith('bldg_') && o.userData && o.userData.sourceId === o.name) ids.push(o.name);
  });
  return ids;
}
function findBuilding(root, id) {
  let found = null;
  root.traverse((o) => {
    if (!found && o.name === id && o.userData?.sourceId === id && o.children && o.children.length) found = o;
  });
  return found;
}
function roofMesh(group) {
  return group?.children.find((c) => c.userData?.semanticPart === 'roof');
}
function wallMesh(group) {
  return group?.children.find((c) => c.userData?.semanticPart === 'wall');
}
function refreshStats() {
  const group = state.model ? findBuilding(state.model, state.selectedId) : null;
  const roof = roofMesh(group);
  state.roofColor = roof?.material?.color ? '#' + roof.material.color.getHexString() : null;
  const info = data.sourceMapping.find((m) => m.sourceId === state.selectedId);
  status.textContent =
    `版本: ${state.version} | 视角位置不变\n` +
    `源 ID: ${state.selectedId}\n` +
    `底高 ${info?.base ?? '—'} m / 总高 ${info?.height ?? '—'} m / 距主路 ${info?.distanceToMainRoadM ?? '—'} m\n` +
    `屋顶材质色: ${state.roofColor}（默认 #9b6a4f）\n` +
    `对象: ${state.buildingIds.length} 栋；LOD1 规则分组；真实 LOD2/表面语义未提供`;
}
async function loadVersion(version, b64) {
  if (state.model) {
    scene.remove(state.model);
    state.model.traverse((o) => {
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose?.();
    });
  }
  const gltf = await loaderParse(b64ToArrayBuffer(b64));
  state.model = gltf.scene;
  scene.add(state.model);
  const markers = state.model.getObjectByName('control-markers');
  if (markers) markers.visible = false;
  state.buildingIds = collectIds(state.model);
  if (!state.buildingIds.includes(state.selectedId)) state.selectedId = state.buildingIds[0] || null;
  state.version = version;
  refreshStats();
}
async function selectBuilding(id) {
  const group = findBuilding(state.model, id);
  if (!group) return false;
  state.selectedId = id;
  refreshStats();
  return true;
}
function editRoof() {
  const group = findBuilding(state.model, state.selectedId);
  const roof = roofMesh(group);
  if (!roof) return { ok: false };
  roof.material.color.setHex(0x3f9c6b);
  if (group) group.userData.semanticEdits = [{ part: 'roof', change: 'material-color', to: '#3f9c6b', actor: 'web-self-test' }];
  state.version = 'edited-in-memory';
  refreshStats();
  return stateApi();
}
async function reopenEdited() {
  await loadVersion('edited-reopen', data.editedGlbB64);
  // 重开后保持同一源 ID 定位
  if (!state.buildingIds.includes(data.selectedId)) throw new Error('编辑版丢失源 ID');
  state.selectedId = data.selectedId;
  refreshStats();
  return stateApi();
}
async function undo() {
  await loadVersion('undone', data.undoneGlbB64);
  if (!state.buildingIds.includes(data.selectedId)) throw new Error('撤销版丢失源 ID');
  refreshStats();
  return stateApi();
}
async function reopenBase() {
  await loadVersion('base', data.baseGlbB64);
  state.selectedId = data.selectedId;
  refreshStats();
  return stateApi();
}
const stateApi = () => ({
  version: state.version,
  selectedId: state.selectedId,
  buildingIds: [...state.buildingIds],
  roofColor: state.roofColor,
  camera: camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6))),
  coordChecks: data.coordChecks,
  edits: state.model?.getObjectByName(data.selectedId)?.userData?.semanticEdits || [],
});
const selectEl = document.getElementById('building-select');
for (const id of data.buildingIds) {
  const opt = document.createElement('option');
  opt.value = id;
  opt.textContent = id;
  selectEl.appendChild(opt);
}
selectEl.value = data.selectedId;
selectEl.addEventListener('change', () => selectBuilding(selectEl.value));
document.getElementById('edit-roof').addEventListener('click', () => editRoof());
document.getElementById('reopen-edited').addEventListener('click', async () => { await reopenEdited(); selectEl.value = state.selectedId; });
document.getElementById('undo').addEventListener('click', async () => { await undo(); selectEl.value = state.selectedId; });
document.getElementById('reopen-base').addEventListener('click', async () => { await reopenBase(); selectEl.value = state.selectedId; });
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
window.c12 = {
  ready: false,
  state: stateApi,
  select: selectBuilding,
  editRoof,
  reopenEdited,
  undo,
  reopenBase,
};
loadVersion('base', data.baseGlbB64).then(() => {
  selectEl.value = state.selectedId;
  window.c12.ready = true;
  loop();
  document.body.classList.add('ready');
}).catch((e) => {
  console.error(e);
  status.textContent = '加载失败: ' + e.message;
});
