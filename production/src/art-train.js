// 江之电风格两节绿白电车：真实轮轨接触、转向架、分色车门、内凹车窗与亮暗车厢内景、受电弓和车顶设备。
// 每节车厢按材质合并为少量网格，几何保持车体局部坐标（原点在轨顶中心），由场景按轨道采样整体移动。

import { GeometryBuffer, hashText, mulberry32, clamp } from './art-geometry.js';

export function buildTrainCarGeometries(trainEnt, carIndex, { pantographTopY = 5.7 } = {}) {
  const tg = trainEnt.geometry;
  const slots = trainEnt.slots;
  const L = tg.carLength;
  const W = tg.width;
  const H = Math.max(tg.height, 3.2);
  const halfL = L * 0.5;
  const halfW = W * 0.5;
  const sideBox = (buf, side, cx, cy, xLen, yLen, outCenter, depth, color) => {
    const zc = side * (halfW + outCenter);
    buf.box(cx, cy, zc, xLen, yLen, depth, { color });
  };
  const gaugeHalf = (tg.trackGauge ?? 1.067) * 0.5;
  const wheelR = tg.wheelRadius ?? 0.43;
  const bogieOffset = tg.bogieOffset ?? L * 0.32;
  const bins = new Map();
  const get = (key, opts = {}) => {
    if (!bins.has(key)) bins.set(key, { buf: new GeometryBuffer(), castShadow: opts.castShadow ?? true, receiveShadow: opts.receiveShadow ?? false });
    return bins.get(key).buf;
  };
  const green = get(slots.green, { castShadow: true, receiveShadow: false });
  const cream = get(slots.cream, { castShadow: true, receiveShadow: false });
  const roof = get(slots.roof, { castShadow: true, receiveShadow: false });
  const glass = get(slots.glass, { castShadow: false, receiveShadow: false });
  const interior = get(slots.interior, { castShadow: false, receiveShadow: false });
  const wheel = get(slots.wheel, { castShadow: false, receiveShadow: false });
  const trim = get('summerTrainTrim', { castShadow: false, receiveShadow: false });
  const under = get('summerTrainUnderframe', { castShadow: true, receiveShadow: false });
  const light = get('summerTrainLight', { castShadow: false, receiveShadow: false });

  const bodyBottom = 0.98;
  const greenTop = 1.56;
  const creamTop = 2.4;
  const upperTop = 2.88;
  // --- 底架与转向架 ---
  under.box(0, 0.9, 0, L * 0.96, 0.18, W * 0.86, { color: [0.94, 0.95, 0.96] });
  under.box(0, 1.03, 0, L * 0.995, 0.08, W * 0.985, { color: [0.86, 0.88, 0.9] });
  for (const bo of [-bogieOffset, bogieOffset]) {
    under.box(bo, 0.68, 0, 2.35, 0.24, W * 0.68, { color: [0.88, 0.9, 0.92] });
    under.box(bo, 0.55, 0, 1.6, 0.14, 1.05, { color: [0.8, 0.83, 0.86] });
    for (const axle of [-0.45, 0.45]) {
      const ax = bo + axle;
      under.tube({ x: ax, y: wheelR, z: -gaugeHalf + 0.08 }, { x: ax, y: wheelR, z: gaugeHalf - 0.08 }, 0.07, 0.07, {
        segments: 6,
        color: [0.82, 0.85, 0.88],
        capStart: false,
        capEnd: false,
      });
      for (const side of [-1, 1]) {
        const zc = side * gaugeHalf;
        const tint = [0.95, 0.97, 1.0];
        // 轮箍厚度 0.13m，轮心高度 = 半径，轮底与轨顶 y=0 接触。
        wheel.tube({ x: ax, y: wheelR, z: zc - 0.065 }, { x: ax, y: wheelR, z: zc + 0.065 }, wheelR, wheelR, {
          segments: 12,
          color: tint,
          capStart: true,
          capEnd: true,
        });
        // 轮缘：靠轨道内侧略高的窄盘
        const flangeZ = zc - side * 0.075;
        wheel.tube({ x: ax, y: wheelR, z: flangeZ - 0.02 }, { x: ax, y: wheelR, z: flangeZ + 0.02 }, wheelR + 0.025, wheelR + 0.025, {
          segments: 10,
          color: [0.78, 0.8, 0.84],
          capStart: true,
          capEnd: true,
        });
        // 轴箱
        under.box(ax, wheelR + 0.14, zc - side * 0.19, 0.22, 0.22, 0.14, { color: [0.86, 0.88, 0.9] });
      }
    }
  }

  // --- 车体色带 ---
  green.box(0, (bodyBottom + greenTop) * 0.5, 0, L, greenTop - bodyBottom, W, { color: [0.98, 0.99, 0.98] });
  green.box(0, (creamTop + upperTop) * 0.5, 0, L, upperTop - creamTop, W, { color: [0.98, 0.99, 0.98] });
  // 车顶下沿圆弧过渡的绿色檐带
  green.box(0, creamTop + 0.03, 0, L, 0.06, W * 1.004, { color: [0.96, 0.98, 0.98] });

  // --- 侧墙开窗与门区 ---
  const winSpecs = [];
  const baseXs = [-L * 0.43, -L * 0.17, 0, L * 0.17, L * 0.43];
  const doorOffsets = [-L * 0.3, L * 0.3];
  for (let side of [-1, 1]) {
    // 侧墙奶油色带（带窗洞）
    const openings = [];
    for (let i = 0; i < baseXs.length; i++) {
      const w = i === 2 ? 1.2 : i === 1 || i === 3 ? 1.15 : 0.72;
      const y0 = 1.7;
      const y1 = 2.26;
      winSpecs.push({ side, x: baseXs[i], w, y0, y1, kind: 'window', idx: i });
      openings.push({ x0: baseXs[i] - w * 0.5, x1: baseXs[i] + w * 0.5, y0, y1 });
    }
    for (let di = 0; di < doorOffsets.length; di++) {
      const dx = doorOffsets[di];
      const w = 0.72;
      const y0 = 1.7;
      const y1 = 2.26;
      winSpecs.push({ side, x: dx, w, y0, y1, kind: 'door', idx: baseXs.length + di });
      openings.push({ x0: dx - w * 0.5, x1: dx + w * 0.5, y0, y1 });
    }
    const zPlane = side * halfW;
    // 侧墙奶油色带带洞面板：直接写入局部坐标
    const creamBandOpenings = openings;
    // 复用 panelXWithOpenings 需要 z 平面按 side 设定，单独实现简单分条
    {
      const h = { x: 0, y: 0, z: side };
      const breaks = new Set([greenTop, creamTop]);
      const ops = creamBandOpenings;
      for (const o of ops) {
        breaks.add(o.y0);
        breaks.add(o.y1);
      }
      const ys = [...breaks].sort((a, b) => a - b);
      for (let yi = 0; yi < ys.length - 1; yi++) {
        const ya = ys[yi];
        const yb = ys[yi + 1];
        const midY = (ya + yb) * 0.5;
        const active = ops
          .filter((o) => o.y0 < midY && o.y1 > midY)
          .map((o) => [o.x0, o.x1])
          .sort((a, b) => a[0] - b[0]);
        const merged = [];
        for (const iv of active) {
          if (!merged.length || iv[0] > merged[merged.length - 1][1] + 1e-5) merged.push([iv[0], iv[1]]);
          else merged[merged.length - 1][1] = Math.max(merged[merged.length - 1][1], iv[1]);
        }
        let cursor = -halfL;
        const gaps = [];
        for (const [u0, u1] of merged) {
          if (u0 > cursor + 1e-4) gaps.push([cursor, u0]);
          cursor = Math.max(cursor, u1);
        }
        if (cursor < halfL - 1e-4) gaps.push([cursor, halfL]);
        for (const [u0, u1] of gaps) {
          const col = [0.995, 0.995, 0.99];
          cream.quad(
            { x: u0, y: ya, z: zPlane, c: col },
            { x: u0, y: yb, z: zPlane, c: col },
            { x: u1, y: yb, z: zPlane, c: col },
            { x: u1, y: ya, z: zPlane, c: col },
            col,
            h,
          );
        }
      }
    }
    // 门区：下部门板、门框、门缝与门把手
    for (const dx of doorOffsets) {
      const doorW = 1.14;
      // 下部门板盖在绿色带上，形成可辨的分色门
      sideBox(cream, side, dx, (bodyBottom + greenTop) * 0.5 + 0.02, doorW, greenTop - bodyBottom - 0.04, 0.012, 0.024, [1.0, 0.995, 0.98]);
      // 门板中缝与水平分色线
      sideBox(green, side, dx, (bodyBottom + creamTop) * 0.5 + 0.01, 0.035, creamTop - bodyBottom - 0.04, 0.028, 0.022, [0.86, 0.9, 0.9]);
      sideBox(trim, side, dx - doorW * 0.5 - 0.015, (bodyBottom + creamTop) * 0.5, 0.07, creamTop - bodyBottom - 0.02, 0.022, 0.04, [0.92, 0.94, 0.93]);
      sideBox(trim, side, dx + doorW * 0.5 + 0.015, (bodyBottom + creamTop) * 0.5, 0.07, creamTop - bodyBottom - 0.02, 0.022, 0.04, [0.92, 0.94, 0.93]);
      sideBox(trim, side, dx, creamTop - 0.02, doorW + 0.1, 0.07, 0.022, 0.04, [0.92, 0.94, 0.93]);
      sideBox(trim, side, dx, bodyBottom + 0.03, doorW + 0.1, 0.07, 0.022, 0.04, [0.92, 0.94, 0.93]);
      // 门把手/开关盒
      sideBox(trim, side, dx - 0.34, 1.34, 0.09, 0.24, 0.032, 0.03, [0.82, 0.86, 0.86]);
    }
    // 车窗与门窗口
    for (const spec of winSpecs.filter((s) => s.side === side)) {
      const { x, w, y0, y1, kind, idx } = spec;
      const frameColor = [0.94, 0.97, 0.95];
      // 外框：深绿压条
      sideBox(trim, side, x, y0 - 0.03, w + 0.1, 0.06, 0.018, 0.045, frameColor);
      sideBox(trim, side, x, y1 + 0.03, w + 0.1, 0.06, 0.018, 0.045, frameColor);
      sideBox(trim, side, x - w * 0.5 - 0.03, (y0 + y1) * 0.5, 0.06, y1 - y0 + 0.02, 0.018, 0.045, frameColor);
      sideBox(trim, side, x + w * 0.5 + 0.03, (y0 + y1) * 0.5, 0.06, y1 - y0 + 0.02, 0.018, 0.045, frameColor);
      if (w > 1.0) {
        sideBox(trim, side, x, (y0 + y1) * 0.5, 0.045, y1 - y0 - 0.06, 0.02, 0.035, [0.88, 0.92, 0.91]);
      }
      // 玻璃：位于外壁略内侧，后面留出 0.4m 可辨深度的车厢
      const glassZ = side * (halfW - 0.032);
      const cTop = [1.08, 1.12, 1.14];
      const cBot = [0.84, 0.9, 0.94];
      glass.quad(
        { x: x - w * 0.5, y: y0, z: glassZ, c: cBot },
        { x: x - w * 0.5, y: y1, z: glassZ, c: cTop },
        { x: x + w * 0.5, y: y1, z: glassZ, c: cTop },
        { x: x + w * 0.5, y: y0, z: glassZ, c: cBot },
        null,
        { x: 0, y: 0, z: side },
      );
      // 窗洞侧壁
      const innerZ = side * (halfW - 0.06);
      const zA = side * halfW;
      const revealC = [0.86, 0.9, 0.89];
      trim.quad(
        { x: x - w * 0.5, y: y0, z: zA },
        { x: x - w * 0.5, y: y1, z: zA },
        { x: x - w * 0.5, y: y1, z: innerZ },
        { x: x - w * 0.5, y: y0, z: innerZ },
        revealC,
        { x: 1, y: 0, z: 0 },
      );
      trim.quad(
        { x: x + w * 0.5, y: y0, z: zA },
        { x: x + w * 0.5, y: y1, z: zA },
        { x: x + w * 0.5, y: y1, z: innerZ },
        { x: x + w * 0.5, y: y0, z: innerZ },
        revealC,
        { x: -1, y: 0, z: 0 },
      );
      // 车厢内景：按车窗确定性亮/暗
      const hseed = hashText(`train-seat:${carIndex}:${side}:${kind}:${idx}`);
      const litWindow = hseed % 100 < 46;
      const lit = litWindow ? [1.12, 1.03, 0.86] : [0.62, 0.7, 0.8];
      const vary = (hseed % 17) / 17;
      const panelZ = side * (halfW - 0.42);
      const cA = [lit[0] * (0.9 + vary * 0.08), lit[1] * (0.9 + vary * 0.08), lit[2] * (0.9 + vary * 0.08)];
      const cB = [lit[0] * (1.02 + vary * 0.06), lit[1] * (1.02 + vary * 0.06), lit[2] * (1.02 + vary * 0.06)];
      interior.quad(
        { x: x - w * 0.62, y: y0 - 0.05, z: panelZ, c: cA },
        { x: x - w * 0.62, y: y1 + 0.05, z: panelZ, c: cB },
        { x: x + w * 0.62, y: y1 + 0.05, z: panelZ, c: cB },
        { x: x + w * 0.62, y: y0 - 0.05, z: panelZ, c: cA },
        null,
        { x: 0, y: 0, z: side },
      );
      // 窗内隔断/座椅剪影：给部分亮窗增加层次
      if (litWindow && (idx % 2 === 0 || kind === 'door')) {
        sideBox(
          interior,
          side,
          x - w * 0.22,
          y0 + 0.14,
          w * 0.34,
          y1 - y0 - 0.2,
          0.37,
          0.05,
          [0.82, 0.8, 0.76],
        );
      }
    }
  }
  // 长条座椅与车厢内立柱（透过车窗斜看可见）
  for (const side of [-1, 1]) {
    const benchZ = side * (halfW - 0.3);
    interior.box(0, 1.5, benchZ, L * 0.82, 0.24, 0.34, { color: [0.86, 0.88, 0.86] });
    for (const px of [-L * 0.24, 0, L * 0.24]) {
      trim.tube({ x: px, y: 1.04, z: side * (halfW - 0.24) }, { x: px, y: 2.36, z: side * (halfW - 0.24) }, 0.022, 0.022, {
        segments: 4,
        color: [0.92, 0.94, 0.94],
        capStart: false,
        capEnd: true,
      });
    }
  }

  // --- 前后端墙、挡风玻璃、灯与车头牌 ---
  for (const end of [-1, 1]) {
    const ex = end * (halfL - 0.02);
    // 端墙奶油色带
    cream.box(ex, (greenTop + creamTop) * 0.5, 0, 0.055, creamTop - greenTop, W * 0.985, { color: [0.99, 0.99, 0.98] });
    // 挡风玻璃与窗框
    const wsW = W * 0.68;
    const wsY0 = 1.72;
    const wsY1 = 2.28;
    const glassX = end * (halfL + 0.012);
    glass.quad(
      { x: glassX, y: wsY0, z: -wsW * 0.5, c: [0.82, 0.88, 0.94] },
      { x: glassX, y: wsY1, z: -wsW * 0.5, c: [1.1, 1.13, 1.16] },
      { x: glassX, y: wsY1, z: wsW * 0.5, c: [1.1, 1.13, 1.16] },
      { x: glassX, y: wsY0, z: wsW * 0.5, c: [0.82, 0.88, 0.94] },
      null,
      { x: end, y: 0, z: 0 },
    );
    const trimC = [0.92, 0.95, 0.94];
    trim.box(end * (halfL + 0.02), wsY0 - 0.035, 0, 0.045, 0.07, wsW + 0.12, { color: trimC });
    trim.box(end * (halfL + 0.02), wsY1 + 0.035, 0, 0.045, 0.07, wsW + 0.12, { color: trimC });
    trim.box(end * (halfL + 0.02), (wsY0 + wsY1) * 0.5, -wsW * 0.5 - 0.03, 0.045, wsY1 - wsY0, 0.06, { color: trimC });
    trim.box(end * (halfL + 0.02), (wsY0 + wsY1) * 0.5, wsW * 0.5 + 0.03, 0.045, wsY1 - wsY0, 0.06, { color: trimC });
    trim.box(end * (halfL + 0.025), (wsY0 + wsY1) * 0.5, 0, 0.04, wsY1 - wsY0 - 0.04, 0.045, { color: trimC });
    // 车头牌灯箱
    light.box(end * (halfL + 0.035), 2.34, 0, 0.035, 0.16, 0.72, { color: [1.02, 1.0, 0.94] });
    // 前灯与尾灯
    for (const zc of [-W * 0.31, W * 0.31]) {
      light.box(end * (halfL + 0.035), 1.15, zc, 0.04, 0.16, 0.2, { color: [1.04, 1.02, 0.94] });
    }
    // 车钩
    under.box(end * (halfL + 0.12), 0.86, 0, 0.24, 0.16, 0.2, { color: [0.76, 0.79, 0.82] });
  }

  // --- 车顶（圆弧顶）与车顶设备 ---
  {
    const arcSeg = 8;
    const roofBaseY = upperTop;
    const rise = 0.42;
    const rings = [];
    for (const endX of [-halfL, halfL]) {
      const ring = [];
      for (let i = 0; i <= arcSeg; i++) {
        const theta = (i / arcSeg) * Math.PI;
        const z = Math.cos(theta) * (halfW + 0.015);
        const y = roofBaseY + Math.sin(theta) * rise;
        const ny = Math.sin(theta) * (halfW / rise);
        const nz = Math.cos(theta);
        const nl = Math.hypot(ny, nz) || 1;
        ring.push({ x: endX, y, z, nx: 0, ny: ny / nl, nz: nz / nl });
      }
      rings.push(ring);
    }
    for (let i = 0; i < arcSeg; i++) {
      const a0 = rings[0][i];
      const a1 = rings[0][i + 1];
      const b0 = rings[1][i];
      const b1 = rings[1][i + 1];
      const c = [0.97, 0.98, 1.0];
      roof.smoothTri({ ...a0, c }, { ...b0, c }, { ...b1, c });
      roof.smoothTri({ ...a0, c }, { ...b1, c }, { ...a1, c });
    }
    // 车顶端盖
    for (const endIdx of [0, 1]) {
      const ring = rings[endIdx];
      const cx = endIdx === 0 ? -halfL : halfL;
      const center = { x: cx, y: roofBaseY, z: 0 };
      for (let i = 0; i < arcSeg; i++) {
        roof.tri(center, ring[i], ring[i + 1], [0.88, 0.9, 0.93], { x: endIdx === 0 ? -1 : 1, y: 0, z: 0 });
      }
    }
    // 空调机组与通风帽
    for (const ax of [-L * 0.2, L * 0.18]) {
      roof.box(ax, roofBaseY + rise + 0.12, 0, 1.55, 0.2, 0.95, { color: [0.96, 0.97, 0.99] });
      roof.box(ax, roofBaseY + rise + 0.25, 0, 1.15, 0.07, 0.66, { color: [0.88, 0.9, 0.93] });
    }
    for (const vx of [-L * 0.36, -L * 0.06, L * 0.32]) {
      roof.tube({ x: vx, y: roofBaseY + rise - 0.03, z: 0.3 }, { x: vx, y: roofBaseY + rise + 0.17, z: 0.3 }, 0.045, 0.035, {
        segments: 5,
        color: [0.82, 0.85, 0.89],
        capStart: false,
        capEnd: true,
      });
    }
  }

  // --- 受电弓（仅第一节车厢），顶部与接触网同高 ---
  if (tg.pantograph && carIndex === 0) {
    const baseY = upperTop + 0.42;
    const underC = [0.72, 0.76, 0.8];
    for (const px of [-0.55, 0.55]) {
      for (const pz of [-0.42, 0.42]) {
        under.tube({ x: px, y: baseY - 0.42, z: pz }, { x: px, y: baseY - 0.25, z: pz }, 0.045, 0.035, {
          segments: 5,
          color: [0.95, 0.94, 0.88],
          capStart: false,
          capEnd: true,
        });
      }
    }
    under.box(0, baseY - 0.16, 0, 1.35, 0.06, 0.9, { color: underC });
    const k1 = { x: -0.48, y: baseY - 0.1, z: 0 };
    const k2 = { x: 0.35, y: baseY + 1.2, z: 0 };
    const k3 = { x: -0.12, y: pantographTopY - 0.08, z: 0 };
    under.tube(k1, k2, 0.035, 0.03, { segments: 5, color: underC, capStart: true, capEnd: false });
    under.tube(k2, k3, 0.03, 0.025, { segments: 5, color: underC, capStart: false, capEnd: false });
    const topY = pantographTopY;
    // 接触滑板：横向 1.6m 碳滑条，正好抵达架空线高度
    under.box(0, topY, 0, 0.12, 0.055, 1.62, { color: [0.62, 0.66, 0.7] });
    under.box(0, topY - 0.06, 0, 0.08, 0.05, 1.25, { color: underC });
    under.tube({ x: -0.12, y: topY - 0.14, z: -0.55 }, { x: -0.12, y: topY - 0.14, z: 0.55 }, 0.022, 0.022, {
      segments: 4,
      color: underC,
      capStart: true,
      capEnd: true,
    });
  }

  const out = [];
  for (const [key, bin] of bins) {
    if (!bin.buf.vertexCount) continue;
    out.push({
      key,
      geometry: bin.buf.toGeometry(),
      castShadow: bin.castShadow,
      receiveShadow: bin.receiveShadow,
    });
  }
  return out;
}
