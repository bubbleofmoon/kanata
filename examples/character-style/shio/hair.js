import { TAU, PI, sin, cos, max, min, abs, mix, sample, V, clamp, blend, tint, smooth, between } from './mesh.js';

// Sculpt each lock as a convex lenticular sweep. The front, painted edge and underside
// share vertices. Thickness and the local tangent both change from root to tip.
export function hair(g, m) {
  const crown = g.surface('04 Hair · pearl lavender', 'hair', { cast: false, receive: false, outlines: false });
  const under = g.surface('05 Hair · violets', 'hair', { cast: false, receive: false, outlines: false });
  const edge = g.surface('06 Ink · individual hairs', 'keep', {
    flat: true,
    cast: false,
    receive: false,
    outlines: false,
  });
  const cloud = [0xd9dafa, 0x908ccc, 0x4f4273, 0x99eeee];
  const cool = [0xb1b5e8, 0x7267ac, 0x3c315f, 0x5cc6d0];
  const deep = [0x5a5895, 0x433e70, 0x393250, 0x3b9eae];
  const ice = [0xf7f4ff, 0xb5b9e7, 0x695888, 0x8ff3e3];
  let id = 0;
  function lock(
    path,
    { look = cloud, axis = [0, 0, 1], bone = 'Head', twist = 0, tip = 0, grain = 1, ink = true, detail = 1 } = {}
  ) {
    const [mid, low, outline, fade] = look;
    const variant = ++id;
    const mat = look === deep ? under : crown;
    const n = detail ? 22 : 10,
      steps = (path.length - 1) * (detail ? 6 : 4);
    const aim = V(...axis).normalize();
    const highlights = [],
      frays = [[], [], []];
    let norm, side, pt, sz;
    g.grid(
      mat,
      bone,
      n,
      steps,
      (u, t) => {
        if (u === 0) {
          pt = sample(path, t);
          const tan = V(...sample(path, t + 0.001))
            .sub(V(...sample(path, t - 0.001)))
            .normalize();
          side = aim.clone().cross(tan);
          if (side.lengthSq() < 0.001) side = V(1, 0, 0);
          else side.normalize();
          side.applyAxisAngle(tan, twist * t);
          norm = tan.clone().cross(side).normalize();
          sz = max(0.016, pt[3]);
        }
        const a = TAU * u,
          d = sin(a),
          front = cos(a);
        const bump = front >= 0 ? pow01(front, 0.72) : front * 0.82;
        const w = max(0.018, pt[4] ?? sz * 0.415);
        const ridge = 1 + 0.086 * sin(11 * d + variant * 0.76 + t * 1.5) * grain;
        const o = side
          .clone()
          .multiplyScalar(sz * d)
          .addScaledVector(norm, w * bump * ridge);
        const p = V(pt[0], pt[1], pt[2]).add(o);
        const high = clamp(
          0.01 +
            0.94 * front -
            0.26 * abs(d) +
            0.126 * sin(9 * d + variant + 3 * t) * grain +
            0.06 * sin(32 * d + 1.2 * variant + 3 * t)
        );
        let col = blend(low, mid, high);
        col = blend(col, outline, 0.58 * smooth(0.86, 1, abs(d)) + 0.08 * smooth(0.7, 1, t));
        col = blend(col, fade, smooth(0.6, 0.99, t) * tip);
        const y = p.y - 150;
        const sheen = 1 - smooth(0.3, 1.35, abs(y - 15.95 + 0.46 * d + 0.35 * sin(variant * 3.8) + 0.031 * abs(p.x)));
        col = blend(
          col,
          0xfff5ff,
          (0.165 * sheen + 0.2 * sheen * max(0, sin(variant * 1.28 + d * 14))) * max(0, front)
        );
        col = blend(col, 0x786494, 0.22 * smooth(14, 8, y) * smooth(3, 10, y));
        col = tint(col, 0.86 + 0.14 * smooth(0.04, 0.3, t));
        col = blend(col, 0xbfc0e9, 0.72 * smooth(168, 174, p.y));
        if (detail && u === 0) {
          for (const [j, raw] of [
            [0, -0.6],
            [1, 0.44],
            [2, -0.26],
          ]) {
            const dd = raw + 0.124 * sin(t * 6 + variant * 2 + j);
            const texture = 1 + 0.086 * sin(11 * dd + variant * 0.76 + t * 1.5) * grain;
            const depth = pow01(Math.sqrt(1 - dd * dd), 0.72) * texture;
            const f = V(...pt)
              .addScaledVector(side, dd * sz)
              .addScaledVector(norm, depth * w + 0.012);
            let gauge = (j === 2 ? 0.026 : j === 1 ? 0.044 : 0.034) * sin(PI * t);
            gauge *= j === 1 ? smooth(0.32, 0.68, t) : j === 2 ? smooth(0.58, 0.28, t) : smooth(0.1, 0.32, t);
            frays[j].push([f.x, f.y, f.z, Math.max(0.003, gauge)]);
          }
        }
        if (ink && u === 0) {
          const q = V(pt[0], pt[1], pt[2])
            .addScaledVector(side, sz * 0.975)
            .addScaledVector(norm, w * 0.21);
          highlights.push([q.x, q.y, q.z, 0.013 + 0.026 * sin(PI * t)]);
        }
        const joint = typeof bone === 'function' ? bone(t) : bone;
        return [p.x, p.y, p.z, col, joint];
      },
      true,
      true
    );
    for (const [j, rows] of frays.entries()) {
      if (rows.length < 2 || !ink) continue;
      g.cord(
        j === 0 ? mat : edge,
        typeof bone === 'function' ? (v) => bone(v) : bone,
        j === 1 ? blend(low, outline, 0.42) : j === 2 ? mid : low,
        rows,
        0.03,
        { n: 3, k: Math.ceil(steps * 0.62) }
      );
    }
    if (ink && highlights.length > 2)
      g.cord(edge, typeof bone === 'function' ? (v) => bone(v) : bone, outline, highlights, 0.028, {
        n: 3,
        k: Math.ceil(steps * 0.79),
        thin: 0.9,
      });
  }
  function pow01(x, e) {
    return Math.pow(max(x, 0), e);
  }
  // Cap. Shorter at the hairline and longer at the nape.
  g.grid(
    under,
    'Head',
    88,
    28,
    (u, t) => {
      const a = u * TAU,
        f = cos(a);
      const bottom = mix(
        -1.28,
        0.045 + 0.163 * pow01(max(0, cos(5 * a - 0.52)), 3) + 0.05 * cos(10 * a + 1.32),
        smooth(-0.2, 0.83, f)
      );
      const h = mix(bottom, PI / 2 - 0.004, t),
        scale = cos(h);
      return [
        10.31 * sin(a) * scale,
        163.1 + 11.86 * sin(h),
        -0.6 + 10.92 * f * scale,
        blend(0x766caa, 0xb4b7e3, 0.63 * t + 0.21 * max(0, f) + 0.08 * sin(25 * a + 0.84 * sin(t * 5))),
      ];
    },
    true
  );
  // Long back tresses swing as three independent chains.
  for (let i = 0; i < 13; i++) {
    const a = (i - 6) / 6,
      x = 8.7 * a,
      len = 19 * cos(a * 1.6) + 4 * sin(i * 4),
      base = 110 - len + 4 * sin(i * 12.46);
    const aim = [a * 0.66, 0, -1];
    lock(
      [
        [x * 0.61, 172.8 - abs(a) * 1.7, -4.86, 2.55, 1.4],
        [x * 1.03, 165.1, -11.1 + 4.92 * a * a, 2.89, 1.56],
        [x * 1.13, 154.0, -10.2 + 3.42 * a * a, 3.12, 2.42],
        [x * 1.25 - 1.4, 143, -13.08 + 2.95 * a * a, 3.74, 2.04],
        [x * 1.84 - 2.3, 129.4, -15.43 + 4.4 * a * a + 1.21 * sin(i), 3.55, 1.75],
        [x * 2.46 - 4.9, base + 11, -18.62 + 4.7 * a * a + sin(i * 2), 2.92, 1.44],
        [x * 2.84 - 2.7, base + 3, -15.0 + sin(i * 4.26) * 4, 1.22, 0.68],
        [x * 2.6 + 0.6 + sin(i * 13) * 2, base, -12.61 + sin(i * 4.26) * 6, 0.02, 0.015],
      ],
      {
        axis: aim,
        twist: 0.28 * sin(i * 3),
        look: i % 4 === 0 ? deep : i % 3 === 0 ? cloud : cool,
        detail: 0,
        tip: i % 3 === 0 ? 0.59 : 0.26,
        bone: (t) =>
          t < 0.52
            ? between('Head', 'Cascade', smooth(0.24, 0.51, t))
            : between('Cascade', a < -0.25 ? 'HairR' : a > 0.25 ? 'HairL' : 'HairMid', smooth(0.56, 0.82, t)),
        ink: i % 3 === 1,
      }
    );
  }
  for (const s of [-1, 1]) {
    const side = s === 1 ? 'L' : 'R',
      a = [s * 0.67, 0, 0.72];
    // Temple arc and loose curls. Alternate winding ties the surface to the skull.
    for (let i = 0; i < 4; i++) {
      const q = i / 3,
        sgn = s === 1 ? 0.65 : -0.55;
      lock(
        [
          [-1.9 + q * s * 1.32, 174.58, -1 + q * 1.1, 0.99, 0.68],
          [s * 5.72, 173.48 - q * 0.95, 2.8 - q * 7.22, 2.8, 1.19],
          [s * (9.25 + 0.6 * sin(q * 3.4)), 169.92 - 1.6 * q, 3.52 - q * 8.81, 2.85, 1.65],
          [s * (10.32 - 0.45 * q), 162.92, 2.68 - q * 7.48, 2.22, 1.54],
          [s * (9.95 + q * 1.8), 156.87, 2.93 - 7.82 * q, 1.97, 1.49],
          [s * (11.23 + q * 2.57), 148.5 - i, 2.06 - 7.12 * q, 1.56, 0.75],
          [s * (13.29 + 2.2 * q), 146 - i * 0.93, 0.38 - q * 7, 0.02, 0.01],
        ],
        { look: i % 2 === 1 ? cool : cloud, axis: [s, 0, 0.42 - q], twist: sgn * 0.64, ink: i % 2 === 0 }
      );
    }
    const swing = (t) => between('Head', 'Lock' + side, smooth(0.38, 0.65, t));
    const tail = s < 0 ? -3.28 : 1.14;
    lock(
      [
        [s * 5.28, 171.78, 4.1, 1.91, 1.36],
        [s * 9.23, 165.46, 4.2, 2.1, 1.62],
        [s * 9.48, 157.41, 3.08, 2.1, 1.72],
        [s * 10.04, 151.1, 3.38, 1.62, 1.42],
        [s * 11.93, 145.4, 7.94, 1.39, 0.85],
        [s * 11.2, 138 + tail, 13.4, 1.96, 0.7],
        [s * 7.79, 133.3 + tail, 14.03, 0.93, 0.42],
        [s * 8.11, 130.2 + tail, 13.72, 0.01, 0.01],
      ],
      { axis: a, look: cloud, twist: -s * 0.63, tip: 0.76, bone: swing }
    );
    lock(
      [
        [s * 5.34, 171.54, 4.51, 0.87, 0.69],
        [s * 8.89, 165.15, 6.31, 1.4, 1.01],
        [s * 8.7, 158.9, 4.59, 1.05, 0.85],
        [s * 8.62, 154.73, 4.91, 0.82, 0.67],
        [s * 9.39, 150.09, 5.35, 0.47, 0.34],
        [s * 9.5, 146.51, 7.11, 0.04, 0.02],
      ],
      {
        axis: [s * 0.34, 0, 1],
        twist: -s * 0.22,
        look: ice,
        tip: 0.41,
        bone: (t) => between('Head', 'Lock' + side, smooth(0.61, 0.94, t)),
      }
    );
    lock(
      [
        [s * 8.4, 166.77, 5.41, 0.44, 0.38],
        [s * 9.6, 160.27, 6.89, 0.49, 0.42],
        [s * 9.98, 154.0, 4.33, 0.42, 0.23],
        [s * 12.6, 148.85, 5.62, 0.35, 0.21],
        [s * 13.28, 145.37, 11.91, 0.16, 0.15],
        [s * 12.71, 142.15, 12.8, 0.012, 0.012],
      ],
      { axis: a, look: ice, bone: swing, ink: false }
    );
    lock(
      [
        [s * 10.12, 164, 1.1, 0.68, 0.77],
        [s * 10.49, 157.68, 1.71, 1.58, 1.02],
        [s * 12.74, 152.27, 2.1, 1.72, 0.79],
        [s * 16.06, 146.28, 0.28, 1.1, 0.64],
        [s * 17.55, 140, -3.1, 0.038, 0.033],
      ],
      { look: cool, axis: [s * 0.32, 0, 1], twist: s * 0.51, tip: 0.63, bone: swing }
    );
  }
  // Interwoven half-crown held behind the ears, with a curved join above the hair fall.
  for (const s of [-1, 1]) {
    for (let j = 0; j < 3; j++) {
      const band = [];
      for (let n = 0; n <= 48; n++) {
        const t = n / 48,
          a = mix(1.16, PI + 0.046, t),
          phase = t * PI * 6.2 + (TAU * j) / 3;
        const rad = 11.21 + sin(phase * 2 + 0.29) * 0.54 + 1.73 * smooth(0.14, 0.53, t) + 0.79 * smooth(0.45, 1, t);
        const y = 166.9 - 6.67 * t + 1.22 * cos(phase) * smooth(0, 0.13, t);
        band.push([
          s * sin(a) * rad,
          y,
          cos(a) * rad - 0.44,
          0.33 + 0.82 * smooth(0.01, 0.13, t),
          0.28 + 0.75 * smooth(0.01, 0.18, t),
        ]);
      }
      g.cord(crown, 'Head', j === 1 ? 0xbdbbeb : 0xaaa7de, band, 0.84, {
        n: 9,
        k: 63,
        vector: [0, 1, 0],
        shade: (u, t) =>
          blend(
            j === 1 ? 0x67689a : 0x837fb6,
            0xdaddff,
            0.46 + 0.34 * sin(TAU * u + 3 * t) + 0.08 * sin(TAU * u * 5)
          ),
      });
    }
    const path = [];
    for (let i = 0; i <= 28; i++) {
      const t = i / 28,
        a = 1.21 + 1.77 * t;
      const r = 12.27 + 2.22 * smooth(0.12, 0.84, t);
      path.push([s * sin(a) * r, 166.17 - 6.11 * t - 2.29 * sin(PI * t), cos(a) * r - 0.71]);
    }
    g.cord(m.metal, 'Head', 0xf3c082, path, 0.083, { n: 6, k: 34 });
    for (let i = 2; i < 28; i += 4) g.egg(m.metal, 'Head', 0xffdf88, ...path[i], 0.2, 0.2, 0.2, 8);
    lock(
      [
        [s * 3.31, 174.2, -2.62, 0.45, 0.35],
        [s * 6.42, 173.61, -5.37, 1.92, 0.93],
        [s * 9.13, 170.62, -7.22, 2.38, 1.17],
        [s * 10.27, 166.28, -7.04, 2.39, 1.46],
        [s * 11.21, 160.1, -6.13, 1.68, 1.24],
        [s * 10.81, 150.64, -5.75, 1.67, 1.03],
        [s * 15.06, 143.38, -5.38, 0.19, 0.12],
        [s * 15.86, 139.13, -4.67, 0.01, 0.01],
      ],
      { look: cloud, axis: [s * 0.8, 0, -0.53], twist: 0.54 * s }
    );
  }
  // Knot closing the two plaits at the back, with two sea-green tails.
  for (const s of [-1, 1]) {
    const fold = [
      [0.21, 161.77, -15.16, 0.25, 158.54, -15.12],
      [s * 4.46, 164.31, -14.62, s * 4.53, 157.52, -14.98],
      [s * 7.61, 165.3, -12.77, s * 7.6, 157.07, -13.16],
      [s * 7.73, 163.21, -11.01, s * 7.32, 158.14, -11.39],
    ];
    g.band(m.trim, 'Head', 0x2c375e, fold, {
      bow: -0.96,
      shade: (u, t) => blend(0x191731, 0x11818a, 0.31 + 0.28 * sin(u * 12) + 0.34 * t),
    });
    for (const n of [0, 3])
      g.cord(
        m.metal,
        'Head',
        0xf7bd73,
        fold.map((r) => r.slice(n, n + 3)),
        0.133
      );
    const tail = [
      [s * 0.25, 161, -15.3, 1.23 * s, 160.63, -15.61],
      [1.23 * s, 155.97, -15.62, 4.7 * s, 156.82, -15.22],
      [3.14 * s, 147.61, -17.3, 6.59 * s, 148.04, -16.52],
      [7.93 * s, 141.63, -18.51, 9.42 * s, 144.63, -17.02],
      [9.11 * s, 137.61, -19.66, 10.82 * s, 140.16, -18.73],
    ];
    const weight = (u, t) => between('Head', 'Cascade', smooth(0.11, 0.64, t));
    g.band(m.trim, weight, 0x037e91, tail, {
      bow: -0.42,
      shade: (u, t) => blend(0x163260, 0x33c4b7, 0.56 + 0.27 * cos(u * 9) + 0.18 * t),
    });
    g.cord(
      m.metal,
      (t) => weight(0, t),
      0xfcd576,
      tail.map((r) => r.slice(0, 3)),
      0.128
    );
  }
  g.egg(m.metal, 'Head', 0xeaba7b, 0, 160.78, -15.21, 1.68, 2.03, 1.15, 10);
  g.egg(m.jewel, 'Head', 0x60ffe2, 0, 160.89, -16.16, 0.98, 1.49, 0.77, 8);
  // Off-centre part: sweeps follow the brow instead of covering the pupils.
  const bangs = [
    [
      [-2.5, 174.78, 0.65, 1.44, 1.21],
      [-1.9, 174.08, 6.68, 2.62, 1.25],
      [0.21, 170.76, 9.32, 3.07, 1.38],
      [2.11, 166.51, 10.09, 2.65, 1.21],
      [4.1, 163.01, 9.65, 1.71, 0.63],
      [6.65, 161.11, 8.08, 0.55, 0.32],
      [7.32, 160.47, 7.59, 0.01, 0.012],
    ],
    [
      [-2.23, 174.83, 0.81, 0.93, 0.86],
      [-3.96, 174.09, 6.55, 2.04, 1.31],
      [-5.39, 170.13, 8.67, 2.41, 1.24],
      [-6.0, 166.3, 8.95, 2.16, 1.03],
      [-6.61, 162.87, 8.17, 1.27, 0.81],
      [-7.96, 159.1, 6.37, 0.44, 0.34],
      [-8.75, 158.09, 5.8, 0.04, 0.018],
    ],
    [
      [-0.7, 174.97, 1.96, 1.25, 1.03],
      [2.71, 173.66, 5.8, 2.69, 1.44],
      [5.79, 170.35, 7.85, 2.45, 1.4],
      [7.74, 165.69, 7.88, 1.76, 1.03],
      [7.63, 161.54, 7.31, 1.23, 0.72],
      [7.16, 157.72, 6.6, 0.42, 0.29],
      [7.53, 155.74, 6.05, 0.02, 0.02],
    ],
    [
      [-1.89, 174.69, 2.41, 0.77, 0.56],
      [-2.59, 173.9, 6.99, 1.9, 0.94],
      [-2.95, 170.08, 9.97, 1.98, 0.99],
      [-3.38, 166.78, 10.21, 1.54, 0.74],
      [-4.13, 163.45, 9.92, 1.04, 0.53],
      [-5.92, 160.96, 8.8, 0.54, 0.33],
      [-6.83, 159.79, 8.08, 0.012, 0.012],
    ],
    [
      [-2.77, 174.26, 3.7, 0.41, 0.47],
      [-1.98, 172.39, 8.05, 1.46, 1.16],
      [-1.51, 169.99, 10.26, 1.86, 1.19],
      [-0.89, 166.5, 10.85, 1.91, 0.84],
      [0.23, 163.14, 10.97, 1.31, 0.62],
      [1.12, 160.71, 10.39, 0.82, 0.47],
      [1.09, 158.11, 10.87, 0.019, 0.012],
    ],
    [
      [-3.12, 172.4, 7.4, 0.59, 0.4],
      [-3.33, 168.82, 10.32, 0.74, 0.64],
      [-3.35, 164.68, 10.58, 0.56, 0.53],
      [-2.81, 162.53, 10.03, 0.42, 0.27],
      [-2.99, 160.11, 9.92, 0.022, 0.02],
    ],
    [
      [-2.39, 174.42, 4.88, 0.53, 0.65],
      [-0.42, 172.31, 9.65, 0.73, 0.63],
      [1.89, 168.2, 11.14, 0.96, 0.61],
      [4.34, 165.06, 10.68, 0.63, 0.49],
      [7.74, 162.22, 8.55, 0.24, 0.23],
      [8.45, 160.7, 7.76, 0.021, 0.03],
    ],
  ];
  bangs.forEach((p, i) =>
    lock(p, { look: [cloud, cloud, cloud, ice, cloud, ice, ice][i], twist: i % 2 ? -0.24 : 0.18, grain: 1.2 })
  );
  // Inner lock under the swept fringe. It closes the parting from oblique views.
  lock(
    [
      [1.7, 172.95, 5.03, 1.35, 0.81],
      [3.12, 170.36, 8.54, 2.21, 0.87],
      [5.48, 167.88, 8.89, 1.47, 0.79],
      [6.69, 164.51, 8.33, 0.84, 0.53],
      [7.7, 162.11, 7.59, 0.22, 0.26],
      [7.81, 161.3, 7.43, 0.008, 0.01],
    ],
    { look: cool, axis: [0.14, 0.02, 1], twist: -0.12, ink: false }
  );
  // Narrow flyaways and shadow-side breaks. Width tapers asymmetrically into the main locks.
  lock(
    [
      [-1.17, 174.58, 4.02, 0.28, 0.36],
      [0.37, 172.01, 8.91, 0.75, 0.51],
      [3.21, 167.58, 10.42, 1.26, 0.74],
      [5.75, 164.12, 10.32, 1.01, 0.57],
      [7.71, 162.05, 8.75, 0.53, 0.43],
      [8.97, 160.67, 7.12, 0.02, 0.01],
    ],
    { look: cloud, twist: -0.23 }
  );
  lock(
    [
      [-2.17, 173.72, 5.86, 0.079, 0.17],
      [-2.3, 169.73, 11.04, 0.51, 0.44],
      [-2.09, 166.32, 11.36, 0.65, 0.52],
      [-1.59, 163, 11.47, 0.32, 0.29],
      [-0.8, 160.77, 10.88, 0.144, 0.22],
      [-0.77, 159.44, 10.66, 0.006, 0.006],
    ],
    { look: ice, twist: 0.31 }
  );
  lock(
    [
      [-3.68, 173.32, 4.8, 0.55, 0.42],
      [-5.61, 169.83, 9.2, 0.74, 0.63],
      [-5.19, 166.13, 10.88, 0.51, 0.46],
      [-5.64, 162.41, 10.21, 0.18, 0.15],
      [-6.92, 161.1, 9.42, 0.012, 0.01],
    ],
    { look: cloud, twist: 0.29 }
  );
  for (const s of [-1, 1]) {
    const swing = (t) => between('Head', s > 0 ? 'LockL' : 'LockR', smooth(0.41, 0.81, t));
    lock(
      [
        [s * 8.61, 166.51, 6.83, 0.71, 0.62],
        [s * 8.22, 161.33, 7.22, 0.45, 0.42],
        [s * 8.28, 156.65, 5.82, 0.53, 0.51],
        [s * 7.46, 153.12, 5.9, 0.42, 0.38],
        [s * 7.14, 151.32, 6.12, 0.17, 0.18],
        [s * 7.54, 149.91, 6.06, 0.016, 0.01],
      ],
      { look: cloud, axis: [s * 0.51, 0.01, 1], twist: s * 0.6, bone: swing }
    );
    lock(
      [
        [s * 9.89, 162.26, 3.43, 0.51, 0.49],
        [s * 11.03, 158.51, 4.69, 0.98, 0.65],
        [s * 12.74, 155.4, 4.54, 0.88, 0.56],
        [s * 15.45, 153.86, 0.85, 0.29, 0.18],
        [s * 16.32, 154.39, 0.05, 0.01, 0.01],
      ],
      { look: cloud, axis: [s * 0.69, 0, 1], twist: -s * 0.67, bone: swing }
    );
    lock(
      [
        [s * 9.35, 165.12, 4.23, 0.38, 0.61],
        [s * 11.87, 159.52, 4.44, 0.88, 0.63],
        [s * 11.79, 154.07, 3.58, 0.59, 0.42],
        [s * 13.54, 150.11, 4.01, 0.43, 0.19],
        [s * 15.91, 147.05, 8.06, 0.17, 0.123],
        [s * 15.33, 144.94, 8.42, 0.01, 0.01],
      ],
      { look: ice, axis: [s * 0.35, 0, 1], tip: 0.43, twist: s * 0.24, bone: swing }
    );
  }
  lock(
    [
      [-2.95, 174.87, 1.48, 0.35, 0.35],
      [-5.22, 176.97, 0.15, 0.29, 0.25],
      [-8.72, 175.63, -0.06, 0.16, 0.19],
      [-10.66, 172.84, 1.55, 0.009, 0.012],
    ],
    { look: ice, twist: 0.4, ink: false }
  );
  lock(
    [
      [-2.2, 174.5, 0.36, 0.46, 0.34],
      [0.07, 176.5, 1.92, 0.54, 0.4],
      [4.22, 176.48, 2.49, 0.31, 0.22],
      [7.73, 173.68, 3.74, 0.012, 0.018],
    ],
    { look: cloud, ink: false }
  );
}
