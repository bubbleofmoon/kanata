import {
  THREE,
  base64ToBytes,
  readGlbJson,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
  makeGroundGrid,
} from './common.js';
import { assets } from './assets.generated.js';
import {
  inspectGlbBytes,
  validateShowcaseGltf,
  sampleClipOnGltf,
  parseShowcaseState,
} from './showcase-core.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1f242d });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.05, 60);
addStudioLights(scene);
makeGroundGrid(scene, 4, 0x566274);
const statusEl = document.getElementById('status');
const errorEl = document.getElementById('error');
const metaEl = document.getElementById('meta');
const timeLabel = document.getElementById('time-label');
const rangeEl = document.getElementById('time-range');
const stateEl = document.getElementById('state-json');
const clipButtons = {
  Idle: document.getElementById('clip-idle'),
  Wave: document.getElementById('clip-wave'),
};

const DEFAULT_CAMERAS = {
  full: { position: [0, 1.28, 4.15], target: [0, 0.64, 0], fov: 32 },
  close: { position: [0.62, 1.2, 1.72], target: [0, 1.02, 0], fov: 30 },
};

let current = null;
let activeClip = 'Idle';
let currentTime = 0;
let paused = true;
let lastTick = performance.now();
let startupMs = null;
let cameraState = { ...DEFAULT_CAMERAS.full, preset: 'full' };
let frameCounter = 0;
let renderCount = 0;

function showError(message) {
  errorEl.textContent = message;
  errorEl.classList.add('show');
}
function clearError() {
  errorEl.textContent = '';
  errorEl.classList.remove('show');
}
function setStatus(text) {
  statusEl.textContent = text;
}

function disposeCurrent() {
  if (!current) return;
  scene.remove(current.root);
  current.mixer?.stopAllAction();
  current.root.traverse((o) => {
    if (o.geometry) o.geometry.dispose?.();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((m) => {
      m.map?.dispose?.();
      m.dispose?.();
    });
  });
  current = null;
}

async function loadBytes(bytes, sourceName) {
  const rawJson = inspectGlbBytes(bytes);
  let gltf;
  try {
    gltf = await loadGlbBytes(bytes);
  } catch (err) {
    throw new Error('GLB 解析失败：' + (err.message || err));
  }
  const { skinned, joints, clips } = validateShowcaseGltf(gltf);
  // 通过检查后再替换当前模型，失败时不破坏已有样件
  disposeCurrent();
  scene.add(gltf.scene);
  const mixer = new THREE.AnimationMixer(gltf.scene);
  const actions = {};
  gltf.animations.forEach((clip) => {
    const action = mixer.clipAction(clip);
    action.loop = THREE.LoopRepeat;
    action.clampWhenFinished = true;
    actions[clip.name] = action;
  });
  const duration = gltf.animations.find((a) => a.name === 'Idle').duration;
  current = { root: gltf.scene, gltf, mixer, actions, clips, joints, duration, rawJson, sourceName, skinned, gltfBytes: bytes.byteLength };
  rangeEl.max = String(Math.max(...gltf.animations.map((a) => a.duration)));
  activeClip = 'Idle';
  currentTime = 0;
  paused = true;
  evaluateAt('Idle', 0);
  updateMeta();
  clearError();
  setStatus('已加载：' + sourceName + '（' + joints + ' 关节，片段 ' + clips.join(' / ') + '）');
  if (startupMs === null) startupMs = performance.now();
}

function updateMeta() {
  if (!current) return;
  const desc = {
    source: current.sourceName,
    bytes: current.gltfBytes,
    joints: current.joints,
    clips: current.clips,
    gpu: gpuInfo(renderer),
  };
  metaEl.textContent = '关节 ' + desc.joints + ' · 片段 ' + desc.clips.join(' / ') + ' · ' + desc.bytes.toLocaleString() + ' 字节 · ' + desc.gpu.renderer;
}

function evaluateAt(clipName, time) {
  if (!current || !current.actions[clipName]) return;
  for (const [name, action] of Object.entries(current.actions)) {
    if (name === clipName) {
      action.reset();
      action.setEffectiveWeight(1);
      action.play();
    } else action.stop();
  }
  activeClip = clipName;
  currentTime = Math.max(0, Math.min(current.actions[clipName].getClip().duration, time));
  current.mixer.setTime(currentTime);
  current.mixer.update(0);
  current.root.updateMatrixWorld(true);
  syncButtons();
}

function advance(dt) {
  if (!current || paused) return;
  const clip = current.actions[activeClip].getClip();
  currentTime += dt;
  if (currentTime >= clip.duration) {
    for (const action of Object.values(current.actions)) action.stop();
    // 循环时重置动作，避免回跳累积
    const action = current.actions[activeClip];
    action.reset().play();
    currentTime = currentTime % clip.duration;
    current.mixer.setTime(currentTime);
  } else {
    current.mixer.update(dt);
  }
  current.root.updateMatrixWorld(true);
}

function syncButtons() {
  for (const [name, btn] of Object.entries(clipButtons)) btn.classList.toggle('active', name === activeClip);
  timeLabel.textContent = currentTime.toFixed(3);
  rangeEl.value = String(currentTime);
  document.getElementById('play').classList.toggle('active', !paused);
  document.getElementById('pause').classList.toggle('active', paused);
}

function applyCamera(cam) {
  cameraState = { ...cam, preset: cam.preset || 'custom' };
  camera.position.set(...cameraState.position);
  camera.fov = cameraState.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...cameraState.target));
  camera.updateMatrixWorld(true);
}

function getState() {
  return {
    clip: activeClip,
    time: Number(currentTime.toFixed(6)),
    paused,
    camera: {
      position: [...cameraState.position],
      target: [...cameraState.target],
      fov: cameraState.fov,
      preset: cameraState.preset,
    },
    joints: current?.joints ?? null,
    clips: current?.clips ?? [],
  };
}

function applyState(state, { evaluate = true } = {}) {
  if (!state) return false;
  if (state.camera) applyCamera(state.camera);
  if (state.clip && current?.actions[state.clip]) {
    paused = !!state.paused;
    if (evaluate) evaluateAt(state.clip, state.time ?? 0);
    else currentTime = state.time ?? 0;
  }
  syncButtons();
  return true;
}

function saveState() {
  const raw = JSON.stringify(getState());
  stateEl.value = raw;
  try {
    localStorage.setItem('kanata.showcase.state.v1', raw);
  } catch (e) {}
  return raw;
}

function restoreState() {
  let raw = stateEl.value.trim();
  if (!raw) {
    try {
      raw = localStorage.getItem('kanata.showcase.state.v1') || '';
      stateEl.value = raw;
    } catch (e) {}
  }
  return applyState(parseShowcaseState(raw));
}

function setClip(name) {
  if (!current?.actions[name]) throw new Error('片段不存在：' + name);
  paused = true;
  evaluateAt(name, 0);
  renderNow();
}

function step(dt) {
  if (!current) return getState();
  if (paused) {
    // 暂停时按固定步长推进到指定时刻，便于逐帧核对
    const clip = current.actions[activeClip].getClip();
    currentTime = Math.max(0, Math.min(clip.duration, currentTime + dt));
    evaluateAt(activeClip, currentTime);
  } else {
    advance(dt);
  }
  renderNow();
  return getState();
}

function renderNow() {
  renderer.render(scene, camera);
  renderCount++;
}

function sampleClip(clipName, steps = 60, dt = 1 / 60) {
  if (!current?.actions[clipName]) throw new Error('片段不存在：' + clipName);
  paused = true;
  const result = sampleClipOnGltf(current.gltf, clipName, steps, dt);
  evaluateAt(activeClip, currentTime);
  renderNow();
  return result;
}

async function importBytes(bytes, name = 'import.glb') {
  try {
    await loadBytes(bytes, name);
    renderNow();
    return { ok: true, state: getState() };
  } catch (err) {
    showError(err.message || String(err));
    setStatus('导入失败：' + (err.message || err));
    return { ok: false, error: err.message || String(err) };
  }
}

async function importDataUrl(dataUrl, name) {
  const res = await fetch(dataUrl);
  return importBytes(new Uint8Array(await res.arrayBuffer()), name);
}

document.getElementById('clip-idle').addEventListener('click', () => setClip('Idle'));
document.getElementById('clip-wave').addEventListener('click', () => setClip('Wave'));
document.getElementById('play').addEventListener('click', () => {
  paused = false;
  syncButtons();
});
document.getElementById('pause').addEventListener('click', () => {
  paused = true;
  syncButtons();
});
rangeEl.addEventListener('input', () => {
  paused = true;
  evaluateAt(activeClip, Number(rangeEl.value));
  renderNow();
});
document.getElementById('cam-full').addEventListener('click', () => {
  applyCamera({ ...DEFAULT_CAMERAS.full, preset: 'full' });
  renderNow();
});
document.getElementById('cam-close').addEventListener('click', () => {
  applyCamera({ ...DEFAULT_CAMERAS.close, preset: 'close' });
  renderNow();
});
document.getElementById('save-state').addEventListener('click', () => {
  saveState();
  setStatus('已保存机位、片段与时间；关闭后可在同一位置恢复并复拍。');
});
document.getElementById('restore-state').addEventListener('click', () => {
  try {
    restoreState();
    renderNow();
    clearError();
    setStatus('已恢复保存的机位、片段与时间。');
  } catch (err) {
    showError('恢复机位失败：' + err.message);
  }
});
document.getElementById('hide-ui').addEventListener('click', () => document.body.classList.toggle('clean'));
document.getElementById('file-input').addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  if (!file) return;
  const buf = await file.arrayBuffer();
  await importBytes(new Uint8Array(buf), file.name);
});

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

function animate(now) {
  const dt = Math.min(0.05, (now - lastTick) / 1000);
  lastTick = now;
  if (!paused && current) advance(dt);
  syncButtons();
  renderNow();
  frameCounter++;
  requestAnimationFrame(animate);
}

window.showcase = {
  ready: false,
  renderNow,
  getState,
  applyState,
  saveState,
  restoreState,
  setClip,
  setTime(t) {
    paused = true;
    evaluateAt(activeClip, t);
    renderNow();
  },
  setPaused(v) {
    paused = !!v;
    syncButtons();
  },
  step,
  sampleClip,
  setCameraPreset(name) {
    if (!DEFAULT_CAMERAS[name]) throw new Error('未知机位：' + name);
    applyCamera({ ...DEFAULT_CAMERAS[name], preset: name });
    renderNow();
  },
  importBytes,
  importDataUrl,
  hideUI(v) {
    document.body.classList.toggle('clean', v !== false);
  },
  errorText() {
    return errorEl.textContent;
  },
  info() {
    return {
      gpu: gpuInfo(renderer),
      source: current?.sourceName || null,
      bytes: current?.gltfBytes || 0,
      joints: current?.joints || 0,
      clips: current?.clips || [],
      cameras: DEFAULT_CAMERAS,
      renderCount,
      frames: frameCounter,
      startupMs,
      offlineEmbedded: true,
    };
  },
};

applyCamera({ ...DEFAULT_CAMERAS.full, preset: 'full' });
(async () => {
  try {
    const bytes = base64ToBytes(assets.stageGlb);
    await loadBytes(bytes, 'showcase-stage.glb（自制 9 关节样例）');
    renderNow();
    window.showcase.ready = true;
    document.body.classList.add('ready');
  } catch (err) {
    showError('内置样件加载失败：' + err.message);
    setStatus('内置样件加载失败');
  }
  requestAnimationFrame((now) => {
    lastTick = now;
    animate(now);
  });
})();
