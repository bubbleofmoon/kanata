// 日坂正式生产候选：离线单文件浏览器应用入口。
// 原生 JS + Three.js r180；所有运行所需数据均由构建内嵌，不请求外部网络。

import * as THREE from 'three';
import { buildLocalScene } from './scene-builder.js';
import { ORIGIN, samplePolyline, makeTerrainSampler } from './geo.js';
import {
  createStreetState,
  resetStreetState,
  applyStreetInput,
  applyLookDelta,
  recenterState,
  jumpToViewState,
  nearestViewIndex,
  cameraPoseFor,
  clampMileage,
} from './street-state.js';
import { createMapTransform, pickRouteMileage } from './map-model.js';
import {
  createInputState,
  getInputFlags,
  pressMovePointer,
  releasePointer,
  startLookPointer,
  moveLookPointer,
  startGlobalDrag,
  moveGlobalDrag,
  stopAllInput,
  clearKeys,
  KEY_BINDINGS,
  KEYMAP_HELP,
} from './input-state.js';
import { MATERIAL_CATALOG } from './materials-catalog.js';

const DEG = Math.PI / 180;
const $ = (id) => document.getElementById(id);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const easeInOut = (t) => t * t * (3 - 2 * t);
const easeOut = (t) => 1 - (1 - t) * (1 - t);

function setHidden(el, hidden) {
  if (!el) return;
  el.hidden = !!hidden;
}

function parseEmbeddedData() {
  const modelNode = $('kanata-model');
  const legalNode = $('legal-data');
  const earthNode = $('earth-texture-b64');
  const model = JSON.parse(modelNode.textContent);
  const legal = legalNode ? JSON.parse(legalNode.textContent) : {};
  const earthBase64 = earthNode ? earthNode.textContent.trim() : '';
  return { model, legal, earthBase64 };
}

function createApp(env) {
  const { model, legal, earthBase64 } = env;
  const params = new URLSearchParams(location.search);
  const prefersReduced = () =>
    params.get('reduced') === '1' ||
    (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);

  const app = {
    model,
    legal,
    earthBase64,
    params,
    // 运行时状态
    state: 'loading', // loading | globe | flying | street | error
    mode: params.get('mode') === 'white' ? 'white' : 'summer',
    quality: params.get('quality') === 'low' ? 'low' : 'high',
    street: createStreetState(model.route, model.route.views, model.meta.camera),
    simTime: Number.isFinite(Number(params.get('t'))) && params.has('t') ? Number(params.get('t')) : 0,
    timeLocked: params.has('still') || params.has('t'),
    reducedMotion: prefersReduced(),
    fakeLoadError: params.get('simulate') === 'load-error',
    input: createInputState(),
    globe: { distance: 2.8, selected: false, drag: null, markerFrontness: 0, markerVisible: false },
    flight: null,
    flightSnapshot: null,
    activeDialog: null,
    lastFocus: null,
    mapCollapsed: false,
    mapPointer: null,
    lastMapDraw: 0,
    lastCrossingState: null,
    // 渲染对象
    renderer: null,
    gl: null,
    local: null,
    camera: null,
    globeScene: null,
    globeCamera: null,
    globeGroup: null,
    globeMarker3d: null,
    globeQ0: null,
    markerVector: null,
    earthTextureReady: false,
    renderStats: { frames: 0, lastFrameMs: 0 },
    // 计数器与诊断
    entryCount: 0,
    exitCount: 0,
    cancelCount: 0,
    error: null,
    initStart: performance.now(),
    firstFrameTime: null,
    lastTimestamp: null,
    animHandle: null,
    domBound: false,
    mapModel: null,
    softErrors: [],
    consoleErrors: [],
  };

  // ---------------------------------------------------------------------
  // DOM 静态内容
  function buildHelpContent() {
    const dl = $('help-key-list');
    dl.textContent = '';
    for (const item of KEYMAP_HELP) {
      const dt = document.createElement('dt');
      dt.textContent = item.keys;
      const dd = document.createElement('dd');
      dd.textContent = item.action;
      dl.append(dt, dd);
    }
  }

  function makeLink(text, href) {
    const a = document.createElement('a');
    a.textContent = text;
    a.href = href;
    a.target = '_blank';
    a.rel = 'noopener noreferrer';
    return a;
  }

  function buildSourcesContent() {
    const root = $('sources-content');
    root.textContent = '';
    const intro = document.createElement('p');
    intro.textContent =
      '本页所有几何、材质、时间线与动画均为本项目独立实装；开放数据保留各自许可，不并入项目许可。运行时不请求地图服务、街景或外部素材。';
    root.append(intro);

    const boundary = document.createElement('div');
    boundary.className = 'art-boundary';
    boundary.innerHTML =
      '<p><strong>来源与艺术演绎边界：</strong>道路与铁路折线、海岸线来自 OpenStreetMap；建筑底面与属性高度来自镰仓市 PLATEAU 2024 LOD1；地形来自神奈川县 2021 地形格网；地球底图来自 Natural Earth I。窗、窗框、窗帘、屋檐、落水管、挡墙、绣球、行道树、售货机、自行车、标牌、电线杆与线缆、道口信号与栏杆、绿白电车、海面、远岛和天空均为程序规则或艺术演绎。</p>';
    root.append(boundary);

    const rules = document.createElement('div');
    rules.className = 'source-item';
    const rulesTitle = document.createElement('h4');
    rulesTitle.textContent = '生成规则与人工覆盖';
    rules.append(rulesTitle);
    const rulesP = document.createElement('p');
    rulesP.textContent = Object.values(model.rules)
      .map((r) => `${r.id}`)
      .join(' · ');
    rules.append(rulesP);
    if (model.overrides.applied.length) {
      const ovP = document.createElement('p');
      ovP.textContent =
        '当前生效的人工覆盖：' +
        model.overrides.applied
          .map((o) => `${o.target}.${o.slot} → ${o.material}（原规则 ${o.previousMaterial}）`)
          .join('；');
      rules.append(ovP);
    }
    root.append(rules);

    const dataHeading = document.createElement('h3');
    dataHeading.textContent = '数据来源、版本、范围与许可';
    root.append(dataHeading);
    for (const s of model.sources) {
      const item = document.createElement('div');
      item.className = 'source-item';
      const h4 = document.createElement('h4');
      h4.textContent = `${s.source} · ${s.id}`;
      item.append(h4);
      const lines = [
        ['版本', s.version],
        ['范围', s.scope],
        ['许可', s.license],
        ['署名', s.attribution],
        ['取得方式', s.retrieval],
        ['加工说明', s.processing],
        ['SHA-256', s.sha256],
      ];
      for (const [label, value] of lines) {
        const p = document.createElement('p');
        p.textContent = `${label}：${value}`;
        item.append(p);
      }
      const links = document.createElement('p');
      if (s.sourceUrl) links.append('来源：', makeLink(s.sourceUrl, s.sourceUrl), ' ');
      if (s.licenseUrl) links.append('许可：', makeLink(s.licenseUrl, s.licenseUrl));
      item.append(links);
      root.append(item);
    }

    const rawHeading = document.createElement('h3');
    rawHeading.textContent = '原始资料接收状态';
    root.append(rawHeading);
    const rawP = document.createElement('p');
    rawP.textContent =
      '当前快照缺少原始 OSM 节点 ID、被筛除的异常建筑与逐项许可回查。原始资料接收与核对脚本为 tools/raw-intake.mjs；把公开原始文件放入 production/inputs/raw 后运行，核对摘要、节点连通与异常楼高。当前状态：' +
      model.rawSourceStatus.status +
      '。';
    root.append(rawP);

    const licHeading = document.createElement('h3');
    licHeading.textContent = '项目许可与商业授权';
    root.append(licHeading);
    const projP = document.createElement('p');
    projP.textContent =
      '项目软件按 PolyForm Noncommercial License 1.0.0 提供；商用或在非商业许可范围外使用需另行取得权利方许可（通过 GitHub Issues 联系不构成许可）。开放数据、第三方库与素材保留各自许可，不得重新套用项目许可。';
    root.append(projP);
    const projLinks = document.createElement('p');
    projLinks.append(makeLink('PolyForm Noncommercial 1.0.0', 'https://polyformproject.org/licenses/noncommercial/1.0.0/'), ' ');
    if (legal.notice) {
      const notice = document.createElement('pre');
      notice.textContent = legal.notice;
      root.append(notice);
    }
    root.append(projLinks);

    const details = document.createElement('details');
    const summary = document.createElement('summary');
    summary.textContent = '展开完整许可与第三方声明文本';
    details.append(summary);
    const sections = [
      ['项目许可全文', legal.license],
      ['Three.js (MIT) 许可', legal.threeLicense],
      ['原始署名与条款摘录', legal.notice],
    ];
    for (const [title, text] of sections) {
      if (!text) continue;
      const h5 = document.createElement('h4');
      h5.textContent = title;
      const pre = document.createElement('pre');
      pre.textContent = text;
      details.append(h5, pre);
    }
    root.append(details);
  }

  function buildViewpointButtons() {
    const wrap = $('viewpoint-buttons');
    wrap.textContent = '';
    for (const v of model.route.views) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `viewpoint-btn-${v.index}`;
      btn.dataset.viewIndex = String(v.index);
      btn.textContent = `视点 ${v.index + 1}`;
      btn.title = `${v.m.toFixed(1)} m · 朝向 ${v.bearing}°`;
      btn.setAttribute('aria-label', `跳到视点 ${v.index + 1}，里程 ${v.m.toFixed(1)} 米，朝向 ${v.bearing} 度`);
      btn.addEventListener('click', () => jumpToView(v.index));
      wrap.append(btn);
    }
  }

  // ---------------------------------------------------------------------
  // 地球
  function quaternionCenteredOnOrigin() {
    const lat = ORIGIN.lat * DEG;
    const lon = ORIGIN.lon * DEG;
    const v = new THREE.Vector3(Math.cos(lat) * Math.cos(lon), Math.sin(lat), -Math.cos(lat) * Math.sin(lon)).normalize();
    const north = new THREE.Vector3(0, 1, 0);
    const eZ = v.clone();
    const eY = north.clone().sub(eZ.clone().multiplyScalar(north.dot(eZ))).normalize();
    const eX = new THREE.Vector3().crossVectors(eY, eZ).normalize();
    const L = new THREE.Matrix4().makeBasis(eX, eY, eZ);
    const R = L.clone().transpose();
    const q = new THREE.Quaternion().setFromRotationMatrix(R);
    return { q, v };
  }

  async function decodeEarthTexture() {
    if (!earthBase64) return null;
    try {
      const bin = atob(earthBase64);
      const bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const blob = new Blob([bytes], { type: 'image/webp' });
      const bitmap = await createImageBitmap(blob);
      const tex = new THREE.Texture(bitmap);
      tex.colorSpace = THREE.SRGBColorSpace;
      tex.needsUpdate = true;
      tex.flipY = true;
      return tex;
    } catch (err) {
      app.softErrors.push({ code: 'earth-texture-decode-failed', message: String(err?.message ?? err) });
      return null;
    }
  }

  function buildGlobeScene() {
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#050912');
    const camera = new THREE.PerspectiveCamera(42, window.innerWidth / Math.max(1, window.innerHeight), 0.05, 200);
    camera.position.set(0, 0, app.globe.distance);
    scene.add(new THREE.AmbientLight(0xffffff, 0.9));
    const dir = new THREE.DirectionalLight(0xffffff, 2.1);
    dir.position.set(2.5, 1.4, 3.2);
    scene.add(dir);
    const { q, v } = quaternionCenteredOnOrigin();
    app.globeQ0 = q;
    app.markerVector = v;
    const group = new THREE.Group();
    group.quaternion.copy(q);
    scene.add(group);
    const sphereMat = new THREE.MeshStandardMaterial({ color: 0xbfd6e6, roughness: 0.86, metalness: 0.0 });
    const sphere = new THREE.Mesh(new THREE.SphereGeometry(1, 64, 48), sphereMat);
    group.add(sphere);
    const atmo = new THREE.Mesh(
      new THREE.SphereGeometry(1.035, 48, 32),
      new THREE.MeshBasicMaterial({ color: 0x79b9ff, transparent: true, opacity: 0.13, side: THREE.BackSide }),
    );
    scene.add(atmo);
    // 定位标记：始终贴在球面经纬度上
    const marker = new THREE.Group();
    marker.position.copy(v).multiplyScalar(1.018);
    const stem = new THREE.Mesh(
      new THREE.CylinderGeometry(0.012, 0.018, 0.075, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd166, roughness: 0.5 }),
    );
    stem.rotation.x = Math.PI / 2;
    const head = new THREE.Mesh(
      new THREE.SphereGeometry(0.035, 12, 10),
      new THREE.MeshStandardMaterial({ color: 0xe6402f, roughness: 0.45, emissive: 0x5a100a }),
    );
    marker.add(stem, head);
    group.add(marker);
    // 星空点阵（程序生成，无外部贴图）
    const starCount = 360;
    const starPos = new Float32Array(starCount * 3);
    let seed = 0x51a7f00d;
    const rand = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 4294967296;
    };
    for (let i = 0; i < starCount; i++) {
      const u = rand() * 2 - 1;
      const a = rand() * Math.PI * 2;
      const r = Math.sqrt(1 - u * u);
      const rad = 35 + rand() * 30;
      starPos[i * 3] = Math.cos(a) * r * rad;
      starPos[i * 3 + 1] = u * rad;
      starPos[i * 3 + 2] = Math.sin(a) * r * rad;
    }
    const starGeom = new THREE.BufferGeometry();
    starGeom.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
    const stars = new THREE.Points(starGeom, new THREE.PointsMaterial({ color: 0xe8f0ff, size: 0.55, sizeAttenuation: true }));
    scene.add(stars);

    app.globeScene = scene;
    app.globeCamera = camera;
    app.globeGroup = group;
    app.globeMarker3d = marker;
    decodeEarthTexture().then((tex) => {
      if (tex) {
        sphereMat.map = tex;
        sphereMat.color.set(0xffffff);
        sphereMat.needsUpdate = true;
        app.earthTextureReady = true;
      } else {
        app.earthTextureReady = false;
      }
    });
  }

  function markerWorldState() {
    if (!app.globeGroup || !app.markerVector) return { frontness: 0, visible: false, screenX: 0, screenY: 0 };
    const dir = app.markerVector.clone().applyQuaternion(app.globeGroup.quaternion);
    const frontness = dir.z;
    const w = window.innerWidth;
    const h = window.innerHeight;
    const p = dir.clone().multiplyScalar(1.02).project(app.globeCamera);
    return {
      frontness,
      visible: frontness > 0.055 && Math.abs(p.x) < 1.2 && Math.abs(p.y) < 1.2,
      screenX: (p.x * 0.5 + 0.5) * w,
      screenY: (-p.y * 0.5 + 0.5) * h,
    };
  }

  function updateGlobeMarkerDom() {
    const st = markerWorldState();
    app.globe.markerFrontness = st.frontness;
    app.globe.markerVisible = st.visible;
    const label = $('marker-label');
    if (st.visible) {
      label.hidden = false;
      label.style.left = `${st.screenX.toFixed(1)}px`;
      label.style.top = `${st.screenY.toFixed(1)}px`;
      label.textContent = app.globe.selected ? '镰仓 · 高校前 日坂（已选）' : '镰仓 · 高校前 日坂';
    } else {
      label.hidden = true;
    }
    if (app.globeMarker3d) app.globeMarker3d.visible = st.visible;
    $('app').dataset.markerVisible = String(st.visible);
    $('app').dataset.markerFrontness = st.frontness.toFixed(3);
    return st;
  }

  function resetGlobeView() {
    if (!app.globeGroup || !app.globeQ0) return;
    app.globeGroup.quaternion.copy(app.globeQ0);
    app.globe.distance = 2.8;
    app.globeCamera.position.set(0, 0, app.globe.distance);
    app.globe.selected = false;
    $('btn-enter').classList.remove('pulse');
    setGlobeStatus('已找回镰仓：标记位于球面正确经纬度');
    updateGlobeMarkerDom();
  }

  function setGlobeStatus(text) {
    const el = $('globe-status');
    if (el) el.textContent = text;
  }

  // ---------------------------------------------------------------------
  // 初始化与失败恢复
  async function initScene() {
    setHidden($('overlay-error'), true);
    setHidden($('overlay-loading'), false);
    $('app').dataset.appState = 'loading';
    $('hud-status').textContent = '正在准备离线场景';
    try {
      if (app.fakeLoadError) {
        app.fakeLoadError = false;
        const e = new Error('模拟载入失败：已注入一次场景数据读取错误，用于验证恢复入口。');
        e.code = 'simulated-load-error';
        throw e;
      }
      if (!model || !model.route || !model.route.valid) {
        const e = new Error('场景模型缺少有效路线，无法进入日坂。');
        e.code = 'invalid-model-route';
        throw e;
      }
      const canvas = $('gl-canvas');
      const gl = canvas.getContext('webgl2', {
        antialias: true,
        alpha: false,
        depth: true,
        powerPreference: 'high-performance',
      });
      if (!gl) {
        const e = new Error(
          '当前浏览器或图形环境无法创建 WebGL 2 上下文。请开启浏览器硬件加速、更新显卡驱动，或改用最新版 Chrome / Edge / Firefox 后重试。',
        );
        e.code = 'webgl2-unavailable';
        throw e;
      }
      app.gl = gl;
      if (app.local) {
        app.local.dispose();
        app.local = null;
      }
      if (app.renderer) {
        try {
          app.renderer.dispose();
        } catch {}
      }
      const renderer = new THREE.WebGLRenderer({ canvas, context: gl, antialias: true });
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.02;
      renderer.shadowMap.enabled = app.quality === 'high';
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      app.renderer = renderer;
      app.camera = new THREE.PerspectiveCamera(
        model.meta.camera.fov,
        window.innerWidth / Math.max(1, window.innerHeight),
        model.meta.camera.near,
        model.meta.camera.far,
      );
      app.camera.rotation.order = 'YXZ';
      app.local = buildLocalScene(model, app.mode);
      app.local.setShadows(app.quality === 'high', app.quality === 'high' ? 2048 : 1024);
      buildGlobeScene();
      applyQuality();
      resizeRenderer();
      resetGlobeView();
      resetStreetStateRuntime();
      app.state = 'globe';
      setUiForState('globe');
      setHidden($('overlay-loading'), true);
      setHidden($('overlay-error'), true);
      $('app').dataset.appState = 'globe';
      $('app').dataset.mode = app.mode;
      $('app').dataset.quality = app.quality;
      $('app').dataset.reducedMotion = String(app.reducedMotion);
      $('app').dataset.error = '';
      $('hud-status').textContent = '地球定位 · 离线已载入';
      setGlobeStatus('地球已就绪：可拖动、缩放、找回镰仓或进入日坂');
      if (!app.animHandle) startLoop();
      updateAllDom();
    } catch (err) {
      app.state = 'error';
      app.error = { code: err?.code ?? 'init-failed', message: err?.message ?? String(err) };
      $('app').dataset.appState = 'error';
      $('app').dataset.error = app.error.code;
      setHidden($('overlay-loading'), true);
      setHidden($('overlay-error'), false);
      $('error-title').textContent = err?.code === 'webgl2-unavailable' ? '无法使用 WebGL 2' : '载入失败';
      $('error-message').textContent = app.error.message;
      $('hud-status').textContent = '载入失败';
      // 不循环报错：停止动画循环并等待用户点击重试
      if (app.animHandle) {
        cancelAnimationFrame(app.animHandle);
        app.animHandle = null;
      }
    }
  }

  // ---------------------------------------------------------------------
  // 尺寸与画质
  function resizeRenderer() {
    if (!app.renderer) return;
    const w = window.innerWidth;
    const h = window.innerHeight;
    app.renderer.setSize(w, h, false);
    if (app.camera) {
      app.camera.aspect = w / Math.max(1, h);
      app.camera.updateProjectionMatrix();
    }
    if (app.globeCamera) {
      app.globeCamera.aspect = w / Math.max(1, h);
      app.globeCamera.updateProjectionMatrix();
    }
  }

  function applyQuality() {
    if (!app.renderer || !app.local) return;
    const dpr = window.devicePixelRatio || 1;
    const ratio = app.quality === 'high' ? Math.min(dpr, 2) : 0.75;
    app.renderer.setPixelRatio(ratio);
    app.renderer.shadowMap.enabled = app.quality === 'high';
    app.local.setShadows(app.quality === 'high', 2048);
    app.local.scene.traverse((o) => {
      if (o.isMesh && o.material) {
        const mats = Array.isArray(o.material) ? o.material : [o.material];
        for (const m of mats) m.needsUpdate = true;
      }
    });
    resizeRenderer();
    const buf = new THREE.Vector2();
    app.renderer.getDrawingBufferSize(buf);
    $('app').dataset.drawingWidth = String(buf.x);
    $('app').dataset.drawingHeight = String(buf.y);
    $('app').dataset.quality = app.quality;
    $('btn-quality').textContent = app.quality === 'high' ? '画质：高' : '画质：低';
    $('readout-quality').textContent = app.quality === 'high' ? '高画质' : '低画质';
  }

  function setQuality(q) {
    if (q !== 'high' && q !== 'low') return;
    if (app.quality === q) return;
    app.quality = q;
    applyQuality();
    updateAllDom();
  }

  // ---------------------------------------------------------------------
  // 街景状态
  function resetStreetStateRuntime() {
    app.street = resetStreetState(model.route, model.route.views, model.meta.camera);
    app.globe.selected = false;
  }

  function applyStreetCamera() {
    if (!app.camera) return;
    const pose = cameraPoseFor(app.street, model.route, model.meta.camera);
    app.camera.position.set(pose.x, pose.y, pose.z);
    app.camera.rotation.order = 'YXZ';
    app.camera.rotation.y = -putBearing(app.street.bearing) * DEG;
    app.camera.rotation.x = app.street.pitch * DEG;
    app.camera.rotation.z = 0;
    app.camera.fov = model.meta.camera.fov;
    app.camera.updateProjectionMatrix();
    app.camera.updateMatrixWorld(true);
  }

  function putBearing(deg) {
    return ((deg % 360) + 360) % 360;
  }

  function setStreetMileage(m, source = 'api') {
    app.street = {
      ...app.street,
      m: clampMileage(m, model.route.length),
      viewIndex: nearestViewIndex(model.route.views, clampMileage(m, model.route.length)),
    };
    if (app.state === 'street') applyStreetCamera();
    markMapDirty();
    updateAllDom();
  }

  function jumpToView(index) {
    if (app.state !== 'street') return;
    app.street = jumpToViewState(app.street, model.route.views, index);
    applyStreetCamera();
    markMapDirty();
    updateAllDom();
  }

  function recenterView() {
    if (app.state !== 'street') return;
    app.street = recenterState(app.street, model.meta.camera);
    applyStreetCamera();
    updateAllDom();
  }

  function setMode(nextMode) {
    if (nextMode !== 'white' && nextMode !== 'summer') return;
    if (app.mode === nextMode) return;
    app.mode = nextMode;
    if (app.local) app.local.setMode(nextMode);
    $('app').dataset.mode = nextMode;
    $('btn-mode').textContent = nextMode === 'summer' ? '切换白模 (B)' : '切换夏日 (B)';
    $('readout-mode').textContent = nextMode === 'summer' ? '夏日' : '白模';
    updateAllDom();
  }

  function toggleMode() {
    if (app.state !== 'street') return;
    setMode(app.mode === 'summer' ? 'white' : 'summer');
  }

  function setTime(t, lock = true) {
    app.simTime = Number(t) || 0;
    app.timeLocked = !!lock;
    if (app.local) {
      app.local.update(app.simTime);
      app.lastCrossingState = app.local.update(app.simTime);
    }
    updateAllDom();
  }

  function resumeTime() {
    app.timeLocked = false;
  }

  // ---------------------------------------------------------------------
  // 飞入、取消、退出
  function setUiForState(state) {
    setHidden($('globe-ui'), state !== 'globe');
    setHidden($('street-ui'), state !== 'street');
    setHidden($('flight-ui'), !(state === 'flying' || state === 'flying-local'));
    if (state === 'globe') {
      $('hud-status').textContent = '地球定位 · 离线已载入';
    } else if (state === 'street') {
      $('hud-status').textContent = app.mode === 'summer' ? '日坂街景 · 夏日' : '日坂街景 · 白模';
    }
  }

function finishEnterStreet(source) {
    app.flight = null;
    app.flightSnapshot = null;
    app.state = 'street';
    resetStreetStateRuntime();
    app.entryCount++;
    applyStreetCamera();
    if (app.local) app.local.update(app.simTime);
    setUiForState('street');
    $('app').dataset.appState = 'street';
    $('app').dataset.flightPhase = '';
    setHidden($('fade-overlay'), true);
    $('fade-overlay').classList.remove('active');
    $('gl-canvas').focus({ preventScroll: true });
    $('hud-status').textContent = app.mode === 'summer' ? '日坂街景 · 夏日' : '日坂街景 · 白模';
    updateAllDom();
    if (source === 'reduced') {
      $('hud-status').textContent = '已按减少动态直接抵达坡顶';
    }
  }

  function startFlight(source = 'button') {
    if (app.state !== 'globe' || app.flight) return;
    setGlobeStatus(source === 'zoom' ? '连续放大抵达镰仓，正在进入…' : '正在进入日坂…');
    app.flightSnapshot = {
      distance: app.globe.distance,
      quat: app.globeGroup.quaternion.clone(),
    };
    if (app.reducedMotion) {
      finishEnterStreet('reduced');
      return;
    }
    app.state = 'flying';
    app.flight = {
      source,
      phase: 'globe-zoom',
      phaseT: 0,
      totalT: 0,
      phase1Duration: 0.75,
      phase2Duration: 1.3,
      startDistance: app.globe.distance,
      targetPos: null,
      targetQuat: null,
      startPos: null,
      startQuat: null,
      aerialPos: new THREE.Vector3(38, 78, 42),
      aerialTarget: new THREE.Vector3(0, 16, -50),
    };
    setHidden($('globe-ui'), true);
    setHidden($('street-ui'), true);
    setHidden($('flight-ui'), false);
    $('flight-status').textContent = '正在从地球飞入日坂…';
    $('app').dataset.appState = 'flying';
    $('app').dataset.flightPhase = 'globe-zoom';
    $('hud-status').textContent = '飞入中：地球放大';
  }

  function cancelFlight(reason = '用户取消') {
    if (app.state !== 'flying' || !app.flight) return false;
    if (app.flightSnapshot) {
      app.globe.distance = app.flightSnapshot.distance;
      app.globeGroup.quaternion.copy(app.flightSnapshot.quat);
      app.globeCamera.position.set(0, 0, app.globe.distance);
    }
    app.flight = null;
    app.flightSnapshot = null;
    app.cancelCount++;
    app.state = 'globe';
    setUiForState('globe');
    $('app').dataset.appState = 'globe';
    $('app').dataset.flightPhase = '';
    $('hud-status').textContent = '已取消进入，可再次进入';
    setGlobeStatus(`已取消进入（${reason}），地球可继续拖动、缩放或重新进入`);
    $('gl-canvas').focus({ preventScroll: true });
    updateAllDom();
    return true;
  }

  function exitToGlobe() {
    if (app.state === 'flying') {
      cancelFlight('返回地球');
      return;
    }
    if (app.state !== 'street') return;
    stopAllInput(app.input);
    app.mapPointer = null;
    updateMoveButtonClasses();
    app.exitCount++;
    app.state = 'globe';
    setUiForState('globe');
    $('app').dataset.appState = 'globe';
    $('app').dataset.flightPhase = '';
    setHidden($('fade-overlay'), true);
    $('hud-status').textContent = '已返回地球';
    setGlobeStatus('已返回地球，可再次进入日坂');
    updateGlobeMarkerDom();
    $('btn-enter').focus({ preventScroll: true });
    updateAllDom();
  }

  // ---------------------------------------------------------------------
  // 画风、输入、时间
  function updateMoveButtonClasses() {
    const flags = getInputFlags(app.input);
    $('btn-forward').classList.toggle('pressed', flags.forward);
    $('btn-back').classList.toggle('pressed', flags.backward);
  }

  function isTypingTarget(el) {
    if (!el) return false;
    const tag = el.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || el.isContentEditable;
  }

  function openDialog(id, trigger) {
    const dlg = $(id);
    if (!dlg || dlg.open) return;
    app.lastFocus = trigger ?? document.activeElement;
    app.activeDialog = dlg;
    if (typeof dlg.showModal === 'function') dlg.showModal();
    else dlg.setAttribute('open', '');
    const closeBtn = dlg.querySelector('button');
    if (closeBtn) closeBtn.focus({ preventScroll: true });
    stopAllInput(app.input);
    app.mapPointer = null;
    app.globe.drag = null;
    updateMoveButtonClasses();
  }

  function closeDialog(id) {
    const dlg = $(id);
    if (!dlg) return;
    if (typeof dlg.close === 'function' && dlg.open) dlg.close();
    else dlg.removeAttribute('open');
    if (app.activeDialog === dlg) app.activeDialog = null;
    const restore = app.lastFocus && document.contains(app.lastFocus) ? app.lastFocus : $('gl-canvas');
    if (restore && typeof restore.focus === 'function') restore.focus({ preventScroll: true });
    app.lastFocus = null;
  }

  function handleKeyDown(e) {
    const dlgOpen = $('help-dialog').open || $('sources-dialog').open;
    if (dlgOpen) {
      if (e.code === 'Escape') {
        e.preventDefault();
        closeDialog($('help-dialog').open ? 'help-dialog' : 'sources-dialog');
      }
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.code === 'Escape') {
      if (app.state === 'flying') {
        e.preventDefault();
        cancelFlight('按 Esc 取消');
        return;
      }
      if (app.state === 'street') {
        e.preventDefault();
        exitToGlobe();
        return;
      }
    }
    const target = e.target;
    if (
      isTypingTarget(target) &&
      (e.code.startsWith('Arrow') ||
        e.code === 'Home' ||
        e.code === 'End' ||
        e.code === 'PageUp' ||
        e.code === 'PageDown')
    ) {
      // 滑杆、输入框中的方向键等交给原生控件，避免同时转动镜头。
      return;
    }
    if (app.state === 'globe') {
      if (e.code === 'Enter' && !(target && (target.tagName === 'BUTTON' || target.tagName === 'A'))) {
        e.preventDefault();
        startFlight('keyboard');
      }
      return;
    }
    if (app.state === 'flying') {
      return;
    }
    if (app.state !== 'street') return;
    if (e.code === 'KeyH') {
      e.preventDefault();
      openDialog('help-dialog', target);
      return;
    }
    if (e.code === 'KeyO') {
      e.preventDefault();
      openDialog('sources-dialog', target);
      return;
    }
    if (e.code === 'KeyB') {
      e.preventDefault();
      toggleMode();
      return;
    }
    if (e.code === 'KeyR') {
      e.preventDefault();
      recenterView();
      return;
    }
    if (e.code.startsWith('Digit')) {
      const n = Number(e.code.slice(5));
      if (n >= 1 && n <= model.route.views.length) {
        e.preventDefault();
        jumpToView(n - 1);
        return;
      }
    }
    let handled = false;
    for (const [action, codes] of Object.entries(KEY_BINDINGS)) {
      if (!(action in app.input.keys)) continue;
      if (codes.includes(e.code)) {
        app.input.keys[action] = true;
        handled = true;
        break;
      }
    }
    if (handled) e.preventDefault();
  }

  function handleKeyUp(e) {
    for (const [action, codes] of Object.entries(KEY_BINDINGS)) {
      if (!(action in app.input.keys)) continue;
      if (codes.includes(e.code)) app.input.keys[action] = false;
    }
    updateMoveButtonClasses();
  }

  function onPointerDownMove(direction) {
    return (e) => {
      if (app.state !== 'street') return;
      e.preventDefault();
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {}
      pressMovePointer(app.input, e.pointerId, direction);
      updateMoveButtonClasses();
    };
  }

  function onCanvasPointerDown(e) {
    if (app.state === 'globe') {
      if (e.button !== undefined && e.button !== 0) return;
      startGlobalDrag(app.input, e.pointerId, e.clientX, e.clientY);
      app.globe.drag = { pointerId: e.pointerId, moved: 0 };
      try {
        e.currentTarget.setPointerCapture?.(e.pointerId);
      } catch {}
      return;
    }
    if (app.state === 'street') {
      if (e.button !== undefined && e.button !== 0 && e.pointerType === 'mouse') return;
      const ok = startLookPointer(app.input, e.pointerId, e.clientX, e.clientY);
      if (ok) {
        try {
          e.currentTarget.setPointerCapture?.(e.pointerId);
        } catch {}
      }
    }
  }

  function onCanvasPointerMove(e) {
    if (app.state === 'globe') {
      const d = moveGlobalDrag(app.input, e.pointerId, e.clientX, e.clientY);
      if (!d) return;
      if (app.globe.drag) app.globe.drag.moved += Math.hypot(d.dx, d.dy);
      const qYaw = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), d.dx * 0.006);
      const qPitch = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), d.dy * 0.006);
      app.globeGroup.quaternion.premultiply(qYaw).premultiply(qPitch);
      return;
    }
    if (app.state === 'street') {
      const d = moveLookPointer(app.input, e.pointerId, e.clientX, e.clientY);
      if (!d) return;
      if (Math.abs(d.dx) + Math.abs(d.dy) > 0.01) {
        app.street = applyLookDelta(app.street, d.dx, d.dy);
        applyStreetCamera();
        updateAllDom();
      }
    }
  }

  function onCanvasWheel(e) {
    if (app.state !== 'globe') return;
    e.preventDefault();
    const delta = Math.sign(e.deltaY);
    app.globe.distance = clamp(app.globe.distance + delta * 0.15, 1.55, 4.4);
    app.globeCamera.position.set(0, 0, app.globe.distance);
    const st = updateGlobeMarkerDom();
    if (app.globe.distance <= 1.63 && st.frontness > 0.9 && !app.flight) {
      startFlight('zoom');
    } else if (app.globe.distance < 2.2) {
      setGlobeStatus(st.frontness > 0.9 ? '继续放大会进入日坂…' : '请先把镰仓标记转到正面再放大进入');
    } else {
      setGlobeStatus('缩放已调整；可点击进入或找回镰仓');
    }
    updateAllDom();
  }

  function releaseGlobalPointer(e) {
    if (app.input.dragGlobal && app.input.dragGlobal.pointerId === e.pointerId) {
      app.globe.drag = null;
    }
    if (app.mapPointer === e.pointerId) app.mapPointer = null;
    releasePointer(app.input, e.pointerId);
    updateMoveButtonClasses();
  }

  // ---------------------------------------------------------------------
  // 地图
  function buildMapModel() {
    const r = model.route;
    const b = r.bounds ?? { minX: -10, maxX: 10, minZ: -100, maxZ: 10 };
    const bounds = { minX: b.minX - 42, maxX: b.maxX + 58, minZ: b.minZ - 18, maxZ: b.maxZ + 18 };
    const width = 320;
    const height = 320;
    const transform = createMapTransform(r, bounds, width, height, 16);
    const bg = document.createElement('canvas');
    bg.width = width;
    bg.height = height;
    const ctx = bg.getContext('2d');
    ctx.fillStyle = '#1a292c';
    ctx.fillRect(0, 0, width, height);
    // 邻近建筑轮廓
    const nearBuildings = model.buildings.filter((bd) => {
      const c = bd.centroid;
      return c.x >= bounds.minX - 20 && c.x <= bounds.maxX + 20 && c.z >= bounds.minZ - 20 && c.z <= bounds.maxZ + 20;
    });
    ctx.fillStyle = '#36494b';
    ctx.strokeStyle = '#52696a';
    ctx.lineWidth = 0.8;
    for (const bd of nearBuildings) {
      ctx.beginPath();
      bd.footprint.forEach(([x, z], i) => {
        const p = transform.localToCanvas(x, z);
        if (i === 0) ctx.moveTo(p.x, p.y);
        else ctx.lineTo(p.x, p.y);
      });
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // 道路
    ctx.strokeStyle = '#46565a';
    ctx.lineWidth = 2;
    for (const road of model.roads) {
      if (road.id === 165632713) continue;
      ctx.beginPath();
      road.points.forEach((p, i) => {
        const q = transform.localToCanvas(p.x, p.z);
        if (i === 0) ctx.moveTo(q.x, q.y);
        else ctx.lineTo(q.x, q.y);
      });
      ctx.stroke();
    }
    // 主路线与道口前的轨道
    ctx.strokeStyle = '#59615f';
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    const railPts = model.rail.points.filter((p) => Math.abs(p.s - model.rail.crossing.s) < 120);
    railPts.forEach((p, i) => {
      const q = transform.localToCanvas(p.x, p.z);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
    ctx.save();
    ctx.strokeStyle = '#e6d8a6';
    ctx.lineWidth = 1;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    railPts.forEach((p, i) => {
      const q = transform.localToCanvas(p.x, p.z);
      if (i === 0) ctx.moveTo(q.x, q.y);
      else ctx.lineTo(q.x, q.y);
    });
    ctx.stroke();
    ctx.restore();
    // 路线底
    ctx.strokeStyle = '#93a5a1';
    ctx.lineWidth = 5;
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.beginPath();
    r.nodes.forEach((n, i) => {
      const p = transform.localToCanvas(n.x, n.z);
      if (i === 0) ctx.moveTo(p.x, p.y);
      else ctx.lineTo(p.x, p.y);
    });
    ctx.stroke();
    // 方向与范围说明
    ctx.fillStyle = '#d7dfda';
    ctx.font = 'bold 12px system-ui, sans-serif';
    ctx.fillText('N ↑', 8, 18);
    const start = transform.localToCanvas(r.nodes[0].x, r.nodes[0].z);
    const end = transform.localToCanvas(r.nodes[r.nodes.length - 1].x, r.nodes[r.nodes.length - 1].z);
    ctx.fillStyle = '#d7dfda';
    ctx.font = '11px system-ui, sans-serif';
    ctx.fillText('坡顶起点', clamp(start.x - 18, 4, width - 62), clamp(start.y - 8, 14, height - 6));
    ctx.fillText('道口北终点', clamp(end.x + 8, 4, width - 74), clamp(end.y + 16, 14, height - 6));
    app.mapModel = { bounds, transform, bg, width, height, nearBuildings };
  }

  function mapPointFromEvent(e) {
    const canvas = $('minimap-canvas');
    const rect = canvas.getBoundingClientRect();
    const cx = ((e.clientX - rect.left) / Math.max(1, rect.width)) * canvas.width;
    const cy = ((e.clientY - rect.top) / Math.max(1, rect.height)) * canvas.height;
    const local = app.mapModel.transform.canvasToLocal(cx, cy);
    return pickRouteMileage(model.route, local.x, local.z);
  }

  function drawMap() {
    if (app.mapCollapsed || !app.mapModel) return;
    const canvas = $('minimap-canvas');
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const m = app.mapModel;
    ctx.clearRect(0, 0, m.width, m.height);
    ctx.drawImage(m.bg, 0, 0);
    const r = model.route;
    // 已走与剩余
    const pos = samplePolyline(r.nodes, app.street.m);
    ctx.strokeStyle = '#ffd166';
    ctx.lineWidth = 5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    let acc = 0;
    let started = false;
    ctx.moveTo(m.transform.localToCanvas(r.nodes[0].x, r.nodes[0].z).x, m.transform.localToCanvas(r.nodes[0].x, r.nodes[0].z).y);
    for (let i = 1; i < r.nodes.length; i++) {
      acc += Math.hypot(r.nodes[i].x - r.nodes[i - 1].x, r.nodes[i].z - r.nodes[i - 1].z);
      const frac = app.street.m >= acc ? 1 : clamp((app.street.m - (acc - Math.hypot(r.nodes[i].x - r.nodes[i - 1].x, r.nodes[i].z - r.nodes[i - 1].z))) / Math.hypot(r.nodes[i].x - r.nodes[i - 1].x, r.nodes[i].z - r.nodes[i - 1].z), 0, 1);
      const x = r.nodes[i - 1].x + (r.nodes[i].x - r.nodes[i - 1].x) * frac;
      const z = r.nodes[i - 1].z + (r.nodes[i].z - r.nodes[i - 1].z) * frac;
      const q = m.transform.localToCanvas(x, z);
      ctx.lineTo(q.x, q.y);
      started = true;
      if (frac < 1) break;
    }
    ctx.stroke();
    // 视点
    for (const v of r.views) {
      const p = m.transform.localToCanvas(v.x, v.z);
      const active = v.index === app.street.viewIndex;
      ctx.beginPath();
      ctx.arc(p.x, p.y, active ? 8 : 6.5, 0, Math.PI * 2);
      ctx.fillStyle = active ? '#ffd166' : '#e8efe9';
      ctx.fill();
      ctx.strokeStyle = '#1a292c';
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#1a292c';
      ctx.font = 'bold 10px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(v.index + 1), p.x, p.y + 0.5);
    }
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    // 当前位置与方向箭头
    const cur = m.transform.localToCanvas(pos.x, pos.z);
    const br = app.street.bearing * DEG;
    const fdx = Math.sin(br) * 18;
    const fdy = -Math.cos(br) * 18;
    ctx.strokeStyle = '#ff7a59';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(cur.x, cur.y);
    ctx.lineTo(cur.x + fdx, cur.y + fdy);
    ctx.stroke();
    const ang = Math.atan2(fdy, fdx);
    ctx.beginPath();
    ctx.moveTo(cur.x + fdx, cur.y + fdy);
    ctx.lineTo(cur.x + fdx - 7 * Math.cos(ang - 0.5), cur.y + fdy - 7 * Math.sin(ang - 0.5));
    ctx.lineTo(cur.x + fdx - 7 * Math.cos(ang + 0.5), cur.y + fdy - 7 * Math.sin(ang + 0.5));
    ctx.closePath();
    ctx.fillStyle = '#ff7a59';
    ctx.fill();
    ctx.beginPath();
    ctx.arc(cur.x, cur.y, 7, 0, Math.PI * 2);
    ctx.fillStyle = '#ff7a59';
    ctx.fill();
    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.5;
    ctx.stroke();
    canvas.dataset.markerM = app.street.m.toFixed(3);
    canvas.dataset.markerBearing = app.street.bearing.toFixed(2);
    canvas.dataset.markerCanvasX = cur.x.toFixed(1);
    canvas.dataset.markerCanvasY = cur.y.toFixed(1);
  }

  let mapDirty = true;
  function markMapDirty() {
    mapDirty = true;
  }

  // ---------------------------------------------------------------------
  // DOM 更新
  function updateAllDom() {
    const appEl = $('app');
    const s = app.street;
    appEl.dataset.appState = app.state;
    appEl.dataset.mode = app.mode;
    appEl.dataset.quality = app.quality;
    appEl.dataset.streetM = s.m.toFixed(3);
    appEl.dataset.bearing = s.bearing.toFixed(2);
    appEl.dataset.pitch = s.pitch.toFixed(2);
    appEl.dataset.simTime = app.simTime.toFixed(3);
    appEl.dataset.reducedMotion = String(app.reducedMotion);
    appEl.dataset.atStart = String(s.m <= 1e-6);
    appEl.dataset.atEnd = String(s.m >= model.route.length - 1e-4);
    appEl.dataset.viewIndex = String(s.viewIndex);
    appEl.dataset.canvasCount = String(document.querySelectorAll('canvas#gl-canvas').length);
    if (app.renderer) {
      const c = app.camera;
      if (c) {
        appEl.dataset.cameraX = c.position.x.toFixed(3);
        appEl.dataset.cameraY = c.position.y.toFixed(3);
        appEl.dataset.cameraZ = c.position.z.toFixed(3);
        appEl.dataset.cameraFov = c.fov.toFixed(1);
      }
      appEl.dataset.drawCalls = String(app.renderer.info.render.calls);
      appEl.dataset.triangles = String(app.renderer.info.render.triangles);
      appEl.dataset.geometries = String(app.renderer.info.memory.geometries);
      appEl.dataset.textures = String(app.renderer.info.memory.textures);
    }
    const lenText = model.route.length.toFixed(1);
    $('readout-m').textContent = `里程 ${s.m.toFixed(1)} m / ${lenText} m`;
    $('readout-bearing').textContent = `朝向 ${s.bearing.toFixed(0)}°`;
    $('readout-mode').textContent = app.mode === 'summer' ? '夏日' : '白模';
    $('readout-quality').textContent = app.quality === 'high' ? '高画质' : '低画质';
    $('readout-simtime').textContent = `模拟时刻 ${app.simTime.toFixed(1)} s`;
    const cs = app.lastCrossingState;
    let crossText = '道口：开放';
    if (cs) {
      if (cs.occupied) crossText = '道口：列车占用，栏杆放下';
      else if (cs.gate.closed) crossText = '道口：栏杆放下';
      else if (cs.warning.active) crossText = '道口：预警中';
      else crossText = '道口：开放';
      appEl.dataset.crossingState = cs.gate.closed ? (cs.occupied ? 'occupied' : 'closed') : cs.warning.active ? 'warning' : 'open';
      appEl.dataset.trainOccupied = String(cs.occupied);
      appEl.dataset.gateState = cs.gate.state;
      appEl.dataset.trainVisible = String(cs.trainVisible);
    }
    $('crossing-status').textContent = crossText;
    const remaining = Math.max(0, model.route.length - s.m);
    const nearView = nearestViewIndex(model.route.views, s.m);
    $('map-readout').textContent = `已走 ${s.m.toFixed(1)} m · 剩余 ${remaining.toFixed(1)} m · 朝向 ${s.bearing.toFixed(0)}° · 最近视点 ${nearView + 1}`;
    $('boundary-status').textContent = `起点边界：${s.m <= 1e-6 ? '已停住（0 m）' : '可后退'}；终点边界：${s.m >= model.route.length - 1e-4 ? '已停住（道口北侧）' : `剩余 ${remaining.toFixed(1)} m`}`;
    // 滑杆与视点按钮
    const slider = $('mileage-slider');
    if (slider) {
      slider.max = String(model.route.length);
      if (document.activeElement !== slider || Math.abs(Number(slider.value) - s.m) > 0.5) {
        slider.value = String(s.m);
      }
      slider.setAttribute('aria-valuetext', `${s.m.toFixed(1)} 米，共 ${lenText} 米，朝向 ${s.bearing.toFixed(0)} 度`);
    }
    for (const v of model.route.views) {
      const btn = $(`viewpoint-btn-${v.index}`);
      if (btn) {
        const active = v.index === app.street.viewIndex;
        btn.setAttribute('aria-pressed', String(active));
      }
    }
    const prev = $('btn-prev-view');
    const next = $('btn-next-view');
    if (prev) prev.disabled = s.viewIndex <= 0;
    if (next) next.disabled = s.viewIndex >= model.route.views.length - 1;
    appEl.dataset.prevDisabled = String(s.viewIndex <= 0);
    appEl.dataset.nextDisabled = String(s.viewIndex >= model.route.views.length - 1);
    $('btn-mode').textContent = app.mode === 'summer' ? '切换白模 (B)' : '切换夏日 (B)';
    $('btn-quality').textContent = app.quality === 'high' ? '画质：高' : '画质：低';
    if (app.state === 'street' && mapDirty && performance.now() - app.lastMapDraw > 70) {
      mapDirty = false;
      app.lastMapDraw = performance.now();
      drawMap();
    }
    $('hud-status').textContent =
      app.state === 'street'
        ? `${app.mode === 'summer' ? '夏日' : '白模'} · ${app.quality === 'high' ? '高画质' : '低画质'} · ${s.m.toFixed(1)} m`
        : app.state === 'globe'
          ? '地球定位 · 离线已载入'
          : $('hud-status').textContent;
  }

  // ---------------------------------------------------------------------
  // 主循环
  function renderFrame(dt, rawDt) {
    const appEl = $('app');
    if (app.state === 'globe') {
      updateGlobeMarkerDom();
      if (app.globeCamera) app.globeCamera.position.set(0, 0, app.globe.distance);
      app.renderer.render(app.globeScene, app.globeCamera);
      return;
    }
    if (app.state === 'flying' && app.flight) {
      const f = app.flight;
      f.totalT += rawDt;
      f.phaseT += rawDt;
      if (f.phase === 'globe-zoom') {
        const t = clamp(f.phaseT / f.phase1Duration, 0, 1);
        const dist = f.startDistance + (1.55 - f.startDistance) * easeInOut(t);
        app.globe.distance = dist;
        app.globeCamera.position.set(0, 0, dist);
        updateGlobeMarkerDom();
        app.renderer.render(app.globeScene, app.globeCamera);
        if (t >= 1) {
          f.phase = 'local-descent';
          f.phaseT = 0;
          appEl.dataset.flightPhase = 'local-descent';
          $('flight-status').textContent = '正在从街区上空降落到坡顶…';
          $('hud-status').textContent = '飞入中：街区降落';
          setHidden($('globe-ui'), true);
          setHidden($('street-ui'), true);
          setHidden($('flight-ui'), false);
          resetStreetStateRuntime();
          if (app.local) app.local.setMode(app.mode);
          app.local.update(app.simTime);
          applyStreetCamera();
          f.startPos = app.camera.position.clone();
          f.startQuat = app.camera.quaternion.clone();
          // 计算俯瞰起点位姿
          const aerial = new THREE.PerspectiveCamera(model.meta.camera.fov, app.camera.aspect, model.meta.camera.near, model.meta.camera.far);
          aerial.position.copy(f.aerialPos);
          aerial.lookAt(f.aerialTarget);
          aerial.updateMatrixWorld(true);
          f.aerialQuat = aerial.quaternion.clone();
          f.aerialPosStart = aerial.position.clone();
          // 目标位姿（坡顶）
          const targetPose = cameraPoseFor(resetStreetState(model.route, model.route.views, model.meta.camera), model.route, model.meta.camera);
          f.targetPos = new THREE.Vector3(targetPose.x, targetPose.y, targetPose.z);
          const dummy = new THREE.PerspectiveCamera(model.meta.camera.fov, app.camera.aspect, model.meta.camera.near, model.meta.camera.far);
          dummy.rotation.order = 'YXZ';
          dummy.rotation.y = -putBearing(targetPose.bearing) * DEG;
          dummy.rotation.x = targetPose.pitch * DEG;
          dummy.updateMatrixWorld(true);
          f.targetQuat = dummy.quaternion.clone();
        }
      } else {
        const t = clamp(f.phaseT / f.phase2Duration, 0, 1);
        const e = easeOut(t);
        app.camera.position.lerpVectors(f.aerialPosStart, f.targetPos, e);
        app.camera.quaternion.slerpQuaternions(f.aerialQuat, f.targetQuat, e);
        app.camera.updateMatrixWorld(true);
        if (t >= 1) {
          finishEnterStreet(f.source === 'zoom' ? 'zoom' : f.source);
        } else {
          app.renderer.render(app.local.scene, app.camera);
        }
      }
      return;
    }
    if (app.state === 'street') {
      app.street = applyStreetInput(app.street, getInputFlags(app.input), dt, model.route.length);
      const viewIdx = nearestViewIndex(model.route.views, app.street.m);
      if (viewIdx !== app.street.viewIndex && app.input.lookPointerId === null) {
        // 行走或地图拖动后最近视点随之更新；原地转头不影响里程与最近视点。
        app.street = { ...app.street, viewIndex: viewIdx };
      }
      if (!app.timeLocked) app.simTime += dt;
      app.lastCrossingState = app.local.update(app.simTime);
      applyStreetCamera();
      app.renderer.render(app.local.scene, app.camera);
      markMapDirty();
      updateAllDom();
    }
  }

  function startLoop() {
    const step = (now) => {
      app.animHandle = requestAnimationFrame(step);
      if (!app.lastTimestamp) app.lastTimestamp = now;
      const rawDt = Math.min(0.1, Math.max(0, (now - app.lastTimestamp) / 1000));
      app.lastTimestamp = now;
      const dt = Math.min(0.05, rawDt);
      app.renderStats.lastFrameMs = now;
      try {
        if (app.state !== 'error' && app.renderer) {
          renderFrame(dt, rawDt);
          if (app.firstFrameTime === null) app.firstFrameTime = performance.now() - app.initStart;
        }
      } catch (err) {
        app.softErrors.push({ code: 'render-loop-error', message: String(err?.message ?? err) });
        app.state = 'error';
        app.error = { code: 'render-loop-error', message: String(err?.message ?? err) };
        $('overlay-error').hidden = false;
        $('error-message').textContent = `渲染出错：${String(err?.message ?? err)}`;
      }
    };
    app.animHandle = requestAnimationFrame(step);
  }

  // ---------------------------------------------------------------------
  // 事件绑定（只绑定一次）
  function bindEvents() {
    if (app.domBound) return;
    app.domBound = true;
    window.addEventListener('resize', () => {
      stopAllInput(app.input);
      app.mapPointer = null;
      app.globe.drag = null;
      updateMoveButtonClasses();
      if (compactMap()) setMapCollapsed(true);
      resizeRenderer();
      app.reducedMotion = prefersReduced();
      $('app').dataset.reducedMotion = String(app.reducedMotion);
      if (app.state === 'street') applyStreetCamera();
      markMapDirty();
    });
    window.addEventListener('blur', () => {
      stopAllInput(app.input);
      app.mapPointer = null;
      updateMoveButtonClasses();
    });
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) {
        stopAllInput(app.input);
        app.mapPointer = null;
        updateMoveButtonClasses();
      }
    });
    document.addEventListener('keydown', handleKeyDown);
    document.addEventListener('keyup', handleKeyUp);
    window.addEventListener('pointerup', releaseGlobalPointer);
    window.addEventListener('pointercancel', releaseGlobalPointer);

    const canvas = $('gl-canvas');
    canvas.addEventListener('pointerdown', onCanvasPointerDown);
    canvas.addEventListener('pointermove', onCanvasPointerMove);
    canvas.addEventListener('pointerup', releaseGlobalPointer);
    canvas.addEventListener('pointercancel', releaseGlobalPointer);
    canvas.addEventListener('lostpointercapture', releaseGlobalPointer);
    canvas.addEventListener('wheel', onCanvasWheel, { passive: false });
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());

    // 地球按钮
    $('btn-reset-globe').addEventListener('click', resetGlobeView);
    $('btn-enter').addEventListener('click', () => startFlight('button'));
    $('marker-label').addEventListener('click', () => {
      app.globe.selected = true;
      $('btn-enter').classList.add('pulse');
      setGlobeStatus('已选择镰仓 · 高校前 日坂，点击「进入日坂街区」进入');
      $('btn-enter').focus({ preventScroll: true });
      updateAllDom();
    });

    // 移动按钮（按住）
    const forward = $('btn-forward');
    const back = $('btn-back');
    forward.addEventListener('pointerdown', onPointerDownMove('forward'));
    back.addEventListener('pointerdown', onPointerDownMove('backward'));
    for (const btn of [forward, back]) {
      btn.addEventListener('pointerup', releaseGlobalPointer);
      btn.addEventListener('pointercancel', releaseGlobalPointer);
      btn.addEventListener('lostpointercapture', releaseGlobalPointer);
      btn.addEventListener('contextmenu', (e) => e.preventDefault());
    }

    // 环视步进按钮
    $('btn-look-left').addEventListener('click', () => {
      if (app.state !== 'street') return;
      app.street = applyLookDelta(app.street, -15 / 0.16, 0);
      applyStreetCamera();
      updateAllDom();
    });
    $('btn-look-right').addEventListener('click', () => {
      if (app.state !== 'street') return;
      app.street = applyLookDelta(app.street, 15 / 0.16, 0);
      applyStreetCamera();
      updateAllDom();
    });
    $('btn-look-up').addEventListener('click', () => {
      if (app.state !== 'street') return;
      app.street = applyLookDelta(app.street, 0, -10 / 0.16);
      applyStreetCamera();
      updateAllDom();
    });
    $('btn-look-down').addEventListener('click', () => {
      if (app.state !== 'street') return;
      app.street = applyLookDelta(app.street, 0, 10 / 0.16);
      applyStreetCamera();
      updateAllDom();
    });

    // 工具按钮
    $('btn-help').addEventListener('click', (e) => openDialog('help-dialog', e.currentTarget));
    $('btn-sources').addEventListener('click', (e) => openDialog('sources-dialog', e.currentTarget));
    $('btn-close-help').addEventListener('click', () => closeDialog('help-dialog'));
    $('btn-close-sources').addEventListener('click', () => closeDialog('sources-dialog'));
    for (const id of ['help-dialog', 'sources-dialog']) {
      const dlg = $(id);
      dlg.addEventListener('cancel', (e) => {
        e.preventDefault();
        closeDialog(id);
      });
      dlg.addEventListener('close', () => {
        if (app.activeDialog === dlg) app.activeDialog = null;
        const restore = app.lastFocus && document.contains(app.lastFocus) ? app.lastFocus : $('gl-canvas');
        if (restore && typeof restore.focus === 'function') restore.focus({ preventScroll: true });
        app.lastFocus = null;
      });
    }
    $('btn-mode').addEventListener('click', toggleMode);
    $('btn-quality').addEventListener('click', () => setQuality(app.quality === 'high' ? 'low' : 'high'));
    $('btn-recenter').addEventListener('click', recenterView);
    $('btn-exit').addEventListener('click', exitToGlobe);
    $('btn-cancel-flight').addEventListener('click', () => cancelFlight('点击取消'));
    $('btn-retry').addEventListener('click', () => {
      app.error = null;
      initScene();
    });

    // 地图
    const mapToggle = $('btn-map-toggle');
    function compactMap() {
      return window.innerWidth <= 720 || window.innerHeight < 560;
    }
    function setMapCollapsed(value) {
      app.mapCollapsed = value;
      setHidden($('map-body'), app.mapCollapsed);
      mapToggle.setAttribute('aria-expanded', String(!app.mapCollapsed));
      mapToggle.textContent = app.mapCollapsed ? '展开地图' : '收起地图';
      if (!app.mapCollapsed) {
        markMapDirty();
        drawMap();
      }
    }
    if (compactMap()) setMapCollapsed(true);
    mapToggle.addEventListener('click', () => setMapCollapsed(!app.mapCollapsed));
    const mapCanvas = $('minimap-canvas');
    mapCanvas.addEventListener('pointerdown', (e) => {
      if (app.state !== 'street' || app.mapCollapsed) return;
      e.preventDefault();
      app.mapPointer = e.pointerId;
      try {
        mapCanvas.setPointerCapture?.(e.pointerId);
      } catch {}
      const hit = mapPointFromEvent(e);
      setStreetMileage(hit.m, 'map');
    });
    mapCanvas.addEventListener('pointermove', (e) => {
      if (app.mapPointer !== e.pointerId || app.state !== 'street') return;
      e.preventDefault();
      const hit = mapPointFromEvent(e);
      setStreetMileage(hit.m, 'map');
    });
    const endMap = (e) => {
      if (app.mapPointer === e.pointerId) app.mapPointer = null;
    };
    mapCanvas.addEventListener('pointerup', endMap);
    mapCanvas.addEventListener('pointercancel', endMap);
    mapCanvas.addEventListener('lostpointercapture', endMap);

    const slider = $('mileage-slider');
    slider.addEventListener('input', () => {
      if (app.state !== 'street') return;
      setStreetMileage(Number(slider.value), 'slider');
    });
    $('btn-prev-view').addEventListener('click', () => {
      if (app.state !== 'street') return;
      const idx = Math.max(0, app.street.viewIndex - 1);
      jumpToView(idx);
    });
    $('btn-next-view').addEventListener('click', () => {
      if (app.state !== 'street') return;
      const idx = Math.min(model.route.views.length - 1, app.street.viewIndex + 1);
      jumpToView(idx);
    });

    // 减少动态偏好变化
    if (window.matchMedia) {
      const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
      const onChange = () => {
        app.reducedMotion = prefersReduced();
        $('app').dataset.reducedMotion = String(app.reducedMotion);
      };
      if (mq.addEventListener) mq.addEventListener('change', onChange);
      else if (mq.addListener) mq.addListener(onChange);
    }
  }

  // ---------------------------------------------------------------------
  // 公开只读/测试 API
  function rendererInfo() {
    if (!app.renderer || !app.gl) return null;
    const gl = app.gl;
    const dbg = gl.getExtension('WEBGL_debug_renderer_info');
    const buf = new THREE.Vector2();
    app.renderer.getDrawingBufferSize(buf);
    return {
      webglVersion: gl.getParameter(gl.VERSION),
      shadingLanguageVersion: gl.getParameter(gl.SHADING_LANGUAGE_VERSION),
      vendor: dbg ? gl.getParameter(dbg.UNMASKED_VENDOR_WEBGL) : gl.getParameter(gl.VENDOR),
      renderer: dbg ? gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER),
      pixelRatio: app.renderer.getPixelRatio(),
      drawingBuffer: { width: buf.x, height: buf.y },
      viewport: { width: window.innerWidth, height: window.innerHeight, dpr: window.devicePixelRatio || 1 },
      shadowsEnabled: app.renderer.shadowMap.enabled,
      memory: { ...app.renderer.info.memory },
      render: { ...app.renderer.info.render },
      canvasCount: document.querySelectorAll('canvas').length,
      glCanvasCount: document.querySelectorAll('#gl-canvas').length,
    };
  }

  function getState() {
    const marker = markerWorldState();
    return {
      appState: app.state,
      error: app.error,
      mode: app.mode,
      quality: app.quality,
      street: { ...app.street },
      streetLength: model.route.length,
      views: model.route.views,
      simTime: app.simTime,
      timeLocked: app.timeLocked,
      reducedMotion: app.reducedMotion,
      flight: app.flight
        ? { source: app.flight.source, phase: app.flight.phase, phaseT: app.flight.phaseT, totalT: app.flight.totalT }
        : null,
      globe: {
        distance: app.globe.distance,
        selected: app.globe.selected,
        markerFrontness: marker.frontness,
        markerVisible: marker.visible,
        quaternion: app.globeGroup ? app.globeGroup.quaternion.toArray() : null,
      },
      cameraPose: app.camera
        ? {
            x: app.camera.position.x,
            y: app.camera.position.y,
            z: app.camera.position.z,
            fov: app.camera.fov,
            rotationOrder: app.camera.rotation.order,
            rotationX: app.camera.rotation.x,
            rotationY: app.camera.rotation.y,
            rotationZ: app.camera.rotation.z,
          }
        : null,
      crossing: app.lastCrossingState,
      entryCount: app.entryCount,
      exitCount: app.exitCount,
      cancelCount: app.cancelCount,
      input: {
        flags: getInputFlags(app.input),
        keys: { ...app.input.keys },
        movePointers: [...app.input.movePointers.entries()],
        lookPointerId: app.input.lookPointerId,
      },
      renderer: rendererInfo(),
      sceneStats: app.local ? app.local.stats : null,
      earthTextureReady: app.earthTextureReady,
      firstFrameMs: app.firstFrameTime,
      softErrors: app.softErrors,
      canvasCount: document.querySelectorAll('canvas').length,
      dialogsOpen: {
        help: $('help-dialog').open,
        sources: $('sources-dialog').open,
      },
      activeElement: document.activeElement ? document.activeElement.id || document.activeElement.tagName : null,
    };
  }

  const api = {
    version: model.meta.candidateName,
    model,
    getState,
    rendererInfo,
    setTime: (t, lock = true) => setTime(t, lock),
    resumeTime,
    setMileage: (m) => setStreetMileage(m, 'api'),
    setMode,
    setQuality,
    setReducedMotion: (v) => {
      app.reducedMotion = !!v;
      $('app').dataset.reducedMotion = String(app.reducedMotion);
    },
    startFlight: (source) => startFlight(source ?? 'api'),
    cancelFlight: () => cancelFlight('API 取消'),
    enterStreetInstant: () => {
      if (app.state !== 'globe') return;
      app.flightSnapshot = { distance: app.globe.distance, quat: app.globeGroup.quaternion.clone() };
      finishEnterStreet('reduced');
    },
    exitToGlobe,
    jumpToView,
    recenterView,
    resetGlobeView,
    openHelp: () => openDialog('help-dialog', $('btn-help')),
    openSources: () => openDialog('sources-dialog', $('btn-sources')),
    closeDialogs: () => {
      if ($('help-dialog').open) closeDialog('help-dialog');
      if ($('sources-dialog').open) closeDialog('sources-dialog');
    },
    simulateLoadError: () => {
      app.fakeLoadError = true;
      return initScene();
    },
    retryInit: () => initScene(),
    debug: { app },
  };
  window.__KANATA__ = api;

  // 启动
  buildHelpContent();
  buildSourcesContent();
  buildViewpointButtons();
  buildMapModel();
  bindEvents();
  $('app').dataset.reducedMotion = String(app.reducedMotion);
  initScene();
  return api;
}

export function bootKanata() {
  const env = parseEmbeddedData();
  return createApp(env);
}
