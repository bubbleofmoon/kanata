import { rng, pick, tint, TAU, PI, cos, sin } from './mesh.js';
import { label, blossom, type, dot } from './graphics.js';

const metal = 0x44535b,
  silver = 0xb0b6b7,
  wood = 0xac6e46;
export function bike(b, x, y, z, a = 0, col = 0xb64737) {
  b.at(x, y, z, a, () => {
    b.block(0, 0, 1.93, 0.36);
    b.shade(0, 0.016, 0.02, 2.42, 0.49, 0.59);
    for (const x of [-0.632, 0.632]) {
      b.ring(x, 0.343, 0, 0.321, 0.026, 0x2a2936, null, 40);
      b.ring(x, 0.343, 0, 0.298, 0.012, silver, null, 40);
      b.cyl(x, 0.343, 0, 0.045, 0.116, metal, 10, [PI / 2, 0, 0]);
      for (let j = 0; j < 22; j++) {
        const a = (j / 22) * TAU;
        b.rod(
          [x, 0.343, j % 2 ? 0.025 : -0.025],
          [x + sin(a) * 0.294, 0.343 + cos(a) * 0.294, 0],
          0.0028,
          0x868990,
          4
        );
        if (j < 10) {
          const u = j * 0.229 - 1.32;
          b.rod(
            [x + sin(u) * 0.371, 0.343 + cos(u) * 0.371, 0],
            [x + sin(u + 0.234) * 0.371, 0.343 + cos(u + 0.234) * 0.371, 0],
            0.022,
            col,
            5
          );
        }
      }
      b.shade(x, 0.015, 0, 0.38, 0.13, 0.87);
    }
    for (const s of [-1, 1]) {
      b.pipe(
        [
          [-0.63, 0.343, s * 0.05],
          [-0.046, 0.297, s * 0.035],
          [-0.24, 0.822, s * 0.012],
          [-0.63, 0.343, s * 0.05],
        ],
        0.014,
        col
      );
      b.rod([0.632, 0.343, s * 0.052], [0.426, 0.807, s * 0.032], 0.018, col);
      b.rod([-0.63, 0.343, s * 0.041], [-0.806, 0.775, s * 0.098], 0.009, metal);
      b.rod([-0.815, 0.77, s * 0.087], [-0.293, 0.77, s * 0.087], 0.014, silver);
      b.rod([-0.06, 0.32, 0], [-0.072, 0.32 + s * 0.147, s * 0.08], 0.011, silver);
      b.box(-0.071, 0.32 + s * 0.147, s * 0.116, 0.092, 0.025, 0.087, 0x292734);
    }
    b.pipe(
      [
        [-0.24, 0.82, 0],
        [-0.058, 0.31, 0],
        [0.415, 0.77, 0],
        [0.39, 0.981, 0],
      ],
      0.027,
      col,
      8
    );
    b.pipe(
      [
        [-0.186, 0.646, 0],
        [0.046, 0.6, 0],
        [0.424, 0.836, 0],
      ],
      0.019,
      col
    );
    b.rod([-0.21, 0.79, 0], [-0.277, 0.926, 0], 0.017, silver);
    b.ball(-0.26, 0.943, 0, 0.149, 0.046, 0.083, 0x47312a, 10);
    b.ring(-0.065, 0.319, 0.044, 0.1, 0.016, metal);
    b.box(-0.38, 0.387, 0.067, 0.637, 0.064, 0.052, col);
    b.pipe(
      [
        [0.388, 0.94, 0],
        [0.39, 1.12, 0],
        [0.355, 1.15, 0],
      ],
      0.017,
      silver
    );
    for (const s of [-1, 1]) {
      b.rod([0.355, 1.15, 0], [0.285, 1.177, s * 0.242], 0.017, silver);
      b.rod([0.285, 1.177, s * 0.24], [0.143, 1.164, s * 0.24], 0.022, 0x533b38);
    }
    b.rod([0.63, 0.344, 0], [0.68, 0.769, 0], 0.009, silver);
    b.box(0.7, 0.779, 0, 0.295, 0.023, 0.33, metal);
    for (let i = 0; i <= 8; i++) {
      const l = i / 8 - 0.5;
      for (const s of [-1, 1]) {
        b.rod([0.7 + l * 0.285, 0.78, 0.16 * s], [0.7 + l * 0.398, 1.065, 0.206 * s], 0.0048, metal, 4);
        b.rod([0.7 + s * 0.141, 0.78, l * 0.315], [0.7 + s * 0.199, 1.065, l * 0.411], 0.0048, metal, 4);
      }
    }
    for (let j = 0; j < 4; j++) {
      const d = 0.16 + j * 0.015,
        w = 0.14 + j * 0.02,
        h = 0.79 + j * 0.092;
      b.pipe(
        [
          [0.7 - w, h, -d],
          [0.7 + w, h, -d],
          [0.7 + w, h, d],
          [0.7 - w, h, d],
          [0.7 - w, h, -d],
        ],
        0.008,
        metal
      );
    }
    b.cyl(0.844, 0.738, 0, 0.058, 0.08, 0xffe7a9, 12, [0, 0, PI / 2]);
    b.rod([-0.36, 0.38, 0.097], [-0.47, 0.015, 0.17], 0.012, metal);
    b.box(-0.94, 0.59, 0, 0.02, 0.063, 0.054, 0xff472b);
  });
}

export function vending(b, x, y, z, yaw = 0, col = 0xc54142) {
  const r = rng(9441);
  b.at(x, y, z, yaw, () => {
    b.block(0, 0, 1.13, 0.765);
    b.shade(0, 0.016, 0, 1.88, 1.37, 0.74);
    for (const s of [-1, 1]) b.box(s * 0.411, 0.053, 0.01, 0.171, 0.105, 0.622, metal);
    b.box(0, 0.963, 0, 1.106, 1.726, 0.72, col);
    b.box(0, 1.356, 0.365, 1.031, 0.804, 0.046, 0xe2dacc);
    b.box(0, 1.353, 0.406, 0.975, 0.755, 0.042, 0xb3d4e4, null, 7);
    b.box(0, 0.548, 0.376, 1.082, 0.81, 0.048, tint(col, 0.94));
    const colors = [0xdf584f, 0x4798be, 0x98ba57, 0xfdbc53, 0xffffff, 0xbb6349, 0x355d80];
    for (let j = 0; j < 3; j++) {
      for (let i = 0; i < 11; i++) {
        const xx = (i - 5) * 0.083,
          y = 0.996 + j * 0.238,
          c = pick(r, colors);
        b.cyl(xx, y + 0.1, 0.465, 0.03, 0.123, c, 8);
        b.cyl(xx, y + 0.16, 0.465, 0.03, 0.032, tint(c, 1.12), 8, null, 0.5);
        b.cyl(xx, y + 0.181, 0.465, 0.014, 0.014, 0xf5faf8, 8);
        b.cyl(xx, y + 0.104, 0.466, 0.0305, 0.042, 0xffedc9, 8);
        b.box(xx, y + 0.096, 0.497, 0.035, 0.016, 0.005, c);
        b.box(xx, y + 0.01, 0.492, 0.074, 0.03, 0.015, j === 0 ? 0xf59a73 : 0x638da9);
        b.box(xx, y - 0.019, 0.493, 0.045, 0.014, 0.018, 0xf4f1db);
      }
      b.box(0, 0.987 + j * 0.238, 0.47, 0.982, 0.062, 0.058, 0xf4efe4);
      b.box(0, 1.216 + j * 0.238, 0.47, 0.982, 0.015, 0.056, 0xfff6cb, null, 7);
    }
    b.glass(0, 1.345, 0.512, 0.972, 0.766);
    b.box(0.329, 0.733, 0.414, 0.288, 0.335, 0.069, metal);
    b.box(0.32, 0.871, 0.459, 0.241, 0.055, 0.024, 0x303539);
    b.cyl(0.406, 0.759, 0.453, 0.046, 0.03, 0xf49548, 12, [PI / 2, 0, 0]);
    b.box(0.3, 0.644, 0.452, 0.165, 0.048, 0.067, 0x20242d);
    b.box(0.28, 0.782, 0.456, 0.128, 0.06, 0.018, 0x8acdd1);
    b.box(0, 0.38, 0.411, 0.79, 0.23, 0.065, 0x222934);
    b.box(0, 0.416, 0.456, 0.73, 0.11, 0.029, 0x657480, [0.21, 0, 0]);
    label(b, -0.16, 0.77, 0.409, 0.58, 0.18, 'そ よ 風', '#fffcef', '', 'SOYOKAZE', true);
    for (let j = 0; j < 5; j++) b.box(0.38, 0.172 + j * 0.013, 0.405, 0.18, 0.006, 0.01, 0x573540);
    for (const s of [-1, 1])
      b.at(s * 0.558, 0.93, 0, (s * PI) / 2, () => {
        label(b, 0, 0.25, 0.004, 0.63, 0.52, '風', '#fff8ed', '', 'S O Y O K A Z E', true);
      });
  });
}
export function smallBoard(b, x, y, z, yaw, txt = '花束  ¥580', sub = 'OPEN   10:00 – 18:00') {
  b.at(x, y, z, yaw, () => {
    b.block(0, 0, 0.58, 0.44);
    b.shade(0, 0.014, 0, 1, 0.79, 0.47);
    for (const s of [-1, 1]) {
      b.box(s * 0.274, 0.45, 0.117, 0.047, 0.91, 0.065, wood, [-0.17, 0, 0]);
      b.box(s * 0.25, 0.45, -0.128, 0.049, 0.91, 0.046, wood, [0.18, 0, 0]);
    }
    b.at(
      0,
      0.534,
      0.114,
      0,
      () => {
        b.box(0, 0, 0, 0.563, 0.739, 0.036, 0xae7951);
        const tex = b.art.draw('board' + txt, 218, 288, (g, w, h) => {
          g.fillStyle = '#25463e';
          g.fillRect(0, 0, w, h);
          g.strokeStyle = '#e3dda4';
          g.strokeRect(7, 7, w - 14, h - 14);
          type(g, 'Welcome', 110, 45, 31, '#fffde5', 178, true);
          type(g, txt, 110, 106, 31, '#fff6ce', 194, true);
          type(g, sub, 110, 239, 15, '#f2edd4', 194);
          blossom(g, 109, 179, 29, '#ffb8bb');
          blossom(g, 64, 176, 18, '#fff1b6');
          blossom(g, 151, 171, 21, '#fff');
        });
        b.face(0, 0, 0.02, 0.498, 0.667, tex);
      },
      -0.17
    );
  });
}
export function pot(b, x, y, z, size = 0.24, flower = 0, seed = 17, color = 0xbc7452, detail = true) {
  const r = rng(seed),
    h = size * 1.41;
  b.cyl(x, y + h * 0.5, z, size * 0.71, h, color, 10, null, 1.36);
  b.cyl(x, y + h * 0.922, z, size, h * 0.19, tint(color, 1.09), 10);
  b.cyl(x, y + h * 1.021, z, size * 0.867, 0.014, 0x5e453a, 10);
  b.shade(x, y + 0.009, z, size * 3.6, size * 3.2, 0.61);
  const count = detail ? 16 : 9;
  for (let i = 0; i < count; i++) {
    const a = i * 2.399,
      dx = cos(a),
      dz = sin(a);
    const spread = r(0.64, 1.54) * size;
    const stem = h + r(1.05, 2.41) * size + (flower ? 0.22 * size : 0) - spread * 0.25;
    const p = [x + dx * spread * 0.82, y + stem, z + dz * spread * 0.82];
    const leaf = [x + dx * spread, y + h + size * r(0.47, 1.48), z + dz * spread];
    const l = [x + dx * spread * 0.16, y + h * 0.98, z + dz * spread * 0.16];
    const mid = [(l[0] + leaf[0]) * 0.5, y + h + size * 0.89, (l[2] + leaf[2]) * 0.5];
    const c = pick(r, [0x92ba4b, 0x57914e, 0x2a704c, 0x829e37, 0x639c62]);
    const w = size * r(0.19, 0.37);
    b.quad(
      l,
      [mid[0] + dz * w, mid[1], mid[2] - dx * w],
      leaf,
      [mid[0] - dz * w, mid[1], mid[2] + dx * w],
      [tint(c, 0.55), c, tint(c, 1.18), tint(c, 0.82)]
    );
    if (flower && i % 3 !== 0) {
      b.rod(l, p, 0.007, 0x578c4a, 4);
      const s = size * r(0.21, 0.36);
      b.ball(...p, s, s * 0.94, s, tint(flower, r(0.89, 1.15)), 6);
      if (detail) {
        b.ball(p[0], p[1] + s * 0.73, p[2], s * 0.51, s * 0.38, s * 0.51, 0xffc94c, 5);
        for (let j = 0; j < 5; j++)
          b.ball(
            p[0] + s * 0.88 * cos(j * 1.26),
            p[1] + s * 0.59,
            p[2] + s * 0.88 * sin(j * 1.26),
            s * 0.62,
            s * 0.42,
            s * 0.6,
            tint(flower, 1.08),
            5
          );
      }
    }
  }
}

export function bench(b, x, y, z, a) {
  b.at(x, y, z, a, () => {
    b.block(0, 0, 2, 0.6);
    b.shade(0, 0.012, 0, 2.73, 1.08, 0.48);
    for (let j = 0; j < 4; j++) {
      b.box(0, 0.454, j * 0.14 - 0.21, 2, 0.054, 0.125, 0xc48450, null, 4);
      if (j < 3) b.box(0, 0.603 + 0.139 * j, -0.29 - 0.019 * j, 2, 0.127, 0.052, 0xb87d51, [-0.126, 0, 0], 4);
    }
    for (const s of [-1, 1]) {
      b.pipe(
        [
          [s * 0.731, 0, 0.217],
          [s * 0.731, 0.392, 0.217],
          [s * 0.731, 0.392, -0.225],
          [s * 0.731, 0.008, -0.225],
        ],
        0.034,
        metal
      );
      b.rod([s * 0.731, 0.38, -0.312], [s * 0.731, 0.972, -0.387], 0.029, metal);
    }
  });
}
export function clock(b, x, y, z, r) {
  const tex = b.art.draw('clock', 192, 192, (g) => {
    dot(g, 96, 96, 96, '#233737');
    dot(g, 96, 96, 88, '#fff7e5');
    for (let i = 0; i < 12; i++) {
      g.save();
      g.translate(96, 96);
      g.rotate((i * PI) / 6);
      g.fillStyle = '#35423d';
      g.fillRect(-3, -81, 6, 14);
      g.restore();
    }
    g.lineCap = 'round';
    g.strokeStyle = '#3b3233';
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(135, 119);
    g.lineTo(96, 96);
    g.lineTo(96, 41);
    g.stroke();
    dot(g, 96, 96, 7, '#e55939');
  });
  b.cyl(x, y, z, r, 0.098, metal, 24, [PI / 2, 0, 0]);
  b.face(x, y, z + 0.051, r * 2, r * 2, tex);
}
