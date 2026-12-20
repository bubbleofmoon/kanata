import { PI, TAU, sin, cos, tint } from './mesh.js';
import { deck, sidewalk } from './world.js';
const skin = 0xffd1af,
  ink = 0x392a32,
  shoe = 0x493439;
const styles = [
  [0x52373f, 0xfff2db, 0x4b7284, 0xc37c59],
  [0x312934, 0x677b93, 0x302c3e, 0x673f38],
  [0x774131, 0xead1b5, 0x325a50, 0xdba363],
];
function tailoring(b, rows, c, n = 14, pleats = false) {
  const rings = rows.map(([y, width, depth, z]) =>
    Array.from({ length: n }, (_, i) => {
      const a = (i * TAU) / n,
        k = pleats && i % 2 ? 0.926 : 1;
      return [sin(a) * width * k, y, z + cos(a) * depth * k];
    })
  );
  for (let i = 1; i < rings.length; i++) {
    const row = rings[i],
      prev = rings[i - 1];
    for (let j = 0; j < n; j++) {
      const k = (j + 1) % n;
      b.quad(prev[j], prev[k], row[k], row[j], pleats && j % 2 ? tint(c, 0.88) : c);
    }
  }
}
function head(b, hair, short) {
  b.ball(0, 0.018, 0.016, 0.124, 0.145, 0.114, skin, 16);
  b.ball(0, 0.082, -0.015, 0.147, 0.153, 0.149, hair, 16);
  b.ball(0, short ? 0.011 : -0.037, -0.062, 0.142, short ? 0.13 : 0.195, 0.128, hair, 12);
  for (const s of [-1, 1]) {
    b.ball(s * 0.117, 0.012, 0.053, 0.028, 0.095, 0.036, hair, 8, [0.03, 0, s * 0.052]);
    b.ball(s * 0.051, 0.012, 0.122, 0.012, 0.021, 0.008, ink, 10);
    b.ball(s * 0.049, 0.02, 0.128, 0.0038, 0.005, 0.004, 0xfffbe6, 6);
    b.rod([s * 0.032, 0.034, 0.125], [s * 0.072, 0.036, 0.115], 0.004, ink);
    b.rod([s * 0.033, 0.057, 0.124], [s * 0.066, 0.064, 0.113], 0.003, hair);
    b.ball(s * 0.073, -0.016, 0.109, 0.018, 0.006, 0.004, 0xf79b89, 7);
    if (!short) {
      b.ball(s * 0.132, -0.055, 0.014, 0.035, 0.156, 0.071, hair, 9, [0.126, 0, s * 0.067]);
      b.rod([s * 0.138, 0.004, 0.095], [s * 0.101, -0.18, 0.127], 0.016, hair, 6, 0.17);
    }
  }
  for (let j = -3; j <= 3; j++) {
    b.ball(
      j * 0.033,
      0.116 - 0.008 * Math.abs(j),
      0.12 - 0.004 * j * j,
      0.031,
      0.065,
      0.029,
      hair,
      7,
      [0.102, 0, 0.33]
    );
  }
  b.rod([-0.013, -0.061, 0.111], [0.014, -0.061, 0.111], 0.003, 0xb35050);
  if (!short) {
    b.ball(0, 0.133, -0.142, 0.077, 0.084, 0.068, tint(hair, 1.09));
    b.ball(-0.132, 0.079, 0.045, 0.014, 0.019, 0.036, 0xffb6a4, 7);
  }
}

export function passenger(b, x, y, z, yaw, id = 0, sit = false, car = false) {
  const [hair, top, skirt, bag] = styles[id];
  b.at(x, y, z, yaw, () => {
    const waist = sit ? 0.568 : 0.964;
    if (!car) b.circle(0, 0, sit ? 0.369 : 0.244);
    const h = waist;
    if (!sit) b.shade(0, 0.018, 0, 0.76, 0.61, 0.515);
    for (const s of [-1, 1]) {
      const offset = s * 0.082,
        shift = s * 0.056;
      const knee = [offset, h - 0.427, sit ? 0.375 : shift];
      b.rod([offset * 0.91, h - 0.055, 0], knee, 0.092, id === 1 ? skirt : 0x404053, 9, 0.76);
      b.rod(knee, [offset, 0.079, sit ? 0.406 : shift - 0.026], 0.061, id === 1 ? skirt : skin, 9, 0.724);
      b.rod(
        [offset, 0.238, sit ? 0.391 : shift - 0.015],
        [offset, 0.067, sit ? 0.41 : shift - 0.025],
        0.055,
        id === 1 ? skirt : 0x3c3343,
        9,
        0.853
      );
      b.ball(offset, 0.058, sit ? 0.454 : shift + 0.025, 0.062, 0.057, 0.129, shoe, 9);
      if (sit) b.rod([offset, h - 0.098, 0], [offset, h - 0.122, 0.364], 0.108, skirt, 9, 0.961);
    }
    if (!sit)
      tailoring(
        b,
        [
          [0.425, 0.267, 0.227, 0],
          [0.474, 0.267, 0.222, 0],
          [0.792, 0.183, 0.165, -0.02],
          [0.981, 0.126, 0.112, 0],
        ],
        skirt,
        24,
        true
      );
    tailoring(
      b,
      [
        [h - 0.106, 0.17, 0.137, -0.002],
        [h + 0.038, 0.146, 0.112, 0.01],
        [h + 0.248, 0.184, 0.129, 0.018],
        [h + 0.356, 0.175, 0.109, 0],
        [h + 0.413, 0.08, 0.081, 0],
      ],
      top
    );
    b.cyl(0, h + 0.443, 0, 0.06, 0.132, skin);
    b.at(0, h + 0.571, 0.021, -0.18, () => head(b, hair, id === 1), sit ? 0.265 : 0.143);
    for (const s of [-1, 1]) {
      b.tri(
        [s * 0.093, h + 0.423, 0.076],
        [s * 0.012, h + 0.29, 0.154],
        [s * 0.119, h + 0.34, 0.119],
        0xfcfaf0
      );
      const elbow = [s * 0.219, h + 0.113, 0.079],
        hand = [s * 0.091, h + 0.17, 0.261];
      b.ball(s * 0.166, h + 0.308, 0, 0.067, 0.074, 0.075, top);
      b.rod([s * 0.163, h + 0.336, 0], elbow, 0.074, top, 10, 0.887);
      b.ball(...elbow, 0.067, 0.072, 0.069, top);
      b.rod(elbow, hand, 0.066, top, 10, 0.742);
      b.ball(...hand, 0.036, 0.046, 0.047, skin);
      b.box(s * 0.062, h + 0.183, 0.253, 0.121, 0.178, 0.036, 0x804454, [0.282, -s * 0.326, 0.024]);
      b.box(s * 0.059, h + 0.192, 0.241, 0.11, 0.178, 0.032, 0xffecd3, [0.282, -s * 0.326, 0.024]);
    }
    if (!sit) {
      b.rod([-0.141, h + 0.363, 0.051], [0.184, h - 0.094, 0.103], 0.014, bag);
      b.box(0.184, h - 0.122, 0.024, 0.098, 0.227, 0.281, bag, [0.156, 0, 0.095]);
      b.box(0.239, h - 0.085, 0.025, 0.014, 0.099, 0.281, tint(bag, 1.134), [0.156, 0, 0.086]);
      b.box(0.25, h - 0.121, 0.029, 0.018, 0.032, 0.021, 0xefc566);
    }
  });
}
export function neighbors(b) {
  passenger(b, -10.346, deck, 3.068, PI + 0.267, 0);
  passenger(b, -17.732, deck, 5.593, PI, 1, true);
  passenger(b, -16.015, sidewalk(18.61), 18.634, PI - 0.263, 2, true);
  b.flush('waiting passengers');
  // A curled calico, resting on the station bench.
  b.at(-12.536, sidewalk(15.72) + 0.567, 17.36, 0.176, () => {
    const ivory = 0xffecd0;
    b.shade(0, 0.023, 0, 0.794, 0.421, 0.44);
    b.ball(0, 0.144, 0, 0.323, 0.167, 0.17, ivory, 14);
    b.ball(-0.09, 0.195, 0.005, 0.177, 0.13, 0.172, 0xdf9563, 12);
    b.ball(-0.227, 0.172, 0.002, 0.097, 0.097, 0.126, 0x594145);
    b.ball(0.197, 0.237, 0.059, 0.17, 0.141, 0.154, ivory, 14);
    b.ball(0.267, 0.302, 0.078, 0.097, 0.094, 0.127, 0xc37d4b, 10);
    for (const s of [-1, 1]) {
      const x = 0.197 + s * 0.083;
      b.cyl(x, 0.36, 0.063, 0.074, 0.172, s > 0 ? 0xce8251 : 0x544146, 4, [0, 0, -s * 0.213], 0.03);
      b.rod([x - 0.027, 0.249, 0.192], [x + 0.024, 0.252, 0.192], 0.008, 0x4f3530);
      b.ball(0.179 + s * 0.081, 0.065, 0.169, 0.064, 0.046, 0.068, ivory, 10);
    }
    b.ball(0.197, 0.228, 0.208, 0.021, 0.013, 0.011, 0xc26866);
    b.pipe(
      [
        [-0.234, 0.144, -0.112],
        [-0.333, 0.096, 0.027],
        [-0.252, 0.091, 0.122],
        [-0.15, 0.064, 0.189],
        [0.024, 0.068, 0.18],
      ],
      0.042,
      0x684438,
      8
    );
  });
  b.flush('sleeping cat');
}
