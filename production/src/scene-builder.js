// 独立 Three.js 场景构建：白模与夏日共用同一几何，只切换材质。
// 全部模型来自已校验的 scene model 与本文件内的程序规则，不复制旧样片代码。
// 第二次美术修正：局部走廊修整地表、平滑地形法线、真实窗洞与坡屋顶、确定性叶簇花瓣、
// 程序化晴空与海面、冷蓝阴影补光与完整轮轨/道口细节；仍然保留按材质合批和白模切换。

import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MATERIAL_CATALOG } from './materials-catalog.js';
import { projectPointToPolyline } from './geo.js';
import { crossingStateAt, trainPlacementAt, sampleRail } from './sim.js';
import { DEG, GeometryBuffer, normalizeGeometry, makeMatrix, transformPoint, hashText, mulberry32, clamp } from './art-geometry.js';
import { createSkyDome } from './art-sky.js';
import { createSeaMaterial, appendIslands } from './art-water.js';
import { buildTerrainAndRoads } from './art-terrain.js';
import { appendBuilding } from './art-buildings.js';
import { appendHydrangea, appendTree, appendRoadsideGrass } from './art-vegetation.js';
import { appendRetainingWalls, appendRoadsideProps, appendUtilityPolesAndWires, appendGuardrails } from './art-props.js';
import { buildTrainCarGeometries } from './art-train.js';

export function createMaterialLibrary() {
  const cache = new Map();
  function get(key, mode) {
    const id = `${key}|${mode}`;
    if (cache.has(id)) return cache.get(id);
    const entry = MATERIAL_CATALOG[key];
    if (!entry) {
      const fallback = new THREE.MeshLambertMaterial({ color: mode === 'white' ? '#d8d6d0' : '#ff00ff' });
      fallback.name = `${key}:${mode}`;
      cache.set(id, fallback);
      return fallback;
    }
    if (key === 'summerSea') {
      const sea = createSeaMaterial(key, mode, entry);
      cache.set(id, sea);
      return sea;
    }
    const cfg = (mode === 'white' ? entry.white : entry.summer) ?? {};
    const transparent = !!cfg.transparent;
    const doubleSided = !!(cfg.doubleSided || entry.summer?.doubleSided);
    const usePhong = (cfg.roughness != null && cfg.roughness <= 0.38) || (cfg.metalness ?? 0) >= 0.25;
    const baseColor = new THREE.Color(cfg.color ?? '#cccccc');
    const params = {
      color: baseColor,
      transparent,
      opacity: cfg.opacity ?? 1,
      depthWrite: cfg.depthWrite ?? !transparent,
      side: doubleSided ? THREE.DoubleSide : THREE.FrontSide,
      vertexColors: !!cfg.vertexColors,
    };
    if (cfg.emissive) {
      params.emissive = new THREE.Color(cfg.emissive);
      params.emissiveIntensity = cfg.emissiveIntensity ?? 0.7;
    }
    let mat;
    if (usePhong) {
      mat = new THREE.MeshPhongMaterial({
        ...params,
        specular: new THREE.Color((cfg.metalness ?? 0) >= 0.4 ? '#f2f7fb' : '#bfd6e6'),
        shininess: cfg.roughness != null ? Math.max(8, (1 - cfg.roughness) * 180) : 48,
      });
    } else {
      mat = new THREE.MeshLambertMaterial(params);
    }
    if (doubleSided) mat.shadowSide = THREE.DoubleSide;
    mat.name = `${key}:${mode}`;
    cache.set(id, mat);
    return mat;
  }
  return { get, cache };
}

function pointInFootprint(fp, x, z) {
  let inside = false;
  for (let i = 0, j = fp.length - 2; i < fp.length - 1; j = i++) {
    const xi = fp[i][0];
    const zi = fp[i][1];
    const xj = fp[j][0];
    const zj = fp[j][1];
    if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-30) + xi) inside = !inside;
  }
  return inside;
}

export function buildLocalScene(model, initialMode = 'summer') {
  const scene = new THREE.Scene();
  const matLib = createMaterialLibrary();
  const buckets = new Map();
  const materialMeshes = [];
  const dynamicMeshes = [];
  let mode = initialMode === 'white' ? 'white' : 'summer';
  let lastTime = 0;

  const stats = {
    geometriesAdded: 0,
    verticesByBucket: {},
    windows: 0,
    hydrangeas: 0,
    trees: 0,
    buildings: 0,
    terrainCells: 0,
    terrainAdjustedVertices: 0,
  };

  function bucketFor(key, castShadow, receiveShadow) {
    const bucketKey = `${key}|${castShadow ? 1 : 0}|${receiveShadow ? 1 : 0}`;
    let b = buckets.get(bucketKey);
    if (!b) {
      b = { key, castShadow, receiveShadow, geoms: [], buffer: null };
      buckets.set(bucketKey, b);
    }
    return b;
  }

  function getBuf(key, { castShadow = false, receiveShadow = true } = {}) {
    const b = bucketFor(key, castShadow, receiveShadow);
    if (!b.buffer) b.buffer = new GeometryBuffer();
    return b.buffer;
  }

  function addGeom(key, geom, { castShadow = false, receiveShadow = true } = {}) {
    if (!geom) return;
    const normalized = normalizeGeometry(geom);
    if (!normalized) return;
    const b = bucketFor(key, castShadow, receiveShadow);
    b.geoms.push(normalized);
    stats.geometriesAdded++;
  }

  // --- 天空、雾与光照 ---
  const sky = createSkyDome(scene);
  const sunDir = new THREE.Vector3(-0.52, 0.76, -0.42).normalize();
  const hemi = new THREE.HemisphereLight(0xd8ecff, 0x96b0d2, 2.0);
  scene.add(hemi);
  const ambient = new THREE.AmbientLight(0xcfe2f5, 0.12);
  scene.add(ambient);
  const sun = new THREE.DirectionalLight(0xfff2d8, 2.75);
  const sunTarget = new THREE.Vector3(0, 12, -42);
  sun.position.copy(sunTarget).addScaledVector(sunDir, 155);
  sun.target.position.copy(sunTarget);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.camera.left = -78;
  sun.shadow.camera.right = 78;
  sun.shadow.camera.top = 88;
  sun.shadow.camera.bottom = -88;
  sun.shadow.camera.near = 10;
  sun.shadow.camera.far = 300;
  sun.shadow.bias = -0.00045;
  sun.shadow.normalBias = 0.04;
  sun.shadow.camera.updateProjectionMatrix();
  scene.add(sun);
  scene.add(sun.target);
  sky.setSunDirection(sunDir);

  function updateAtmosphere() {
    if (mode === 'white') {
      scene.fog = new THREE.Fog(0xe4e3de, 150, 720);
      hemi.intensity = 1.75;
      hemi.color.set('#ffffff');
      hemi.groundColor.set('#9c9b96');
      ambient.intensity = 0.1;
      ambient.color.set('#ffffff');
      sun.color.set('#ffffff');
      sun.intensity = 2.3;
    } else {
      scene.fog = new THREE.Fog(0xc6e2f0, 190, 1050);
      hemi.intensity = 2.0;
      hemi.color.set('#d8ecff');
      hemi.groundColor.set('#96b0d2');
      ambient.intensity = 0.12;
      ambient.color.set('#cfe2f5');
      sun.color.set('#fff2d8');
      sun.intensity = 2.75;
    }
    sky.setMode(mode);
    for (const mat of matLib.cache.values()) {
      if (mat.userData?.sea) {
        mat.uniforms.uSunDir.value.copy(sunDir);
      }
    }
  }

  // --- 地形、道路、边沟与路缘 ---
  const terrainInfo = buildTerrainAndRoads(model, getBuf, stats, addGeom);
  const { terrainSampler, surfaceYAt } = terrainInfo;

  // --- 海面与远岛 ---
  {
    const seaGeom = new THREE.PlaneGeometry(2600, 2600, 1, 1);
    seaGeom.rotateX(-Math.PI / 2);
    const seaLevel = model.rules.seaSky?.seaLevel ?? 0.0;
    const seaMat = matLib.get('summerSea', mode);
    const sea = new THREE.Mesh(seaGeom, seaMat);
    sea.position.set(0, seaLevel, 700);
    sea.receiveShadow = false;
    sea.castShadow = false;
    sea.userData.materialKey = 'summerSea';
    scene.add(sea);
  }
  appendIslands(getBuf, model);

  // --- 轨道、道砟、枕木、接触网与道口铺面 ---
  const rail = model.rail;
  const railBaseY = rail.baselineY ?? 10.3;
  const trackTopY = railBaseY + 0.12;
  const railSMin = Math.max(0, rail.crossing.s - 130);
  const railSMax = Math.min(rail.length, rail.crossing.s + 130);
  {
    const pts = [];
    for (let s = railSMin; s <= railSMax; s += 2) {
      const p = sampleRail(rail, s);
      if (p) pts.push({ x: p.x, z: p.z, s });
    }
    const last = sampleRail(rail, railSMax);
    if (last) pts.push({ x: last.x, z: last.z, s: railSMax });
    // 道砟带
    const ballastPts = pts.map((p, idx) => {
      const prev = pts[Math.max(0, idx - 1)];
      const next = pts[Math.min(pts.length - 1, idx + 1)];
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      return { x: p.x, z: p.z, nx: tz, nz: -tx };
    });
    const ballastBuf = getBuf('summerBallast', { castShadow: false, receiveShadow: true });
    const rngBallast = mulberry32(hashText('ballast'));
    for (let i = 0; i < ballastPts.length - 1; i++) {
      const a = ballastPts[i];
      const b = ballastPts[i + 1];
      const w = 1.68;
      const yA = railBaseY + 0.014;
      const yB = yA;
      const cA = [0.9 + rngBallast() * 0.14, 0.9 + rngBallast() * 0.12, 0.9 + rngBallast() * 0.1];
      const cB = [0.9 + rngBallast() * 0.14, 0.9 + rngBallast() * 0.12, 0.9 + rngBallast() * 0.1];
      const aL = { x: a.x + a.nx * w, y: yA, z: a.z + a.nz * w, c: cA };
      const aR = { x: a.x - a.nx * w, y: yA, z: a.z - a.nz * w, c: cA };
      const bL = { x: b.x + b.nx * w, y: yB, z: b.z + b.nz * w, c: cB };
      const bR = { x: b.x - b.nx * w, y: yB, z: b.z - b.nz * w, c: cB };
      ballastBuf.quad(aL, bL, bR, aR, null, { x: 0, y: 1, z: 0 });
      // 道砟边坡
      const sk = 0.18;
      const skY = yA - 0.16;
      ballastBuf.quad(
        { ...aL, y: yA },
        { ...bL, y: yB },
        { x: bL.x + b.nx * sk, y: skY, z: bL.z + b.nz * sk },
        { x: aL.x + a.nx * sk, y: skY, z: aL.z + a.nz * sk },
        null,
        { x: a.nx, y: 0.1, z: a.nz },
      );
      ballastBuf.quad(
        { ...aR, y: yA },
        { ...bR, y: yB },
        { x: bR.x - b.nx * sk, y: skY, z: bR.z - b.nz * sk },
        { x: aR.x - a.nx * sk, y: skY, z: aR.z - a.nz * sk },
        null,
        { x: -a.nx, y: 0.1, z: -a.nz },
      );
    }
    // 枕木
    const sleeperBuf = getBuf('summerSleeper', { castShadow: false, receiveShadow: true });
    const rngSleeper = mulberry32(hashText('sleepers'));
    for (let s = railSMin; s <= railSMax; s += 0.68) {
      const p = sampleRail(rail, s);
      if (!p) continue;
      const tint = 0.88 + rngSleeper() * 0.18;
      sleeperBuf.box(p.x, railBaseY + 0.05, p.z, 0.22, 0.07, 2.15, {
        ry: Math.PI / 2 - p.bearing * DEG,
        color: [tint, tint * 0.97, tint * 0.92],
      });
    }
    // 钢轨：轨顶与轮底同高（trackTopY）
    const railBuf = getBuf('summerRailSteel', { castShadow: false, receiveShadow: false });
    const railPts = [];
    for (let s = railSMin; s <= railSMax; s += 2) {
      const p = sampleRail(rail, s);
      if (!p) continue;
      const prev = sampleRail(rail, Math.max(railSMin, s - 2));
      const next = sampleRail(rail, Math.min(railSMax, s + 2));
      let tx = next.x - prev.x;
      let tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      railPts.push({ x: p.x, z: p.z, nx: tz, nz: -tx });
    }
    const lastRail = sampleRail(rail, railSMax);
    if (lastRail && railPts.length) {
      const prev = sampleRail(rail, Math.max(railSMin, railSMax - 2));
      let tx = lastRail.x - prev.x;
      let tz = lastRail.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      tx /= tl;
      tz /= tl;
      railPts.push({ x: lastRail.x, z: lastRail.z, nx: tz, nz: -tx });
    }
    for (const lateral of [-0.5335, 0.5335]) {
      for (let i = 0; i < railPts.length - 1; i++) {
        const a = railPts[i];
        const b = railPts[i + 1];
        const halfW = 0.04;
        const aCx = a.x + a.nx * lateral;
        const aCz = a.z + a.nz * lateral;
        const bCx = b.x + b.nx * lateral;
        const bCz = b.z + b.nz * lateral;
        const aL = { x: aCx + a.nx * halfW, y: trackTopY, z: aCz + a.nz * halfW };
        const aR = { x: aCx - a.nx * halfW, y: trackTopY, z: aCz - a.nz * halfW };
        const bL = { x: bCx + b.nx * halfW, y: trackTopY, z: bCz + b.nz * halfW };
        const bR = { x: bCx - b.nx * halfW, y: trackTopY, z: bCz - b.nz * halfW };
        const steelTop = [1.05, 1.06, 1.05];
        railBuf.quad({ ...aL, c: steelTop }, { ...bL, c: steelTop }, { ...bR, c: steelTop }, { ...aR, c: steelTop }, steelTop, { x: 0, y: 1, z: 0 });
        const sideC = [0.82, 0.85, 0.87];
        const botY = trackTopY - 0.075;
        railBuf.quad(
          { ...aL, y: trackTopY, c: steelTop },
          { ...bL, y: trackTopY, c: steelTop },
          { ...bL, y: botY, c: sideC },
          { ...aL, y: botY, c: sideC },
          null,
          { x: a.nx, y: 0, z: a.nz },
        );
        railBuf.quad(
          { ...aR, y: trackTopY, c: steelTop },
          { ...bR, y: trackTopY, c: steelTop },
          { ...bR, y: botY, c: sideC },
          { ...aR, y: botY, c: sideC },
          null,
          { x: -a.nx, y: 0, z: -a.nz },
        );
      }
    }
    // 接触网杆与架空线
    const poleList = [rail.crossing.s - 52, rail.crossing.s - 26, rail.crossing.s + 26, rail.crossing.s + 52];
    const wireAnchors = [];
    const catBuf = getBuf('summerCatenary', { castShadow: true, receiveShadow: true });
    const catWireBuf = getBuf('summerCatenary', { castShadow: false, receiveShadow: false });
    for (const s of poleList) {
      const p = sampleRail(rail, s);
      if (!p) continue;
      const prev = sampleRail(rail, s - 1);
      const next = sampleRail(rail, s + 1);
      const tx = next.x - prev.x;
      const tz = next.z - prev.z;
      const tl = Math.hypot(tx, tz) || 1;
      const nx = tz / tl;
      const nz = -tx / tl;
      const px = p.x + nx * 2.55;
      const pz = p.z + nz * 2.55;
      catBuf.tube({ x: px, y: railBaseY - 0.1, z: pz }, { x: px, y: railBaseY + 6.25, z: pz }, 0.16, 0.105, {
        segments: 8,
        color: [0.96, 0.96, 0.94],
        capStart: false,
        capEnd: true,
      });
      catBuf.box(px, railBaseY + 0.18, pz, 0.42, 0.28, 0.42, { color: [0.92, 0.92, 0.9] });
      const armCenterX = p.x + nx * 1.28;
      const armCenterZ = p.z + nz * 1.28;
      catBuf.box(armCenterX, railBaseY + 6.05, armCenterZ, 2.8, 0.09, 0.09, {
        ry: Math.PI - p.bearing * DEG,
        color: [0.94, 0.94, 0.92],
      });
      // 斜撑
      catBuf.tube(
        { x: px, y: railBaseY + 5.25, z: pz },
        { x: armCenterX - nx * 0.9, y: railBaseY + 5.98, z: armCenterZ - nz * 0.9 },
        0.04,
        0.03,
        { segments: 4, color: [0.9, 0.91, 0.92], capStart: false, capEnd: false },
      );
      // 绝缘子
      for (const off of [-0.25, 0.25]) {
        const ix = p.x + nx * off;
        const iz = p.z + nz * off;
        catBuf.tube(
          { x: ix, y: railBaseY + 5.86, z: iz },
          { x: ix, y: railBaseY + 6.02, z: iz },
          0.055,
          0.045,
          { segments: 6, color: [0.94, 0.9, 0.82], capStart: true, capEnd: true },
        );
      }
      wireAnchors.push({ x: p.x, y: railBaseY + 5.82, z: p.z });
    }
    for (let i = 0; i < wireAnchors.length - 1; i++) {
      const a = wireAnchors[i];
      const b = wireAnchors[i + 1];
      for (const lateral of [-0.25, 0.25]) {
        const wpts = [];
        for (let k = 0; k <= 8; k++) {
          const t = k / 8;
          wpts.push(
            new THREE.Vector3(
              a.x + (b.x - a.x) * t + lateral * 0.25,
              a.y + (b.y - a.y) * t - 0.32 * 4 * t * (1 - t),
              a.z + (b.z - a.z) * t + lateral * 0.1,
            ),
          );
        }
        for (let k = 0; k < wpts.length - 1; k++) {
          catWireBuf.tube(
            { x: wpts[k].x, y: wpts[k].y, z: wpts[k].z },
            { x: wpts[k + 1].x, y: wpts[k + 1].y, z: wpts[k + 1].z },
            0.018,
            0.018,
            { segments: 3, color: [0.92, 0.94, 0.97], capStart: k === 0, capEnd: k === wpts.length - 2 },
          );
        }
      }
    }
    // 道口铺面：轨顶略高于铺面，轮轨仍共用同一轨顶基准。
    const deckBuf = getBuf('summerAsphaltCrossing', { castShadow: false, receiveShadow: true });
    const deckTop = trackTopY - 0.03;
    deckBuf.box(0, deckTop - 0.06, 0, 5.6, 0.12, 3.5, { color: [0.98, 0.99, 0.99] });
    // 轨旁护轮槽
    const grooveBuf = getBuf('summerConcreteDark', { castShadow: false, receiveShadow: true });
    for (const zc of [-0.5335, 0.5335]) {
      grooveBuf.box(0, deckTop + 0.004, zc - 0.115, 5.56, 0.012, 0.07, { color: [0.82, 0.84, 0.86] });
      grooveBuf.box(0, deckTop + 0.004, zc + 0.115, 5.56, 0.012, 0.07, { color: [0.82, 0.84, 0.86] });
    }
    // 道口两端黄色警示边条与停止线
    const yWarn = getBuf('summerCrossingYellow', { castShadow: false, receiveShadow: false });
    yWarn.box(0, deckTop + 0.006, -1.79, 5.6, 0.012, 0.1, { color: [0.98, 0.98, 0.96] });
    yWarn.box(0, deckTop + 0.006, 1.79, 5.6, 0.012, 0.1, { color: [0.98, 0.98, 0.96] });
    const stopY = surfaceYAt(0, -3.05);
    if (stopY != null) {
      const lineBuf = getBuf('summerRoadLine', { castShadow: false, receiveShadow: false });
      lineBuf.box(0, stopY + 0.018, -3.05, 4.3, 0.012, 0.22, { color: [1, 1, 1] });
    }
  }

  // --- 建筑 ---
  function distToRoute(x, z) {
    const hit = projectPointToPolyline(model.route.nodes, x, z);
    return hit ? hit.distance : Infinity;
  }
  for (const b of model.buildings) {
    if (b.type !== 'building') continue;
    appendBuilding(b, { model, getBuf, stats, distToRoute });
  }

  // --- 挡墙 ---
  appendRetainingWalls(model, getBuf, terrainSampler);

  // --- 植被 ---
  for (const ent of model.entities.filter((e) => e.type === 'vegetation' && e.subtype === 'hydrangea')) {
    const g = ent.geometry;
    const renderY = surfaceYAt(g.x, g.z);
    const wrapped = renderY == null ? ent : { ...ent, geometry: { ...g, y: renderY } };
    appendHydrangea(wrapped, getBuf);
    stats.hydrangeas++;
  }
  for (const ent of model.entities.filter((e) => e.type === 'vegetation' && e.subtype === 'tree')) {
    const g = ent.geometry;
    const renderY = surfaceYAt(g.x, g.z);
    const wrapped = renderY == null ? ent : { ...ent, geometry: { ...g, y: renderY } };
    appendTree(wrapped, getBuf);
    stats.trees++;
  }

  // --- 道边物件与杆线 ---
  appendRoadsideProps(model, getBuf, terrainSampler, model.route.nodes, surfaceYAt);
  appendGuardrails(model, getBuf, surfaceYAt);
  appendUtilityPolesAndWires(model, getBuf, terrainSampler, surfaceYAt, sunDir, model.route.nodes);

  // --- 路肩草丛 ---
  {
    const wallSegs = [];
    for (const wall of model.entities.filter((e) => e.type === 'wall')) {
      const wp = wall.geometry.points;
      for (let i = 0; i < wp.length - 1; i++) wallSegs.push([wp[i], wp[i + 1]]);
    }
    const avoidCircles = [];
    for (const ent of model.entities) {
      if (ent.type === 'vegetation' && ent.geometry && Number.isFinite(ent.geometry.x)) {
        avoidCircles.push({ x: ent.geometry.x, z: ent.geometry.z, r: ent.subtype === 'tree' ? 0.55 : (ent.geometry.radius ?? 0.6) * 0.9 });
      } else if (ent.type === 'prop' && ent.geometry && Number.isFinite(ent.geometry.x)) {
        avoidCircles.push({ x: ent.geometry.x, z: ent.geometry.z, r: 0.95 });
      }
    }
    const avoid = (x, z) => {
      for (const c of avoidCircles) {
        if (Math.hypot(x - c.x, z - c.z) < c.r) return true;
      }
      for (const seg of wallSegs) {
        const dx = seg[1].x - seg[0].x;
        const dz = seg[1].z - seg[0].z;
        const l2 = dx * dx + dz * dz || 1;
        const t = clamp(((x - seg[0].x) * dx + (z - seg[0].z) * dz) / l2, 0, 1);
        if (Math.hypot(x - (seg[0].x + dx * t), z - (seg[0].z + dz * t)) < 0.68) return true;
      }
      for (const b of model.buildings) {
        const fp = b.footprint;
        let minX = Infinity;
        let maxX = -Infinity;
        let minZ = Infinity;
        let maxZ = -Infinity;
        for (let i = 0; i < fp.length - 1; i++) {
          minX = Math.min(minX, fp[i][0]);
          maxX = Math.max(maxX, fp[i][0]);
          minZ = Math.min(minZ, fp[i][1]);
          maxZ = Math.max(maxZ, fp[i][1]);
        }
        if (x < minX - 0.5 || x > maxX + 0.5 || z < minZ - 0.5 || z > maxZ + 0.5) continue;
        if (pointInFootprint(fp, x, z)) return true;
      }
      return false;
    };
    appendRoadsideGrass(model, surfaceYAt, terrainInfo.sampleProfile, avoid, getBuf);
  }

  // --- 道口静态设施与动态灯/栏杆 ---
  const crossingEnt = model.entities.find((e) => e.type === 'crossing');
  const crossingCfg = model.rules.crossing;
  const crossingS = model.rail.crossing.s;
  const lamps = [];
  const gateArms = [];
  if (crossingEnt) {
    const g = crossingEnt.geometry;
    const baseY = railBaseY;
    const concreteBuf = getBuf('summerConcrete', { castShadow: true, receiveShadow: true });
    const postBuf = getBuf(crossingEnt.slots.post, { castShadow: true, receiveShadow: true });
    const yellowBuf = getBuf(crossingEnt.slots.yellow, { castShadow: true, receiveShadow: true });
    const blackBuf = getBuf(crossingEnt.slots.black, { castShadow: true, receiveShadow: true });
    const darkBuf = getBuf(crossingEnt.slots.dark, { castShadow: true, receiveShadow: true });
    for (const post of g.posts) {
      // 基座与立柱
      concreteBuf.box(post.x, baseY + 0.17, post.z, 0.62, 0.34, 0.62, { color: [0.94, 0.94, 0.91] });
      postBuf.tube({ x: post.x, y: baseY + 0.3, z: post.z }, { x: post.x, y: baseY + 3.62, z: post.z }, 0.105, 0.082, {
        segments: 8,
        color: [0.98, 0.98, 0.96],
        capStart: false,
        capEnd: true,
      });
      // 黄黑警示环带
      for (let bi = 0; bi < 4; bi++) {
        const by = baseY + 0.72 + bi * 0.16;
        const bBuf = bi % 2 === 0 ? yellowBuf : blackBuf;
        bBuf.tube({ x: post.x, y: by, z: post.z }, { x: post.x, y: by + 0.16, z: post.z }, 0.12, 0.119, {
          segments: 8,
          color: [1, 1, 1],
          capStart: false,
          capEnd: false,
        });
      }
      // 交叉警示牌（双面）
      for (const faceZ of [post.z - 0.12, post.z + 0.1]) {
        for (const rot of [Math.PI / 4, -Math.PI / 4]) {
          darkBuf.box(post.x, baseY + 2.95, faceZ, 0.98, 0.19, 0.035, { rz: rot, color: [0.92, 0.92, 0.92] });
          yellowBuf.box(post.x, baseY + 2.95, faceZ + (faceZ < post.z ? -0.015 : 0.015), 0.88, 0.13, 0.045, { rz: rot, color: [1, 1, 1] });
        }
      }
      // 警示灯箱与遮檐
      const lampFaceZ = post.z - 0.2;
      darkBuf.box(post.x, baseY + 2.35, post.z - 0.13, 0.7, 0.44, 0.12, { color: [0.96, 0.96, 0.96] });
      darkBuf.box(post.x - 0.21, baseY + 2.53, lampFaceZ, 0.3, 0.05, 0.22, { color: [0.94, 0.94, 0.94] });
      darkBuf.box(post.x + 0.21, baseY + 2.53, lampFaceZ, 0.3, 0.05, 0.22, { color: [0.94, 0.94, 0.94] });
      // 下方辅助警示牌
      postBuf.box(post.x, baseY + 1.95, post.z - 0.12, 0.34, 0.24, 0.035, { color: [0.98, 0.97, 0.92] });
      // 栏杆机箱
      darkBuf.box(post.x + (post.side === 1 ? 0.22 : -0.22), baseY + 1.02, post.z + 0.1, 0.34, 0.5, 0.3, { color: [0.92, 0.93, 0.94] });
      // 动态红灯
      for (let li = 0; li < 2; li++) {
        const lamp = new THREE.Mesh(
          normalizeGeometry(new THREE.SphereGeometry(0.115, 10, 8)),
          matLib.get(crossingEnt.slots.dark, mode),
        );
        lamp.position.set(post.x + (li === 0 ? -0.21 : 0.21), baseY + 2.35, lampFaceZ);
        lamp.userData.materialKey = crossingEnt.slots.dark;
        lamp.userData.baseKey = crossingEnt.slots.dark;
        lamp.userData.isLamp = true;
        lamp.userData.lampOn = false;
        lamp.userData.onKey = crossingEnt.slots.lamp;
        scene.add(lamp);
        dynamicMeshes.push(lamp);
        lamps.push({ mesh: lamp, side: post.side, index: li, onKey: crossingEnt.slots.lamp, offKey: crossingEnt.slots.dark });
      }
      // 栏杆臂（绕立柱枢轴旋转）
      const sign = post.side === 1 ? -1 : 1;
      const pivot = new THREE.Group();
      pivot.position.set(post.x, baseY + g.gateArmHeight, post.z);
      scene.add(pivot);
      const armLen = post.armLength;
      const segs = 6;
      const armY = new GeometryBuffer();
      const armB = new GeometryBuffer();
      for (let si = 0; si < segs; si++) {
        const segLen = armLen / segs;
        const target = si % 2 === 0 ? armY : armB;
        target.box(sign * segLen * (si + 0.5), 0, 0, segLen * 0.99, 0.115, 0.08, { color: [1, 1, 1] });
      }
      for (const [key, buffer] of [
        [crossingEnt.slots.yellow, armY],
        [crossingEnt.slots.black, armB],
      ]) {
        if (!buffer.vertexCount) continue;
        const geom = buffer.toGeometry();
        const mesh = new THREE.Mesh(geom, matLib.get(key, mode));
        mesh.castShadow = true;
        mesh.userData.materialKey = key;
        pivot.add(mesh);
        dynamicMeshes.push(mesh);
      }
      const counter = new THREE.Mesh(normalizeGeometry(new THREE.BoxGeometry(0.32, 0.3, 0.18)), matLib.get(crossingEnt.slots.dark, mode));
      counter.position.x = -sign * 0.28;
      counter.castShadow = true;
      counter.userData.materialKey = crossingEnt.slots.dark;
      pivot.add(counter);
      dynamicMeshes.push(counter);
      gateArms.push({ pivot, sign });
    }
  }

  // --- 动态：两节电车 ---
  const trainEnt = model.entities.find((e) => e.type === 'train');
  const trainCfg = {
    ...model.rules.train,
    ...model.rules.crossing,
    carCount: model.rules.train.carCount,
    carLength: model.rules.train.carLength,
    carGap: model.rules.train.carGap,
    width: model.rules.train.width,
    height: model.rules.train.height,
    bogieOffset: model.rules.train.carLength * 0.32,
    wheelRadius: 0.43,
    speedMetresPerSecond: model.rules.crossing.speedMetresPerSecond,
  };
  const trainCars = [];
  if (trainEnt) {
    const tg = trainEnt.geometry;
    for (let ci = 0; ci < tg.carCount; ci++) {
      const group = new THREE.Group();
      scene.add(group);
      const parts = buildTrainCarGeometries(trainEnt, ci, { pantographTopY: 5.38 });
      for (const part of parts) {
        const mesh = new THREE.Mesh(part.geometry, matLib.get(part.key, mode));
        mesh.castShadow = part.castShadow;
        mesh.receiveShadow = part.receiveShadow;
        mesh.userData.materialKey = part.key;
        group.add(mesh);
        dynamicMeshes.push(mesh);
      }
      trainCars.push(group);
    }
  }

  // --- 最终静态合批 ---
  for (const bucket of buckets.values()) {
    if (bucket.buffer && bucket.buffer.vertexCount) {
      const g = bucket.buffer.toGeometry();
      if (g) {
        bucket.geoms.push(g);
        stats.geometriesAdded++;
      }
    }
    if (!bucket.geoms.length) continue;
    let merged;
    if (bucket.geoms.length === 1) merged = bucket.geoms[0];
    else merged = mergeGeometries(bucket.geoms, false);
    if (!merged) {
      for (const g of bucket.geoms) {
        const mesh = new THREE.Mesh(g, matLib.get(bucket.key, mode));
        mesh.castShadow = bucket.castShadow;
        mesh.receiveShadow = bucket.receiveShadow;
        mesh.userData.materialKey = bucket.key;
        scene.add(mesh);
        materialMeshes.push(mesh);
        const pos = g.getAttribute('position');
        stats.verticesByBucket[bucket.key] = (stats.verticesByBucket[bucket.key] ?? 0) + (pos?.count ?? 0);
      }
      continue;
    }
    const pos = merged.getAttribute('position');
    stats.verticesByBucket[bucket.key] = (stats.verticesByBucket[bucket.key] ?? 0) + (pos?.count ?? 0);
    const mesh = new THREE.Mesh(merged, matLib.get(bucket.key, mode));
    mesh.castShadow = bucket.castShadow;
    mesh.receiveShadow = bucket.receiveShadow;
    mesh.userData.materialKey = bucket.key;
    scene.add(mesh);
    materialMeshes.push(mesh);
  }
  for (const bucket of buckets.values()) bucket.geoms.length = 0;

  // --- 模式与更新 ---
  updateAtmosphere();

  function setMode(nextMode) {
    if (nextMode !== 'white' && nextMode !== 'summer') return;
    mode = nextMode;
    for (const mesh of materialMeshes) {
      mesh.material = matLib.get(mesh.userData.materialKey, mode);
    }
    scene.traverse((obj) => {
      if (obj.isMesh && obj.userData.materialKey && !materialMeshes.includes(obj)) {
        if (obj.userData.isLamp && obj.userData.lampOn) {
          obj.material = matLib.get(obj.userData.onKey ?? obj.userData.materialKey, mode);
        } else {
          obj.material = matLib.get(obj.userData.materialKey, mode);
        }
      }
    });
    updateAtmosphere();
  }

  function update(timeSeconds) {
    lastTime = timeSeconds;
    sky.update(timeSeconds);
    for (const mat of matLib.cache.values()) {
      if (mat.userData?.sea) mat.uniforms.uTime.value = Number.isFinite(timeSeconds) ? timeSeconds : 0;
    }
    const st = crossingStateAt(timeSeconds, trainCfg, crossingS);
    for (const lamp of lamps) {
      let on = false;
      if (st.warning.active) {
        const phase = st.warning.blinkPhase;
        on = lamp.index === 0 ? phase === 0 : phase === 1;
      }
      lamp.mesh.userData.isLamp = true;
      lamp.mesh.userData.lampOn = on;
      lamp.mesh.userData.onKey = lamp.onKey;
      lamp.mesh.material = matLib.get(on ? lamp.onKey : lamp.offKey, mode);
    }
    for (const arm of gateArms) {
      const raised = (1 - st.gate.downAmount) * (Math.PI / 2);
      arm.pivot.rotation.z = arm.sign * raised;
    }
    if (trainEnt && trainCars.length) {
      const placement = trainPlacementAt(timeSeconds, trainCfg, rail);
      for (let i = 0; i < trainCars.length; i++) {
        const car = trainCars[i];
        const info = placement.cars[i];
        const visible = st.trainVisible && info && Math.abs(info.centerS - rail.crossing.s) < 125;
        car.visible = visible;
        if (!visible || !info) continue;
        car.position.set(info.center.x, trackTopY, info.center.z);
        const bearingRad = info.center.bearing * DEG;
        car.rotation.y = Math.PI / 2 - bearingRad;
      }
    }
    return st;
  }

  function dispose() {
    const geometries = new Set();
    scene.traverse((obj) => {
      if (obj.isMesh && obj.geometry) geometries.add(obj.geometry);
    });
    for (const g of geometries) g.dispose();
    for (const mat of matLib.cache.values()) mat.dispose();
    sky.dispose();
  }

  function setShadows(enabled, mapSize = 2048) {
    sun.castShadow = !!enabled;
    if (enabled && sun.shadow.mapSize.width !== mapSize) {
      sun.shadow.mapSize.set(mapSize, mapSize);
      if (sun.shadow.map) {
        sun.shadow.map.dispose();
        sun.shadow.map = null;
      }
    }
  }

  setMode(mode);
  update(0);

  return {
    scene,
    matLib,
    setMode,
    getMode: () => mode,
    update,
    getLastTime: () => lastTime,
    setShadows,
    dispose,
    stats,
    handles: {
      lamps,
      gateArms,
      trainCars,
      sun,
      sky: sky.mesh,
      skyDome: sky,
      dynamicMeshes,
      materialMeshes,
      crossingCfg,
    },
  };
}
