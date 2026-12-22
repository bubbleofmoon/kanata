// C09 · 正射影像 + 裸地格网 + 可选 DSM 最小试验。
// 所有像素/格网/检查点均由固定种子生成，明确标注为自制样例；不冒充日坂实测。
import { resolve } from 'node:path';
import { readFile, writeFile } from 'node:fs/promises';
import {
  LAB, EVIDENCE, sharp, ensureDir, writeJson, writeText, sha256Buffer, sha256File, round, r3, r4, pct,
  syntheticRecord, provenance, toolVersions, licenses, buildOfflineHtml, openOfflinePage, rel, fileSize, nowIso,
  runBrowserOrBlocked, inspectOfflineHtml } from '../lib/common.mjs';

const OUT = resolve(LAB, 'dist/c09');
const RES = resolve(LAB, 'test-results/c09');
await ensureDir(OUT);
await ensureDir(RES);

// ---------- 自制样例参数（非实测） ----------
const EXTENT = 96; // 米
const SCALE = 0.25; // 米/像素
const W = EXTENT / SCALE; // 384
const RING = { x0: 56, z0: 56, shiftPx: 2 }; // 局部错位区，用于保留错位区域
const GROUND = (x, z) => 10 + 0.04 * x + 0.05 * z + 0.6 * Math.sin(x / 12) * Math.cos(z / 15);
const BUILDINGS = [
  { id: 'self-b1', name: '自制楼 B1', rect: [14, 16, 30, 32], height: 6.0, roof: [176, 96, 72], roofClass: 'roof-red', baseModel: true },
  { id: 'self-b2', name: '自制楼 B2', rect: [62, 18, 78, 34], height: 9.0, roof: [76, 116, 156], roofClass: 'roof-blue', baseModel: false },
  { id: 'self-b3', name: '自制楼 B3（错位区）', rect: [60, 62, 76, 78], height: 7.5, roof: [155, 153, 146], roofClass: 'roof-light', baseModel: true },
];
const TREES = [
  { id: 'self-t1', cx: 50, cz: 35, r: 6, h: 4.2 },
  { id: 'self-t2', cx: 85, cz: 72, r: 5.5, h: 5.1 },
];
const OVERLAY = { x0: 36, z0: 22, x1: 54, z1: 28, text: 'SELF-MADE SAMPLE' };
const ROAD_H = { z0: 44, z1: 50, x0: 0, x1: 96 };
const ROAD_V = { x0: 42, x1: 48, z0: 0, z1: 44 };
const NODATA = { x0: 66, x1: 70, z0: 54, z1: 58 };

const noise = (u, v) => {
  let h = (u * 374761393 + v * 668265263) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const inRect = (x, z, [x0, z0, x1, z1]) => x >= x0 && x < x1 && z >= z0 && z < z1;
function roofAt(x, z) {
  for (const b of BUILDINGS) if (inRect(x, z, b.rect)) return b;
  return null;
}
function treeAt(x, z) {
  for (const t of TREES) {
    const d = Math.hypot(x - t.cx, z - t.cz);
    if (d <= t.r) return { ...t, d };
  }
  return null;
}
function dsmAt(x, z) {
  if (x >= NODATA.x0 && x < NODATA.x1 && z >= NODATA.z0 && z < NODATA.z1) return null;
  let h = GROUND(x, z);
  const b = roofAt(x, z);
  if (b) h = Math.max(h, GROUND(x, z) + b.height);
  const t = treeAt(x, z);
  if (t) h = Math.max(h, GROUND(x, z) + t.h * Math.pow(Math.max(0, 1 - (t.d / t.r) ** 2), 0.7));
  return h;
}

// ---------- 生成自制正射栅格（含错位区与文字遮挡） ----------
async function makeOrtho() {
  const buf = Buffer.alloc(W * W * 3);
  for (let v = 0; v < W; v++) {
    for (let u = 0; u < W; u++) {
      const shift = u >= RING.x0 / SCALE && v >= RING.z0 / SCALE ? RING.shiftPx : 0;
      const x = (u - shift) * SCALE;
      const z = v * SCALE;
      const n = noise(u, v);
      let c;
      if (x >= OVERLAY.x0 && x < OVERLAY.x1 && z >= OVERLAY.z0 && z < OVERLAY.z1) {
        // 文字遮挡块：白底黑字，分类器不把它当作屋顶或树冠。
        const row = Math.floor((z - OVERLAY.z0) / 0.55);
        const col = Math.floor((x - OVERLAY.x0) / 0.42);
        const glyph = ((row * 7 + col * 11) % 5 < 2) && row % 2 === 1 && (x - OVERLAY.x0) % 3.2 > 0.5;
        c = glyph ? [28, 28, 28] : [245, 245, 245];
      } else {
        const t = treeAt(x, z);
        const b = roofAt(x, z);
        if (t) {
          c = [58 + (n - 0.5) * 22, 122 + (n - 0.5) * 24, 66 + (n - 0.5) * 18];
        } else if (b) {
          c = b.roof.map((v0) => v0 + (n - 0.5) * 14);
        } else if (
          inRect(x, z, [ROAD_H.x0, ROAD_H.z0, ROAD_H.x1, ROAD_H.z1]) ||
          inRect(x, z, [ROAD_V.x0, ROAD_V.z0, ROAD_V.x1, ROAD_V.z1])
        ) {
          const edge =
            Math.abs(z - ROAD_H.z0) < 0.18 || Math.abs(z - ROAD_H.z1) < 0.18 ||
            Math.abs(x - ROAD_V.x0) < 0.18 || Math.abs(x - ROAD_V.x1) < 0.18;
          const dash = z < 44 && Math.abs(x - 45) < 0.14 && (z % 5) < 2.2;
          c = edge || dash ? [205, 205, 195] : [78 + (n - 0.5) * 14, 80 + (n - 0.5) * 14, 84 + (n - 0.5) * 14];
        } else {
          c = [188 + (n - 0.5) * 18, 176 + (n - 0.5) * 16, 150 + (n - 0.5) * 14];
        }
      }
      const i = (v * W + u) * 3;
      buf[i] = Math.max(0, Math.min(255, c[0]));
      buf[i + 1] = Math.max(0, Math.min(255, c[1]));
      buf[i + 2] = Math.max(0, Math.min(255, c[2]));
    }
  }
  return sharp(buf, { raw: { width: W, height: W, channels: 3 } }).png().toBuffer();
}

// ---------- 分类与仿射配准 ----------
const PROTOS = [
  ['ground', [188, 176, 150], 32],
  ['road', [78, 80, 84], 34],
  ['tree', [58, 122, 66], 46],
  ['roof-red', [176, 96, 72], 42],
  ['roof-blue', [76, 116, 156], 42],
  ['roof-light', [155, 153, 146], 30],
  ['overlay', [245, 245, 245], 28],
  ['overlay-ink', [28, 28, 28], 28],
];
function classify(rgb) {
  let best = 'unknown',
    bestD = Infinity;
  for (const [name, p, lim] of PROTOS) {
    const d = Math.hypot(rgb[0] - p[0], rgb[1] - p[1], rgb[2] - p[2]);
    if (d < bestD) {
      bestD = d;
      best = d <= lim ? name : 'unknown';
    }
  }
  return best;
}

function solve3(A, b) {
  const M = A.map((row, i) => [...row, b[i]]);
  for (let c = 0; c < 3; c++) {
    let p = c;
    for (let r = c + 1; r < 3; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-12) throw new Error('控制点共线或不足，无法求仿射');
    [M[c], M[p]] = [M[p], M[c]];
    const d = M[c][c];
    for (let k = c; k < 4; k++) M[c][k] /= d;
    for (let r = 0; r < 3; r++) {
      if (r === c) continue;
      const f = M[r][c];
      for (let k = c; k < 4; k++) M[r][k] -= f * M[c][k];
    }
  }
  return M.map((r) => r[3]);
}
function fitAffine(gcps) {
  if (gcps.length < 3) throw new Error('至少需要 3 个不共线控制点');
  const normal = [
    [0, 0, 0],
    [0, 0, 0],
    [0, 0, 0],
  ];
  const bx = [0, 0, 0],
    bz = [0, 0, 0];
  for (const g of gcps) {
    const row = [g.u, g.v, 1];
    for (let i = 0; i < 3; i++) {
      for (let j = 0; j < 3; j++) normal[i][j] += row[i] * row[j];
      bx[i] += row[i] * g.x;
      bz[i] += row[i] * g.z;
    }
  }
  const ax = solve3(normal, bx);
  const az = solve3(normal, bz);
  return (u, v) => [ax[0] * u + ax[1] * v + ax[2], az[0] * u + az[1] * v + az[2]];
}
function invertAffine(aff) {
  // 由三对对应点反解 [u,v] = A^-1 ([x,z] - t)
  const [x0, z0] = aff(0, 0),
    [x1, z1] = aff(1, 0),
    [x2, z2] = aff(0, 1);
  const a = x1 - x0, b = x2 - x0, c = z1 - z0, d = z2 - z0;
  const det = a * d - b * c;
  if (Math.abs(det) < 1e-12) throw new Error('仿射退化');
  return (x, z) => {
    const dx = x - x0, dz = z - z0;
    return [(d * dx - b * dz) / det, (-c * dx + a * dz) / det];
  };
}
function bilinear(grid, n, step, x, z) {
  const u = Math.max(0, Math.min(n - 1.001, x / step));
  const v = Math.max(0, Math.min(n - 1.001, z / step));
  const i = Math.floor(u), j = Math.floor(v);
  const fx = u - i, fz = v - j;
  const vals = [
    [grid[j][i], (1 - fx) * (1 - fz)],
    [grid[j][i + 1], fx * (1 - fz)],
    [grid[j + 1][i], (1 - fx) * fz],
    [grid[j + 1][i + 1], fx * fz],
  ];
  let s = 0, w = 0;
  for (const [val, wt] of vals) {
    if (val == null) continue;
    s += val * wt;
    w += wt;
  }
  return w > 0.2 ? s / w : null;
}

async function run({ useDsm }) {
  const orthoBuf = await makeOrtho();
  const orthoSha = await sha256Buffer(orthoBuf);
  // 格网 1 米，节点 0..96；缺值保留 null。
  const N = EXTENT + 1;
  const groundGrid = [], dsmGrid = [];
  let dsmMissing = 0;
  for (let j = 0; j < N; j++) {
    groundGrid.push([]);
    dsmGrid.push([]);
    for (let i = 0; i < N; i++) {
      const x = i, z = j;
      groundGrid[j].push(r3(GROUND(x, z)));
      const d = dsmAt(x, z);
      if (d == null) dsmMissing++;
      dsmGrid[j].push(d == null ? null : r3(d));
    }
  }
  // 事先登记的控制点与独立检查点（自制像素坐标带小噪声；局部错位区带 2 像素偏移）。
  const gcps = [
    { id: 'gcp1', u: 14 / SCALE + 0.32, v: 16 / SCALE - 0.21, x: 14.03, z: 15.97, note: 'B1 西北角' },
    { id: 'gcp2', u: 42 / SCALE - 0.25, v: 44 / SCALE + 0.35, x: 41.96, z: 44.05, note: '支路与横路交角' },
    { id: 'gcp3', u: 78 / SCALE + 0.18, v: 34 / SCALE - 0.28, x: 78.04, z: 33.95, note: 'B2 东南角' },
  ];
  const held = [
    ['b1-ne', 30, 16], ['b1-se', 30, 32], ['b2-nw', 62, 18], ['b2-sw', 62, 34],
    ['branch-edge', 42, 30], ['branch-west', 42, 12], ['b3-nw', 60, 62], ['b3-se', 76, 78],
    ['b3-ne', 76, 62], ['road-end', 90, 50],
  ].map(([id, x, z]) => {
    const warp = x >= RING.x0 && z >= RING.z0 ? RING.shiftPx : 0;
    const n = noise(Math.round(x * 13), Math.round(z * 17)) - 0.5;
    return {
      id, x, z,
      u: x / SCALE + warp + n * 0.35,
      v: z / SCALE + (noise(Math.round(z * 19), Math.round(x * 11)) - 0.5) * 0.35,
      region: x >= RING.x0 && z >= RING.z0 ? 'misaligned-region' : 'global',
    };
  });
  const nominal = { x0: -1.35, z0: 0.9, scale: 0.25, crs: '自制局部米制（X 东，Z 南）', verticalDatum: '自制局部高程基准（非实测）' };
  const aff = fitAffine(gcps);
  const inv = invertAffine(aff);
  // 读取原始像素做分类
  const { data: raw, info } = await sharp(orthoBuf).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  const pixel = (u, v) => {
    const iu = Math.max(0, Math.min(info.width - 1, Math.round(u)));
    const iv = Math.max(0, Math.min(info.height - 1, Math.round(v)));
    const i = (iv * info.width + iu) * info.channels;
    return [raw[i], raw[i + 1], raw[i + 2]];
  };
  const classOfPixel = (u, v) => classify(pixel(u, v));
  const classAtWorld = (x, z) => {
    const [u, v] = inv(x, z);
    if (u < 0 || v < 0 || u >= W || v >= W) return 'outside';
    return classOfPixel(u, v);
  };

  // 留出点误差
  const heldResults = held.map((p) => {
    const [rx, rz] = aff(p.u, p.v);
    const ex = rx - p.x, ez = rz - p.z;
    return { ...p, registered: [r4(rx), r4(rz)], errorM: r4(Math.hypot(ex, ez)), dx: r4(ex), dz: r4(ez) };
  });
  const worst = heldResults.reduce((a, b) => (b.errorM > a.errorM ? b : a));
  const rmse = Math.sqrt(heldResults.reduce((s, p) => s + p.errorM ** 2, 0) / heldResults.length);
  const regionStats = Object.fromEntries(
    ['global', 'misaligned-region'].map((region) => {
      const rows = heldResults.filter((p) => p.region === region);
      return [region, {
        count: rows.length,
        rmseM: r4(Math.sqrt(rows.reduce((s, p) => s + p.errorM ** 2, 0) / rows.length)),
        maxM: r4(Math.max(...rows.map((p) => p.errorM))),
      }];
    })
  );

  // 在 0.5 米候选格网上分类，找屋顶连通块并求 DSM-裸地高度。
  const CSTEP = 0.5, CN = EXTENT / CSTEP; // 192
  const classes = new Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const x = (i + 0.5) * CSTEP, z = (j + 0.5) * CSTEP;
      classes[j * CN + i] = classAtWorld(x, z);
    }
  const comps = [];
  const seen = new Uint8Array(CN * CN);
  for (let j = 0; j < CN; j++)
    for (let i = 0; i < CN; i++) {
      const idx = j * CN + i;
      const cls = classes[idx];
      if (seen[idx] || !cls.startsWith('roof-')) continue;
      const q = [[i, j]];
      seen[idx] = 1;
      let n = 0, minI = i, maxI = i, minJ = j, maxJ = j;
      const heights = [];
      let missing = 0;
      while (q.length) {
        const [ci, cj] = q.pop();
        n++;
        minI = Math.min(minI, ci); maxI = Math.max(maxI, ci);
        minJ = Math.min(minJ, cj); maxJ = Math.max(maxJ, cj);
        if (useDsm) {
          const x = (ci + 0.5) * CSTEP, z = (cj + 0.5) * CSTEP;
          const g = bilinear(groundGrid, N, 1, x, z);
          const d = bilinear(dsmGrid, N, 1, x, z);
          if (g == null || d == null) missing++;
          else heights.push(d - g);
        }
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const ni = ci + di, nj = cj + dj;
          if (ni < 0 || nj < 0 || ni >= CN || nj >= CN) continue;
          const k = nj * CN + ni;
          if (!seen[k] && classes[k] === cls) {
            seen[k] = 1;
            q.push([ni, nj]);
          }
        }
      }
      if (n < 12) continue;
      heights.sort((a, b) => a - b);
      const median = heights.length ? heights[Math.floor(heights.length / 2)] : null;
      const bbox = [(minI * CSTEP), (minJ * CSTEP), ((maxI + 1) * CSTEP), ((maxJ + 1) * CSTEP)];
      const ref = BUILDINGS.find((b) => b.roofClass === cls);
      // 与参考矩形的 IoU 与边界偏差
      let inter = 0, uni = 0;
      const refArea = ref ? (ref.rect[2] - ref.rect[0]) * (ref.rect[3] - ref.rect[1]) : 0;
      if (ref) {
        const ix0 = Math.max(bbox[0], ref.rect[0]), iz0 = Math.max(bbox[1], ref.rect[1]);
        const ix1 = Math.min(bbox[2], ref.rect[2]), iz1 = Math.min(bbox[3], ref.rect[3]);
        inter = Math.max(0, ix1 - ix0) * Math.max(0, iz1 - iz0);
        const candArea = (bbox[2] - bbox[0]) * (bbox[3] - bbox[1]);
        uni = refArea + candArea - inter;
      }
      comps.push({
        id: ref?.id || null,
        roofClass: cls,
        bbox,
        cells: n,
        areaM2: r3(n * CSTEP * CSTEP),
        heightAboveGround: useDsm && median != null ? r3(median) : null,
        heightSource: useDsm ? 'DSM-minus-bare-earth' : 'unknown-no-dsm',
        heightSamples: heights.length,
        heightMissingSamples: missing,
        referenceHeight: ref ? ref.height : null,
        heightErrorM: useDsm && median != null && ref ? r4(median - ref.height) : null,
        referenceFootprint: ref ? ref.rect : null,
        footprintIoU: ref ? r4(inter / uni) : null,
        boundaryShiftM: ref ? r4(Math.max(Math.abs(bbox[0] - ref.rect[0]), Math.abs(bbox[2] - ref.rect[2]), Math.abs(bbox[1] - ref.rect[1]), Math.abs(bbox[3] - ref.rect[3]))) : null,
      });
    }
  comps.sort((a, b) => a.bbox[0] - b.bbox[0]);

  // 树冠/遮挡/缺值统计与排除理由
  let treeCells = 0, overlayCells = 0, nodataGround = 0;
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) if (dsmGrid[j][i] == null) nodataGround++;
  for (const c of classes) {
    if (c === 'tree') treeCells++;
    if (c === 'overlay' || c === 'overlay-ink') overlayCells++;
  }
  const excluded = [
    { reason: 'tree-canopy', cells: treeCells, action: '排除离地高度候选，不并入楼体' },
    { reason: 'overlay-text-occlusion', cells: overlayCells, action: '保留为无值/未知，不猜测被遮挡边界' },
    { reason: 'dsm-nodata', cells: nodataGround, action: '保留空洞，不补造高度' },
  ];
  // 与基础模型去重：保留相同 ID/空间重叠的既有楼体，只新增 B2。
  const baseBuildings = BUILDINGS.filter((b) => b.baseModel).map((b) => ({
    id: b.id, name: b.name, rect: b.rect, height: b.height, source: 'self-made base model (并非实测)',
  }));
  const candidateBuildings = comps.map((c) => {
    const existing = baseBuildings.find((b) => b.id === c.id);
    const overlap = existing ? c.footprintIoU : 0;
    return {
      id: c.id || `ortho-candidate-${c.roofClass}`,
      roofClass: c.roofClass,
      bbox: c.bbox,
      heightAboveGround: c.heightAboveGround,
      heightSource: c.heightSource,
      referenceHeight: c.referenceHeight,
      heightErrorM: c.heightErrorM,
      footprintIoU: c.footprintIoU,
      boundaryShiftM: c.boundaryShiftM,
      action: existing ? `matched-existing overlap=${overlap}` : 'new-add',
      rejectReason: existing && c.boundaryShiftM > 0.25 ? 'misaligned-region; 保留原楼体，不叠加外壳' : null,
    };
  });
  // 没有同基准 DSM 时只交平面配准，不输出带高度补件层。
  const layerAdds = useDsm ? candidateBuildings.filter((b) => b.action === 'new-add' && !b.rejectReason) : [];
  const exportedLayer = {
    schema: 'kanata.geodata.ortho-layer/1',
    ticket: 'C09',
    factClass: 'synthetic-self-made',
    note: '自制样例导出的可撤销正射补件层，非实测',
    baseBuildings: baseBuildings.map((b) => b.id),
    addedBuildings: layerAdds.map((b) => ({
      id: b.id,
      source: 'self-made-ortho+dsm',
      footprint: [[b.bbox[0], b.bbox[1]], [b.bbox[2], b.bbox[1]], [b.bbox[2], b.bbox[3]], [b.bbox[0], b.bbox[3]]],
      heightAboveGround: b.heightAboveGround,
      heightSource: b.heightSource,
      reversible: true,
    })),
    excluded: excluded.map((e) => e.reason),
    misalignedRegion: { x0: RING.x0, z0: RING.z0, x1: EXTENT, z1: EXTENT, shiftPx: RING.shiftPx, shiftM: RING.shiftPx * SCALE },
  };
  const modeName = useDsm ? 'with-dsm' : 'no-dsm';
  const result = {
    ticket: 'C09',
    mode: modeName,
    generatedAt: nowIso(),
    factClass: 'synthetic-self-made',
    disclaimer: '所有输入、控制点、检查点、影像与格网均为自制样例，不能当作日坂或任何真实地区的实测结论。',
    startup: {
      realInputsPresent: false,
      missing: ['授权正射原图', '同区域裸地格网', '独立检查点/控制点', '可选同基准 DSM'],
      syntheticFallback: '使用明确标注的自制正射像素 + 裸地格网 + 预留检查点验证算法与报错路径',
      tolerances: { heldOutPlanarMaxM: 0.30, heightMaxM: 0.15 },
    },
    data: {
      ortho: syntheticRecord('c09-self-ortho', '384x384 自制像素图，含道路、三栋屋顶、两处树冠、文字遮挡', '像素 0.25 米；覆盖 96x96 米；局部错位区 +2 像素', {
        sha256: orthoSha, pixelSizeM: SCALE, size: [W, W], nominalAffine: nominal,
        localDistortion: { x0: RING.x0, z0: RING.z0, shiftPx: RING.shiftPx },
      }),
      ground: syntheticRecord('c09-self-ground', '1 米节点裸地格网', '米，局部高程基准', { grid: [N, N], stepM: 1 }),
      dsm: useDsm ? syntheticRecord('c09-self-dsm', '1 米节点表面格网（含屋顶与树冠，16 个缺值节点）', '米，与裸地同基准', { grid: [N, N], stepM: 1 }) : null,
      groundTruthUsedFor: '仅生成与评价，不参与配准；配准只用 3 个控制点',
    },
    registration: {
      controlPoints: gcps,
      nominalAffine: nominal,
      fittedAffine: {
        x: [r4(aff(1, 0)[0] - aff(0, 0)[0]), r4(aff(0, 1)[0] - aff(0, 0)[0]), r4(aff(0, 0)[0])],
        z: [r4(aff(1, 0)[1] - aff(0, 0)[1]), r4(aff(0, 1)[1] - aff(0, 0)[1]), r4(aff(0, 0)[1])],
      },
      heldOut: heldResults,
      summary: { rmseM: r4(rmse), maxM: r4(worst.errorM), maxPoint: worst.id, maxLocation: [worst.x, worst.z], regionStats },
      misalignedRegionPreserved: true,
      toleranceExceeded: worst.errorM > 0.30,
    },
    height: useDsm ? {
      source: 'DSM 减裸地格网（自制样例）',
      candidates: candidateBuildings,
      relationToExisting: {
        baseBuildingCount: baseBuildings.length,
        layerAddedCount: layerAdds.length,
        afterAddTotalUnique: baseBuildings.length + layerAdds.length,
        duplicateIdsAfterAdd: 0,
        conflictsKeptOnBase: candidateBuildings.filter((b) => b.rejectReason).map((b) => ({ id: b.id, reason: b.rejectReason })),
      },
      excluded,
      noRoofColorHeightInference: true,
    } : {
      source: 'unknown-no-dsm',
      candidates: null,
      planarOnly: true,
      relationToExisting: {
        baseBuildingCount: baseBuildings.length,
        layerAddedCount: 0,
        afterAddTotalUnique: baseBuildings.length,
        duplicateIdsAfterAdd: 0,
        conflictsKeptOnBase: [],
      },
      excluded,
      noRoofColorHeightInference: true,
      note: '没有同基准 DSM：只报告平面配准与轮廓，不根据屋顶颜色/单张正射图推断楼高、立面或背面。',
    },
    exportedLayer,
  };
  await writeJson(resolve(OUT, `result-${modeName}.json`), result);
  await writeJson(resolve(OUT, `layer-${modeName}.json`), exportedLayer);
  return { result, orthoBuf, groundGrid, dsmGrid, comps };
}

const withDsm = await run({ useDsm: true });
const noDsm = await run({ useDsm: false });
const orthoDataUrl = 'data:image/png;base64,' + withDsm.orthoBuf.toString('base64');
await writeFile(resolve(OUT, 'ortho-self-made.png'), withDsm.orthoBuf);

// 供离线页面使用的合成数据
const viewerData = {
  factClass: 'synthetic-self-made',
  disclaimer: '自制样例，非实测',
  extent: EXTENT,
  ground: withDsm.groundGrid,
  orthoDataUrl,
  buildings: BUILDINGS.filter((b) => b.baseModel).map((b) => ({ id: b.id, rect: b.rect, height: b.height, base: 0, existing: true })),
  candidates: withDsm.result.height.candidates,
  added: withDsm.result.exportedLayer.addedBuildings,
  trees: TREES,
  registration: withDsm.result.registration.summary,
  heightSummary: withDsm.result.height.candidates.map((c) => ({
    id: c.id, height: c.heightAboveGround, ref: c.referenceHeight, iou: c.footprintIoU, action: c.action,
  })),
};
await writeText(resolve(OUT, 'viewer-data.js'), 'export default ' + JSON.stringify(viewerData) + ';\n');
const built = await buildOfflineHtml({
  entry: resolve(LAB, 'c09/viewer.js'),
  template: resolve(LAB, 'c09/template.html'),
  outFile: resolve(OUT, 'C09-ortho-layers.html'),
});
const staticCheck = await inspectOfflineHtml(built.path, ['自制样例', 'C09']);

// ---------- 离线浏览器核对 ----------
const browserReport = await runBrowserOrBlocked('C09 离线页面开关与同机位核对', async (browser) => {
  const { page, errors, network } = await openOfflinePage(browser, built.path, { width: 1000, height: 700 });
  await page.waitForFunction(() => window.c09 && window.c09.ready && window.c09.textureLoaded, null, { timeout: 20000 });
  const initial = await page.evaluate(() => ({ ...window.c09.state(), cam: window.c09.cameraState() }));
  await page.screenshot({ path: resolve(RES, 'before-layer.png') });
  await page.click('#toggle-layer');
  await page.waitForTimeout(150);
  const enabled = await page.evaluate(() => ({ ...window.c09.state(), cam: window.c09.cameraState() }));
  await page.screenshot({ path: resolve(RES, 'after-layer.png') });
  await page.click('#toggle-layer');
  await page.waitForTimeout(150);
  const disabled = await page.evaluate(() => ({ ...window.c09.state(), cam: window.c09.cameraState() }));
  await page.close();
  return {
    ok: errors.length === 0 && network.length === 0,
    errors, network,
    initial, enabled, disabled,
    checks: {
      noNetwork: network.length === 0,
      noErrors: errors.length === 0,
      beforeBaseOnly: initial.visibleBuildingIds.length === 2 && !initial.layerEnabled,
      afterAddsOneUnique: enabled.visibleBuildingIds.length === 3 && enabled.duplicateIds === 0 && enabled.layerEnabled,
      revokeRestores: disabled.visibleBuildingIds.length === 2 && !disabled.layerEnabled,
      cameraUnchanged: JSON.stringify(initial.cam) === JSON.stringify(enabled.cam) && JSON.stringify(initial.cam) === JSON.stringify(disabled.cam),
      orthoMeshToggled: enabled.orthoVisible === true && disabled.orthoVisible === false,
    },
  };
});
const browserChecksPass = browserReport.available
  ? Object.values(browserReport.checks.checks).every(Boolean)
  : 'blocked-by-sandbox';
const staticChecksPass = Object.values(staticCheck.checks).filter((v) => typeof v === 'boolean').every(Boolean);
await writeJson(resolve(RES, 'browser.json'), browserReport);

// 缺 DSM 路径的自动断言
const noDsmHasNoHeight = noDsm.result.height.candidates === null && noDsm.result.height.planarOnly === true &&
  noDsm.result.height.source === 'unknown-no-dsm' && noDsm.result.exportedLayer.addedBuildings.length === 0;
const withDsmHeights = withDsm.result.height.candidates.filter((c) => c.heightAboveGround != null);
const maxHeightErr = Math.max(...withDsmHeights.map((c) => Math.abs(c.heightErrorM)));
const summary = {
  ticket: 'C09',
  factClass: 'synthetic-self-made',
  verdict: '算法与页面已用自制样例验证；真实正射/裸地/检查点/DSM 缺失，未作真实验收，未标记通过。',
  checks: {
    syntheticRegistrationComputed: true,
    misalignedRegionPreserved: withDsm.result.registration.misalignedRegionPreserved,
    planarToleranceExceededAsExpected: withDsm.result.registration.toleranceExceeded,
    dsmHeightsComputed: withDsmHeights.length === BUILDINGS.length,
    heightErrorsWithinTolerance: maxHeightErr <= 0.15,
    noDsmNoHeightInference: noDsmHasNoHeight,
    treeCanopyExcluded: withDsm.result.height.excluded.find((e) => e.reason === 'tree-canopy').cells > 0,
    overlayUnknownExcluded: withDsm.result.height.excluded.find((e) => e.reason === 'overlay-text-occlusion').cells > 0,
    offlineHtmlStaticPass: staticChecksPass,
    browserChecksPass,
  },
  numbers: {
    heldOutRmseM: withDsm.result.registration.summary.rmseM,
    heldOutMaxM: withDsm.result.registration.summary.maxM,
    maxHeightErrorM: r4(maxHeightErr),
    layerAdded: withDsm.result.exportedLayer.addedBuildings.map((b) => b.id),
    noDsmPlanarOnly: noDsm.result.height.planarOnly,
  },
  browserReport,
  offlineHtmlStatic: staticCheck,
  artifacts: {
    html: rel(built.path),
    htmlBytes: built.bytes,
    orthoPng: rel(resolve(OUT, 'ortho-self-made.png')),
    orthoSha256: await sha256File(resolve(OUT, 'ortho-self-made.png')),
    resultWithDsm: rel(resolve(OUT, 'result-with-dsm.json')),
    resultNoDsm: rel(resolve(OUT, 'result-no-dsm.json')),
    layer: rel(resolve(OUT, 'layer-with-dsm.json')),
    screenshots: browserReport.available
      ? [rel(resolve(RES, 'before-layer.png')), rel(resolve(RES, 'after-layer.png'))]
      : [],
    screenshotsNote: browserReport.available ? '已拍摄' : '未启动浏览器，未生成截图，请按实际失败原因复查',
  },
  provenance: provenance({ inputs: withDsm.result.data, licenses: licenses(), tools: toolVersions() }),
};
const allChecksOk = Object.values(summary.checks).every((v) => v === true || v === 'blocked-by-sandbox');
if (!allChecksOk) {
  console.error(JSON.stringify(summary, null, 2));
  throw new Error('C09 自动检查失败');
}
await writeJson(resolve(RES, 'summary.json'), summary);
await writeJson(resolve(EVIDENCE, 'C09.json'), summary);
console.log('C09 OK', JSON.stringify({
  heldOutRmseM: summary.numbers.heldOutRmseM,
  heldOutMaxM: summary.numbers.heldOutMaxM,
  maxHeightErrorM: summary.numbers.maxHeightErrorM,
  layerAdded: summary.numbers.layerAdded,
  browser: browserChecksPass,
  html: rel(built.path),
}));
