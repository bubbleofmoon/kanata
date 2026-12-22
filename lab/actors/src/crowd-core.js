/**
 * #56 路人外观配方核心：自制角色样件的可复建配方、衣橱换色/尺度变化与同屏开销静态统计。
 * 不包含 Unity UMA 资产或导出器（当前环境无 Unity，未下载 UMA 内容）。
 */
import { THREE } from './common.js';
import { clone as skeletonClone } from '../../../examples/sakura/node_modules/three/examples/jsm/utils/SkeletonUtils.js';

export const OUTFIT_PALETTES = [
  { id: 'navy-coat', cloth: [0.78, 0.82, 0.94], hair: [0.24, 0.17, 0.15], skin: [0.96, 0.81, 0.73] },
  { id: 'sand-cardigan', cloth: [0.98, 0.89, 0.72], hair: [0.32, 0.22, 0.16], skin: [0.97, 0.84, 0.76] },
  { id: 'green-jacket', cloth: [0.78, 0.92, 0.82], hair: [0.18, 0.14, 0.13], skin: [0.93, 0.79, 0.7] },
  { id: 'plum-shawl', cloth: [0.92, 0.78, 0.9], hair: [0.42, 0.34, 0.3], skin: [0.98, 0.85, 0.78] },
];

export const STYLE_PRESETS = [
  { styleId: 'commuter', seed: 101, outfitIndex: 0, heightScale: 1.0, hairStyle: 'tail' },
  { styleId: 'student', seed: 202, outfitIndex: 1, heightScale: 0.96, hairStyle: 'tail' },
  { styleId: 'gardener', seed: 303, outfitIndex: 2, heightScale: 1.03, hairStyle: 'tail' },
  { styleId: 'elder', seed: 404, outfitIndex: 3, heightScale: 0.94, hairStyle: 'tail' },
];

export function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

/** 由种子和可选风格生成可保存、可复建的配方（纯数据）。 */
export function bakeRecipe(opts = {}) {
  const seed = Number.isFinite(opts.seed) ? opts.seed : 1;
  const preset = opts.styleId ? STYLE_PRESETS.find((p) => p.styleId === opts.styleId) : null;
  const rnd = (mul) => {
    let x = Math.imul(seed ^ mul, 2654435761) >>> 0;
    x ^= x >>> 15;
    x = Math.imul(x, 2246822519) >>> 0;
    return (x >>> 0) / 4294967296;
  };
  const outfitIndex = opts.outfitIndex ?? (preset ? preset.outfitIndex : Math.floor(rnd(7) * OUTFIT_PALETTES.length));
  const heightScale = opts.heightScale ?? (preset ? preset.heightScale : 0.94 + Math.round(rnd(13) * 12) / 100);
  return {
    schema: 'kanata.crowd-recipe/1',
    recipeId: (opts.recipeId || preset?.styleId || `seed-${seed}`) + '-outfit-' + (opts.outfitId || OUTFIT_PALETTES[outfitIndex].id),
    seed,
    styleId: preset?.styleId || opts.styleId || 'custom',
    outfitId: opts.outfitId || OUTFIT_PALETTES[outfitIndex].id,
    outfitIndex,
    heightScale,
    hairStyle: opts.hairStyle || preset?.hairStyle || 'tail',
  };
}

export function resolveCrowdRecipe(recipe, baseHeightMeters = 1.702) {
  const palette = OUTFIT_PALETTES[recipe.outfitIndex] || OUTFIT_PALETTES[0];
  const resolved = {
    recipeId: recipe.recipeId,
    seed: recipe.seed,
    styleId: recipe.styleId,
    outfitId: recipe.outfitId,
    heightMeters: Number((baseHeightMeters * recipe.heightScale).toFixed(4)),
    scale: recipe.heightScale,
    hairStyle: recipe.hairStyle || 'tail',
    materials: {
      Skin: { color: palette.skin },
      Hair: { color: palette.hair },
      Cloth: { color: palette.cloth, texture: 'textures/cloth.png' },
      Face: { color: [1, 1, 1] },
    },
  };
  resolved.hash = hashString(JSON.stringify(resolved));
  return resolved;
}

export function applyCrowdRecipe(root, resolved) {
  root.scale.setScalar(resolved.scale);
  const seen = new Set();
  root.traverse((o) => {
    if (!o.isMesh) return;
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      if (!m) return m;
      if (!m.userData._crowdOwned) {
        const copy = m.clone();
        copy.userData = { ...(copy.userData || {}), _crowdOwned: true, _baseColor: copy.color.clone() };
        return copy;
      }
      return m;
    });
    o.material = Array.isArray(o.material) ? next : next[0];
    const mat = o.material;
    if (seen.has(mat)) return;
    seen.add(mat);
    const spec = resolved.materials[mat.name];
    if (!spec) return;
    if (spec.color) mat.color.setRGB(spec.color[0], spec.color[1], spec.color[2]);
    mat.userData._crowdRecipe = resolved.recipeId;
    mat.userData._crowdOutfit = resolved.outfitId;
  });
  root.userData.crowdRecipe = resolved;
  return root;
}

/** 稳定身份与路线/任务绑定；不随外观配方变化。 */
export function assignCrowdIdentity(index, opts = {}) {
  return {
    characterId: opts.characterId || `crowd-passenger-${String(index).padStart(2, '0')}`,
    routeId: opts.routeId || 'sakura-route-main',
    taskId: opts.taskId || 'flower-order-1',
    recipientRole: opts.recipientRole || (index % 2 === 0 ? 'bench-passenger' : 'platform-waiter'),
  };
}

export function buildCrowdCharacter(baseGltf, recipe, index, opts = {}) {
  const root = skeletonClone(baseGltf.scene);
  const resolved = resolveCrowdRecipe(recipe, opts.baseHeightMeters);
  applyCrowdRecipe(root, resolved);
  const mixer = new THREE.AnimationMixer(root);
  const actions = {};
  for (const clip of baseGltf.animations) {
    const a = mixer.clipAction(clip);
    actions[clip.name] = a;
  }
  const idle = actions.Idle || Object.values(actions)[0];
  if (idle) {
    idle.play();
    idle.time = ((Number(recipe.seed) % 97) / 97) * (idle.getClip().duration || 1);
  }
  root.position.set(opts.x ?? 0, opts.y ?? 0, opts.z ?? 0);
  root.rotation.y = opts.yaw ?? 0;
  const identity = assignCrowdIdentity(index, opts);
  root.userData.identity = identity;
  return { root, mixer, actions, recipe: resolved, identity, index };
}

export function buildCrowd(baseGltf, count, opts = {}) {
  const recipes = opts.recipes || STYLE_PRESETS.map((p) => bakeRecipe(p));
  const group = new THREE.Group();
  group.name = 'Crowd';
  const characters = [];
  const spacingX = opts.spacingX ?? 0.85,
    spacingZ = opts.spacingZ ?? 1.0;
  const cols = Math.max(1, Math.ceil(Math.sqrt(count)));
  for (let i = 0; i < count; i++) {
    const recipe = recipes[i % recipes.length];
    const col = i % cols,
      row = Math.floor(i / cols);
    const x = (col - (cols - 1) / 2) * spacingX;
    const z = -row * spacingZ;
    const ch = buildCrowdCharacter(baseGltf, recipe, i, {
      ...opts,
      x,
      z,
      baseHeightMeters: opts.baseHeightMeters || 1.702,
    });
    group.add(ch.root);
    characters.push(ch);
  }
  return { group, characters, recipes: recipes.map((r) => resolveCrowdRecipe(r, opts.baseHeightMeters || 1.702)) };
}

export function updateCrowd(characters, dt) {
  for (const ch of characters) ch.mixer.update(dt);
}

export function measureCrowdUpdate(characters, frames = 120, dt = 1 / 60) {
  const times = [];
  for (let i = 0; i < frames; i++) {
    const t0 = performance.now();
    updateCrowd(characters, dt);
    times.push(performance.now() - t0);
  }
  const sorted = [...times].sort((a, b) => a - b);
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  const p95 = sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))];
  return { frames, avgMs: avg, p95Ms: p95, maxMs: Math.max(...times) };
}

export function crowdStaticStats(gltf, count) {
  const uniqueGeoms = new Set();
  const uniqueMats = new Set();
  let trianglesPerCharacter = 0;
  let verticesPerCharacter = 0;
  let drawCallsPerCharacter = 0;
  let bytesPerSet = 0;
  let bones = 0;
  gltf.scene.traverse((o) => {
    if (!o.isSkinnedMesh) return;
    drawCallsPerCharacter++;
    uniqueGeoms.add(o.geometry);
    uniqueMats.add(o.material);
    const idx = o.geometry.index;
    const pos = o.geometry.attributes.position;
    verticesPerCharacter += pos ? pos.count : 0;
    trianglesPerCharacter += idx ? idx.count / 3 : pos ? pos.count / 3 : 0;
    if (!bones && o.skeleton) bones = o.skeleton.bones.length;
  });
  for (const g of uniqueGeoms) {
    for (const attr of Object.values(g.attributes)) {
      bytesPerSet += attr.array.byteLength;
    }
    if (g.index) bytesPerSet += g.index.array.byteLength;
  }
  return {
    count,
    characters: count,
    drawCallsPerCharacter,
    trianglesPerCharacter,
    verticesPerCharacter,
    totalDrawCalls: drawCallsPerCharacter * count,
    totalTriangles: trianglesPerCharacter * count,
    totalVertices: verticesPerCharacter * count,
    geometryBytesShared: bytesPerSet,
    materialCountBase: uniqueMats.size,
    materialsPerCharacter: uniqueMats.size,
    bonesPerCharacter: bones,
    estimatedSkeletonBytes: count * bones * 64,
  };
}

export function changeOutfit(character, newRecipe, baseHeightMeters = 1.702) {
  const resolved = resolveCrowdRecipe(newRecipe, baseHeightMeters);
  applyCrowdRecipe(character.root, resolved);
  character.recipe = resolved;
  // 身份、路线、任务不随外观变化
  return character;
}
