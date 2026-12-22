import * as T from 'three';
import {
  PI,
  cos,
  sin,
  v,
  oval,
  box,
  loft,
  line,
  mark,
  group,
  metal,
  paint,
  strip,
  textile,
} from './shapes.js';
import { Drape } from './cloth.js';
import { head } from './face.js';
const skin = 0xffd4b8,
  sole = 0x1c1d31,
  navy = 0x26334e,
  ink = 0x192239;
const mint = 0x55c7c7,
  brass = metal(0xe7a452),
  cream = 0xfff5dc,
  orange = 0xf05635;

function boots(parent, s) {
  const p = group(parent, 0, -0.42, 0.001);
  p.rotation.y = s * 0.128;
  const outline = [
    [0, 0.15],
    [0.043, 0.144],
    [0.057, 0.108],
    [0.059, 0.059],
    [0.052, 0.006],
    [0.05, -0.048],
    [0.038, -0.072],
    [0, -0.078],
    [-0.038, -0.072],
    [-0.05, -0.048],
    [-0.052, 0.006],
    [-0.059, 0.059],
    [-0.057, 0.108],
    [-0.043, 0.144],
  ];
  const shape = new T.Shape(outline.map(([x, y]) => new T.Vector2(x, -y)));
  const foot = (c, y, h) => {
    const g = new T.ExtrudeGeometry(shape, {
      depth: h,
      bevelEnabled: true,
      bevelSize: 0.004,
      bevelThickness: 0.003,
      bevelSegments: 3,
    });
    g.rotateX(-PI / 2);
    const m = new T.Mesh(g, paint(c));
    m.position.y = y;
    m.castShadow = m.receiveShadow = true;
    p.add(m);
  };
  foot(sole, -0.085, 0.019);
  foot(0xdfd7be, -0.068, 0.009);
  for (let i = 0; i < 8; i++) box(p, sole, 0, -0.085, 0.125 - i * 0.024, 0.095, 0.012, 0.016, 0.002);
  loft(p, navy, [
    [-0.062, 0.056, 0.109, 0, 0.038],
    [-0.024, 0.056, 0.106, 0, 0.038],
    [0.006, 0.052, 0.078, 0, 0.008],
    [0.047, 0.049, 0.06, 0, -0.005],
    [0.088, 0.054, 0.059, 0, -0.003],
    [0.136, 0.057, 0.056, 0, -0.003],
  ]);
  oval(p, 0x394964, 0, -0.029, 0.091, 0.059, 0.038, 0.065);
  loft(p, 0x1a293d, [
    [0.087, 0.057, 0.057],
    [0.13, 0.055, 0.058],
    [0.142, 0.058, 0.056],
  ]);
  loft(p, orange, [
    [0.095, 0.057, 0.061],
    [0.11, 0.058, 0.062],
  ]);
  loft(p, brass, [
    [0.127, 0.056, 0.06],
    [0.131, 0.056, 0.061],
  ]);
  box(p, brass, 0.045 * s, 0.105, 0.035, 0.026, 0.022, 0.016).rotation.y = s * 0.76;
  box(p, orange, 0.035 * s, 0.041, -0.059, 0.028, 0.107, 0.02, 0.005);
  for (let j = 0; j < 5; j++) {
    const y = -0.005 + j * 0.017,
      z = 0.101 - j * 0.01;
    line(
      p,
      cream,
      [
        [-0.031, y, z - 0.008],
        [0, y + 0.003, z],
        [0.031, y + 0.004, z - 0.008],
      ],
      0.0036
    );
    for (const k of [-1, 1]) oval(p, brass, k * 0.033, y, z - 0.009, 0.006, 0.005, 0.004);
  }
  line(
    p,
    mint,
    [
      [s * 0.053, -0.041, 0.11],
      [s * 0.053, -0.032, 0.04],
      [s * 0.05, 0.005, -0.014],
      [s * 0.05, 0.068, -0.033],
    ],
    0.003
  );
  return p;
}

function legs(root, s) {
  const hip = group(root, 0.086 * s, 0.962, 0);
  hip.rotation.z = s * 0.057;
  const knee = group(hip, 0, -0.451, 0.013);
  // One continuous opaque stocking, with an inner lining that remains fixed.
  const rings = [
    [-0.881, 0.039, 0.041, 0, 0.022],
    [-0.786, 0.04, 0.045, 0, 0.012],
    [-0.721, 0.044, 0.055, 0, 0.005],
    [-0.622, 0.058, 0.065, 0, -0.006],
    [-0.568, 0.063, 0.069, 0, -0.001],
    [-0.515, 0.059, 0.063, 0, 0.009],
    [-0.465, 0.059, 0.062, 0, 0.013],
    [-0.436, 0.061, 0.067, 0, 0.014],
    [-0.396, 0.066, 0.073, 0, 0.009],
    [-0.36, 0.073, 0.077, 0, 0.007],
    [-0.274, 0.086, 0.091, 0, 0.002],
    [-0.142, 0.088, 0.099, 0, -0.005],
    [-0.057, 0.083, 0.106, 0, -0.012],
    [0.032, 0.073, 0.089, 0, -0.017],
  ];
  const sock = new T.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.584,
    side: T.DoubleSide,
    vertexColors: true,
  });
  const geo = loft(hip, sock, rings, '长袜', 64, null, 10);
  const attribute = geo.geometry.attributes.position,
    colors = [];
  for (let i = 0; i < attribute.count; i++) {
    const y = attribute.getY(i),
      z = attribute.getZ(i);
    const band = Math.abs(y + 0.259);
    const tint = new T.Color(band < 0.005 ? 0x76899a : band < 0.021 ? 0x394761 : 0x272b44);
    tint.multiplyScalar(1 + 0.139 * Math.sin(46 * z + 3 * y) + 0.208 * Math.cos(21 * y));
    colors.push(...tint.toArray());
  }
  geo.geometry.setAttribute('color', new T.Float32BufferAttribute(colors, 3));
  geo.userData.preserveTop = true;
  const inner = loft(
    hip,
    0x20223a,
    rings.map(([y, r1, r2, x, z]) => [y, r1 * 0.964, r2 * 0.964, x, z]),
    '',
    48,
    null,
    5
  );
  inner.castShadow = false;
  if (s > 0) {
    loft(hip, ink, [
      [-0.188, 0.092, 0.105, 0, -0.005],
      [-0.153, 0.093, 0.104, 0, -0.006],
    ]);
    box(hip, brass, 0.072, -0.169, 0.058, 0.034, 0.023, 0.015, 0.002).rotation.y = 0.89;
    box(hip, ink, 0.088, -0.203, -0.015, 0.03, 0.092, 0.106, 0.014);
  }
  const foot = boots(knee, s);
  return { hip, knee, foot };
}
function hand(p, s) {
  const palm = group(p, 0, -0.243, 0);
  oval(palm, skin, 0, -0.03, 0, 0.036, 0.055, 0.027);
  for (let j = 0; j < 4; j++) {
    const x = s * (j - 1.5) * 0.015;
    const len = [0.056, 0.066, 0.062, 0.047][j];
    const kn = group(palm, x, -0.063, -0.003);
    kn.rotation.z = s * (j - 1.5) * 0.067;
    line(
      kn,
      skin,
      [
        [0, 0.014, 0],
        [0, -len * 0.52, 0.005],
        [0, -len * 0.82, 0.012],
        [0, -len, 0.019],
      ],
      0.0073
    );
    oval(kn, skin, 0, -len, 0.019, 0.0072, 0.0068, 0.007);
  }
  line(
    palm,
    skin,
    [
      [-s * 0.031, -0.022, 0.013],
      [-s * 0.044, -0.042, 0.016],
      [-s * 0.038, -0.064, 0.026],
    ],
    0.0114
  );
  oval(palm, skin, -s * 0.038, -0.064, 0.026, 0.011, 0.011, 0.011);
  return palm;
}

function arm(chest, s) {
  const shoulder = group(chest, s * 0.192, 0.466, 0.001);
  const cloth = s === 1 ? 0x40546b : navy;
  oval(shoulder, cloth, 0, -0.038, 0, 0.084, 0.083, 0.084, '夹克衣袖');
  loft(
    shoulder,
    cloth,
    [
      [-0.319, 0.053, 0.054],
      [-0.28, 0.063, 0.068, 0, -0.011],
      [-0.242, 0.077, 0.073, 0, -0.003],
      [-0.184, 0.075, 0.081, 0, 0.002],
      [-0.075, 0.086, 0.089],
      [0.012, 0.071, 0.072],
      [0.026, 0.055, 0.058],
    ],
    '夹克衣袖',
    48,
    null,
    4
  );
  loft(shoulder, ink, [
    [-0.193, 0.078, 0.083],
    [-0.142, 0.079, 0.085],
  ]);
  loft(shoulder, orange, [
    [-0.163, 0.08, 0.086],
    [-0.153, 0.079, 0.086],
  ]);
  box(shoulder, 0x161e36, s * 0.078, -0.174, 0.002, 0.033, 0.099, 0.111, 0.01);
  box(shoulder, brass, s * 0.096, -0.145, 0.002, 0.009, 0.024, 0.084, 0.003);
  mark(shoulder, s * 0.022, -0.116, 0.089, 0.038, 0xffd283);
  const elbow = group(shoulder, 0, -0.293, -0.001);
  loft(
    elbow,
    cloth,
    [
      [-0.237, 0.045, 0.044],
      [-0.187, 0.057, 0.055],
      [-0.138, 0.06, 0.063, 0, 0.005],
      [-0.072, 0.071, 0.068, 0, 0.005],
      [-0.035, 0.064, 0.071],
      [0.006, 0.066, 0.067],
      [0.033, 0.048, 0.046],
    ],
    '夹克衣袖',
    42,
    (x, y, z, a) => [x * (1 + 0.046 * sin(a * 4 + y * 82)), y, z * (1 + 0.051 * cos(a * 5 + y * 124))],
    5
  );
  loft(elbow, ink, [
    [-0.257, 0.036, 0.031],
    [-0.238, 0.048, 0.045],
    [-0.191, 0.054, 0.057],
  ]);
  loft(elbow, cream, [
    [-0.232, 0.048, 0.05],
    [-0.224, 0.05, 0.051],
  ]);
  box(elbow, orange, s * 0.039, -0.221, 0.028, 0.021, 0.035, 0.018, 0.003);
  const palm = hand(elbow, s);
  return { shoulder, elbow, palm };
}

function scarf(p) {
  const edge = 0xff7139;
  loft(
    p,
    edge,
    [
      [0.484, 0.144, 0.123],
      [0.524, 0.154, 0.134],
      [0.564, 0.144, 0.122],
      [0.604, 0.095, 0.083],
    ],
    '围巾',
    56,
    (x, y, z, a, t) => [
      x * (1 + 0.016 * sin(7 * a)),
      y + 0.017 * sin(2 * a + 4 * t),
      z + 0.008 * cos(3 * a + 2 * t),
    ],
    5
  );
  loft(
    p,
    orange,
    [
      [0.47, 0.129, 0.131],
      [0.515, 0.159, 0.141],
      [0.555, 0.161, 0.128],
    ],
    '围巾',
    56,
    (x, y, z, a) => [x, y + 0.012 * cos(3 * a) - 0.022 * sin(a), z + 0.009 * sin(a * 4)],
    4
  );
  line(
    p,
    0xffab67,
    [
      [-0.13, 0.531, 0.07],
      [-0.055, 0.507, 0.134],
      [0.044, 0.521, 0.14],
      [0.137, 0.528, 0.061],
    ],
    0.003
  );
  const knot = group(p, -0.135, 0.518, -0.04);
  oval(knot, orange, -0.005, 0.006, -0.03, 0.052, 0.054, 0.064, '围巾');
  const map = textile(256, 768, (g, w, h) => {
    const f = g.createLinearGradient(0, 0, w, h);
    f.addColorStop(0, '#f56629');
    f.addColorStop(0.62, '#fe5720');
    f.addColorStop(1, '#d23322');
    g.fillStyle = f;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffd19b';
    g.fillRect(0, h * 0.848, w, 12);
    g.fillRect(0, h * 0.89, w, 4);
    g.fillRect(12, 0, 3, h);
    g.fillRect(w - 15, 0, 3, h);
    g.fillStyle = '#fff7df';
    g.translate(78, h * 0.738);
    g.rotate(0.61);
    g.fillRect(-28, -8, 56, 16);
    g.fillRect(-8, -28, 16, 56);
    g.fillStyle = '#641d23';
    g.fillRect(-34, 50, 68, 3);
  });
  const mat = new T.MeshStandardMaterial({ map, side: T.DoubleSide, roughness: 0.75 });
  const drape = new Drape({
    nx: 15,
    ny: 34,
    wind: 3.86,
    name: '围巾长尾',
    material: mat,
    surface: (u, t) => [
      -0.006 - 0.581 * t + 0.138 * (u - 0.5) * t + 0.106 * sin(t * 4.3),
      -0.046 - 0.25 * t - 0.156 * t * t + 0.14 * (u - 0.5) * (1.01 + t * 0.38) - 0.103 * sin(t * 4.77),
      -0.059 - 0.114 * sin(t * 2.81) + 0.102 * sin(t * 6.24) + 0.049 * (u - 0.5) + 0.039 * cos(u * 5 + t * 6),
    ],
    collide: (pos, i) => {
      if (pos[i] > -0.21) pos[i + 2] = Math.min(pos[i + 2], -0.073);
    },
  });
  knot.add(drape.mesh);
  const short = new Drape({
    nx: 9,
    ny: 22,
    wind: 2.91,
    name: '围巾短尾',
    material: mat,
    surface: (u, t) => [
      -0.024 - 0.429 * t + 0.138 * (u - 0.5),
      -0.046 - 0.516 * t - 0.063 * sin(t * 4),
      -0.055 - 0.12 * t + 0.038 * cos(6 * t + 4 * u),
    ],
    collide: (pos, i) => {
      if (pos[i] > -0.22) pos[i + 2] = Math.min(pos[i + 2], -0.086);
    },
  });
  knot.add(short.mesh);
  return [drape, short];
}

function dress(p) {
  const bottom = (x, y, z, a, t) => {
    const k = (0.022 + 0.056 * (1 - t)) * Math.cos(14 * a + 0.301 * t);
    return [x * (1 + k), y + 0.008 * Math.cos(7 * a) * (1 - t), z * (1 + k)];
  };
  loft(
    p,
    ink,
    [
      [-0.174, 0.245, 0.205],
      [-0.162, 0.242, 0.204],
      [-0.041, 0.191, 0.158],
      [0.098, 0.149, 0.116],
    ],
    '外套下摆',
    120,
    bottom,
    8
  );
  loft(
    p,
    0x718295,
    [
      [-0.168, 0.247, 0.208],
      [-0.159, 0.249, 0.211],
    ],
    '',
    120,
    (x, y, z, a, t) => bottom(x, y, z, a, 0.026 + 0.02 * t),
    3
  );
  loft(
    p,
    navy,
    [
      [-0.074, 0.196, 0.147],
      [0.025, 0.175, 0.136],
      [0.156, 0.144, 0.116],
      [0.283, 0.15, 0.119],
      [0.39, 0.181, 0.139],
      [0.464, 0.182, 0.108],
      [0.501, 0.095, 0.078],
    ],
    '外套',
    64
  );
  const jacket = loft(
    p,
    cream,
    [
      [-0.032, 0.204, 0.173, 0, 0.004],
      [0.039, 0.197, 0.158],
      [0.137, 0.164, 0.125],
      [0.251, 0.179, 0.143],
      [0.345, 0.201, 0.154],
      [0.423, 0.216, 0.148],
      [0.473, 0.207, 0.118],
      [0.51, 0.128, 0.099],
    ],
    '夹克',
    80,
    (x, y, z, a, t) => {
      const k = 0.013 * sin(a * 9 + t * 4);
      return [x * (1 + k), y + 0.015 * sin(a * 2 + t), z * (1 + k)];
    },
    6
  );
  const sash = group(p, 0, 0, 0);
  for (const s of [-1, 1]) {
    line(
      sash,
      s === 1 ? navy : 0x957859,
      [
        [0.009 * s, -0.015, 0.181],
        [s * 0.009, 0.124, 0.137],
        [s * 0.009, 0.25, 0.153],
        [s * 0.009, 0.35, 0.162],
        [s * 0.009, 0.418, 0.156],
        [s * 0.009, 0.468, 0.131],
      ],
      0.003
    );
    const lapel = group(p, s * 0.118, 0.317, 0.132);
    lapel.rotation.y = s * 0.51;
    lapel.rotation.z = -s * 0.031;
    box(lapel, navy, 0, 0, 0, 0.113, 0.097, 0.018, 0.012);
    box(lapel, 0x455572, 0, 0.039, 0.011, 0.112, 0.029, 0.012, 0.004);
    oval(lapel, brass, 0, 0.031, 0.019, 0.006, 0.006, 0.003);
    for (let k = 0; k < 3; k++) box(lapel, cream, -0.024 + k * 0.014, -0.026, 0.011, 0.006, 0.017, 0.003, 0);
    const inset = group(p, s * 0.167, 0.054, 0.084);
    inset.rotation.y = s * 0.775;
    inset.rotation.z = s * 0.334;
    box(inset, 0xd4c2ac, 0, 0, 0, 0.062, 0.139, 0.018, 0.012);
    line(
      inset,
      0x998477,
      [
        [0, -0.056, 0.013],
        [0, 0.056, 0.013],
      ],
      0.004
    );
  }
  loft(p, ink, [
    [0.083, 0.191, 0.158],
    [0.136, 0.177, 0.149],
  ]);
  loft(p, 0x445065, [
    [0.115, 0.184, 0.156],
    [0.12, 0.183, 0.155],
  ]);
  box(p, brass, 0, 0.107, 0.158, 0.081, 0.047, 0.018, 0.003);
  box(p, ink, 0, 0.107, 0.169, 0.052, 0.026, 0.01, 0.002);
  for (let i = 0; i < 4; i++)
    oval(p, brass, 0, 0.183 + i * 0.067, [0.141,0.151,0.16,0.16][i], 0.006, 0.006, 0.004);
  const bag = group(p, 0.17, 0.018, 0.109);
  bag.rotation.y = 0.58;
  bag.rotation.z = -0.082;
  box(bag, 0x322935, 0, 0, 0, 0.159, 0.136, 0.077, 0.016);
  box(bag, 0x835043, 0, 0.031, 0.042, 0.158, 0.071, 0.026, 0.012);
  box(bag, brass, 0.025, 0.004, 0.059, 0.024, 0.029, 0.008, 0.003);
  for (const s of [-1, 1]) box(bag, orange, s * 0.054, -0.04, 0.043, 0.011, 0.036, 0.009, 0.002);
  const strap = [
    [-0.141, 0.493, 0.091],
    [-0.117, 0.432, 0.152],
    [-0.043, 0.359, 0.171],
    [0.017, 0.289, 0.165],
    [0.077, 0.214, 0.148],
    [0.148, 0.095, 0.131],
    [0.17, 0.073, 0.128],
  ];
  const smooth = new T.CatmullRomCurve3(strap.map((p) => v(...p)));
  strip(p, 0x584137, 4, 29, (u, t) =>
    smooth
      .getPoint(t)
      .add(v(0.024 * (u - 0.5), 0.014 * (u - 0.5), 0.012))
      .toArray()
  );
  box(p, brass, 0.045, 0.258, 0.174, 0.034, 0.031, 0.008).rotation.z = 0.65;
  return jacket;
}

export const actions = ['呼吸', '挥手', '伸展', '回望'];
export function actor() {
  const root = new T.Group();
  root.name = '岚';
  const hips = group(root, 0, 0.962, 0);
  const legsPair = [legs(root, -1), legs(root, 1)];
  const chest = group(hips);
  dress(chest);
  const arms = [arm(chest, -1), arm(chest, 1)];
  loft(chest, skin, [
    [0.45, 0.073, 0.075],
    [0.53, 0.057, 0.059],
    [0.639, 0.057, 0.061],
  ]);
  const face = head(group(chest, 0, 0.576, 0)),
    cloth = scarf(chest);
  const state = { wave: 0, stretch: 0, turn: 0 };
  function pose(dt, t, index, air, animDt = dt) {
    const u = 1 - Math.exp(-8 * animDt);
    state.wave += ((index === 1 ? 1 : 0) - state.wave) * u;
    state.stretch += ((index === 2 ? 1 : 0) - state.stretch) * u;
    state.turn += ((index === 3 ? 1 : 0) - state.turn) * u;
    const { wave, stretch, turn } = state;
    chest.position.y = 0.0042 * sin(t * 2.2);
    chest.rotation.set(
      0.017 * sin(1.28 * t),
      0.043 * sin(0.87 * t) + turn * 0.383,
      -0.029 + 0.013 * cos(1.514 * t)
    );
    face.root.rotation.set(
      -0.025 + 0.029 * sin(t * 1.44) + 0.056 * wave,
      0.117 * sin(0.871 * t) + turn * 0.593,
      -0.041 + 0.046 * sin(t * 0.96) - wave * 0.096
    );
    face.tail.rotation.z = 0.056 * sin(t * 2.47);
    const blink = (t + 0.631) % 4.373;
    for (const { eye, iris } of face.eyes) {
      eye.scale.y = blink < 0.189 ? Math.max(0.048, Math.abs(blink - 0.094) * 10.8) : 1;
      iris.position.x = 0.002 * sin(0.94 * t) + 0.0013 * turn;
    }
    for (let i = 0; i < 2; i++) {
      const { shoulder, elbow, palm } = arms[i],
        s = i === 0 ? -1 : 1;
      const raise = i === 1 ? wave : 0;
      shoulder.rotation.set(
        -0.12 + 0.035 * sin(t * 1.748 + i * 3) - 0.27 * raise,
        0.113 * s,
        s * (0.224 + 0.028 * sin(2 * t) + 0.835 * raise + 2.11 * stretch)
      );
      elbow.rotation.set(
        -0.285 - 0.055 * cos(t * 1.4) + 0.286 * raise,
        -0.061 * s,
        s * (-0.109 + 1.778 * raise + 0.344 * stretch + 0.31 * sin(5 * t) * raise)
      );
      palm.rotation.set(0.13 + 0.23 * raise, 0.489 * s, s * (0.092 + 0.266 * sin(t * 5.1) * raise));
      legsPair[i].hip.rotation.z = s * (0.055 + 0.016 * i);
    }
    for (const d of cloth) d.update(dt, t, air);
  }
  pose(1 / 60, 0, 0, 1);
  root.traverse(o => {
    if (!o.isMesh) return;
    const { material, geometry, userData } = o;
    const c = material.color.getHex();
    if (!userData.characterRole) {
      if (material.isMeshBasicMaterial) userData.characterRole = 'keep';
      else if (material.metalness >= .4) userData.characterRole = 'metal';
      else if ([skin, 0xffd8c1, 0xdf9887].includes(c)) userData.characterRole = 'skin';
      else if ([0x584137,0x322935,0x835043].includes(c)) userData.characterRole = 'leather';
      else userData.characterRole = 'fabric';
    }
    geometry.computeBoundingSphere();
    userData.noOutline = geometry.boundingSphere.radius < 0.047 ||
      geometry.type === 'TubeGeometry' || userData.characterRole === 'keep';
  });
  return { root, pose, cloth, face, actions };
}
