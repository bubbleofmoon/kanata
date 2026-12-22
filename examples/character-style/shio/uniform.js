import {
  PI,
  TAU,
  sin,
  cos,
  sqrt,
  max,
  min,
  abs,
  pow,
  mix,
  blend,
  tint,
  smooth,
  sample,
  pin,
  between,
} from './mesh.js';
import { limbs } from './limbs.js';

const night = 0x242340,
  blue = 0x33406b,
  frost = 0xf5f2f1,
  lilac = 0xabaacc;
const gold = 0xe9b167,
  mint = 0x58e7de,
  plum = 0x682942,
  teal = 0x008993;
const bodice = [
  [100, 14.9, 10.41, 0, -0.35],
  [104, 13.68, 9.9, 0, -0.34],
  [109, 11.9, 9.08, 0, 0],
  [113, 11.84, 8.92, 0, 0.07],
  [118, 12.96, 9.43, 0, 0],
  [122, 14.03, 9.89, 0, 0.17],
  [126.5, 15.3, 11.13, 0, 0.89],
  [130, 15.7, 11.37, 0, 1.44],
  [133.6, 15.36, 10.69, 0, 0.96],
  [138, 16.78, 9.4, 0, 0.1],
  [141.53, 17.91, 8.17, 0, -0.2],
  [143.38, 14.1, 7.17, 0, -0.13],
  [145, 7.66, 5.29, 0, 0.0],
  [145.9, 4.88, 4.65, 0, -0.1],
];
export function backWeight(y) {
  return y > 116 ? pin('Spine', 'Chest', y, 123, 7) : pin('Hips', 'Spine', y, 108, 6);
}
export function bodicePoint(a, t, gap = 0) {
  const [y, r, d, , z] = sample(bodice, t);
  const x = sin(a) * (r + gap);
  const round = 1.28 * pow(sin(3 * a), 2) * Math.exp(-(((y - 130) / 5.96) ** 2)) * smooth(0.2, 0.86, cos(a));
  const edge = 0.3 * sin(5 * a + 1.45 * y) * Math.exp(-(((y - 115) / 5.31) ** 2));
  return [x, y, z + cos(a) * (d + gap) + round + edge];
}
function corsage(g, m) {
  g.loft(
    m.skin,
    'Neck',
    0xffdbcb,
    [
      [141, 5.73, 5.13],
      [146, 4.5, 4.48],
      [152.63, 3.92, 4.05],
      [156, 4.68, 4.82],
    ],
    {
      n: 40,
      warp: (x, y, z) => [
        x,
        y,
        z,
        blend(0xffdfd0, 0xd28081, smooth(147, 152, y) * 0.65),
        pin('Neck', 'Head', y, 152, 4),
      ],
    }
  );
  g.grid(
    m.light,
    'Chest',
    72,
    46,
    (u, t) => {
      const a = u * TAU,
        [x, y, z] = bodicePoint(a, t);
      let shade = blend(frost, lilac, 0.21 + 0.58 * smooth(127, 120, y) + 0.26 * sin(2.5 * a) ** 4);
      shade = blend(shade, 0x7b7796, 0.42 * smooth(137, 142, y));
      return [x, y, z, tint(shade, 0.945 + 0.05 * cos(a * 12)), backWeight(y)];
    },
    true
  );
  // Independently cut navy panels follow the same shaped bodice. All trim inherits the panel weights.
  function panel(mat, base, f, gap = 0.244, res = 17) {
    g.grid(mat, 'Chest', res, 24, (u, v) => {
      const [a, t] = f(u, v),
        [x, y, z] = bodicePoint(a, t, gap);
      const col = typeof base === 'function' ? base(u, v, a, t) : base;
      return [x, y, z, col, backWeight(y)];
    });
  }
  for (const s of [-1, 1]) {
    const bounds = (t) => s * (1.14 - 0.41 * sin(t * PI) - 0.14 * t);
    const side = (u, v) => [mix(bounds(v), s * (PI + 0.02), u), 0.1 + v * 0.78];
    panel(m.trim, (u, v, a) => blend(0x172039, 0x414470, 0.13 + 0.64 * cos(4 * a + v * 2) ** 2), side);
    for (const [bias, w, col] of [
      [0, 0.051, gold],
      [0.09, 0.03, 0x66d7d8],
      [0.16, 0.014, 0xebded2],
    ]) {
      panel(m.metal, col, (u, v) => [bounds(v) + s * (bias + u * w), 0.1 + v * 0.78], 0.34, 3);
    }
    const edge = (u, v) => [s * (0.326 + u * 0.052 + 0.08 * cos(PI * v * 1.3)), 0.18 + v * 0.46];
    panel(m.trim, 0x897e9d, edge, 0.15, 3);
    panel(m.trim, frost, (u, v) => edge(u * 0.6, v), 0.18, 3);
    // Crossing ribbons of the plotting harness
    const strap = (u, v) => [s * (0.117 + 1.21 * v + u * 0.191), 0.111 + v * 0.327 + 0.031 * u];
    panel(m.trim, night, strap, 0.46, 10);
    for (const e of [0, 0.92]) panel(m.metal, gold, (u, v) => strap(e + u * 0.08, v), 0.501, 2);
  }
  // High collar and velvet under-yoke
  g.grid(
    m.trim,
    'Chest',
    56,
    16,
    (u, v) => {
      const a = u * TAU,
        t = mix(0.51 + 0.34 * pow(abs(sin(a * 0.5)), 0.74), 1, v),
        [x, y, z] = bodicePoint(a, t, 0.39);
      return [x, y, z, blend(blue, night, abs(sin(a * 3.5)) + 0.27 * v), backWeight(y)];
    },
    true
  );
  g.loft(
    m.cloth,
    'Neck',
    night,
    [
      [141, 7.38, 6.7],
      [144, 6.08, 5.73],
      [146, 5.39, 5.1],
      [149, 5.32, 4.96],
      [149.59, 5.37, 4.98],
      [149.61, 4.24, 4.26],
    ],
    { n: 42 }
  );
  for (const [y, r, z, col, h] of [
    [148.94, 5.54, 5.16, gold, 0.29],
    [147.18, 5.58, 5.24, teal, 0.86],
    [143.8, 6.42, 5.91, gold, 0.21],
  ]) {
    g.loft(
      m.trim,
      'Neck',
      col,
      [
        [y, r, z],
        [y + h, r - 0.06, z - 0.06],
      ],
      { k: 2 }
    );
  }
  for (let i = -3; i <= 3; i++) {
    const a = i * 0.433;
    g.egg(m.metal, 'Neck', gold, 5.55 * sin(a), 147.61, 5.28 * cos(a), 0.18, 0.18, 0.18, 9);
  }
  // Overlapping lapels with an enamel line, an inset and a topstitched edge
  for (const s of [-1, 1]) {
    const lapel = [
      [1.27, 132.72, 13.23, 1.44, 132.53, 13.3],
      [3.05, 137.5, 11.32, 6.81, 136.13, 11.96],
      [4.66, 141.12, 8.57, 11.82, 139.82, 8.01],
      [5.9, 144.18, 5.12, 10.8, 142.39, 6.42],
      [6.44, 145.08, 2.26, 13.84, 142.46, 2.71],
      [6.18, 144.8, -2.96, 14.23, 141.79, -3.35],
      [4.98, 145.51, -5.35, 12.2, 140.72, -7.68],
    ].map(([x, y, z, w, h, d]) => [s * x, y, z, s * w, h, d]);
    g.band(m.trim, 'Chest', frost, lapel, {
      n: 12,
      bow: 0.32,
      shade: (u, t) => blend(0xfff8ef, 0x939bc9, 0.17 + 0.21 * cos(t * 9) + 0.22 * u),
    });
    for (const [edge, w, col, mat] of [
      [1, 0.18, gold, m.metal],
      [0.77, 0.122, 0x30406a, m.trim],
      [0.69, 0.06, 0x00999d, m.trim],
      [0, 0.12, 0x8e7895, m.trim],
    ]) {
      const p = lapel.map(([x, y, z, h, k, d]) => [mix(x, h, edge), mix(y, k, edge), mix(z, d, edge) + 0.41]);
      g.cord(mat, 'Chest', col, p, w);
    }
  }
  // Dome and layered mantle at the shoulders, lifted from the back to leave room for the hair
  for (const s of [-1, 1]) {
    const joint = s > 0 ? 'L' : 'R',
      arm = 'UpperArm' + joint;
    const shell = (a, v, off = 0) => {
      const q = sin(a),
        p = cos(a);
      const r = 4.94 + 17.77 * pow(v, 0.88) + off;
      const y =
        146.79 - 3.05 * v - 7.4 * pow(v, 4) - 2.28 * sin(PI * v) * q * q - 4.1 * max(0, -q) * v + 1.5 * s * q * v;
      return [s * r * p, y, (4.87 + 7.31 * v + off) * q, between('Chest', arm, 0.72 * smooth(0.45, 1, v) * p * p)];
    };
    for (const [v0, v1, col] of [
      [0, 1, night],
      [0.21, 0.86, 0x2c3761],
      [0.897, 0.915, gold],
      [0.942, 0.97, teal],
      [0.98, 1, gold],
    ]) {
      g.grid(col === gold ? m.metal : m.pleat, 'Chest', 38, col === night ? 12 : 5, (u, v) => {
        const a = mix(-1.43, 1.13, u),
          t = mix(v0, v1, v);
        const [x, y, z, j] = shell(a, t, col === night ? 0 : 0.17);
        const l = tint(col, 0.91 + 0.12 * sin(8 * a + v * 0.3));
        return [x, y + (col === night ? 0 : 0.18), z, l, j];
      });
    }
    for (const a of [1.122, -1.428]) {
      const points = Array.from({ length: 11 }, (_, i) => shell(a, i * 0.1, 0.17).slice(0, 3));
      g.cord(m.metal, (t) => between('Chest', arm, 0.72 * smooth(0.45, 1, t) * cos(a) ** 2), gold, points, 0.122);
    }
  }
}
function skirts(g, m) {
  // Pleats are in the mesh. The ridges, both hem lines and inner facing follow each other.
  const fold = (a, v, off = 0) => {
    const p = a * 24 - 0.29,
      crease = 0.72 * cos(p) - 0.23 * cos(2 * p) + 0.23 * sin(p);
    const edge = 71 + 2.21 * cos(3 * a + 0.22) - 2.55 * sin(a) - 6.64 * pow(1 - cos(a), 1.2) * 0.5;
    const y = mix(edge, 106.8, v);
    const flare = pow(1 - v, 1.34),
      d = crease * 1.07 * (1 - 0.91 * v);
    return [sin(a) * (14.56 + 11.65 * flare + off + d), y, (10.2 + 8.87 * flare + off + d) * cos(a) - 2.5 * flare];
  };
  g.grid(
    m.pleat,
    'Hips',
    192,
    14,
    (u, v) => {
      const a = u * TAU;
      const col = blend(0x182040, 0x46507c, smooth(-0.82, 0.73, cos(24 * a - 0.29)) * 0.84);
      return [...fold(a, v), blend(col, night, smooth(0.42, 0.96, v) * 0.85)];
    },
    true
  );
  for (const [t, h, col] of [
    [0.002, 0.018, 0x111b36],
    [0.023, 0.013, 0xd5b077],
    [0.072, 0.009, 0x74d3cb],
    [0.1, 0.032, 0x273357],
  ]) {
    g.grid(m.trim, 'Hips', 192, 2, (u, v) => [...fold(u * TAU, t + v * h, 0.09), col], true);
  }
  // An open, asymmetrically cut long coat. The hem is split in back and never follows the camera.
  for (const s of [-1, 1]) {
    const joint = s > 0 ? 'HemL' : 'HemR';
    function cloth(u, v, layer = 0) {
      const a = mix(0.55 + 0.48 * pow(1 - v, 1.7), PI - 0.08 - 0.24 * (1 - v), u);
      const h = 67 - (s > 0 ? 23 : 16) * sin(PI * u) - 18 * u + 3 * sin(4 * PI * u) - 3 * s;
      const y = mix(h, 106.72, v);
      const r = pow(1 - v, 1.28);
      const f = sin(a * 8 + 2 * v) * r * 1.33 + layer;
      const x = s * sin(a) * (14.24 + 21 * r + 2.3 * sin(PI * v) + f) + s * 0.37;
      const z = (11.04 + 20.12 * r + f) * cos(a) - r * 6.49;
      return [x, y, z, between('Hips', joint, smooth(0.82, 0.33, v))];
    }
    for (const [u0, u1, t0, t1, col, gap] of [
      [0, 1, 0, 1, 0x284d75, 0],
      [0.034, 0.972, 0.05, 1, 0xeeeefa, 0.16],
      [0, 0.02, 0, 1, gold, 0.29],
      [0.098, 0.117, 0.04, 1, teal, 0.32],
      [0.95, 0.965, 0, 1, gold, 0.32],
      [0, 1, 0.023, 0.039, gold, 0.32],
      [0.102, 0.971, 0.07, 0.09, 0x589fae, 0.36],
    ]) {
      g.grid(col === gold ? m.metal : m.pleat, 'Hips', u1 - u0 > 0.2 ? 48 : 4, t1 - t0 > 0.2 ? 18 : 3, (t, w) => {
        const u = mix(u0, u1, t),
          v = mix(t0, t1, w);
        const [x, y, z, j] = cloth(u, v, gap);
        const dye =
          col === 0xeeeefa ? blend(0xf7f4f2, 0x50a9bd, 0.81 * smooth(0.39, 0.03, v) + 0.25 * cos(u * 22 + v)) : col;
        return [x, y, z, dye, j];
      });
    }
    for (let i = 0; i < 3; i++) {
      const line = Array.from({ length: 20 }, (_, k) => {
        const u = 0.17 + (0.73 * k) / 19;
        return cloth(u, 0.12 + 0.031 * i + 0.045 * sin(2 * PI * u + i * 0.58), 0.59).slice(0, 3);
      });
      g.cord(m.metal, joint, gold, line, 0.13, { k: 26, n: 5 });
    }
  }
  // A layered curved waist strap with two raised edges.
  for (const [at, h, r, d, col, mat] of [
    [103, 6.3, 15.1, 11, night, m.leather],
    [102.88, 0.36, 15.32, 11.21, gold, m.metal],
    [108.82, 0.4, 15.22, 11.23, gold, m.metal],
    [104.4, 2.91, 15.48, 11.38, 0x395174, m.trim],
  ]) {
    g.grid(
      mat,
      'Hips',
      64,
      4,
      (u, v) => {
        const a = TAU * u,
          y = at + h * v - 2.36 * sin(a + 0.34);
        const ease = 0.95 * smooth(103, 110, y);
        return [(r - ease) * sin(a), y, (d - 0.74 * ease) * cos(a), col, backWeight(y)];
      },
      true
    );
  }
  for (let j = 0; j < 22; j++) {
    const a = (j * TAU) / 22;
    g.egg(m.metal, 'Hips', gold, 15.52 * sin(a), 105.81 - 2.36 * sin(a + 0.34), 11.43 * cos(a), 0.24, 0.27, 0.24, 8);
  }
}
export function uniform(g, m) {
  corsage(g, m);
  skirts(g, m);
  limbs(g, m);
}
