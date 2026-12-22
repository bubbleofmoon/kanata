// 地形层：真实格网（2 米、分米整数值、缺值保留）与虚构平面坡。
import { clamp, mix } from './util.mjs';

export function createGridTerrain({ xmin, zmin, step, decimetres, source = 'grid' }) {
  const errors = [];
  if (!Number.isFinite(xmin) || !Number.isFinite(zmin) || !(step > 0)) {
    errors.push({ code: 'invalid_terrain_grid', field: 'header', message: '格网原点或步长无效' });
  }
  if (!Array.isArray(decimetres) || !decimetres.length || !Array.isArray(decimetres[0])) {
    errors.push({ code: 'invalid_terrain_grid', field: 'decimetres', message: '缺少高程数组' });
    return { terrain: null, errors };
  }
  const rows = decimetres.length;
  const cols = decimetres[0].length;
  for (let j = 0; j < rows; j++) {
    if (!Array.isArray(decimetres[j]) || decimetres[j].length !== cols) {
      errors.push({
        code: 'invalid_terrain_grid',
        row: j,
        col: null,
        message: `第 ${j} 行列数与首行 ${cols} 不一致`,
      });
      continue;
    }
    for (let i = 0; i < cols; i++) {
      const v = decimetres[j][i];
      if (v !== null && (typeof v !== 'number' || !Number.isFinite(v))) {
        if (errors.length < 50)
          errors.push({
            code: 'invalid_terrain_grid',
            row: j,
            col: i,
            value: v,
            message: '非数值或非 null 的高程值',
          });
      }
    }
  }
  if (errors.length) return { terrain: null, errors };
  const raster = decimetres;
  function rawSample(x, z) {
    const u = clamp((x - xmin) / step, 0, cols - 1.001);
    const v = clamp((z - zmin) / step, 0, rows - 1.001);
    const i = Math.floor(u),
      j = Math.floor(v);
    let n = 0,
      weight = 0;
    for (let dy = 0; dy <= 1; dy++) {
      for (let dx = 0; dx <= 1; dx++) {
        const h = raster[j + dy]?.[i + dx];
        if (h == null) continue;
        const w = (1 - Math.abs(u - i - dx)) * (1 - Math.abs(v - j - dy));
        n += h * w;
        weight += w;
      }
    }
    return weight < 1e-8 ? null : n / (10 * weight);
  }
  // 记录缺值坐标。
  const missing = [];
  const filled = raster.map((row) => row.slice());
  let filledCells = 0;
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < cols; i++) {
      if (raster[j][i] == null) {
        missing.push({
          row: j,
          col: i,
          x: Math.round((xmin + i * step) * 1e6) / 1e6,
          z: Math.round((zmin + j * step) * 1e6) / 1e6,
        });
      }
    }
  }
  // 用有效 8 邻域迭代平均填补渲染网格；原缺值列表与位置单独保留。
  let passes = 0;
  let remaining = missing.length;
  while (remaining > 0 && passes < 200) {
    passes++;
    const next = filled.map((r) => r.slice());
    let changed = 0;
    for (let j = 0; j < rows; j++) {
      for (let i = 0; i < cols; i++) {
        if (filled[j][i] != null) continue;
        let sum = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const val = filled[j + dy]?.[i + dx];
            if (val != null) {
              sum += val;
              n++;
            }
          }
        }
        if (n) {
          next[j][i] = sum / n;
          changed++;
          remaining--;
        }
      }
    }
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) filled[j][i] = next[j][i];
    if (!changed) break;
  }
  if (remaining > 0) {
    const valid = filled.flat().filter((v) => v != null);
    const mean = valid.reduce((a, b) => a + b, 0) / Math.max(1, valid.length);
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < cols; i++)
        if (filled[j][i] == null) {
          filled[j][i] = mean;
          filledCells++;
        }
  }
  filledCells = missing.length;
  const heights = filled.map((row) => row.map((v) => v / 10));
  function meshSample(x, z) {
    const u = clamp((x - xmin) / step, 0, cols - 1.001);
    const v = clamp((z - zmin) / step, 0, rows - 1.001);
    const i = Math.floor(u),
      j = Math.floor(v);
    const h00 = heights[j][i],
      h10 = heights[j][i + 1],
      h01 = heights[j + 1][i],
      h11 = heights[j + 1][i + 1];
    const fx = u - i,
      fz = v - j;
    return mix(mix(h00, h10, fx), mix(h01, h11, fx), fz);
  }
  const extent = {
    xmin,
    xmax: xmin + (cols - 1) * step,
    zmin,
    zmax: zmin + (rows - 1) * step,
  };
  return {
    terrain: {
      model: 'grid',
      source,
      xmin,
      zmin,
      step,
      cols,
      rows,
      heights,
      rawDecimetres: raster,
      rawSample,
      meshSample,
      missing,
      missingCount: missing.length,
      fill: {
        method: '8-neighbor iterative average for render mesh only; raw sample ignores null weights',
        filledCells,
        passes,
        remainingUnfilled: 0,
      },
      extent,
    },
    errors,
  };
}

export function createPlaneTerrain({ extent, a, b, step = 2, source = 'plane' }) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const len2 = dx * dx + dz * dz;
  if (!(len2 > 1e-12)) throw new Error('平面高程基准两点重合');
  const elevationAt = (x, z) => {
    const t = ((x - a.x) * dx + (z - a.z) * dz) / len2;
    return a.h + (b.h - a.h) * t;
  };
  const xmin = extent.xmin;
  const zmin = extent.zmin;
  const cols = Math.round((extent.xmax - extent.xmin) / step) + 1;
  const rows = Math.round((extent.zmax - extent.zmin) / step) + 1;
  const heights = [];
  for (let j = 0; j < rows; j++) {
    const row = [];
    for (let i = 0; i < cols; i++) row.push(elevationAt(xmin + i * step, zmin + j * step));
    heights.push(row);
  }
  const exactExtent = {
    xmin,
    xmax: xmin + (cols - 1) * step,
    zmin,
    zmax: zmin + (rows - 1) * step,
  };
  return {
    model: 'plane',
    source,
    xmin,
    zmin,
    step,
    cols,
    rows,
    heights,
    rawSample: elevationAt,
    meshSample: elevationAt,
    elevationAt,
    missing: [],
    missingCount: 0,
    fill: { method: 'analytic plane', filledCells: 0 },
    extent: exactExtent,
    plane: { a, b, gradient: [(b.h - a.h) * dx / len2, (b.h - a.h) * dz / len2] },
  };
}
