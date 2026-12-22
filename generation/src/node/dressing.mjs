// 布景规划：按输入证据、明确设计指定与季节生成可撤销、可追溯的花木/道具/天气计划。
// 不向网页写死地图名称；规则只读地物证据、设计文件与物候表。
import { clamp, rngFrom } from './util.mjs';
import { nearestOnPolyline, pointInPolygon } from './geom.mjs';
import { sampleGround } from './map-common.mjs';

function pointEdgeDistance(x, z, poly) {
  let best = Infinity;
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i],
      b = poly[(i + 1) % poly.length];
    const dx = b[0] - a[0],
      dz = b[1] - a[1];
    const L2 = dx * dx + dz * dz || 1;
    const t = clamp(((x - a[0]) * dx + (z - a[1]) * dz) / L2);
    best = Math.min(best, Math.hypot(x - (a[0] + dx * t), z - (a[1] + dz * t)));
  }
  return best;
}

function makeSiteChecker(model) {
  const buildings = model.buildings.map((b) => b.footprint);
  const roads = model.roads;
  return function isFree(x, z, margin = 0.35) {
    // 避开道路车行道（含路缘留白）。
    for (const road of roads) {
      const near = nearestOnPolyline(x, z, road.points, road.distances);
      if (near.distance < road.width / 2 + margin) return { ok: false, reason: `road_clearance:${road.id}` };
    }
    for (const poly of buildings) {
      if (pointInPolygon(x, z, poly)) return { ok: false, reason: 'inside_building' };
      if (pointEdgeDistance(x, z, poly) < margin) return { ok: false, reason: 'building_margin' };
    }
    const ground = sampleGround(model.terrain, x, z);
    if (!Number.isFinite(ground.h)) return { ok: false, reason: 'missing_ground' };
    return { ok: true, y: ground.h };
  };
}

export function resolveAnchor(model, anchor, routeIdDefault = 'walk-main') {
  const routes = model.routes || [];
  const routeObj = routes.find((r) => r.route?.id === (anchor.routeId || routeIdDefault)) || routes[0];
  if (!routeObj) return null;
  const route = routeObj.route;
  const m = clamp(Number(anchor.m) || 0, 0, route.length);
  const p = route.at(m);
  const lateral = Number(anchor.lateral) || 0;
  // 路线右侧：面向切线方向时的右手侧（X 东、Z 南）。
  const right = [-p.tangent[1], p.tangent[0]];
  const x = p.x + right[0] * lateral;
  const z = p.z + right[1] * lateral;
  return { x, z, m, side: lateral >= 0 ? 'right' : 'left', lateral, tangent: p.tangent };
}

function placeWithFallback(model, isFree, anchor) {
  const base = resolveAnchor(model, anchor);
  if (!base) return { ok: false, reason: 'route_missing' };
  const lateral = base.lateral;
  const sign = lateral >= 0 ? 1 : -1;
  const candidates = [
    { dl: 0, dm: 0 },
    { dl: sign * 0.6, dm: 0 },
    { dl: -sign * 0.6, dm: 0 },
    { dl: sign * 1.2, dm: 0 },
    { dl: -sign * 1.2, dm: 0 },
    { dl: sign * 0.6, dm: 1.2 },
    { dl: sign * 0.6, dm: -1.2 },
  ];
  let lastReason = null;
  for (const c of candidates) {
    const moved = { ...anchor, m: (Number(anchor.m) || 0) + c.dm, lateral: lateral + c.dl };
    const p = resolveAnchor(model, moved);
    if (!p) continue;
    const site = isFree(p.x, p.z);
    if (site.ok) {
      return {
        ok: true,
        x: p.x,
        z: p.z,
        y: site.y,
        routeId: anchor.routeId || 'walk-main',
        requestedM: anchor.m,
        m: Number(anchor.m) || 0,
        lateral,
        adjusted: { dm: c.dm, dl: c.dl, metres: Math.hypot(c.dm, c.dl) },
      };
    }
    lastReason = site.reason;
  }
  return { ok: false, reason: lastReason || 'no_free_site', requested: base };
}

function planForSeason({ model, rules, design, mode, season, seed, isFree }) {
  const phenology = rules.phenology || {};
  const items = [];
  const rulesEvaluated = [];
  const rejected = [];
  const exclusions = [];

  if (mode === 'restoration') {
    const evidence = [...(model.vegetation || [])].sort((a, b) => (a.id < b.id ? -1 : 1));
    if (!evidence.length) {
      rulesEvaluated.push({
        rule: 'restore-no-vegetation-evidence',
        decision: 'empty',
        reason: '输入没有植被证据，还原模式留空，不自动种树',
      });
    }
    for (const ev of evidence) {
      const ground = sampleGround(model.terrain, ev.x, ev.z);
      if (!Number.isFinite(ground.h)) {
        rejected.push({ id: ev.id, reason: 'missing_ground' });
        continue;
      }
      const known = ev.species && phenology[ev.species];
      let state = 'foliage';
      let bloomSeason = null;
      let ruleId = 'restore-vegetation-unknown-species';
      let reason = '有植被依据但树种未知：使用无花树冠，不自动开樱花';
      if (known) {
        bloomSeason = known.bloomSeason;
        state = season === bloomSeason ? 'bloom' : 'foliage';
        ruleId = 'restore-vegetation-known';
        reason =
          state === 'bloom'
            ? `已知树种 ${ev.species}，当前 ${season} 与花期 ${bloomSeason} 相符`
            : `已知树种 ${ev.species}，当前 ${season} 非花期 ${bloomSeason}，只保留叶冠`;
      } else if (ev.species) {
        ruleId = 'restore-vegetation-species-not-in-rules';
        reason = `有树种记录 ${ev.species}，但规则未定义物候：保留无花树冠`;
      }
      const r = rngFrom(seed, 'dressing', ev.id);
      const entry = {
        id: ev.id,
        kind: ev.kind,
        species: ev.species || null,
        source: 'restoration-evidence',
        evidenceId: ev.id,
        position: [ev.x, ground.h, ev.z],
        scale: 0.92 + r() * 0.18,
        rotationY: r(0, Math.PI * 2),
        state,
        knownSpecies: !!known,
        bloomSeason,
        foliageColor: known?.foliageColor || '#5f8f58',
        bloomColor: known?.bloomColor || '#f2b7c8',
        petals: state === 'bloom' ? !!known?.petals : false,
        bloomShadow: state === 'bloom' ? !!known?.bloomShadow : false,
        ruleId,
        reason,
      };
      items.push(entry);
      rulesEvaluated.push({ rule: ruleId, itemId: ev.id, decision: entry.state, reason });
    }
    exclusions.push('还原模式不补充无证据的海、道口、铁路、店招、学校或送花任务');
    if (!model.coasts.length) exclusions.push('输入无海岸证据：不生成海面');
    if (!model.rails.length) exclusions.push('输入无铁路证据：不生成铁路、道口或电车');
    return {
      mode,
      season,
      items,
      optionalItems: [],
      weather: { mode: 'clear', options: ['clear'] },
      exclusions,
      rulesEvaluated,
      rejected,
    };
  }

  // 自由演绎：只采用明确设计文件中的条目，逐项可撤销。
  const spec = design || { items: [], optionalItems: [], weather: { default: 'clear', options: ['clear'] } };
  for (const def of [...(spec.items || [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const ph = phenology[def.species];
    const placed = placeWithFallback(model, isFree, def.anchor || {});
    if (!placed.ok) {
      rejected.push({ id: def.id, reason: placed.reason });
      rulesEvaluated.push({
        rule: 'free-design-specified',
        itemId: def.id,
        decision: 'rejected',
        reason: placed.reason,
      });
      continue;
    }
    const r = rngFrom(seed, 'dressing', def.id);
    const state = ph && ph.bloomSeason === season ? 'bloom' : 'foliage';
    const entry = {
      id: def.id,
      kind: def.kind,
      species: def.species,
      source: 'design-specified',
      designId: spec.designId || null,
      position: [placed.x, placed.y, placed.z],
      scale: def.scale ?? 1,
      rotationY: r(0, Math.PI * 2),
      state,
      knownSpecies: !!ph,
      bloomSeason: ph?.bloomSeason || null,
      foliageColor: ph?.foliageColor || '#5f8f58',
      bloomColor: ph?.bloomColor || '#f2b7c8',
      petals: state === 'bloom' ? !!ph?.petals : false,
      bloomShadow: state === 'bloom' ? !!ph?.bloomShadow : false,
      ruleId: 'free-design-specified',
      reason:
        state === 'bloom'
          ? `设计指定 ${def.species}，花期 ${ph.bloomSeason} 与当前 ${season} 相符`
          : `设计指定 ${def.species}，当前 ${season} 非花期 ${ph?.bloomSeason || '未知'}，只保留叶冠`,
      placement: { routeId: placed.routeId, requestedM: placed.requestedM, lateral: placed.lateral, adjusted: placed.adjusted },
    };
    items.push(entry);
    rulesEvaluated.push({
      rule: 'free-design-specified',
      itemId: def.id,
      decision: entry.state,
      reason: entry.reason,
      evidence: spec.designId || null,
    });
  }
  const optionalItems = [];
  for (const def of [...(spec.optionalItems || [])].sort((a, b) => (a.id < b.id ? -1 : 1))) {
    const placed = placeWithFallback(model, isFree, def.anchor || {});
    if (!placed.ok) {
      rejected.push({ id: def.id, reason: placed.reason });
      continue;
    }
    optionalItems.push({
      id: def.id,
      kind: def.kind,
      label: def.label || def.id,
      position: [placed.x, placed.y, placed.z],
      enabledByDefault: def.enabledByDefault !== false,
      ruleId: 'free-design-optional',
      reason: '设计文件明确列出的可选陈设/招牌，可独立撤销',
    });
  }
  rulesEvaluated.push({
    rule: 'free-not-auto-fill',
    decision: 'enforced',
    reason: '未列入设计文件的物件不会自动生成',
  });
  exclusions.push('自由演绎只出现设计文件列出的条目；不自动补海、道口、铁路、店招、学校或送花任务');
  const weather = spec.weather || { default: 'clear', options: ['clear'] };
  return {
    mode,
    season,
    items,
    optionalItems,
    weather: { mode: weather.default || weather.options?.[0] || 'clear', options: weather.options || ['clear'] },
    exclusions,
    rulesEvaluated,
    rejected,
  };
}

export function buildDressingPlans({ model, rules, design, seed }) {
  const isFree = makeSiteChecker(model);
  const plans = {
    mapId: model.mapId,
    designId: design?.designId || null,
    seed,
    modes: { restoration: {}, free: {} },
  };
  for (const mode of ['restoration', 'free']) {
    for (const season of ['spring', 'summer']) {
      plans.modes[mode][season] = planForSeason({ model, rules, design, mode, season, seed, isFree });
    }
  }
  return plans;
}
