import {
  THREE,
  base64ToBytes,
  loadGlbBytes,
  createRenderer,
  gpuInfo,
  addStudioLights,
} from './common.js';
import {
  STYLE_PRESETS,
  bakeRecipe,
  buildCrowd,
  updateCrowd,
  measureCrowdUpdate,
  crowdStaticStats,
  changeOutfit,
} from './crowd-core.js';
import { assets } from './assets.generated.js';

const canvas = document.getElementById('view');
const renderer = createRenderer(canvas, { width: window.innerWidth, height: window.innerHeight, background: 0x1c222b });
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, window.innerWidth / window.innerHeight, 0.05, 50);
addStudioLights(scene);
const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(12, 12),
  new THREE.MeshStandardMaterial({ color: 0x4a5260, roughness: 0.95 })
);
ground.rotation.x = -Math.PI / 2;
scene.add(ground);
const grid = new THREE.GridHelper(10, 20, 0x556276, 0x343d4b);
grid.position.y = 0.01;
scene.add(grid);
const metricsEl = document.getElementById('metrics');
let baseGltf = null;
let crowd = null;
let currentGroup = null;
let currentCount = 4;
let ready = false;
let lastTick = performance.now();
let frameTimes = [];
let loadMs = 0;
const recipes = STYLE_PRESETS.map((p) => bakeRecipe(p));
let firstRecipeIndex = 0;

function disposeGroup(group) {
  if (!group) return;
  scene.remove(group);
  group.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    mats.forEach((m) => m?.dispose?.());
  });
}

function rebuild(count = currentCount) {
  currentCount = count;
  disposeGroup(currentGroup);
  const t0 = performance.now();
  crowd = buildCrowd(baseGltf, count, { recipes, baseHeightMeters: assets.avatarMeta.heightMeters });
  currentGroup = crowd.group;
  scene.add(currentGroup);
  // 固定机位：根据人数调整距离以保持同屏
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  camera.position.set(0, 1.45, Math.max(4.2, cols * 1.15));
  camera.lookAt(new THREE.Vector3(0, 0.88, -0.2));
  camera.updateMatrixWorld(true);
  const buildMs = performance.now() - t0;
  renderNow();
  const stats = crowdStaticStats(baseGltf, count);
  metricsEl.textContent =
    `人数: ${count}  构建: ${buildMs.toFixed(1)} ms  初次加载: ${loadMs.toFixed(1)} ms\n` +
    `绘制调用: ${renderer.info.render.calls}  三角面: ${renderer.info.render.triangles}  顶点: ${stats.totalVertices}\n` +
    `每角色: ${stats.drawCallsPerCharacter} 调用 / ${stats.trianglesPerCharacter} 面 / ${stats.bonesPerCharacter} 骨\n` +
    `包体: 内置共享 GLB ${assets.avatarMeta.glb.bytes.toLocaleString()} B + 页面脚本\n` +
    `内存(若可用): ${performance.memory ? (performance.memory.usedJSHeapSize / 1048576).toFixed(1) + ' MB' : '当前浏览器不提供 performance.memory'}\n` +
    `帧间隔: ${frameTimes.length ? (frameTimes.reduce((a, b) => a + b, 0) / frameTimes.length).toFixed(1) + ' ms (n=' + frameTimes.length + ')' : '测量中'}\n` +
    `配方: ${crowd.recipes.map((r) => r.recipeId + ' / ' + r.heightMeters + 'm').join('\\n      ')}` +
    (crowd.characters[0] ? `\n首个标识: ${JSON.stringify(crowd.characters[0].identity)}` : '');
}

function renderNow() {
  renderer.render(scene, camera);
}

function setCount(count) {
  rebuild(count);
  document.querySelectorAll('[data-count]').forEach((b) => b.classList.toggle('active', Number(b.dataset.count) === count));
  return { count, calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
}

function changeFirstOutfit() {
  if (!crowd?.characters.length) return null;
  firstRecipeIndex = (firstRecipeIndex + 1) % OUTFIT_PALETTES_LENGTH();
  const nextRecipe = bakeRecipe({
    seed: 900 + firstRecipeIndex,
    styleId: STYLE_PRESETS[firstRecipeIndex].styleId,
  });
  const ch = crowd.characters[0];
  const before = JSON.stringify(ch.identity);
  changeOutfit(ch, nextRecipe, assets.avatarMeta.heightMeters);
  const after = JSON.stringify(ch.identity);
  metricsEl.textContent += `\n换装：${ch.recipe.recipeId}  标识不变=${before === after}`;
  renderNow();
  return { recipeId: ch.recipe.recipeId, identityPreserved: before === after };
}
function OUTFIT_PALETTES_LENGTH() {
  return STYLE_PRESETS.length;
}

document.querySelectorAll('[data-count]').forEach((b) =>
  b.addEventListener('click', () => setCount(Number(b.dataset.count)))
);
document.getElementById('change-outfit').addEventListener('click', changeFirstOutfit);
document.getElementById('measure').addEventListener('click', async () => {
  frameTimes = [];
  await new Promise((r) => setTimeout(r, 3000));
  rebuild(currentCount);
});
window.addEventListener('resize', () => {
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderNow();
});

window.crowd = {
  ready: false,
  setCount,
  changeFirstOutfit,
  measureUpdate(frames = 120, dt = 1 / 60) {
    return measureCrowdUpdate(crowd?.characters || [], frames, dt);
  },
  /** 在页面上实际渲染测试 seconds 秒的帧间隔并返回统计 */
  measureFrames(seconds = 2) {
    return new Promise((resolve) => {
      const times = [];
      let prev = performance.now();
      const start = prev;
      function tick(now) {
        const dt = now - prev;
        prev = now;
        renderer.render(scene, camera);
        if (dt > 0) times.push(dt);
        if (now - start < seconds * 1000) requestAnimationFrame(tick);
        else {
          const sorted = [...times].sort((a, b) => a - b);
          resolve({
            seconds,
            frames: times.length,
            avgMs: times.reduce((a, b) => a + b, 0) / Math.max(1, times.length),
            p95Ms: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
            maxMs: times.length ? Math.max(...times) : 0,
            calls: renderer.info.render.calls,
            triangles: renderer.info.render.triangles,
            memoryMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
          });
        }
      }
      requestAnimationFrame(tick);
    });
  },
  info() {
    const stats = crowdStaticStats(baseGltf, currentCount);
    return {
      ready,
      count: currentCount,
      metrics: stats,
      drawCalls: renderer.info.render.calls,
      triangles: renderer.info.render.triangles,
      gpu: gpuInfo(renderer),
      bundleBytes: assets.avatarMeta.glb.bytes,
      loadMs,
      identities: crowd?.characters.map((c) => c.identity) || [],
      recipeIds: crowd?.recipes.map((r) => r.recipeId) || [],
      memoryMB: performance.memory ? performance.memory.usedJSHeapSize / 1048576 : null,
    };
  },
  renderNow,
};

(async () => {
  try {
    const t0 = performance.now();
    baseGltf = await loadGlbBytes(base64ToBytes(assets.avatarGlb));
    loadMs = performance.now() - t0;
    ready = true;
    window.crowd.ready = true;
    document.body.classList.add('ready');
    rebuild(4);
    function loop(now) {
      const dt = Math.min(0.2, (now - lastTick) / 1000);
      lastTick = now;
      updateCrowd(crowd?.characters || [], Math.min(0.05, dt));
      renderer.render(scene, camera);
      if (frameTimes.length < 600) frameTimes.push(dt * 1000);
      requestAnimationFrame(loop);
    }
    requestAnimationFrame(loop);
  } catch (err) {
    metricsEl.textContent = '加载失败：' + (err?.message || err);
  }
})();
