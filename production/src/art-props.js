// 道边构件与挡墙：块石/混凝土挡墙压顶与泄水孔、售货机、自行车、路牌、电杆与架空线。
// 全部由规则几何与顶点色组成，保持模型给定位置和朝向，仅补充近景细节与贴地处理。

import * as THREE from 'three';
import { projectPointToPolyline, samplePolyline } from './geo.js';
import { clamp, distanceToSegment2D } from './art-geometry.js';

function localPoint(baseX, baseY, baseZ, rotY, lx, ly, lz) {
  const c = Math.cos(rotY);
  const s = Math.sin(rotY);
  return { x: baseX + c * lx + s * lz, y: baseY + ly, z: baseZ - s * lx + c * lz };
}

function yawToRoute(routeNodes, x, z, fallbackBearing) {
  let best = { x: 0, z: 0, d: Infinity };
  for (const n of routeNodes) {
    const d = Math.hypot(n.x - x, n.z - z);
    if (d < best.d) best = { x: n.x, z: n.z, d };
  }
  const dx = best.x - x;
  const dz = best.z - z;
  if (Math.hypot(dx, dz) < 0.2) return -(fallbackBearing ?? 0) * (Math.PI / 180);
  return Math.atan2(dx, dz);
}

export function appendRetainingWalls(model, getBuf, terrainSampler) {
  for (const wall of model.entities.filter((e) => e.type === 'wall')) {
    const pts = wall.geometry.points;
    if (!pts || pts.length < 2) continue;
    const t = wall.geometry.thickness ?? 0.26;
    const bodyBuf = getBuf(wall.slots.body, { castShadow: true, receiveShadow: true });
    const capBuf = getBuf(wall.slots.cap, { castShadow: true, receiveShadow: true });
    const jointBuf = getBuf('summerWallJoint', { castShadow: false, receiveShadow: true });
    const isStone = wall.slots.body === 'summerStoneWall';
    for (let i = 0; i < pts.length - 1; i++) {
      const a = pts[i];
      const b = pts[i + 1];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const len = Math.hypot(dx, dz);
      if (len < 1e-4) continue;
      const ex = dx / len;
      const ez = dz / len;
      const nLx = ez;
      const nLz = -ex;
      const hx = nLx * t * 0.5;
      const hz = nLz * t * 0.5;
      const ta = terrainSampler(a.x, a.z);
      const tb = terrainSampler(b.x, b.z);
      const tm = terrainSampler((a.x + b.x) * 0.5, (a.z + b.z) * 0.5);
      const groundVals = [ta, tb, tm].filter((s) => s.status === 'ok').map((s) => s.height);
      const groundMin = groundVals.length ? Math.min(...groundVals) : null;
      const groundMid = groundVals.length ? (ta.status === 'ok' ? ta.height : groundVals[0]) : a.bottomY + 0.22;
      const bottomY = Math.min(a.bottomY, b.bottomY, groundMin != null ? groundMin - 0.45 : a.bottomY - 0.45);
      const topA = a.topY;
      const topB = b.topY;
      const bodyTopA = topA - 0.065;
      const bodyTopB = topB - 0.065;
      const midX = (a.x + b.x) * 0.5;
      const midZ = (a.z + b.z) * 0.5;
      const midYTop = (topA + topB) * 0.5;
      // 朝向路线的一侧做精细处理
      const nearRoute = projectPointToPolyline(model.route.nodes, midX, midZ);
      const toRoute = nearRoute ? { x: nearRoute.x - midX, z: nearRoute.z - midZ } : { x: 0, z: 0 };
      const facingSign = toRoute.x * nLx + toRoute.z * nLz >= 0 ? 1 : -1;
      const fNx = nLx * facingSign;
      const fNz = nLz * facingSign;
      const fHalf = t * 0.5;
      const height = Math.max(0.1, midYTop - bottomY);
      const faceColorLow = isStone ? [0.76, 0.76, 0.74] : [0.84, 0.85, 0.85];
      const faceColorHigh = isStone ? [0.84, 0.84, 0.81] : [1.0, 0.99, 0.96];
      const faceColorTop = isStone ? [0.78, 0.78, 0.75] : [0.97, 0.96, 0.93];
      // 左右两个墙面
      for (const sign of [-1, 1]) {
        const nx = nLx * sign;
        const nz = nLz * sign;
        const offX = nx * t * 0.5;
        const offZ = nz * t * 0.5;
        const pA0 = { x: a.x + offX, y: bottomY, z: a.z + offZ, c: [...faceColorLow] };
        const pB0 = { x: b.x + offX, y: bottomY, z: b.z + offZ, c: [...faceColorLow] };
        const pB1 = { x: b.x + offX, y: bodyTopB, z: b.z + offZ, c: [...faceColorTop] };
        const pA1 = { x: a.x + offX, y: bodyTopA, z: a.z + offZ, c: [...faceColorTop] };
        bodyBuf.quad(pA0, pA1, pB1, pB0, null, { x: nx, y: 0, z: nz });
        // 立面中部略暖的受光层
        const midFrac = 0.52;
        const yMidA = bottomY + (bodyTopA - bottomY) * midFrac;
        const yMidB = bottomY + (bodyTopB - bottomY) * midFrac;
        const mLowA = { x: a.x + offX + nx * 0.002, y: yMidA, z: a.z + offZ + nz * 0.002, c: [...faceColorHigh] };
        const mLowB = { x: b.x + offX + nx * 0.002, y: yMidB, z: b.z + offZ + nz * 0.002, c: [...faceColorHigh] };
        const mHighB = { x: b.x + offX + nx * 0.002, y: bodyTopB, z: b.z + offZ + nz * 0.002, c: [...faceColorTop] };
        const mHighA = { x: a.x + offX + nx * 0.002, y: bodyTopA, z: a.z + offZ + nz * 0.002, c: [...faceColorTop] };
        bodyBuf.quad(mLowA, mHighA, mHighB, mLowB, null, { x: nx, y: 0, z: nz });
      }
      // 端面
      for (const [p, sign] of [
        [a, -1],
        [b, 1],
      ]) {
        const pTop = p === a ? bodyTopA : bodyTopB;
        const q0 = { x: p.x + nLx * t * 0.5, y: bottomY, z: p.z + nLz * t * 0.5 };
        const q1 = { x: p.x - nLx * t * 0.5, y: bottomY, z: p.z - nLz * t * 0.5 };
        const q2 = { x: p.x - nLx * t * 0.5, y: pTop, z: p.z - nLz * t * 0.5 };
        const q3 = { x: p.x + nLx * t * 0.5, y: pTop, z: p.z + nLz * t * 0.5 };
        q0.c = [0.82, 0.82, 0.8];
        q1.c = [0.82, 0.82, 0.8];
        q2.c = [0.94, 0.94, 0.91];
        q3.c = [0.94, 0.94, 0.91];
        bodyBuf.quad(q0, q1, q2, q3, null, { x: ex * sign, y: 0, z: ez * sign });
      }
      // 压顶
      const slope = (topB - topA) / len;
      const rx = -Math.asin(clamp(slope, -0.95, 0.95));
      const ry = Math.atan2(ex, ez);
      const capColor = isStone ? [0.96, 0.95, 0.91] : [1.0, 0.99, 0.96];
      capBuf.box(midX, midYTop - 0.01, midZ, t + 0.1, 0.085, len + 0.035, {
        ry,
        rx,
        color: capColor,
      });
      // 墙面细节（只处理朝路一侧）
      const faceP = (u, y, extraOff = 0) => ({
        x: a.x + ex * u + fNx * (fHalf + extraOff),
        y,
        z: a.z + ez * u + fNz * (fHalf + extraOff),
      });
      if (isStone) {
        const rows = Math.max(2, Math.round(height / 0.38));
        const rowH = (midYTop - 0.045 - bottomY) / rows;
        for (let r = 0; r < rows; r++) {
          const y0 = bottomY + r * rowH + 0.012;
          const y1 = y0 + rowH - 0.024;
          const blocks = Math.max(2, Math.round(len / 0.5));
          const bw = len / blocks;
          const offset = r % 2 === 1 ? -bw * 0.5 : 0;
          for (let k = 0; k < blocks + 1; k++) {
            const u0 = Math.max(0, offset + k * bw + 0.012);
            const u1 = Math.min(len, offset + (k + 1) * bw - 0.012);
            if (u1 - u0 < 0.1) continue;
            const h = Math.sin((Math.round(u0 * 20) + r * 17 + i * 31) * 12.9898) * 43758.5453;
            const n = Math.abs(h - Math.floor(h));
            const relief = 0.012 + n * 0.024;
            const baseTint = 0.9 + n * 0.2;
            const warm = 0.97 + (n * 0.08);
            const c = [baseTint * warm, baseTint, baseTint * (0.93 + n * 0.06)];
            const p0 = { ...faceP(u0, y0, relief), c };
            const p1 = { ...faceP(u0, y1, relief), c };
            const p2 = { ...faceP(u1, y1, relief), c };
            const p3 = { ...faceP(u1, y0, relief), c };
            bodyBuf.quad(p0, p1, p2, p3, c, { x: fNx, y: 0, z: fNz });
          }
        }
      } else {
        // 混凝土：模板分缝、水平施工缝、泄水孔与墙脚排水边
        const grooveColor = [0.62, 0.63, 0.63];
        const ryGroove = Math.atan2(ex, ez);
        const centerLine = (u, y, off) => {
          const p = faceP(u, y, 0);
          return { x: p.x + fNx * off, y, z: p.z + fNz * off };
        };
        const vCenter = centerLine(len * 0.5, bottomY + height * 0.5, 0.012);
        jointBuf.box(vCenter.x, vCenter.y, vCenter.z, 0.022, Math.max(0.1, bodyTopA - bottomY - 0.08), 0.03, {
          ry: ryGroove,
          color: grooveColor,
        });
        const hMidY = bottomY + height * 0.48;
        const hCenter = centerLine(len * 0.5, hMidY, 0.011);
        jointBuf.box(hCenter.x, hCenter.y, hCenter.z, 0.022, 0.026, len - 0.04, {
          ry: ryGroove,
          color: grooveColor,
        });
        // 泄水孔：贴地略高于地面
        const weepY = clamp(groundMid + 0.2, bottomY + 0.16, bodyTopA - 0.18);
        const weep = centerLine(len * 0.5, weepY, 0.013);
        jointBuf.box(weep.x, weep.y, weep.z, 0.03, 0.07, 0.15, {
          ry: ryGroove,
          color: [0.42, 0.44, 0.46],
        });
      }
    }
  }
}

// 路侧白色护栏：在避开挡墙、道具、花丛与树干的路段自动布置，贴合局部走廊修整后的地面。
export function appendGuardrails(model, getBuf, surfaceYAt) {
  const buf = getBuf('summerGuardrail', { castShadow: true, receiveShadow: true });
  const route = model.route;
  const nodes = route.nodes;
  const walls = model.entities.filter((e) => e.type === 'wall');
  const props = model.entities.filter((e) => e.type === 'prop');
  const hydrangeas = model.entities.filter((e) => e.type === 'vegetation' && e.subtype === 'hydrangea');
  const trees = model.entities.filter((e) => e.type === 'vegetation' && e.subtype === 'tree');
  const segDist = (x, z, a, b) => distanceToSegment2D(x, z, a, b).distance;
  const routeNormal = (m) => {
    const p = samplePolyline(nodes, m);
    const a = samplePolyline(nodes, Math.max(0, m - 0.35));
    const b = samplePolyline(nodes, Math.min(route.length, m + 0.35));
    let tx = b.x - a.x;
    let tz = b.z - a.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    return { x: p.x, z: p.z, nx: tz, nz: -tx };
  };
  const lat = 2.84;
  for (const side of [-1, 1]) {
    const clearAt = (m) => {
      const s = routeNormal(m);
      const x = s.x + s.nx * side * lat;
      const z = s.z + s.nz * side * lat;
      for (const w of walls) {
        const pts = w.geometry.points;
        for (let i = 0; i < pts.length - 1; i++) {
          if (segDist(x, z, pts[i], pts[i + 1]) < 0.45) return false;
        }
      }
      for (const e of props) {
        if (Math.hypot(e.geometry.x - x, e.geometry.z - z) < 0.85) return false;
      }
      for (const e of hydrangeas) {
        if (Math.hypot(e.geometry.x - x, e.geometry.z - z) < e.geometry.radius * 0.86) return false;
      }
      for (const e of trees) {
        if (Math.hypot(e.geometry.x - x, e.geometry.z - z) < 0.5) return false;
      }
      return true;
    };
    const step = 0.5;
    const runs = [];
    let cur = null;
    for (let m = 1; m < route.length - 1; m += step) {
      if (clearAt(m)) {
        if (!cur) {
          cur = { m0: m, m1: m };
          runs.push(cur);
        } else cur.m1 = m;
      } else {
        cur = null;
      }
    }
    for (const run of runs) {
      if (run.m1 - run.m0 < 2.5) continue;
      // 每 1.5m 一根圆柱立柱，柱顶略高于两道横管；横管沿地形起伏分成 1m 小段。
      const postMs = [];
      for (let m = run.m0; m <= run.m1 + 1e-6; m += 1.5) postMs.push(m);
      if (postMs[postMs.length - 1] < run.m1 - 0.4) postMs.push(run.m1);
      const railTop = [];
      const railMid = [];
      for (let m = run.m0; m <= run.m1 + 1e-6; m += 1.0) {
        const s = routeNormal(m);
        const x = s.x + s.nx * side * lat;
        const z = s.z + s.nz * side * lat;
        const gy = surfaceYAt(x, z);
        if (gy == null) continue;
        railTop.push({ x, y: gy + 0.9, z });
        railMid.push({ x, y: gy + 0.46, z });
      }
      for (const m of postMs) {
        const s = routeNormal(m);
        const x = s.x + s.nx * side * lat;
        const z = s.z + s.nz * side * lat;
        const gy = surfaceYAt(x, z);
        if (gy == null) continue;
        buf.tube({ x, y: gy - 0.05, z }, { x, y: gy + 0.94, z }, 0.042, 0.036, {
          segments: 6,
          color: [0.98, 0.98, 0.95],
          capStart: false,
          capEnd: true,
        });
        // 柱顶反光帽与底部基座
        buf.tube({ x, y: gy + 0.94, z }, { x, y: gy + 0.99, z }, 0.038, 0.038, {
          segments: 6,
          color: [0.84, 0.88, 0.9],
          capStart: false,
          capEnd: true,
        });
        buf.box(x, gy + 0.03, z, 0.16, 0.07, 0.16, { color: [0.88, 0.88, 0.85] });
      }
      for (const pts of [railTop, railMid]) {
        for (let i = 0; i < pts.length - 1; i++) {
          buf.tube(pts[i], pts[i + 1], 0.03, 0.03, {
            segments: 5,
            color: [1.01, 1.0, 0.96],
            capStart: i === 0,
            capEnd: i === pts.length - 2,
          });
        }
      }
    }
  }
}

export function appendRoadsideProps(model, getBuf, terrainSampler, routeNodes, surfaceYAt) {
  const routePts = routeNodes;
  function groundAt(x, z, fallback) {
    if (surfaceYAt) {
      const y = surfaceYAt(x, z);
      if (y != null) return y;
    }
    const s = terrainSampler(x, z);
    return s.status === 'ok' ? s.height : fallback;
  }
  for (const ent of model.entities.filter((e) => e.type === 'prop')) {
    const g = ent.geometry;
    const rotY = yawToRoute(routePts, g.x, g.z, g.yawBearing ?? 0);
    const baseY = groundAt(g.x, g.z, g.y);
    if (ent.subtype === 'vending-machine') {
      const bodyBuf = getBuf(ent.slots.body, { castShadow: true, receiveShadow: true });
      const darkBuf = getBuf(ent.slots.recess, { castShadow: false, receiveShadow: false });
      const lightBuf = getBuf(ent.slots.lightbox, { castShadow: false, receiveShadow: false });
      const productKeys = [ent.slots.productA, ent.slots.productB, ent.slots.productC];
      const w = g.width;
      const d = g.depth;
      const h = g.height;
      const P = (lx, ly, lz) => localPoint(g.x, baseY, g.z, rotY, lx, ly, lz);
      const addLocalBox = (buf, lx, ly, lz, sx, sy, sz, color = null) => {
        const p = P(lx, ly, lz);
        buf.box(p.x, p.y, p.z, sx, sy, sz, { ry: rotY, color });
      };
      // 底部混凝土垫与支脚
      const pad = getBuf('summerConcrete', { castShadow: false, receiveShadow: true });
      addLocalBox(pad, 0, 0.035, 0, w + 0.16, 0.07, d + 0.16, [0.92, 0.92, 0.89]);
      addLocalBox(darkBuf, -w * 0.36, 0.09, -d * 0.12, 0.08, 0.1, d * 0.6);
      addLocalBox(darkBuf, w * 0.36, 0.09, -d * 0.12, 0.08, 0.1, d * 0.6);
      // 机身：后箱、两侧立柱、上下横梁，前面留出内凹展示区
      addLocalBox(bodyBuf, 0, h * 0.5 + 0.08, -d * 0.14, w, h, d * 0.72, [0.98, 0.96, 0.94]);
      addLocalBox(bodyBuf, -w * 0.43, h * 0.5 + 0.08, d * 0.14, w * 0.14, h, d * 0.28, [1.02, 1, 0.97]);
      addLocalBox(bodyBuf, w * 0.43, h * 0.5 + 0.08, d * 0.14, w * 0.14, h, d * 0.28, [1.02, 1, 0.97]);
      addLocalBox(bodyBuf, 0, h * 0.92 + 0.08, d * 0.14, w * 0.72, h * 0.16, d * 0.28, [1.04, 1.02, 0.99]);
      addLocalBox(bodyBuf, 0, h * 0.1 + 0.08, d * 0.14, w * 0.72, h * 0.2, d * 0.28, [0.94, 0.93, 0.91]);
      // 机身顶部压盖与侧面散热槽
      addLocalBox(bodyBuf, 0, h + 0.085, -d * 0.02, w + 0.04, 0.06, d * 0.98, [1.05, 1.03, 1.0]);
      addLocalBox(darkBuf, -w * 0.505, h * 0.72, -d * 0.14, 0.02, h * 0.24, d * 0.4);
      // 内凹取货口/展示窗
      addLocalBox(darkBuf, 0, h * 0.56 + 0.08, d * 0.02, w * 0.7, h * 0.37, d * 0.2);
      addLocalBox(darkBuf, 0, h * 0.28 + 0.08, d * 0.09, w * 0.7, h * 0.28, d * 0.14);
      // 展示区后板与层板
      addLocalBox(lightBuf, 0, h * 0.82 + 0.08, d * 0.3, w * 0.72, h * 0.14, 0.03);
      for (let row = 0; row < g.shelfRows; row++) {
        const yRow = h * 0.43 + 0.08 + row * (h * 0.11);
        addLocalBox(darkBuf, 0, yRow - h * 0.04, d * 0.24, w * 0.68, 0.02, 0.12);
        for (let ci = 0; ci < g.productsPerRow; ci++) {
          const px = (ci - (g.productsPerRow - 1) / 2) * (w * 0.115);
          const key = productKeys[(row + ci) % productKeys.length];
          const pBuf = getBuf(key, { castShadow: false, receiveShadow: false });
          addLocalBox(pBuf, px, yRow, d * 0.26, w * 0.075, h * 0.075, 0.045);
        }
      }
      // 投币/按钮面板与取货口盖
      addLocalBox(darkBuf, w * 0.3, h * 0.36 + 0.08, d * 0.3, w * 0.14, h * 0.16, 0.025);
      addLocalBox(darkBuf, 0, h * 0.18 + 0.08, d * 0.265, w * 0.54, 0.035, 0.02, [0.7, 0.72, 0.74]);
    } else if (ent.subtype === 'bicycle') {
      const base = { x: g.x, y: baseY, z: g.z };
      const tireBuf = getBuf(ent.slots.tire, { castShadow: false, receiveShadow: true });
      const frameBuf = getBuf(ent.slots.frame, { castShadow: false, receiveShadow: true });
      const W = (lx, ly, lz) => localPoint(base.x, base.y, base.z, rotY, lx, ly, lz);
      const wheelR = g.wheelRadius;
      const tubeR = 0.028;
      const axleY = wheelR + tubeR;
      for (const side of [-1, 1]) {
        const hub = W(side * g.wheelBase * 0.5, axleY, 0);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(hub.x, hub.y, hub.z),
          new THREE.Quaternion().setFromEuler(new THREE.Euler(0, rotY, 0)),
          new THREE.Vector3(1, 1, 1),
        );
        const torus = new THREE.TorusGeometry(wheelR, tubeR, 5, 16);
        tireBuf.addGeometry(torus, m, [0.95, 0.95, 0.94]);
        torus.dispose();
        // 轮圈与辐条
        for (let si = 0; si < 4; si++) {
          const ang = (si / 4) * Math.PI + 0.2;
          const p0 = W(side * g.wheelBase * 0.5 + Math.cos(ang) * (wheelR - 0.02), axleY + Math.sin(ang) * (wheelR - 0.02), 0);
          const p1 = W(side * g.wheelBase * 0.5 - Math.cos(ang) * (wheelR - 0.02), axleY - Math.sin(ang) * (wheelR - 0.02), 0);
          frameBuf.tube(p0, p1, 0.005, 0.005, { segments: 3, color: [1.02, 1.0, 0.95], capStart: false, capEnd: false });
        }
      }
      const P = (lx, ly, lz) => W(lx, ly, lz);
      const rearHub = P(-g.wheelBase * 0.5, axleY, 0);
      const frontHub = P(g.wheelBase * 0.5, axleY, 0);
      const crank = P(-0.08, 0.42, 0);
      const seatTop = P(-0.22, 0.86, 0);
      const headTop = P(0.34, 0.92, 0);
      const headBot = P(0.4, 0.66, 0);
      const tubes = [
        [rearHub, crank, 0.018],
        [crank, seatTop, 0.022],
        [seatTop, headTop, 0.022],
        [headTop, headBot, 0.022],
        [headBot, frontHub, 0.018],
        [crank, headBot, 0.02],
        [rearHub, seatTop, 0.015],
      ];
      for (const [p0, p1, r] of tubes) {
        frameBuf.tube(p0, p1, r, r, { segments: 4, color: [0.98, 0.98, 0.95], capStart: false, capEnd: false });
      }
      // 车把、车座、脚踏、挡泥板与车篮
      const barCenter = P(0.36, 1.04, 0);
      const barL = P(0.36, 1.04, -0.22);
      const barR = P(0.36, 1.04, 0.22);
      frameBuf.tube(barCenter, barL, 0.02, 0.02, { segments: 4, color: [0.98, 1, 1], capStart: true, capEnd: true });
      frameBuf.tube(barCenter, barR, 0.02, 0.02, { segments: 4, color: [0.98, 1, 1], capStart: true, capEnd: true });
      const stemTop = P(0.34, 1.02, 0);
      frameBuf.tube(headTop, stemTop, 0.02, 0.018, { segments: 4, color: [1, 1, 0.98], capStart: false, capEnd: false });
      const saddleP = P(-0.27, 0.92, 0);
      frameBuf.box(saddleP.x, saddleP.y, saddleP.z, 0.26, 0.06, 0.14, { ry: rotY, color: [0.62, 0.6, 0.58] });
      const pedalA = P(-0.08, 0.22, 0.14);
      const pedalB = P(-0.08, 0.62, -0.14);
      frameBuf.box(pedalA.x, pedalA.y, pedalA.z, 0.1, 0.03, 0.08, { ry: rotY, color: [0.72, 0.74, 0.76] });
      frameBuf.box(pedalB.x, pedalB.y, pedalB.z, 0.1, 0.03, 0.08, { ry: rotY, color: [0.72, 0.74, 0.76] });
      // 前车篮（细框）
      const basket = P(0.46, 0.86, 0);
      frameBuf.box(basket.x, basket.y, basket.z, 0.26, 0.16, 0.22, { ry: rotY, color: [0.94, 0.92, 0.88] });
      const basketTop = P(0.46, 0.95, 0);
      frameBuf.box(basketTop.x, basketTop.y, basketTop.z, 0.28, 0.02, 0.24, { ry: rotY, color: [1, 0.98, 0.94] });
    } else if (ent.subtype === 'street-sign') {
      const postBuf = getBuf(ent.slots.post, { castShadow: true, receiveShadow: true });
      const boardBuf = getBuf(ent.slots.board, { castShadow: true, receiveShadow: true });
      const accentBuf = getBuf(ent.slots.accent, { castShadow: false, receiveShadow: true });
      const P = (lx, ly, lz) => localPoint(g.x, baseY, g.z, rotY, lx, ly, lz);
      const baseP = P(0, 0.04, 0);
      postBuf.tube(baseP, P(0, g.postHeight, 0), 0.05, 0.036, { segments: 7, color: [0.95, 0.95, 0.93], capStart: true, capEnd: true });
      postBuf.box(baseP.x, baseP.y, baseP.z, 0.22, 0.07, 0.22, { ry: rotY, color: [0.88, 0.88, 0.86] });
      // 双面标牌与蓝色信息条
      const boardY = g.postHeight - 0.2;
      for (const side of [1, -1]) {
        const bp = P(0, boardY, side * 0.045);
        boardBuf.box(bp.x, bp.y, bp.z, g.boardWidth, g.boardHeight, 0.04, { ry: rotY, color: [1, 0.995, 0.97] });
        const ap = P(0, boardY + g.boardHeight * 0.1, side * 0.075);
        accentBuf.box(ap.x, ap.y, ap.z, g.boardWidth * 0.84, g.boardHeight * 0.24, 0.015, { ry: rotY });
        const ap2 = P(0, boardY - g.boardHeight * 0.24, side * 0.075);
        accentBuf.box(ap2.x, ap2.y, ap2.z, g.boardWidth * 0.6, g.boardHeight * 0.1, 0.015, { ry: rotY });
      }
      const capP = P(0, g.postHeight + 0.03, 0);
      postBuf.box(capP.x, capP.y, capP.z, 0.1, 0.06, 0.1, { ry: rotY, color: [1, 0.99, 0.96] });
    }
  }
}

export function appendUtilityPolesAndWires(model, getBuf, terrainSampler, surfaceYAt, sunDir, routeNodes) {
  const poles = model.entities.filter((e) => e.type === 'utility-pole');
  for (const ent of poles) {
    const g = ent.geometry;
    const poleBuf = getBuf(ent.slots.pole, { castShadow: true, receiveShadow: true });
    const armBuf = getBuf(ent.slots.arm, { castShadow: true, receiveShadow: true });
    const yaw = yawToRoute(routeNodes, g.x, g.z, 175);
    const surface = surfaceYAt ? surfaceYAt(g.x, g.z) : null;
    const baseY = Math.min(g.baseY, surface != null ? surface - 0.25 : g.baseY);
    const h = g.topY - baseY;
    if (!(h > 0.1)) continue;
    const tint = 0.95;
    poleBuf.tube(
      { x: g.x, y: baseY, z: g.z },
      { x: g.x, y: g.topY, z: g.z },
      0.16,
      0.105,
      { segments: 8, color: [tint, tint * 0.99, tint * 0.96], capStart: false, capEnd: true },
    );
    // 根部护套与横担
    poleBuf.tube(
      { x: g.x, y: baseY, z: g.z },
      { x: g.x, y: baseY + 0.5, z: g.z },
      0.2,
      0.18,
      { segments: 8, color: [0.95, 0.94, 0.9], capStart: false, capEnd: false },
    );
    armBuf.box(g.x, g.crossarmY, g.z, g.crossarmWidth, 0.1, 0.12, { ry: yaw, color: [0.96, 0.95, 0.92] });
    armBuf.box(g.x, g.crossarmY - 0.42, g.z, g.crossarmWidth * 0.72, 0.07, 0.09, { ry: yaw, color: [0.88, 0.87, 0.84] });
    const dirX = Math.sin(yaw + Math.PI / 2);
    const dirZ = Math.cos(yaw + Math.PI / 2);
    for (const off of [-0.55, 0, 0.55]) {
      const ix = g.x + dirX * off;
      const iz = g.z + dirZ * off;
      poleBuf.tube(
        { x: ix, y: g.crossarmY + 0.05, z: iz },
        { x: ix, y: g.crossarmY + 0.22, z: iz },
        0.07,
        0.045,
        { segments: 6, color: [0.93, 0.93, 0.9], capStart: false, capEnd: true },
      );
    }
    // 杆号牌/警示带
    armBuf.box(g.x + dirX * 0.0, baseY + 1.7, g.z + dirZ * 0.0, 0.24, 0.16, 0.24, { ry: yaw, color: [1, 0.98, 0.92] });
  }

  // 架空线与其连续地面投影带
  const wireBuf = getBuf('summerWireDark', { castShadow: false, receiveShadow: false });
  const shadowBuf = getBuf('summerWireShadow', { castShadow: false, receiveShadow: false });
  const buildingRings = model.buildings.map((b) => {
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
    return { fp, minX, maxX, minZ, maxZ };
  });
  const inBuilding = (x, z) => {
    for (const br of buildingRings) {
      if (x < br.minX || x > br.maxX || z < br.minZ || z > br.maxZ) continue;
      const fp = br.fp;
      let inside = false;
      for (let i = 0, j = fp.length - 2; i < fp.length - 1; j = i++) {
        const xi = fp[i][0];
        const zi = fp[i][1];
        const xj = fp[j][0];
        const zj = fp[j][1];
        if (zi > z !== zj > z && x < ((xj - xi) * (z - zi)) / (zj - zi + 1e-30) + xi) inside = !inside;
      }
      if (inside) return true;
    }
    return false;
  };
  for (const ent of model.entities.filter((e) => e.type === 'utility-wire')) {
    const g = ent.geometry;
    const dx = g.to.x - g.from.x;
    const dz = g.to.z - g.from.z;
    const len = Math.hypot(dx, dz) || 1;
    const nx = dz / len;
    const nz = -dx / len;
    for (let s = 0; s < g.strands; s++) {
      const offset = (s - (g.strands - 1) / 2) * 0.34;
      const ax = g.from.x + nx * offset;
      const az = g.from.z + nz * offset;
      const bx = g.to.x + nx * offset;
      const bz = g.to.z + nz * offset;
      const axY = g.from.y + 0.215;
      const bxY = g.to.y + 0.215;
      const curve = [];
      for (let k = 0; k <= 10; k++) {
        const t = k / 10;
        curve.push({
          x: ax + (bx - ax) * t,
          y: axY + (bxY - axY) * t - g.sag * 4 * t * (1 - t),
          z: az + (bz - az) * t,
        });
      }
      for (let k = 0; k < curve.length - 1; k++) {
        wireBuf.tube(curve[k], curve[k + 1], 0.022, 0.022, {
          segments: 3,
          color: [0.94, 0.96, 0.98],
          capStart: k === 0,
          capEnd: k === curve.length - 2,
        });
      }
      // 沿当前直射光方向把线影投到可见地面上，保持连续而非点列。
      const shadowPts = [];
      const sx = sunDir.x;
      const sy = Math.max(0.25, sunDir.y);
      const sz = sunDir.z;
      for (const p of curve) {
        let gx = p.x;
        let gz = p.z;
        let gy = surfaceYAt(gx, gz);
        for (let iter = 0; iter < 2; iter++) {
          const gyGuess = gy != null ? gy : 0;
          const u = Math.max(0, (p.y - gyGuess) / sy);
          gx = p.x - sx * u;
          gz = p.z - sz * u;
          gy = surfaceYAt(gx, gz);
          if (gy == null) break;
        }
        if (gy == null || inBuilding(gx, gz)) {
          shadowPts.push(null);
          continue;
        }
        shadowPts.push({ x: gx, y: gy + 0.028, z: gz });
      }
      for (let k = 0; k < shadowPts.length - 1; k++) {
        const pA = shadowPts[k];
        const pB = shadowPts[k + 1];
        if (!pA || !pB) continue;
        const tdx = pB.x - pA.x;
        const tdz = pB.z - pA.z;
        const tl = Math.hypot(tdx, tdz) || 1;
        const w = 0.055;
        const snx = (tdz / tl) * w;
        const snz = (-tdx / tl) * w;
        const A0 = { x: pA.x + snx, y: pA.y, z: pA.z + snz };
        const A1 = { x: pA.x - snx, y: pA.y, z: pA.z - snz };
        const B0 = { x: pB.x + snx, y: pB.y, z: pB.z + snz };
        const B1 = { x: pB.x - snx, y: pB.y, z: pB.z - snz };
        shadowBuf.quad(A0, A1, B1, B0, null, { x: 0, y: 1, z: 0 });
      }
    }
  }
}
