import {
  THREE,
  base64ToBytes,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import {
  MMD_ASSUMPTIONS,
  LOCAL_SHOTS,
  LOCAL_TOON,
  MMD_OPERATION_CHECKLIST,
  scaleConversionTable,
  makeShotRecord,
} from './mmd-core.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1b2028 });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(32, window.innerWidth / window.innerHeight, 0.05, 40);
addStudioLights(scene);
const infoEl = document.getElementById('info');
const shotEl = document.getElementById('shot-json');
const timeLabel = document.getElementById('time-label');
const timeRange = document.getElementById('time-range');

let avatarGltf = null;
let rulerGltf = null;
let mixer = null;
let idleAction = null;
let currentTime = 0.5;
let playing = false;
let clipName = 'Idle';
let shotName = 'full';
let toonEnabled = false;
let ready = false;
let toonMats = [];
let origMats = [];
let gradientMap = null;

function applyCamera(name) {
  const def = LOCAL_SHOTS[name] || LOCAL_SHOTS.full;
  shotName = name;
  camera.position.set(...def.position);
  camera.fov = def.fov;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...def.target));
  camera.updateMatrixWorld(true);
  document.getElementById('cam-full').classList.toggle('active', name === 'full');
  document.getElementById('cam-close').classList.toggle('active', name === 'close');
}

function buildToonMaterials() {
  const data = new Uint8Array([40, 40, 40, 255, 150, 150, 150, 255, 255, 255, 255, 255]);
  gradientMap = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradientMap.minFilter = THREE.NearestFilter;
  gradientMap.magFilter = THREE.NearestFilter;
  gradientMap.needsUpdate = true;
  origMats = [];
  toonMats = [];
  avatarGltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    const old = o.material;
    origMats.push({ mesh: o, material: old });
    const tm = new THREE.MeshToonMaterial({
      color: old.color ? old.color.clone() : new THREE.Color(0xffffff),
      map: old.map || null,
      gradientMap,
      vertexColors: !!old.vertexColors,
      side: old.side,
    });
    toonMats.push(tm);
  });
  toonEnabled = false;
}
function setToon(flag) {
  if (!avatarGltf) return false;
  toonEnabled = !!flag;
  origMats.forEach((e, i) => {
    e.mesh.material = toonEnabled ? toonMats[i] : e.material;
  });
  document.getElementById('toon').classList.toggle('active', toonEnabled);
  renderNow();
  return toonEnabled;
}

function setTime(t) {
  currentTime = Math.max(0, Math.min(2, Number(t)));
  timeLabel.textContent = currentTime.toFixed(2);
  timeRange.value = String(currentTime);
  if (mixer && idleAction) {
    idleAction.reset();
    idleAction.setEffectiveWeight(1);
    idleAction.play();
    mixer.setTime(currentTime);
    mixer.update(0);
    avatarGltf.scene.updateMatrixWorld(true);
  }
  renderNow();
}

function renderNow() {
  renderer.render(scene, camera);
  const conversions = scaleConversionTable({
    ruler: assets.rulerMeta.dimensionsMeters.ruler,
    referencePost: assets.rulerMeta.dimensionsMeters.referencePost,
    stepHeight: assets.rulerMeta.dimensionsMeters.stepHeight,
    cube: assets.rulerMeta.dimensionsMeters.cube,
    avatarHeight: assets.avatarMeta.heightMeters,
  });
  infoEl.textContent =
    `机位: ${shotName}  动作: ${clipName} @ ${currentTime.toFixed(2)}s  三渲二近似: ${toonEnabled ? '开' : '关'}\n` +
    `相机 pos=${LOCAL_SHOTS[shotName].position.join(',')} target=${LOCAL_SHOTS[shotName].target.join(',')} fov=${LOCAL_SHOTS[shotName].fov}\n` +
    `舞台尺寸: 尺 ${assets.rulerMeta.dimensionsMeters.ruler}m / 柱 ${assets.rulerMeta.dimensionsMeters.referencePost}m / 台阶 ${assets.rulerMeta.dimensionsMeters.stepHeight}m / 方块 ${assets.rulerMeta.dimensionsMeters.cube}m\n` +
    `角色高度: ${assets.avatarMeta.heightMeters}m  接地点 y=0  GLB 朝向 +Z\n` +
    `在线假设: 初始 ${MMD_ASSUMPTIONS.onlineInitialScale}×，1 单位≈${MMD_ASSUMPTIONS.mmdUnitMeters}m（未实测）\n` +
    `1m 尺在在线假设下: ${conversions.rows[0].onlineAssumedMeters}m，校正比例 ${conversions.rows[0].correctedImportScale}×\n` +
    `三渲二参数: ${JSON.stringify(LOCAL_TOON)}\n` +
    `在线预演: 未访问（无授权 PMX/VMD 输入）  操作清单 ${MMD_OPERATION_CHECKLIST.length} 步`;
}

function currentShotRecord() {
  return makeShotRecord(shotName, LOCAL_SHOTS[shotName], currentTime, clipName, { ...LOCAL_TOON, enabled: toonEnabled });
}

document.getElementById('cam-full').addEventListener('click', () => {
  applyCamera('full');
  renderNow();
});
document.getElementById('cam-close').addEventListener('click', () => {
  applyCamera('close');
  renderNow();
});
document.getElementById('toon').addEventListener('click', () => setToon(!toonEnabled));
timeRange.addEventListener('input', () => setTime(Number(timeRange.value)));
document.getElementById('save-shot').addEventListener('click', () => {
  const rec = currentShotRecord();
  shotEl.value = JSON.stringify(rec);
  try {
    localStorage.setItem('kanata.mmd.shot.v1', shotEl.value);
  } catch {}
  infoEl.textContent += '\n已保存机位记录。';
});
document.getElementById('restore-shot').addEventListener('click', () => {
  let raw = shotEl.value.trim();
  if (!raw) {
    try {
      raw = localStorage.getItem('kanata.mmd.shot.v1') || '';
      shotEl.value = raw;
    } catch {}
  }
  if (!raw) {
    infoEl.textContent += '\n没有可恢复的机位记录。';
    return;
  }
  const rec = JSON.parse(raw);
  const cam = rec.camera;
  camera.position.set(...cam.position);
  camera.fov = cam.fov;
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...cam.target));
  camera.updateMatrixWorld(true);
  shotName = rec.name;
  setTime(rec.time);
  setToon(!!rec.toon?.enabled);
});
document.getElementById('hide-ui').addEventListener('click', () => {
  const ui = document.getElementById('ui');
  ui.style.display = ui.style.display === 'none' ? '' : 'none';
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

window.mmdViewer = {
  ready: false,
  setCamera(name) {
    applyCamera(name);
    renderNow();
  },
  setTime,
  setToon,
  currentShotRecord,
  applyShotRecord(rec) {
    shotEl.value = JSON.stringify(rec);
    const cam = rec.camera;
    camera.position.set(...cam.position);
    camera.fov = cam.fov;
    camera.updateProjectionMatrix();
    camera.lookAt(new THREE.Vector3(...cam.target));
    camera.updateMatrixWorld(true);
    shotName = rec.name;
    setTime(rec.time);
    setToon(!!rec.toon?.enabled);
    return currentShotRecord();
  },
  hideUI(v) {
    document.getElementById('ui').style.display = v === false ? '' : 'none';
  },
  renderNow,
  info() {
    return {
      ready,
      shotName,
      time: currentTime,
      toon: toonEnabled,
      camera: camera.position.toArray(),
      gpu: gpuInfo(renderer),
      rulerMeta: assets.rulerMeta,
      avatarMeta: { heightMeters: assets.avatarMeta.heightMeters, bytes: assets.avatarMeta.glb.bytes },
      assumptions: MMD_ASSUMPTIONS,
      checklist: MMD_OPERATION_CHECKLIST,
      onlineToolVisited: false,
    };
  },
};

(async () => {
  try {
    const [r, a] = await Promise.all([
      loadGlbBytes(base64ToBytes(assets.rulerGlb)),
      loadGlbBytes(base64ToBytes(assets.avatarGlb)),
    ]);
    rulerGltf = r;
    avatarGltf = a;
    scene.add(r.scene, a.scene);
    mixer = new THREE.AnimationMixer(a.scene);
    const idle = a.animations.find((c) => c.name === 'Idle') || a.animations[0];
    clipName = idle.name;
    idleAction = mixer.clipAction(idle);
    buildToonMaterials();
    applyCamera('full');
    setTime(0.5);
    ready = true;
    window.mmdViewer.ready = true;
    document.body.classList.add('ready');
  } catch (err) {
    infoEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
