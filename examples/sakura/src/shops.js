import * as T from 'three';
import { PI, sin, cos, pick, rng, tint } from './mesh.js';
import { label, poster, blossom, dot, type } from './graphics.js';
import { clock, pot, smallBoard, vending, bike } from './props.js';
import { shops, sidewalk } from './world.js';

const iron = 0x3c4149,
  ivory = 0xffedce,
  cream = 0xfff6e8;
const data = {
  flowers: [0x306458, 0xf6dec0, '原 田 花 店', 'H A R A D A   F L O W E R S', '#284a3d', '#fff3d9', 0xf29557],
  sweets: [
    0x674035,
    0xf0d1a2,
    '御菓子処　花月',
    'K A G E T S U  ・  since 1956',
    '#fff6dd',
    '#603e33',
    0x914343,
  ],
  mart: [0x316460, 0xf5f1da, 'みなとマート', 'M I N A T O   M A R T', '#1e675c', '#fcf9eb', 0x1f987f],
  coffee: [0x544537, 0xecccb0, '喫 茶　白 鳥', 'S H I R A T O R I    C A F É', '#fff4d5', '#265548', 0x256251],
  books: [0x60432c, 0xc5b39b, '青 葉 書 房', 'A O B A    B O O K S', '#fef5d6', '#274e56', 0x377b72],
};
function awning(b, w, y, col, striped) {
  const n = Math.ceil(w / 0.48) | 1,
    len = w / n;
  for (let i = 0; i < n; i++) {
    const x = (i + 0.5) * len - w * 0.5,
      c = striped && i % 2 ? 0xffedcf : col;
    b.box(x, y - 0.156, 0.56, len + 0.003, 0.042, 1.225, c, [0.295, 0, 0]);
    b.box(x, y - 0.404, 1.143, len + 0.001, 0.201, 0.036, c);
    b.box(x, y - 0.495, 1.165, len, 0.024, 0.016, 0xffe8b9);
    if (striped) {
      b.cyl(x, y - 0.49, 1.142, len * 0.5, 0.039, c, 16, [PI / 2, 0, 0]);
      b.box(x, y - 0.51, 1.167, len * 0.97, 0.015, 0.01, tint(c, 0.97));
    }
  }
  for (let i = -1; i <= 1; i++)
    b.rod([i * w * 0.48, y - 0.901, 0.021], [i * w * 0.48, y - 0.336, 1.103], 0.021, iron);
  b.box(0, y - 0.34, 1.08, w, 0.036, 0.06, iron);
}

function curtains(b, color) {
  const txt = ['御', '菓', '子', '処'];
  for (let i = 0; i < 4; i++) {
    const x = (i - 1.5) * 0.458;
    b.at(
      x,
      2.16,
      0.436,
      -0.014 + i * 0.011,
      () => {
        b.wiggle = 0.01;
        b.box(0, 0, 0, 0.438, 0.82, 0.019, color);
        b.box(0, -0.37, 0.011, 0.434, 0.012, 0.012, 0xffddb7);
        label(b, 0, -0.052, 0.012, 0.424, 0.45, txt[i], '#ffe8cd', '', '', true);
        b.wiggle = 0;
      },
      0.05,
      (i - 1.5) * 0.026
    );
  }
  b.rod([-1.03, 2.55, 0.46], [1.03, 2.55, 0.46], 0.021, 0x81503e);
}
function lantern(b, x, y, z, txt = '菓') {
  b.cyl(x, y, z, 0.221, 0.704, 0x633932, 12);
  b.ball(x, y, z, 0.272, 0.342, 0.272, 0xf47451, 16, null, 9);
  for (let i = -4; i <= 4; i++)
    b.cyl(x, y + i * 0.064, z, 0.272 * Math.sqrt(1 - i * i * 0.037), 0.012, 0xbc4e35, 16);
  label(b, x, y, z + 0.277, 0.36, 0.362, txt, '#fff1dc', '', '', true);
  b.rod([x, y + 0.34, z], [x, y + 0.816, z], 0.012, iron);
}

export function upstairs(b, w, zBase, y, c, frame, r) {
  b.box(0, y + 1.48, zBase - 2.96, w, 3, 5.96, c, null, 5);
  const cols = w > 6 ? 3 : 2;
  for (let i = 0; i < cols; i++) {
    const x = ((i + 0.5 - cols * 0.5) * w) / cols,
      glass = pick(r, [0x536272, 0x47546a, 0x777779]);
    b.box(x, y + 1.44, zBase + 0.031, 1.53, 1.45, 0.072, frame);
    for (const s of [-1, 1]) {
      b.box(x + s * 0.353, y + 1.45, zBase + 0.081, 0.665, 1.31, 0.025, glass);
      if (r() > 0.39)
        b.box(x + s * 0.521, y + 1.464, zBase + 0.108, 0.27, 1.26, 0.027, tint(ivory, r(0.65, 0.93)));
    }
    b.glass(x, y + 1.461, zBase + 0.126, 1.414, 1.275);
    b.box(x, y + 1.44, zBase + 0.16, 0.036, 1.4, 0.045, frame);
    b.box(x, y + 1.78, zBase + 0.16, 1.52, 0.039, 0.046, frame);
    b.box(x, y + 0.713, zBase + 0.121, 1.66, 0.07, 0.26, frame);
    b.box(x, y + 2.26, zBase + 0.172, 1.8, 0.091, 0.41, frame, [0.104, 0, 0]);
    if (i === 0 && r() > 0.34) {
      b.box(x, y + 0.518, zBase + 0.41, 2.18, 0.138, 0.82, 0xe2dac4);
      for (let j = -6; j <= 6; j++) b.box(x + j * 0.165, y + 0.883, zBase + 0.82, 0.027, 0.71, 0.027, frame);
      b.box(x, y + 1.257, zBase + 0.82, 2.16, 0.047, 0.042, frame);
      for (const s of [-1, 1]) b.box(x + s * 1.048, y + 1.257, zBase + 0.41, 0.047, 0.047, 0.86, frame);
      for (let j = 0; j < 3; j++)
        b.box(
          x - 0.71 + j * 0.56,
          y + 0.903,
          zBase + 0.85,
          0.391,
          0.794,
          0.03,
          [0xfffaf5, 0xa2c4db, 0xf5d4d2][j],
          [-0.044, 0, 0.022]
        );
    }
  }
  const x = w * 0.5 - 0.15;
  b.cyl(x, y + 1.48, 0.18, 0.061, 3.16, tint(frame, 1.14));
  b.box(0, y + 2.944, -2.976, w + 0.43, 0.19, 6.84, frame);
  b.box(0, y + 3.035, 0.454, w + 0.46, 0.12, 0.132, 0x485264);
}
function goods(b, r, x, y, z, scale, kind) {
  const c = pick(r, [0xfaf1cf, 0xc16554, 0xffcd82, 0x699d92, 0xf0a698, 0x93879f, 0x9a9b4e]);
  if (kind === 'books') {
    b.box(x, y + 0.144, z, 0.087, 0.291 * r(0.85, 1.13), 0.23, c);
    b.box(x, y + 0.178, z + 0.119, 0.063, 0.022, 0.012, cream);
    return;
  }
  if (kind === 'flowers') {
    if (c === 0xffcd82 || c === 0x93879f) {
      b.cyl(x, y + 0.093, z, 0.072, 0.185, c, 9, null, 0.73);
      b.cyl(x, y + 0.176, z, 0.061, 0.039, 0xf0d391, 9);
      b.cyl(x, y + 0.21, z, 0.036, 0.057, 0xf8e7b7, 8);
    } else {
      b.cyl(x, y + 0.074, z, 0.06, 0.148, 0xf0e5d8, 7, null, 1.29);
      for (let i = 0; i < 4; i++) {
        const d = i * 1.57,
          dz = z + 0.079 * cos(d);
        b.tri(
          [x - 0.051, y + 0.138, z],
          [x + 0.051, y + 0.136, z + 0.031],
          [x + 0.091 * sin(d), y + 0.237 + 0.127 * r(), dz],
          i % 2 ? 0x568157 : 0x7d9856
        );
      }
      b.ball(x, y + 0.255, z, 0.049, 0.061, 0.049, c, 6);
    }
    return;
  }
  if (kind === 'sweets' && (c === 0xffcd82 || c === 0x699d92 || c === 0xf0a698)) {
    for (let i = 0; i < 3; i++) {
      b.box(x, y + 0.041 + i * 0.083, z, 0.159, 0.073, 0.178, tint(c, 1 + i * 0.062));
      b.box(x, y + 0.045 + i * 0.083, z + 0.091, 0.067, 0.072, 0.009, 0xffeed1);
    }
    return;
  }
  b.cyl(x, y + 0.112 * scale, z, 0.066 * scale, 0.217 * scale, c, 8);
  b.cyl(x, y + 0.115 * scale, z, 0.067 * scale, 0.09 * scale, 0xffecc3, 8);
  b.cyl(x, y + 0.225 * scale, z, 0.054 * scale, 0.028 * scale, iron, 7);
  b.box(x, y + 0.116 * scale, z + 0.068 * scale, 0.031, 0.051, 0.005, tint(c, 0.8));
}
function shelves(b, x, z, width, n, kind, r) {
  b.box(x, 1.34, z, width, 2.6, 0.142, 0x71513e);
  for (let j = 0; j < n; j++) {
    const y = 0.314 + j * 0.462;
    b.box(x, y, z + 0.18, width, 0.057, 0.39, 0xb78359);
    for (let i = 0; i < width / 0.196 - 1; i++)
      goods(b, r, x - width * 0.5 + 0.17 + i * 0.195, y + 0.03, z + 0.211, r(0.81, 1.41), kind);
  }
  for (const s of [-1, 1]) b.box(x + s * width * 0.5, 1.261, z + 0.12, 0.075, 2.39, 0.367, 0x755038);
}
function inside(b, w, kind, r) {
  const candy = kind === 'sweets',
    flower = kind === 'flowers',
    mart = kind === 'mart';
  b.box(0, 0.006, -2.73, w, 0.17, 5.7, candy ? 0xb37650 : 0xdac7a2);
  b.box(0, 1.46, -5.5, w, 2.92, 0.166, candy ? 0xf3c58b : 0xe6d2b4, null, 9);
  b.box(0, 2.982, -2.7, w, 0.14, 5.53, 0xe8cfb2, null, 9);
  for (const s of [-1, 1]) {
    b.box(s * (w / 2 - 0.086), 1.52, -2.78, 0.176, 3.25, 5.64, 0xc5aa8b);
    shelves(b, s * w * 0.3, -5.21, w * 0.338, 5, kind, r);
    b.at(s * (w / 2 - 0.22), 0, -3, (-s * PI) / 2, () => {
      shelves(b, 0, 0, 2.4, 5, kind, r);
      b.face(1.77, 1.64, 0.055, 0.65, 0.94, poster(b, candy ? 1 : 0));
    });
  }
  if (flower || mart) {
    for (let j = 0; j < 10; j++)
      for (let i = -7; i <= 7; i++)
        if ((i + j) % 2 === 0)
          b.box(i * 0.49, 0.095, -j * 0.49 - 0.159, 0.48, 0.01, 0.48, flower ? 0x618277 : 0xf1efdf);
  }
  if (candy) {
    for (let i = 0; i < 10; i++)
      b.box(0, 0.092, -0.22 - i * 0.536, w - 0.16, 0.011, 0.52, tint(0xd39561, r(0.88, 1.06)), null, 4);
    b.box(-1.91, 0.179, -1.63, 2.19, 0.183, 1.791, 0xbabf83);
    b.box(-1.91, 0.563, -1.63, 0.842, 0.077, 0.673, 0x975432);
    for (const s of [-1, 1]) {
      b.box(-1.91 + s * 0.762, 0.31, -1.63, 0.416, 0.095, 0.511, 0x9f4242);
      b.box(-1.91 + s * 0.318, 0.398, -1.63, 0.09, 0.29, 0.49, 0x5c3323);
      b.cyl(-1.91 + s * 0.261, 0.65, -1.46, 0.055, 0.11, 0xfbe2b8, 10);
    }
    b.ball(-1.91, 0.723, -1.78, 0.167, 0.126, 0.172, 0x36616b);
    b.ring(-1.91, 0.833, -1.78, 0.116, 0.018, 0x473328);
    b.rod([-2.01, 0.738, -1.78], [-2.132, 0.87, -1.78], 0.048, 0x466977, 7, 0.6);
  }
  const x = 1.8;
  b.box(x, 0.528, -1.856, 2.4, 0.88, 0.856, 0x9b5231, null, 4);
  b.box(x, 0.99, -1.856, 2.51, 0.079, 0.959, 0xb57745);
  if (candy) {
    label(b, x, 0.65, -1.418, 2.06, 0.37, '春 の お も て な し', '#fff0d4', '#834239', '', true);
    for (let j = 0; j < 2; j++) {
      b.box(x, 1.06 + j * 0.272, -1.841, 2.3, 0.041, 0.61, 0xf2cf9d);
      for (let i = 0; i < 9; i++) {
        const xx = x - 0.98 + i * 0.244;
        b.ball(
          xx,
          1.134 + j * 0.272,
          -1.79,
          0.092,
          0.076,
          0.096,
          pick(r, [0xffc0ac, 0xfef0c8, 0xb4c685, 0x75402e])
        );
        b.box(xx, 1.094 + j * 0.272, -1.56, 0.137, 0.059, 0.021, 0xfff5d5);
      }
    }
    b.glass(x, 1.258, -1.43, 2.4, 0.58);
    b.box(x, 1.571, -1.84, 2.5, 0.035, 0.95, 0x75492e);
    for (const s of [-1, 1]) b.box(x + s * 1.204, 1.25, -1.43, 0.034, 0.6, 0.034, 0x714324);
  } else {
    b.box(2.52, 1.16, -1.806, 0.314, 0.262, 0.218, 0x544947);
    pot(b, 1.136, 1.032, -1.876, 0.192, 0xf6d370, 567, 0xe3e4be);
    if (mart) shelves(b, -1.61, -2.6, 2.12, 4, kind, r);
  }
  for (const x of [-2.35, 0, 2.19])
    for (const z of [-1.22, -3.76]) {
      b.rod([x, 2.89, z], [x, 2.52, z], 0.018, iron);
      b.cyl(x, 2.562, z, 0.232, 0.193, 0x846343, 12, null, 0.38);
      b.ball(x, 2.451, z, 0.13, 0.091, 0.134, 0xffebaa, 9, null, 7);
    }
  if (!candy && !flower) b.face(-0.18, 1.81, -5.39, 1.14, 1.67, poster(b, candy ? 1 : flower ? 3 : 2));
}
function slidingDoor(b, s, frame) {
  b.glass(s * 0.49, 1.375, -0.06, 0.873, 2.362);
  b.box(s * 0.484, 1.591, -0.055, 0.952, 0.039, 0.078, frame);
  b.box(s * 0.486, 0.259, -0.071, 0.979, 0.259, 0.098, frame);
  b.box(s * 0.486, 2.568, -0.071, 0.979, 0.14, 0.098, frame);
  for (const x of [0.042, 0.918]) b.box(s * x, 1.364, -0.071, 0.068, 2.46, 0.105, frame);
  b.rod([s * 0.143, 0.986, 0.007], [s * 0.143, 1.357, 0.007], 0.023, 0xdbc291);
  for (const h of [1.08, 1.264]) b.box(s * 0.149, h, -0.043, 0.028, 0.035, 0.102, iron);
  if (s === 1) {
    b.box(0.457, 1.788, -0.01, 0.56, 0.252, 0.047, 0x4e392c);
    label(b, 0.457, 1.788, 0.018, 0.523, 0.211, '営業中', '#fff4d7');
    b.at(0.457, 1.788, -0.038, PI, () => label(b, 0, 0, 0, 0.524, 0.211, 'またどうぞ', '#fff4d7'));
  }
}
function frontage(b, w, kind, r) {
  const [frame, paint, name, eng, fg, bg, roof] = data[kind],
    half = w * 0.5;
  const candy = kind === 'sweets',
    flower = kind === 'flowers',
    mart = kind === 'mart';
  b.box(0, -0.067, -2.69, w, 0.291, 5.6, 0x827468);
  inside(b, w, kind, r);
  b.box(0, 2.963, -0.036, w, 0.605, 0.253, paint);
  b.box(0, 2.854, 0.094, w, 0.267, 0.097, frame);
  for (const s of [-1, 1]) b.box(s * (half + 1) * 0.5, 0.194, 0.018, half - 1, 0.281, 0.185, frame);
  for (const s of [-1, 1]) {
    b.box(s * (half - 0.211), 1.53, 0.02, 0.434, 3.09, 0.351, frame, null, 4);
    b.box(s * (half - 0.255), 1.453, 0.189, 0.171, 2.899, 0.052, tint(frame, 1.26));
    const ww = half - 1.38;
    const xx = s * (1 + ww * 0.5);
    b.box(xx, 0.349, 0.097, ww, 0.114, 0.172, frame);
    b.glass(xx, 1.483, 0.071, ww, 2.175);
    b.box(xx, 2.475, 0.102, ww, 0.071, 0.145, frame);
    b.box(xx, 2.643, 0.099, ww, 0.154, 0.16, frame);
    for (let j = 0; j <= 3; j++)
      b.box(s * (1 + (j * ww) / 3), 1.51, 0.083, j === 0 ? 0.134 : 0.05, 2.993, 0.131, frame);
    if (!candy && !flower) slidingDoor(b, s, frame);
    b.face(
      s > 0 ? half - 0.946 : -half + 0.947,
      1.37,
      0.122,
      0.549,
      0.81,
      poster(b, s > 0 ? (candy ? 1 : 4) : mart ? 0 : 3)
    );
  }
  b.box(0, 0.068, 0.261, 2.16, 0.124, 0.492, 0xb2a49a);
  if (candy || flower) {
    for (const s of [-1, 1]) {
      b.block((s * (half + 0.947)) / 2, 0.041, half - 0.947, 0.336);
      b.block(s * (half - 0.385), -3, 0.811, 2.656);
    }
    b.block(1.8, -1.856, 2.496, 0.961);
    if (candy) b.block(-1.91, -1.63, 2.19, 1.791);
    details(b, w, candy);
  } else b.block(0, -0.03, w, 0.399);
  upstairs(b, w, -0.088, 3.08, paint, frame, r);
  const sw = mart ? w - 0.094 : flower ? 5.82 : w - 0.73;
  b.box(0, 3.548, 0.175, sw, 0.99, 0.29, frame);
  b.box(0, 3.548, 0.33, sw - 0.117, 0.886, 0.078, 0xf3dab1);
  label(b, 0, 3.548, 0.381, sw - 0.172, 0.814, name, fg, bg, eng, !mart, flower, 10);
  if (mart) {
    for (const s of [-1, 1]) {
      b.box(0, 3.54 + s * 0.42, 0.387, w, 0.084, 0.06, 0x339384);
      b.box(0, 3.54 + s * 0.36, 0.387, w, 0.052, 0.06, 0xf1a953);
    }
    b.box(0, 2.848, 0.453, w, 0.153, 0.943, 0x2f645a);
  } else if (candy) {
    curtains(b, 0x913939);
    b.box(0, 2.849, 0.604, w + 0.025, 0.16, 1.427, 0x4c4551, [0.151, 0, 0]);
    for (let j = 0; j < 32; j++)
      b.cyl(-w * 0.484 + j * ((w * 0.967) / 31), 2.911, 0.613, 0.067, 1.401, 0x4b4c55, 8, [
        PI / 2 + 0.151,
        0,
        0,
      ]);
    for (const s of [-1, 1]) lantern(b, s * 1.44, 2.1, 0.69);
  } else awning(b, w - 0.062, 3.07, roof, flower);
  // Enamel blade signs are readable far down the street.
  const poleX = flower ? 2.96 : -2.77;
  b.box(poleX, 3.87, 0.866, 0.082, 0.09, 1.61, iron);
  b.at(poleX, 3.266, 1.41, PI / 2, () => {
    b.cyl(0, 0, 0, 0.54, 0.114, frame, 32, [PI / 2, 0, 0]);
    const tex = b.art.draw('round' + kind, 192, 192, (g) => {
      dot(g, 96, 96, 96, bg);
      dot(g, 96, 96, 89, fg);
      dot(g, 96, 96, 86, bg);
      if (flower) blossom(g, 96, 96, 59, '#ea9294', '#ffcb77');
      else type(g, candy ? '菓' : mart ? '24' : kind === 'coffee' ? '珈' : '本', 96, 100, 92, fg, 145, true);
    });
    for (const s of [-1, 1]) b.at(0, 0, s * 0.061, s === 1 ? 0 : PI, () => b.face(0, 0, 0, 1.062, 1.062, tex));
  });
}

function flowerStand(b, r) {
  const colors = [0xfff8ef, 0xf55972, 0xf6ce48, 0xeea5c1, 0xff9347, 0xc57bcb, 0xe8a39a];
  for (const side of [-1, 1]) {
    b.block(side * 2.3, 0.641, 2.45, 1.029);
    for (let row = 0; row < 2; row++) {
      const z = 0.397 + row * 0.507,
        h = row ? 0.16 : 0.531;
      b.box(side * 2.3, h * 0.5, z, 2.349, h, 0.441, 0xae7952, null, 4);
      for (let j = 0; j < 4; j++)
        b.box(side * 2.3, (h * (j + 0.6)) / 4, z + 0.225, 2.378, h * 0.188, 0.031, 0xc78c5c);
      for (let j = 0; j < 5; j++) {
        const x = side * (1.4 + j * 0.456);
        pot(
          b,
          x,
          h,
          z,
          r(0.156, 0.209),
          pick(r, colors),
          r(1, 9949),
          pick(r, [0x839c9e, 0xb27150, 0xe9c497, 0xeee5d2]),
          row === 1
        );
        if ((j === 0 || j === 3) && row === 1) {
          b.box(x, h + 0.242, z + 0.22, 0.016, 0.483, 0.017, 0x534436);
          label(b, x, h + 0.474, z + 0.231, 0.267, 0.117, j ? '¥350' : '¥580', '#422e21', '#fff8da');
        }
      }
    }
  }
  for (let j = 0; j < 4; j++)
    pot(b, -3.21 + j * 0.545, 0, 1.312 + 0.05 * j, 0.188, pick(r, colors), 156 * j + 2, 0xb58a58);
  smallBoard(b, -0.897, 0, 1.377, -0.25);
  bike(b, 1.45, 0.03, 2.078, PI + 0.135, 0xd14b38);
  b.box(-2.327, 1.866, 0.203, 1.074, 0.266, 0.1, 0x3a5742);
  label(b, -2.327, 1.866, 0.261, 0.991, 0.223, '本 日 入 荷', '#fff4d6');
}
function exterior(b, kind, r) {
  if (kind === 'flowers') return flowerStand(b, r);
  if (kind === 'mart') {
    vending(b, 2.66, 0, 0.672, 0.04, 0xe6ebee);
    vending(b, 1.465, 0, 0.636, 0, 0xcb4042);
    bike(b, -1.65, 0, 1.233, 0.11, 0x215782);
    return;
  }
  if (kind === 'sweets') {
    b.block(-2.203, 0.683, 1.964, 0.587);
    b.box(-2.203, 0.386, 0.683, 1.936, 0.154, 0.586, 0xcc3c37);
    for (const s of [-1, 1]) b.box(-2.203 + s * 0.681, 0.184, 0.69, 0.119, 0.363, 0.421, 0x553933);
    for (const [j, x] of [1.441, 2.009, 2.58, 3.141, -3.52].entries()) {
      pot(b, x, 0.01, 0.642, 0.241, j % 2 === 0 ? 0xe16c80 : 0, j + 49);
      b.circle(x, 0.642, 0.226);
    }
    smallBoard(b, 0.979, 0, 1.183, 0.323, '桜 餅　¥250', 'お持ち帰りできます');
  } else {
    for (const s of [-1, 1]) {
      pot(b, s * 2.3, 0.021, 0.665, 0.357, s > 0 ? 0xe86d62 : 0, s + 10);
      b.circle(s * 2.3, 0.665, 0.38);
    }
    smallBoard(b, -1.216, 0, 1.148, -0.23, kind === 'coffee' ? '珈琲　¥450' : '新 刊 入 荷');
  }
}
export function shopping(b, scene) {
  const r = rng(2951),
    doors = [];
  for (const { x, z, w, kind } of shops) {
    b.at(x, sidewalk(z), z, x > 0 ? -PI / 2 : PI / 2, () => {
      frontage(b, w, kind, r);
      exterior(b, kind, r);
    });
    b.flush(kind);
    if (kind === 'flowers' || kind === 'sweets') {
      for (const s of [-1, 1]) {
        const group = new T.Group();
        group.userData.dynamic = true;
        scene.add(group);
        b.at(x, sidewalk(z), z, x > 0 ? -PI / 2 : PI / 2, () => slidingDoor(b, s, data[kind][0]));
        b.flush(kind + ' entrance', group);
        doors.push({ x, z, s, group });
      }
    }
  }
  return (pos) => {
    for (const { x, z, s, group } of doors) {
      const d = Math.hypot(pos.x - x, (pos.z - z) * 0.781);
      const u = Math.max(0, Math.min(1, (2.7 - d) / 1.24));
      group.position.z = Math.sign(x) * s * u * u * (3 - 2 * u) * 0.924;
    }
  };
}

function details(b, w, candy) {
  const wood = candy ? 0x965737 : 0x497361;
  const r = rng(304);
  // The menu and displays remain readable through the shop window.
  b.box(0, 2.768, -5.335, w, 0.141, 0.152, wood);
  for (const s of [-1, 1]) {
    b.box(s * 0.912, 1.399, -5.256, 0.091, 2.762, 0.099, wood);
    b.box(s * (w * 0.5 - 0.123), 0.379, -2.896, 0.132, 0.679, 5.137, wood);
    b.box(s * (w * 0.5 - 0.121), 2.598, -2.896, 0.148, 0.094, 5.137, wood);
  }
  b.box(0, 1.506, -5.319, 1.725, 2.406, 0.123, candy ? 0xf3d8af : 0xcfe2cf, null, 9);
  clock(b, 0, 2.372, -5.213, 0.207);
  const menu = b.art.draw('menu' + candy, 312, 295, (g, w, h) => {
    const text = candy
      ? ['桜餅', '白玉ぜんざい', '春のどら焼き', '抹茶と羊羹']
      : ['バラの花束', 'チューリップ', 'ドライフラワー', '季節のブーケ'];
    g.fillStyle = candy ? '#fff2d0' : '#224a3f';
    g.fillRect(0, 0, w, h);
    const c = candy ? '#653927' : '#ffffef';
    g.strokeStyle = c;
    g.lineWidth = 2;
    g.strokeRect(9, 9, w - 18, h - 18);
    type(g, candy ? '春のお品書き' : '花 の お 便 り', 155, 51, 36, c, 254, true);
    for (let i = 0; i < 4; i++) {
      type(g, text[i], 103, 108 + i * 43, 22, c, 159);
      type(g, '¥' + (candy ? 250 + i * 140 : 580 + i * 300), 242, 108 + i * 43, 23, c, 93);
    }
    blossom(g, 273, 41, 15, '#e57083');
  });
  b.box(0, 1.467, -5.211, 1.422, 1.365, 0.096, wood);
  b.face(0, 1.467, -5.138, 1.311, 1.239, menu, 0xffffff, 10);
  for (let j = 0; j < 4; j++) b.box(0, 2.86, -0.799 - j * 1.259, w - 0.159, 0.12, 0.141, wood);
  for (const s of [-1, 1]) {
    b.at(s * (w * 0.5 - 0.193), 0, -1.091, (-s * PI) / 2, () => {
      b.box(0, 1.616, 0, 1.333, 1.356, 0.051, wood);
      b.box(0, 1.616, 0.034, 1.284, 1.28, 0.029, 0xffedc4, null, 7);
      for (let j = -2; j <= 2; j++) b.box(j * 0.231, 1.616, 0.081, 0.022, 1.321, 0.026, wood);
      for (let j = -1; j <= 1; j++) b.box(0, 1.616 + j * 0.322, 0.088, 1.317, 0.022, 0.025, wood);
    });
  }
  if (candy) {
    for (let j = 0; j < 4; j++) {
      const x = 0.922 + j * 0.591;
      b.box(x, 1.618, -1.741, 0.486, 0.063, 0.572, 0x80402c);
      for (let k = 0; k < 3; k++) {
        b.ball(
          x + 0.14 * (k - 1),
          1.682,
          -1.632,
          0.073,
          0.056,
          0.069,
          [0xf88997, 0xf3ddb8, 0xb0bc6b][j % 3],
          10
        );
        b.ball(x + 0.14 * (k - 1), 1.655, -1.632, 0.079, 0.015, 0.106, 0x618656, 8);
      }
      label(b, x, 1.675, -1.453, 0.318, 0.11, '¥ ' + (250 + j * 60), '#643326', '#fff1d6');
    }
    for (let j = 0; j < 7; j++) {
      const x = 0.82 + j * 0.295;
      b.cyl(x, 1.118, -1.29, 0.083, 0.082, 0xb77740, 10);
    }
    b.box(1.8, 1.04, -1.298, 2.33, 0.068, 0.181, 0xbc8951);
    b.box(-1.914, 0.247, -1.637, 2.285, 0.034, 1.816, 0x586750);
    for (let i = 0; i < 7; i++) b.box(-1.914, 0.277, -2.398 + i * 0.25, 2.136, 0.014, 0.24, 0xcac493);
    b.at(-2.77, 0.096, -4.235, 0.331, () => pot(b, 0, 0, 0, 0.335, 0xffefaa, 54, 0x455e69));
    b.circle(-2.77, -4.235, 0.341);
  } else {
    b.box(-2.158, 0.434, -1.513, 2.323, 0.677, 0.843, 0xbd9162, null, 4);
    b.block(-2.158, -1.513, 2.323, 0.843);
    for (let j = 0; j < 5; j++)
      pot(
        b,
        -3.018 + j * 0.423,
        0.781,
        -1.463,
        r(0.16, 0.256),
        [0xffd680, 0xff4877, 0xff927b, 0xfcdb76, 0xdca7ee][j],
        74 + j,
        0xf8deba,
        false
      );
    for (let j = 0; j < 6; j++) {
      const x = 1.732 + (j % 3) * 0.154,
        y = 1.103 + Math.floor(j / 3) * 0.145;
      b.cyl(x, y, -1.835, 0.07, 0.622, [0xd58889, 0xe7d3b2, 0x76a4ac][j % 3], 9, [PI / 2, 0, 0]);
      b.cyl(x, y, -1.519, 0.035, 0.015, 0x72584a, 8, [PI / 2, 0, 0]);
    }
    for (const side of [-1, 1]) {
      b.rod([side * 1.52, 2.86, -0.504], [side * 1.52, 2.161, -0.504], 0.008, 0x684535);
      pot(b, side * 1.52, 1.946, -0.504, 0.147, 0, 23, 0xd28c5b, false);
    }
  }
}
