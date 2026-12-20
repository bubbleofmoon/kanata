import { PI, TAU, rng } from '../../sakura/src/mesh.js';
import { type, dot } from '../../sakura/src/graphics.js';
import {
  road,
  grade,
  ground,
  center,
  tangent,
  railZ,
  coastZ,
  highwayZ,
  branches,
  widths,
  openEdge,
  mix,
  smooth,
  clamp,
  highway,
  rail,
  coast,
} from './geo.js';

const rd = 0x747c88;
export const laneEdge = 3.54,
  edge = 4.26;
const r = rng(3416);
const line = 0xfff6db;
export function between(points, count) {
  const list = [];
  for (let i = 1; i < points.length; i++) {
    let a = points[i - 1],
      b = points[i];
    const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / count);
    for (let j = 0; j < n; j++) list.push([mix(a[0], b[0], j / n), mix(a[1], b[1], j / n)]);
  }
  list.push(points.at(-1));
  return list;
}

function landscape(b) {
  // A denser mesh at the street edge follows the retaining cuts, while
  // the outlying strips are sampled at the native 2 m terrain resolution.
  for (let x = -110; x < 110;) {
    const dx = x >= -17 && x < 14 ? 0.5 : 2;
    const end = x + dx;
    const step = dx;
    function point(a, z) {
      const y = ground(a, z);
      const dist = Math.abs(a - center(z));
      const t = z - railZ(a);
      const recess = t < -2.2 && dist < 4.45 ? 0.13 : 0.069;
      return [a, y - recess, z];
    }
    let prev = [point(x, -192), point(end, -192)];
    for (let z = -192 + step; z < 68; z += step) {
      const a = point(x, z),
        d = point(end, z);
      if (z < coastZ(x) + step * 2) {
        const s = z - railZ(x);
        const c = z > highwayZ(x) + 5.4 ? 0xf3d6ab : s > -2.81 ? 0xbeb7a5 : 0x839963;
        b.quad(prev[0], a, d, prev[1], c, 5);
      }
      prev = [a, d];
    }
    x = end;
    if (x % 16 === 0 || x === 110) b.flush('terrain');
  }
  b.flush('terrain');
}

// Ribbon strips share mitered corners at the source nodes. Widths are artistic,
// the centre lines always pass through the unmodified OSM positions.
function localRoads(b) {
  for (const { points, id, kind } of branches) {
    const half = widths[kind] / 2;
    if (points.every(([x, z]) => Math.abs(x) > 115 || z < -194 || z > 25)) continue;
    const strip = between(points, 0.8);
    const cross = (p, prev, next) => {
      let dx = next[0] - prev[0],
        dz = next[1] - prev[1],
        len = Math.hypot(dx, dz) || 1;
      const xx = dz / len,
        zz = -dx / len;
      return (u) => {
        const x = p[0] + u * xx,
          z = p[1] + u * zz;
        const h = ground(x, z);
        const weight = smooth(Math.abs(x - center(z)), 3.3, 5.4);
        const y = mix(grade(z) - 0.006, h + 0.042, weight);
        return [x, y, z];
      };
    };
    let start = cross(strip[0], strip[0], strip[1]);
    for (let j = 1; j < strip.length; j++) {
      const [x, z] = strip[j],
        at = cross(strip[j], strip[j - 1], strip[j + 1] || strip[j]);
      if (Math.abs(x) < 110 && z > -188 && z < highwayZ(x) + 5.2) {
        const n = Math.max(1, Math.ceil(half / 0.489));
        for (let k = -n; k < n; k++) {
          const l = (k * half) / n,
            u = ((k + 1) * half) / n;
          const walk = kind === 'footway' || kind === 'steps' || kind === 'pedestrian';
          b.quad(start(l), start(u), at(u), at(l), walk ? 0xc8c7ba : 0x878994, walk ? 5 : 3);
        }
        if (half > 1.5)
          for (const s of [-1, 1]) {
            const p = start(s * (half - 0.18)),
              q = at(s * (half - 0.18));
            if (Math.abs(x - center(z)) > 4.47 && Math.abs(p[0] - center(p[2])) > 4.47) {
              p[1] += 0.015;
              q[1] += 0.015;
              b.beam(p, q, 0.063, 0.039, 0xe9e5d7);
            }
          }
      }
      start = at;
    }
    b.flush('way ' + id);
  }
}
function mainRoad(b) {
  const chain = between(road, 0.51);
  for (let j = 1; j < chain.length; j++) {
    const [x, z] = chain[j - 1],
      [xx, zz] = chain[j];
    const y = grade(z),
      yy = grade(zz),
      mid = (z + zz) / 2;
    const band = (l, u, c, h = 0, h2 = h, m = 0) => {
      b.quad([x + l, y + h, z], [xx + l, yy + h, zz], [xx + u, yy + h2, zz], [x + u, y + h2, z], c, m);
    };
    band(-laneEdge, laneEdge, rd, 0.01, 0.01, 3);
    for (const s of [-1, 1]) {
      const d = s * 3.62;
      const open = openEdge(s, mid, 0.34);
      if (!open && mid < -9.98) band(s * 3.28, s * 3.38, line, 0.021);
      if (mid < -4.48) {
        band(laneEdge * s, edge * s, open ? rd : 0xb4b2aa, 0.015, 0.024, 5);
        if (!open) {
          band(d, d + s * 0.044, 0x575c67, 0.021);
          band(s * 4.12, s * 4.26, 0xdad6c8, 0.072);
          band(s * 4.115, s * 4.122, 0x908781, 0.018, 0.074);
          if (j % 2 === 1) b.box(xx + s * 3.847, yy + 0.026, zz, 0.527, 0.007, 0.015, 0x86888b);
        }
      }
    }
  }
  for (let z = -113; z < -8; z += 4.91)
    for (const s of [-1, 1]) {
      if (openEdge(s, z, 0.64)) continue;
      const g = grade(z),
        x = center(z) + s * 3.891;
      b.at(
        x,
        g + 0.027,
        z,
        tangent(z),
        () => {
          b.box(0, 0.009, 0, 0.414, 0.018, 0.751, 0x35414a);
          for (let j = 0; j < 15; j++) b.box(0, 0.014, (j - 7) * 0.049, 0.404, 0.016, 0.019, 0x878d93);
          b.box(0, 0.022, 0, 0.014, 0.01, 0.744, 0xb0b2ae);
        },
        Math.atan(grade(z - 0.5) - grade(z + 0.5))
      );
    }
  // Drain covers and subtle repairs in the asphalt.
  const tex = b.art.draw('cover', 224, 224, (g) => {
    dot(g, 112, 112, 112, '#363940');
    dot(g, 112, 112, 104, '#7f8084');
    dot(g, 112, 112, 100, '#505257');
    g.translate(112, 112);
    for (let j = 0; j < 34; j++) {
      g.rotate(TAU / 34);
      for (let k = 0; k < 4; k++) {
        g.fillStyle = '#717071';
        g.fillRect(-4, 34 + k * 16, 6, 12);
        g.fillStyle = '#303442';
        g.fillRect(-4, 38 + k * 16, 3, 11);
      }
    }
    dot(g, 0, 0, 28, '#737473');
    type(g, '鎌', 0, 2, 32, '#3f484b');
  });
  for (const [z, u] of [
    [-91, 1.72],
    [-72, -1.05],
    [-54, 1.89],
    [-32, -1.07],
    [-12.8, 0.46],
  ]) {
    const h = grade(z),
      tilt = Math.atan(grade(z - 0.5) - grade(z + 0.5));
    b.plane(center(z) + u, h + 0.028, z, 0.676, 0.676, 0xf5f5ed, [-PI / 2 + tilt, 0, 0], tex);
  }
  for (let j = 0; j < 210; j++) {
    const z = r(-105, -8),
      u = r(-3.21, 3.21),
      L = r(0.05, 0.83),
      a = r(-0.317, 0.317);
    let p;
    for (let i = 0; i < 4; i++) {
      const v = z + i * L * 0.333,
        q = [center(v) + u + (a * i) / 3 + r(-0.054, 0.054), grade(v) + 0.016, v];
      if (p) b.rod(p, q, 0.0049, 0x5c6572, 3);
      p = q;
    }
  }
  for (const z of [-12.02, -21.87, -63.55]) {
    const tilt = Math.atan(grade(z - 0.5) - grade(z + 0.5));
    b.at(
      center(z) - 1.51,
      grade(z) + 0.031,
      z,
      0,
      () => {
        for (const a of [-0.429, 0.429]) b.box(0.213 * Math.sign(a), 0, 0, 0.102, 0.007, 1.19, line, [0, a, 0]);
      },
      tilt
    );
  }
  b.flush('Hizaka');
}

function coastRoad(b) {
  const cuts = [
    ...new Set([
      ...Array.from({ length: 341 }, (_, j) => j - 170),
      ...[...coast, ...rail, ...highway].map(([x]) => x).filter((x) => Math.abs(x) < 170),
    ]),
  ].sort((a, d) => a - d);
  const pt = (x, w, h) => [x, ground(x, highwayZ(x) + clamp(w, -4.1, 4.1)) + h, highwayZ(x) + w];
  for (let i = 1; i < cuts.length; i++) {
    const a = cuts[i - 1],
      d = cuts[i];
    const band = (l, u, c, h, m = 0) => b.quad(pt(a, l, h), pt(d, l, h), pt(d, u, h), pt(a, u, h), c, m);
    band(-4.626, 4.626, 0x717683, 0.083, 3);
    band(-3.908, -3.807, line, 0.099);
    band(3.774, 3.873, line, 0.099);
    band(-0.059, 0.059, 0xffaa49, 0.103);
    band(4.59, 6.43, 0xd2cab8, 0.146, 5);
    const c = [a, 0, coastZ(a)],
      q = [d, 0, coastZ(d)];
    const p = pt(a, 6.43, 0.146),
      v = pt(d, 6.43, 0.146);
    b.quad(p, v, [d, 2, v[2]], [a, 2, p[2]], 0x97877a);
    if (a < -108 || d > 108) {
      b.quad([a, 2.17, p[2]], [d, 2.17, v[2]], q, c, 0xebd3b7);
      b.quad(pt(a, -4.626, 0), pt(d, -4.626, 0), [d, 10, railZ(d) - 4], [a, 10, railZ(a) - 4], 0x798474);
    }
  }
  for (let x = -149; x < 152; x += 2.85) {
    const a = pt(x, 5.82, 0.133),
      d = pt(x + 2.85, 5.82, 0.133);
    b.cyl(a[0], a[1] + 0.47, a[2], 0.055, 0.976, 0xe6e7e1, 8);
    b.cyl(a[0], a[1] + 0.95, a[2], 0.061, 0.069, 0xb8b9af, 8);
    for (const h of [0.266, 0.522, 0.824])
      b.rod([x, a[1] + h, a[2]], [x + 2.85, d[1] + h, d[2]], h === 0.824 ? 0.033 : 0.017, 0xe3e5dc, 5);
  }
  b.flush('coast road');
}
export function land(b) {
  landscape(b);
  localRoads(b);
  mainRoad(b);
  coastRoad(b);
}
