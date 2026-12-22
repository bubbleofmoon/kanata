import * as THREE from 'three';
import data from '../dist/c10/viewer-data.js';
const status = document.getElementById('stats');
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x19212b);
const camera = new THREE.PerspectiveCamera(42, innerWidth / innerHeight, 0.1, 400);
camera.position.set(-46, 62, 68);
camera.lookAt(0, 4, 0);
const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(innerWidth, innerHeight);
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
document.body.appendChild(renderer.domElement);
scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.2));
const sun = new THREE.DirectionalLight(0xffffff, 2.0);
sun.position.set(-40, 80, 30);
scene.add(sun);

const n = data.preview.values.length;
const extent = (n - 1) * data.preview.step;
const half = extent / 2;
function makeSurface(grid, colorFn, yOffset = 0) {
  const seg = n - 1;
  const geo = new THREE.PlaneGeometry(extent, extent, seg, seg);
  geo.rotateX(-Math.PI / 2);
  const pos = geo.attributes.position;
  const colors = [];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const ix = Math.round(((x + half) / extent) * seg);
    const iz = Math.round(((z + half) / extent) * seg);
    const v = grid[iz]?.[ix];
    pos.setY(i, (Number.isFinite(v) ? v : 0) + yOffset);
    const c = colorFn(x, z, v);
    colors.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
}
const base = makeSurface(data.preview.existing, (x, z, v) => {
  const t = Math.max(0, Math.min(1, ((v ?? 0) + 4) / 8));
  return new THREE.Color().setHSL(0.09, 0.25, 0.35 + t * 0.2);
});
scene.add(base);
const stereo = makeSurface(data.preview.values, (x, z, v) => {
  if (!Number.isFinite(v)) return new THREE.Color(0x333a44);
  const t = Math.max(0, Math.min(1, (v + 4) / 15));
  return new THREE.Color().setHSL(0.58 - t * 0.52, 0.6, 0.35 + t * 0.18);
}, 0.25);
stereo.visible = false;
scene.add(stereo);
// 可信点云小块
const pgeo = new THREE.BufferGeometry();
const pos = [];
for (const [x, y, z] of data.points) pos.push(x, y + 0.35, z);
pgeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
const pts = new THREE.Points(pgeo, new THREE.PointsMaterial({ color: 0xffdf8a, size: 0.22 }));
pts.visible = false;
scene.add(pts);

const state = { stereoVisible: false };
function refresh() {
  stereo.visible = state.stereoVisible;
  pts.visible = state.stereoVisible;
  status.innerHTML =
    `立体层: ${state.stereoVisible ? '启用' : '撤下（恢复既有粗格网）'}<br>` +
    `有效像素覆盖率: ${(data.stats.coverage * 100).toFixed(1)}%<br>` +
    `低置信/空洞像素: ${data.stats.lowConfidencePixels}，左右不一致拒绝: ${data.stats.lrRejectedPixels}<br>` +
    `地面 MAE ${data.stats.classMetrics.ground?.stereo?.maeM ?? '—'} m；屋顶 ${data.stats.classMetrics.roof?.stereo?.maeM ?? '—'} m；树冠 ${data.stats.classMetrics.tree?.stereo?.maeM ?? '—'} m<br>` +
    `提示：结果含屋顶/树冠，≠裸地`;
}
document.getElementById('toggle-stereo').addEventListener('click', () => {
  state.stereoVisible = !state.stereoVisible;
  refresh();
});
refresh();
function loop() {
  renderer.render(scene, camera);
  requestAnimationFrame(loop);
}
loop();
camera.updateMatrixWorld(true);
window.c10 = {
  ready: true,
  state: () => ({
    stereoVisible: state.stereoVisible,
    baseVisible: base.visible,
    camera: camera.matrixWorld.toArray().map((v) => Number(v.toFixed(6))),
  }),
  setStereo(v) {
    state.stereoVisible = !!v;
    refresh();
  },
};
document.body.classList.add('ready');
