// Horizontal units are metres, origin is the crossing, x east and z south.
// Keep the local projection and the five road profile samples compatible
// with the archived demo, including its small grid convergence correction.
import osm from '../data/kamakura.json' with { type: 'json' };
import terrain from '../data/terrain.json' with { type: 'json' };
import city from '../data/plateau.json' with { type: 'json' };

export const clamp = (n, a = 0, b = 1) => Math.min(b, Math.max(a, n));
export const mix = (a, b, t) => a + (b - a) * t;
export const smooth = (v, lo, hi) => {
  const t = clamp((v - lo) / (hi - lo));
  return t * t * (3 - 2 * t);
};
export const origin = osm.origin,
  buildings = city.buildings;
export function local([lon, lat]) {
  const x = (lon - origin[0]) * 90945,
    z = (origin[1] - lat) * 110946;
  return [x - 0.0034 * z, z + 0.0034 * x];
}
export const features = osm.features.map((f) => ({ ...f, points: f.points.map(local) }));
const byId = (id) => features.find((f) => f.id === id).points;
export const path = osm.path.map(local);
export const lengths = (points) =>
  points.reduce(
    (s, p, i) => {
      if (i) s.push(s[i - 1] + Math.hypot(p[0] - points[i - 1][0], p[1] - points[i - 1][1]));
      return s;
    },
    [0]
  );
export const distances = lengths(path),
  length = distances.at(-1);
export function along(m) {
  const s = clamp(m, 0, length);
  const i = distances.findIndex((d, j) => j > 0 && s <= d);
  const f = (s - distances[i - 1]) / (distances[i] - distances[i - 1]);
  return path[i].map((v, k) => mix(path[i - 1][k], v, f));
}

function axis(points, index) {
  const sorted = points.slice().sort((a, b) => a[index] - b[index]);
  return (v) => {
    let i = 1;
    while (i < sorted.length - 1 && sorted[i][index] < v) i++;
    const a = sorted[i - 1],
      b = sorted[i];
    return mix(a[1 - index], b[1 - index], (v - a[index]) / (b[index] - a[index]));
  };
}
export const road = byId(165632713)
  .filter(([, z]) => z >= -199 && z <= 12)
  .reverse();
export const center = axis(road, 1);
export const rail = byId(1080901865).slice().reverse();
export const highway = byId(379988026);
export const coast = byId(130990598);
export const railZ = axis(rail, 0),
  coastZ = axis(coast, 0),
  highwayZ = axis(highway, 0);
export const railAngle = (x) => -Math.atan2(railZ(x + 0.5) - railZ(x - 0.5), 1);
export const tangent = (z) => Math.atan2(center(z + 0.3) - center(z - 0.3), 0.6);
const raster = terrain.decimetres;
export function sample(x, z) {
  const u = clamp((x - terrain.xmin) / terrain.step, 0, raster[0].length - 1.001);
  const v = clamp((z - terrain.zmin) / terrain.step, 0, raster.length - 1.001);
  const i = Math.floor(u),
    j = Math.floor(v);
  let n = 0,
    weight = 0;
  for (let dy = 0; dy <= 1; dy++)
    for (let dx = 0; dx <= 1; dx++) {
      const h = raster[j + dy][i + dx];
      if (h == null) continue;
      const w = (1 - Math.abs(u - i - dx)) * (1 - Math.abs(v - j - dy));
      n += h * w;
      weight += w;
    }
  return weight < 1e-8 ? null : n / (10 * weight);
}
export const nodes = path.map(([x, z], i) => ({ x, z, h: sample(x, z), m: distances[i] }));
export const trackBed = 10.27;
const grades = nodes.map(({ z, h }) => [z, h]);
for (const [x, z] of road) if (z < path[0][1] - 0.02) grades.push([z, sample(x, z)]);
grades.push([-2, trackBed], [0, trackBed]);
const profile = axis(grades, 0);
export function grade(z) {
  return z >= -2 ? trackBed : profile(z);
}
export function route(m) {
  const [x, z] = along(m);
  return { x, z, y: grade(z), m: clamp(m, 0, length) };
}
export function crossSection(x, z) {
  const a = railZ(x),
    c = coastZ(x),
    road = highwayZ(x);
  // Existing grid covers the coastal road and sand. Blend to sea level only
  // on the narrow strip between its last land sample and the mapped shoreline.
  const h = sample(x, z);
  if (z >= c) return -0.22;
  if (z > road + 5.1) {
    const beach = h ?? mix(2.5, 0.06, clamp((z - road - 7) / (c - road - 7)));
    return mix(beach, -0.22, smooth(z, c - 6, c));
  }
  if (z > a - 2.47) {
    const hi = sample(x, road) ?? 10.3;
    return mix(trackBed, hi, smooth(z, a + 2.24, road - 3.8));
  }
  return h ?? grade(z);
}
export const widths = {
  tertiary: 5.6,
  service: 3.45,
  residential: 4.1,
  unclassified: 4.34,
  footway: 1.54,
  steps: 1.65,
  pedestrian: 1.82,
  path: 1.3,
};
export const branches = features.filter((f) => f.type === 'road' && widths[f.kind] && f.id !== 165632713);
const segments = [];
for (const { id, kind, points } of branches) {
  for (let j = 1; j < points.length; j++) {
    const [x, z] = points[j - 1],
      [ex, ez] = points[j];
    if (Math.min(x, ex) > 130 || Math.max(x, ex) < -130 || Math.min(z, ez) > 28 || Math.max(z, ez) < -200)
      continue;
    const dx = ex - x,
      dz = ez - z,
      L = Math.hypot(dx, dz);
    if (L < 0.1) continue;
    segments.push({ id, x, z, dx, dz, L, w: widths[kind] / 2 });
  }
}
export function gap(x, z) {
  let best = Infinity;
  for (const s of segments) {
    const u = x - s.x,
      v = z - s.z;
    const t = clamp((u * s.dx + v * s.dz) / (s.L * s.L));
    best = Math.min(best, Math.sqrt((u - t * s.dx) ** 2 + (v - t * s.dz) ** 2) - s.w);
  }
  return best;
}
// Crossfall and retaining cuts apply only around the street, so hills,
// parcel levels and terraces beyond it remain tied to the terrain grid.
export function ground(x, z) {
  const dz = z - railZ(x),
    v = crossSection(x, z);
  if (dz >= -2.47) return v;
  const d = Math.abs(x - center(z));
  const h = mix(v, trackBed, smooth(dz, -4.6, -2.47));
  return mix(grade(z), h, smooth(d, 4.26, 6.15));
}
export function openEdge(s, z, r = 0.48) {
  return z > -9.8 || gap(center(z) + s * 4.29, z) < r;
}
export function nearBuilding(x, z, margin = 0.2) {
  return footprints.some(
    (box) => x > box.x0 - margin && x < box.x1 + margin && z > box.z0 - margin && z < box.z1 + margin
  );
}
const footprints = buildings.map((b) => {
  const xs = b.footprint.map((p) => p[0]),
    zs = b.footprint.map((p) => p[1]);
  return { x0: Math.min(...xs), x1: Math.max(...xs), z0: Math.min(...zs), z1: Math.max(...zs) };
});
