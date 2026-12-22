import {
  PI,
  TAU,
  v,
  sin,
  cos,
  group,
  oval,
  box,
  line,
  torus,
  loft,
  strip,
  flat,
  metal,
  mark,
  badge,
  paint,
} from './shapes.js';
import * as T from 'three';
const skin = 0xffd8c1,
  outline = 0x262038,
  base = 0x1c2a41,
  hairA = 0x28465c,
  hairB = 0x304f68,
  hairC = 0x23364d;
const gold = metal(0xf7be6c),
  dark = flat(0x271c2c);

function irisTexture(g, w, h) {
  const f = g.createLinearGradient(0, 0, 0, h);
  f.addColorStop(0, '#0b1b30');
  f.addColorStop(0.34, '#12334c');
  f.addColorStop(0.67, '#198383');
  f.addColorStop(1, '#adf2be');
  function oval(x, y, rx, ry, c) {
    g.beginPath();
    g.ellipse(w * x, h * y, w * rx, h * ry, 0, 0, TAU);
    g.fillStyle = c;
    g.fill();
  }
  oval(0.5, 0.49, 0.48, 0.48, '#191d37');
  oval(0.5, 0.51, 0.405, 0.411, f);
  for (let j = 0; j < 18; j++) {
    const a = 0.21 + j * 0.15;
    oval(0.5 + 0.309 * cos(a), 0.514 + 0.29 * sin(a), 0.019, 0.038, '#b4f9e05e');
  }
  oval(0.5, 0.421, 0.209, 0.302, '#12253b');
  oval(0.29, 0.265, 0.132, 0.106, '#fafdfb');
  oval(0.74, 0.578, 0.072, 0.061, '#f3fdfd');
  oval(0.395, 0.722, 0.028, 0.026, '#b2ffff');
}
function makeEye(p, s) {
  const eye = group(p, 0.052 * s, -0.0032, 0.134);
  eye.rotation.y = 0.283 * s;
  const white = oval(eye, 0xfff6eb, 0, 0, 0, 0.0354, 0.0178, 0.0073);
  white.rotation.z = s * 0.115;
  const iris = badge(eye, -s * 0.0013, -0.0003, 0.0077, 0.0338, 0.038, irisTexture);
  iris.renderOrder = 4;
  const lid = group(eye);
  const p0 = [
    [-0.033, -0.001, 0.005],
    [-0.022, 0.0118, 0.009],
    [-0.001, 0.0181, 0.01],
    [0.018, 0.0188, 0.009],
    [0.031, 0.013, 0.006],
    [0.039, 0.017, 0.003],
  ];
  line(
    lid,
    dark,
    p0.map(([x, y, z]) => [x * s, y, z]),
    0.0031
  );
  line(
    lid,
    dark,
    [
      [0.024 * s, 0.014, 0.009],
      [0.033 * s, 0.018, 0.007],
      [0.039 * s, 0.022, 0.005],
    ],
    0.00156
  );
  line(
    lid,
    dark,
    [
      [0.017 * s, 0.017, 0.007],
      [0.027 * s, 0.014, 0.009],
      [0.034 * s, 0.001, 0.004],
    ],
    0.0022
  );
  line(
    lid,
    0x9e5349,
    [
      [0.002 * s, -0.017, 0.005],
      [0.022 * s, -0.012, 0.006],
      [0.029 * s, -0.008, 0.003],
    ],
    0.00093
  );
  line(
    eye,
    0xb87865,
    [
      [-0.012 * s, 0.026, 0.002],
      [0.004 * s, 0.029, 0.003],
      [0.019 * s, 0.028, 0.002],
    ],
    0.00082
  );
  line(
    p,
    outline,
    [
      [0.021 * s, 0.033, 0.144],
      [0.039 * s, 0.041, 0.141],
      [0.059 * s, 0.043, 0.134],
      [0.082 * s, 0.039, 0.124],
    ],
    0.00295
  );
  return { eye, iris };
}

function lock(p, pts, width, c, bias = 0, gloss = true, shear = 0) {
  const ln = new T.CatmullRomCurve3(
    pts.map((q) => v(...q)),
    false,
    'centripetal'
  );
  const m = paint(c);
  const pos = (u, t) => {
    const q = ln.getPoint(t),
      tan = ln.getTangent(t);
    const side = v(-tan.y, tan.x, 0);
    side.normalize().applyAxisAngle(tan, shear);
    const depth = side.clone().cross(tan).normalize().negate();
    const size = width * (0.22 + 0.9 * sin(t * PI * 0.835 + 0.152)) * (0.013 + Math.pow(1 - t, 0.6));
    const f = (u - 0.5) * 2;
    q.addScaledVector(side, size * f).addScaledVector(depth, (1 - f * f) * size * 0.36 + bias);
    return q.toArray();
  };
  const ribbon = strip(p, m, 9, 19, pos);
  ribbon.userData.characterRole = 'hair';
  ribbon.castShadow = true;
  if (gloss) {
    const shine = strip(p, 0x467085, 3, 8, (u, t) =>
      pos(0.393 + (u - 0.5) * 0.156 * sin(PI * t), 0.287 + 0.135 * t)
    );
    shine.position.z += 0.0012;
    shine.userData.characterRole = 'hair';
    shine.castShadow = false;
  }
  return ribbon;
}

export function head(parent) {
  const root = group(parent, 0, 0.117, 0.007);
  root.name = 'PortraitHead';
  // Chin to crown. An offset jaw and a curved brow carry the face at side angles.
  const visage = loft(
    root,
    skin,
    [
      [-0.125, 0.015, 0.022, 0, 0.066],
      [-0.119, 0.039, 0.051, 0, 0.061],
      [-0.089, 0.084, 0.084, 0, 0.044],
      [-0.054, 0.113, 0.111, 0, 0.032],
      [-0.007, 0.132, 0.138, 0, 0.001],
      [0.044, 0.137, 0.145, 0, -0.004],
      [0.105, 0.119, 0.135, 0, -0.007],
      [0.143, 0.073, 0.081, 0, -0.008],
      [0.156, 0.012, 0.024, 0, -0.011],
    ],
    '',
    70,
    (x, h, z) => {
      if (z > 0 && h > -0.096 && h < 0.055) {
        z += 0.0042 * Math.exp(-((h + 0.016) ** 2) / 0.001);
        z += 0.0088 * Math.exp(-((h + 0.033) ** 2) / 0.00058 - (x * x) / 0.00015);
      }
      return [x, h, z];
    },
    5
  );
  visage.name = '面部';
  visage.userData.characterRole = 'face';
  for (const s of [-1, 1]) {
    oval(root, skin, 0.126 * s, -0.036, -0.01, 0.024, 0.038, 0.023);
    oval(root, 0xdf9887, 0.142 * s, -0.034, -0.007, 0.009, 0.023, 0.017);
    torus(root, gold, 0.14 * s, -0.07, 0.008, 0.014, 0.0026, 0, 0.44 * s);
    oval(root, 0x41adae, 0.14 * s, -0.092, 0.012, 0.006, 0.013, 0.006);
    const blush = badge(root, 0.073 * s, -0.033, 0.127, 0.077, 0.051, (g, w, h) => {
      const f = g.createRadialGradient(w * 0.5, h * 0.5, 1, w * 0.5, h * 0.5, h * 0.46);
      f.addColorStop(0, '#fa76674c');
      f.addColorStop(1, '#f5917700');
      g.fillStyle = f;
      g.fillRect(0, 0, w, h);
    });
    blush.rotation.y = s * 0.35;
    blush.material.alphaTest = 0.012;
    blush.renderOrder = 2;
    for (let j = 0; j < 3; j++)
      line(
        root,
        0xe69d8d,
        [
          [s * (0.062 + 0.005 * j), -0.03, 0.13 - j * 0.0026],
          [s * (0.064 + 0.005 * j), -0.035, 0.13 - j * 0.0025],
        ],
        0.00061
      );
  }
  const eyes = [makeEye(root, -1), makeEye(root, 1)];
  for (const { eye } of eyes) eye.traverse(o => {
    if (o.isMesh) o.userData.characterRole = 'keep';
  });
  line(
    root,
    0xde8a7e,
    [
      [0.005, -0.038, 0.153],
      [0.001, -0.041, 0.153],
      [-0.003, -0.042, 0.153],
    ],
    0.00108
  );
  const lips = group(root, 0, -0.069, 0.137);
  line(
    lips,
    0x904553,
    [
      [-0.021, 0.004, 0.001],
      [-0.013, 0.0006, 0.002],
      [0.001, -0.001, 0.002],
      [0.012, 0.0004, 0.002],
      [0.023, 0.005, 0],
    ],
    0.00139
  );
  oval(lips, 0xfcbbb3, 0.002, -0.005, 0.001, 0.012, 0.0022, 0.001);
  const hair = group(root);
  oval(hair, base, 0, 0.035, -0.054, 0.153, 0.154, 0.132);
  // A cap cut high at the temples reveals the face under swept bangs.
  strip(hair, hairA, 76, 28, (u, t) => {
    const q = u * TAU,
      front = Math.max(0, cos(q));
    const a = t * (2.41 - 1.163 * Math.pow(front, 1.49));
    return [0.163 * sin(a) * sin(q), 0.022 + 0.175 * cos(a), -0.018 + 0.176 * sin(a) * cos(q)];
  }).castShadow = false;
  for (let i = 0; i < 22; i++) {
    const p = 0.885 + (i * (TAU - 1.77)) / 21;
    const dx = sin(p),
      dz = cos(p);
    const h = -0.161 + 0.019 * sin(i * 12.46);
    const col = [hairB, hairA, hairC, hairA][i % 4];
    const path = [
      [dx * 0.024, 0.187, -0.017 + dz * 0.02],
      [dx * 0.126, 0.106, -0.021 + dz * 0.144],
      [dx * 0.159, 0.006, -0.018 + dz * 0.164],
      [dx * 0.168, -0.097, -0.025 + dz * 0.165],
      [dx * 0.143 + 0.015 * sin(i * 6.6), h, -0.008 + dz * 0.143],
    ];
    const turn = Math.atan2(dx, dz);
    lock(hair, path, 0.029 + (i % 3) * 0.003, col, 0.001, i % 3 === 1, turn);
  }
  for (let s of [-1, 1]) {
    lock(
      hair,
      [
        [0.01 * s, 0.178, 0.054],
        [0.101 * s, 0.116, 0.111],
        [0.136 * s, 0.032, 0.074],
        [0.137 * s, -0.092, 0.092],
        [0.104 * s, -0.171, 0.131],
      ],
      0.034,
      hairA,
      0.008,
      true,
      0.46 * s
    );
    lock(
      hair,
      [
        [0.101 * s, 0.125, 0.078],
        [0.146 * s, 0.056, 0.055],
        [0.145 * s, -0.061, 0.061],
        [0.166 * s, -0.156, 0.059],
        [0.139 * s, -0.213, 0.111],
      ],
      0.024,
      hairC,
      0.009,
      false,
      0.43 * s
    );
    lock(
      hair,
      [
        [0.14 * s, 0.084, 0.061],
        [0.17 * s, -0.029, 0.017],
        [0.184 * s, -0.123, 0.006],
        [0.202 * s, -0.156, 0.034],
      ],
      0.016,
      hairB,
      0.003,
      false,
      0.53 * s
    );
  }
  const bangs = [
    [
      [
        [-0.01, 0.179, 0.058],
        [-0.078, 0.146, 0.116],
        [-0.113, 0.063, 0.129],
        [-0.121, -0.034, 0.107],
      ],
      0.033,
      hairB,
    ],
    [
      [
        [0.035, 0.179, 0.034],
        [-0.034, 0.153, 0.113],
        [-0.088, 0.094, 0.142],
        [-0.097, 0.025, 0.122],
      ],
      0.037,
      hairC,
    ],
    [
      [
        [0.051, 0.171, 0.057],
        [-0.02, 0.142, 0.142],
        [-0.074, 0.063, 0.15],
        [-0.087, 0.006, 0.147],
      ],
      0.029,
      hairA,
    ],
    [
      [
        [0.03, 0.178, 0.057],
        [-0.006, 0.143, 0.149],
        [-0.027, 0.077, 0.173],
        [-0.058, 0.029, 0.151],
      ],
      0.027,
      hairB,
    ],
    [
      [
        [0.016, 0.181, 0.042],
        [0.013, 0.139, 0.148],
        [0.006, 0.073, 0.176],
        [-0.019, 0.018, 0.152],
      ],
      0.017,
      hairC,
    ],
    [
      [
        [0.027, 0.178, 0.051],
        [0.043, 0.138, 0.138],
        [0.053, 0.082, 0.164],
        [0.026, 0.021, 0.158],
      ],
      0.018,
      hairA,
    ],
    [
      [
        [0.027, 0.18, 0.05],
        [0.066, 0.151, 0.115],
        [0.096, 0.087, 0.13],
        [0.075, 0.039, 0.144],
      ],
      0.032,
      hairB,
    ],
    [
      [
        [0.061, 0.177, 0.034],
        [0.112, 0.123, 0.111],
        [0.123, 0.053, 0.119],
        [0.096, 0.005, 0.138],
      ],
      0.026,
      hairC,
    ],
  ];
  for (let i = 0; i < bangs.length; i++) {
    const [pts, w, c] = bangs[i];
    lock(hair, pts, w, c, 0.0015 * (i % 3), true);
  }
  const pins = group(hair, 0.118, 0.051, 0.123);
  pins.rotation.z = -0.38;
  pins.rotation.y = 0.551;
  box(pins, gold, -0.003, 0.008, 0.004, 0.046, 0.008, 0.005, 0.002);
  box(pins, 0xff7350, 0.004, -0.004, 0.007, 0.039, 0.005, 0.006, 0.002);
  mark(pins, 0.022, -0.019, 0.006, 0.019);
  // Tied crown with a strand that moves separately from the head.
  const tail = group(hair, -0.046, 0.134, -0.126);
  oval(tail, 0x203548, -0.028, 0.051, -0.046, 0.09, 0.084, 0.084);
  for (let j = 0; j < 5; j++) {
    const a = (j * TAU) / 5;
    lock(
      tail,
      [
        [-0.086 * cos(a), 0.04 + 0.05 * sin(a), -0.049],
        [-0.045 - 0.058 * cos(a), 0.109, -0.028 + 0.03 * sin(a)],
        [-0.016, 0.114, -0.017],
        [-0.037, 0.051, 0.028],
      ],
      0.021,
      hairA,
      0,
      false
    );
  }
  torus(tail, 0xff734b, -0.009, 0.015, -0.016, 0.058, 0.011, PI * 0.321);
  line(
    tail,
    gold,
    [
      [0.023, 0.137, -0.028],
      [0.013, 0.091, -0.029],
      [-0.045, -0.037, 0.004],
    ],
    0.0036
  );
  oval(tail, gold, 0.024, 0.139, -0.027, 0.009, 0.009, 0.009);
  hair.traverse(o => {
    if (!o.isMesh) return;
    const color = o.material.color.getHex();
    if ([base,hairA,hairB,hairC].includes(color)) o.userData.characterRole = 'hair';
  });
  return { root, tail, eyes, lips };
}
