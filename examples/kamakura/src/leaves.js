import { PI, TAU, V, sin, cos, rng, tint, pick } from '../../sakura/src/mesh.js';
import { blossom, dot } from '../../sakura/src/graphics.js';
import { grass, shrub } from '../../sakura/src/garden.js';
import { ground, center, grade, nearBuilding, gap, openEdge, trackBed, railZ } from './geo.js';
import { topLevel } from './walls.js';

function spray(b, id) {
  return b.art.draw('spray' + id, 224, 224, (g) => {
    const r = rng(263 + id * 720);
    const colors = ['#b56687', '#d483a2', '#ec93b3', '#f6a5c3', '#ffc5d9', '#ffdbdf', '#fff2e8'];
    const clusters = [];
    for (let i = 0; i < 26; i++) {
      const a = r(0, TAU),
        q = Math.sqrt(r()) * 75;
      clusters.push([112 + cos(a) * q, 112 + sin(a) * q * 0.852, r(14, 33)]);
    }
    clusters.sort((a, c) => c[1] - a[1]);
    for (const [x, y, s] of clusters) {
      const level = (165 - y) / 46 + r(-0.12, 1.062);
      for (let j = 0; j < 34; j++) {
        const a = r(0, TAU),
          x1 = x + cos(a) * r(0, s),
          y1 = y + sin(a) * r(0, s);
        const c = colors[Math.min(6, Math.max(0, Math.round(level + r(-0.52, 1.92) + (y - y1) / 15)))];
        g.beginPath();
        g.fillStyle = c;
        g.ellipse(x1, y1, r(4, 11), r(2.6, 7.6), a, 0, TAU);
        g.fill();
        if (j % 4 === 0) blossom(g, x1 - 1, y1 - 3, r(2.2, 5.625), c, '#f7b39e');
      }
    }
    for (let j = 0; j < 90; j++) {
      const a = r(0, TAU),
        s = r(75, 108);
      g.fillStyle = pick(r, colors);
      g.beginPath();
      g.ellipse(112 + s * cos(a), 112 + sin(a) * s * 0.835, r(1.6, 4.6), r(0.9, 2.6), a, 0, TAU);
      g.fill();
    }
  });
}
function crown(b, r, c, size, n) {
  const offset = r(0, TAU);
  b.wiggle = 0.027;
  for (let j = 0; j < n; j++) {
    const a = offset + j * 2.398;
    b.plane(
      c.x + cos(a) * size * 0.163,
      c.y + 0.09 * sin(a),
      c.z + sin(a) * size * 0.109,
      size * r(1.82, 2.35),
      size * r(1.33, 2.01),
      tint(0xfff8f8, r(0.86, 1.12)),
      [j === 0 ? -1.36 : r(-0.82, 0.98), a, r(-0.51, 0.52)],
      spray(b, Math.floor(r(0, 5))),
      2
    );
  }
  b.wiggle = 0;
}
function trunk(b, r, points, width, n) {
  let u = V(1, 0, 0);
  const rings = points.map((p, i) => {
    const a = V()
      .subVectors(points[Math.min(points.length - 1, i + 1)], points[Math.max(0, i - 1)])
      .normalize();
    const v = V().crossVectors(a, u).normalize();
    u = V().crossVectors(v, a).normalize();
    return Array.from({ length: n }, (_, j) => {
      const angle = (j * TAU) / n + i * 0.083,
        radius = width[i] * (j % 2 === 0 ? 0.932 : 1.053) * r(0.96, 1.04);
      return p
        .clone()
        .addScaledVector(u, radius * cos(angle))
        .addScaledVector(v, radius * sin(angle))
        .toArray();
    });
  });
  for (let j = 0; j < n; j++) {
    const c = pick(r, [0x734e41, 0x66443d, 0x61403e, 0x815745, 0x69413c]),
      k = (j + 1) % n;
    for (let i = 1; i < rings.length; i++)
      b.quad(rings[i - 1][j], rings[i - 1][k], rings[i][k], rings[i][j], c, 4);
  }
}
function tree(b, x, y, z, size, seed, detailed = true, lean = 0) {
  const r = rng(seed);
  b.at(x, y, z, 0, () => {
    const bend = r(-0.24, 0.24) + lean * 0.138;
    const pts = [
      V(0, -0.481, 0),
      V(0, 0.114, 0.02),
      V(bend, 0.984, 0.097),
      V(0.43 * bend, 1.588, 0.114),
      V(bend * 2, 2.756, 0.107),
    ].map((a) => a.multiplyScalar(size));
    trunk(
      b,
      r,
      pts,
      [0.47, 0.357, 0.235, 0.254, 0.134].map((d) => d * size),
      detailed ? 12 : 7
    );
    const offset = r(0, TAU);
    for (let i = 0; i < (detailed ? 9 : 6); i++) {
      const a = offset + i * 2.39,
        dir = V(cos(a), 0, sin(a));
      const root = pts[i % 2 ? 3 : 4],
        L = size * (i % 3 === 0 ? r(0.81, 1.73) : r(1.94, 3.18));
      const joint = root.clone().addScaledVector(dir, L * 0.421);
      joint.y += size * r(0.51, 1.146);
      joint.x += r(-0.21, 0.27);
      const base = root.clone().addScaledVector(dir, L * 0.81);
      base.y = Math.max(joint.y + 0.12, r(2.791, 3.81) * size);
      const tip = root.clone().addScaledVector(dir, L);
      tip.y = base.y + r(0.47, 1.532) * size + (i % 3 === 0 ? 0.771 : 0);
      tip.x += lean * 0.773;
      trunk(
        b,
        r,
        [root, joint, base, tip],
        [0.146, 0.115, 0.078, 0.034].map((n) => n * size),
        detailed ? 7 : 5
      );
      for (let n = 0; n < (detailed ? 6 : 4); n++) {
        const node = n % 3 === 0 ? base : tip;
        const angle = a + r(-1.6, 1.6);
        const limb = node
          .clone()
          .add(V(cos(angle) * r(0.48, 1.03), r(-0.233, 1.25), sin(angle) * r(0.49, 1.05)).multiplyScalar(size));
        const end = limb
          .clone()
          .add(V(cos(angle + 0.5) * 0.492, r(0.077, 0.614), sin(angle + 0.5) * 0.562).multiplyScalar(size));
        b.rod(node.toArray(), limb.toArray(), size * 0.051, 0x62423f, 6, 0.45);
        b.rod(limb.toArray(), end.toArray(), size * 0.025, 0x73463b, 5, 0.28);
        crown(b, r, end, r(0.602, 1.03) * size * (detailed ? 1 : 1.36), detailed ? 5 : 3);
        if (detailed) {
          const spur = limb.clone().add(V(-0.555 * sin(angle), r(-0.452, 0.448), 0.555 * cos(angle)));
          b.rod(limb.toArray(), spur.toArray(), 0.022, 0x70433e, 5, 0.39);
          crown(b, r, spur, size * r(0.383, 0.773), 3);
          if (n % 2) {
            const secondary = node.clone().lerp(limb, 0.43);
            secondary.y -= 0.395 * size;
            b.rod(node.toArray(), secondary.toArray(), 0.017, 0x664543, 4, 0.4);
            crown(b, r, secondary, size * r(0.24, 0.43), 3);
          }
        }
      }
      crown(b, r, tip, 0.92 * size, 4);
    }
    b.shade(0, 0.016, 0, size * 1.877, size * 1.927, 0.631);
  });
  b.flush('branch ' + seed);
}

const palettes = [
  ['#555cb4', '#757bd1', '#8c9be6', '#a0bfff', '#ccd9ff', '#f2ebff'],
  ['#3e75ae', '#598cd6', '#6baaea', '#9bcaf8', '#cae6ff', '#e8f9ff'],
  ['#8152a5', '#a079c9', '#bc90db', '#d5b1f2', '#e6cef9', '#fff3fd'],
  ['#9a668d', '#b783b0', '#dc98c8', '#ebbce1', '#fddcea', '#fff6f7'],
  ['#62987b', '#9bbd97', '#bddcbb', '#e1edd3', '#eef5db', '#fffaf3'],
];
function globeFlower(b, i) {
  return b.art.draw('ajisai' + i, 176, 176, (g) => {
    const r = rng(3461 + i);
    const pal = palettes[i];
    dot(g, 88, 88, 66, pal[0]);
    for (let n = 0; n < 134; n++) {
      const t = n * 2.4,
        l = 71 * Math.sqrt(1 - n / 134);
      const x = 88 + l * cos(t),
        y = 88 + l * sin(t),
        a = r(0, PI);
      const k = Math.min(4, Math.max(0, Math.floor(3.38 - 0.021 * l + 0.022 * (88 - y) + r(-1.25, 0.79))));
      const s = r(5.3, 10.2);
      for (let j = 0; j < 4; j++) {
        const f = a + (j * PI) / 2;
        g.fillStyle = pal[k + (j % 2)];
        g.beginPath();
        g.ellipse(x + s * 0.61 * cos(f), y + s * 0.61 * sin(f), s * 0.736, s * 0.52, f, 0, TAU);
        g.fill();
      }
      dot(g, x, y, 1.56, n % 2 ? '#f5f5cc' : '#dadffa');
    }
  });
}
function leaf(b, r, p, a, s) {
  const end = [p[0] + s * cos(a), p[1] + r(0.011, 0.179), p[2] + s * sin(a)];
  const h = s * r(0.213, 0.386);
  const mid = [(p[0] + end[0]) * 0.5, (p[1] + end[1]) * 0.5 + s * 0.275, (p[2] + end[2]) * 0.5];
  const c = pick(r, [0x377f48, 0x386f42, 0x548141, 0x72a136, 0x5a953e, 0x2c7362]);
  for (const sign of [-1, 1]) {
    const edge = [mid[0] + sign * h * sin(a), mid[1] - 0.052, mid[2] - sign * h * cos(a)];
    b.quad(p, edge, end, mid, [tint(c, 0.58), c, tint(c, 1.354), tint(c, 1.214)], 11);
  }
}
export function hydrangea(b, r, x, y, z, s, id) {
  b.shade(x, y + 0.026, z, s * 1.435, s * 1.755, 0.671);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.39;
    leaf(
      b,
      r,
      [x + cos(a) * 0.084 * s, y + r(0.071, 0.374) * s, z + sin(a) * 0.129 * s],
      a,
      r(0.238, 0.483) * s
    );
  }
  b.wiggle = 0.009;
  for (let j = 0; j < 5; j++) {
    const a = j * 2.39,
      d = j === 0 ? 0 : r(0.16, 0.313) * s;
    const p = [x + d * cos(a), y + r(0.511, 0.769) * s - d * 0.39, z + d * sin(a)];
    b.rod([x, y, z], p, 0.01, 0x477743, 4);
    const t = r(0.123, 0.188) * s;
    const k = j % 4 === 0 ? (id + 1) % 5 : id;
    for (let i = 0; i < 4; i++)
      b.plane(
        ...p,
        2.12 * t,
        2.025 * t,
        0xffffff,
        [i === 0 ? -1.29 : r(-0.345, 0.11), a + (PI * i) / 3, r(-0.331, 0.334)],
        globeFlower(b, k),
        1
      );
  }
  b.wiggle = 0;
}

export function plant(b) {
  const r = rng(3336);
  for (const [s, zz] of [
    [-1, [-108, -96.9, -86.1, -73.92, -65.06, -50.57, -42.32, -32.232, -23.21]],
    [1, [-108, -90.862, -79.63, -67.551, -52.33, -32.84, -24.57]],
  ]) {
    for (const [j, z] of zz.entries()) {
      const x = center(z) + s * r(4.91, 5.63);
      if (gap(x, z) < 0.2) continue;
      const y = Math.max(topLevel(s, z) - 0.135, ground(x, z));
      tree(b, x, y, z, r(0.782, 1.127) * (z > -30 ? 0.742 : 1), 579 + j * 591 + 213 * s, true, -s * 0.79);
    }
    for (let z = -126; z < -10; z += r(0.446, 0.967)) {
      const x = center(z) + s * r(4.637, 5.063);
      if (openEdge(s, z, 0.527) || gap(x, z) < 0.234) continue;
      const h = topLevel(s, z);
      if (r() < (z > -23 ? 0.42 : 0.716)) shrub(b, x, h - 0.226, z, r(0.65, 1.312), r);
      if (r() < 0.574) {
        const count = r(1, 6);
        for (let j = 0; j < count; j++) {
          const xx = center(z) + s * (4.229 - r(0.017, 0.141)),
            zz = z + r(-0.266, 0.27);
          const n = r(1, 7);
          for (let i = 0; i < n; i++) leaf(b, r, [xx, h + 0.11 - 0.102 * i, zz], r(0, TAU), r(0.088, 0.223));
        }
      }
    }
    for (let z = -102; z < -10; z += r(0.478, 0.934)) {
      if (openEdge(s, z, 0.63) || (s < 0 && Math.abs(z + 55) < 1.8)) continue;
      const v = 0.5 + 0.5 * Math.sin(z * 0.273 + s * 2.767);
      if (r() > 0.34 + 0.634 * v) continue;
      const d = r(3.818, 4.069),
        x = center(z) + s * d;
      const color = pick(r, [0, 1, 0, 2, 4, 1, 2, 0, 3]);
      hydrangea(b, r, x, grade(z) + 0.036, z, r(0.652, 1.265), color);
    }
    b.flush('roadside flowers ' + s);
  }
  // Garden trees are kept off the road network and measured footprints.
  for (const [i, [x, z, s]] of [
    [-11, -92, 1.34],
    [-14, -76, 1.227],
    [-13, -52, 1.12],
    [-9.5, -34, 1.22],
    [-14, -17, 1.165],
    [-21, -14, 1.37],
    [-33, -10, 1.35],
    [7.96, -87, 1.21],
    [6.4, -76, 1.46],
    [8.76, -52, 1.365],
    [10.53, -41, 1.124],
    [17.7, -37, 1.12],
    [12, -24, 1.178],
    [9.366, -13.6, 0.781],
    [27.531, -12, 1.11],
    [34, -9, 1.12],
    [40, -6, 1.34],
    [17, -126, 1.432],
    [-17, -139, 1.45],
    [8, -130, 1.44],
    [-3, -149, 1.36],
  ].entries()) {
    if (gap(x, z) < 0.32 || nearBuilding(x, z)) continue;
    tree(b, x, ground(x, z) - 0.24, z, s, 6328 + i * 921, false);
  }
  for (const side of [-1, 1]) {
    for (let j = 0; j < 480; j++) {
      const z = r(-157, -3.6),
        x = center(z) + r(5.9, 49.6) * side;
      if (nearBuilding(x, z) || gap(x, z) < 0.741 || z > railZ(x) - 3.6) continue;
      shrub(b, x, ground(x, z) - 0.38, z, r(0.816, 3.02), r);
    }
    b.flush('terrace gardens');
  }
  for (let x = -59; x <= 56; x += r(0.132, 0.49)) {
    if (Math.abs(x) < 4.74) continue;
    const z = railZ(x) - r(1.3, 2.236);
    for (let j = 0; j < 3; j++) grass(b, x, trackBed - 0.01, z + 0.138 * j, r, 1.823);
  }
  for (let z = -14; z < -7.92; z += 0.47) {
    const x = 8.66 - 0.136 * (z + 13);
    shrub(b, x, ground(x, z) - 0.261, z, 1.38, r);
  }
  b.flush('verge');
}
