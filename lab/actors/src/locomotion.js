import {
  THREE,
  base64ToBytes,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import {
  LocomotionController,
  FLAT_TERRAIN,
  makeSlopeTerrain,
  soleWorldPoint,
  summarizeFootFrames,
  inspectWalkClipNoRootMotion,
  NOMINAL_WALK_SPEED,
} from './locomotion-core.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1d222a });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(38, window.innerWidth / window.innerHeight, 0.05, 60);
addStudioLights(scene);
const metricsEl = document.getElementById('metrics');

function makeGround(terrain, xHalf = 4, zMin = -6, zMax = 6) {
  const geom = new THREE.BufferGeometry();
  const vertices = [];
  const colors = [];
  const steps = 24;
  for (let i = 0; i <= steps; i++) {
    const z = zMin + ((zMax - zMin) * i) / steps;
    const h = terrain.height(0, z);
    vertices.push(-xHalf, h, z, xHalf, h, z);
    const stripe = i % 2 === 0 ? 0.3 : 0.27;
    colors.push(stripe, stripe + 0.03, stripe + 0.08, stripe, stripe + 0.03, stripe + 0.08);
  }
  const indices = [];
  for (let i = 0; i < steps; i++) {
    const a = i * 2,
      b = i * 2 + 1,
      c = i * 2 + 2,
      d = i * 2 + 3;
    indices.push(a, b, d, a, d, c);
  }
  geom.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  geom.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geom.setIndex(indices);
  geom.computeVertexNormals();
  return new THREE.Mesh(geom, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, side: THREE.DoubleSide }));
}
const flatMesh = makeGround(FLAT_TERRAIN);
const slopeMesh = makeGround(makeSlopeTerrain(8));
slopeMesh.visible = false;
scene.add(flatMesh, slopeMesh);
const grid = new THREE.GridHelper(8, 16, 0x4f5c70, 0x343d4c);
grid.position.y = 0.005;
scene.add(grid);

let gltf = null;
let controller = null;
let terrainName = 'flat';
let syncPhase = false;
let moveSpeed = NOMINAL_WALK_SPEED;
let lastInput = null;
let latestFrames = [];
let ready = false;
let walkClipInfo = null;

function activeTerrain() {
  return terrainName === 'slope' ? makeSlopeTerrain(8) : FLAT_TERRAIN;
}

function rebuildController(keep = false) {
  const pos = keep && controller ? [controller.position.x, controller.position.z] : [0, -1.5];
  const yaw = keep && controller ? controller.yaw : 0;
  if (controller) controller.dispose();
  const terrain = activeTerrain();
  controller = new LocomotionController(gltf.scene, gltf, {
    terrain,
    moveSpeed,
    syncPhaseToSpeed: syncPhase,
  });
  controller.reset(pos, yaw);
  flatMesh.visible = terrainName === 'flat';
  slopeMesh.visible = terrainName === 'slope';
  grid.visible = terrainName === 'flat';
  latestFrames = [];
}

function cameraFollow() {
  if (!controller) return;
  const p = controller.position;
  camera.position.set(p.x + 3.2, p.y + 2.0, p.z + 3.8);
  camera.lookAt(p.x, p.y + 0.75, p.z);
  camera.updateMatrixWorld(true);
}

function recordFrame() {
  const snap = controller.snapshot();
  const left = soleWorldPoint(gltf.scene, 'left');
  const right = soleWorldPoint(gltf.scene, 'right');
  const terrain = activeTerrain();
  const frame = {
    time: snap.time,
    left: { x: left.x, y: left.y, z: left.z },
    right: { x: right.x, y: right.y, z: right.z },
    moving: snap.displacement > 0,
    walkPhase: snap.walkPhase,
    walkWeight: snap.walkWeight,
  };
  latestFrames.push(frame);
  if (latestFrames.length > 60 * 12) latestFrames.shift();
  return { snap, terrain, nearLeft: left.y - terrain.height(left.x, left.z), nearRight: right.y - terrain.height(right.x, right.z) };
}

function render(extra = {}) {
  cameraFollow();
  renderer.render(scene, camera);
  const info = controller ? controller.snapshot() : null;
  const data = {
    terrain: terrainName,
    syncPhaseToSpeed: syncPhase,
    moveSpeed,
    walkClipInfo,
    snapshot: info,
    lastFrame: latestFrames[latestFrames.length - 1] || null,
    gpu: gpuInfo(renderer),
    ...extra,
  };
  window.locomotion.lastInfo = data;
  if (info) {
    const foot = latestFrames[latestFrames.length - 1];
    metricsEl.textContent =
      `地形: ${terrainName === 'slope' ? '8° 坡' : '平路'}  同步: ${syncPhase ? '开' : '关'}\n` +
      `速度: ${info.speed.toFixed(2)} m/s  朝向: ${((info.yaw * 180) / Math.PI).toFixed(0)}°\n` +
      `位置: (${info.x.toFixed(2)}, ${info.y.toFixed(2)}, ${info.z.toFixed(2)})\n` +
      `权重 Idle/Walk: ${info.idleWeight.toFixed(2)} / ${info.walkWeight.toFixed(2)}\n` +
      `骨盆局部位移: ${info.pelvisLocal ? info.pelvisLocal.map((v) => v.toFixed(3)).join(', ') : '-'}\n` +
      `脚底高度差 L/R: ${foot ? (foot.left.y - activeTerrain().height(foot.left.x, foot.left.z)).toFixed(3) : '-'} / ${foot ? (foot.right.y - activeTerrain().height(foot.right.x, foot.right.z)).toFixed(3) : '-'}\n` +
      `最近帧数: ${latestFrames.length}` +
      (extra.measure ? `\n\n自动往返结果:\n${JSON.stringify(extra.measure, null, 2)}` : '');
  }
  return data;
}

const keys = new Set();
window.addEventListener('keydown', (e) => {
  if (['w', 'a', 's', 'd', 'W', 'A', 'S', 'D'].includes(e.key)) keys.add(e.key.toLowerCase());
});
window.addEventListener('keyup', (e) => keys.delete(e.key.toLowerCase()));
document.querySelectorAll('#terrain-flat,#terrain-slope').forEach((b) =>
  b.addEventListener('click', () => {
    terrainName = b.id === 'terrain-slope' ? 'slope' : 'flat';
    document.getElementById('terrain-flat').classList.toggle('active', terrainName === 'flat');
    document.getElementById('terrain-slope').classList.toggle('active', terrainName === 'slope');
    rebuildController(false);
    render();
  })
);
document.getElementById('sync-on').addEventListener('click', () => {
  syncPhase = true;
  document.getElementById('sync-on').classList.add('active');
  document.getElementById('sync-off').classList.remove('active');
  rebuildController(true);
  render();
});
document.getElementById('sync-off').addEventListener('click', () => {
  syncPhase = false;
  document.getElementById('sync-off').classList.add('active');
  document.getElementById('sync-on').classList.remove('active');
  rebuildController(true);
  render();
});
document.getElementById('speed').addEventListener('input', (e) => {
  moveSpeed = Number(e.target.value);
  document.getElementById('speed-label').textContent = moveSpeed.toFixed(2) + ' m/s';
  rebuildController(true);
  render();
});
document.getElementById('reset').addEventListener('click', () => {
  rebuildController(false);
  render();
});

function runAutoTest() {
  const terrain = activeTerrain();
  rebuildController(false);
  const dt = 1 / 60;
  const frames = [];
  let phase = 'forward';
  let stopTimer = 0;
  const startZ = -1.5,
    endZ = 1.5;
  let forwardEnd = null;
  let stopDrift = 0;
  for (let i = 0; i < 60 * 12; i++) {
    if (phase === 'forward' && controller.position.z >= endZ) {
      phase = 'stop1';
      stopTimer = 0;
      forwardEnd = { x: controller.position.x, y: controller.position.y, z: controller.position.z };
    } else if (phase === 'reverse' && controller.position.z <= startZ) {
      phase = 'stop2';
      stopTimer = 0;
    }
    const input =
      phase === 'forward' ? { dx: 0, dz: 1, magnitude: 1 } : phase === 'reverse' ? { dx: 0, dz: -1, magnitude: 1 } : null;
    const snap = controller.update(dt, input);
    const left = soleWorldPoint(gltf.scene, 'left');
    const right = soleWorldPoint(gltf.scene, 'right');
    frames.push({
      time: controller.elapsed,
      left: { x: left.x, y: left.y, z: left.z },
      right: { x: right.x, y: right.y, z: right.z },
      moving: snap.displacement > 0,
      walkPhase: snap.walkPhase,
    });
    if (phase === 'stop1' || phase === 'stop2') {
      stopTimer += dt;
      if (stopTimer >= 0.6) {
        if (phase === 'stop1') phase = 'reverse';
        else break;
      }
    }
  }
  const summary = summarizeFootFrames(frames, terrain);
  stopDrift = controller.snapshot().idleWeight;
  return {
    terrain: terrain.name,
    forwardEnd,
    maxHorizontalDrift: summary.maxHorizontalDrift,
    leftMaxDrift: summary.left.maxHorizontalDrift,
    rightMaxDrift: summary.right.maxHorizontalDrift,
    minSoleHeight: summary.minSoleHeight,
    supportFrames: { left: summary.left.supportFrames, right: summary.right.supportFrames },
    finalIdleWeight: stopDrift,
  };
}
document.getElementById('run-test').addEventListener('click', () => {
  const measure = runAutoTest();
  rebuildController(false);
  render({ measure });
});

window.locomotion = {
  ready: false,
  setTerrain(name) {
    terrainName = name === 'slope' ? 'slope' : 'flat';
    rebuildController(false);
    return render();
  },
  setSync(v) {
    syncPhase = !!v;
    rebuildController(true);
    return render();
  },
  setSpeed(v) {
    moveSpeed = Number(v);
    rebuildController(true);
    return render();
  },
  reset() {
    rebuildController(false);
    return render();
  },
  step(input, dt = 1 / 60) {
    const snap = controller.update(dt, input);
    const frame = recordFrame();
    render();
    return { snap, ...frame };
  },
  runAutoTest,
  measureOn(terrain, opts = {}) {
    const prevT = terrainName,
      prevS = syncPhase,
      prevV = moveSpeed;
    terrainName = terrain;
    syncPhase = !!opts.syncPhaseToSpeed;
    moveSpeed = opts.moveSpeed ?? moveSpeed;
    const res = runAutoTest();
    terrainName = prevT;
    syncPhase = prevS;
    moveSpeed = prevV;
    rebuildController(false);
    render();
    return res;
  },
  info() {
    return render();
  },
  renderNow() {
    return render();
  },
};

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  render();
});

(async () => {
  try {
    gltf = await loadGlbBytes(base64ToBytes(assets.avatarGlb));
    scene.add(gltf.scene);
    walkClipInfo = inspectWalkClipNoRootMotion(gltf);
    rebuildController(false);
    ready = true;
    window.locomotion.ready = true;
    document.body.classList.add('ready');
    render();
    let last = performance.now();
    function loop(now) {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let input = null;
      if (keys.has('w')) input = { dx: 0, dz: 1, magnitude: 1 };
      else if (keys.has('s')) input = { dx: 0, dz: -1, magnitude: 1 };
      else if (keys.has('a')) input = { dx: 1, dz: 0, magnitude: 1 };
      else if (keys.has('d')) input = { dx: -1, dz: 0, magnitude: 1 };
      controller.update(dt, input);
      recordFrame();
      render();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    metricsEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
