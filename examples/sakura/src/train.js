import { passenger } from './neighbors.js';
import * as T from 'three';
import { PI } from './mesh.js';
import { label, blossom, dot, type } from './graphics.js';
const cream = 0xfff3d9,
  body = 0xf7ebd7,
  line = 0xbe3d50,
  deep = 0x914050,
  metal = 0x4a515c,
  dark = 0x262f3a;

const clamp = (t) => Math.min(1, Math.max(t, 0));
const ease = (t) => {
  let x = clamp(t);
  return x * x * (3 - 2 * x);
};
export const cycle = 42;
// All times refer to the same axle origin. A parabolic braking segment joins
// the cruise without a velocity jump. The tail clears the crossing before stop.
export function timetable(t) {
  const a = ((t % cycle) + cycle) % cycle;
  const stop = 16.625;
  const brake = Math.max(0, Math.min(stop - 6.5, a - 6.5));
  const depart = Math.max(a - 27, 0);
  const x =
    a < 6.5
      ? 57 - 8 * a
      : 5 -
        8 * brake +
        (4 * brake * brake) / (stop - 6.5) -
        (depart <= 10 ? 0.4 * depart * depart : 40 + 8 * (depart - 10));
  const speed = a <= 6.5 ? 8 : a < stop ? (8 * (stop - a)) / (stop - 6.5) : Math.min(8, depart * 0.8);
  const door = ease((a - 17.21) / 1.04) - ease((a - 24.88) / 1.24);
  const barrier = ease((a - 1.21) / 3.424) - ease((a - 14.28) / 2.86);
  return { a, x, speed, door, barrier, bell: a < 14.53, flash: a < 16.95 };
}
function nose(b, front) {
  b.at(0, 0, 0, front ? -PI / 2 : PI / 2, () => {
    b.box(0, 1.338, 7.216, 2.516, 0.995, 0.164, body);
    b.box(0, 2.938, 7.196, 2.493, 0.331, 0.176, body);
    b.box(0, 2.306, 7.313, 2.396, 1.099, 0.044, 0x303a40);
    for (const s of [-1, 1]) {
      b.box(s * 0.613, 2.297, 7.339, 1.132, 0.951, 0.021, 0x577383);
      b.box(s * 0.597, 2.192, 7.353, 0.993, 0.536, 0.009, 0x45586a);
      b.glass(s * 0.626, 2.316, 7.369, 1.076, 0.896);
      b.box(s * 1.224, 2.329, 7.253, 0.108, 1.105, 0.154, cream);
      b.rod([s * 0.299, 1.865, 7.385], [s * 0.771, 2.151, 7.393], 0.013, 0x1b282a);
      b.rod([s * 0.588, 2.066, 7.394], [s * 0.974, 2.391, 7.398], 0.015, 0x202831);
      b.cyl(s * 1.242, 1.87, 7.147, 0.107, 1.944, cream, 12);
    }
    b.box(0, 1.36, 7.334, 2.528, 0.262, 0.063, line);
    b.box(0, 1.146, 7.313, 2.504, 0.036, 0.037, deep);
    b.box(0, 0.916, 7.318, 2.512, 0.103, 0.052, metal);
    b.box(0, 0.65, 7.024, 2.143, 0.447, 0.252, metal);
    b.box(0, 0.655, 7.293, 0.467, 0.227, 0.438, dark);
    b.box(0, 0.552, 7.048, 2.223, 0.058, 0.315, 0x898d8c);
    for (const s of [-1, 1]) {
      b.cyl(s * 0.898, 1.416, 7.395, 0.199, 0.081, metal, 18, [PI / 2, 0, 0]);
      b.cyl(s * 0.898, 1.416, 7.45, 0.145, 0.047, front ? 0xffefb2 : 0xff4533, 18, [PI / 2, 0, 0], 1, 7);
      b.cyl(s * 0.898, 1.416, 7.481, 0.094, 0.018, front ? 0xffffff : 0xe82723, 16, [PI / 2, 0, 0], 1, 7);
      b.cyl(s * 1.126, 1.092, 7.354, 0.047, 0.05, 0xb83431, 12, [PI / 2, 0, 0]);
    }
    label(
      b,
      0,
      2.929,
      7.33,
      1.017,
      0.238,
      front ? '青 葉 町' : '花 見 坂',
      '#ffe2a2',
      '#252e31',
      '',
      false,
      false,
      6
    );
    label(b, -0.825, 2.613, 7.385, 0.417, 0.177, '普 通', '#fff7eb', '#25505c');
    label(b, 0.764, 2.025, 7.396, 0.438, 0.151, '1203', '#f8f4e2');
    b.cyl(0, 1.446, 7.382, 0.328, 0.103, deep, 24, [PI / 2, 0, 0]);
    const mark = b.art.draw('train logo', 172, 172, (g) => {
      dot(g, 86, 86, 86, '#fff0c5');
      dot(g, 86, 86, 81, '#c24b6b');
      blossom(g, 86, 66, 51);
      type(g, 'さくら号', 86, 132, 21, '#fff7c8');
    });
    b.face(0, 1.446, 7.439, 0.619, 0.619, mark, 0xffffff, 10);
  });
}

function coach(b, front) {
  b.box(0, 0.855, 0, 14.29, 0.164, 2.65, metal);
  b.box(0, 0.93, 0, 14.257, 0.048, 2.644, 0xbdb19c);
  b.box(0, 3.102, 0, 14.271, 0.149, 2.688, 0xd2d3ca);
  b.box(0, 3.218, 0, 14.216, 0.099, 2.441, 0xa3a5a7);
  b.box(0, 0.564, 0, 6.659, 0.524, 2.019, dark);
  b.box(front ? 6.997 : -6.997, 1.884, 0, 0.155, 2.106, 2.605, metal);
  nose(b, front);
  for (const s of [-1, 1]) {
    // The cab, door pockets, seats and windows surround a continuous aisle.
    const z = s * 1.28;
    b.box(0, 2.899, z, 14.213, 0.303, 0.128, body);
    b.box(0, 2.854, z + s * 0.063, 14.239, 0.063, 0.016, line);
    b.box(0, 3.067, z + s * 0.035, 14.312, 0.054, 0.11, metal);
    b.box(0, 2.952, s * 0.662, 13.94, 0.051, 0.104, 0xfff9d7, null, 7);
    b.rod([-6.94, 2.648, s * 0.682], [6.94, 2.648, s * 0.682], 0.019, 0x878883);
    for (let i = 0; i < 26; i++) {
      const x = -6.1 + i * 0.486;
      b.rod([x, 2.641, s * 0.682], [x, 2.464, s * 0.682], 0.012, 0xebdbc2);
      b.ring(x, 2.384, s * 0.682, 0.083, 0.013, 0xf8eee7, null, 12);
    }
    for (const [x, w, n] of [
      [-6.336, 1.591, 1],
      [-2.436, 3.543, 2],
      [2.436, 3.543, 2],
      [6.336, 1.591, 1],
    ]) {
      b.box(x, 1.316, z, w, 0.878, 0.139, body);
      b.box(x, 1.335, z + s * 0.072, w, 0.225, 0.019, line);
      b.box(x, 1.145, z + s * 0.071, w, 0.037, 0.023, deep);
      b.box(x, 0.964, z + s * 0.061, w, 0.041, 0.054, metal);
      b.box(x, 1.77, z, w, 0.065, 0.176, metal);
      b.box(x, 2.714, z, w, 0.075, 0.176, metal);
      b.box(x, 1.234, s * 0.941, w - 0.183, 0.131, 0.553, 0x588b8c);
      b.box(x, 1.455, s * 1.133, w - 0.177, 0.412, 0.155, 0x476b70, [s * 0.134, 0, 0]);
      for (let j = 0; j <= n; j++) {
        const xx = x - w * 0.5 + (j * w) / n;
        b.box(xx, 2.253, z, 0.133, 1.133, 0.143, cream);
        b.box(xx, 2.246, z - s * 0.096, 0.069, 1.045, 0.061, metal);
        if (j < n) {
          b.glass(xx + (w * 0.5) / n, 2.237, z, w / n - 0.081, 0.986);
          b.box(xx + (w * 0.5) / n, 2.478, z, w / n - 0.088, 0.028, 0.053, metal);
        }
      }
    }
    for (const x of [-4.88, 0, 4.88]) {
      for (const k of [-1, 1]) {
        b.box(x + k * 0.678, 1.832, z, 0.054, 1.946, 0.18, metal);
        b.rod([x + 0.815 * k, 0.97, 0.74 * s], [x + 0.815 * k, 2.637, 0.74 * s], 0.023, 0xacaeab);
      }
      b.box(x, 0.951, z, 1.331, 0.052, 0.18, 0xead271);
    }
    b.at(0, 0, 1.39 * s, s > 0 ? 0 : PI, () => {
      label(b, 2.468, 1.332, 0.001, 1.115, 0.168, '桜 沢 電 鉄', '#fff4d1', '', '', true);
      label(b, -2.336, 1.606, 0.001, 0.494, 0.151, front ? '1203' : '1204', '#543e34');
    });
    for (const axle of [-4.926, 4.926]) {
      b.box(axle, 0.527, 0.637 * s, 2.532, 0.271, 0.534, 0x444a52);
      for (const d of [-0.784, 0.784]) {
        b.cyl(axle + d, 0.477, 0.589 * s, 0.305, 0.138, 0x292e36, 16, [PI / 2, 0, 0]);
        b.cyl(axle + d, 0.478, 0.958 * s, 0.128, 0.118, 0x626777, 8, [PI / 2, 0, 0]);
      }
      for (let i = 0; i < 5; i++) b.box(axle, 0.329 + i * 0.096, 1.027 * s, 0.46, 0.052, 0.12, metal);
    }
  }
  for (const [seat, id] of [
    [-3.142, 0],
    [1.773, 1],
    [3.391, 2],
  ]) {
    passenger(b, seat, 0.87, -0.942, 0, id, true, true);
  }
  for (const x of [-4.15, 1.314, 4.823]) {
    b.box(x, 3.392, 0, 1.979, 0.271, 1.422, 0xb5bdc0);
    for (let i = 0; i < 12; i++) b.box(x - 0.8 + i * 0.144, 3.541, 0, 0.047, 0.024, 1.031, 0x5c6b73);
  }
  if (front) {
    for (const s of [-1, 1]) {
      b.pipe(
        [
          [-2, 3.298, s * 0.446],
          [-0.801, 3.914, s * 0.466],
          [-2.039, 4.726, s * 0.513],
        ],
        0.034,
        metal
      );
      b.rod([-2.139, 4.759, -0.901], [-2.139, 4.759, 0.901], 0.026, dark);
    }
  }
  b.shade(0, 0.209, 0, 22.6, 4.12, 0.87);
}
function doorLeaves(b, sign) {
  for (const x of [-4.88, 0, 4.88]) {
    const xx = x + sign * 0.329;
    b.box(xx, 1.372, 1.221, 0.649, 0.826, 0.078, 0xc8c8bd);
    b.box(xx, 1.334, 1.264, 0.649, 0.213, 0.018, line);
    b.box(xx, 1.145, 1.265, 0.649, 0.037, 0.018, deep);
    b.box(xx, 2.684, 1.221, 0.655, 0.234, 0.086, 0xc8c8bd);
    for (const d of [-1, 1]) b.box(xx + d * 0.284, 2.163, 1.218, 0.077, 0.942, 0.09, 0xcbccc4);
    b.box(xx - sign * 0.293, 1.88, 1.271, 0.017, 1.834, 0.019, 0x584c45);
    b.glass(xx, 2.175, 1.231, 0.498, 0.819);
    b.box(xx, 1.921, 1.232, 0.169, 0.073, 0.025, 0xe88148);
  }
}
export function buildTrain(b, scene) {
  const train = new T.Group();
  scene.add(train);
  train.userData.dynamic = true;
  const doors = [];
  for (let i = 0; i < 2; i++) {
    const x = 7.21 + i * 14.948;
    b.at(x, 0, 0, 0, () => {
      coach(b, !i);
      for (const s of [-1, 1]) b.at(0, 0, 0, PI, () => doorLeaves(b, s));
    });
    b.flush('car', train);
    for (const s of [-1, 1]) {
      const leaves = new T.Group();
      train.add(leaves);
      b.at(x, 0, 0, 0, () => doorLeaves(b, s));
      b.flush('sliding doors', leaves);
      doors.push({ leaves, s });
    }
  }
  b.box(14.68, 1.874, 0, 0.924, 2.283, 2.124, dark);
  for (let i = 0; i < 6; i++) b.box(14.306 + i * 0.15, 1.866, 0, 0.068, 2.377, 2.28, metal);
  b.flush('bellows', train);
  return ({ x, door }) => {
    train.position.x = x;
    for (const { leaves, s } of doors) leaves.position.x = s * door * 0.682;
  };
}
