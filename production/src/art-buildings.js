// 建筑立面与屋顶：窗洞真实内凹、窗框分色、窗帘/浅室内层次、门窗避让、日式坡屋顶与檐沟落水管。
// 主墙体轮廓与高度沿用 scene model，仅在立面与屋顶补充规则细节；所有构件共享同一几何供白模切换。

import * as THREE from 'three';
import { hashText, mulberry32, smoothstep, clamp } from './art-geometry.js';

function wallPoint(a, ex, ez, nx, nz, u, y, off) {
  return {
    x: a.x + ex * u + nx * off,
    y,
    z: a.z + ez * u + nz * off,
  };
}

function pushWallBox(buf, a, ex, ez, nx, nz, uCenter, yCenter, wU, hY, depth, outCenter, color, castShadow = false) {
  const hu = wU * 0.5;
  const hy = hY * 0.5;
  const hd = depth * 0.5;
  const P = (su, sy, sd) => {
    const p = wallPoint(a, ex, ez, nx, nz, uCenter + su * hu, yCenter + sy * hy, outCenter + sd * hd);
    p.c = color;
    return p;
  };
  const p000 = P(-1, -1, -1);
  const p100 = P(1, -1, -1);
  const p010 = P(-1, 1, -1);
  const p110 = P(1, 1, -1);
  const p001 = P(-1, -1, 1);
  const p101 = P(1, -1, 1);
  const p011 = P(-1, 1, 1);
  const p111 = P(1, 1, 1);
  const uDir = { x: ex, y: 0, z: ez };
  const nDir = { x: nx, y: 0, z: nz };
  buf.quad(p100, p110, p011, p001, null, uDir);
  buf.quad(p000, p001, p011, p010, null, { x: -uDir.x, y: 0, z: -uDir.z });
  buf.quad(p010, p011, p111, p110, null, { x: 0, y: 1, z: 0 });
  buf.quad(p000, p100, p101, p001, null, { x: 0, y: -1, z: 0 });
  buf.quad(p001, p101, p111, p011, null, nDir);
  buf.quad(p000, p010, p110, p100, null, { x: -nDir.x, y: 0, z: -nDir.z });
}

function appendRingWall(buf, ring, y0, y1, { offset = 0, colorAt = null } = {}) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % n];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 1e-5) continue;
    const ex = dx / len;
    const ez = dz / len;
    const nx = ez;
    const nz = -ex;
    const pA0 = { x: a.x + nx * offset, y: y0, z: a.z + nz * offset };
    const pB0 = { x: b.x + nx * offset, y: y0, z: b.z + nz * offset };
    const pB1 = { x: b.x + nx * offset, y: y1, z: b.z + nz * offset };
    const pA1 = { x: a.x + nx * offset, y: y1, z: a.z + nz * offset };
    const c0 = colorAt ? colorAt(y0) : [1, 1, 1];
    const c1 = colorAt ? colorAt(y1) : [1, 1, 1];
    pA0.c = c0;
    pB0.c = c0;
    pB1.c = c1;
    pA1.c = c1;
    buf.quad(pA0, pA1, pB1, pB0, null, { x: nx, y: 0, z: nz });
  }
}

function pushCap(buf, ring, y, up, color) {
  const contour = ring.map((p) => new THREE.Vector2(p.x, p.z));
  let faces = [];
  try {
    faces = THREE.ShapeUtils.triangulateShape(contour, []);
  } catch {
    faces = [];
  }
  const hint = { x: 0, y: up ? 1 : -1, z: 0 };
  for (const [ia, ib, ic] of faces) {
    const a = { ...ring[ia], y, c: color };
    const b = { ...ring[ib], y, c: color };
    const c = { ...ring[ic], y, c: color };
    buf.tri(a, b, c, color, hint);
  }
}

function appendPanelWithOpenings(buf, a, ex, ez, nx, nz, yBase, yTop, len, openings, height) {
  const breaks = new Set([yBase, yTop]);
  const ops = openings
    .map((o) => ({ ...o, u0: clamp(o.u0, 0, len), u1: clamp(o.u1, 0, len), y0: clamp(o.y0, yBase, yTop), y1: clamp(o.y1, yBase, yTop) }))
    .filter((o) => o.u1 - o.u0 > 0.04 && o.y1 - o.y0 > 0.04);
  for (const o of ops) {
    breaks.add(o.y0);
    breaks.add(o.y1);
  }
  const ys = [...breaks].sort((p, q) => p - q);
  for (let yi = 0; yi < ys.length - 1; yi++) {
    const ya = ys[yi];
    const yb = ys[yi + 1];
    if (yb - ya < 1e-4) continue;
    const midY = (ya + yb) * 0.5;
    const active = ops
      .filter((o) => o.y0 < midY && o.y1 > midY)
      .map((o) => [o.u0, o.u1])
      .sort((p, q) => p[0] - q[0]);
    const merged = [];
    for (const iv of active) {
      if (!merged.length || iv[0] > merged[merged.length - 1][1] + 1e-5) merged.push([iv[0], iv[1]]);
      else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
    }
    const gaps = [];
    let cursor = 0;
    for (const [u0, u1] of merged) {
      if (u0 > cursor + 1e-4) gaps.push([cursor, u0]);
      cursor = Math.max(cursor, u1);
    }
    if (cursor < len - 1e-4) gaps.push([cursor, len]);
    const hRel = height > 1e-4 ? clamp((midY - yBase) / height, 0, 1) : 0;
    const tint = 0.945 + 0.055 * Math.sin(Math.min(1, hRel * 1.05) * Math.PI * 0.86);
    const color = [tint, tint * 1.002, tint * 0.995];
    for (const [u0, u1] of gaps) {
      const p0 = wallPoint(a, ex, ez, nx, nz, u0, ya, 0);
      const p1 = wallPoint(a, ex, ez, nx, nz, u0, yb, 0);
      const p2 = wallPoint(a, ex, ez, nx, nz, u1, yb, 0);
      const p3 = wallPoint(a, ex, ez, nx, nz, u1, ya, 0);
      p0.c = color;
      p1.c = color;
      p2.c = color;
      p3.c = color;
      buf.quad(p0, p1, p2, p3, color, { x: nx, y: 0, z: nz });
    }
  }
}

function buildDetailedWindow(ctx, win, edge, b) {
  const { a, ex, ez, nx, nz, frameBuf, sillBuf, glassBuf, roomBuf, curtainBuf, revealBuf } = ctx;
  const { u0, u1, y0, y1, curtainFrac, curtainLeft, roomTint, glassTint } = win;
  const inset = 0.16;
  const w = u1 - u0;
  const h = y1 - y0;
  const uMid = (u0 + u1) * 0.5;
  const wallP = (u, y, off, c = null) => {
    const p = wallPoint(a, ex, ez, nx, nz, u, y, off);
    if (c) p.c = c;
    return p;
  };
  const outHint = { x: nx, y: 0, z: nz };
  const uHint = { x: ex, y: 0, z: ez };
  // 窗洞四壁：向室内收进的窗套，斜看时能看到窗框与玻璃的距离。
  const rvA = wallP(u0, y0, 0, [0.86, 0.86, 0.86]);
  const rvB = wallP(u0, y1, 0, [0.9, 0.9, 0.9]);
  const rvC = wallP(u0, y1, -inset, [0.72, 0.74, 0.76]);
  const rvD = wallP(u0, y0, -inset, [0.72, 0.74, 0.76]);
  revealBuf.quad(rvA, rvB, rvC, rvD, null, uHint);
  revealBuf.quad(
    wallP(u1, y0, 0, [0.86, 0.86, 0.86]),
    wallP(u1, y1, 0, [0.9, 0.9, 0.9]),
    wallP(u1, y1, -inset, [0.72, 0.74, 0.76]),
    wallP(u1, y0, -inset, [0.72, 0.74, 0.76]),
    null,
    { x: -ex, y: 0, z: -ez },
  );
  revealBuf.quad(
    wallP(u0, y1, 0, [0.82, 0.84, 0.86]),
    wallP(u1, y1, 0, [0.82, 0.84, 0.86]),
    wallP(u1, y1, -inset, [0.66, 0.69, 0.72]),
    wallP(u0, y1, -inset, [0.66, 0.69, 0.72]),
    null,
    { x: 0, y: -1, z: 0 },
  );
  revealBuf.quad(
    wallP(u0, y0, 0, [0.92, 0.92, 0.91]),
    wallP(u1, y0, 0, [0.92, 0.92, 0.91]),
    wallP(u1, y0, -inset, [0.78, 0.8, 0.81]),
    wallP(u0, y0, -inset, [0.78, 0.8, 0.81]),
    null,
    { x: 0, y: 1, z: 0 },
  );
  // 浅室内阴面：给玻璃后第二层深度，颜色按窗位略有冷暖变化。
  const roomOff = -inset * 0.94;
  const roomColor = [0.78 * roomTint[0], 0.82 * roomTint[1], 0.88 * roomTint[2]];
  roomBuf.quad(
    wallP(u0 - 0.02, y0 - 0.02, roomOff, roomColor),
    wallP(u0 - 0.02, y1 + 0.02, roomOff, roomColor),
    wallP(u1 + 0.02, y1 + 0.02, roomOff, roomColor),
    wallP(u1 + 0.02, y0 - 0.02, roomOff, roomColor),
    roomColor,
    outHint,
  );
  // 窗帘：位于玻璃后、室内前，带竖向褶皱和明暗变化。
  const curtainOff = -inset * 0.74;
  const cw = w * curtainFrac;
  const cu0 = curtainLeft ? u0 + 0.02 : u1 - 0.02 - cw;
  const cu1 = curtainLeft ? u0 + 0.02 + cw : u1 - 0.02;
  const pleats = 4;
  const yLo = y0 + 0.03;
  const yHi = y1 - 0.03;
  for (let pi = 0; pi < pleats; pi++) {
    const t0 = pi / pleats;
    const t1 = (pi + 1) / pleats;
    const ua = cu0 + (cu1 - cu0) * t0;
    const ub = cu0 + (cu1 - cu0) * t1;
    const foldA = (pi % 2 === 0 ? 0.012 : -0.012);
    const foldB = pi % 2 === 0 ? -0.012 : 0.012;
    const lit = pi % 2 === 0 ? 1.04 : 0.86;
    const cA = [lit, lit * 0.995, lit * 0.97];
    const q0 = wallP(ua, yLo, curtainOff + foldA, [lit * 0.9, lit * 0.9, lit * 0.88]);
    const q1 = wallP(ua, yHi, curtainOff + foldA, cA);
    const q2 = wallP(ub, yHi, curtainOff + foldB, cA);
    const q3 = wallP(ub, yLo, curtainOff + foldB, [lit * 0.9, lit * 0.9, lit * 0.88]);
    curtainBuf.quad(q0, q1, q2, q3, null, outHint);
  }
  // 玻璃：位于窗洞内侧，带自上而下的天光反射渐变。
  const glassOff = -inset * 0.56;
  const gt = glassTint;
  glassBuf.quad(
    wallP(u0 + 0.005, y0 + 0.005, glassOff, [gt[0] * 0.86, gt[1] * 0.9, gt[2] * 0.94]),
    wallP(u0 + 0.005, y1 - 0.005, glassOff, [gt[0] * 1.12, gt[1] * 1.12, gt[2] * 1.12]),
    wallP(u1 - 0.005, y1 - 0.005, glassOff, [gt[0] * 1.12, gt[1] * 1.12, gt[2] * 1.12]),
    wallP(u1 - 0.005, y0 + 0.005, glassOff, [gt[0] * 0.86, gt[1] * 0.9, gt[2] * 0.94]),
    null,
    outHint,
  );
  // 窗框：外框四边、中梃、窗台板均为有厚度的实体构件。
  const frameColor = [1, 0.995, 0.98];
  const fw = 0.065;
  const outC = 0.014;
  const frameDepth = 0.065;
  pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, y0 + fw * 0.5, w + 0.02, fw, frameDepth, outC, frameColor);
  pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, y1 - fw * 0.5, w + 0.02, fw, frameDepth, outC, frameColor);
  pushWallBox(frameBuf, a, ex, ez, nx, nz, u0 + fw * 0.5, (y0 + y1) * 0.5, fw, h - fw * 0.5, frameDepth, outC, frameColor);
  pushWallBox(frameBuf, a, ex, ez, nx, nz, u1 - fw * 0.5, (y0 + y1) * 0.5, fw, h - fw * 0.5, frameDepth, outC, frameColor);
  if (w > 0.8) {
    pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, (y0 + y1) * 0.5, 0.05, h - fw * 1.6, 0.05, 0.016, [0.94, 0.93, 0.9]);
  }
  // 窗台
  sillBuf.box(
    a.x + ex * uMid + nx * 0.045,
    y0 - 0.025,
    a.z + ez * uMid + nz * 0.045,
    w + 0.14,
    0.055,
    0.13,
    { ry: Math.atan2(-ez, ex), rx: 0, color: [1, 0.99, 0.96] },
  );
  void edge;
  void b;
}

function buildOverlayWindow(ctx, win, edge) {
  const { a, ex, ez, nx, nz, frameBuf, glassBuf, curtainBuf } = ctx;
  const { u0, u1, y0, y1, curtainFrac, curtainLeft, glassTint } = win;
  const outHint = { x: nx, y: 0, z: nz };
  const P = (u, y, off, c = null) => {
    const p = wallPoint(a, ex, ez, nx, nz, u, y, off);
    if (c) p.c = c;
    return p;
  };
  const gt = glassTint;
  // 远处窗：窗帘、玻璃与窗框用少量贴墙四边形表达，控制总面数。
  const cOff = 0.016;
  const cu0 = curtainLeft ? u0 + 0.03 : u1 - 0.03 - (u1 - u0) * curtainFrac;
  const cu1 = curtainLeft ? u0 + 0.03 + (u1 - u0) * curtainFrac : u1 - 0.03;
  curtainBuf.quad(
    P(cu0, y0 + 0.04, cOff, [0.96, 0.95, 0.92]),
    P(cu0, y1 - 0.04, cOff, [1.0, 0.99, 0.96]),
    P(cu1, y1 - 0.04, cOff, [1.0, 0.99, 0.96]),
    P(cu1, y0 + 0.04, cOff, [0.96, 0.95, 0.92]),
    null,
    outHint,
  );
  glassBuf.quad(
    P(u0, y0, 0.032, [gt[0] * 0.86, gt[1] * 0.9, gt[2] * 0.94]),
    P(u0, y1, 0.032, [gt[0] * 1.12, gt[1] * 1.12, gt[2] * 1.12]),
    P(u1, y1, 0.032, [gt[0] * 1.12, gt[1] * 1.12, gt[2] * 1.12]),
    P(u1, y0, 0.032, [gt[0] * 0.86, gt[1] * 0.9, gt[2] * 0.94]),
    null,
    outHint,
  );
  const frameColor = [1, 0.995, 0.98];
  const fw = 0.065;
  const fo = 0.048;
  const uMid = (u0 + u1) * 0.5;
  const fq = (ua, ya, ub, yb) => {
    frameBuf.quad(P(ua, ya, fo, frameColor), P(ua, yb, fo, frameColor), P(ub, yb, fo, frameColor), P(ub, ya, fo, frameColor), frameColor, outHint);
  };
  fq(u0, y0, u1, y0 + fw);
  fq(u0, y1 - fw, u1, y1);
  fq(u0, y0 + fw, u0 + fw, y1 - fw);
  fq(u1 - fw, y0 + fw, u1, y1 - fw);
  if (u1 - u0 > 0.8) {
    const mc = [0.94, 0.93, 0.9];
    frameBuf.quad(P(uMid - 0.022, y0 + fw, fo, mc), P(uMid - 0.022, y1 - fw, fo, mc), P(uMid + 0.022, y1 - fw, fo, mc), P(uMid + 0.022, y0 + fw, fo, mc), mc, outHint);
  }
  void edge;
}

function pushHipRoof(ctx, ring, roofBaseY, roofRise, colorBottom, colorTop) {
  const buf = ctx.roofBuf;
  if (ring.length === 4) {
    let c = { x: 0, z: 0 };
    for (const p of ring) {
      c.x += p.x / 4;
      c.z += p.z / 4;
    }
    const edges = [];
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      edges.push({ a, b, len: Math.hypot(b.x - a.x, b.z - a.z) });
    }
    edges.sort((p, q) => q.len - p.len);
    const longEdge = edges[0];
    let ax = longEdge.b.x - longEdge.a.x;
    let az = longEdge.b.z - longEdge.a.z;
    const al = Math.hypot(ax, az) || 1;
    ax /= al;
    az /= al;
    let longHalf = 0;
    let shortHalf = 0;
    for (const p of ring) {
      longHalf = Math.max(longHalf, Math.abs((p.x - c.x) * ax + (p.z - c.z) * az));
      shortHalf = Math.max(shortHalf, Math.abs(-(p.x - c.x) * az + (p.z - c.z) * ax));
    }
    if (longHalf < shortHalf) {
      const t = ax;
      ax = -az;
      az = t;
      const th = longHalf;
      longHalf = shortHalf;
      shortHalf = th;
    }
    const rise = roofRise ?? clamp(shortHalf * 0.42, 0.42, 1.15);
    const ridgeHalf = Math.max(0.12, longHalf - shortHalf * 0.84);
    const ridgeY = roofBaseY + rise;
    const rPlus = { x: c.x + ax * ridgeHalf, y: ridgeY, z: c.z + az * ridgeHalf, c: colorTop };
    const rMinus = { x: c.x - ax * ridgeHalf, y: ridgeY, z: c.z - az * ridgeHalf, c: colorTop };
    const signOf = (p) => {
      const proj = (p.x - c.x) * ax + (p.z - c.z) * az;
      return proj >= 0 ? 1 : -1;
    };
    const upHint = { x: 0, y: 1, z: 0 };
    for (let i = 0; i < 4; i++) {
      const p = ring[i];
      const q = ring[(i + 1) % 4];
      const sp = signOf(p);
      const sq = signOf(q);
      const cp = {
        x: p.x,
        y: roofBaseY,
        z: p.z,
        c: [colorBottom[0] * 0.96, colorBottom[1] * 0.96, colorBottom[2] * 0.97],
      };
      const cq = {
        x: q.x,
        y: roofBaseY,
        z: q.z,
        c: [colorBottom[0] * 0.96, colorBottom[1] * 0.96, colorBottom[2] * 0.97],
      };
      if (sp === sq) {
        const r = sp > 0 ? rPlus : rMinus;
        buf.tri(cp, cq, r, null, upHint);
      } else if (sp > 0) {
        buf.quad(cp, cq, rMinus, rPlus, null, upHint);
      } else {
        buf.quad(cp, cq, rPlus, rMinus, null, upHint);
      }
    }
    // 屋脊压顶
    const ridgeA = { x: rMinus.x, y: ridgeY + 0.035, z: rMinus.z };
    const ridgeB = { x: rPlus.x, y: ridgeY + 0.035, z: rPlus.z };
    buf.tube(ridgeA, ridgeB, 0.075, 0.075, {
      segments: 4,
      color: [colorTop[0] * 0.88, colorTop[1] * 0.88, colorTop[2] * 0.9],
      capStart: true,
      capEnd: true,
    });
    return;
  }
  // 不规则多边形：向质心收进形成四坡/攒尖屋顶。
  let c = { x: 0, z: 0 };
  for (const p of ring) {
    c.x += p.x / ring.length;
    c.z += p.z / ring.length;
  }
  let span = 0;
  for (const p of ring) span = Math.max(span, Math.hypot(p.x - c.x, p.z - c.z));
  const rise = roofRise ?? clamp(span * 0.32, 0.42, 1.15);
  const ridgeY = roofBaseY + rise;
  const inner = ring.map((p) => ({
    x: c.x + (p.x - c.x) * 0.42,
    y: ridgeY,
    z: c.z + (p.z - c.z) * 0.42,
    c: colorTop,
  }));
  const upHint = { x: 0, y: 1, z: 0 };
  for (let i = 0; i < ring.length; i++) {
    const j = (i + 1) % ring.length;
    const p = { x: ring[i].x, y: roofBaseY, z: ring[i].z, c: colorBottom };
    const q = { x: ring[j].x, y: roofBaseY, z: ring[j].z, c: colorBottom };
    buf.quad(p, q, inner[j], inner[i], null, upHint);
  }
  pushCap(buf, inner, ridgeY, true, colorTop);
}

export function appendBuilding(b, ctx) {
  const { model, getBuf, stats, distToRoute } = ctx;
  if (b.type !== 'building') return;
  const ringRaw = b.footprint.slice(0, b.footprint.length - 1).map(([x, z]) => ({ x, z }));
  // 与旧实现一致：按 xz 有向面积统一环绕方向。
  let area = 0;
  for (let i = 0; i < ringRaw.length; i++) {
    const p = ringRaw[i];
    const q = ringRaw[(i + 1) % ringRaw.length];
    area += p.x * q.z - q.x * p.z;
  }
  const ring = area >= 0 ? ringRaw : ringRaw.slice().reverse();
  const baseY = b.base;
  const topY = baseY + b.height;
  const dRoute = distToRoute(b.centroid.x, b.centroid.z);
  const detailed = dRoute < 21.5;
  const nearRoute = dRoute < 42;

  // --- 基础与勒脚 ---
  const foundationBuf = getBuf(b.slots.foundation, { castShadow: true, receiveShadow: true });
  const terrainMin = b.terrainUnderFootprint?.min;
  let fBottom = b.foundationY ?? baseY;
  if (terrainMin != null && terrainMin < baseY - 0.05) fBottom = Math.min(fBottom, terrainMin - 0.5);
  if (fBottom < baseY - 0.02) {
    appendRingWall(foundationBuf, ring, fBottom, baseY, {
      colorAt: (y) => [0.86 + 0.06 * smoothstep((y - fBottom) / Math.max(0.1, baseY - fBottom)), 0.86, 0.84],
    });
  }
  // 墙脚勒脚带，压住墙与地面的接缝
  appendRingWall(foundationBuf, ring, baseY, baseY + 0.22, {
    offset: 0.035,
    colorAt: () => [0.9, 0.9, 0.88],
  });
  appendRingWall(foundationBuf, ring, baseY + 0.22, baseY + 0.27, {
    offset: 0.05,
    colorAt: () => [1.02, 1.01, 0.98],
  });

  // --- 立面、门窗 ---
  const wallBuf = getBuf(b.slots.wall, { castShadow: true, receiveShadow: true });
  const frameBuf = getBuf(b.slots.windowFrame, { castShadow: false, receiveShadow: true });
  const sillBuf = frameBuf;
  const glassBuf = getBuf(b.slots.windowGlass, { castShadow: false, receiveShadow: false });
  const roomBuf = getBuf('summerRoomDark', { castShadow: false, receiveShadow: false });
  const curtainBuf = getBuf(b.slots.curtain, { castShadow: false, receiveShadow: false });
  const revealBuf = getBuf('summerWindowReveal', { castShadow: false, receiveShadow: true });
  const eaveBuf = getBuf(b.slots.eave, { castShadow: true, receiveShadow: true });
  const roofBuf = getBuf(b.slots.roof, { castShadow: true, receiveShadow: true });
  const gutterBuf = getBuf(b.slots.gutter, { castShadow: false, receiveShadow: true });

  const rand = mulberry32((b.seed ^ hashText(b.id)) >>> 0);
  const floorHeight = model.rules.facade.floorHeight;
  const winW = model.rules.facade.windowWidth;
  const winH = model.rules.facade.windowHeight;
  const floors = Math.max(1, Math.min(4, Math.floor((b.height - 0.9) / floorHeight)));
  let doorEdgeIdx = 0;
  let doorEdgeLen = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const bb = ring[(i + 1) % ring.length];
    const len = Math.hypot(bb.x - a.x, bb.z - a.z);
    if (len > doorEdgeLen) {
      doorEdgeLen = len;
      doorEdgeIdx = i;
    }
  }
  const doorAlong = (((doorEdgeIdx * 37) % 40) / 100) * doorEdgeLen + doorEdgeLen * 0.25;
  const doorU = clamp(doorAlong, 0.85, Math.max(0.85, doorEdgeLen - 0.85));

  for (let e = 0; e < ring.length; e++) {
    const a = ring[e];
    const bb = ring[(e + 1) % ring.length];
    const dx = bb.x - a.x;
    const dz = bb.z - a.z;
    const len = Math.hypot(dx, dz);
    if (len < 0.85) continue;
    const ex = dx / len;
    const ez = dz / len;
    const nx = ez;
    const nz = -ex;
    if (!nearRoute) {
      // 远离路线的建筑只保留简洁墙面与坡屋顶，不再堆叠窗格细节。
      const v = 0.96;
      const wc = [v, v, v * 0.995];
      const pA0 = { x: a.x, y: baseY, z: a.z, c: wc };
      const pB0 = { x: bb.x, y: baseY, z: bb.z, c: wc };
      const pB1 = { x: bb.x, y: topY, z: bb.z, c: wc };
      const pA1 = { x: a.x, y: topY, z: a.z, c: wc };
      wallBuf.quad(pA0, pA1, pB1, pB0, null, { x: nx, y: 0, z: nz });
      continue;
    }
    const cols = Math.max(1, Math.floor((len - 0.8) / 2.45));
    const spacing = len / cols;
    const windows = [];
    const hasDoor = e === doorEdgeIdx && doorEdgeLen > 3.0;
    const doorHalf = 0.56;
    for (let f = 0; f < floors; f++) {
      if (f === floors - 1 && b.height < floorHeight * 1.2) continue;
      for (let ci = 0; ci < cols; ci++) {
        const seedBit = Math.floor(rand() * 100);
        if (seedBit < 12) continue;
        const w = Math.min(winW, spacing * 0.62);
        const h = Math.min(winH, floorHeight * 0.46);
        const centerAlong = spacing * (ci + 0.5);
        const cy = baseY + 1.35 + f * floorHeight + h * 0.5;
        if (cy + h * 0.5 > topY - 0.15) continue;
        if (hasDoor && f === 0 && Math.abs(centerAlong - doorU) < doorHalf + w * 0.5 + 0.18) continue;
        const curtainFrac = 0.28 + rand() * 0.48;
        const curtainLeft = rand() > 0.45;
        const roomWarm = 0.86 + rand() * 0.28;
        const roomTint = [roomWarm, 0.92 + rand() * 0.12, 1.08 - (roomWarm - 0.86) * 0.45];
        const glassTint = [0.94 + rand() * 0.12, 0.96 + rand() * 0.08, 1.0 + rand() * 0.08];
        windows.push({
          u0: centerAlong - w * 0.5,
          u1: centerAlong + w * 0.5,
          y0: cy - h * 0.5,
          y1: cy + h * 0.5,
          w,
          h,
          curtainFrac,
          curtainLeft,
          roomTint,
          glassTint,
        });
        stats.windows++;
      }
    }
    const openings = windows.map((w) => ({ u0: w.u0, u1: w.u1, y0: w.y0, y1: w.y1 }));
    const doorOpening = hasDoor ? { u0: doorU - 0.5, u1: doorU + 0.5, y0: baseY, y1: baseY + 2.08 } : null;
    if (detailed) {
      if (doorOpening) openings.push(doorOpening);
      appendPanelWithOpenings(wallBuf, a, ex, ez, nx, nz, baseY, topY, len, openings, b.height);
      const wctx = { a, ex, ez, nx, nz, frameBuf, sillBuf, glassBuf, roomBuf, curtainBuf, revealBuf, eaveBuf };
      for (const w of windows) buildDetailedWindow(wctx, w, e, b);
      if (doorOpening) {
        // 门框、内凹门扇与小雨棚
        const du0 = doorOpening.u0;
        const du1 = doorOpening.u1;
        const dy0 = doorOpening.y0;
        const dy1 = doorOpening.y1;
        const uMid = doorU;
        const outHint = { x: nx, y: 0, z: nz };
        const wallP = (u, y, off, c = null) => {
          const p = wallPoint(a, ex, ez, nx, nz, u, y, off);
          if (c) p.c = c;
          return p;
        };
        // 门洞侧壁
        revealBuf.quad(wallP(du0, dy0, 0, [0.82, 0.82, 0.82]), wallP(du0, dy1, 0, [0.86, 0.86, 0.86]), wallP(du0, dy1, -0.09, [0.68, 0.7, 0.72]), wallP(du0, dy0, -0.09, [0.68, 0.7, 0.72]), null, { x: ex, y: 0, z: ez });
        revealBuf.quad(wallP(du1, dy0, 0, [0.82, 0.82, 0.82]), wallP(du1, dy1, 0, [0.86, 0.86, 0.86]), wallP(du1, dy1, -0.09, [0.68, 0.7, 0.72]), wallP(du1, dy0, -0.09, [0.68, 0.7, 0.72]), null, { x: -ex, y: 0, z: -ez });
        revealBuf.quad(wallP(du0, dy1, 0, [0.84, 0.84, 0.84]), wallP(du1, dy1, 0, [0.84, 0.84, 0.84]), wallP(du1, dy1, -0.09, [0.68, 0.7, 0.72]), wallP(du0, dy1, -0.09, [0.68, 0.7, 0.72]), null, { x: 0, y: -1, z: 0 });
        // 门扇：内凹木板门与门框
        const doorColor = [0.96, 0.94, 0.9];
        const leafU0 = du0 + 0.07;
        const leafU1 = du1 - 0.07;
        const leafY0 = dy0 + 0.03;
        const leafY1 = dy1 - 0.07;
        eaveBuf.quad(
          wallP(leafU0, leafY0, -0.055, doorColor),
          wallP(leafU0, leafY1, -0.055, doorColor),
          wallP(leafU1, leafY1, -0.055, doorColor),
          wallP(leafU1, leafY0, -0.055, doorColor),
          doorColor,
          outHint,
        );
        // 门板分格与把手
        const handleColor = [1.02, 0.98, 0.9];
        pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, (leafY0 + leafY1) * 0.5, 0.05, leafY1 - leafY0 - 0.1, 0.03, -0.03, [0.86, 0.84, 0.8]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, leafU1 - 0.12, leafY0 + 1.02, 0.05, 0.16, 0.04, -0.01, handleColor);
        // 门框
        pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, dy0 + 0.055, 1.06, 0.11, 0.09, 0.02, [0.98, 0.96, 0.92]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, uMid, dy1 - 0.04, 1.06, 0.08, 0.09, 0.02, [0.98, 0.96, 0.92]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, du0 + 0.045, (dy0 + dy1) * 0.5, 0.09, dy1 - dy0, 0.09, 0.02, [0.98, 0.96, 0.92]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, du1 - 0.045, (dy0 + dy1) * 0.5, 0.09, dy1 - dy0, 0.09, 0.02, [0.98, 0.96, 0.92]);
        // 门口踏步
        const stepColor = [0.95, 0.94, 0.91];
        const stepP = wallPoint(a, ex, ez, nx, nz, uMid, baseY + 0.03, 0.26);
        foundationBuf.box(stepP.x, stepP.y, stepP.z, 1.15, 0.14, 0.46, {
          ry: Math.atan2(-ez, ex),
          color: stepColor,
        });
        // 门上小雨棚
        const canopyP = wallPoint(a, ex, ez, nx, nz, uMid, dy1 + 0.2, 0.28);
        eaveBuf.box(canopyP.x, canopyP.y, canopyP.z, 1.32, 0.09, 0.62, {
          ry: Math.atan2(-ez, ex),
          rx: 0.08,
          color: [0.92, 0.9, 0.86],
        });
      }
    } else {
      // 远处建筑：保持完整墙面，窗与门以贴墙构件表达，控制面数。
      {
        const tMid = 0.5;
        const v = 0.945 + 0.055 * Math.sin(Math.min(1, tMid * 1.05) * Math.PI * 0.86);
        const wc = [v, v, v * 0.995];
        const pA0 = { x: a.x, y: baseY, z: a.z, c: wc };
        const pB0 = { x: bb.x, y: baseY, z: bb.z, c: wc };
        const pB1 = { x: bb.x, y: topY, z: bb.z, c: wc };
        const pA1 = { x: a.x, y: topY, z: a.z, c: wc };
        wallBuf.quad(pA0, pA1, pB1, pB0, null, { x: nx, y: 0, z: nz });
      }
      const wctx = { a, ex, ez, nx, nz, frameBuf, sillBuf, glassBuf, roomBuf, curtainBuf, revealBuf, eaveBuf };
      for (const w of windows) buildOverlayWindow(wctx, w, e);
      if (hasDoor && nearRoute) {
        const p0 = wallPoint(a, ex, ez, nx, nz, doorU - 0.46, baseY + 0.04, 0.025);
        const p1 = wallPoint(a, ex, ez, nx, nz, doorU - 0.46, baseY + 2.02, 0.025);
        const p2 = wallPoint(a, ex, ez, nx, nz, doorU + 0.46, baseY + 2.02, 0.025);
        const p3 = wallPoint(a, ex, ez, nx, nz, doorU + 0.46, baseY + 0.04, 0.025);
        const dc = [0.96, 0.93, 0.88];
        p0.c = dc;
        p1.c = dc;
        p2.c = dc;
        p3.c = dc;
        eaveBuf.quad(p0, p1, p2, p3, dc, { x: nx, y: 0, z: nz });
        pushWallBox(frameBuf, a, ex, ez, nx, nz, doorU, baseY + 2.06, 1.0, 0.08, 0.07, 0.035, [1, 0.99, 0.96]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, doorU - 0.48, baseY + 1.04, 0.08, 2.04, 0.07, 0.035, [1, 0.99, 0.96]);
        pushWallBox(frameBuf, a, ex, ez, nx, nz, doorU + 0.48, baseY + 1.04, 0.08, 2.04, 0.07, 0.035, [1, 0.99, 0.96]);
      }
    }
  }

  // --- 屋檐与坡屋顶 ---
  const eaveRing = ring.length
    ? (() => {
        // 使用与旧实现一致的外扩算法：外法线 miter 外移。
        const n = ring.length;
        const dist = model.rules.facade.eaveOverhang;
        const out = [];
        for (let i = 0; i < n; i++) {
          const prev = ring[(i - 1 + n) % n];
          const cur = ring[i];
          const next = ring[(i + 1) % n];
          const d1x = cur.x - prev.x;
          const d1z = cur.z - prev.z;
          const l1 = Math.hypot(d1x, d1z) || 1;
          const n1 = { x: d1z / l1, z: -d1x / l1 };
          const d2x = next.x - cur.x;
          const d2z = next.z - cur.z;
          const l2 = Math.hypot(d2x, d2z) || 1;
          const n2 = { x: d2z / l2, z: -d2x / l2 };
          let nx2 = n1.x + n2.x;
          let nz2 = n1.z + n2.z;
          const nl = Math.hypot(nx2, nz2) || 1;
          nx2 /= nl;
          nz2 /= nl;
          const dot = nx2 * n1.x + nz2 * n1.z;
          const miter = dot > 0.2 ? 1 / dot : 1.5;
          out.push({ x: cur.x + nx2 * dist * Math.min(2.2, miter), z: cur.z + nz2 * dist * Math.min(2.2, miter) });
        }
        return out;
      })()
    : ring;
  const eaveT = 0.17;
  const roofBaseY = topY + eaveT;
  const eaveColorTop = [1, 0.99, 0.97];
  const eaveColorBottom = [0.82, 0.8, 0.78];
  appendRingWall(eaveBuf, eaveRing, topY, topY + eaveT, {
    colorAt: (y) => (y > topY + 0.01 ? eaveColorTop : eaveColorBottom),
  });
  pushCap(eaveBuf, eaveRing, topY, false, [0.8, 0.79, 0.77]);
  pushCap(eaveBuf, eaveRing, topY + eaveT, true, [0.88, 0.87, 0.85]);
  // 屋面板
  const roofTopTint = [1.02, 1.0, 0.98];
  const roofBottomTint = [0.88, 0.88, 0.9];
  pushHipRoof({ roofBuf }, eaveRing, roofBaseY, null, roofBottomTint, roofTopTint);
  // 屋顶颜色层次：屋脊略亮、檐口略深由上面的顶点色配合材质完成。
  if (nearRoute) {
    // 檐沟：沿外檐口的细管
    for (let i = 0; i < eaveRing.length; i++) {
      const p = eaveRing[i];
      const q = eaveRing[(i + 1) % eaveRing.length];
      const dx = q.x - p.x;
      const dz = q.z - p.z;
      const len = Math.hypot(dx, dz);
      if (len < 0.2) continue;
      const nx2 = dz / len;
      const nz2 = -dx / len;
      const off = 0.055;
      gutterBuf.tube(
        { x: p.x + nx2 * off, y: topY - 0.015, z: p.z + nz2 * off },
        { x: q.x + nx2 * off, y: topY - 0.015, z: q.z + nz2 * off },
        0.05,
        0.05,
        { segments: 5, color: [0.95, 0.96, 0.97], capStart: true, capEnd: true },
      );
    }
    // 落水管：两根沿墙角到墙脚
    const cornerIdxs = [0, Math.floor(ring.length / 2) % ring.length];
    for (const ci of cornerIdxs) {
      const c0 = ring[ci];
      const prev = ring[(ci - 1 + ring.length) % ring.length];
      const next = ring[(ci + 1) % ring.length];
      let ox = c0.x - (prev.x + next.x + c0.x) / 3;
      let oz = c0.z - (prev.z + next.z + c0.z) / 3;
      const ol = Math.hypot(ox, oz) || 1;
      ox /= ol;
      oz /= ol;
      const px = c0.x + ox * 0.085;
      const pz = c0.z + oz * 0.085;
      gutterBuf.tube(
        { x: px, y: topY - 0.05, z: pz },
        { x: px, y: baseY + 0.18, z: pz },
        0.048,
        0.048,
        { segments: 6, color: [0.97, 0.98, 0.99], capStart: true, capEnd: true },
      );
      for (let bY = baseY + 1.2; bY < topY - 0.4; bY += 2.2) {
        gutterBuf.box(px, bY, pz, 0.13, 0.06, 0.13, { color: [0.82, 0.84, 0.86] });
      }
    }
  }
  stats.buildings++;
}
