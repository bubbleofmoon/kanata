import {
  THREE,
  base64ToBytes,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import {
  ROUTE,
  ROUTE_TERRAIN,
  routeHeight,
  ThirdPersonWorld,
  buildRouteVisual,
  promptAt,
  segmentBlocked,
  routeObstacles,
} from './thirdperson-core.js';
import { assets } from './assets.generated.js';
import { bindCharacter, presets, readPreset } from '../../../examples/character-style/src/index.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1b2028 });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(55, window.innerWidth / window.innerHeight, 0.05, 90);
const {key} = addStudioLights(scene);
let look;
const styleControl = document.getElementById('character-preset');
const styleMessage = document.getElementById('style-message');
for (const preset of Object.values(presets)) styleControl.add(new Option(preset.name,preset.id));
styleControl.add(new Option('原材质','original'));
let customStyle;
function selectLook() {
  if (!look) return;
  const id = styleControl.value;
  if (id !== 'original') look.setPreset(id === 'custom' ? customStyle : id);
  look.enable(id !== 'original');
  styleMessage.textContent = look.enabled ? look.preset.name : '原材质';
}
styleControl.addEventListener('change',selectLook);
document.getElementById('character-json').onchange=async e=>{
  const file=e.target.files[0];e.target.value='';
  if(!file)return;
  try{
    if(file.size>2000000)throw Error('模板文件过大');
    customStyle=readPreset(JSON.parse(await file.text()));
    if(!styleControl.querySelector('[value="custom"]')) styleControl.add(new Option('导入预设','custom'));
    styleControl.value='custom';selectLook();
  }catch(error){styleMessage.textContent='未更换。'+error.message;}
};
function updateLook(){
  look?.update({direction:key.position,color:key.color,width:innerWidth,height:innerHeight});
}
scene.add(buildRouteVisual());
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(16, 20),
  new THREE.MeshStandardMaterial({ color: 0x2b3039, roughness: 1 })
);
ground.rotation.x = -Math.PI / 2;
ground.position.set(0, -0.14, 5);
scene.add(ground);
const grid = new THREE.GridHelper(14, 28, 0x394354, 0x2c3441);
grid.position.set(0, -0.13, 5);
scene.add(grid);

const metricsEl = document.getElementById('metrics');
const promptEl = document.getElementById('prompt');
let world = null;
let mapper = null;
let ready = false;
let lastTick = performance.now();
let lastKeys = 0;
let lastCam = null;
let lastInfo = null;
let drag = null;
let touches = new Map();
let touchLook = null;
let fpsAvg = 60;

function updateUI() {
  if (!world) return;
  const s = world.controller.snapshot();
  const c = lastCam || world.updateCamera(0);
  const g = routeHeight(s.x, s.z);
  metricsEl.textContent =
    `模式: ${world.mode === 'first' ? '第一人称' : '第三人称'}  地形高度: ${g.toFixed(3)} m\n` +
    `位置: (${s.x.toFixed(2)}, ${s.y.toFixed(2)}, ${s.z.toFixed(2)})  朝向: ${((s.yaw * 180) / Math.PI).toFixed(0)}°\n` +
    `速度: ${s.speed.toFixed(2)} m/s  阻挡: ${s.blocked ? '是' : '否'}  Idle/Walk: ${s.idleWeight.toFixed(2)}/${s.walkWeight.toFixed(2)}\n` +
    `镜头: 距离 ${c.distance ? c.distance.toFixed(2) : '-'} / ${world.follow.distance} m  遮挡: ${c.occluded ? '是' : '否'}\n` +
    `镜头内墙: ${world.follow.stats.insideWallFrames} 帧  目标被挡: ${c.targetBlockedBy || '无'}\n` +
    `占用/目标可见: ${world.follow.stats.occludedFrames} / ${world.follow.stats.targetVisibleFrames}/${world.follow.stats.totalFrames} 帧  帧间隔均值: ${fpsAvg.toFixed(1)} ms`;
  promptEl.textContent = promptAt(s.x, s.z, world.mode);
}

function renderNow() {
  if (!world) return;
  world.updateCamera(0);
  updateLook();
  renderer.render(scene, camera);
  updateUI();
}

function setMode(mode) {
  world.setMode(mode);
  document.getElementById('mode-third').classList.toggle('active', world.mode === 'third');
  document.getElementById('mode-first').classList.toggle('active', world.mode === 'first');
  world.follow.reset();
  renderNow();
  return world.mode;
}

function reset(pos = [0, 0], yaw = 0) {
  world.reset(pos, yaw);
  world.setMode(world.mode);
  renderNow();
}

function applyInputToWorld(dt) {
  const dir = mapper.worldDirection(world.mode === 'first' ? world.controller.yaw : world.follow.yaw);
  const res = world.update(dt, dir);
  lastCam = res.cam;
  lastInfo = res;
  return res;
}

document.getElementById('mode-third').addEventListener('click', () => setMode('third'));
document.getElementById('mode-first').addEventListener('click', () => setMode('first'));
document.getElementById('recenter').addEventListener('click', () => {
  world.follow.recenter();
  renderNow();
});
document.getElementById('reset').addEventListener('click', () => reset([0, 0], 0));

window.addEventListener('keydown', (e) => {
  if (!ready) return;
  if (e.key === 'r' || e.key === 'R') {
    world.follow.recenter();
    return;
  }
  mapper.setKey(e.key, true);
});
window.addEventListener('keyup', (e) => mapper?.setKey(e.key, false));
document.addEventListener('visibilitychange', () => {
  if (!ready) return;
  const hidden = document.visibilityState === 'hidden';
  mapper.setBackground(hidden);
  if (hidden) renderNow();
});
window.addEventListener('blur', () => {
  touches.clear();
  touchLook = drag = null;
  mapper?.setBackground(true);
});
window.addEventListener('focus', () => mapper?.setBackground(false));

// 鼠标拖动镜头
canvas.addEventListener('mousedown', (e) => {
  if (world?.mode !== 'third') return;
  drag = { x: e.clientX, y: e.clientY };
});
window.addEventListener('mousemove', (e) => {
  if (!drag || !world || world.mode !== 'third') return;
  const dx = e.clientX - drag.x,
    dy = e.clientY - drag.y;
  drag = { x: e.clientX, y: e.clientY };
  world.follow.rotate(-dx * 0.006, dy * 0.004);
  renderNow();
});
window.addEventListener('mouseup', () => {
  drag = null;
});
// 双指触摸：左半屏第一指移动摇杆，右半屏第二指拖动镜头
canvas.addEventListener(
  'touchstart',
  (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      touches.set(t.identifier, { x: t.clientX, y: t.clientY, startX: t.clientX, startY: t.clientY, role: t.clientX < window.innerWidth / 2 ? 'move' : 'look' });
    }
    const look = [...touches.values()].find((t) => t.role === 'look');
    touchLook = look ? { ...look } : null;
    updateTouchStick();
  },
  { passive: false }
);
canvas.addEventListener(
  'touchmove',
  (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) {
      const cur = touches.get(t.identifier);
      if (cur) {
        cur.x = t.clientX;
        cur.y = t.clientY;
      }
    }
    const look = [...touches.values()].find((t) => t.role === 'look');
    if (look && touchLook && world.mode === 'third') {
      const dx = look.x - touchLook.x,
        dy = look.y - touchLook.y;
      touchLook = { ...look };
      if (Math.abs(dx) + Math.abs(dy) > 1) world.follow.rotate(-dx * 0.008, dy * 0.005);
    }
    updateTouchStick();
  },
  { passive: false }
);
canvas.addEventListener(
  'touchend',
  (e) => {
    e.preventDefault();
    for (const t of e.changedTouches) touches.delete(t.identifier);
    if (![...touches.values()].some((t) => t.role === 'look')) touchLook = null;
    updateTouchStick();
  },
  { passive: false }
);
canvas.addEventListener('touchcancel', () => {
  touches.clear();
  touchLook = null;
  mapper?.setTouchStick(0,0);
});
function updateTouchStick() {
  if (!ready) return;
  const move = [...touches.values()].find((t) => t.role === 'move');
  if (!move) {
    mapper.setTouchStick(0, 0);
    return;
  }
  const dx = (move.x - move.startX) / 55;
  const dy = -(move.y - move.startY) / 55;
  mapper.setTouchStick(dx, dy);
}

window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

window.thirdPerson = {
  ready: false,
  setMode,
  reset,
  rotateCamera(dyaw, dpitch = 0) {
    world.follow.rotate(dyaw, dpitch);
    renderNow();
  },
  recenter() {
    world.follow.recenter();
    renderNow();
  },
  setKey(key, down) {
    mapper.setKey(key, down);
  },
  setTouchStick(x, y) {
    mapper.setTouchStick(x, y);
  },
  setBackground(v) {
    mapper.setBackground(v);
  },
  step(dt = 1 / 60) {
    const res = applyInputToWorld(dt);
    renderer.render(scene, camera);
    updateUI();
    return {
      snap: res.snap,
      cam: res.cam,
      prompt: res.prompt,
      mode: world.mode,
      stats: { ...world.follow.stats },
      groundError: res.snap.y - routeHeight(res.snap.x, res.snap.z),
    };
  },
  driveTo(x, z, maxFrames = 600) {
    const trace = [];
    for (let i = 0; i < maxFrames; i++) {
      const dx = x - world.controller.position.x;
      const dz = z - world.controller.position.z;
      const dist = Math.hypot(dx, dz);
      if (dist < 0.12) return { reached: true, frames: i, trace };
      const res = world.update(1 / 60, { dx: dx / dist, dz: dz / dist, magnitude: 1 });
      lastCam = res.cam;
      trace.push({ x: res.snap.x, y: res.snap.y, z: res.snap.z, cam: res.cam, prompt: res.prompt });
    }
    return { reached: false, frames: maxFrames, trace };
  },
  info() {
    const s = world.controller.snapshot();
    const c = lastCam || world.updateCamera(0);
    return {
      ready,
      mode: world.mode,
      characterStyle: look?.enabled ? look.preset.id : 'original',
      characterPreset: look?.enabled ? { ...look.preset } : null,
      position: [s.x, s.y, s.z],
      yaw: s.yaw,
      speed: s.speed,
      groundError: s.y - routeHeight(s.x, s.z),
      camera: c,
      prompt: promptAt(s.x, s.z, world.mode),
      followStats: { ...world.follow.stats },
      promptRig: promptAt(s.x, s.z, world.mode),
      visibility: {
        firstPersonBlocked: (() => {
          const eye = new THREE.Vector3(s.x, routeHeight(s.x, s.z) + ROUTE.eyeHeight, s.z);
          const look = new THREE.Vector3(eye.x + Math.sin(world.controller.yaw) * 2, eye.y, eye.z + Math.cos(world.controller.yaw) * 2);
          const b = segmentBlocked(eye, look, routeObstacles());
          return b ? b.box : null;
        })(),
      },
      gpu: gpuInfo(renderer),
    };
  },
  renderNow,
};

(async () => {
  try {
    const gltf = await loadGlbBytes(base64ToBytes(assets.avatarGlb));
    scene.add(gltf.scene);
    look=bindCharacter(gltf.scene);
    selectLook();
    world = new ThirdPersonWorld(gltf, { camera });
    mapper = world.mapper;
    world.reset([0, 0], 0);
    lastCam = world.updateCamera(0);
    ready = true;
    window.thirdPerson.ready = true;
    document.body.classList.add('ready');
    renderNow();
    function loop(now) {
      const dt = Math.min(0.05, (now - lastTick) / 1000);
      fpsAvg = fpsAvg * 0.9 + dt * 1000 * 0.1;
      lastTick = now;
      applyInputToWorld(dt);
      updateLook();
      renderer.render(scene, camera);
      updateUI();
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    metricsEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
