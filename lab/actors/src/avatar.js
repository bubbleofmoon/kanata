import {
  THREE,
  base64ToBytes,
  readGlbJson,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
  makeGroundGrid,
  createMToonRig,
  makeSpringRig,
} from './common.js';
import { applyAvatarPose, setAvatarMorph, setAvatarYaw, AVATAR_CAMERAS, AVATAR_POSES, findBone } from './avatar-core.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1f242e });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(30, window.innerWidth / window.innerHeight, 0.05, 40);
addStudioLights(scene);
makeGroundGrid(scene, 4, 0x536075);
const statusEl = document.getElementById('status');
const metaEl = document.getElementById('meta');
const yawEl = document.getElementById('yaw');
const yawLabel = document.getElementById('yaw-label');

const formats = {};
let active = null;
let currentFormat = 'vrm';
let currentPose = 'relaxed';
let mtoonEnabled = false;
let springEnabled = false;
let cameraPreset = 'front';
let ready = false;

function bindGltf(gltf, rawJson, format) {
  const root = gltf.scene;
  scene.add(root);
  const mtoon = createMToonRig(root, rawJson);
  const spring = makeSpringRig(root, rawJson);
  const skinned = [];
  root.traverse((o) => {
    if (o.isSkinnedMesh) skinned.push(o);
  });
  const entry = { gltf, root, rawJson, format, mtoon, spring, skinned };
  root.visible = false;
  return entry;
}

function applyCamera(name) {
  const c = AVATAR_CAMERAS[name] || AVATAR_CAMERAS.front;
  cameraPreset = name;
  camera.position.set(...c.position);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...c.target));
  camera.updateMatrixWorld(true);
}

function setFormat(fmt) {
  if (!formats[fmt]) return false;
  if (active) active.root.visible = false;
  currentFormat = fmt;
  active = formats[fmt];
  active.root.visible = true;
  applyAvatarPose(active.root, currentPose);
  setAvatarYaw(active.root, Number(yawEl.value));
  active.mtoon.setMToon(fmt === 'vrm' && mtoonEnabled);
  active.spring.setEnabled(fmt === 'vrm' && springEnabled);
  syncUI();
  renderNow();
  return true;
}

function setPose(pose) {
  currentPose = pose;
  applyAvatarPose(active.root, pose);
  syncUI();
  renderNow();
}

function setMToon(flag) {
  mtoonEnabled = !!flag;
  const applied = active.mtoon.setMToon(currentFormat === 'vrm' && mtoonEnabled);
  statusEl.textContent = currentFormat === 'vrm'
    ? 'MToon 本地两段着色预览：' + (applied ? '已开启（4 材质）' : '已关闭（标准 PBR）')
    : '标准 GLB 不含 VRMC_materials_mtoon 扩展，MToon 开关不可用';
  syncUI();
  renderNow();
  return applied;
}

function setSpring(flag) {
  springEnabled = !!flag;
  active.spring.setEnabled(currentFormat === 'vrm' && springEnabled);
  statusEl.textContent = currentFormat === 'vrm'
    ? '弹簧骨本地近似：' + (springEnabled ? '已开启（3 根发束）' : '已关闭')
    : '标准 GLB 不含 VRMC_springBone 扩展，弹簧骨不可用';
  syncUI();
  renderNow();
  return active.spring.enabled;
}

function setYaw(deg) {
  yawEl.value = String(deg);
  yawLabel.textContent = deg + '°';
  setAvatarYaw(active.root, deg);
  renderNow();
}

function syncUI() {
  document.getElementById('fmt-vrm').classList.toggle('active', currentFormat === 'vrm');
  document.getElementById('fmt-glb').classList.toggle('active', currentFormat === 'glb');
  document.getElementById('mtoon').classList.toggle('active', mtoonEnabled && currentFormat === 'vrm');
  document.getElementById('spring').classList.toggle('active', springEnabled && currentFormat === 'vrm');
  document.querySelectorAll('[data-pose]').forEach((b) => b.classList.toggle('active', b.dataset.pose === currentPose));
  document.querySelectorAll('[data-cam]').forEach((b) => b.classList.toggle('active', b.dataset.cam === cameraPreset));
}

function renderNow() {
  if (!active) return;
  active.root.updateMatrixWorld(true);
  for (const m of active.skinned) m.skeleton?.update?.();
  renderer.render(scene, camera);
}

function info() {
  return {
    ready,
    format: currentFormat,
    pose: currentPose,
    mtoon: mtoonEnabled && currentFormat === 'vrm',
    spring: springEnabled && currentFormat === 'vrm',
    yaw: active?.root.rotation.y ?? 0,
    camera: {
      position: camera.position.toArray(),
      fov: camera.fov,
    },
    mtoonCount: active?.mtoon.mtoonCount ?? 0,
    mtoonAvailable: active?.mtoon.hasMToon ?? false,
    springAvailable: active?.spring.hasSpring ?? false,
    springJoints: active?.spring.jointCount ?? 0,
    joints: active?.skinned[0]?.skeleton.bones.length ?? 0,
    gpu: gpuInfo(renderer),
    meta: assets.avatarMeta,
  };
}

document.getElementById('fmt-vrm').addEventListener('click', () => setFormat('vrm'));
document.getElementById('fmt-glb').addEventListener('click', () => setFormat('glb'));
document.getElementById('mtoon').addEventListener('click', () => setMToon(!mtoonEnabled));
document.getElementById('spring').addEventListener('click', () => setSpring(!springEnabled));
document.querySelectorAll('[data-pose]').forEach((b) => b.addEventListener('click', () => setPose(b.dataset.pose)));
document.querySelectorAll('[data-cam]').forEach((b) => b.addEventListener('click', () => {
  applyCamera(b.dataset.cam);
  syncUI();
  renderNow();
}));
yawEl.addEventListener('input', () => setYaw(Number(yawEl.value)));
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

window.avatarViewer = {
  info,
  setFormat,
  setPose,
  setMToon,
  setSpring,
  setYaw,
  setCamera(name) {
    applyCamera(name);
    syncUI();
    renderNow();
  },
  setMorph(name, value) {
    const ok = setAvatarMorph(active.root, name, value);
    renderNow();
    return ok;
  },
  hideUI(v) {
    document.getElementById('ui').style.display = v === false ? '' : 'none';
  },
  renderNow,
};

(async () => {
  try {
    const vrmBytes = base64ToBytes(assets.avatarVrm);
    const glbBytes = base64ToBytes(assets.avatarGlb);
    const vrmJson = readGlbJson(vrmBytes);
    const glbJson = readGlbJson(glbBytes);
    const [vrmGltf, glbGltf] = await Promise.all([loadGlbBytes(vrmBytes), loadGlbBytes(glbBytes)]);
    formats.vrm = bindGltf(vrmGltf, vrmJson, 'vrm');
    formats.glb = bindGltf(glbGltf, glbJson, 'glb');
    applyCamera('front');
    setFormat('vrm');
    ready = true;
    window.avatarViewer.ready = true;
    document.body.classList.add('ready');
    metaEl.textContent =
      '关节 ' + (active.skinned[0]?.skeleton.bones.length ?? 0) +
      ' · 顶点 ' + assets.avatarMeta.meshes.reduce((s, m) => s + m.vertexCount, 0) +
      ' · VRM ' + assets.avatarMeta.vrm.bytes + ' B · GLB ' + assets.avatarMeta.glb.bytes + ' B';
    statusEl.textContent = '已载入 VRM 1.0 与标准 GLB 自制样件';
  } catch (err) {
    statusEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
