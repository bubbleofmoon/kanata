import { PI, TAU, rng } from './mesh.js';
import { label, textArt, poster, schedule, blossom, type, dot } from './graphics.js';
import { curb, deck, sidewalk } from './world.js';
import { clock, pot, bench, vending, bike } from './props.js';
import { shrub, grass } from './garden.js';

const forest = 0x294e48,
  cedar = 0x7e513d,
  lintel = 0x583f35,
  cream = 0xffedcf;
const stone = 0xcac5bc,
  iron = 0x43535a;
const name = '桜 沢 駅',
  en = 'S A K U R A Z A W A';

function tile(b, x, y, z, len, yaw = 0, dots = false) {
  const rect = b.art.draw('tile' + dots, 120, 120, (g, w, h) => {
    g.fillStyle = '#ffca43';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c88727';
    g.strokeStyle = '#d8a535';
    g.strokeRect(0, 0, w, h);
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < (dots ? 4 : 1); j++) {
        const x = 15 + i * 30,
          y = 15 + j * 30;
        if (dots) {
          dot(g, x, y, 8, '#ce9129');
          dot(g, x - 1, y - 2, 7, '#ffe270');
        } else {
          g.fillStyle = '#d8a035';
          g.fillRect(x - 5, 8, 10, 106);
          g.fillStyle = '#ffdf78';
          g.fillRect(x - 6, 6, 10, 105);
        }
      }
  });
  b.at(x, y, z, yaw, () => {
    const n = Math.round(len / 0.346);
    for (let j = 0; j < n; j++)
      b.ground(0, 0, ((j - (n - 1) / 2) * len) / n, 0.344, len / n - 0.006, 0xffffff, rect);
  });
}
function ticket(b, x, y, z) {
  b.at(x, y, z, 0, () => {
    b.block(0, 0, 0.704, 0.526);
    b.box(0, 0.82, 0, 0.704, 1.645, 0.49, 0xe6e7e1);
    b.box(0, 0.98, 0.27, 0.622, 0.96, 0.13, 0x458079);
    b.box(0, 1.209, 0.34, 0.471, 0.32, 0.056, 0x24333c);
    const fare = b.art.draw('fare', 180, 126, (g, w, h) => {
      g.fillStyle = '#f7f5ea';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#425f70';
      g.fillRect(0, 0, w, 24);
      type(g, '行き先を選択', 88, 13, 16, '#fff');
      for (let i = 0; i < 3; i++)
        for (let j = 0; j < 3; j++) {
          g.fillStyle = i === 1 ? '#f4c977' : '#ceebde';
          g.fillRect(6 + i * 58, 30 + j * 31, 51, 27);
          type(g, String(160 + 30 * (i + j * 3)), 31 + i * 58, 44 + j * 31, 16, '#224043');
        }
    });
    b.face(0, 1.213, 0.373, 0.434, 0.29, fare, 0xffffff, 6);
    b.box(-0.118, 0.91, 0.363, 0.273, 0.055, 0.028, 0x19242d);
    b.box(0.158, 0.903, 0.372, 0.144, 0.145, 0.034, 0x223742);
    b.box(0, 0.614, 0.353, 0.494, 0.132, 0.039, 0x29323a);
    b.box(0, 0.56, 0.427, 0.521, 0.028, 0.118, 0x79878b);
    label(b, 0, 1.545, 0.259, 0.6, 0.153, 'きっぷ　Tickets', '#344a52');
  });
}
function gate(b, x) {
  b.block(x, 0.413, 0.342, 1.55);
  b.box(x, 0.424, 0.413, 0.342, 0.849, 1.57, 0xa7b3b3);
  b.box(x, 0.886, 0.413, 0.354, 0.117, 1.62, 0x354e49);
  b.box(x, 0.681, 1.213, 0.282, 0.204, 0.041, 0x182936);
  b.box(x, 0.349, 1.205, 0.293, 0.078, 0.029, 0x36786d);
  b.cyl(x, 0.955, 0.921, 0.123, 0.037, 0x62cfe1, 12, null, 1, 7);
  label(b, x, 0.68, 1.244, 0.223, 0.173, '↑', '#91ffa0', '', '', false, false, 6);
  b.shade(x, 0.011, 0.413, 0.714, 2.138, 0.52);
}
function station(b) {
  b.at(-8.5, deck, 8.05, 0, () => {
    // Open central passage through the station. The shop wings carry the roof.
    b.box(0, -0.429, 0.226, 8.45, 0.852, 3.93, stone);
    b.box(0, 3.066, 0.15, 8.462, 0.798, 3.98, cream);
    b.box(0, 2.606, 0.08, 8.62, 0.211, 4.293, lintel);
    for (const s of [-1, 1]) {
      const x = s * 3.106;
      b.box(x, 1.35, 0.18, 2.216, 2.68, 3.88, cream);
      b.block(x, 0.18, 2.216, 3.88);
      b.box(x, 0.409, 2.147, 2.19, 0.811, 0.16, cedar, null, 4);
      b.box(x, 1.216, 2.175, 1.813, 1.463, 0.078, lintel);
      b.box(x, 1.433, 2.233, 1.66, 0.83, 0.006, 0x486363);
      b.glass(x, 1.433, 2.245, 1.67, 0.839);
      b.box(x, 1.022, 2.319, 1.93, 0.12, 0.303, cedar);
      for (let j = -1; j <= 1; j++) b.box(x + 0.443 * j, 1.428, 2.264, 0.049, 0.83, 0.04, cedar);
      b.box(x, 2.363, 2.166, 2.267, 0.143, 0.171, cedar);
      for (const side of [-1, 1]) {
        b.box(x + side * 1.096, 1.5, 2.232, 0.178, 3, 0.164, lintel, null, 4);
        b.box(x + side * 1.096, 0.204, 2.232, 0.205, 0.399, 0.21, stone);
      }
      b.cyl(s * 4.33, 1.384, 2.201, 0.071, 4.2, iron, 8);
      b.beam([s * 4.25, 2.199, 2.22], [s * 4.25, 3.02, 3.057], 0.15, 0.12, cedar);
      b.at(x, 0.975, -1.817, PI, () => b.face(0, 0.45, 0.012, 1.86, 1.048, schedule(b)));
      b.face(s * 1.514, 1.789, -1.508, 0.692, 0.996, poster(b, s > 0 ? 2 : 1));
    }
    for (let j = 0; j < 3; j++) gate(b, (j - 1) * 1.367);
    b.at(-1.922, 0, 0.384, PI / 2, () => ticket(b, 0, 0, 0));
    b.box(0, 2.319, 0.632, 3.45, 0.454, 0.14, forest);
    label(b, 0, 2.319, 0.721, 3.36, 0.377, '↑　のりば　 Platforms   1 ・ 2', '#fff9e7');
    for (let i = 0; i < 3; i++) b.box((i - 1) * 2.462, 2.48, 0.236, 0.91, 0.072, 0.132, 0xfff3c3, null, 7);

    // White plaster gable, projecting beams and courses of glazed tiles.
    for (const z of [-1.852, 2.165]) {
      b.tri([-4.23, 3.313, z], [4.23, 3.313, z], [0, 5.153, z], 0xf9eed6);
      for (let i = -7; i <= 7; i++) {
        const h = 1.814 - Math.abs(i) * 0.217;
        b.box(i * 0.49, 3.3 + h * 0.5, z + 0.043, 0.077, h, 0.081, cedar);
      }
    }
    for (const s of [-1, 1]) {
      const a = s * 0.408;
      b.box(s * 2.386, 4.15, 0.2, 5.334, 0.192, 5.43, forest, [0, 0, -a]);
      b.box(s * 2.38, 4.057, 2.921, 5.4, 0.166, 0.192, lintel, [0, 0, -a]);
      b.box(s * 2.38, 4.216, 2.949, 5.395, 0.094, 0.216, 0x578179, [0, 0, -a]);
      for (let j = 0; j < 24; j++)
        b.rod([0, 5.278, -2.441 + j * 0.231], [s * 4.867, 3.177, -2.441 + j * 0.231], 0.063, 0x467269, 7);
      b.box(s * 4.873, 3.121, 0.189, 0.147, 0.157, 5.503, forest);
    }
    b.rod([0, 5.289, -2.63], [0, 5.289, 3.06], 0.139, 0x315149, 12);
    b.box(0, 3.115, 2.311, 9.11, 0.215, 0.619, lintel);
    b.box(0, 2.984, 2.797, 9.182, 0.17, 1.487, forest, [0.16, 0, 0]);
    for (let j = 0; j < 43; j++)
      b.rod([-4.518 + j * 0.215, 3.207, 2.115], [-4.518 + j * 0.215, 2.971, 3.53], 0.06, 0x568174, 7);
    b.box(0, 3.544, 3.36, 5.3, 1.177, 0.201, 0x583e33);
    b.box(0, 3.542, 3.48, 5.163, 1.05, 0.036, 0xffefce);
    label(b, 0, 3.59, 3.51, 4.82, 0.85, name, '#2a4345', '#fff6df', en, true, true, 10);
    clock(b, 0, 4.587, 3.526, 0.364);
    b.box(0, 4.56, 2.843, 0.213, 0.167, 1.229, forest);
    for (const x of [-3.276, 3.276]) {
      b.box(x, 3.5, 2.188, 1.07, 0.384, 0.116, 0xf9ebcd);
      b.box(x, 2.813, 3.287, 0.593, 0.052, 0.168, 0xffe9ac, null, 7);
    }
    label(b, 3.06, 2.093, 2.229, 1.357, 0.257, 'きっぷ  Tickets', '#ffffe8', '#294c46');
    label(b, -3.059, 2.093, 2.229, 1.357, 0.257, '駅 事 務 室', '#fff4dc', '#294c46');
    // Route charts on the side wall visible on arrival.
    b.at(4.241, 1.523, 0.097, PI / 2, () => {
      b.box(0, 0, 0, 2.84, 1.71, 0.086, lintel);
      b.face(0, 0, 0.051, 2.71, 1.52, schedule(b));
    });
  });
  b.at(-8.5, curb, 12, 0, () => {
    for (const s of [-1, 1]) {
      for (let j = 0; j < 3; j++) b.cyl(s * 2.038, 0.45 + j * 0.28, 0.237 - j * 1.077, 0.035, 1.041, iron);
      b.rod([s * 2.038, 0.975, 0.411], [s * 2.038, 1.689, -1.984], 0.045, iron);
      b.block(2.06 * s, -0.685, 0.083, 2.406);
      b.box(s * 3.124, 0.25, -0.913, 1.961, 0.53, 1.119, 0xbe8a6b);
      b.block(s * 3.124, -0.913, 1.961, 1.119);
      for (let j = -1; j <= 1; j++)
        pot(
          b,
          s * 3.124 + j * 0.62,
          0.535,
          -0.836,
          0.298,
          j === 0 ? 0xffd260 : 0xf37979,
          j + s * 23,
          0xb07c47,
          false
        );
    }
  });
  tile(b, -8.5, curb + 0.008, 12.568, 4.186, PI / 2, true);
  tile(b, -8.5, curb + 0.006, 13.312, 1.129);
  b.flush('Sakurazawa');
}

function oldTree(b) {
  const x = -12.86,
    z = 15.72;
  b.at(x, sidewalk(z), z, 0, () => {
    b.circle(0, 0, 2.037);
    b.shade(0, 0.025, 0, 5.304, 5.304, 0.62);
    b.cyl(0, 0.122, 0, 1.34, 0.294, 0x8d7159, 32);
    b.cyl(0, 0.275, 0, 1.237, 0.029, 0x756246, 32);
    for (let j = 0; j < 40; j++)
      b.at(0, 0, 0, (j * TAU) / 40, () => {
        b.box(0, 0.511, 1.653, 0.222, 0.095, 0.604, 0xb5784f, null, 4);
        b.box(0, 0.53, 1.933, 0.254, 0.055, 0.069, 0xa96043);
        b.box(0, 0.845, 1.326, 0.205, 0.156, 0.065, 0xae6e47, null, 4);
        b.box(0, 0.648, 1.326, 0.205, 0.053, 0.065, 0x874927);
        if (j % 4 === 0) {
          b.box(0, 0.241, 1.76, 0.127, 0.51, 0.128, iron);
          b.box(0, 0.463, 1.293, 0.061, 0.925, 0.082, iron);
        }
      });
    b.at(1.669, 0.576, 0.32, PI / 2, () => {
      b.box(0, 0.176, 0, 0.404, 0.344, 0.177, 0x334964);
      b.box(0, 0.214, 0.103, 0.422, 0.172, 0.053, 0x455777);
      b.ring(0, 0.361, 0, 0.095, 0.014, 0x382c32);
      b.box(0, 0.132, 0.13, 0.053, 0.061, 0.013, 0xe1b266);
    });
  });
}
function square(b) {
  oldTree(b);
  const r = rng(3711);
  vending(b, -16.593, curb, 11.28, 0.318, 0xbf373c);
  vending(b, -15.365, curb, 10.954, 0.146, 0xe1dcd4);
  bench(b, -15.86, sidewalk(18.601), 18.601, PI);
  bike(b, -17.267, sidewalk(15.52), 15.52, PI / 2, 0x376160);
  bike(b, -17.505, sidewalk(17.847), 17.847, 1.91, 0xa07a5a);
  for (let j = 0; j < 9; j++) shrub(b, -18.788, sidewalk(10.21 + j), 10.21 + j, r(0.93, 1.441), r);
  // Post box
  b.at(-5.211, curb, 12.393, -0.125, () => {
    b.block(0, 0, 0.574, 0.403);
    b.shade(0, 0.011, 0, 1.11, 0.772, 0.493);
    b.cyl(0, 0.453, 0, 0.068, 0.921, iron);
    b.box(0, 1.143, 0, 0.58, 0.797, 0.42, 0xd64237);
    b.box(0, 1.389, 0.217, 0.431, 0.063, 0.011, 0x392b31);
    b.box(0, 1.45, 0.228, 0.519, 0.041, 0.092, 0xbd3d28);
    label(b, 0, 1.169, 0.213, 0.374, 0.257, '〒', '#fff9df', '', 'POST');
    b.face(0, 0.906, 0.214, 0.221, 0.123, schedule(b));
  });
  b.flush('square');
}

function nameBoard(b, x, z) {
  b.at(x, deck, z, PI, () => {
    for (const s of [-1, 1]) b.box(s * 1.065, 1.333, 0, 0.069, 2.682, 0.096, iron);
    b.box(0, 2.028, 0, 2.31, 0.965, 0.135, forest);
    const sign = b.art.draw('station sign', 580, 230, (g, w, h) => {
      g.fillStyle = '#fffff5';
      g.fillRect(0, 0, w, h);
      type(g, '桜　 沢', w / 2, 55, 76, '#183037', 346);
      type(g, 'さ く ら ざ わ', w / 2, 115, 27, '#344e49');
      type(g, 'Sakurazawa', w / 2, 176, 33, '#374443');
      g.fillStyle = '#cd5376';
      g.fillRect(0, 139, w, 14);
      type(g, '← 花見坂', 75, 192, 24, '#33464b');
      type(g, '青葉町 →', 504, 192, 24, '#33464b');
      blossom(g, 60, 66, 36, '#ed87a1');
    });
    for (const s of [-1, 1])
      b.at(0, 2.028, s * 0.071, s === 1 ? 0 : PI, () => b.face(0, 0, 0, 2.224, 0.883, sign));
    b.block(0, 0, 2.318, 0.146);
  });
}
function platform(b) {
  tile(b, -22, deck + 0.006, 2.261, 34.61, PI / 2, true);
  b.ground(-22, deck + 0.005, 1.835, 34.927, 0.083, 0xffffe3);
  const r = rng(297);
  for (let i = 0; i < 35; i++) {
    const x = -5 - i;
    b.box(x, 0.764, 1.671, 0.991, 0.151, 0.166, 0x898689);
    b.ground(x + 0.5, deck + 0.003, 4.46, 0.017, 4.022, 0x979692);
    if (i % 5 === 2) {
      b.at(x, deck, 2.796, 0, () => {
        b.ground(0, 0.011, 0, 0.933, 0.303, 0xffffff, textArt(b, '乗 車 口  ▲', '#fffce4', '#2e7060', 3));
      });
    }
    if (i <= 8 && i >= 1) continue;
    b.box(x, deck + 0.021, 6.52, 1, 0.137, 0.14, 0x8f9394);
    b.box(x, deck + 0.962, 6.52, 1.01, 0.044, 0.066, 0xc5c0a9);
    for (let j = 0; j < 6; j++) b.cyl(x - 0.432 + j * 0.166, deck + 0.521, 6.521, 0.013, 0.892, 0x84998b, 5);
    b.cyl(x, deck + 0.539, 6.52, 0.028, 1.063, 0x53665e);
    for (let j = 0; j < 3; j++) grass(b, x + r(-0.43, 0.43), deck, 6.3, r, 0.61);
  }
  for (const x of [-32.5, -23, -14.6, -6.374]) nameBoard(b, x, 1.983);
  for (const x of [-18, -26.54, -31.76, -5.793]) {
    bench(b, x, deck, 5.61, PI);
  }
  vending(b, -13.712, deck, 5.94, PI, 0xf1eee7);
  for (let j = 0; j < 6; j++) {
    const x = -7.74 - 5 * j;
    const z = 4.824;
    b.box(x, deck + 1.514, z, 0.207, 3.073, 0.211, forest);
    b.block(x, z, 0.239, 0.239);
    b.box(x, deck + 3.021, 4.02, 0.199, 0.14, 4.413, forest);
    b.beam([x, deck + 2.13, z], [x, deck + 3, 2.423], 0.109, 0.118, forest);
    b.beam([x, deck + 2.13, z], [x, deck + 3, 5.863], 0.088, 0.107, forest);
    b.box(x, deck + 3.136, 4.024, 5.012, 0.112, 4.566, 0xafd1c3);
    for (const zz of [1.743, 6.283]) b.box(x, deck + 3.134, zz, 5, 0.251, 0.131, 0x345744);
    for (let k = 0; k < 11; k++) b.box(x + (k - 5) * 0.45, deck + 3.052, 4.024, 0.041, 0.069, 4.49, 0x728c84);
    b.box(x + 1.161, deck + 2.993, 3.318, 1.625, 0.123, 0.209, 0x868782);
    b.box(x + 1.161, deck + 2.922, 3.318, 1.515, 0.019, 0.173, 0xffedb7, null, 7);
    if (j % 2 === 0) {
      b.box(x, deck + 2.56, z - 0.638, 0.103, 0.711, 0.702, forest);
      for (const s of [-1, 1])
        b.at(x + 0.06 * s, deck + 2.56, z - 0.638, PI * 0.5 * s, () =>
          label(b, 0, 0, 0, 0.63, 0.63, '1', '#fffbe2', '#2b594d')
        );
    }
  }
  b.at(-4.63, deck, 4.12, -PI / 2, () => {
    for (let j = 0; j < 13; j++) b.box((j - 6) * 0.34, 0.52, 0, 0.031, 1.03, 0.032, iron);
    b.box(0, 1.03, 0, 4.146, 0.064, 0.064, iron);
    label(b, 0, 0.658, 0.044, 1.076, 0.304, '立 入 禁 止', '#fff7ef', '#cf3936');
  });
  b.flush('platform');
}
export function buildStation(b) {
  station(b);
  square(b);
  platform(b);
}
