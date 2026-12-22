// C15 · 可复用植被库（自制共用模板 + 逐株种子；不依赖外部美术资产）。
// 两类树形（普通阔叶、针叶）、两个树龄、近远两档；未知种类留空，不自动补樱花。
export const TREE_TEMPLATES = Object.freeze({
  broadleaf: {
    id: 'broadleaf',
    form: 'broadleaf',
    label: '普通阔叶（自制广义模板，非具体树种鉴定）',
    flowering: false,
    ages: {
      young: { height: 4.8, trunkRadius: 0.11, levels: 2, mainBranches: 5, leafCardsNear: 2, leafCardsFar: 1, leafSize: 0.72 },
      mature: { height: 8.8, trunkRadius: 0.26, levels: 3, mainBranches: 7, leafCardsNear: 3, leafCardsFar: 1, leafSize: 1.0 },
    },
  },
  conifer: {
    id: 'conifer',
    form: 'conifer',
    label: '针叶树（自制广义模板，非具体树种鉴定）',
    flowering: false,
    ages: {
      young: { height: 5.4, trunkRadius: 0.10, tiers: 4, maxRadius: 1.55 },
      mature: { height: 11.2, trunkRadius: 0.23, tiers: 7, maxRadius: 2.65 },
    },
  },
  'broadleaf-flowering': {
    id: 'broadleaf-flowering',
    form: 'broadleaf',
    label: '自制开花阔叶测试模板（只用于作者指定开花株；非真实树种认定）',
    flowering: true,
    bloomSeason: 'spring',
    ages: {
      young: { height: 4.8, trunkRadius: 0.11, levels: 2, mainBranches: 5, leafCardsNear: 2, leafCardsFar: 1, leafSize: 0.72 },
      mature: { height: 8.4, trunkRadius: 0.24, levels: 3, mainBranches: 6, leafCardsNear: 3, leafCardsFar: 1, leafSize: 0.95 },
    },
  },
});
const TAU = Math.PI * 2;
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a, s) => [a[0] * s, a[1] * s, a[2] * s];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
function basisFor(d) {
  const ref = Math.abs(d[1]) > 0.92 ? [1, 0, 0] : [0, 1, 0];
  const u = norm(cross(d, ref));
  const v = norm(cross(d, u));
  return [u, v];
}
function addCylinder(pos, idx, a, b, ra, rb, sides) {
  const d = norm(sub(b, a));
  const [u, v] = basisFor(d);
  const base = pos.length / 3;
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * TAU, c = Math.cos(ang), s = Math.sin(ang);
    const offsetA = add(scale(u, c * ra), scale(v, s * ra));
    const offsetB = add(scale(u, c * rb), scale(v, s * rb));
    pos.push(...add(a, offsetA), ...add(b, offsetB));
  }
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    const a0 = base + i * 2, b0 = a0 + 1, a1 = base + j * 2, b1 = a1 + 1;
    idx.push(a0, b0, a1, b0, b1, a1);
  }
}
function addCone(pos, idx, baseCenter, radius, height, sides) {
  const base = pos.length / 3;
  for (let i = 0; i < sides; i++) {
    const ang = (i / sides) * TAU;
    pos.push(baseCenter[0] + Math.cos(ang) * radius, baseCenter[1], baseCenter[2] + Math.sin(ang) * radius);
  }
  const apex = pos.length / 3;
  pos.push(baseCenter[0], baseCenter[1] + height, baseCenter[2]);
  for (let i = 0; i < sides; i++) {
    const j = (i + 1) % sides;
    idx.push(base + i, base + j, apex);
  }
}
function addCard(pos, idx, center, size, rng, crossed = false) {
  const ang1 = rng() * TAU, tilt = (rng() - 0.5) * 0.9;
  const u = norm([Math.cos(ang1) * Math.cos(tilt), Math.sin(tilt), Math.sin(ang1) * Math.cos(tilt)]);
  const [u2, v] = basisFor(u);
  const planes = crossed ? [[u, v], [u2, v]] : [[u, v]];
  for (const [pu, pv] of planes) {
    const base = pos.length / 3;
    const a = scale(pu, size), b = scale(pv, size * 0.72);
    pos.push(...sub(sub(center, a), b), ...add(sub(center, b), a), ...add(add(center, a), b), ...sub(add(center, b), a));
    idx.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
}
export function makeTreeGeometry({ template, age = 'mature', seed = 1, lod = 'near' }) {
  const tpl = TREE_TEMPLATES[template];
  if (!tpl) return null;
  const params = tpl.ages[age];
  if (!params) throw new Error('未知树龄 ' + age);
  const rng = mulberry32(seed);
  const wood = { pos: [], idx: [] };
  const foliage = { pos: [], idx: [] };
  const blossoms = { pos: [], idx: [] };
  const leafCenters = [];
  const height = params.height;
  const near = lod === 'near';
  // 树干：三段带轻微弯曲
  const bend = [(rng() - 0.5) * 0.18 * height * 0.15, 0, (rng() - 0.5) * 0.18 * height * 0.15];
  const p0 = [0, 0, 0], p1 = [bend[0] * 0.4, height * 0.28, bend[2] * 0.4], p2 = [bend[0] * 0.8, height * 0.56, bend[2] * 0.8];
  const rBase = params.trunkRadius, rMid = params.trunkRadius * 0.68, rTop = params.trunkRadius * 0.36;
  const trunkSides = near ? 7 : 4;
  addCylinder(wood.pos, wood.idx, p0, p1, rBase, rMid, trunkSides);
  addCylinder(wood.pos, wood.idx, p1, p2, rMid, rTop, trunkSides);
  if (tpl.form === 'broadleaf') {
    const maxLevel = near ? params.levels - 1 : 0;
    const cards = near ? params.leafCardsNear : params.leafCardsFar;
    const branch = (start, dir, length, radius, level) => {
      const end = add(add(start, scale(dir, length)), [0, length * 0.10, 0]);
      const sides = near ? (level === 0 ? 6 : 5) : 4;
      addCylinder(wood.pos, wood.idx, start, end, radius, radius * 0.58, sides);
      if (level < maxLevel) {
        const children = near ? 2 : 0;
        for (let c = 0; c < children; c++) {
          const a = rng() * TAU;
          const nd = norm([dir[0] * 0.55 + Math.cos(a) * 0.6, Math.max(0.25, dir[1] * 0.8 + 0.25), dir[2] * 0.55 + Math.sin(a) * 0.6]);
          branch(end, nd, length * (0.58 + rng() * 0.12), radius * 0.62, level + 1);
        }
      } else {
        const center = add(end, [0, params.leafSize * 0.25, 0]);
        leafCenters.push(center);
        for (let k = 0; k < cards; k++) addCard(foliage.pos, foliage.idx, add(center, [(rng() - 0.5) * 0.5, (rng() - 0.5) * 0.4, (rng() - 0.5) * 0.5]), params.leafSize * (0.7 + rng() * 0.4), rng, near);
      }
    };
    for (let i = 0; i < params.mainBranches; i++) {
      const ang = (i / params.mainBranches) * TAU + rng() * 0.5;
      const elev = 0.35 + rng() * 0.4;
      const start = add([0, height * (0.34 + rng() * 0.18), 0], scale(bend, 0.55));
      const dir = norm([Math.cos(ang) * Math.cos(elev), Math.sin(elev), Math.sin(ang) * Math.cos(elev)]);
      branch(start, dir, height * (0.24 + rng() * 0.1), rTop * (0.72 + rng() * 0.2), 0);
    }
  } else {
    // 针叶：树干顶部加分层锥形树冠
    addCylinder(wood.pos, wood.idx, p2, [bend[0] * 0.4, height * 0.96, bend[2] * 0.4], rTop, rTop * 0.35, trunkSides);
    const tiers = near ? params.tiers : Math.max(2, Math.round(params.tiers * 0.55));
    const sides = near ? 8 : 4;
    for (let i = 0; i < tiers; i++) {
      const f = i / Math.max(1, tiers - 1);
      const y = height * (0.20 + 0.66 * f);
      const radius = params.maxRadius * (1 - f * 0.78) * (0.88 + rng() * 0.2);
      const coneH = (height * 0.42) / tiers * 1.9;
      addCone(foliage.pos, foliage.idx, [bend[0] * (0.9 - f * 0.5), y, bend[2] * (0.9 - f * 0.5)], radius, coneH, sides);
      leafCenters.push([bend[0] * (0.9 - f * 0.5), y + coneH * 0.4, bend[2] * (0.9 - f * 0.5)]);
    }
  }
  // 只有模板明确允许开花的植株生成花簇几何；是否显示由季节/作者指定运行态决定。
  if (tpl.flowering) {
    const bloomCards = near ? 2 : 1;
    for (const center of leafCenters) {
      for (let k = 0; k < bloomCards; k++) {
        addCard(blossoms.pos, blossoms.idx, add(center, [(rng() - 0.5) * 0.6, 0.18 + (rng() - 0.5) * 0.3, (rng() - 0.5) * 0.6]), params.leafSize * (0.28 + rng() * 0.16), rng, near);
      }
    }
  }
  const count = (part) => ({
    vertices: part.pos.length / 3,
    triangles: part.idx.length / 3,
    bytes: part.pos.length * 4 + part.idx.length * (part.pos.length / 3 > 65535 ? 4 : 2),
  });
  const woodStats = count(wood), foliageStats = count(foliage), blossomStats = count(blossoms);
  return {
    template, age, seed, lod, form: tpl.form, heightM: height,
    parts: {
      wood: { positions: wood.pos, indices: wood.idx },
      foliage: { positions: foliage.pos, indices: foliage.idx },
      blossoms: { positions: blossoms.pos, indices: blossoms.idx },
    },
    leafCenters,
    stats: {
      wood: woodStats, foliage: foliageStats, blossoms: blossomStats,
      triangles: woodStats.triangles + foliageStats.triangles,
      vertices: woodStats.vertices + foliageStats.vertices,
      bytes: woodStats.bytes + foliageStats.bytes,
      blossomTriangles: blossomStats.triangles,
    },
  };
}
export function treePlacementState(placements, { season = 'summer', style = 'restored', cameraX = 0, nearDist = 34 } = {}) {
  return placements.map((p) => {
    if (!p.template || !TREE_TEMPLATES[p.template]) {
      return { id: p.id, blank: true, reason: 'species-unknown-leave-blank', template: null, visible: false, lod: null, bloom: false, blossomVisible: false, petalsActive: false, blossomCastShadow: false };
    }
    const tpl = TREE_TEMPLATES[p.template];
    const bloom = !!p.floweringSpecified && tpl.flowering && tpl.bloomSeason === season;
    const dist = Math.abs((p.x ?? 0) - cameraX);
    const lod = p.lodOverride || (dist <= nearDist ? 'near' : 'far');
    return {
      id: p.id, blank: false, template: p.template, age: p.age, seed: p.seed,
      x: p.x, z: p.z, y: p.y, visible: true, lod,
      bloom, blossomVisible: bloom, petalsActive: bloom, blossomCastShadow: bloom,
      bloomSeason: tpl.bloomSeason || null, style,
    };
  });
}
export function lodVisibility(placements, cameraX, nearDist = 34) {
  return placements.map((p) => {
    if (!p.template) return { id: p.id, near: false, far: false, visibleCount: 0 };
    const lod = p.lodOverride || (Math.abs(p.x - cameraX) <= nearDist ? 'near' : 'far');
    return { id: p.id, near: lod === 'near', far: lod === 'far', visibleCount: 1, lod };
  });
}
