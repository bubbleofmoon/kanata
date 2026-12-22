// C10 · 立体卫星影像估计地表并独立核验（当前仅自制立体对验证算法与停止路径）。
import { resolve } from 'node:path';
import { writeFile } from 'node:fs/promises';
import {
  LAB, EVIDENCE, sharp, ensureDir, writeJson, writeText, sha256Buffer, sha256File, round, r3, r4, pct,
  syntheticRecord, provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, nowIso,
  runBrowserOrBlocked, inspectOfflineHtml,
} from '../lib/common.mjs';

const OUT = resolve(LAB, 'dist/c10');
const RES = resolve(LAB, 'test-results/c10');
await ensureDir(OUT);
await ensureDir(RES);

// ---------- 自制立体对参数（非实测） ----------
const W = 160, HIMG = 160, F = 210, CAM_H = 80, BASELINE = 24;
const CAMS = { left: { id: 'left', x: -BASELINE / 2, y: 0, h: CAM_H }, right: { id: 'right', x: BASELINE / 2, y: 0, h: CAM_H } };
const PATCH = 24; // X,Y ∈ [-24,24] 米
const NOISE = (x, y, salt = 0) => {
  let h = (Math.round(x * 100) * 374761393 + Math.round(y * 100) * 668265263 + salt * 982451653) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const BUILDINGS = [
  { id: 'self-roof-a', rect: [-14, -12, -4, -2], height: 8.0, color: [180, 100, 80], cls: 'roof' },
  { id: 'self-roof-b', rect: [3, 2, 13, 10], height: 5.5, color: [90, 120, 160], cls: 'roof' },
];
const TREE = { id: 'self-canopy', cx: 10, cy: -12, r: 6, h: 6.0 };
const TEXTURELESS = { x0: -20, x1: -12, y0: 8, y1: 16 };
const CLOUDSHADOW = { x0: 6, x1: 18, y0: -20, y1: -10 };
const ROAD = { y0: -21, y1: -17 };
const GROUND_Z = (x, y) => 0.07 * x - 0.05 * y + 0.4 * Math.sin(x / 5) * Math.cos(y / 6);
const hash2 = (ix, iy, salt) => {
  let h = (Math.imul(ix, 374761393) + Math.imul(iy, 668265263) + Math.imul(salt, 982451653)) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const valueNoise = (x, y, cell, salt) => {
  const gx = x / cell, gy = y / cell;
  const ix = Math.floor(gx), iy = Math.floor(gy);
  const fx = gx - ix, fy = gy - iy;
  const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy, salt), b = hash2(ix + 1, iy, salt);
  const c = hash2(ix, iy + 1, salt), d = hash2(ix + 1, iy + 1, salt);
  return (a * (1 - sx) + b * sx) * (1 - sy) + (c * (1 - sx) + d * sx) * sy;
};
const SMOOTH_TEX = (x, y) =>
  0.15 * valueNoise(x, y, 1.0, 1) + 0.35 * valueNoise(x, y, 0.5, 2) + 0.5 * valueNoise(x, y, 0.25, 3);
function inRect(x, y, r) { return x >= r[0] && x < r[2] && y >= r[1] && y < r[3]; }
function surfaceClass(x, y) {
  for (const b of BUILDINGS) if (inRect(x, y, b.rect)) return 'roof';
  if (Math.hypot(x - TREE.cx, y - TREE.cy) <= TREE.r) return 'tree';
  return 'ground';
}
function surfaceZ(x, y) {
  let z = GROUND_Z(x, y);
  for (const b of BUILDINGS) if (inRect(x, y, b.rect)) z = GROUND_Z(x, y) + b.height;
  const d = Math.hypot(x - TREE.cx, y - TREE.cy);
  if (d <= TREE.r) z = Math.max(z, GROUND_Z(x, y) + TREE.h * Math.pow(1 - (d / TREE.r) ** 2, 0.7));
  return z;
}
function albedo(x, y) {
  if (x >= TEXTURELESS.x0 && x < TEXTURELESS.x1 && y >= TEXTURELESS.y0 && y < TEXTURELESS.y1) {
    return [150, 150, 150]; // 无纹理对照块
  }
  const n = SMOOTH_TEX(x, y) - 0.5;
  let c;
  if (Math.hypot(x - TREE.cx, y - TREE.cy) <= TREE.r) c = [60 + n * 72, 124 + n * 80, 64 + n * 64];
  else {
    const b = BUILDINGS.find((b) => inRect(x, y, b.rect));
    if (b) c = b.color.map((v) => v + n * 80);
    else if (y >= ROAD.y0 && y < ROAD.y1) c = [96 + n * 64, 98 + n * 64, 102 + n * 64];
    else c = [188 + n * 96, 176 + n * 90, 150 + n * 84];
  }
  if (x >= CLOUDSHADOW.x0 && x < CLOUDSHADOW.x1 && y >= CLOUDSHADOW.y0 && y < CLOUDSHADOW.y1) {
    c = c.map((v) => v * 0.55);
  }
  return c;
}

function renderView(cam) {
  const color = new Uint8Array(W * HIMG * 3);
  const depth = new Float32Array(W * HIMG).fill(-Infinity);
  const valid = new Uint8Array(W * HIMG);
  const flat = new Uint8Array(W * HIMG);
  const cx = W / 2, cy = HIMG / 2;
  const step = 0.2;
  for (let gy = -PATCH; gy <= PATCH + 1e-9; gy += step)
    for (let gx = -PATCH; gx <= PATCH + 1e-9; gx += step) {
      // 只在地面/屋顶/树冠表面采样，避免内部点
      const z = surfaceZ(gx, gy);
      const dz = CAM_H - z;
      if (dz <= 0.5) continue;
      const u = cx + (F * (gx - cam.x)) / dz;
      const v = cy + (F * (gy - cam.y)) / dz;
      const flatPatch = gx >= TEXTURELESS.x0 && gx < TEXTURELESS.x1 && gy >= TEXTURELESS.y0 && gy < TEXTURELESS.y1;
      const c = albedo(gx, gy).map((val) =>
        Math.max(0, Math.min(255, val + (flatPatch ? 0 : (NOISE(gx, gy, cam.id === 'left' ? 11 : 17) - 0.5) * 4)))
      );
      for (let oy = 0; oy <= 1; oy++)
        for (let ox = 0; ox <= 1; ox++) {
          const iu = Math.round(u + ox * 0.2), iv = Math.round(v + oy * 0.2);
          if (iu < 0 || iv < 0 || iu >= W || iv >= HIMG) continue;
          const idx = iv * W + iu;
          if (z > depth[idx]) {
            depth[idx] = z;
            valid[idx] = 1;
            flat[idx] = flatPatch ? 1 : 0;
            color[idx * 3] = c[0];
            color[idx * 3 + 1] = c[1];
            color[idx * 3 + 2] = c[2];
          }
        }
    }
  return { id: cam.id, width: W, height: HIMG, color, depth, valid, flat };
}
const left = renderView(CAMS.left);
const right = renderView(CAMS.right);
await writeFile(resolve(OUT, 'left-self-made.png'), await sharp(left.color, { raw: { width: W, height: HIMG, channels: 3 } }).png().toBuffer());
await writeFile(resolve(OUT, 'right-self-made.png'), await sharp(right.color, { raw: { width: W, height: HIMG, channels: 3 } }).png().toBuffer());

// ---------- 块匹配立体（自制样例验证，不是 ASP） ----------
const lum = (view) => {
  const l = new Float32Array(W * HIMG);
  for (let i = 0; i < W * HIMG; i++) l[i] = 0.299 * view.color[i * 3] + 0.587 * view.color[i * 3 + 1] + 0.114 * view.color[i * 3 + 2];
  return l;
};
const lumL = lum(left), lumR = lum(right);
const D_MIN = 56, D_MAX = 78, R = 2, WIN = (2 * R + 1) ** 2;
const NCC_MIN = 0.72, VAR_MIN = 100, LR_MAX = 1.0, MARGIN_MIN = 0.008;

function matchRow(y, x, dMin, dMax, sign) {
  // sign=+1：左图点 (x,y) 在右图匹配 (x-d,y)；sign=-1：右图点 (x,y) 在左图 (x+d,y)
  const imgA = sign > 0 ? lumL : lumR;
  const imgB = sign > 0 ? lumR : lumL;
  const maskA = sign > 0 ? left.valid : right.valid;
  const maskB = sign > 0 ? right.valid : left.valid;
  let bestCost = Infinity, second = Infinity, bestD = null, bestVarA = 0, bestNcc = 0;
  for (let d = dMin; d <= dMax; d++) {
    const xb = sign > 0 ? x - d : x + d;
    if (xb - R < 0 || xb + R >= W || y - R < 0 || y + R >= HIMG) continue;
    let sA = 0, sB = 0, sAA = 0, sBB = 0, sAB = 0, n = 0;
    let ok = true;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        const ia = (y + dy) * W + (x + dx);
        const ib = (y + dy) * W + (xb + dx);
        if (!maskA[ia] || !maskB[ib]) { ok = false; break; }
        const a = imgA[ia], b = imgB[ib];
        sA += a; sB += b; sAA += a * a; sBB += b * b; sAB += a * b; n++;
      }
    if (!ok || n < WIN) continue;
    const varA = sAA - (sA * sA) / n, varB = sBB - (sB * sB) / n;
    const cov = sAB - (sA * sB) / n;
    if (varA <= 1e-5 || varB <= 1e-5) {
      const cost = 1;
      if (cost < bestCost) { second = bestCost; bestCost = cost; bestD = d; bestVarA = varA; bestNcc = 0; }
      continue;
    }
    const ncc = cov / Math.sqrt(varA * varB);
    const cost = 1 - ncc;
    if (cost < bestCost) { second = bestCost; bestCost = cost; bestD = d; bestVarA = varA; bestNcc = ncc; }
    else if (cost < second) second = cost;
  }
  if (bestD == null) return null;
  // 抛物线亚像素
  const costAt = (d) => {
    const xb = sign > 0 ? x - d : x + d;
    if (xb - R < 0 || xb + R >= W || d < dMin || d > dMax) return 1;
    let sA = 0, sB = 0, sAA = 0, sBB = 0, sAB = 0, n = 0;
    for (let dy = -R; dy <= R; dy++)
      for (let dx = -R; dx <= R; dx++) {
        if (!maskA[(y + dy) * W + x + dx] || !maskB[(y + dy) * W + xb + dx]) return 1;
        const a = imgA[(y + dy) * W + x + dx], b = imgB[(y + dy) * W + xb + dx];
        sA += a; sB += b; sAA += a * a; sBB += b * b; sAB += a * b; n++;
      }
    const varA = sAA - (sA * sA) / n, varB = sBB - (sB * sB) / n;
    if (varA <= 1e-5 || varB <= 1e-5) return 1;
    return 1 - (sAB - (sA * sB) / n) / Math.sqrt(varA * varB);
  };
  const cm = costAt(bestD - 1), c0 = costAt(bestD), cp = costAt(bestD + 1);
  const denom = cm - 2 * c0 + cp;
  const sub = Math.abs(denom) > 1e-9 ? bestD + (0.5 * (cm - cp)) / denom : bestD;
  return { d: Math.max(dMin, Math.min(dMax, sub)), ncc: bestNcc, var: bestVarA, margin: second - bestCost };
}

const t0 = performance.now();
const dispL = new Float32Array(W * HIMG).fill(NaN);
const confL = new Float32Array(W * HIMG);
const varL = new Float32Array(W * HIMG);
const marginL = new Float32Array(W * HIMG);
for (let y = R; y < HIMG - R; y++)
  for (let x = R; x < W - R; x++) {
    if (!left.valid[y * W + x]) continue;
    const m = matchRow(y, x, D_MIN, D_MAX, +1);
    if (!m) continue;
    dispL[y * W + x] = m.d;
    confL[y * W + x] = m.ncc;
    varL[y * W + x] = m.var;
    marginL[y * W + x] = m.margin;
  }
const dispR = new Float32Array(W * HIMG).fill(NaN);
for (let y = R; y < HIMG - R; y++)
  for (let x = R; x < W - R; x++) {
    if (!right.valid[y * W + x]) continue;
    const m = matchRow(y, x, D_MIN, D_MAX, -1);
    if (!m) continue;
    dispR[y * W + x] = m.d;
  }
const matchMs = round(performance.now() - t0, 1);

// 分类结果：有效/低置信/左右不一致/空洞
const pointCloud = [];
let validPx = 0, lrRejected = 0, lowConf = 0, invalidLeft = 0, speckleRejected = 0;
let texTotalPx = 0, texCoreTotalPx = 0, texValidPx = 0, texCoreValidPx = 0;
const leftFlatCore = new Uint8Array(W * HIMG);
for (let y = 2; y < HIMG - 2; y++)
  for (let x = 2; x < W - 2; x++) {
    let allFlat = true;
    for (let dy = -2; dy <= 2 && allFlat; dy++)
      for (let dx = -2; dx <= 2; dx++)
        if (!left.flat[(y + dy) * W + x + dx]) { allFlat = false; break; }
    if (allFlat) leftFlatCore[y * W + x] = 1;
  }
// 5x5 中值一致性去斑点（保留连续低置信/空洞，不修补）
const dispFiltered = new Float32Array(W * HIMG).fill(NaN);
for (let y = 2; y < HIMG - 2; y++)
  for (let x = 2; x < W - 2; x++) {
    const idx = y * W + x;
    const d = dispL[idx];
    if (!Number.isFinite(d)) continue;
    const vals = [];
    for (let dy = -2; dy <= 2; dy++)
      for (let dx = -2; dx <= 2; dx++) {
        const v = dispL[(y + dy) * W + x + dx];
        if (Number.isFinite(v)) vals.push(v);
      }
    if (vals.length < 10) continue;
    vals.sort((a, b) => a - b);
    const med = vals[Math.floor(vals.length / 2)];
    if (Math.abs(d - med) <= 1.2) dispFiltered[idx] = d;
  }
const heightGrid = []; // 80x80 0.6m 预览
for (let y = 0; y < HIMG; y++)
  for (let x = 0; x < W; x++) {
    const idx = y * W + x;
    if (!left.valid[idx]) { invalidLeft++; continue; }
    if (left.flat[idx]) texTotalPx++;
    if (leftFlatCore[idx]) texCoreTotalPx++;
    const dRaw = dispL[idx];
    const d = dispFiltered[idx];
    if (Number.isFinite(dRaw) && !Number.isFinite(d)) { speckleRejected++; continue; }
    if (!Number.isFinite(d)) { lowConf++; continue; }
    const xr = Math.round(x - d);
    let consistent = false;
    if (xr >= 0 && xr < W && Number.isFinite(dispR[y * W + xr])) {
      consistent = Math.abs(d - dispR[y * W + xr]) <= LR_MAX;
    }
    if (!consistent) { lrRejected++; continue; }
    if (!(confL[idx] >= NCC_MIN) || !(varL[idx] >= VAR_MIN) || !(marginL[idx] >= MARGIN_MIN)) { lowConf++; continue; }
    const z = CAM_H - (F * BASELINE) / d;
    const xw = CAMS.left.x + ((CAM_H - z) * (x - W / 2)) / F;
    const yw = (CAM_H - z) * (y - HIMG / 2) / F;
    if (Math.abs(xw) > PATCH || Math.abs(yw) > PATCH) continue;
    validPx++;
    if (left.flat[idx]) texValidPx++;
    if (leftFlatCore[idx]) texCoreValidPx++;
    pointCloud.push({ x: xw, y: yw, z, d, ncc: confL[idx], margin: marginL[idx], truthClass: surfaceClass(xw, yw), truthZ: surfaceZ(xw, yw) });
  }
const totalPixels = W * HIMG;
const coverage = validPx / totalPixels;
if (process.env.C10_DEBUG) {
  const errs = pointCloud.map((p) => Math.abs(p.z - p.truthZ)).sort((a, b) => a - b);
  const q = (f) => errs[Math.min(errs.length - 1, Math.floor(errs.length * f))];
  console.log('DEBUG valid', validPx, 'err q50/q90/max', q(0.5), q(0.9), errs.at(-1));
  for (const cls of ['ground', 'roof', 'tree']) {
    const rows = pointCloud.filter((p) => p.truthClass === cls).map((p) => Math.abs(p.z - p.truthZ));
    if (!rows.length) continue;
    rows.sort((a, b) => a - b);
    console.log(cls, 'n', rows.length, 'q50', +rows[Math.floor(rows.length * 0.5)].toFixed(2), 'q90', +rows[Math.floor(rows.length * 0.9)].toFixed(2), 'max', +rows.at(-1).toFixed(2));
  }
  const worst = [...pointCloud].sort((a, b) => Math.abs(b.z - b.truthZ) - Math.abs(a.z - a.truthZ)).slice(0, 8);
  console.log('worst', worst.map((p) => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(2), truth: +p.truthZ.toFixed(2), d: +p.d.toFixed(2), expD: +((F * BASELINE) / (CAM_H - p.truthZ)).toFixed(2), cls: p.truthClass, ncc: +p.ncc.toFixed(2) })));
  const sampled = pointCloud.filter((_, i) => i % Math.max(1, Math.floor(pointCloud.length / 12)) === 0).slice(0, 12);
  console.log(sampled.map((p) => ({ x: +p.x.toFixed(1), y: +p.y.toFixed(1), z: +p.z.toFixed(2), truth: +p.truthZ.toFixed(2), d: +p.d.toFixed(2), cls: p.truthClass, ncc: +p.ncc.toFixed(2) })));
  const expectedD = (p) => (F * BASELINE) / (CAM_H - p.truthZ);
  console.log('expected d samples', sampled.map((p) => +expectedD(p).toFixed(2)));
}

// 栅格化到 1 米 DSM 用于与“既有”粗格网比较
const GRID_STEP = 1, GN = 49; // [-24,24] 1 米节点
const dsm = Array.from({ length: GN }, () => Array(GN).fill(null));
const dsmCount = Array.from({ length: GN }, () => Array(GN).fill(0));
for (const p of pointCloud) {
  const i = Math.round(p.x + PATCH), j = Math.round(p.y + PATCH);
  if (i < 0 || j < 0 || i >= GN || j >= GN) continue;
  if (dsm[j][i] == null) dsm[j][i] = [];
  dsm[j][i].push(p.z);
  dsmCount[j][i]++;
}
const dsmMedian = dsm.map((row) => row.map((vals) => (vals && vals.length >= 2 ? r3(vals.sort((a, b) => a - b)[Math.floor(vals.length / 2)]) : null)));

// 独立留出检查点：不是匹配用像素，按类别在每 3 米网格预先登记
const checkpoints = [];
for (let y = -21; y <= 21; y += 3)
  for (let x = -21; x <= 21; x += 3) {
    const cls = surfaceClass(x, y);
    if (Object.values(TEXTURELESS).length && x >= TEXTURELESS.x0 && x < TEXTURELESS.x1 && y >= TEXTURELESS.y0 && y < TEXTURELESS.y1) continue;
    checkpoints.push({ x, y, cls, truthZ: r3(surfaceZ(x, y)) });
  }
// 估算 DSM 双线性/最近采样 + 附近 3x3 有效点
function sampleDsm(x, y) {
  let vals = [];
  for (let dy = -1; dy <= 1; dy++)
    for (let dx = -1; dx <= 1; dx++) {
      const i = Math.round(x + PATCH) + dx, j = Math.round(y + PATCH) + dy;
      if (i >= 0 && j >= 0 && i < GN && j < GN && dsmMedian[j][i] != null) vals.push(dsmMedian[j][i]);
    }
  if (!vals.length) return null;
  return vals.reduce((s, v) => s + v, 0) / vals.length;
}
// 既有 2 米裸地格网（自制噪声 ±0.45 米）：只作算法对照，不代表真实激光资料
const existingGrid = [];
for (let j = 0; j < GN; j++) {
  existingGrid.push([]);
  for (let i = 0; i < GN; i++) {
    const x = i - PATCH, y = j - PATCH;
    existingGrid[j].push(r3(GROUND_Z(x, y) + 0.45 * Math.sin(i * 12.9898 + j * 78.233)));
  }
}
function sampleExisting(x, y) {
  const i = Math.round(x + PATCH), j = Math.round(y + PATCH);
  return existingGrid[Math.max(0, Math.min(GN - 1, j))][Math.max(0, Math.min(GN - 1, i))];
}
const byClass = {};
for (const cp of checkpoints) {
  const z = sampleDsm(cp.x, cp.y);
  const cls = cp.cls;
  if (!byClass[cls]) byClass[cls] = { count: 0, valid: 0, errors: [], existingErrors: [] };
  byClass[cls].count++;
  const g = GROUND_Z(cp.x, cp.y) + 0.45 * Math.sin(Math.round(cp.x + PATCH) * 12.9898 + Math.round(cp.y + PATCH) * 78.233);
  byClass[cls].existingErrors.push(Math.abs(sampleExisting(cp.x, cp.y) - cp.truthZ));
  if (z != null) {
    byClass[cls].valid++;
    byClass[cls].errors.push(Math.abs(z - cp.truthZ));
  }
}
const stats = (arr) => {
  if (!arr.length) return { n: 0, maeM: null, rmseM: null, p95M: null, maxM: null };
  const mae = arr.reduce((s, v) => s + v, 0) / arr.length;
  const rmse = Math.sqrt(arr.reduce((s, v) => s + v * v, 0) / arr.length);
  const sorted = [...arr].sort((a, b) => a - b);
  return { n: arr.length, maeM: r3(mae), rmseM: r3(rmse), p95M: r3(sorted[Math.floor(sorted.length * 0.95)]), maxM: r3(Math.max(...arr)) };
};
const classMetrics = Object.fromEntries(Object.entries(byClass).map(([cls, v]) => [cls, {
  checkpoints: v.count, valid: v.valid, coverage: r4(v.count ? v.valid / v.count : 0),
  stereo: stats(v.errors),
  existingBareEarthVsSameTruth: stats(v.existingErrors),
}]));

// 纹理不足、云影、高楼遮挡/低置信区域统计
const regionStats = {
  textureless: { ...TEXTURELESS, validPoints: pointCloud.filter((p) => p.x >= TEXTURELESS.x0 && p.x < TEXTURELESS.x1 && p.y >= TEXTURELESS.y0 && p.y < TEXTURELESS.y1).length },
  cloudShadow: { ...CLOUDSHADOW, validPoints: pointCloud.filter((p) => p.x >= CLOUDSHADOW.x0 && p.x < CLOUDSHADOW.x1 && p.y >= CLOUDSHADOW.y0 && p.y < CLOUDSHADOW.y1).length },
  buildingOcclusionEstimate: '左右一致性拒绝与空洞像素计入 lowConf/lrRejected；屋顶边缘与背向面可能缺值',
};
const texturelessArea = (TEXTURELESS.x1 - TEXTURELESS.x0) * (TEXTURELESS.y1 - TEXTURELESS.y0);
const texturelessExpected = (validPx / (4 * PATCH * PATCH)) * texturelessArea;
regionStats.textureless.expectedIfMatched = round(texturelessExpected, 1);
regionStats.textureless.suppressionRatio = round(regionStats.textureless.validPoints / Math.max(1, texturelessExpected), 4);
const tlCore = { x0: TEXTURELESS.x0 + 0.6, x1: TEXTURELESS.x1 - 0.6, y0: TEXTURELESS.y0 + 0.6, y1: TEXTURELESS.y1 - 0.6 };
const coreValid = pointCloud.filter((p) => p.x >= tlCore.x0 && p.x < tlCore.x1 && p.y >= tlCore.y0 && p.y < tlCore.y1).length;
const coreArea = (tlCore.x1 - tlCore.x0) * (tlCore.y1 - tlCore.y0);
const coreExpected = (validPx / (4 * PATCH * PATCH)) * coreArea;
regionStats.textureless.core = {
  ...tlCore,
  validPoints: coreValid,
  expectedIfMatched: round(coreExpected, 1),
  suppressionRatio: round(coreValid / Math.max(1, coreExpected), 4),
  note: '0.6 米内缩用于避开与有纹理邻域重叠的 5x5 匹配窗口边界。',
};
regionStats.textureless.pixelBased = {
  totalValidLeftPixels: texTotalPx,
  matchedValidPixels: texValidPx,
  retainedRatio: round(texValidPx / Math.max(1, texTotalPx), 4),
  coreTotalValidLeftPixels: texCoreTotalPx,
  coreMatchedValidPixels: texCoreValidPx,
  coreRetainedRatio: round(texCoreValidPx / Math.max(1, texCoreTotalPx), 4),
  note: '按左图像素来源统计：core 为 5x5 窗口完全落在无纹理块内的像素；边界窗口与邻域有纹理重叠。',
};
const matching = {
  algorithm: '自制 5x5 ZNCC 块匹配 + 抛物线亚像素 + 左右一致性检查（非 NASA Ames Stereo Pipeline；未安装 ASP）',
  milliseconds: matchMs,
  searchRangePx: [D_MIN, D_MAX],
  nccMin: NCC_MIN,
  varianceMin: VAR_MIN,
  uniquenessMarginMin: MARGIN_MIN,
  lrMaxPx: LR_MAX,
  totalPixels, validPx, coverage: r4(coverage),
  coverageOfValidLeftPixels: r4(validPx / Math.max(1, totalPixels - invalidLeft)),
  lowConfidencePixels: lowConf,
  lrRejectedPixels: lrRejected,
  speckleRejectedPixels: speckleRejected,
  invalidLeftPixels: invalidLeft,
  meanNccValid: pointCloud.length ? r3(pointCloud.reduce((s, p) => s + p.ncc, 0) / pointCloud.length) : null,
};

// 停止/报错路径：真实启动条件缺失或立体参数不足时不运行匹配
function evaluateStartup(input) {
  const missing = [];
  if (!input.leftImage) missing.push('左侧授权影像');
  if (!input.rightImage) missing.push('右侧授权影像');
  if (!input.overlap || input.overlap <= 0) missing.push('有效重叠区');
  if (!input.cameraModel || !input.cameraModel.type || !input.cameraModel.params) missing.push('相机参数/RPC');
  if (!input.independentCheckpoints || input.independentCheckpoints < 1) missing.push('独立高程检查资料');
  if (!input.license || !input.processingAllowed) missing.push('许可与离线加工条件');
  return missing.length
    ? { status: 'STOP_资料评估', run: false, missing, message: '仅有单幅图/缺相机模型/缺独立核验依据或授权不清时停在资料评估。' }
    : { status: 'READY', run: true, missing: [] };
}
const startupReal = evaluateStartup({});
const startupMissingCamera = evaluateStartup({ leftImage: 'self', rightImage: 'self', overlap: 0.6, cameraModel: null, independentCheckpoints: 3, license: 'CC', processingAllowed: true });
const startupMissingHoldout = evaluateStartup({ leftImage: 'self', rightImage: 'self', overlap: 0.6, cameraModel: { type: 'pinhole' }, independentCheckpoints: 0, license: 'CC', processingAllowed: true });
const startupSelf = evaluateStartup({ leftImage: 'left-self-made', rightImage: 'right-self-made', overlap: 0.6, cameraModel: { type: 'pinhole', params: CAMS }, independentCheckpoints: 49, license: 'self-made', processingAllowed: true });

// 数据不可当作裸地：明确分层输出，保留低置信/空洞
const layer = {
  schema: 'kanata.geodata.stereo-surface/1',
  ticket: 'C10',
  factClass: 'synthetic-self-made',
  disclaimer: '自制立体像对结果，非真实卫星影像，不可当作裸地地形。',
  notBareEarth: true,
  camera: CAMS,
  grid: { stepM: GRID_STEP, originM: [-PATCH, -PATCH], size: [GN, GN], values: dsmMedian },
  classes: { ground: '含坡度地面', roof: '屋顶候选（离地高度不等于裸地）', tree: '树冠候选', lowConfidence: '低置信/空洞' },
  confidence: { meanNcc: matching.meanNccValid, nccMin: NCC_MIN, coverage: matching.coverage },
};
await writeJson(resolve(OUT, 'stereo-layer.json'), layer);
await writeJson(resolve(OUT, 'startup-checks.json'), { startupReal, startupMissingCamera, startupMissingHoldout, startupSelf });

// 离线预览数据（降采样 2 米网格）
const previewStep = 2;
const preview = { step: previewStep, origin: -PATCH, values: [], existing: [] };
for (let j = 0; j < GN; j += previewStep) {
  const row = [], erow = [];
  for (let i = 0; i < GN; i += previewStep) {
    row.push(dsmMedian[j][i]);
    erow.push(existingGrid[j][i]);
  }
  preview.values.push(row);
  preview.existing.push(erow);
}
const viewerData = {
  factClass: 'synthetic-self-made',
  disclaimer: '自制立体像对，非实测；表面结果不是裸地',
  preview,
  camera: CAMS,
  patch: PATCH,
  stats: { coverage: matching.coverage, classMetrics, lowConfidencePixels: lowConf, lrRejectedPixels: lrRejected, matchMs },
  points: pointCloud.filter((_, i) => i % 7 === 0).map((p) => [r3(p.x, 1), r3(p.z, 2), r3(p.y, 1), p.truthClass]),
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(viewerData) + ';\n');
const built = await buildOfflineHtml({
  entry: resolve(LAB, 'c10/viewer.js'),
  template: resolve(LAB, 'c10/template.html'),
  outFile: resolve(OUT, 'C10-stereo.html'),
});
const staticCheck = await inspectOfflineHtml(built.path, ['C10', '自制']);
const browserReport = await runBrowserOrBlocked('C10 离线表面层开关核对', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, built.path, { width: 1000, height: 700 });
  await page.waitForFunction(() => window.c10 && window.c10.ready, null, { timeout: 20000 });
  const initial = await page.evaluate(() => window.c10.state());
  await page.click('#toggle-stereo');
  await page.waitForTimeout(120);
  const enabled = await page.evaluate(() => window.c10.state());
  await page.click('#toggle-stereo');
  await page.waitForTimeout(120);
  const disabled = await page.evaluate(() => window.c10.state());
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0 && initial.stereoVisible === false && enabled.stereoVisible && !disabled.stereoVisible,
    errors, network, initial, enabled, disabled,
    checks: {
      noNetwork: network.length === 0, noErrors: errors.length === 0,
      initialHidden: initial.stereoVisible === false,
      toggled: enabled.stereoVisible === true,
      restored: disabled.stereoVisible === false && initial.camera.length === 16 &&
        initial.camera.every((x, i) => Math.abs(disabled.camera[i] - x) < 1e-6),
      baseRestored: disabled.baseVisible === true,
    },
  };
});
const browserCheckValue = browserReport.available ? Object.values(browserReport.checks.checks).every(Boolean) : 'blocked-by-sandbox';

const checks = {
  syntheticSurfaceMatchingRun: validPx > 1000 && matching.coverageOfValidLeftPixels > 0.3,
  lrConsistencyAndConfidenceActive: lrRejected > 0 && lowConf > 0,
  texturelessSuppressed: texCoreTotalPx > 20 && texCoreValidPx / texCoreTotalPx < 0.05,
  groundCheckpointsValid: (classMetrics.ground?.valid || 0) > 0,
  roofCheckpointsValid: (classMetrics.roof?.valid || 0) > 0,
  treeCheckpointsValid: (classMetrics.tree?.valid || 0) > 0,
  notTreatedAsBareEarth: layer.notBareEarth === true,
  startupRealBlocked: startupReal.status === 'STOP_资料评估' && startupReal.run === false && startupReal.missing.length >= 4,
  startupMissingCameraBlocked: startupMissingCamera.run === false && startupMissingCamera.missing.includes('相机参数/RPC'),
  startupMissingHoldoutBlocked: startupMissingHoldout.run === false && startupMissingHoldout.missing.includes('独立高程检查资料'),
  startupSelfReady: startupSelf.run === true,
  offlineHtmlStaticPass: Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean) && staticCheck.checks.expectedStrings,
  browserChecksPass: browserCheckValue,
};
const summary = {
  ticket: 'C10',
  generatedAt: nowIso(),
  factClass: 'synthetic-self-made',
  disclaimer: '自制立体像对与自制相机/检查点；非真实立体卫星、非实测。未安装/未运行 NASA Ames Stereo Pipeline。',
  startup: {
    realInputPresent: false,
    missing: startupReal.missing,
    decision: startupReal,
    syntheticFallback: '固定种子渲染左右视图（含坡度、屋顶、树冠、无纹理块、云影、遮挡空洞）验证匹配/置信/空洞/报错路径',
  },
  data: {
    left: syntheticRecord('c10-left', '自制左视影像 160x160', '像素；相机高度 80 米、基线 24 米、焦距 210 像素', { sha256: await sha256File(resolve(OUT, 'left-self-made.png')) }),
    right: syntheticRecord('c10-right', '自制右视影像 160x160', '同上', { sha256: await sha256File(resolve(OUT, 'right-self-made.png')) }),
    camera: CAMS,
    truthUsedFor: '只用于生成与独立留出点评价，不参与匹配',
  },
  matching,
  independentCheckpoints: { classMetrics, regionStats, note: '自制 1 米网格 DSM 与自制“既有”2 米裸地格网对照；真值检查点按类别统计，屋顶/树冠不是裸地。' },
  cost: {
    matchingMs: matchMs, manualRepairMinutes: null, manualRepairStatus: '未做人工修补，耗时为 null',
    aspRun: false, aspirationalCostNote: '未试 ASP；若要在真实数据上扩大区域，须另计参数准备、孔洞修补和人工核查。',
  },
  stopDecision: {
    triggered: true,
    reason: '真实启动条件（授权立体影像对、重叠、相机/RPC、独立高程检查）缺失；现有研究指出道口 100 米内已有 0.5 米激光/地面格网和 0.25 米正射，立体卫星若不能补足缺口或精度不优，不应扩大区域。',
    realInputDecision: 'STOP 资料评估；自制试验只证明算法/报错路径。',
    nextMinimum: ['若获得授权立体像对，记录时相、重叠、相机/RPC 与坐标基准', '预留不参与配准的独立高程点，按地面/树冠/屋顶分类报告', '与已有 0.5 米激光/格网比较覆盖、空洞和误差后再决定是否送入建模'],
  },
  checks,
  artifacts: {
    html: rel(built.path), htmlBytes: built.bytes,
    leftPng: rel(resolve(OUT, 'left-self-made.png')), rightPng: rel(resolve(OUT, 'right-self-made.png')),
    layerJson: rel(resolve(OUT, 'stereo-layer.json')), startupChecks: rel(resolve(OUT, 'startup-checks.json')),
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  provenance: provenance({
    inputs: [
      syntheticRecord('c10-stereo-pair', '自制左右视影像、相机与真值', '像素/米', { camera: CAMS, baselineM: BASELINE }),
      syntheticRecord('c10-existing-grid', '自制带噪 2 米裸地格网（对照用）', '米'),
    ],
    tools: toolVersions(), licenses: licenses(),
  }),
};
if (!Object.values(checks).every((v) => v === true || v === 'blocked-by-sandbox')) {
  console.error(JSON.stringify({ checks, matching, classMetrics, regionStats }, null, 2));
  throw new Error('C10 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C10.json'), summary);
console.log('C10 OK', JSON.stringify({
  coverage: matching.coverage, lowConfidencePixels: lowConf, lrRejectedPixels: lrRejected,
  ground: classMetrics.ground?.stereo, roof: classMetrics.roof?.stereo, tree: classMetrics.tree?.stereo,
  startupReal: startupReal.status, browser: browserCheckValue, html: rel(built.path),
}));
