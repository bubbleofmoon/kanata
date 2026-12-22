// 植被：绣球与树木改为确定性叶簇、四瓣小花与真实枝干，避免球块和宝石感；
// 同时补路肩草丛柔化裸地边角。全部为固定三维几何，不使用相机朝向面片。

import { mulberry32, hashText, normalize3, cross3, dot3, clamp } from './art-geometry.js';

function setColor(p, c) {
  p.c = c;
  return p;
}

// 单片叶：中脉略隆起、叶尖微垂的四三角折面，按给定方向展开。
function pushLeaf(buf, pos, dir, up, length, width, color, drop = 0.12) {
  const fwd = normalize3(dir);
  let side = cross3(up, fwd);
  if (Math.hypot(side.x, side.y, side.z) < 1e-4) side = cross3({ x: 1, y: 0, z: 0 }, fwd);
  side = normalize3(side);
  const normal = normalize3(cross3(fwd, side));
  const L = length;
  const W = width;
  const fold = W * 0.2;
  const base = setColor({ x: pos.x, y: pos.y, z: pos.z }, [color[0] * 0.86, color[1] * 0.9, color[2] * 0.84]);
  const left = setColor(
    {
      x: pos.x + fwd.x * L * 0.42 - side.x * W * 0.5 - normal.x * fold,
      y: pos.y + fwd.y * L * 0.42 - side.y * W * 0.5 - normal.y * fold - L * drop * 0.1,
      z: pos.z + fwd.z * L * 0.42 - side.z * W * 0.5 - normal.z * fold,
    },
    [color[0] * 0.96, color[1] * 1.0, color[2] * 0.92],
  );
  const right = setColor(
    {
      x: pos.x + fwd.x * L * 0.42 + side.x * W * 0.5 + normal.x * fold,
      y: pos.y + fwd.y * L * 0.42 + side.y * W * 0.5 + normal.y * fold - L * drop * 0.1,
      z: pos.z + fwd.z * L * 0.42 + side.z * W * 0.5 + normal.z * fold,
    },
    [color[0] * 0.98, color[1] * 1.01, color[2] * 0.93],
  );
  const tip = setColor(
    {
      x: pos.x + fwd.x * L - normal.x * L * drop,
      y: pos.y + fwd.y * L - normal.y * L * drop,
      z: pos.z + fwd.z * L - normal.z * L * drop,
    },
    [color[0] * 1.05, color[1] * 1.05, color[2] * 0.96],
  );
  const mid = setColor(
    {
      x: pos.x + fwd.x * L * 0.46 + normal.x * fold * 0.55,
      y: pos.y + fwd.y * L * 0.46 + normal.y * fold * 0.55,
      z: pos.z + fwd.z * L * 0.46 + normal.z * fold * 0.55,
    },
    [color[0] * 1.04, color[1] * 1.04, color[2] * 0.96],
  );
  buf.tri(base, left, mid);
  buf.tri(left, tip, mid);
  buf.tri(tip, right, mid);
  buf.tri(right, base, mid);
}

// 四瓣小花的一片花瓣：菱形微翘，固定几何。
function pushPetal(buf, center, tangent, normal, length, width, color) {
  const t = normalize3(tangent);
  const n = normalize3(normal);
  let side = cross3(n, t);
  if (Math.hypot(side.x, side.y, side.z) < 1e-4) side = { x: 1, y: 0, z: 0 };
  side = normalize3(side);
  const base = setColor({ x: center.x, y: center.y, z: center.z }, [color[0] * 0.9, color[1] * 0.9, color[2] * 0.92]);
  const left = setColor(
    {
      x: center.x + t.x * length * 0.48 - side.x * width * 0.5 + n.x * width * 0.14,
      y: center.y + t.y * length * 0.48 - side.y * width * 0.5 + n.y * width * 0.14,
      z: center.z + t.z * length * 0.48 - side.z * width * 0.5 + n.z * width * 0.14,
    },
    color,
  );
  const right = setColor(
    {
      x: center.x + t.x * length * 0.48 + side.x * width * 0.5 + n.x * width * 0.14,
      y: center.y + t.y * length * 0.48 + side.y * width * 0.5 + n.y * width * 0.14,
      z: center.z + t.z * length * 0.48 + side.z * width * 0.5 + n.z * width * 0.14,
    },
    [color[0] * 1.02, color[1] * 1.02, color[2] * 1.02],
  );
  const tip = setColor(
    {
      x: center.x + t.x * length + n.x * width * 0.08,
      y: center.y + t.y * length + n.y * width * 0.08,
      z: center.z + t.z * length + n.z * width * 0.08,
    },
    [color[0] * 1.06, color[1] * 1.05, color[2] * 1.04],
  );
  buf.tri(base, left, tip);
  buf.tri(base, tip, right);
}

function pushFloret(buf, center, normal, tangent, scale, color) {
  const n = normalize3(normal);
  let t0 = tangent;
  const dot = dot3(t0, n);
  t0 = normalize3({ x: t0.x - n.x * dot, y: t0.y - n.y * dot, z: t0.z - n.z * dot });
  const t1 = normalize3(cross3(n, t0));
  for (let i = 0; i < 4; i++) {
    const ang = (i / 4) * Math.PI * 2 + 0.35;
    const dir = normalize3({
      x: t0.x * Math.cos(ang) + t1.x * Math.sin(ang),
      y: t0.y * Math.cos(ang) + t1.y * Math.sin(ang),
      z: t0.z * Math.cos(ang) + t1.z * Math.sin(ang),
    });
    const base = {
      x: center.x + dir.x * scale * 0.12,
      y: center.y + dir.y * scale * 0.12,
      z: center.z + dir.z * scale * 0.12,
    };
    pushPetal(buf, base, dir, n, scale * 0.95, scale * 0.72, color);
  }
}

function buildFlowerHead(buf, center, normal, radius, colorKeys, rand, tintBase) {
  const n = normalize3(normal);
  let t0 = cross3(n, { x: 0.31, y: 1, z: 0.17 });
  if (Math.hypot(t0.x, t0.y, t0.z) < 1e-4) t0 = { x: 1, y: 0, z: 0 };
  t0 = normalize3(t0);
  const t1 = normalize3(cross3(n, t0));
  const floretCount = 6;
  for (let fi = 0; fi < floretCount; fi++) {
    const isCenter = fi === 0;
    const ringR = isCenter ? 0 : radius * (0.54 + 0.12 * rand());
    const ang = fi * 2.399963 + rand() * 0.4;
    const localN = normalize3({
      x: n.x + (t0.x * Math.cos(ang) + t1.x * Math.sin(ang)) * 0.38,
      y: n.y + (t0.y * Math.cos(ang) + t1.y * Math.sin(ang)) * 0.38,
      z: n.z + (t0.z * Math.cos(ang) + t1.z * Math.sin(ang)) * 0.38,
    });
    const fc = {
      x: center.x + (t0.x * Math.cos(ang) + t1.x * Math.sin(ang)) * ringR + n.x * (isCenter ? radius * 0.12 : 0),
      y: center.y + (t0.y * Math.cos(ang) + t1.y * Math.sin(ang)) * ringR + n.y * (isCenter ? radius * 0.12 : 0),
      z: center.z + (t0.z * Math.cos(ang) + t1.z * Math.sin(ang)) * ringR + n.z * (isCenter ? radius * 0.12 : 0),
    };
    const key = colorKeys[Math.floor(rand() * colorKeys.length)] ?? colorKeys[0] ?? 'summerHydrangeaBlue';
    const fBuf = buf.get(key, { castShadow: false, receiveShadow: false });
    const bright = (isCenter ? 1.08 : 0.92 + rand() * 0.16) * (tintBase ?? 1);
    const tint = [bright * (0.98 + rand() * 0.06), bright, bright * (0.96 + rand() * 0.07)];
    pushFloret(fBuf, fc, localN, t0, radius * (isCenter ? 0.58 : 0.54 + rand() * 0.08), tint);
  }
}

function buildStem(buf, a, b, r0, r1, color) {
  buf.tube(a, b, r0, r1, { segments: 4, color, capStart: false, capEnd: false });
}

export function appendHydrangea(ent, getBuf) {
  const g = ent.geometry;
  const rand = mulberry32(ent.seed >>> 0);
  const stemBuf = getBuf('summerHydrangeaStem', { castShadow: false, receiveShadow: true });
  const leafLightBuf = getBuf(ent.slots.leaf, { castShadow: false, receiveShadow: true });
  const leafDeepBuf = getBuf(ent.slots.leafDeep, { castShadow: false, receiveShadow: true });
  let baseY = g.y;
  if (g.potted) {
    const potBuf = getBuf(ent.slots.pot, { castShadow: false, receiveShadow: true });
    const soilBuf = getBuf('summerPotSoil', { castShadow: false, receiveShadow: true });
    // 花盆、托盘、盆沿与土面
    potBuf.tube(
      { x: g.x, y: g.y + 0.015, z: g.z },
      { x: g.x, y: g.y + 0.4, z: g.z },
      g.radius * 0.4,
      g.radius * 0.52,
      { segments: 10, color: [0.95, 0.93, 0.9], capStart: true, capEnd: false },
    );
    potBuf.tube(
      { x: g.x, y: g.y + 0.37, z: g.z },
      { x: g.x, y: g.y + 0.44, z: g.z },
      g.radius * 0.56,
      g.radius * 0.56,
      { segments: 10, color: [1.03, 1.0, 0.96], capStart: true, capEnd: true },
    );
    potBuf.tube(
      { x: g.x, y: g.y + 0.0, z: g.z },
      { x: g.x, y: g.y + 0.035, z: g.z },
      g.radius * 0.52,
      g.radius * 0.54,
      { segments: 10, color: [0.84, 0.82, 0.8], capStart: true, capEnd: true },
    );
    soilBuf.tube(
      { x: g.x, y: g.y + 0.42, z: g.z },
      { x: g.x, y: g.y + 0.45, z: g.z },
      g.radius * 0.47,
      g.radius * 0.47,
      { segments: 10, color: [0.95, 0.95, 0.95], capStart: false, capEnd: true },
    );
    baseY = g.y + 0.45;
  }
  const radius = g.radius;
  const height = g.height;
  const scale = clamp(radius / 0.68, 0.82, 1.24);
  // 枝茎：多根自基部向外放射，托起花头
  const stemCount = 5;
  const stemTips = [];
  for (let i = 0; i < stemCount; i++) {
    const ang = (i / stemCount) * Math.PI * 2 + (rand() - 0.5) * 0.5;
    const reach = radius * (0.32 + rand() * 0.34);
    const top = {
      x: g.x + Math.cos(ang) * reach,
      y: baseY + height * (0.52 + rand() * 0.42),
      z: g.z + Math.sin(ang) * reach,
    };
    const mid = {
      x: g.x + Math.cos(ang) * reach * 0.35,
      y: baseY + (top.y - baseY) * 0.55,
      z: g.z + Math.sin(ang) * reach * 0.35,
    };
    buildStem(stemBuf, { x: g.x + Math.cos(ang) * 0.04, y: baseY, z: g.z + Math.sin(ang) * 0.04 }, mid, 0.022, 0.017, [0.94, 0.97, 0.88]);
    buildStem(stemBuf, mid, top, 0.017, 0.011, [0.98, 1.0, 0.9]);
    stemTips.push(top);
  }
  // 叶片：绕基部与中段分层展开，颜色深浅交错；数量略多于模型花叶基数以形成饱满叶丛。
  const leafCount = Math.max(26, Math.round(g.leafCount * 1.7));
  for (let i = 0; i < leafCount; i++) {
    const ang = (i / leafCount) * Math.PI * 2 * 1.618 + rand() * 0.6;
    const layer = i / leafCount;
    const rad = radius * (0.28 + Math.pow(rand(), 0.7) * 0.5);
    const px = g.x + Math.cos(ang) * rad;
    const pz = g.z + Math.sin(ang) * rad;
    const py = baseY + 0.08 + (layer * 0.78 + rand() * 0.16) * height;
    const outward = normalize3({
      x: Math.cos(ang) * (0.82 + rand() * 0.25),
      y: 0.22 + rand() * 0.42 + (layer - 0.5) * 0.18,
      z: Math.sin(ang) * (0.82 + rand() * 0.25),
    });
    const useDeep = rand() < 0.42 + (1 - layer) * 0.16;
    const targetBuf = useDeep ? leafDeepBuf : leafLightBuf;
    const tintS = 0.9 + rand() * 0.16;
    const tint = useDeep
      ? [tintS * 0.94, tintS, tintS * 0.96]
      : [tintS * (1.02 + rand() * 0.06), tintS * 1.02, tintS * 0.92];
    const len = (0.28 + rand() * 0.16) * scale;
    const wid = len * (0.52 + rand() * 0.12);
    pushLeaf(
      targetBuf,
      { x: px, y: py, z: pz },
      outward,
      { x: 0, y: 1, z: 0 },
      len,
      wid,
      tint,
      0.18 + rand() * 0.16,
    );
  }
  // 花头：位于顶部半球，多色交错，每朵由四瓣小花组成；人工覆盖花材质时整体采用覆盖色。
  const colorKeys = g.colors?.includes(ent.slots.flower) ? g.colors : [ent.slots.flower];
  const headCount = Math.max(6, g.flowerCount);
  for (let i = 0; i < headCount; i++) {
    const tip = stemTips[i % stemTips.length];
    const ang = rand() * Math.PI * 2;
    const rad = radius * (0.12 + rand() * 0.36);
    const hx = i < stemTips.length ? tip.x + (rand() - 0.5) * radius * 0.28 : g.x + Math.cos(ang) * rad;
    const hz = i < stemTips.length ? tip.z + (rand() - 0.5) * radius * 0.28 : g.z + Math.sin(ang) * rad;
    const hy =
      (i < stemTips.length ? tip.y : baseY + height * 0.68) +
      (rand() - 0.35) * height * 0.24;
    const headR = (0.105 + rand() * 0.045) * scale;
    const normal = normalize3({
      x: Math.cos(ang) * 0.48 + (rand() - 0.5) * 0.3,
      y: 0.86 + rand() * 0.2,
      z: Math.sin(ang) * 0.48 + (rand() - 0.5) * 0.3,
    });
    buildFlowerHead({ get: (key, opts) => getBuf(key, opts) }, { x: hx, y: hy, z: hz }, normal, headR, colorKeys, rand, 0.98 + rand() * 0.08);
  }
}

export function appendTree(ent, getBuf) {
  const g = ent.geometry;
  const rand = mulberry32(ent.seed >>> 0);
  const trunkBuf = getBuf(ent.slots.trunk, { castShadow: true, receiveShadow: true });
  const leafBuf = getBuf(ent.slots.leaf, { castShadow: true, receiveShadow: false });
  const deepBuf = getBuf(ent.slots.leafDeep, { castShadow: true, receiveShadow: false });
  const leanX = (rand() - 0.5) * 0.22;
  const leanZ = (rand() - 0.5) * 0.22;
  const trunkTop = { x: g.x + leanX, y: g.y + g.trunkHeight, z: g.z + leanZ };
  // 主干与根部外扩
  trunkBuf.tube(
    { x: g.x, y: g.y - 0.25, z: g.z },
    { x: g.x + leanX * 0.4, y: g.y + g.trunkHeight * 0.55, z: g.z + leanZ * 0.4 },
    g.trunkRadius * 1.38,
    g.trunkRadius * 0.95,
    { segments: 7, color: [0.92, 0.9, 0.88], capStart: false, capEnd: false },
  );
  trunkBuf.tube(
    { x: g.x + leanX * 0.4, y: g.y + g.trunkHeight * 0.55, z: g.z + leanZ * 0.4 },
    trunkTop,
    g.trunkRadius * 0.95,
    g.trunkRadius * 0.58,
    { segments: 7, color: [0.98, 0.96, 0.93], capStart: false, capEnd: true },
  );
  // 根部隆起
  for (let i = 0; i < 3; i++) {
    const a = rand() * Math.PI * 2;
    trunkBuf.tube(
      { x: g.x + Math.cos(a) * g.trunkRadius * 0.7, y: g.y - 0.18, z: g.z + Math.sin(a) * g.trunkRadius * 0.7 },
      { x: g.x + Math.cos(a) * g.trunkRadius * 1.5, y: g.y + 0.28, z: g.z + Math.sin(a) * g.trunkRadius * 1.5 },
      g.trunkRadius * 0.48,
      g.trunkRadius * 0.14,
      { segments: 4, color: [0.86, 0.84, 0.82], capStart: false, capEnd: false },
    );
  }

  const canopyCenter = { x: g.x, y: g.canopyBaseY + 0.82, z: g.z };
  const R = g.canopyRadius;
  // 主枝与细枝
  const clusterDefs = [];
  const clusterCount = Math.max(6, g.canopyClusters);
  for (let i = 0; i < clusterCount; i++) {
    const ang = (i / clusterCount) * Math.PI * 2 + (rand() - 0.5) * 0.55;
    const rad = R * (0.34 + rand() * 0.42);
    const cy = canopyCenter.y + (rand() - 0.35) * R * 0.72;
    const center = { x: canopyCenter.x + Math.cos(ang) * rad, y: cy, z: canopyCenter.z + Math.sin(ang) * rad };
    const clusterR = R * (0.4 + rand() * 0.16);
    clusterDefs.push({ center, clusterR, ang, rad });
    const branchBase = { x: g.x + leanX * 0.6, y: g.y + g.trunkHeight * (0.74 + rand() * 0.2), z: g.z + leanZ * 0.6 };
    const elbow = {
      x: branchBase.x + (center.x - branchBase.x) * 0.55,
      y: branchBase.y + (center.y - branchBase.y) * 0.55 + 0.28,
      z: branchBase.z + (center.z - branchBase.z) * 0.55,
    };
    trunkBuf.tube(branchBase, elbow, 0.085, 0.052, { segments: 5, color: [0.9, 0.88, 0.86], capStart: false, capEnd: false });
    trunkBuf.tube(elbow, center, 0.052, 0.022, { segments: 4, color: [0.96, 0.93, 0.9], capStart: false, capEnd: true });
    for (let k = 0; k < 2; k++) {
      const ta = ang + (k === 0 ? 0.7 : -0.65) + (rand() - 0.5) * 0.3;
      const tip = {
        x: center.x + Math.cos(ta) * clusterR * 0.8,
        y: center.y + (rand() - 0.2) * clusterR * 0.55,
        z: center.z + Math.sin(ta) * clusterR * 0.8,
      };
      trunkBuf.tube(elbow, tip, 0.032, 0.012, { segments: 3, color: [1, 0.97, 0.94], capStart: false, capEnd: false });
    }
  }
  // 叶簇：在椭球冠层内按簇分布小叶，保留透光缝隙
  const leavesPerCluster = 54;
  for (let ci = 0; ci < clusterDefs.length; ci++) {
    const def = clusterDefs[ci];
    for (let i = 0; i < leavesPerCluster; i++) {
      const u = rand() * 2 - 1;
      const phi = rand() * Math.PI * 2;
      const s = Math.sqrt(Math.max(0, 1 - u * u));
      const dir = { x: s * Math.cos(phi), y: u * 0.8 + 0.05, z: s * Math.sin(phi) };
      const radial = 0.42 + Math.pow(rand(), 0.58) * 0.6;
      const px = def.center.x + dir.x * def.clusterR * radial;
      const py = Math.max(g.canopyBaseY - 0.05, def.center.y + dir.y * def.clusterR * radial * 0.78);
      const pz = def.center.z + dir.z * def.clusterR * radial;
      const sunlit = py > canopyCenter.y + 0.15 || (dir.y > 0.15 && rand() < 0.55);
      const useDeep = !sunlit && rand() < 0.66;
      const target = useDeep ? deepBuf : leafBuf;
      const bright = useDeep ? 0.86 + rand() * 0.16 : 0.94 + rand() * 0.16;
      const tint = useDeep
        ? [bright * 0.94, bright, bright * 0.94]
        : [bright * (1.02 + rand() * 0.07), bright * 1.02, bright * 0.9];
      const outward = normalize3({
        x: dir.x + (rand() - 0.5) * 0.7,
        y: (rand() - 0.32) * 0.7 - 0.1,
        z: dir.z + (rand() - 0.5) * 0.7,
      });
      const base = {
        x: px - outward.x * 0.08,
        y: py - outward.y * 0.08,
        z: pz - outward.z * 0.08,
      };
      const len = 0.3 + rand() * 0.16;
      const wid = len * (0.54 + rand() * 0.14);
      pushLeaf(target, base, outward, { x: 0, y: 1, z: 0 }, len, wid, tint, 0.15 + rand() * 0.2);
    }
  }
  // 冠层内部补少量深色叶，增加层次与遮挡
  for (let i = 0; i < 26; i++) {
    const ang = rand() * Math.PI * 2;
    const rad = R * (0.18 + rand() * 0.48);
    const px = canopyCenter.x + Math.cos(ang) * rad;
    const py = canopyCenter.y + (rand() - 0.5) * R * 0.72;
    const pz = canopyCenter.z + Math.sin(ang) * rad;
    const outward = normalize3({
      x: Math.cos(ang) * 0.7 + (rand() - 0.5) * 0.8,
      y: (rand() - 0.35) * 0.8,
      z: Math.sin(ang) * 0.7 + (rand() - 0.5) * 0.8,
    });
    const bright = 0.8 + rand() * 0.14;
    pushLeaf(
      deepBuf,
      { x: px, y: py, z: pz },
      outward,
      { x: 0, y: 1, z: 0 },
      0.24 + rand() * 0.15,
      0.13 + rand() * 0.05,
      [bright * 0.93, bright, bright * 0.92],
      0.2,
    );
  }
}

// 路肩草丛：只在路肩外侧、避开挡墙与道具的位置生长，用草叶遮住生硬接缝。
export function appendRoadsideGrass(model, surfaceYAt, sampleProfile, avoid, getBuf) {
  const lightBuf = getBuf('summerLeafGreen', { castShadow: false, receiveShadow: true });
  const deepBuf = getBuf('summerLeafDeep', { castShadow: false, receiveShadow: true });
  const rand = mulberry32(hashText(`roadside-grass:${model.route.length.toFixed(2)}`));
  const L = model.route.length;
  for (let m = 1.5; m < L - 1.2; m += 1.05) {
    const p = sampleProfile(m);
    if (!p) continue;
    const prev = sampleProfile(Math.max(0, m - 0.5));
    const next = sampleProfile(Math.min(L, m + 0.5));
    let tx = next.x - prev.x;
    let tz = next.z - prev.z;
    const tl = Math.hypot(tx, tz) || 1;
    tx /= tl;
    tz /= tl;
    const nx = tz;
    const nz = -tx;
    for (const side of [-1, 1]) {
      if (rand() < 0.22) continue;
      const off = 3.0 + rand() * 0.95;
      const count = 2 + Math.floor(rand() * 3);
      for (let k = 0; k < count; k++) {
        const along = (rand() - 0.5) * 0.7;
        const lat = off + (rand() - 0.5) * 0.28;
        const x = p.x + tx * along + nx * side * lat;
        const z = p.z + tz * along + nz * side * lat;
        if (avoid && avoid(x, z)) continue;
        const y = surfaceYAt(x, z);
        if (y == null) continue;
        const h = 0.16 + rand() * 0.22;
        const w = 0.035 + rand() * 0.035;
        const yaw = rand() * Math.PI * 2;
        const lean = (rand() - 0.5) * 0.26;
        const dx = Math.cos(yaw);
        const dz = Math.sin(yaw);
        const sx = -dz;
        const sz = dx;
        const buf = rand() < 0.55 ? lightBuf : deepBuf;
        const bright = 0.86 + rand() * 0.18;
        const cBase = [bright * 0.82, bright * 0.9, bright * 0.78];
        const cTip = [bright * 1.02, bright * 1.04, bright * 0.9];
        const base = { x, y: y - 0.02, z, c: cBase };
        const left = { x: x + sx * w - dx * lean * 0.2, y: y + h * 0.55, z: z + sz * w - dz * lean * 0.2, c: [bright * 0.9, bright * 0.96, bright * 0.84] };
        const right = { x: x - sx * w - dx * lean * 0.2, y: y + h * 0.55, z: z - sz * w - dz * lean * 0.2, c: [bright * 0.9, bright * 0.96, bright * 0.84] };
        const tip = { x: x + dx * lean * h, y: y + h, z: z + dz * lean * h, c: cTip };
        buf.tri(base, left, tip);
        buf.tri(base, tip, right);
      }
    }
  }
}
