// 离线 Three.js r180 查看器：读取内嵌标准材质 GLB 与独立场景说明，支持白模/标准材质/三渲二模板、
// 还原/自由演绎模式、春夏布景、原地切换与测试接口；所有数据内嵌，不请求联网资源。
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const DATA = window.__KANATA__ || {};
const sceneDesc = DATA.scene || {};
const template = DATA.template || null;
const qs = new URLSearchParams(location.search);
const el = (id) => document.getElementById(id);
const PI = Math.PI;
const rad = PI / 180;

function showNotice(text, kind = 'warn') {
  const n = el('notice');
  if (!n) return;
  n.textContent = text;
  n.className = 'panel show ' + kind;
}
function clearNotice() {
  const n = el('notice');
  if (n) n.className = 'panel';
}

function base64ToArrayBuffer(b64) {
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes.buffer;
}

const renderer = new THREE.WebGLRenderer({
  canvas: el('view'),
  antialias: true,
  powerPreference: 'high-performance',
  alpha: false,
});
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NoToneMapping;
renderer.info.autoReset = false;
const scene = new THREE.Scene();
scene.background = new THREE.Color('#a9d2e8');
const camera = new THREE.PerspectiveCamera(56, 1, 0.074, 5200);
const hemi = new THREE.HemisphereLight(0xdfefff, 0x8a8b70, 1.35);
scene.add(hemi);
const sunLight = new THREE.DirectionalLight(0xfff2dd, 2.0);
const sunDirRaw = template?.shading?.sunDir || [-0.64, 1.08, 0.47];
const sunDir = new THREE.Vector3(...sunDirRaw).normalize();
sunLight.position.copy(sunDir).multiplyScalar(120);
scene.add(sunLight);
scene.add(new THREE.AmbientLight(0xffffff, 0.25));

const baseRoot = new THREE.Group();
baseRoot.name = 'BASE_ROOT';
scene.add(baseRoot);
const dressingRoot = new THREE.Group();
dressingRoot.name = 'DRESSING_ROOT';
scene.add(dressingRoot);
const runtimeRoot = new THREE.Group();
runtimeRoot.name = 'RUNTIME_ROOT';
scene.add(runtimeRoot);

const route = sceneDesc.routes?.[0] || null;
function routeLength() {
  return route?.length || 0;
}
function routeAt(m) {
  if (!route) return { x: 0, y: 0, z: 0, tangent: [0, -1], m: 0 };
  const total = route.length;
  const s = Math.min(total, Math.max(0, Number(m) || 0));
  const dist = route.distances;
  const pts = route.points3d || route.points.map(([x, z], i) => [x, route.elevations?.[i] ?? 0, z]);
  let i = 1;
  while (i < pts.length - 1 && s > dist[i]) i++;
  const a = pts[i - 1];
  const b = pts[i];
  const span = dist[i] - dist[i - 1] || 1;
  const t = Math.min(1, Math.max(0, (s - dist[i - 1]) / span));
  const dx = b[0] - a[0],
    dz = b[2] - a[2];
  const L = Math.hypot(dx, dz) || 1;
  return {
    x: a[0] + dx * t,
    y: a[1] + (b[1] - a[1]) * t,
    z: a[2] + dz * t,
    tangent: [dx / L, dz / L],
    segment: i - 1,
    m: s,
    length: total,
  };
}

const objectMeta = new Map((sceneDesc.objects || []).map((o) => [o.id, o]));
const views = sceneDesc.viewpoints || [];
const initial = sceneDesc.viewer?.initialView || {};
const state = {
  m: Math.min(routeLength(), Number(initial.m ?? 58)),
  bearing: Number(initial.bearing ?? 175),
  pitch: Number(initial.pitch ?? -0.09),
  zoom: 1,
  time: 10.42,
  mode: ['free', 'restoration'].includes(qs.get('mode')) ? qs.get('mode') : 'free',
  season: qs.has('spring') || qs.get('season') === 'spring' ? 'spring' : qs.get('season') === 'summer' ? 'summer' : 'summer',
  style: ['toon', 'standard', 'white'].includes(qs.get('style'))
    ? qs.get('style')
    : qs.has('white')
      ? 'white'
      : 'toon',
  styleRequested: null,
  weather: qs.get('weather') || null,
  designOverrides: {},
  paused: qs.has('still'),
  fallback: false,
  fallbackReason: null,
  ready: false,
};
state.styleRequested = state.style;

let baseMeshes = [];
const originalMaterials = new Map();
const meshLogicalId = new Map();
let toonMaterials = null;
let whiteMaterial = null;
let outlineMeshes = [];
let baseGeometryDigest = null;
let trainInfo = null;
const petalObjects = [];
let weatherGroup = null;
let dressingPlan = null;

function categoryOf(material) {
  return material?.name || material?.userData?.category || 'default';
}

function computeGeometryDigest() {
  baseRoot.updateMatrixWorld(true);
  let h = 2166136261 >>> 0;
  const mix = (arr) => {
    const b = new Uint8Array(arr.buffer,arr.byteOffset,arr.byteLength);
    for (let i=0;i<b.length;i++) {
      h ^= b[i];
      h = Math.imul(h, 16777619) >>> 0;
    }
  };
  const meshes = baseMeshes.slice().sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const mesh of meshes) {
    const g = mesh.geometry;
    mix(new Float64Array(mesh.matrixWorld.elements));
    for(const name of ['position','normal','uv','color']){
      const attr = g.getAttribute(name);
      if(attr) mix(attr.array);
    }
    const idx = g.getIndex();
    if (idx) mix(idx.array);
  }
  return h.toString(16).padStart(8, '0');
}

function indexGltfScene(root, sourceLabel) {
  root.updateMatrixWorld(true);
  const meshes = [];
  root.traverse((obj) => {
    if (!obj.isMesh) return;
    let cur = obj;
    let logicalId = null;
    while (cur) {
      const uid = cur.userData?.id;
      if (uid && objectMeta.has(uid)) {
        logicalId = uid;
        break;
      }
      if (cur.name && (objectMeta.has(cur.name) || cur.name.startsWith('building:') || cur.name.startsWith('facade:'))) {
        logicalId = cur.name;
        break;
      }
      cur = cur.parent;
    }
    if (!logicalId && obj.userData?.id) logicalId = obj.userData.id;
    obj.userData.logicalId = logicalId;
    obj.userData.sourceLabel = sourceLabel;
    meshes.push(obj);
  });
  return meshes;
}

async function loadAllGlb() {
  const loader = new GLTFLoader();
  const parse = (b64) =>
    new Promise((resolve, reject) => {
      loader.parse(base64ToArrayBuffer(b64), '', (gltf) => resolve(gltf), (err) => reject(err));
    });
  const groups = [];
  if (Array.isArray(DATA.chunks) && DATA.chunks.length) {
    for (const c of DATA.chunks) {
      const gltf = await parse(c.glbBase64);
      gltf.scene.name = `CHUNK_${c.side || c.id}`;
      baseRoot.add(gltf.scene);
      groups.push({ label: `chunk:${c.side || c.id}`, root: gltf.scene });
    }
  } else {
    if (!DATA.glbBase64) throw new Error('缺少内嵌 GLB 数据');
    const gltf = await parse(DATA.glbBase64);
    gltf.scene.name = 'GLB_ROOT';
    baseRoot.add(gltf.scene);
    groups.push({ label: 'whole', root: gltf.scene });
  }
  for (const g of groups) {
    const ms = indexGltfScene(g.root, g.label);
    for (const m of ms) {
      baseMeshes.push(m);
      if (!originalMaterials.has(m)) originalMaterials.set(m, m.material);
    }
  }
  // 统计材质类别与读取到的节点。
  baseRoot.updateMatrixWorld(true);
}

function validateTemplate(tpl) {
  if (!tpl || typeof tpl !== 'object') return '缺少风格模板对象';
  if (!tpl.palette || typeof tpl.palette !== 'object') return '风格模板缺少 palette';
  if (!tpl.shading || typeof tpl.shading !== 'object') return '风格模板缺少 shading 参数';
  return null;
}

function makeToonMaterial(orig) {
  const tpl = template;
  const cat = categoryOf(orig);
  const isGlass = cat === 'glass' || orig.transparent === true || orig.opacity < 0.99;
  const lightColor = new THREE.Color(tpl.shading.lightColor || '#fff4e2');
  const ambientColor = new THREE.Color(tpl.shading.ambientColor || '#6d7ea8');
  const fogColor = new THREE.Color(tpl.fog?.color || '#b8d7e8');
  const uniforms = {
    uLightDir: { value: sunDir.clone() },
    uLightColor: { value: new THREE.Vector3(lightColor.r, lightColor.g, lightColor.b) },
    uAmbientColor: { value: new THREE.Vector3(ambientColor.r, ambientColor.g, ambientColor.b) },
    uAmbientStrength: { value: tpl.shading.ambientStrength ?? 0.45 },
    uBands: { value: tpl.shading.bands ?? 4 },
    uRim: { value: tpl.shading.rimStrength ?? 0.12 },
    uFogColor: { value: new THREE.Vector3(fogColor.r, fogColor.g, fogColor.b) },
    uFogDensity: { value: tpl.fog?.density ?? 0.0028 },
    uOpacity: { value: isGlass ? Math.max(0.2, orig.opacity ?? 0.42) : 1.0 },
  };
  const material = new THREE.ShaderMaterial({
    uniforms,
    vertexShader: `
      attribute vec3 color;
      varying vec3 vColor;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      void main() {
        vColor = color;
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorld = wp.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: `
      uniform vec3 uLightDir;
      uniform vec3 uLightColor;
      uniform vec3 uAmbientColor;
      uniform vec3 uFogColor;
      uniform float uAmbientStrength;
      uniform float uBands;
      uniform float uRim;
      uniform float uFogDensity;
      uniform float uOpacity;
      varying vec3 vColor;
      varying vec3 vNormalW;
      varying vec3 vWorld;
      void main() {
        vec3 N = normalize(vNormalW);
        vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        float ndl = clamp(dot(N, normalize(uLightDir)), 0.0, 1.0);
        float band = floor(ndl * uBands + 0.5) / max(1.0, uBands);
        vec3 shade = uAmbientColor * uAmbientStrength + uLightColor * band;
        vec3 col = vColor * shade;
        float rim = pow(1.0 - clamp(dot(N, V), 0.0, 1.0), 2.5) * uRim;
        col += vec3(rim);
        float dist = length(cameraPosition - vWorld);
        float fog = 1.0 - exp(-uFogDensity * dist);
        col = mix(col, uFogColor, clamp(fog, 0.0, 0.85));
        gl_FragColor = vec4(col, uOpacity);
        #include <colorspace_fragment>
      }
    `,
    transparent: isGlass,
    depthWrite: !isGlass,
    side: orig.side ?? THREE.FrontSide,
  });
  material.name = 'toon:' + cat;
  return material;
}

function ensureToonMaterials() {
  const err = validateTemplate(template);
  if (err) throw new Error(err);
  if (!toonMaterials) {
    toonMaterials = new Map();
    for (const mesh of baseMeshes) {
      const orig = originalMaterials.get(mesh);
      const cat = categoryOf(orig);
      if (!toonMaterials.has(cat)) toonMaterials.set(cat, makeToonMaterial(orig));
    }
  }
  if (!whiteMaterial) {
    whiteMaterial = new THREE.MeshLambertMaterial({ color: 0xf0f1ee });
    whiteMaterial.name = 'white-model';
  }
}

function ensureOutlines() {
  if (outlineMeshes.length) return;
  const ink = template?.ink || {};
  if (!ink.outline) return;
  const width = ink.outlineWidth ?? 0.035;
  const color = new THREE.Color(ink.outlineColor || '#2f3a46');
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uWidth: { value: width },
      uColor: { value: new THREE.Vector3(color.r, color.g, color.b) },
    },
    vertexShader: `
      uniform float uWidth;
      void main() {
        vec3 p = position + normal * uWidth;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
      }
    `,
    fragmentShader: `
      uniform vec3 uColor;
      void main() {
        gl_FragColor = vec4(uColor, 1.0);
        #include <colorspace_fragment>
      }
    `,
    side: THREE.BackSide,
  });
  mat.name = 'toon:outline';
  const targets = new Set(ink.outlineTargets || ['buildingShell', 'buildingRoof']);
  for (const mesh of baseMeshes) {
    const id = mesh.userData.logicalId || '';
    const meta = objectMeta.get(id);
    const kind = meta?.kind || '';
    const cat = categoryOf(originalMaterials.get(mesh));
    let eligible = false;
    if (targets.has('buildingShell') || targets.has('buildingRoof')) {
      if (kind === 'building' && (cat === 'wall' || cat === 'roof')) eligible = true;
    }
    if (targets.has('coast') && (kind === 'coast' || kind === 'sea')) eligible = true;
    if (targets.has('rail') && kind === 'rail') eligible = true;
    if (!eligible) continue;
    const outline = new THREE.Mesh(mesh.geometry, mat);
    outline.name = 'outline:' + mesh.name;
    outline.userData.role = 'outline-helper';
    outline.position.copy(mesh.position);
    outline.quaternion.copy(mesh.quaternion);
    outline.scale.copy(mesh.scale);
    outline.frustumCulled = mesh.frustumCulled;
    mesh.parent.add(outline);
    outlineMeshes.push(outline);
  }
}

function removeOutlines() {
  for (const o of outlineMeshes) {
    if (o.parent) o.parent.remove(o);
  }
  outlineMeshes = [];
}

function applyStyle(styleName) {
  const requested = styleName;
  state.styleRequested = requested;
  let effective = requested;
  try {
    if (requested === 'toon') {
      ensureToonMaterials();
      ensureOutlines();
      for (const mesh of baseMeshes) {
        const orig = originalMaterials.get(mesh);
        mesh.material = toonMaterials.get(categoryOf(orig)) || orig;
      }
      for (const o of outlineMeshes) o.visible = true;
      scene.fog = new THREE.FogExp2(template.fog?.color || '#b8d7e8', template.fog?.density ?? 0.0028);
      scene.background = new THREE.Color(template.fog?.color || '#b8d7e8').lerp(new THREE.Color('#8fc7e8'), 0.45);
      state.fallback = false;
      clearNotice();
    } else if (requested === 'white') {
      if (!whiteMaterial) {
        whiteMaterial = new THREE.MeshLambertMaterial({ color: 0xf0f1ee });
        whiteMaterial.name = 'white-model';
      }
      removeOutlines();
      for (const mesh of baseMeshes) mesh.material = whiteMaterial;
      scene.fog = null;
      scene.background = new THREE.Color('#e4edf1');
      state.fallback = false;
      clearNotice();
    } else {
      removeOutlines();
      for (const mesh of baseMeshes) mesh.material = originalMaterials.get(mesh);
      scene.fog = null;
      scene.background = new THREE.Color('#a9d2e8');
      state.fallback = false;
      clearNotice();
    }
  } catch (err) {
    effective = 'standard';
    removeOutlines();
    for (const mesh of baseMeshes) mesh.material = originalMaterials.get(mesh);
    scene.fog = null;
    scene.background = new THREE.Color('#a9d2e8');
    state.fallback = true;
    state.fallbackReason = String(err?.message || err);
    showNotice('着色模板不可用，已退回标准材质：' + state.fallbackReason, 'warn');
  }
  state.style = effective;
  if (!sceneDesc.calibrated) {
    showNotice('未校准预览：缺少比例，仅保留相对布局，不能当作米制可走路线。', 'error');
  } else if (route && route.walkable === false) {
    showNotice('路线诊断：存在断口或未校准，不能当作连续漫步路线。', 'error');
  }
}

// ---------- 布景（花木、招牌、天气） ----------
function disposeGroup(group) {
  while (group.children.length) {
    const c = group.children.pop();
    c.traverse?.((o) => {
      if (o.geometry) o.geometry.dispose?.();
      if (o.material) {
        if (Array.isArray(o.material)) o.material.forEach((m) => m.dispose?.());
        else o.material.dispose?.();
      }
    });
  }
}

function lambert(hex, opts = {}) {
  return new THREE.MeshLambertMaterial({ color: new THREE.Color(hex), ...opts });
}

function addShadowMesh(group, id, radius, y, opacity, name) {
  const geo = new THREE.CircleGeometry(radius, 16);
  geo.rotateX(-PI / 2);
  const mesh = new THREE.Mesh(
    geo,
    new THREE.MeshBasicMaterial({ color: 0x1d2a33, transparent: true, opacity, depthWrite: false })
  );
  mesh.position.y = y;
  mesh.name = name;
  mesh.userData.itemId = id;
  group.add(mesh);
  return mesh;
}

function makeTree(item) {
  const g = new THREE.Group();
  g.name = 'dressing:' + item.id;
  g.userData = { itemId: item.id, kind: item.kind, species: item.species, state: item.state, source: item.source, ruleId: item.ruleId };
  g.position.set(...item.position);
  g.rotation.y = item.rotationY || 0;
  g.scale.setScalar(item.scale || 1);
  const trunkMat = lambert('#6f4d3c');
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.17, 2.5, 7), trunkMat);
  trunk.position.y = 1.25;
  trunk.name = `trunk:${item.id}`;
  g.add(trunk);
  const branchMat = lambert('#76513e');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + 0.4;
    const br = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.07, 1.6, 5), branchMat);
    br.position.set(Math.cos(a) * 0.45, 2.65 + (i % 2) * 0.25, Math.sin(a) * 0.45);
    br.rotation.set(Math.sin(a) * 0.65, 0, -Math.cos(a) * 0.65);
    br.name = `branch:${item.id}:${i}`;
    g.add(br);
  }
  const bloom = item.state === 'bloom';
  const crownMat = lambert(bloom ? item.bloomColor : item.foliageColor);
  const clusters = bloom
    ? [
        [0, 3.35, 0, 1.2],
        [0.85, 3.05, 0.25, 0.92],
        [-0.8, 3.1, -0.2, 0.88],
        [0.1, 3.05, 0.85, 0.82],
        [-0.15, 3.15, -0.78, 0.78],
      ]
    : [
        [0, 3.35, 0, 1.12],
        [0.8, 3.05, 0.2, 0.86],
        [-0.75, 3.1, -0.2, 0.84],
        [0.1, 3.05, 0.78, 0.78],
      ];
  clusters.forEach(([x, y, z, r], i) => {
    const c = new THREE.Mesh(new THREE.IcosahedronGeometry(r, 1), crownMat);
    c.position.set(x, y, z);
    c.name = bloom ? `bloom:${item.id}:crown-${i}` : `foliage:${item.id}:crown-${i}`;
    c.castShadow = false;
    g.add(c);
  });
  addShadowMesh(g, item.id, 1.35, 0.025, 0.16, `shadow-base:${item.id}`);
  if (bloom && item.bloomShadow) addShadowMesh(g, item.id, 1.15, 0.03, 0.16, `bloom-shadow:${item.id}`);
  if (bloom && item.petals) {
    const count = 28;
    const pos = new Float32Array(count * 3);
    const phases = [];
    let seed = item.id.split('').reduce((s, ch) => (s * 31 + ch.charCodeAt(0)) >>> 0, 7);
    const rnd = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < count; i++) {
      const a = rnd() * PI * 2;
      const rr = Math.sqrt(rnd()) * 1.45;
      pos[i * 3] = Math.cos(a) * rr;
      pos[i * 3 + 1] = 2.2 + rnd() * 1.8;
      pos[i * 3 + 2] = Math.sin(a) * rr;
      phases.push(rnd() * 2.5);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({ color: new THREE.Color(item.bloomColor), size: 0.075, transparent: true, opacity: 0.92 })
    );
    pts.name = `petals:${item.id}`;
    pts.userData.basePositions = new Float32Array(pos);
    pts.userData.phases = phases;
    pts.userData.itemId = item.id;
    g.add(pts);
    petalObjects.push(pts);
  }
  return g;
}

function makeShrub(item) {
  const g = new THREE.Group();
  g.name = 'dressing:' + item.id;
  g.userData = { itemId: item.id, kind: item.kind, species: item.species, state: item.state, source: item.source, ruleId: item.ruleId };
  g.position.set(...item.position);
  g.rotation.y = item.rotationY || 0;
  g.scale.setScalar((item.scale || 1) * 0.9);
  const leafMat = lambert(item.foliageColor);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * PI * 2;
    const leaf = new THREE.Mesh(new THREE.SphereGeometry(0.42, 8, 6), leafMat);
    leaf.scale.set(1.1, 0.55, 0.9);
    leaf.position.set(Math.cos(a) * 0.42, 0.36 + (i % 2) * 0.12, Math.sin(a) * 0.42);
    leaf.name = `foliage:${item.id}:leaf-${i}`;
    g.add(leaf);
  }
  const stemMat = lambert('#467443');
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * PI * 2 + 0.3;
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.035, 0.85, 5), stemMat);
    stem.position.set(Math.cos(a) * 0.2, 0.62, Math.sin(a) * 0.2);
    stem.name = `stem:${item.id}:${i}`;
    g.add(stem);
  }
  addShadowMesh(g, item.id, 0.85, 0.02, 0.14, `shadow-base:${item.id}`);
  if (item.state === 'bloom') {
    const bloomMat = lambert(item.bloomColor);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * PI * 2 + 0.2;
      const r = i === 0 ? 0 : 0.28;
      const cluster = new THREE.Mesh(new THREE.IcosahedronGeometry(i === 0 ? 0.27 : 0.21, 1), bloomMat);
      cluster.position.set(Math.cos(a) * r, 0.92 + (i % 2) * 0.1, Math.sin(a) * r);
      cluster.name = `bloom:${item.id}:cluster-${i}`;
      g.add(cluster);
    }
    if (item.bloomShadow) addShadowMesh(g, item.id, 0.7, 0.028, 0.12, `bloom-shadow:${item.id}`);
  }
  return g;
}

function makeSign(item) {
  const g = new THREE.Group();
  g.name = 'prop:' + item.id;
  g.userData = { itemId: item.id, kind: item.kind, label: item.label, source: 'design-specified' };
  g.position.set(...item.position);
  const post = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 1.6, 6), lambert('#6b5845'));
  post.position.y = 0.8;
  post.name = `prop-post:${item.id}`;
  g.add(post);
  const board = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.05), lambert('#e5c888'));
  board.position.y = 1.45;
  board.rotation.y = 0.5;
  board.name = `prop-board:${item.id}`;
  g.add(board);
  return g;
}

function dressingSummary() {
  const names = [];
  let bloomNodes = 0,
    petalNodes = 0,
    bloomShadows = 0,
    propNodes = 0,
    plantGroups = 0,
    weatherNodes = 0;
  dressingRoot.traverse((o) => {
    if (o.name) names.push(o.name);
    if (o.name?.startsWith('bloom:')) bloomNodes++;
    if (o.name?.startsWith('petals:')) petalNodes++;
    if (o.name?.startsWith('bloom-shadow:')) bloomShadows++;
    if (o.name?.startsWith('prop:')) propNodes++;
    if (o.name?.startsWith('dressing:')) plantGroups++;
    if (o.name?.startsWith('weather:')) weatherNodes++;
  });
  return {
    mode: state.mode,
    season: state.season,
    weather: activeWeather(),
    items: (dressingPlan?.items || []).map((i) => ({ id: i.id, kind: i.kind, species: i.species, state: i.state, source: i.source, ruleId: i.ruleId })),
    optionalItems: (dressingPlan?.optionalItems || []).map((i) => ({ id: i.id, label: i.label, active: isOptionalActive(i) })),
    plantGroups,
    bloomNodes,
    petalNodes,
    bloomShadows,
    propNodes,
    weatherNodes,
    meshCount: countMeshes(dressingRoot),
  };
}
function countMeshes(root) {
  let n = 0;
  root.traverse((o) => {
    if (o.isMesh || o.isPoints) n++;
  });
  return n;
}
function isOptionalActive(item) {
  if (Object.prototype.hasOwnProperty.call(state.designOverrides, item.id)) return !!state.designOverrides[item.id];
  return !!item.enabledByDefault;
}
function activeWeather() {
  const plan = dressingPlansFor();
  const opts = plan?.weather?.options || ['clear'];
  if (state.weather && opts.includes(state.weather)) return state.weather;
  return plan?.weather?.mode || opts[0] || 'clear';
}
function dressingPlansFor() {
  return DATA.dressingPlans?.modes?.[state.mode]?.[state.season] || null;
}

function rebuildDressing() {
  disposeGroup(dressingRoot);
  petalObjects.length = 0;
  weatherGroup = null;
  dressingPlan = dressingPlansFor();
  if (!dressingPlan) return;
  for (const item of dressingPlan.items || []) {
    const g = item.kind === 'shrub' ? makeShrub(item) : makeTree(item);
    dressingRoot.add(g);
  }
  for (const item of dressingPlan.optionalItems || []) {
    if (!isOptionalActive(item)) continue;
    if (item.kind === 'sign' || item.kind === 'prop' || item.kind === 'bench') {
      dressingRoot.add(makeSign(item));
    }
  }
  const w = activeWeather();
  if (w && w !== 'clear' && w !== 'breeze') {
    weatherGroup = new THREE.Group();
    weatherGroup.name = `weather:${w}`;
    const count = w === 'rain' ? 80 : 24;
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions[i * 3] = (i * 37 % 60) - 30;
      positions[i * 3 + 1] = 2 + ((i * 17) % 12);
      positions[i * 3 + 2] = (i * 23 % 80) - 50;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const pts = new THREE.Points(
      geo,
      new THREE.PointsMaterial({
        color: w === 'rain' ? 0xcfe5ef : 0xf2f6f7,
        size: w === 'rain' ? 0.12 : 2.4,
        transparent: true,
        opacity: w === 'rain' ? 0.55 : 0.16,
        depthWrite: false,
      })
    );
    weatherGroup.add(pts);
    dressingRoot.add(weatherGroup);
  }
}

function updatePetals(time) {
  for (const pts of petalObjects) {
    const pos = pts.geometry.getAttribute('position');
    const base = pts.userData.basePositions;
    const phases = pts.userData.phases;
    for (let i = 0; i < phases.length; i++) {
      const fall = (phases[i] + time * 0.45) % 2.2;
      pos.array[i * 3] = base[i * 3] + Math.sin(time * 0.8 + phases[i] * 3.1) * 0.16;
      pos.array[i * 3 + 1] = 4.0 - fall;
      pos.array[i * 3 + 2] = base[i * 3 + 2] + Math.cos(time * 0.7 + phases[i] * 2.3) * 0.12;
    }
    pos.needsUpdate = true;
  }
}

// ---------- 列车演示（仅当输入有轨道时存在） ----------
function buildTrain() {
  const crossing = sceneDesc.railCrossing;
  const rails = sceneDesc.rails || [];
  if (!crossing || !rails.length) return null;
  const rail = rails.find((r) => r.id === crossing.railId) || rails[0];
  if (!rail || rail.points.length < 2) return null;
  const dist = [0];
  for (let i = 1; i < rail.points.length; i++)
    dist.push(dist[i - 1] + Math.hypot(rail.points[i][0] - rail.points[i - 1][0], rail.points[i][1] - rail.points[i - 1][1]));
  const anchor = crossing.anchor;
  let mAnchor = 0,
    best = Infinity;
  for (let i = 1; i < rail.points.length; i++) {
    const a = rail.points[i - 1],
      b = rail.points[i];
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const L2 = dx * dx + dz * dz || 1;
    const t = Math.max(0, Math.min(1, ((anchor[0] - a[0]) * dx + (anchor[2] - a[1]) * dz) / L2));
    const px = a[0] + dx * t,
      pz = a[1] + dz * t;
    const d = Math.hypot(anchor[0] - px, anchor[2] - pz);
    if (d < best) {
      best = d;
      mAnchor = dist[i - 1] + t * (dist[i] - dist[i - 1]);
    }
  }
  const group = new THREE.Group();
  group.name = 'train:group';
  const railY = [];
  let minY = Infinity;
  for (const p of rail.points) {
    const hit = raycastAt(p[0], p[1]);
    const y = hit?.y ?? anchor[1];
    railY.push(y);
    if (y < minY) minY = y;
  }
  const cars = [];
  for (let k = 0; k < 2; k++) {
    const car = new THREE.Group();
    car.name = `train:car-${k + 1}`;
    const body = new THREE.Mesh(new THREE.BoxGeometry(2.2, 2.7, 8.0), lambert(k === 0 ? '#e9e2c9' : '#dce7d6'));
    body.position.y = 1.55;
    car.add(body);
    const stripe = new THREE.Mesh(new THREE.BoxGeometry(2.24, 0.42, 8.04), lambert('#2f7a63'));
    stripe.position.y = 1.25;
    car.add(stripe);
    for (let w = -2.6; w <= 2.6; w += 1.3) {
      const win = new THREE.Mesh(new THREE.BoxGeometry(2.25, 0.72, 0.8), lambert('#587b8a'));
      win.position.set(0, 2.2, w);
      car.add(win);
    }
    car.userData.role = 'train-car';
    group.add(car);
    cars.push(car);
  }
  runtimeRoot.add(group);
  return { group, cars, rail, railY, dist, total: dist.at(-1), mAnchor, crossing };
}
function updateTrain(time) {
  if (!trainInfo) return;
  const { group, cars, rail, railY, dist, total, mAnchor, crossing } = trainInfo;
  const demo = crossing.demo;
  const period = demo.periodSeconds || 30;
  const lap = Math.floor(time / period);
  const phase = time - lap * period;
  const direction = lap % 2 === 0 ? 1 : -1;
  const offset = direction * (phase - demo.passTimeSeconds) * demo.speedMetresPerSecond;
  const sampleAt = (m) => {
    if (m < 0 || m > total) return null;
    let i = 1;
    while (i < rail.points.length - 1 && m > dist[i]) i++;
    const a = rail.points[i - 1],
      b = rail.points[i];
    const span = dist[i] - dist[i - 1] || 1;
    const t = Math.min(1, Math.max(0, (m - dist[i - 1]) / span));
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const L = Math.hypot(dx, dz) || 1;
    const y = (railY[i - 1] ?? crossing.anchor[1]) + ((railY[i] ?? crossing.anchor[1]) - (railY[i - 1] ?? crossing.anchor[1])) * t;
    return { x: a[0] + dx * t, y, z: a[1] + dz * t, tx: dx / L, tz: dz / L };
  };
  let visibleCount = 0;
  cars.forEach((car, k) => {
    const m = mAnchor + offset + (k === 0 ? -4.4 : 4.4) * direction;
    const p = sampleAt(m);
    if (!p) {
      car.visible = false;
      return;
    }
    car.visible = true;
    car.position.set(p.x, p.y + 0.05, p.z);
    car.rotation.y = Math.atan2(p.tx, p.tz);
    visibleCount++;
  });
  group.userData.visibleCars = visibleCount;
}

function raycastAt(x, z) {
  baseRoot.updateMatrixWorld(true);
  const ray = new THREE.Raycaster(new THREE.Vector3(x, 200, z), new THREE.Vector3(0, -1, 0), 0, 1000);
  const hits = ray.intersectObjects(baseMeshes, false);
  if (!hits.length) return null;
  return { y: hits[0].point.y, logicalId: hits[0].object.userData.logicalId || null, material: categoryOf(hits[0].object.material) };
}

// ---------- 相机、移动与绘制 ----------
function setCamera() {
  const p = routeAt(state.m);
  camera.position.set(p.x, p.y + 1.64, p.z);
  camera.rotation.set(state.pitch, PI - (state.bearing - 180) * rad, 0, 'YXZ');
  const aspect = el('view').clientWidth / Math.max(1, el('view').clientHeight);
  camera.aspect = aspect;
  camera.fov = (aspect < 1 ? 78 : 56) / state.zoom;
  camera.updateProjectionMatrix();
}

function draw() {
  setCamera();
  updateTrain(state.time);
  updatePetals(state.time);
  scene.updateMatrixWorld(true);
  renderer.info.reset();
  renderer.render(scene, camera);
  updateHud();
}

function updateHud() {
  const p = routeAt(state.m);
  el('place').textContent = `${sceneDesc.title || sceneDesc.mapId || ''} · ${state.mode === 'free' ? '自由演绎' : '还原模式'} · ${state.season === 'spring' ? '春' : '夏'}`;
  el('distance').textContent = `${state.m.toFixed(1)} / ${routeLength().toFixed(1)} m · 地面 ${p.y.toFixed(2)} m · ${Math.round((state.bearing % 360 + 360) % 360)}°`;
  const seek = el('seek');
  seek.max = String(routeLength());
  seek.value = String(state.m);
}

function resize() {
  const canvas = el('view');
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  renderer.setPixelRatio(dpr);
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  setCamera();
}
window.addEventListener('resize', () => {
  resize();
  if (state.ready) draw();
});

// 控件
const controls = el('controls');
function addButton(label, onClick, isActive) {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = () => {
    onClick();
    if (state.ready && state.paused) draw();
  };
  b.dataset.active = isActive ? '1' : '0';
  controls.appendChild(b);
  return b;
}
const uiRefs = {};
function buildUi() {
  el('title').textContent = '彼方 · ' + (sceneDesc.title || sceneDesc.mapId || '查看器');
  el('subtitle').textContent = `${sceneDesc.mapId || ''} · 几何与布景分离 · Node 独立验证件（非 Unity 导出）`;
  if (!sceneDesc.calibrated) el('subtitle').textContent += ' · 未校准预览';
  const styleBox = document.createElement('span');
  styleBox.style.display = 'inline-flex';
  styleBox.style.gap = '4px';
  controls.appendChild(styleBox);
  for (const [id, label] of [['toon', '模板'], ['standard', '标准材质'], ['white', '白模']]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.style = id;
    b.onclick = () => {
      setState({ style: id });
    };
    styleBox.appendChild(b);
    uiRefs['style-' + id] = b;
  }
  const modeBox = document.createElement('span');
  modeBox.style.display = 'inline-flex';
  modeBox.style.gap = '4px';
  controls.appendChild(modeBox);
  for (const [id, label] of [['restoration', '还原'], ['free', '自由演绎']]) {
    const b = document.createElement('button');
    b.textContent = label;
    b.dataset.mode = id;
    b.onclick = () => setState({ mode: id });
    modeBox.appendChild(b);
    uiRefs['mode-' + id] = b;
  }
  const seasonSel = document.createElement('select');
  for (const [v, l] of [['spring', '春'], ['summer', '夏']]) {
    const o = document.createElement('option');
    o.value = v;
    o.textContent = l;
    seasonSel.appendChild(o);
  }
  seasonSel.onchange = () => setState({ season: seasonSel.value });
  controls.appendChild(seasonSel);
  uiRefs.season = seasonSel;
  const weatherSel = document.createElement('select');
  weatherSel.onchange = () => setState({ weather: weatherSel.value });
  controls.appendChild(weatherSel);
  uiRefs.weather = weatherSel;
  const extraBox = document.createElement('span');
  extraBox.id = 'designItems';
  extraBox.style.display = 'inline-flex';
  extraBox.style.gap = '6px';
  extraBox.style.flexWrap = 'wrap';
  controls.appendChild(extraBox);
  uiRefs.designItems = extraBox;
  for (let i = 0; i < views.length; i++) {
    const v = views[i];
    const b = document.createElement('button');
    b.textContent = `视点${i + 1}`;
    b.title = v.name || '';
    b.onclick = () => {
      state.m = Math.min(routeLength(), Math.max(0, v.m));
      state.bearing = v.bearingDeg ?? state.bearing;
      if (state.paused) draw();
    };
    controls.appendChild(b);
  }
  el('seek').max = String(routeLength());
  el('seek').addEventListener('input', () => {
    state.m = Number(el('seek').value);
    if (state.paused) draw();
  });
}
function syncUi() {
  for (const id of ['toon', 'standard', 'white']) {
    if (uiRefs['style-' + id]) uiRefs['style-' + id].classList.toggle('active', state.style === id);
  }
  for (const id of ['restoration', 'free']) {
    if (uiRefs['mode-' + id]) uiRefs['mode-' + id].classList.toggle('active', state.mode === id);
  }
  if (uiRefs.season) uiRefs.season.value = state.season;
  const opts = dressingPlan?.weather?.options || ['clear'];
  const w = activeWeather();
  if (uiRefs.weather) {
    uiRefs.weather.innerHTML = '';
    for (const o of opts) {
      const opt = document.createElement('option');
      opt.value = o;
      opt.textContent = o;
      uiRefs.weather.appendChild(opt);
    }
    uiRefs.weather.value = w;
  }
  if (uiRefs.designItems) {
    uiRefs.designItems.innerHTML = '';
    for (const item of dressingPlan?.optionalItems || []) {
      const lab = document.createElement('label');
      const cb = document.createElement('input');
      cb.type = 'checkbox';
      cb.checked = isOptionalActive(item);
      cb.onchange = () => setState({ designItem: { id: item.id, enabled: cb.checked } });
      lab.appendChild(cb);
      lab.appendChild(document.createTextNode(item.label || item.id));
      uiRefs.designItems.appendChild(lab);
    }
  }
}

function setState(patch = {}) {
  let dressingDirty = false;
  if (patch.mode && patch.mode !== state.mode) {
    state.mode = patch.mode;
    dressingDirty = true;
  }
  if (patch.season && patch.season !== state.season) {
    state.season = patch.season;
    dressingDirty = true;
  }
  if (patch.weather && patch.weather !== state.weather) {
    state.weather = patch.weather;
    dressingDirty = true;
  }
  if (patch.designItem) {
    state.designOverrides[patch.designItem.id] = !!patch.designItem.enabled;
    dressingDirty = true;
  }
  if (patch.paused !== undefined) state.paused = !!patch.paused;
  if (patch.m !== undefined) state.m = Math.min(routeLength(), Math.max(0, Number(patch.m)));
  if (patch.bearing !== undefined) state.bearing = Number(patch.bearing);
  if (patch.pitch !== undefined) state.pitch = Number(patch.pitch);
  if (patch.zoom !== undefined) state.zoom = Number(patch.zoom);
  if (patch.time !== undefined) state.time = Number(patch.time);
  if (dressingDirty) rebuildDressing();
  if (patch.style && patch.style !== state.styleRequested) applyStyle(patch.style);
  else if (patch.style === state.styleRequested && state.fallback) applyStyle(patch.style);
  syncUi();
  if (state.ready) draw();
  return info();
}

function keyboardInput(dt) {
  const keys = keyboardInput.keys;
  const speed = keys.has('ShiftLeft') || keys.has('ShiftRight') ? 7.3 : 4.41;
  if (keys.has('KeyW') || keys.has('ArrowUp') || buttons.has('forward')) state.m = Math.min(routeLength(), state.m + speed * dt);
  if (keys.has('KeyS') || keys.has('ArrowDown') || buttons.has('back')) state.m = Math.max(0, state.m - speed * dt);
  const turn = 86;
  if (keys.has('KeyA') || keys.has('ArrowLeft')) state.bearing = (state.bearing - turn * dt + 360) % 360;
  if (keys.has('KeyD') || keys.has('ArrowRight')) state.bearing = (state.bearing + turn * dt) % 360;
}
keyboardInput.keys = new Set();
const buttons = new Set();
for (const key of ['forward','back']) {
  const b = el(key);
  b.onpointerdown = e => {
    b.setPointerCapture(e.pointerId);
    buttons.add(key);
  };
  b.onlostpointercapture = b.onpointercancel = b.onpointerup = () => buttons.delete(key);
}
const view = el('view');
let drag=null;
view.onpointerdown = e => {
  if(drag || e.button!==0) return;
  view.setPointerCapture(e.pointerId);
  drag={id:e.pointerId,x:e.clientX,y:e.clientY};
};
view.onpointermove=e=>{
  if (drag?.id!==e.pointerId) return;
  state.bearing=(state.bearing+(e.clientX-drag.x)*.228+360)%360;
  state.pitch=Math.min(1.27,Math.max(-1.33,state.pitch-(e.clientY-drag.y)*.004));
  drag.x=e.clientX;drag.y=e.clientY;
  if (state.paused) draw();
};
view.onlostpointercapture=view.onpointerup=view.onpointercancel=e=>{if(drag?.id===e.pointerId)drag=null};
function releaseInput(){
  keyboardInput.keys.clear();
  buttons.clear();
  drag=null;
}
window.addEventListener('blur',releaseInput);
document.addEventListener('visibilitychange',()=>{if(document.hidden)releaseInput()});
window.addEventListener('keydown', (e) => {
  if (e.repeat || e.target?.matches?.('input,select,textarea')) return;
  keyboardInput.keys.add(e.code);
  if (e.code === 'KeyR') {
    state.bearing = 175;
    state.pitch = -0.09;
  } else if (e.code === 'KeyB') {
    setState({ style: state.style === 'white' ? 'toon' : 'white' });
  } else if (e.code === 'KeyJ') {
    setState({ season: state.season === 'spring' ? 'summer' : 'spring' });
  } else if (e.code === 'KeyH') {
    document.body.classList.toggle('clean');
  } else if (e.code === 'KeyP') {
    state.paused = !state.paused;
  } else if (e.code >= 'Digit1' && e.code <= 'Digit5') {
    const v = views[Number(e.code.slice(5)) - 1];
    if (v) {
      state.m = Math.min(routeLength(), Math.max(0, v.m));
      state.bearing = v.bearingDeg ?? state.bearing;
      if (state.paused) draw();
    }
  }
});
window.addEventListener('keyup', (e) => keyboardInput.keys.delete(e.code));

function info() {
  const p = routeAt(state.m);
  return {
    mapId: sceneDesc.mapId || null,
    m: state.m,
    bearing: state.bearing,
    pitch: state.pitch,
    time: state.time,
    zoom: state.zoom,
    mode: state.mode,
    season: state.season,
    style: state.style,
    styleRequested: state.styleRequested,
    fallback: state.fallback,
    fallbackReason: state.fallbackReason,
    weather: activeWeather(),
    weatherOptions: dressingPlan?.weather?.options || ['clear'],
    designOverrides: { ...state.designOverrides },
    eye: camera.position.toArray(),
    eyeHeight: 1.64,
    routeGroundY: p.y,
    rotation: [camera.rotation.x, camera.rotation.y, camera.rotation.z],
    fov: camera.fov,
    aspect: camera.aspect,
    paused: state.paused,
    browser: navigator.userAgent,
    uncalibrated: !sceneDesc.calibrated,
    route: {
      id: route?.id || null,
      length: route?.length || 0,
      walkable: route?.walkable ?? null,
      calibrated: route?.calibrated ?? sceneDesc.calibrated,
      connected: route?.connected ?? null,
      breaks: route?.breaks || [],
    },
    baseObjectIds: baseMeshes.map((m) => m.userData.logicalId).filter((v, i, a) => v && a.indexOf(v) === i).sort(),
    baseMeshCount: baseMeshes.length,
    baseGeometryDigest: baseGeometryDigest || (baseGeometryDigest = computeGeometryDigest()),
    outlineCount: outlineMeshes.length,
    triangles: renderer.info.render.triangles,
    calls: renderer.info.render.calls,
    hasTrain: !!trainInfo,
    trainVisibleCars: trainInfo?.group.userData.visibleCars ?? 0,
    dressing: dressingSummary(),
    objectsMetaCount: (sceneDesc.objects || []).length,
  };
}

function inspectObject(id) {
  baseRoot.updateMatrixWorld(true);
  const meshes = baseMeshes.filter((m) => m.userData.logicalId === id);
  if (!meshes.length) return null;
  const meta = objectMeta.get(id) || null;
  const result = { id, meta, meshes: [] };
  for (const mesh of meshes) {
    const g = mesh.geometry;
    const attrs = g.getAttribute('position');
    const color = g.getAttribute('color');
    const normal = g.getAttribute('normal');
    const uv = g.getAttribute('uv');
    g.computeBoundingBox();
    const bb = g.boundingBox;
    result.meshes.push({
      name: mesh.name,
      materialName: mesh.material?.name || null,
      attributes: { position: !!attrs, normal: !!normal, uv: !!uv, color: !!color },
      vertexCount: attrs?.count || 0,
      indexCount: g.getIndex()?.count || 0,
      colorSample: color ? [color.getX(0), color.getY(0), color.getZ(0)] : null,
      bbox: { min: bb.min.toArray(), max: bb.max.toArray() },
      transparent: !!mesh.material?.transparent,
      opacity: mesh.material?.opacity ?? 1,
      texturePresent: !!mesh.material?.map,
    });
  }
  return result;
}

function snapshot() {
  const allBase = [];
  for (const mesh of baseMeshes) {
    const g = mesh.geometry;
    allBase.push({
      logicalId: mesh.userData.logicalId || null,
      material: mesh.material?.name || null,
      materialUuid: mesh.material?.uuid || null,
      vertexColors: !!mesh.material?.vertexColors || categoryOf(mesh.material)?.startsWith('toon'),
      transparent: !!mesh.material?.transparent,
    });
  }
  return {
    info: info(),
    materials: allBase.slice(0, 12),
    baseGeometryDigest: computeGeometryDigest(),
    baseMeshCount: baseMeshes.length,
    baseMeshesByLogicalId: info().baseObjectIds.length,
    fog: scene.fog ? { type: scene.fog.type, density: scene.fog.density, color: scene.fog.color.getHexString() } : null,
    background: scene.background?.getHexString?.() || null,
    dressings: dressingSummary(),
  };
}

function pose(pos = state.m, t = state.time, az = 175, elevation = -0.09, up = 0, season = 0, white = 0, mag = 1) {
  state.m = Math.min(routeLength(), Math.max(0, Number(pos)));
  state.time = Number(t);
  state.bearing = Number(az);
  state.pitch = Number(elevation);
  state.zoom = Number(mag);
  const nextSeason = Number(season) > 0.5 ? 'spring' : 'summer';
  if (nextSeason !== state.season) {
    state.season = nextSeason;
    rebuildDressing();
  }
  if (Number(white) > 0.5) applyStyle('white');
  else if (state.style === 'white') applyStyle('toon');
  syncUi();
  draw();
  return info();
}

async function boot() {
  resize();
  buildUi();
  try {
    await loadAllGlb();
    baseGeometryDigest = computeGeometryDigest();
    trainInfo = buildTrain();
    rebuildDressing();
    if (state.style === 'white') applyStyle('white');
    else applyStyle(state.style);
    syncUi();
    draw();
    state.ready = true;
    document.body.classList.add('ready');
    if (qs.has('clean')) document.body.classList.add('clean');
    if (qs.has('test')) {
      window.demo = {
        pose,
        setState,
        info,
        snapshot,
        inspectObject,
        raycastHeight: (x, z) => raycastAt(x, z),
        listBaseObjects: () => info().baseObjectIds,
        listDressing: () => dressingSummary(),
        setDesignItem: (id, enabled) => setState({ designItem: { id, enabled } }),
        setWeather: (w) => setState({ weather: w }),
        setStyle: (s) => setState({ style: s }),
        setMode: (m) => setState({ mode: m }),
        setSeason: (s) => setState({ season: s }),
        rendererInfo: () => ({ triangles: renderer.info.render.triangles, calls: renderer.info.render.calls }),
      };
    }
    if (!state.paused) {
      let prev = performance.now();
      const run = (now) => {
        const dt = Math.min(0.1, Math.max(0, (now - prev) * 0.001));
        prev = now;
        keyboardInput(dt);
        if(!state.paused) state.time += dt;
        draw();
        requestAnimationFrame(run);
      };
      requestAnimationFrame(run);
    }
  } catch (err) {
    document.body.classList.remove('ready');
    const loading = el('loading');
    if (loading) loading.textContent = '启动失败：' + (err?.message || err);
    showNotice('启动失败：' + (err?.message || err), 'error');
    if (qs.has('test')) {
      window.demo = { error: String(err?.stack || err) };
    }
  }
}
boot();
