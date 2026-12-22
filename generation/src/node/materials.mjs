// 基础材质类别、白模中性色与风格模板应用；几何、配色与私有参数分层。
import { hexToLinear, rngFrom } from './util.mjs';

export const BASE_PALETTE = {
  terrain: '#d8d6cf',
  roadAsphalt: '#a7a7a2',
  roadRoute: '#9d9e9a',
  roadShoulder: '#c2bfb4',
  wall: '#ece6da',
  roof: '#9d9c98',
  trim: '#83827e',
  glass: '#b7c7cc',
  door: '#a99c8e',
  stone: '#bdb8ad',
  rail: '#777a7d',
  railBed: '#b8b1a4',
  coast: '#dfd9c8',
  sea: '#b6c3c7',
  markerOrigin: '#c9553d',
  markerEast: '#4f9465',
  markerSouth: '#517cb8',
  markerElevation: '#d18b35',
};

export const DEFAULT_MATERIAL_RULES = {
  glass: { roughness: 0.18, metallic: 0, alpha: 0.42, alphaMode: 'BLEND', texture: false },
  sea: { roughness: 0.25, metallic: 0, alpha: 1, alphaMode: 'OPAQUE', texture: false },
  rail: { roughness: 0.45, metallic: 0.35, alpha: 1, alphaMode: 'OPAQUE', texture: true },
  default: { roughness: 0.86, metallic: 0, alpha: 1, alphaMode: 'OPAQUE', texture: true },
};

export function materialDefinitions(template) {
  const rules = { ...DEFAULT_MATERIAL_RULES, ...(template?.materials || {}) };
  const categories = Object.keys(BASE_PALETTE);
  const out = {};
  for (const cat of categories) {
    const r = rules[cat] || rules.default;
    const alpha = r.alpha ?? 1;
    out[cat] = {
      category: cat,
      baseColorFactor: [1, 1, 1, alpha],
      metallic: r.metallic ?? 0,
      roughness: r.roughness ?? 0.86,
      alphaMode: r.alphaMode || (alpha < 1 ? 'BLEND' : 'OPAQUE'),
      alphaCutoff: r.alphaCutoff ?? 0.5,
      doubleSided: cat === 'sea' ? false : !!r.doubleSided,
      texture: r.texture !== false,
      extras: { partCategory: cat },
    };
  }
  return out;
}

function paletteColor(template, paletteMode, category, object) {
  if (paletteMode === 'base') {
    return { hex: BASE_PALETTE[category] || '#d8d6cf', rule: 'base-neutral' };
  }
  const palette = template?.palette || {};
  const variation = template?.variation?.[category];
  if (variation?.colors?.length && object?.seedKey) {
    const r = rngFrom(template?.name || 'kanata-style', object.seedKey, category);
    const idx = r.int(variation.colors.length);
    return { hex: variation.colors[idx], rule: `variation:${category}:${idx}` };
  }
  return { hex: palette[category] || BASE_PALETTE[category] || '#d8d6cf', rule: `palette:${category}` };
}

// 给几何部件写入逐顶点颜色；不改变任何位置/法线/UV/索引。
// objects: [{ id, seedKey, parts:[{ material, category, ... }] }]
export function applyPalette(objects, { paletteMode, template, seed }) {
  const appearance = {};
  const colorsCache = new Map();
  for (const obj of objects) {
    const seedKey = obj.seedKey || obj.id;
    const objKey = obj.extras?.buildingId || obj.seedKey || obj.id;
    for (const part of obj.parts) {
      if (!part.positions?.length) continue;
      const cat = part.category || part.material;
      const cacheKey = cat + '\0' + (seedKey || '') + '\0' + paletteMode;
      let entry = colorsCache.get(cacheKey);
      if (!entry) {
        const picked = paletteColor(template, paletteMode, cat, { seedKey });
        entry = { ...picked, linear: hexToLinear(picked.hex) };
        colorsCache.set(cacheKey, entry);
      }
      const count = part.positions.length / 3;
      const colors = new Array(count * 3);
      for (let i = 0; i < count; i++) {
        colors[i * 3] = entry.linear[0];
        colors[i * 3 + 1] = entry.linear[1];
        colors[i * 3 + 2] = entry.linear[2];
      }
      part.colors = colors;
      if (obj.kind === 'building') {
        if (!appearance[objKey]) appearance[objKey] = {};
        if (cat === 'wall' || cat === 'roof') {
          appearance[objKey][cat] = { hex: entry.hex, rule: entry.rule };
        }
      }
    }
  }
  return { appearance };
}

// 生成一份只含颜色字段的映射，供比较与回读核验。
export function objectColorSummary(objects) {
  const out = {};
  for (const obj of objects) {
    const cats = {};
    for (const part of obj.parts) {
      if (!part.colors?.length) continue;
      const cat = part.category || part.material;
      // 记录第一个顶点的线性颜色，便于快速核对。
      cats[cat] = [part.colors[0], part.colors[1], part.colors[2]];
    }
    out[obj.id] = cats;
  }
  return out;
}
