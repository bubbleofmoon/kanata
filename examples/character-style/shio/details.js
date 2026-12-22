import { PI, TAU, sin, cos, smooth, tint, blend, mix, sample, between, pin } from './mesh.js';
import { backWeight } from './uniform.js';
const ink = 0x262144,
  sea = 0x064966,
  aqua = 0x159fa5,
  gilt = 0xeac075,
  hi = 0xffefb0,
  warm = 0xa65a42,
  vapor = 0x76e9de;
const pale = 0xfff3e2,
  vermilion = 0xe55560;
function bezel(g, m, b, x, y, z, r, w, color = gilt, tilt = 0, start = 0, end = TAU) {
  const path = Array.from({ length: 29 }, (_, i) => {
    const a = mix(start, end, i / 28);
    return [x + cos(a) * r * cos(tilt), y + sin(a) * r, z - sin(tilt) * cos(a) * r];
  });
  g.cord(m.metal, b, color, path, w, { k: 38, n: 7 });
}
function lens(g, m, b, x, y, z, rx, ry, turn = 0) {
  // Cut glass with an opaque back and hand-coloured facets.
  const round = (a, h, d) => [
    x + rx * sin(a) * h * cos(turn),
    y + ry * cos(a) * h,
    z - rx * sin(a) * h * sin(turn) + d,
  ];
  const q = (a, t, offset = 0) => round(a, sin(t * PI * 0.5), rx * 0.64 * cos(t * PI * 0.5) + offset);
  const shades = [0x70fae7, 0x1ac1bc, 0x11738d, 0x145481, 0x4cd5d5, 0x7fe2ea, 0xdaffff, 0x91ffdc];
  for (let j = 0; j < 8; j++)
    g.grid(m.jewel, b, 1, 2, (u, v) => {
      const [px, py, pz] = q((j + u) * PI * 0.25, v);
      return [px, py, pz, blend(shades[j], v < 0.5 ? 0x155477 : 0x75ffff, v < 0.5 ? 0.84 : 0.14)];
    });
  g.egg(m.jewel, b, 0xfafffe, x - rx * 0.39, y + ry * 0.35, z + rx * 0.57, 0.13 * rx, 0.087 * ry, 0.06 * rx, 9, 0.49);
}
function compass(g, m, b, x, y, z, r, angle = 0) {
  const turn = -0.22;
  const rotate = (a, d, h) => [
    x + sin(a + angle) * d * r * cos(turn),
    y + cos(a + angle) * d * r,
    z + h * r - sin(turn) * sin(a + angle) * d * r,
  ];
  g.egg(m.trim, b, ink, x, y, z - 0.19 * r, r * 0.88, r * 0.89, r * 0.38, 20);
  for (const [k, w, col, d] of [
    [0.81, 0.079, gilt, 0.06],
    [0.61, 0.031, vapor, 0.16],
    [0.917, 0.019, hi, 0.049],
  ])
    bezel(g, m, b, x, y, z + d * r, r * k, r * w, col, turn);
  for (let i = 0; i < 8; i++) {
    const a = (i * PI) / 4;
    const length = i % 2 ? 0.84 : i % 4 === 0 ? 1.52 : 1.22;
    for (const s of [-1, 1]) {
      const rows = [
        [...rotate(a, 0.13, 0.39), ...rotate(a + 0.35 * s, 0.4, 0.29)],
        [...rotate(a, 0.54, 0.41), ...rotate(a + 0.176 * s, 0.64, 0.22)],
        [...rotate(a, length, 0.27), ...rotate(a, length, 0.27)],
      ];
      g.band(m.metal, b, s === 1 ? 0xb26646 : hi, rows, { n: 2, k: 3 });
    }
    if (i % 2) g.egg(m.jewel, b, hi, ...rotate(a, 1, 0.18), 0.054 * r, 0.054 * r, 0.054 * r, 8);
  }
  g.egg(m.metal, b, gilt, x, y, z + 0.34 * r, 0.44 * r, 0.52 * r, 0.21 * r, 12);
  lens(g, m, b, x, y, z + 0.51 * r, r * 0.328, r * 0.421, turn);
}
function plume(g, m, b, path, color, inner) {
  g.band(m.trim, b, color, path, {
    bow: 0.32,
    n: 9,
    shade: (u, v) => blend(color, inner, 0.43 + sin(v * 3.42 + u * 0.9) * 0.31 + 0.22 * cos(u * 9)),
  });
  for (const [i, col] of [
    [0, gilt],
    [1, 0x181830],
  ]) {
    g.cord(
      m.metal,
      b,
      col,
      path.map((a) => a.slice(i * 3, i * 3 + 3)),
      0.08,
      { n: 5, k: 17 }
    );
  }
}
function hairpins(g, m) {
  const b = 'Head';
  // Two fine clips above the right temple.
  for (const [i, mat] of [
    [0, gilt],
    [1, 0x7ce4de],
  ]) {
    g.cord(
      m.metal,
      b,
      mat,
      [
        [-9.54, 164.24 + i * 1.04, 7.55],
        [-8.65, 165.21 + i * 1.13, 8.98],
        [-7.07, 166.17 + i * 1.25, 10.34],
        [-5.92, 166.67 + i * 1.31, 10.74],
      ],
      0.156,
      { n: 8 }
    );
  }
  g.egg(m.metal, b, gilt, -8.15, 166.1, 9.7, 0.53, 0.57, 0.46, 10);
  // A folded sea chart, compass and a long, free tassel.
  plume(
    g,
    m,
    b,
    [
      [8.63, 164.92, 7.08, 9.36, 164.57, 7.08],
      [9.41, 168.19, 6.18, 12.17, 166.16, 6.72],
      [10.92, 172.29, 4.97, 13.15, 170.61, 4.71],
      [12.62, 175.26, 3.43, 12.62, 175.26, 3.43],
    ],
    ink,
    0x48558b
  );
  plume(
    g,
    m,
    b,
    [
      [9.17, 164.18, 7.33, 9.51, 163.96, 7.19],
      [12.1, 167.93, 5.69, 14.25, 165.51, 5.88],
      [15.71, 169.02, 3.39, 16.05, 167.37, 3.36],
      [17.8, 170.36, 1.22, 17.81, 170.36, 1.22],
    ],
    aqua,
    ink
  );
  plume(
    g,
    m,
    b,
    [
      [9.55, 164.48, 7.23, 9.07, 163.98, 7.01],
      [11.33, 164.68, 6.04, 12.73, 162.79, 5.87],
      [14.19, 165.03, 4.51, 15.07, 163.92, 3.99],
      [16.06, 165.51, 3.02, 16.06, 165.51, 3.02],
    ],
    ink,
    0x554580
  );
  g.cord(
    m.metal,
    b,
    hi,
    [
      [8.98, 164.44, 7.32],
      [11.11, 168.26, 6.71],
      [12.26, 172.81, 4.51],
    ],
    0.13
  );
  g.cord(
    m.accent,
    b,
    0x96fff1,
    [
      [10.11, 164.92, 7.34],
      [13.67, 166.98, 6.24],
      [16.49, 168.88, 3.2],
    ],
    0.095
  );
  compass(g, m, b, 9.52, 164.79, 8.11, 2.39, 0.28);
  for (const s of [-1, 1]) {
    const bone = 'Charm' + (s > 0 ? 'L' : 'R');
    const x = s * 10.3;
    g.cord(
      m.metal,
      b,
      gilt,
      [
        [x, 156.23, 5.19],
        [s * 10.04, 156.76, 4.36],
        [s * 9.19, 156.76, 1.05],
      ],
      0.177
    );
    const span = s > 0 ? 9.1 : 6.12;
    g.egg(m.metal, b, gilt, x, 156.23, 5.2, 0.49, 0.49, 0.45, 11);
    g.cord(
      m.metal,
      bone,
      gilt,
      [
        [x, 156.19, 5.31],
        [x + s * 0.81, 154, 5.74],
        [x + s * (s === 1 ? 2.27 : 1.58), 156 - span, 6.74],
      ],
      0.097,
      { n: 6 }
    );
    const px = x + s * (s === 1 ? 2.27 : 1.58);
    const y = 156 - span;
    bezel(g, m, bone, px, y, 6.8, 0.63, 0.126);
    g.cord(
      m.metal,
      bone,
      gilt,
      [
        [px, y - 0.28, 6.82],
        [px - s * 0.84, y - 2.43, 6.83],
        [px, y - 4.7, 6.84],
        [px + s * 0.84, y - 2.43, 6.83],
        [px, y - 0.28, 6.82],
      ],
      0.11
    );
    lens(g, m, bone, px, y - 2.46, 6.85, 0.6, 1.61);
  }
  const tie = [
    [10.28, 164.93, 3.36, 9.35, 163.81, 2.61],
    [13.03, 158.56, 1.34, 10.93, 157.11, 2.3],
    [15.34, 150.18, -2.61, 13.54, 149.33, -2.83],
    [20.82, 145.33, -8.06, 18.78, 144.8, -8.04],
    [24.94, 138.4, -8.4, 23.56, 139.25, -9.33],
    [24.57, 135.6, -7.62, 22.89, 137.49, -9.02],
  ];
  const bone = (u, t) => between('Head', 'LockL', smooth(0.03, 0.71, t));
  g.band(m.trim, bone, vermilion, tie, {
    n: 6,
    bow: 0.32,
    shade: (u, t) => blend(0xa42f59, 0xff7574, 0.57 + 0.46 * cos(t * 8.5 + u)),
  });
  for (const v of [0, 3])
    g.cord(
      m.metal,
      (t) => bone(0, t),
      gilt,
      tie.map((a) => a.slice(v, v + 3)),
      0.073
    );
}
function lapels(g, m) {
  const b = 'Chest';
  for (const s of [-1, 1]) {
    const flip = (r) => r.map(([x, y, z, x1, y1, z1]) => [x * s, y, z, x1 * s, y1, z1]);
    const bow = flip([
      [0, 139.1, 11.01, 1, 138.96, 11.1],
      [3.19, 141, 10.08, 3.76, 136.93, 12.76],
      [6.89, 142.55, 9.57, 6.54, 137.35, 12.35],
      [7.9, 141.0, 9.27, 7.13, 138.21, 11.37],
      [6.61, 139.6, 8.21, 5.68, 136.79, 10.29],
    ]);
    plume(g, m, b, bow, 0x005471, 0x26b6bb);
    const tails = flip([
      [0.35, 138.41, 11.23, 1.36, 138.84, 12.1],
      [1.46, 134.93, 12.73, 4.72, 136.12, 13.86],
      [2.68, 130.05, 14.55, 6.43, 131.84, 14.46],
      [4.83, 125.47, 13.44, 7.16, 128.04, 13.92],
      [5.27, 124.21, 12.91, 5.91, 126.49, 13.59],
    ]);
    plume(g, m, b, tails, 0x063b5e, aqua);
    g.cord(
      m.metal,
      b,
      gilt,
      [
        [1 * s, 145.12, 6.46],
        [s * 3.68, 143.11, 8.63],
        [s * 6.85, 143.22, 7.82],
        [s * 10.11, 144.73, 4.63],
      ],
      0.13
    );
    for (let n = 0; n < 2; n++) {
      const knots = [];
      for (let i = 0; i <= 21; i++) {
        const u = i / 21;
        const x = s * (6.83 + 10.73 * u),
          y = 138.94 - 3.19 * u - 3.63 * sin(PI * u) - n * (1.47 * sin(PI * u) + 0.54);
        const z = 12.16 - 4.32 * u - 1.04 * u * u;
        knots.push([x, y, z]);
        if (i % 2 === 0) g.egg(m.metal, b, n === 0 ? gilt : hi, x, y, z, 0.166, 0.199, 0.17, 8);
      }
      g.cord(m.metal, b, n === 0 ? gilt : 0xd7a968, knots, n === 0 ? 0.123 : 0.075, { n: 5, k: 26 });
    }
    const knot = 'UpperArm' + (s > 0 ? 'L' : 'R');
    const epaulette = flip([
      [18.3, 122.83, 6.41, 18.31, 122.83, 6.41],
      [15.98, 126.26, 6.13, 20.91, 126.26, 6.13],
      [15.28, 131.44, 4.41, 21.66, 131.44, 4.41],
      [15.05, 136.08, 4.52, 21.27, 136.08, 4.52],
      [15.62, 138.52, 4.21, 20.14, 138.52, 4.21],
    ]);
    plume(g, m, knot, epaulette, ink, sea);
    compass(g, m, knot, s * 18.36, 128.13, 6.39, 1.75);
    for (let j = 0; j < 3; j++) {
      g.cord(
        m.metal,
        knot,
        gilt,
        [
          [17.36 * s, 133.39 + j * 1.03, 5.82],
          [18.37 * s, 132.93 + j * 1.03, 6.13],
          [19.42 * s, 133.39 + j * 1.03, 5.82],
        ],
        0.124
      );
    }
  }
  const ribbon = [
    [-1.63, 138.42, 12.77, 1.63, 138.42, 12.77],
    [-2.18, 134.48, 14.38, 2.18, 134.48, 14.38],
    [-1.84, 127.32, 15.87, 1.84, 127.32, 15.87],
    [-1.56, 123.96, 15.15, 1.56, 123.96, 15.15],
    [0.0, 121.12, 13.27, 0, 121.12, 13.27],
  ];
  plume(g, m, 'Pendant', ribbon, 0xe26862, 0x8c244b);
  compass(g, m, b, 0, 139.23, 12.13, 3.17, 0);
  lens(g, m, 'Pendant', 0, 133.26, 15.15, 0.81, 1.84);
  g.cord(
    m.metal,
    'Pendant',
    hi,
    [
      [0, 131.6, 15.41],
      [0, 130, 16.2],
      [0, 124.58, 15.62],
    ],
    0.09
  );
  for (let i = 0; i < 4; i++) {
    const y = 121 - 3.28 * i;
    g.egg(m.metal, backWeight(y), gilt, 0, y, 10.55 - i * 0.32, 0.523, 0.539, 0.33, 9);
  }
}
function waist(g, m) {
  const b = 'Hips';
  compass(g, m, b, -1.04, 105.41, 11.63, 3.39, 0.078);
  for (const s of [-1, 1]) {
    const band = 'Ribbon' + (s > 0 ? 'L' : 'R');
    const link = (a, t) => [
      s * (1.48 + 13.38 * t),
      105.41 - 7.76 * sin(t * PI) - 2.51 * t - a * (0.48 + 1.6 * sin(t * PI)),
      12.69 - 5.68 * t * t + 1.42 * sin(PI * t),
    ];
    for (const a of [0, 1]) {
      const pts = Array.from({ length: 28 }, (_, i) => link(a, i / 27));
      g.cord(m.metal, b, a ? 0xd68156 : gilt, pts, 0.139, { n: 6, k: 28 });
      for (const [x, y, z] of pts) g.egg(m.metal, b, gilt, x, y, z, 0.189, 0.194, 0.158, 7);
    }
    const tail = [
      [12, 105, 6.66, 15, 105, 4.6],
      [15, 96.7, 11.78, 18.57, 97.7, 10.71],
      [18.38, 84.33, 15.72, 22.64, 83.3, 13.04],
      [20.32, 73.8, 16.48, 24.72, 74.91, 14.44],
      [23.44, 63.11, 14.96, 27.11, 61.8, 12.88],
      [27.2, 56.03, 11.41, 27.66, 54.64, 10.31],
    ].map(([x, y, z, d, h, w], i) => [x * s, y + (s > 0 ? i * 0.6 : 0), z, d * s, h + (s > 0 ? i * 0.6 : 0), w]);
    plume(g, m, band, tail, s > 0 ? 0xe35f55 : ink, s > 0 ? 0x76284c : aqua);
    lens(g, m, band, s * 24.17, s > 0 ? 66.87 : 64.17, 14.96, 0.73, 1.87);
    for (let i = 0; i < 5; i++) {
      const a = (i + 0.26) * 0.262,
        w = 26.55 * sin(a) * s,
        z = 18.49 * cos(a) - 1.5;
      const y = 76.56 - 2.51 * sin(a) * s + 2.15 * cos(3 * a * s + 0.22) - 2.99 * (1 - cos(a));
      g.cord(
        m.metal,
        b,
        gilt,
        [
          [w - 1.18 * s, y, z],
          [w, y - 1.73, z],
          [w + 1.18 * s, y, z],
        ],
        0.17
      );
    }
  }
}
export function details(g, m) {
  hairpins(g, m);
  lapels(g, m);
  waist(g, m);
}
