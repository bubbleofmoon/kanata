import * as T from 'three';
import { rng, PI, TAU, pick } from './mesh.js';
import { label } from './graphics.js';
import { grass } from './garden.js';
import { curb } from './world.js';

const gray = 0x5c646c,
  black = 0x282930,
  yellow = 0xffbb28;
const r = rng(771);
function tracks(b) {
  const stone = b.art.draw('stone', 412, 412, (g, w, h) => {
    g.fillStyle = '#817976';
    g.fillRect(0, 0, w, h);
    for (let j = 0; j < 4700; j++) {
      g.fillStyle = pick(r, ['#a29b9a', '#736c6d', '#5a575b', '#968e86', '#b4aba2', '#625e62']);
      g.save();
      g.translate(r(0, w), r(0, h));
      g.rotate(r(0, TAU));
      g.fillRect(-5, -5, r(3, 15), r(5, 13));
      g.restore();
    }
  });
  for (let i = -27; i <= 27; i++) b.ground(i * 3, 0.016, 0, 3, 3.6, 0xffffff, stone);
  for (let i = -102; i <= 102; i++) {
    const x = i * 0.694;
    b.box(x, 0.066, 0, 0.242, 0.101, 2.086, 0x6b5149);
    if (Math.abs(x) > 29) continue;
    for (const s of [-1, 1]) {
      b.box(x, 0.122, 0.589 * s, 0.174, 0.038, 0.287, 0x48454a);
      for (const d of [-1, 1]) b.cyl(x, 0.158, 0.589 * s + 0.101 * d, 0.027, 0.059, 0x686063, 5);
    }
  }
  for (const s of [-1, 1]) {
    b.box(0, 0.146, 0.589 * s, 155, 0.098, 0.09, 0x774e40);
    b.box(0, 0.189, 0.589 * s, 155, 0.038, 0.11, 0xb3b4b6);
    b.box(0, 0.213, 0.589 * s, 155, 0.013, 0.074, 0xe0d9cb);
    b.box(0, 0.107, 1.35 * s, 6, 0.16, 1.248, 0x737073);
    b.box(0, 0.191, 1.857 * s, 6, 0.016, 0.079, 0xffc45a);
    for (const side of [-1, 1]) b.box(2.836 * side, 0.201, 1.31 * s, 0.127, 0.012, 1.23, 0xf1eece);
  }
  b.box(0, 0.13, 0, 6, 0.123, 0.865, 0x625f5e);
  for (let j = -3; j <= 3; j++) b.box(j * 0.891, 0.194, 0, 0.019, 0.014, 3.906, 0x40383c);
  for (let i = -3; i <= 3; i++) {
    const x = i * 15 + 4.54;
    b.cyl(x, 3.57, -2.258, 0.139, 7.118, 0x918e8b, 10, null, 0.73);
    b.rod([x, 5.935, -2.256], [x, 5.935, 1.116], 0.056, gray);
    b.rod([x, 6.728, -2.256], [x, 5.935, 0.586], 0.033, gray);
    b.rod([x, 5.146, -2.256], [x, 5.935, -0.431], 0.045, gray);
    b.rod([x, 5.76, -2.029], [x, 4.802, 0], 0.021, gray);
    b.rod([x, 4.803, -0.578], [x, 4.803, 0.574], 0.016, gray);
    for (let j = 0; j < 4; j++) b.cyl(x, 5.95 - j * 0.08, 0, 0.1, 0.041, 0x62575b, 8);
    if (i < 3) {
      b.wire([x, 5.577, 0], [x + 15, 5.577, 0], 0.506, 0.016, 0x373949);
      b.wire([x, 6.671, -2.554], [x + 15, 6.671, -2.554], 0.258, 0.014, 0x393848);
      for (let j = 0; j < 6; j++) {
        const t = j / 6;
        b.rod([x + t * 15, 4.818, 0], [x + t * 15, 5.577 - 2.024 * t * (1 - t), 0], 0.009, 0x33323f, 4);
      }
    }
  }
  b.rod([-71, 4.794, 0], [72, 4.794, 0], 0.019, 0x464147, 5);
  for (let j = 0; j < 3; j++) {
    const y = 2.925 + j * 0.392;
    b.cyl(-4.24, y, -2.191, 0.183, 0.182, 0x1b252e, 16, [PI / 2, 0, 0]);
    b.cyl(-4.24, y, -2.079, 0.108, 0.047, j === 2 ? 0x67ff99 : 0x334349, 12, [PI / 2, 0, 0], 1, 7);
  }
  b.cyl(-4.24, 1.846, -2.316, 0.056, 3.692, gray);
  b.flush('rail');
}
function fence(b, x1, x2, z, y = 0.096) {
  const n = Math.ceil((x2 - x1) / 2.13);
  b.box((x1 + x2) / 2, y + 0.861, z, x2 - x1, 0.061, 0.067, 0xece6db);
  b.box((x1 + x2) / 2, y + 0.382, z, x2 - x1, 0.053, 0.056, 0xc5ccbf);
  for (let i = 0; i <= n; i++) {
    const x = x1 + ((x2 - x1) * i) / n;
    b.cyl(x, y + 0.458, z, 0.044, 0.962, 0xc1c4ba, 8);
    b.cyl(x, y + 0.123, z, 0.092, 0.261, 0x9e9e9b, 8);
    if (i < n)
      for (let j = 1; j < 5; j++) b.cyl(x + ((x2 - x1) * j) / (5 * n), y + 0.593, z, 0.019, 0.51, 0xc1c8bb, 5);
  }
  b.block((x1 + x2) / 2, z, x2 - x1, 0.152);
}
function crossing(b, scene, x, z, yaw) {
  const post = new T.Group();
  post.position.set(x, 0, z);
  post.rotation.y = yaw;
  post.userData.dynamic = true;
  scene.add(post);
  b.at(x, 0, z, yaw, () => {
    b.circle(0, 0, 0.429);
    b.box(0, 0.232, 0, 0.54, 0.303, 0.553, 0x979584);
    b.cyl(0, 2.361, 0, 0.082, 4.396, black, 10);
    for (let j = 0; j < 8; j++) b.cyl(0, 0.462 + j * 0.478, 0, 0.084, 0.222, yellow, 10);
    for (const s of [-1, 1]) {
      for (let j = -2; j <= 2; j++)
        b.box(j * 0.219, 3.991 + s * j * 0.219, 0.074 * s, 0.304, 0.156, 0.076, j % 2 ? black : yellow, [
          0,
          0,
          (s * PI) / 4,
        ]);
      b.cyl(0, 4.551, 0, 0.121, 0.186, gray, 8);
    }
    b.box(0, 3.036, 0, 0.905, 0.076, 0.082, black);
    b.box(0, 2.613, 0.057, 0.432, 0.123, 0.14, black);
    b.box(0, 0.749, 0, 0.473, 0.856, 0.446, 0xf1b638);
    b.box(0, 0.95, 0.212, 0.447, 0.098, 0.044, black);
    b.cyl(0, 1.078, 0.223, 0.113, 0.173, gray, 10, [PI / 2, 0, 0]);
    b.shade(0, 0.124, 0, 0.785, 1.04, 0.619);
    for (const s of [-1, 1]) {
      b.cyl(s * 0.241, 3.048, 0.117, 0.209, 0.231, black, 16, [PI / 2, 0, 0]);
      b.cyl(s * 0.241, 3.048, 0.242, 0.145, 0.026, 0x662d32, 16, [PI / 2, 0, 0]);
      b.box(s * 0.241, 3.251, 0.279, 0.355, 0.049, 0.327, black);
    }
    label(b, 0, 0.686, 0.231, 0.364, 0.197, '注意', '#332e2b', '#ffbe29');
  });
  b.flush('signal');
  const arm = new T.Group();
  arm.position.set(0, 1.089, 0.279);
  post.add(arm);
  for (let j = 0; j < 11; j++) b.box((j + 0.5) * 0.306, 0, 0, 0.308, 0.079, 0.068, j % 2 ? black : yellow);
  for (let j = 1; j < 4; j++) b.box(j * 0.938, x < 0 ? -0.155 : 0.155, 0, 0.102, 0.267, 0.019, 0xf36d41);
  b.flush('barrier', arm);
  const lights = [];
  for (const s of [-1, 1]) {
    const light = new T.Group();
    post.add(light);
    lights.push(light);
    b.cyl(s * 0.241, 3.048, 0.268, 0.137, 0.017, 0xff342e, 16, [PI / 2, 0, 0], 1, 7);
    b.cyl(s * 0.241, 3.048, 0.28, 0.082, 0.011, 0xffab6b, 12, [PI / 2, 0, 0], 1, 7);
    b.flush('warning', light);
  }
  return ({ a, barrier, flash }) => {
    arm.rotation.z = x < 0 ? (1 - barrier) * 1.41 : PI - (1 - barrier) * 1.41;
    lights.forEach((light, i) => (light.visible = flash && Math.floor(a * 2.53) % 2 === i));
  };
}
export function railway(b, scene) {
  tracks(b);
  fence(b, 3.526, 28, 2.61);
  fence(b, -4.451, -3.546, 2.61);
  fence(b, -49, -3.5, -2.588, 0);
  fence(b, 3.546, 44, -2.588, 0);
  for (let i = 0; i < 300; i++) {
    const x = r(3.58, 21.318),
      z = r(1.32, 2.615);
    grass(b, x, z > 2 ? curb : 0.018, z, r, 1.873);
    grass(b, -x, 0.009, -z, r, 1.85);
  }
  for (let j = 0; j < 3; j++) {
    b.box(7.564 + j * 0.853, 0.802, 3.692, 0.779, 1.395, 0.722, 0xb4b6b3);
    b.box(7.564 + j * 0.853, 1.497, 3.692, 0.807, 0.056, 0.771, 0x949593);
    for (let i = 0; i < 5; i++) b.box(7.563 + j * 0.853, 0.448 + 0.043 * i, 4.063, 0.41, 0.016, 0.028, gray);
    b.block(7.564 + j * 0.853, 3.692, 0.779, 0.722);
  }
  b.flush('verge');
  const signals = [crossing(b, scene, -3.134, 2.972, 0), crossing(b, scene, 3.134, 2.972, 0)];
  for (const s of [-1, 1]) {
    b.at(s * 3.284, 0, -2.735, s > 0 ? PI : 0, () => {
      b.cyl(0, 1.769, 0, 0.081, 3.512, black);
      for (let j = 0; j < 7; j++) b.cyl(0, 0.461 + j * 0.433, 0, 0.083, 0.216, yellow);
      for (const t of [-1, 1]) b.box(0, 3.425, t * 0.038, 1.208, 0.123, 0.058, yellow, [0, 0, (t * PI) / 4]);
    });
  }
  b.flush('far signal');
  return (state) => signals.forEach((f) => f(state));
}
