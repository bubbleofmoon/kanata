import * as T from 'three';
import { sin, cos, PI, sqrt, abs, pow, exp, max, min, TAU, clamp, mix, smooth, blend, tint, sample } from './mesh.js';

const chin = 150;
const section = [
  [0, 0.05, 6.72, 6.66],
  [0.32, 1.48, 7.35, 4.41],
  [1.13, 2.96, 8.02, 1.82],
  [2.38, 4.86, 8.53, -1.75],
  [4.1, 6.65, 8.84, -4.74],
  [6.2, 7.91, 9.03, -6.6],
  [8.6, 8.69, 9.16, -8.1],
  [11.4, 9.04, 9.5, -9.22],
  [14.4, 9.18, 9.43, -9.65],
  [17.6, 8.79, 8.16, -9.21],
  [20.3, 7.35, 6.2, -8.19],
  [22.1, 5.1, 4.07, -5.94],
  [23.05, 2.9, 2.15, -3.57],
  [23.41, 0.1, -0.45, -0.53],
];
// The eyelids are projected onto the cheek surface. The nose and lip projects into the silhouette.
const lut = [];
for (let i = 0; i <= 12000; i++) {
  const [y, ...p] = sample(section, i / 12000);
  lut[Math.round(y * 100)] = p;
}
const fall = (x, y = 0) => exp(-x * x - y * y);
function depth(x, y, r, front, back, f) {
  const k = abs(x);
  const bridge = 0.42 * fall(x / 0.72, (y - 7.53) / 2.18) + 0.61 * fall(x / 0.81, (y - 6.42) / 0.86);
  const cheek = 0.2 * fall((k - 4.25) / 2.4, (y - 5.92) / 1.36);
  const eye = -0.29 * fall((k - 3.86) / 2.53, (y - 9) / 1.49);
  const lip = 0.125 * fall(x / 1.76, (y - 3.53) / 0.7) - 0.09 * fall(x / 1.57, (y - 2.54) / 0.34);
  return (
    (front + back) * 0.5 +
    (front - back) * 0.5 * (f > 0 ? pow(f, 0.77) : f) +
    smooth(0.13, 0.7, f) * (bridge + cheek + eye + lip)
  );
}
export function skinZ(x, y) {
  const [r, front, back] = lut[Math.round(clamp(y / 23.4) * 2340)];
  return depth(x, y, r, front, back, sqrt(max(0, 1 - (x / r) ** 2)));
}
function irises() {
  // The left and right islands share a lid design. Catchlights stay on the same
  // side in world space. No external decals, sprite layers or replacement portraits.
  const canvas = document.createElement('canvas');
  canvas.width = 2048;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');
  ctx.scale(1024 / 780, 1024 / 520);
  for (const sign of [-1, 1]) {
    ctx.save();
    if (sign > 0) ctx.translate(780, 0);
    function paint(path, col, stroke = 0) {
      const p = new Path2D(path);
      if (stroke) {
        ctx.lineWidth = stroke;
        ctx.strokeStyle = col;
        ctx.lineJoin = 'round';
        ctx.lineCap = 'round';
        ctx.stroke(p);
      } else {
        ctx.fillStyle = col;
        ctx.fill(p);
      }
    }
    function ramp(top, bottom, cols) {
      const grad = ctx.createLinearGradient(0, top, 0, bottom);
      for (const [a, color] of cols) grad.addColorStop(a, color);
      return grad;
    }
    function oval(x, y, rx, ry, col, r = 0) {
      ctx.beginPath();
      ctx.ellipse(x, y, rx, ry, r, 0, TAU);
      ctx.fillStyle = col;
      ctx.fill();
    }
    // Warm lash roots and reflected light in the lower waterline.
    const shape = 'M104 302 C148 194 314 133 451 148 Q553 150 636 198 C629 264 555 372 425 380 Q236 393 104 302Z';
    paint(shape, '#ae576150', 10);
    paint(
      shape,
      ramp(150, 377, [
        [0, '#a47285'],
        [0.31, '#dec8d6'],
        [0.49, '#fffafb'],
        [0.82, '#fffdf9'],
        [1, '#ffefdf'],
      ])
    );
    ctx.save();
    ctx.clip(new Path2D(shape));
    const x = 352,
      y = 248;
    ctx.translate(x, y);
    ctx.rotate(0.058);
    oval(0, 0, 151, 167, '#352138');
    oval(
      1,
      0,
      139,
      156,
      ramp(-126, 150, [
        [0, '#271930'],
        [0.2, '#1f1d41'],
        [0.42, '#243862'],
        [0.54, '#0e6277'],
        [0.72, '#2fa79f'],
        [0.95, '#a1ffe1'],
        [1, '#e1ffc8'],
      ])
    );
    ctx.save();
    ctx.beginPath();
    ctx.ellipse(0, 0, 134, 147, 0, 0, TAU);
    ctx.clip();
    for (let j = 0; j < 64; j++) {
      const a = (j * TAU) / 64 + 0.056 * sin(j * 12.5);
      const f = 75 + sin(7 * j) * 14;
      ctx.beginPath();
      ctx.moveTo(146 * cos(a), 157 * sin(a));
      ctx.lineTo(f * cos(a + 0.019), f * 1.08 * sin(a + 0.031));
      ctx.lineTo(139 * cos(a + 0.075), 165 * sin(a + 0.07));
      ctx.fillStyle = sin(a) < 0.08 ? '#5866e129' : j % 3 === 0 ? '#aaffee88' : '#083d664f';
      ctx.fill();
    }
    oval(
      0,
      -1,
      84,
      109,
      ramp(-70, 100, [
        [0, '#12102e'],
        [0.73, '#24345d'],
        [1, '#128095'],
      ])
    );
    oval(0, -2, 54, 85, '#13122a');
    oval(0, 1, 39, 67, '#161a37');
    paint('M-125 -29 Q-3 -160 135 -34 Q122 -162 0 -166 Q-106 -156 -125 -29', '#2f1b44cf');
    paint('M-126 36 Q-59 147 23 116 Q98 98 122 47 C78 144 -49 188 -126 36', '#baffebb0');
    paint('M-49 43 Q0 119 58 49 Q35 109 4 110 Q-28 105 -49 43', '#7cfad8ce');
    ctx.scale(sign, 1);
    oval(63, -56, 64, 18, '#b99cfa5c', 0.08);
    oval(-56, -31, 71, 27, '#82adff38', -0.26);
    oval(-70, -38, 35, 39, '#c5fbff54');
    oval(-68, -40, 23, 26, '#fffef9', 0.34);
    oval(-37, -11, 8, 8, '#eeffff');
    oval(-86, 5, 4, 5, '#87ffff');
    oval(90, 50, 10, 12, '#fff9dc');
    oval(66, 69, 4, 6, '#cdfffd');
    const star = (x, y, r, col) => {
      ctx.save();
      ctx.translate(x, y);
      ctx.scale(r * 0.76, r);
      paint('M0 -1 Q.11 -.09 1 0 Q.1 .08 0 1 Q-.09 .08 -1 0 Q-.1 -.07 0 -1', col);
      ctx.restore();
    };
    star(26, 12, 20, '#dbffff');
    star(-49, 102, 12, '#ffffce');
    star(-91, 63, 10, '#fdffd9');
    for (let j = 0; j < 15; j++) {
      const a = 0.16 + j * 0.199;
      oval(107 * cos(a), 119 * sin(a), 1.5 + (j % 4), 2 + (j % 5), '#c7ffe6c7', a);
    }
    ctx.restore();
    ctx.restore();
    // Draw every lash as a tapered shape, so the ends meet the eyelid from a side view.
    paint(
      'M100 306 C162 160 310 103 469 123 C560 134 634 166 691 144 Q662 185 635 202 Q634 233 595 279 Q607 245 600 215 C509 167 411 153 315 172 C210 192 145 231 100 306Z',
      ramp(120, 306, [
        [0, '#221424'],
        [0.55, '#381c32'],
        [1, '#6f323a'],
      ])
    );
    paint('M385 131 Q491 131 566 162 L521 158 L483 145 L477 150Z', '#865370aa');
    paint('M539 154 Q583 152 634 113 L616 161 L563 183 Z', '#351934');
    paint('M476 141 Q529 134 559 102 L549 150 Z', '#43213a');
    paint('M612 202 Q668 206 715 170 Q677 225 616 233 Z', '#3a2035');
    paint('M572 296 Q636 233 696 233 Q602 204 572 296', '#422238');
    paint('M632 209 Q600 349 443 380 Q540 363 570 316 Q614 253 611 205Z', '#5f293a');
    paint('M588 299 Q605 312 628 302 Q607 325 574 318 Z', '#643044');
    paint('M552 340 Q561 352 586 347 Q569 360 540 348Z', '#864044');
    paint('M210 359 Q353 422 517 364 Q400 405 210 359', '#b85165');
    paint('M135 201 C260 64 426 66 518 97 C372 63 232 103 135 201', '#ac58668c');
    paint('M307 402 Q359 415 429 400 Q362 424 307 402', '#ffeae0');
    oval(492, 388, 14, 3, '#fff9ef', -0.26);
    ctx.restore();
  }
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 8;
  tex.name = 'Hand-painted iris and lash islands';
  return tex;
}
export function portrait(g, m) {
  const face = g.surface('01 Face · porcelain', 'face', { receive: false, cast: false });
  const eyes = g.surface('02 Iris · sea glass', 'keep', {
    flat: true,
    two: true,
    outlines: false,
    cast: false,
    receive: false,
    map: irises(),
    transparent: true,
    alphaTest: 0.006,
    depthWrite: false,
  });
  const closed = g.surface('16 Eyelids · resting', 'keep', {
    flat: true,
    two: true,
    outlines: false,
    cast: false,
    receive: false,
  });
  const lips = g.surface('17 Smile · lip line', 'keep', {
    flat: true,
    two: true,
    outlines: false,
    cast: false,
    receive: false,
  });
  const ink = g.surface('03 Liner · expressions', 'keep', {
    flat: true,
    two: true,
    outlines: false,
    cast: false,
    receive: false,
  });
  face.spec.userData.paintedNose = true;
  const color = 0xffeeee;
  g.grid(
    face,
    'Head',
    110,
    88,
    (u, t) => {
      const [y, r, f, b] = sample(section, t),
        a = TAU * u,
        q = cos(a),
        x = sin(a) * r,
        k = abs(x);
      const z = depth(x, y, r, f, b, q);
      let paint = blend(color, 0xf6af9d, 0.34 * smooth(4, 0, y) + 0.35 * smooth(0.65, -0.27, q));
      if (q > 0) {
        paint = blend(
          paint,
          0xff8d98,
          0.47 * fall((k - 5.23) / 2.4, (y - 6.98) / 1.4) + 0.22 * fall(x / 1.47, (y - 6.37) / 1.04)
        );
        paint = blend(paint, 0xc05870, 0.5 * fall((k - 4.54) / 2.2, (y - 9.76) / 1.34));
        paint = blend(paint, 0xff98a0, 0.33 * fall(x / 1.49, (y - 3.5) / 0.55));
        paint = blend(paint, 0xcd737a, 0.34 * smooth(10.31, 13.37, y) + 0.26 * smooth(5.8, 9, k));
        const underBang = 10.57 + 0.38 * k;
        const border = min(
          underBang,
          9.43 + 1.72 * abs(x - 1.11),
          11.68 + 0.84 * abs(x + 3.12),
          13.1 - 0.65 * max(0, k - 3)
        );
        paint = blend(paint, 0xba757f, 0.236 * smooth(border - 0.3, border + 0.36, y));
        paint = blend(paint, 0xfff4ed, 0.45 * fall(x / 0.42, (y - 6.85) / 1.66));
      }
      return [x, y + chin, z, paint];
    },
    true
  );
  function stroke(b, rows, col, offset = 0.13, segments = 24) {
    g.grid(ink, b, segments, 2, (t, v) => {
      const [x, y, w] = sample(rows, t),
        py = y + w * (v - 0.5);
      return [x, chin + py, skinZ(x, py) + offset, col];
    });
  }
  for (const s of [-1, 1]) {
    const eye = s > 0 ? 'EyeL' : 'EyeR';
    g.grid(eyes, eye, 42, 20, (u, v) => {
      const x = s * (0.55 + 7.04 * u),
        y = 6.65 + v * 4.69;
      const pupil = fall((abs(x) - 3.85) / 2.46, (y - 8.94) / 1.36);
      const z = skinZ(x, y) + 0.075 + 0.157 * pupil;
      return [x, chin + y, z, 0xffffff, eye, (s > 0 ? 0.5 : 0) + u * 0.5, v];
    });
    // The closed rim grows forward from behind the cheek as the lid folds.
    const eyelid = (points) => {
      g.grid(closed, 'Head', 26, 2, (u, v) => {
        const [x, y, w] = sample(points, u),
          h = y + (v - 0.5) * w;
        return [s * x, chin + h, skinZ(x, h) - 0.252, 0x482039];
      });
    };
    eyelid([
      [1.57, 8.36, 0.018],
      [2.38, 8.69, 0.18],
      [3.87, 8.87, 0.291],
      [5.26, 8.78, 0.327],
      [6.21, 8.66, 0.21],
      [6.92, 8.94, 0.008],
    ]);
    eyelid([
      [5.34, 8.76, 0.17],
      [5.79, 8.51, 0.107],
      [6.17, 8.49, 0.002],
    ]);
    eyelid([
      [5.84, 8.76, 0.11],
      [6.29, 8.61, 0.09],
      [6.58, 8.67, 0.004],
    ]);
    const line = (points, col, z = 0.09, b = 'Head') =>
      stroke(
        b,
        points.map(([x, y, w]) => [s * x, y, w]),
        col,
        z
      );
    line(
      [
        [1.87, 11.96, 0.018],
        [2.68, 12.17, 0.245],
        [4.33, 12.61, 0.261],
        [5.56, 12.58, 0.205],
        [6.75, 12.15, 0.022],
      ],
      0x755779,
      0.13,
      'Head'
    );
    line(
      [
        [1.8, 11.79, 0.0],
        [2.81, 12.1, 0.084],
        [4.2, 12.47, 0.11],
        [5.87, 12.5, 0.006],
      ],
      0x573b58,
      0.142,
      'Head'
    );
    for (let n = 0; n < 4; n++)
      line(
        [
          [4.28 + n * 0.49, 6.43 + 0.07 * n, 0.001],
          [4.41 + n * 0.49, 6.64 + 0.07 * n, 0.056],
          [4.55 + n * 0.49, 6.9 + 0.07 * n, 0.002],
        ],
        0xe5938d,
        0.09,
        'Head'
      );
    line(
      [
        [5.12, 7.15, 0.015],
        [5.42, 7.13, 0.101],
        [5.77, 7.14, 0.008],
      ],
      0xfff9ea,
      0.15,
      'Head'
    );
    g.egg(m.skin, 'Head', 0xffc3b4, s * 8.59, 157.45, -0.6, 1.32, 2.54, 1.32, 20, -s * 0.24);
    g.egg(m.skin, 'Head', 0xd5827f, s * 9.03, 157.46, 0.145, 0.81, 1.67, 0.64, 16, -s * 0.23);
  }
  // The eye narrows against the face, following the curvature of the upper lid.
  for (const sign of [-1, 1]) {
    const key = sign > 0 ? 'BlinkLeft' : 'BlinkRight';
    (eyes.shapes ??= {})[key] = (x, y, z) => {
      if (x * sign < 0) return;
      const h = 8.84 - 0.063 * (abs(x) - 4.05) ** 2 + 0.03 * (y - 158.72);
      return [0, chin + h - y, skinZ(x, h) - 0.043 - z];
    };
    (closed.shapes ??= {})[key] = (x) => (x * sign > 0 ? [0, 0, 0.365] : null);
  }
  face.shapes = {
    Smile: (x, y, z) => {
      if (z < 0) return;
      const lift = fall((abs(x) - 3.7) / 2.14, (y - 155.42) / 1.32);
      return [0.055 * lift * Math.sign(x), 0.164 * lift, 0.064 * lift];
    },
  };
  ink.shapes = {
    Smile: (x, y, z) => {
      if (z < 0) return;
      if (y < 154.2) {
        const k = abs(x) / 1.61,
          lift = 0.19 * k * k - 0.084;
        const xx = x * 1.13;
        return [xx - x, lift, skinZ(xx, y + lift - chin) - skinZ(x, y - chin)];
      }
      if (y > 161.4) return [0, 0.31 - 0.084 * abs(x), 0.044];
      return [0, 0, 0];
    },
    SoftBrow: (x, y, z) => (y > 161.4 && z > 0 ? [0, 0.19 - 0.073 * abs(x), 0.022] : null),
  };
  g.grid(lips, 'Head', 32, 6, (u, v) => {
    const x = (u - 0.5) * 3.33,
      y = 3.57 + 0.28 * (2 * u - 1) ** 2;
    return [
      x,
      chin + y,
      skinZ(x, y) - 0.273,
      v > 0.83 ? 0xffe6dd : v > 0.5 ? 0x61243e : blend(0xeb8180, 0x9d3f57, abs(x / 1.68)),
    ];
  });
  lips.shapes = {
    Smile: (x, y, z, i) => {
      const v = Math.floor(i / 33) / 6,
        k = abs(x) / 1.665;
      const h = 3.46 + 0.402 * k * k + (0.8 * v - 0.49) * Math.pow(max(0.0, 1 - k * k), 0.84);
      return [0, chin + h - y, skinZ(x, h) + 0.241 - z];
    },
  };
  // Fade the lip edges into the surrounding blush, with a thin wet highlight.
  stroke(
    'Head',
    [
      [-1.48, 3.66, 0],
      [-0.7, 3.44, 0.26],
      [0, 3.39, 0.32],
      [0.64, 3.43, 0.29],
      [1.41, 3.7, 0.0],
    ],
    0xf7b1a4,
    0.084
  );
  stroke(
    'Head',
    [
      [-1.22, 3.54, 0.0],
      [-0.72, 3.54, 0.09],
      [0, 3.48, 0.14],
      [0.76, 3.54, 0.085],
      [1.36, 3.64, 0],
    ],
    0xe27c7c,
    0.098
  );
  stroke(
    'Head',
    [
      [-1.55, 3.72, 0.01],
      [-1.24, 3.6, 0.082],
      [-0.52, 3.47, 0.075],
      [0.13, 3.465, 0.051],
      [0.83, 3.49, 0.089],
      [1.57, 3.82, 0.006],
    ],
    0x8d3a50,
    0.14
  );
  stroke(
    'Head',
    [
      [-0.64, 3.25, 0],
      [-0.24, 3.17, 0.073],
      [0.39, 3.17, 0.067],
      [0.64, 3.21, 0],
    ],
    0xfff7e6,
    0.12
  );
  stroke(
    'Head',
    [
      [0.04, 6.32, 0.013],
      [0.22, 6.16, 0.116],
      [0.51, 6.12, 0.002],
    ],
    0xb96768,
    0.07
  );
  stroke(
    'Head',
    [
      [-0.28, 6.67, 0.003],
      [-0.137, 6.74, 0.23],
      [0.01, 6.76, 0.01],
    ],
    0xfffdf4,
    0.064
  );
  g.egg(ink, 'Head', 0x764054, -5.75, 157.17, skinZ(-5.75, 7.17) + 0.14, 0.085, 0.088, 0.045, 10);
}
