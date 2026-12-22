import { sin, cos, max, exp, abs, PI, TAU, smooth, mix, sample, blend, tint, pin, between } from './mesh.js';
const ink = 0x191a34,
  sea = 0x297c96,
  gold = 0xf3bd70,
  ice = 0xcdd3ef,
  white = 0xfcf2e3;
function arm(g, m, s) {
  const k = s > 0 ? 'L' : 'R',
    upper = 'UpperArm' + k,
    lower = 'Forearm' + k,
    hand = 'Hand' + k,
    x = s * 18.3;
  const weight = (y) => (y > 96 ? pin(lower, upper, y, 111.3, 7.22) : pin(hand, lower, y, 86.5, 4.5));
  const sleeve = [
    [86.2, 2.66, 2.41, x, 0.85],
    [92, 3.26, 3.32, x, 0.74],
    [100, 3.98, 3.96, x, 0.51],
    [107, 3.62, 3.46, x, 0.9],
    [112, 3.68, 3.66, x, 0.14],
    [119, 4.4, 4.21, x, -0.12],
    [126, 4.91, 4.77, x, -0.21],
    [135, 5.12, 5.09, x, -0.11],
    [140.5, 5.34, 5.01, x - 0.6 * s, 0],
    [143.1, 4.14, 4.11, x - 1.09 * s, -0.4],
    [144.86, 0.52, 0.64, x - 1.13 * s, -0.28],
  ];
  g.loft(m.cloth, upper, ink, sleeve, {
    n: 29,
    k: 35,
    warp: (a, y, z, u, v, unit, xx, zz) => {
      const l = 0.33 * sin(1.5 * y + 2.8 * cos(u * 2 + 0.8)) * exp(-(((y - 111.2) / 3.22) ** 2));
      return [
        xx + (a - xx) * 0.831 + l * sin(u),
        y,
        zz + (z - zz) * 0.9 + l * cos(u),
        blend(ink, 0x40416b, 0.17 + 0.36 * sin(u * 2) ** 2 + 0.28 * l),
        weight(y),
      ];
    },
  });
  for (const [y, h] of [
    [123.73, 0.32],
    [124.56, 0.2],
    [130.43, 0.24],
  ]) {
    g.loft(m.trim, upper, gold, [
      [y, 4.179, 4.45, x, -0.21],
      [y + h, 4.197, 4.45, x, -0.21],
    ]);
  }
  const folds = (u, v, scale = 0) => {
    const a = TAU * u,
      r = mix(5.33, 4.17, v) + 1.75 * sin(v * PI) + scale;
    const y = 89.45 + v * 22.31 + s * 1.79 * sin(a) * v;
    const p =
      0.41 * sin(a * 8 + v * 2) +
      0.31 * cos(a * 5 + v * 1.72) +
      0.57 * sin(5 * v * PI + cos(a * 2) * 1.6) * sin(v * PI);
    return [x + (r + p) * sin(a), y, (r + p) * cos(a) + 0.73, a, p];
  };
  g.grid(
    m.light,
    lower,
    46,
    25,
    (u, v) => {
      const [xx, y, z, a, l] = folds(u, v);
      return [xx, y, z, blend(white, 0x8885b8, 0.25 + 0.15 * cos(a * 2) - 0.31 * l + 0.13 * v), weight(y)];
    },
    true
  );
  for (const [v0, v1, col] of [
    [0.011, 0.215, 0x353461],
    [0.213, 0.243, gold],
    [0.267, 0.282, 0x47baba],
    [0.918, 0.952, 0x383056],
    [0.952, 0.993, sea],
  ]) {
    g.grid(
      m.trim,
      lower,
      46,
      5,
      (u, v) => {
        const [xx, y, z] = folds(u, mix(v0, v1, v), 0.14);
        return [xx, y, z, col, weight(y)];
      },
      true
    );
  }
  // The cuff turns back to the fitted sleeve at the wrist and elbow.
  for (const v of [0, 1]) {
    g.grid(
      m.trim,
      lower,
      46,
      3,
      (u, t) => {
        const [xx, y, z] = folds(u, v),
          d = v ? 3.25 : 2.33;
        return [
          mix(xx, x + d * sin(TAU * u), t),
          y + (v ? 0.39 : -0.26) * t,
          mix(z, 0.66 + d * cos(TAU * u), t),
          v ? sea : ink,
          weight(y),
        ];
      },
      true
    );
  }
  // Turned-in guards carry the same chart ornament on both wrists.
  g.band(
    m.trim,
    lower,
    0x283358,
    [
      [x, 87.81, 4.21, x + 0.01, 87.82, 4.21],
      [x - 3.76, 92.61, 7.15, x + 3.76, 92.61, 7.15],
      [x - 2.81, 99.61, 7.81, x + 2.81, 99.61, 7.81],
      [x - 1.79, 106.04, 6.61, x + 1.79, 106.04, 6.61],
      [x, 109, 6.54, x, 109, 6.54],
    ],
    { bow: 1.39 }
  );
  for (const d of [-1, 1]) {
    g.cord(
      m.metal,
      lower,
      gold,
      [
        [x, 88, 4.39],
        [x + 3.77 * d, 92.56, 7.32],
        [x + 2.77 * d, 99.39, 7.96],
        [x + 1.79 * d, 106.18, 6.73],
        [x, 109.23, 6.66],
      ],
      0.17
    );
  }
  g.egg(m.metal, lower, gold, x, 94.3, 8.86, 1.62, 2.11, 0.64, 8);
  g.egg(m.jewel, lower, 0x41dcca, x, 94.3, 9.44, 0.92, 1.44, 0.47, 8);
  g.loft(m.leather, hand, ink, [
    [78.1, 2.52, 1.46, x, 0.61],
    [80, 3.13, 1.67, x, 0.34],
    [82.8, 3.0, 1.86, x, 0.27],
    [86, 2.31, 1.82, x, 0.79],
    [91.5, 3.17, 2.68, x, 0.71],
  ]);
  // Four individually tapered, slightly bent fingers plus thumb.
  for (let i = 0; i < 4; i++) {
    const offset = (i - 1.5) * 1.51,
      px = x + s * offset,
      len = [6.88, 7.52, 6.66, 5.25][i];
    const p = offset * 0.22;
    g.cord(
      m.leather,
      hand,
      0x22203a,
      [
        [px, 80, 0.26, 0.86],
        [px + s * p, 77.51, 0.34, 0.77],
        [px + s * p * 1.63, 78 - len * 0.59, 1.45, 0.7],
        [px + s * p * 1.78, 78 - len * 0.91, 2.24, 0.57],
        [px + s * p * 1.89, 78 - len, 2.47, 0.4],
        [px + s * p * 1.93, 77.66 - len, 2.69, 0.041],
      ],
      0.74,
      { n: 11, k: 17 }
    );
    if (i === 1) g.egg(m.metal, hand, gold, px + s * p, 77.72, 0.4, 0.81, 0.41, 0.79, 10);
  }
  g.cord(
    m.leather,
    hand,
    ink,
    [
      [x - 2.1 * s, 83, 0.59, 1.16],
      [x - 3.41 * s, 81.4, 0.78, 1.09],
      [x - 4.08 * s, 79.29, 1.54, 0.84],
      [x - 4.47 * s, 77.96, 2.58, 0.72],
      [x - 4.61 * s, 77.44, 3.02, 0.18],
    ],
    0.9,
    { n: 12 }
  );
  g.cord(
    m.metal,
    hand,
    gold,
    [
      [x - s * 2.71, 84, 1.36],
      [x, 81.41, 2.04],
      [x + s * 2.77, 84, 1.36],
    ],
    0.14
  );
}
function leg(g, m, s) {
  const k = s > 0 ? 'L' : 'R',
    hip = 'UpperLeg' + k,
    knee = 'Shin' + k,
    foot = 'Foot' + k;
  const x = 7.84 * s,
    weight = (y) => (y > 29 ? pin(knee, hip, y, 54, 8) : pin(foot, knee, y, 10, 5));
  const rows = [
    [7, 3.12, 3.51, x, 0.58],
    [13, 3.09, 3.71, x, -0.55],
    [19, 3.45, 4.21, x, -0.7],
    [29, 4.46, 5.5, x, -0.35],
    [37.5, 5.27, 6.03, x, 0.02],
    [43, 5.02, 5.69, x, 0.74],
    [49.5, 4.27, 4.77, x, 1.97],
    [53.5, 4.47, 5.12, x, 2.09],
    [57, 4.48, 5.01, x, 2.1],
    [65, 5.19, 6.36, x, 1.31],
    [73, 6.23, 7.77, x, 0.81],
    [83, 7.41, 8.3, x, 0.3],
    [90.6, 7.41, 8.69, x, 0.13],
    [94, 6.13, 7.08, x, 0],
  ];
  const point = (a, v, d = 0) => {
    const [y, w, r, xx, z] = sample(rows, v);
    return [xx + sin(a) * (w + d), y, z + cos(a) * (r + d)];
  };
  g.grid(
    m.cloth,
    hip,
    40,
    55,
    (u, v) => {
      const a = u * TAU,
        [xx, y, z] = point(a, v);
      return [
        xx,
        y,
        z,
        blend(0x171932, 0x514b77, max(0, cos(a + 0.39)) ** 2 * (0.59 - 0.42 * smooth(65, 78, y))),
        weight(y),
      ];
    },
    true
  );
  const stripe = (mat, color, u0, u1, v0, v1, d, arch = 0, n = 39, k = 20) => {
    g.grid(
      mat,
      knee,
      n,
      k,
      (u, t) => {
        const a = mix(u0, u1, u),
          v = mix(v0, v1, t) + (arch * (1 - abs(sin(a / 2))) * mix(v0, v1, t)) / v1;
        const [xx, y, z] = point(a, v, d);
        return [xx, y, z, typeof color === 'function' ? color(a, v) : color, weight(y)];
      },
      u1 - u0 >= TAU - 0.01
    );
  };
  stripe(m.leather, (a, v) => blend(ink, 0x263355, 0.6 + sin(3 * a + v) * 0.3), 0, TAU, 0, 0.471, 0.31, 0.097);
  for (const [v, d, w, col] of [
    [0.464, 0.5, 0.012, gold],
    [0.41, 0.41, 0.046, sea],
    [0.404, 0.48, 0.006, gold],
  ]) {
    stripe(m.trim, col, 0, TAU, v, v + w, d, 0.095, 40, 5);
  }
  // Front gaiter, folded ankle and two polished brass lines.
  stripe(
    m.trim,
    (a, v) => blend(ice, 0xfdf6f0, smooth(0.82, 0.13, abs(a))),
    -0.87,
    0.87,
    0.105,
    0.415,
    0.58,
    0.065,
    16
  );
  for (const d of [-1, 1]) {
    const p = Array.from({ length: 16 }, (_, i) => point(0.83 * d, mix(0.109, 0.455, i / 15), 0.7));
    g.cord(m.metal, knee, gold, p, 0.169);
  }
  for (const [y, r, depth, col] of [
    [10.7, 4.31, 4.94, ink],
    [12.12, 4.11, 4.47, gold],
    [15.1, 4.08, 4.73, sea],
  ]) {
    g.loft(m.trim, knee, col, [
      [y, r, depth, x, -0.25],
      [y + 1.1, r - 0.14, depth - 0.1, x, -0.28],
    ]);
  }
  // An inset compass rose repeats the hairpin profile on the boot fronts.
  for (const d of [-1, 1]) {
    const side = [
      [x, 47.73, 7.17, x, 47.73, 7.17],
      [x, 42.05, 7.96, x + 1.95 * d, 42.2, 7.68],
      [x, 39.3, 8.15, x + 2.94 * d, 39.33, 7.15],
      [x, 36.12, 7.91, x + 1.55 * d, 36.18, 7.23],
      [x, 27.35, 6.5, x, 27.35, 6.5],
    ];
    g.band(m.trim, knee, d > 0 ? 0x435483 : 0x1c315a, side, { bow: 0.16, n: 4 });
    g.cord(
      m.metal,
      knee,
      gold,
      side.map((x) => x.slice(3, 6)),
      0.17,
      { n: 6 }
    );
  }
  g.egg(m.metal, knee, gold, x, 39.5, 8.02, 1.47, 2.37, 0.56, 8);
  g.egg(m.jewel, knee, 0x41d4ca, x, 39.53, 8.52, 0.83, 1.76, 0.42, 8);
  g.egg(m.jewel, knee, 0xdbfff4, x - 0.24, 39.96, 8.86, 0.27, 0.55, 0.18, 7);
  const base = [
    [0.22, 3.97, 7.32, x, 8.52],
    [1.89, 4.19, 8.76, x, 7.79],
    [3.69, 4.04, 10.9, x, 5.51],
    [6.32, 3.81, 10.11, x, 4.33],
    [9.01, 3.71, 5.09, x, 0.64],
    [12.6, 3.78, 4.02, x, -0.29],
  ];
  g.loft(m.leather, foot, ink, base, { n: 30, k: 19 });
  for (const [y, w, d, z, h, col] of [
    [0.14, 4.12, 7.41, 8.53, 0.89, 0x12152e],
    [1.03, 4.27, 8.63, 7.89, 0.32, gold],
    [3.81, 4.12, 10.9, 5.57, 0.79, 0x354372],
  ]) {
    g.loft(
      m.trim,
      foot,
      col,
      [
        [y, w, d, x, z],
        [y + h, w + 0.03, d, x, z],
      ],
      { n: 28, k: 2 }
    );
  }
  g.loft(m.leather, foot, ink, [
    [0.14, 2.62, 3.24, x, -2.45],
    [3.62, 3.17, 3.59, x, -2.36],
    [6.77, 3.6, 4.27, x, -1.52],
  ]);
  g.cord(
    m.metal,
    foot,
    gold,
    [
      [x - 3.24, 5.61, 7.1],
      [x, 6.52, 11.71],
      [x + 3.24, 5.61, 7.1],
    ],
    0.27
  );
}
export function limbs(g, m) {
  for (const s of [-1, 1]) {
    arm(g, m, s);
    leg(g, m, s);
  }
}
