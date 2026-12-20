import { PI, TAU, sin, cos, pick, rng, tint } from './mesh.js';
import { sidewalk, pathX } from './world.js';
import { shrub } from './garden.js';
import { pot } from './props.js';
import { label, type, dot, blossom } from './graphics.js';

const slate = 0x465265,
  iron = 0x464950,
  wire = 0x383b49;
const facades = [0xffedcd, 0xe5c4b7, 0xe4dec7, 0xe4caa6, 0xd3d2c4, 0xe3eafa, 0xf9e9dc, 0xc8ccc6, 0xd2b7b3];
const roofs = [0x56576a, 0x514b54, 0x535d64, 0x3c6468, 0x865d4f, 0x5d5051];
function ac(b, x, y, z) {
  b.box(x, y, z, 0.992, 0.644, 0.393, 0xe2e2d5);
  b.cyl(x - 0.102, y, z + 0.207, 0.253, 0.03, 0x696f75, 12, [PI / 2, 0, 0]);
  for (let j = 0; j < 5; j++) b.ring(x - 0.102, y, z + 0.227, 0.056 + j * 0.047, 0.008, 0xbbbdb0, null, 12);
  for (const s of [-1, 1]) b.box(x + s * 0.326, y - 0.353, z, 0.063, 0.062, 0.459, slate);
  b.pipe(
    [
      [x + 0.386, y, z],
      [x + 0.646, y, z],
      [x + 0.646, y + 0.72, z],
      [x + 0.646, y + 0.81, z - 0.287],
    ],
    0.043,
    0xb6b6a5
  );
}
function antenna(b, x, h, z) {
  b.cyl(x, h + 0.882, z, 0.021, 1.773, iron, 5);
  b.box(x, h + 1.683, z, 1.473, 0.028, 0.031, iron);
  for (let j = 0; j < 7; j++) b.box(x - 0.643 + j * 0.214, h + 1.683, z, 0.022, 0.028, 0.642 + 0.04 * j, iron);
  for (let s of [-1, 1]) b.rod([x, h + 0.843, z], [x + s * 0.471, h, z + 0.12], 0.014, iron);
}
function house(b, r, x, z, w, angle, near = true) {
  const h = r(5.34, 7.4),
    roof = pick(r, roofs),
    wall = pick(r, facades);
  const frame = pick(r, [0x51433d, 0x43464e, 0x52535c, 0x794b3f]);
  const step = z > 2 ? sidewalk(z) : 0.029;
  const depth = r(5.6, 7.8),
    eaves = r(0.15, 0.36);
  b.at(x, step, z, angle, () => {
    b.box(0, h * 0.5 - 0.11, -depth * 0.5, w, h + 0.22, depth, wall, null, 5);
    b.box(0, 0.289, -depth * 0.5 + 0.04, w + 0.103, 0.66, depth + 0.08, 0xa09e9d);
    b.box(0, h, -depth * 0.5, w + 0.38, 0.169, depth + 0.55, roof);
    const top = h + w * 0.5 * Math.tan(eaves);
    for (const s of [-1, 1]) {
      b.tri(
        [-w * 0.5, h, s === 1 ? 0 : -depth],
        [w * 0.5, h, s === 1 ? 0 : -depth],
        [0, top, s === 1 ? 0 : -depth],
        wall
      );
      b.box(
        s * w * 0.25,
        (h + top) * 0.5 + 0.018,
        -depth * 0.5,
        (w * 0.5) / cos(eaves) + 0.61,
        0.182,
        depth + 0.961,
        roof,
        [0, 0, -s * eaves]
      );
      b.box(
        s * w * 0.251,
        (h + top) * 0.5 + 0.047,
        0.517,
        (w * 0.5) / cos(eaves) + 0.626,
        0.103,
        0.069,
        tint(roof, 1.25),
        [0, 0, -s * eaves]
      );
      if (near) {
        for (let j = 1; j <= 11; j++) {
          const k = j / 11;
          b.box(
            s * k * w * 0.5,
            h + (top - h) * (1 - k) + 0.104,
            -depth * 0.5,
            0.065,
            0.052,
            depth + 0.947,
            tint(roof, 1.136)
          );
        }
        b.cyl(s * (w * 0.5 - 0.146), h * 0.5, 0.131, 0.047, h, tint(wall, 0.705), 6);
      }
    }
    b.box(0, top + 0.109, -depth * 0.5, 0.171, 0.151, depth + 1.034, roof);
    if (r() < 0.66) antenna(b, 0.423, top, -1.741);
    if (near && r() < 0.64)
      for (let i = 0; i < h / 0.211; i++) b.box(0, i * 0.211, 0.012, w, 0.012, 0.021, tint(wall, 0.879));
    for (let j = 0; j < 2; j++)
      for (let i = 0; i < 3; i++) {
        const xx = w * (i - 1) * 0.301,
          yy = j ? h - 1.704 : 1.791;
        if (j === 0 && i === 1) {
          b.box(xx, 1.242, 0.051, 1.426, 2.529, 0.172, frame);
          for (let l = 0; l < 8; l++) b.box(xx - 0.471 + l * 0.139, 1.325, 0.15, 0.077, 2.143, 0.036, 0x93725e);
          b.box(xx, 2.629, 0.343, 2.013, 0.129, 0.813, roof);
          b.box(0.456, 1.051, 0.179, 0.037, 0.451, 0.078, 0xe9cc89);
          continue;
        }
        const ww = Math.min(1.858, w * 0.24),
          glass = pick(r, [0x434858, 0x565d6f, 0x7a8191]);
        b.box(xx, yy, 0.044, ww, 1.443, 0.081, frame);
        b.box(xx, yy, 0.097, ww - 0.123, 1.299, 0.042, glass);
        b.box(xx, yy, 0.128, 0.042, 1.38, 0.047, frame);
        b.box(xx, yy - 0.691, 0.113, ww + 0.173, 0.059, 0.291, frame);
        b.box(xx, yy + 0.8, 0.161, ww + 0.316, 0.067, 0.381, roof, [0.123, 0, 0]);
        if (near) {
          if (r() < 0.64) b.box(xx + ww * 0.244, yy, 0.118, ww * 0.409, 1.273, 0.024, tint(wall, 0.813));
          b.glass(xx, yy, 0.158, ww - 0.098, 1.366);
          b.box(xx, yy + 0.283, 0.151, ww, 0.044, 0.05, frame);
        }
      }
    if (r() < 0.72) {
      b.box(0, h - 2.581, 0.431, w * 0.73, 0.137, 0.913, tint(wall, 0.79));
      b.box(0, h - 2.166, 0.853, w * 0.743, 0.675, 0.102, tint(wall, 0.875));
      b.box(0, h - 1.701, 0.862, w * 0.754, 0.04, 0.036, frame);
      for (let j = -6; j <= 6; j++) b.box(w * 0.06 * j, h - 1.766, 0.862, 0.027, 0.217, 0.035, frame);
      if (near) {
        for (let j = 0; j < 3; j++)
          b.box(
            -1.232 + j * 0.596,
            h - 2.136,
            0.947,
            0.446,
            0.893,
            0.031,
            [0xfff8e1, 0xdac3c0, 0x90abc9][j],
            [-0.043, 0, 0.02]
          );
      }
    }
    if (near) {
      for (const side of [-1, 1]) {
        b.at(side * (w * 0.5 + 0.028), 0, -depth * 0.5, (side * PI) / 2, () => {
          for (let k = -1; k <= 1; k += 2) {
            for (const hh of [1.936, h - 1.529]) {
              const j = k * depth * 0.227;
              b.box(j, hh, 0.014, 1.456, 1.174, 0.089, frame);
              b.box(j, hh, 0.068, 1.341, 1.053, 0.025, 0x566673);
              b.box(j - 0.295, hh, 0.092, 0.477, 0.996, 0.02, 0xaaaaa2);
              b.glass(j, hh, 0.11, 1.331, 1.045);
              b.box(j, hh, 0.139, 0.038, 1.081, 0.051, frame);
              b.box(j, hh + 0.673, 0.141, 1.629, 0.068, 0.317, frame, [0.119, 0, 0]);
            }
          }
          b.cyl(-depth * 0.47, h * 0.5, 0.11, 0.046, h, 0x868788, 6);
        });
      }
      ac(b, -w * 0.26, 0.717, 0.263);
      const x1 = w * 0.284;
      b.box(x1, 0.591, 1.541, w * 0.449, 1.173, 0.211, 0xb8afa1);
      b.box(x1, 1.208, 1.541, w * 0.469, 0.077, 0.279, 0x827e79);
      for (let j = 0; j < 4; j++) b.box(x1, 0.26 * (j + 1), 1.649, w * 0.448, 0.018, 0.019, 0x948f8a);
      for (let j = 0; j < 3; j++) shrub(b, x1 + (j - 1) * 0.983, 1.077, 1.313, r(0.741, 1.189), r);
      pot(b, -1.071, 0.036, 0.871, 0.213, 0xe58875, x + z, 0x996148, false);
    }
  });
  b.flush('house');
}
function hills(b) {
  const r = rng(51001);
  // Distant ridges are real silhouettes, with atmospheric falloff in the shader.
  for (let j = 0; j < 3; j++) {
    const ring = [];
    for (let i = 0; i < 320; i++) {
      const a = (i / 320) * TAU,
        scale = 55 + j * 18;
      const h =
        (0.115 +
          0.045 * j +
          0.043 * cos(6 * a + j) +
          0.029 * sin(17 * a + j * 2) +
          0.022 * sin(32 * a) +
          r(-0.012, 0.024)) *
        scale;
      ring.push([cos(a) * scale, h, 18 + sin(a) * scale]);
    }
    for (let i = 0; i < ring.length; i++) {
      const a = ring[i],
        d = ring[(i + 1) % ring.length];
      const c = [0x54837b, 0x4e7694, 0x6074ac][j];
      b.quad([a[0], -0.86, a[2]], [d[0], -0.86, d[2]], d, a, [tint(c, 0.689), tint(c, 0.689), c, c]);
    }
  }
}
function lane(b) {
  const r = rng(7128);
  for (let j = 0; j < 4; j++) {
    const z = -7.799 - j * 7.93;
    for (const s of [-1, 1]) house(b, r, 7.21 * s, z, r(6.785, 7.735), -s * PI * 0.5, j < 2);
    b.flush('north' + j);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 6; i++) {
      const x = s * (11.66 + i * 7.416);
      if (i === 0) continue;
      house(b, r, x, r(-11.133, -6.467), r(6.755, 7.701), r(-0.12, 0.12), i < 3);
      if (i !== 1) house(b, r, x, r(13.4, 19.692), r(6.689, 8.343), PI, r() < 0.19);
    }
    for (let i = 0; i < 4; i++) {
      const z = 39.684 + i * 7.821;
      house(b, r, s * 7.276 + pathX(z), z, 7.627, (-s * PI) / 2, i < 2);
    }
    b.flush('neighborhood' + s);
  }
  house(b, r, 5.9, -27.58, 7.393, 0.089, false);
  house(b, r, 0, -28.72, 6.076, -0.143, false);
  house(b, r, -5.876, -29.38, 6.7, 0.077, false);
  house(b, r, -20.23, 15.551, 9.449, PI * 0.5);
  house(b, r, 12.815, 6.13, 6.25, -PI / 2);
  house(b, r, 12.168, 11.541, 4.346, -PI / 2);
  house(b, r, -15.283, 21.873, 6.464, PI);
  house(b, r, -21.93, 22.512, 6.473, PI);
  house(b, r, 1.123, 55.762, 6.357, PI, false);
  b.flush('edge');
  b.ground(0, 0.003, -5.24, 103, 3.278, 0x88848a, null, 0, 3);
  for (const s of [-1, 1]) {
    b.ground(s * 24.71, 0.009, -3.86, 43.625, 0.079, 0xf6ebd9);
    b.ground(s * 3.051, 0.008, -17.29, 0.091, 27.597, 0xffecd2);
  }
  b.flush('north lane');
}
export function town(b) {
  hills(b);
  b.flush('ridges');
  lane(b);
}

function pole(b, x, z, transformer, lamp) {
  const y = sidewalk(z),
    s = Math.sign(x);
  b.at(x, y, z, 0, () => {
    b.cyl(0, 4.367, 0, 0.156, 8.776, 0x908f8e, 12, null, 0.702, 5);
    b.cyl(0, 0.721, 0, 0.168, 1.442, 0xe4b13e, 12);
    for (let i = 0; i < 4; i++) b.cyl(0, 0.238 + i * 0.352, 0, 0.169, 0.157, 0x3b3b46, 12);
    b.cyl(0, 1.625, 0, 0.159, 0.093, 0x43434a, 12);
    for (let i = 0; i < 9; i++)
      b.box((i % 2 ? 1 : -1) * 0.167, 2 + i * 0.497, 0.022, 0.277, 0.027, 0.042, iron);
    b.at(0, 2.071, 0, (-s * PI) / 2, () => label(b, 0, 0, 0.167, 0.182, 0.123, '東  25', '#2d3e49', '#e9eeda'));
    for (let j = 0; j < 3; j++) {
      const y = [8.133, 7.386, 5.357][j];
      b.box(0, y, 0, 2.019, 0.093, 0.098, iron);
      b.rod([0, y - 0.63, 0], [0.79, y, 0], 0.029, iron);
      b.rod([0, y - 0.63, 0], [-0.79, y, 0], 0.029, iron);
      for (let k = -1; k <= 1; k++) {
        b.cyl(0.893 * k, y + 0.108, 0, 0.044, 0.254, 0x6e7074, 6);
        for (let i = 0; i < 3; i++) b.cyl(0.893 * k, y + 0.083 + i * 0.061, 0, 0.078, 0.032, 0xd3d1c4, 7);
      }
    }
    if (transformer) {
      for (let i = 0; i < 2; i++) {
        const x = (0.392 + i * 0.487) * s;
        b.cyl(x, 6.537, 0.02, 0.221, 0.769, 0x7e8a8a, 12);
        b.cyl(x, 6.953, 0.02, 0.245, 0.083, 0x626b72, 12);
        b.cyl(x, 6.317, 0.02, 0.227, 0.049, 0x565e6b, 12);
        b.rod([x, 6.944, 0.054], [x - 0.196, 7.497, 0], 0.029, iron);
      }
      b.box(0.522 * s, 6.144, 0, 1.258, 0.121, 0.344, iron);
      b.box(-0.307 * s, 5.551, 0.023, 0.389, 0.559, 0.381, 0x465962);
      b.ring(-0.287 * s, 4.643, 0, 0.235, 0.027, 0x252a36, [0, PI / 2, 0]);
    }
    if (lamp) {
      b.pipe(
        [
          [0, 3.793, 0],
          [-s * 0.437, 4.565, 0],
          [-s * 1.308, 4.733, 0],
        ],
        0.049,
        iron
      );
      b.box(-s * 1.369, 4.707, 0, 0.796, 0.117, 0.334, iron);
      b.ball(-s * 1.358, 4.633, 0, 0.338, 0.089, 0.158, 0xffe6ac, 8, null, 7);
    }
    b.circle(0, 0, 0.184);
    b.shade(0, 0.011, 0, 0.804, 0.873, 0.451);
  });
}
function wires(b) {
  const r = rng(12121);
  for (const s of [-1, 1]) {
    const zs =
      s === 1 ? [-16, -3.8, 12.162, 27.786, 40.251, 53.624] : [-19, -7.822, 10.52, 28.61, 36.526, 51.425];
    let last;
    for (const [i, z] of zs.entries()) {
      const x = s * (z < 0 ? 4.039 : z === 28.61 ? 3.993 : 3.529) + pathX(z);
      pole(b, x, z, i % 2 === 0, i % 2 === 1);
      if (last) {
        for (const [j, off] of [
          [8.374, -0.89],
          [8.374, 0.89],
          [8.374, 0],
          [7.642, -0.89],
          [7.642, 0.89],
          [5.602, 0.89],
          [5.602, -0.89],
          [5.33, 0.22],
          [5.127, 0.185],
        ]) {
          b.wire(
            [last.x + off, sidewalk(last.z) + j, last.z],
            [x + off, sidewalk(z) + j, z],
            r(0.26, 0.612),
            j < 6 ? 0.017 : 0.011,
            wire
          );
        }
        for (let i = 0; i < 2; i++)
          b.wire(
            [x, sidewalk(z) + 5.36 + i * 0.139, z],
            [s * 6.056 + pathX(z), sidewalk(z) + 4.502, z - 3.02 + i * 0.183],
            0.611,
            0.012,
            wire
          );
      }
      last = { x, z };
    }
    b.flush('utility' + s);
  }
  for (const z of [10.52, 28.61, 36.526]) {
    const z1 = z < 13 ? 12.162 : z < 31 ? 27.786 : 40.251;
    for (let i = 0; i < 3; i++) {
      const y = sidewalk(z) + 5.5 + i * 0.233;
      b.wire([-3.529, y, z], [3.529, y + 0.217, z1], 0.522 + i * 0.229, 0.0123, wire);
    }
  }
  b.flush('lines');
}
function enamel(b, x, z) {
  const pole = 0xc2bdb3;
  b.at(x, sidewalk(z), z, -0.161, () => {
    b.cyl(0, 2.115, 0, 0.048, 4.23, pole, 10);
    b.circle(0, 0, 0.107);
    b.box(-0.504, 3.914, 0, 2.587, 0.729, 0.115, 0xc1b8a1);
    label(
      b,
      -0.504,
      3.914,
      0.069,
      2.543,
      0.682,
      '← 桜 沢 駅',
      '#fffeef',
      '#2b70a0',
      'Sakurazawa Sta.',
      false,
      false,
      10
    );
    const speed = b.art.draw('limit', 144, 144, (g) => {
      dot(g, 72, 72, 72, '#c43437');
      dot(g, 72, 72, 61, '#fffcec');
      type(g, '30', 72, 79, 69, '#25517a');
    });
    b.cyl(0, 3.011, 0, 0.385, 0.076, 0xa8a5a2, 28, [PI / 2, 0, 0]);
    b.face(0, 3.011, 0.051, 0.77, 0.77, speed);
    const no = b.art.draw('no parking', 144, 144, (g) => {
      dot(g, 72, 72, 72, '#c43437');
      dot(g, 72, 72, 61, '#204d8e');
      g.translate(72, 72);
      g.rotate(-0.77);
      g.fillStyle = '#ca3f42';
      g.fillRect(-6, -69, 12, 138);
    });
    b.cyl(0, 2.185, 0, 0.337, 0.068, 0xaea9a0, 28, [PI / 2, 0, 0]);
    b.face(0, 2.185, 0.051, 0.674, 0.674, no);
  });
}

function streetLamp(b, x, z, s) {
  b.at(x, sidewalk(z), z, 0, () => {
    const green = 0x295653;
    b.circle(0, 0, 0.189);
    b.cyl(0, 1.841, 0, 0.066, 3.68, green, 9);
    b.cyl(0, 0.567, 0, 0.147, 1.134, green, 8, null, 0.703);
    b.cyl(0, 0.12, 0, 0.189, 0.194, green, 10);
    for (const h of [1.089, 2.72, 3.38]) b.cyl(0, h, 0, 0.108, 0.075, 0xdca558, 8);
    b.pipe(
      [
        [0, 3.251, 0],
        [s * 0.48, 3.683, 0],
        [s * 1.018, 3.681, 0],
      ],
      0.051,
      green
    );
    b.cyl(s * 0.951, 3.395, 0, 0.199, 0.506, 0xfff0c3, 6, null, 1.23, 7);
    b.cyl(s * 0.951, 3.727, 0, 0.351, 0.179, green, 6, null, 0.29);
    b.ball(s * 0.951, 3.891, 0, 0.067, 0.094, 0.067, 0xc39854);
    for (let j = 0; j < 6; j++) {
      const a = (j * PI) / 3;
      b.rod(
        [s * 0.951 + 0.198 * sin(a), 3.139, 0.198 * cos(a)],
        [s * 0.951 + 0.246 * sin(a), 3.654, 0.246 * cos(a)],
        0.019,
        green
      );
    }
    b.cyl(s * 0.951, 3.115, 0, 0.217, 0.089, green, 6, null, 1.061);
    const tex = b.art.draw('banner', 126, 258, (g, w, h) => {
      g.fillStyle = '#287775';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ef949b';
      g.fillRect(0, 210, w, 48);
      for (let j = 0; j < 3; j++) type(g, '桜祭り'[j], 63, 51 + j * 57, 52, '#ffedc1', 88, true);
      blossom(g, 25, 211, 27);
      blossom(g, 101, 14, 31);
      blossom(g, 98, 171, 14);
      type(g, '桜沢商店街', 63, 235, 16, '#fff6df');
    });
    for (const h of [1.549, 2.757]) b.rod([0, h, 0], [s * 0.698, h, 0], 0.023, green);
    b.face(s * 0.368, 2.155, 0, 0.556, 1.18, tex);
  });
}
export function utilities(b) {
  wires(b);
  enamel(b, 3.981, 14.84);
  streetLamp(b, -3.526, 26.482, 1);
  streetLamp(b, 3.531, 32.915, -1);
  streetLamp(b, -15.828, 13.076, 1);
  streetLamp(b, 3.67, 20.89, -1);
  b.flush('signs');
}
