import {
  THREE,
  base64ToBytes,
  readGlbJson,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1d232c });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 30);
addStudioLights(scene);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(4, 4), new THREE.MeshStandardMaterial({ color: 0x4c5666, roughness: 0.95 }));
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const infoEl = document.getElementById('info');
let gltf = null;
let mixer = null;
let actions = {};
let activeClip = 'idle';
let playing = true;
let time = 0;
let lastTick = performance.now();
let ready = false;
let rawJson = null;
let filteredBytes = null;

function inspect() {
  const anims = rawJson.animations || [];
  return {
    bytes: filteredBytes.byteLength,
    sha256: assets.filteredManifest.output.sha256,
    animationNames: anims.map((a) => a.name),
    weightChannels: anims.reduce((n, a) => n + (a.channels || []).filter((c) => c.target?.path === 'weights').length, 0),
    channelPaths: [...new Set(anims.flatMap((a) => (a.channels || []).map((c) => c.target?.path)))],
    skinJoints: rawJson.skins?.[0]?.joints?.length || 0,
    meshMorphTargets: (rawJson.meshes || []).map((m) => Math.max(0, ...(m.primitives || []).map((p) => (p.targets || []).length))),
    images: (rawJson.images || []).length,
    externalUris: [
      ...(rawJson.buffers || []).filter((b) => b.uri).map((b) => b.uri),
      ...(rawJson.images || []).filter((im) => im.uri).map((im) => im.uri),
    ],
    extensionsUsed: rawJson.extensionsUsed || [],
    topExtras: rawJson.extras || null,
    manifestRemoved: {
      animations: assets.filteredManifest.removedAnimations.map((a) => a.name),
      weightChannels: assets.filteredManifest.removedMorphWeightChannels.length,
      externalImages: assets.filteredManifest.removedExternalImages.length,
      externalBuffers: assets.filteredManifest.removedExternalBuffers.length,
      strippedExtras: assets.filteredManifest.strippedExtras,
    },
  };
}

function setClip(name) {
  if (!actions[name]) throw new Error('片段不存在: ' + name);
  activeClip = name;
  time = 0;
  for (const [n, a] of Object.entries(actions)) {
    if (n === name) {
      a.reset();
      a.setEffectiveWeight(1);
      a.play();
    } else a.stop();
  }
  mixer.setTime(0);
  mixer.update(0);
  updateUI();
  renderNow();
}
function updateUI() {
  const ins = inspect();
  infoEl.textContent =
    `片段: ${Object.keys(actions).join(', ')}  当前: ${activeClip}  播放: ${playing ? '是' : '否'}\n` +
    `点击次数: ${clickCount}  最近切换: ${switchLog.slice(-6).join(' → ')}\n` +
    `权重轨道: ${ins.weightChannels}  蒙皮关节: ${ins.skinJoints}  形态键目标: ${ins.meshMorphTargets.join(',')}\n` +
    `外部 URI: ${ins.externalUris.length}  扩展: ${ins.extensionsUsed.join(',') || '无'}\n` +
    `移除动画: ${ins.manifestRemoved.animations.join(', ') || '无'}\n` +
    `移除权重轨道: ${ins.manifestRemoved.weightChannels}  外部图片: ${ins.manifestRemoved.externalImages}  外部缓冲: ${ins.manifestRemoved.externalBuffers}\n` +
    `顶层 extras: ${JSON.stringify(ins.topExtras)}\n` +
    `导出字节: ${ins.bytes}  清单 SHA: ${ins.sha256.slice(0, 16)}…`;
}
let clickCount = 0;
const switchLog = [];
function renderNow() {
  renderer.render(scene, camera);
}
document.querySelectorAll('[data-clip]').forEach((b) =>
  b.addEventListener('click', () => {
    clickCount++;
    switchLog.push(b.dataset.clip);
    setClip(b.dataset.clip);
    document.querySelectorAll('[data-clip]').forEach((x) => x.classList.toggle('active', x.dataset.clip === activeClip));
  })
);
document.getElementById('play').addEventListener('click', () => {
  playing = true;
  updateUI();
});
document.getElementById('pause').addEventListener('click', () => {
  playing = false;
  updateUI();
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});
window.filterViewer = {
  ready: false,
  inspect,
  setClip,
  state() {
    return { clip: activeClip, time, playing, clips: Object.keys(actions), clicks: clickCount, switches: switchLog.slice() };
  },
  step(dt = 1 / 60) {
    time += dt;
    mixer.update(dt);
    renderNow();
    return this.state();
  },
  sampleJoints(clipName, steps = 30, dt = 1 / 60) {
    setClip(clipName);
    let skinned = null;
    gltf.scene.traverse((o) => {
      if (!skinned && o.isSkinnedMesh) skinned = o;
    });
    const bones = skinned.skeleton.bones;
    gltf.scene.updateMatrixWorld(true);
    const initial = bones.map((b) => b.matrixWorld.toArray());
    let finite = true,
      maxDelta = 0;
    const changed = new Set();
    for (let i = 1; i <= steps; i++) {
      mixer.setTime((i * dt) % actions[clipName].getClip().duration);
      mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      bones.forEach((b, bi) => {
        const m = b.matrixWorld.toArray();
        m.forEach((v, k) => {
          if (!Number.isFinite(v)) finite = false;
          const d = Math.abs(v - initial[bi][k]);
          if (d > maxDelta) maxDelta = d;
          if (d > 1e-4) changed.add(bi);
        });
      });
    }
    setClip('idle');
    return { clip: clipName, steps, joints: bones.length, changedJoints: changed.size, finite, maxDelta };
  },
  info() {
    return { ready, gpu: gpuInfo(renderer), state: this.state(), inspection: inspect(), manifest: assets.filteredManifest };
  },
  renderNow,
};
(async () => {
  try {
    filteredBytes = base64ToBytes(assets.filteredGlb);
    rawJson = readGlbJson(filteredBytes);
    gltf = await loadGlbBytes(filteredBytes);
    scene.add(gltf.scene);
    mixer = new THREE.AnimationMixer(gltf.scene);
    for (const clip of gltf.animations) {
      const a = mixer.clipAction(clip);
      a.loop = THREE.LoopRepeat;
      actions[clip.name] = a;
    }
    camera.position.set(0, 1.0, 3.3);
    camera.lookAt(new THREE.Vector3(0, 0.85, 0));
    camera.updateMatrixWorld(true);
    setClip('idle');
    ready = true;
    window.filterViewer.ready = true;
    document.body.classList.add('ready');
    function loop(now) {
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      if (playing) {
        time += dt;
        mixer.update(dt);
      }
      renderNow();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    infoEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
