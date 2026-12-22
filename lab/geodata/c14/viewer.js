import * as THREE from 'three';
import { GLTFLoader } from '../../../examples/sakura/node_modules/three/examples/jsm/loaders/GLTFLoader.js';
import data from '../dist/c14/viewer-data.js';
import { StreamController } from './stream.mjs';
const status = document.getElementById('stats');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x171f29);
const camera = new THREE.PerspectiveCamera(52, innerWidth / innerHeight, 0.1, 1000);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(100, 160, 80);
scene.add(sun);

// 地面（仅用于视觉，不参与碰撞；碰撞高度由独立 groundSamples 提供）
function groundAt(x) {
  const s = data.groundSamples;
  const i = Math.max(0, Math.min(s.length - 2, Math.floor(x)));
  const f = Math.max(0, Math.min(1, x - i));
  return s[i] * (1 - f) + s[i + 1] * f;
}
{
  const verts = [], idx = [];
  for (let x = 0; x <= data.routeLen; x += 6) {
    const y = groundAt(x) - 0.15;
    verts.push(x, y, -30, x, y, 30);
    const k = Math.floor(x / 6);
    if (k > 0) {
      const a = (k - 1) * 2, b = a + 1, c = k * 2, d = c + 1;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  scene.add(new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: 0x4d5a4f, roughness: 1, side: THREE.DoubleSide })));
}
const glbLoader = new GLTFLoader();
const b64ToBuf = (b64) => {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
};
const parseGlb = (buf) => new Promise((res, rej) => glbLoader.parse(buf, '', res, rej));
let disposed = 0;
const loadChunk = async (id, lod) => {
  const meta = data.chunks.find((c) => c.id === id)[lod];
  await new Promise((r) => setTimeout(r, 2 + meta.bytes / 30000));
  const gltf = await parseGlb(b64ToBuf(data.glbB64[`${id}-${lod}`]));
  const obj = gltf.scene;
  obj.name = `${id}-${lod}`;
  return {
    bytes: meta.bytes, triangles: meta.triangles, vertices: meta.vertices, objectIds: meta.objectIds,
    scene: obj,
    dispose() {
      obj.parent?.remove(obj);
      obj.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) o.material.dispose?.();
      });
      disposed++;
    },
  };
};
const fullPackage = async () => {
  await new Promise((r) => setTimeout(r, 2 + data.full.bytes / 30000));
  const gltf = await parseGlb(b64ToBuf(data.fullGlbB64));
  const obj = gltf.scene;
  obj.name = 'full-package';
  return {
    bytes: data.full.bytes, triangles: data.full.triangles, vertices: data.full.vertices, objectIds: data.full.objectIds,
    scene: obj,
    dispose() { obj.parent?.remove(obj); disposed++; },
  };
};
const chunkDefs = data.chunks.map((c) => ({
  id: c.id, start: c.start, end: c.end, center: c.center, boundarySamples: c.boundarySamples, objects: c.objects,
}));
let controller;
const rendered = new Map();
function syncScene() {
  const want = new Map();
  if (controller.mode === 'full') {
    if (controller.fullPayload?.scene) want.set('full', controller.fullPayload.scene);
  } else {
    for (const id of controller.active) {
      const lod = controller.displayedLodFor(id);
      const p = lod ? controller.loaded[id]?.[lod] : null;
      if (p?.scene) want.set(id + ':' + lod, p.scene);
    }
  }
  for (const [key, obj] of rendered) {
    if (want.get(key) !== obj) {
      obj.parent?.remove(obj);
      rendered.delete(key);
    }
  }
  for (const [key, obj] of want) {
    if (rendered.get(key) !== obj) {
      scene.add(obj);
      rendered.set(key, obj);
    }
  }
  const st = controller.state();
  const px = controller.position;
  camera.position.set(px + 16, groundAt(px) + 34, 54);
  camera.lookAt(px, groundAt(px) + 1, 0);
  status.textContent =
    `位置 x=${st.position} y=${st.y} 块=${st.chunkId}\n` +
    `当前模式: ${controller.mode} | 活动块: ${st.activeChunkIds.join(', ') || '—'}\n` +
    `显示 LOD: ${Object.entries(st.displayedLodByChunk).map(([k, v]) => k + ':' + v).join(', ') || '—'}\n` +
    `已加载近/远: ${st.loadedNearIds.length}/${st.loadedFarIds.length} | 已卸载 ${st.unloadCount} | 重载 ${st.reloadCount}\n` +
    `常驻字节 ${st.residentBytes} / 峰值 ${st.peakResidentBytes} / 传输累计 ${st.bytesTransferred}\n` +
    `可见对象 ${st.visibleObjectCount} | 重复 ID ${st.duplicateObjectIds} | 近替远 ${st.nearReplaceEvents}\n` +
    `失败块: ${st.failedChunks.join(', ') || '无'} | 提示: ${st.hint || '无'}`;
  return st;
}
let walking = false;
async function walkTo(target) {
  if (walking) return window.c14.state();
  walking = true;
  try {
    while (Math.abs(controller.position - target) > 1e-9) {
      const r = await controller.stepToward(target, 1.5);
      if (!r.moved) {
        if (r.reason === 'waiting') await controller.waitForChunk(r.waitingFor);
        else if (r.reason === 'failed') {
          document.getElementById('stats').textContent = r.hint + '（离线页可点击重试）';
          break;
        } else break;
      }
      syncScene();
    }
  } finally {
    walking = false;
  }
  return syncScene();
}
async function jumpTo(target) {
  const r = controller.jumpTo(target);
  if (!r.jumped) await controller.settle();
  return syncScene();
}
async function init() {
  controller = new StreamController({ chunks: chunkDefs, mode: 'on-demand', loadChunk, groundAt, fullPackage });
  await controller.start(6);
  await controller.settle();
  syncScene();
  document.getElementById('fwd').addEventListener('click', () => walkTo(234));
  document.getElementById('rev').addEventListener('click', () => walkTo(6));
  document.getElementById('jump220').addEventListener('click', () => jumpTo(220));
  document.getElementById('jump10').addEventListener('click', () => jumpTo(10));
  document.getElementById('reset').addEventListener('click', () => jumpTo(6));
  window.c14 = {
    ready: true,
    state: () => ({ ...syncScene(), renderedKeys: [...rendered.keys()], disposed }),
    walkTo,
    jump: jumpTo,
  };
  document.body.classList.add('ready');
}
init().catch((e) => {
  console.error(e);
  status.textContent = '初始化失败: ' + e.message;
});
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
