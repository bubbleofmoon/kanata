import {
  THREE,
  base64ToBytes,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import { FlowerHandoff, HANDOFF } from './flower-core.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1d222a });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 40);
addStudioLights(scene);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(4.4, 4.4),
  new THREE.MeshStandardMaterial({ color: 0x4b5565, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const stateEl = document.getElementById('state');
const rangeEl = document.getElementById('time-range');
const timeLabel = document.getElementById('time-label');

const CAMS = {
  side: { position: [3.1, 1.22, 0], target: [0, 1.05, 0], fov: 34 },
  front: { position: [2.2, 1.5, 2.4], target: [0, 1.05, 0], fov: 34 },
};
let camName = 'side';
let handoff = null;
let ready = false;
let playing = false;
let lastTick = performance.now();

function applyCamera(name) {
  const c = CAMS[name] || CAMS.side;
  camName = name;
  camera.position.set(...c.position);
  camera.fov = c.fov;
  camera.updateProjectionMatrix();
  camera.lookAt(new THREE.Vector3(...c.target));
  camera.updateMatrixWorld(true);
  document.getElementById('cam-side').classList.toggle('active', name === 'side');
  document.getElementById('cam-front').classList.toggle('active', name === 'front');
}

function refreshUI() {
  if (!handoff) return;
  const s = handoff.snapshot();
  timeLabel.textContent = s.time.toFixed(2);
  rangeEl.value = String(s.time);
  stateEl.textContent =
    `时间: ${s.time.toFixed(3)} / ${HANDOFF.duration}\n` +
    `持有者: ${s.owner}   已确认: ${s.confirmed}   状态: ${s.status}\n` +
    `事件数: ${s.events.length}\n` +
    `递花手→花束: ${s.giverHandToBouquet.toFixed(4)} m\n` +
    `接花手→花束: ${s.receiverHandToBouquet.toFixed(4)} m\n` +
    `双手间距: ${s.handsDistance.toFixed(4)} m\n` +
    `握点误差: 递 ${s.reachError.giver.toFixed(4)} / 接 ${s.reachError.receiver.toFixed(4)}\n` +
    `事件: ${JSON.stringify(s.events)}`;
}

function renderNow() {
  if (handoff) handoff.evaluate(handoff.time);
  renderer.render(scene, camera);
  refreshUI();
}

function play() {
  handoff.play();
  playing = true;
  renderNow();
}
function pause() {
  playing = false;
  renderNow();
}
function reset() {
  playing = false;
  handoff.resetTrial();
  renderNow();
}
function replay() {
  handoff.replay();
  playing = true;
  renderNow();
}
function cancel() {
  playing = false;
  handoff.cancelBeforeHandoff();
  renderNow();
}
function interrupt() {
  playing = false;
  handoff.interrupt();
  renderNow();
}
function fallback() {
  playing = false;
  handoff.failAndFallbackText();
  renderNow();
}
document.getElementById('play').addEventListener('click', play);
document.getElementById('pause').addEventListener('click', pause);
document.getElementById('reset').addEventListener('click', reset);
document.getElementById('replay').addEventListener('click', replay);
document.getElementById('cancel').addEventListener('click', cancel);
document.getElementById('interrupt').addEventListener('click', interrupt);
document.getElementById('fallback').addEventListener('click', fallback);
document.getElementById('cam-side').addEventListener('click', () => {
  applyCamera('side');
  renderNow();
});
document.getElementById('cam-front').addEventListener('click', () => {
  applyCamera('front');
  renderNow();
});
rangeEl.addEventListener('input', () => {
  playing = false;
  handoff.seek(Number(rangeEl.value));
  renderNow();
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

window.flowerViewer = {
  ready: false,
  play,
  pause,
  reset,
  replay,
  cancel,
  interrupt,
  fallback,
  setCamera: applyCamera,
  seek(t) {
    playing = false;
    handoff.seek(t);
    renderNow();
    return handoff.snapshot();
  },
  step(dt) {
    if (!playing) playing = true;
    const s = handoff.update(dt);
    renderNow();
    return s;
  },
  state() {
    return handoff ? handoff.snapshot() : null;
  },
  info() {
    return {
      ready,
      camera: camName,
      gpu: gpuInfo(renderer),
      bouquetInstances: (() => {
        let n = 0;
        scene.traverse((o) => {
          if (o.name === 'Bouquet') n++;
        });
        return n;
      })(),
    };
  },
  renderNow,
};

(async () => {
  try {
    const bytes = base64ToBytes(assets.avatarGlb);
    const [g, r] = await Promise.all([loadGlbBytes(bytes.slice()), loadGlbBytes(bytes.slice())]);
    scene.add(g.scene, r.scene);
    handoff = new FlowerHandoff(scene, g.scene, r.scene, { recipient: 'bench' });
    applyCamera('side');
    reset();
    ready = true;
    window.flowerViewer.ready = true;
    document.body.classList.add('ready');
    function loop(now) {
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      lastTick = now;
      if (playing && handoff.playing) {
        handoff.update(dt);
        renderNow();
        if (!handoff.playing) playing = false;
      }
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    stateEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
