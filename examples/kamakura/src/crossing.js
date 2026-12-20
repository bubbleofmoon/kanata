import * as T from 'three';
import { PI, rng, pick } from '../../sakura/src/mesh.js';
import { label, type } from '../../sakura/src/graphics.js';
import { railZ, rail, railAngle, center, grade, ground, trackBed as H } from './geo.js';
import { between } from './land.js';

const black = 0x252a33,
  yellow = 0xf4a521,
  iron = 0x454b51,
  silver = 0x858888;
const r = rng(97392);
export const railGauge = 1.07;
function track(b) {
  const gravel = b.art.draw('gravel', 384, 384, (g, w, h) => {
    g.fillStyle = '#69696a';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 8572; i++) {
      g.save();
      g.translate(r(0, w), r(0, h));
      g.rotate(r(0, 6.28));
      g.fillStyle = pick(r, ['#534e4c', '#aaa097', '#626264', '#8a8382', '#776f68', '#625d59', '#595761']);
      const s = r(4, 14);
      g.fillRect(-0.5 * s, -0.26 * s, s, s * 0.627);
      g.restore();
    }
  });
  const path = between(rail, 0.682);
  for (let j = 1; j < path.length; j++) {
    const [x, z] = path[j - 1],
      [u, v] = path[j];
    if (Math.abs(x) > 165) continue;
    const turn = railAngle(x);
    if (Math.abs(x) > 3.9)
      b.at(x, H, z, turn, () => {
        b.box(0, 0.051, 0, 0.217, 0.095, 2.119, 0x725e4e);
        if (Math.abs(x) < 19)
          for (const s of [-1, 1]) b.box(0, 0.114, railGauge * 0.5 * s, 0.146, 0.056, 0.246, iron);
      });
    for (const s of [-1, 1]) {
      const a = [x, H + 0.14, z + s * railGauge * 0.5],
        d = [u, H + 0.14, v + s * railGauge * 0.5];
      b.rod(a, d, 0.049, 0x795241, 6);
      b.quad(
        [x, H + 0.177, a[2] - 0.04],
        [u, H + 0.177, d[2] - 0.04],
        [u, H + 0.177, d[2] + 0.04],
        [x, H + 0.177, a[2] + 0.04],
        0xbfc3c7
      );
    }
  }
  for (let x = -160; x < 160; x += 2) {
    const p = (a, s) => [a, H + 0.021, railZ(a) + s];
    b.quad(p(x, -1.791), p(x + 2, -1.791), p(x + 2, 1.791), p(x, 1.791), 0xe9e2d8, 1, gravel);
  }
  b.at(0, H, 0, railAngle(0), () => {
    for (const s of [-1, 1]) {
      b.box(0, 0.117, s * 1.441, 7.537, 0.102, 1.586, 0x77736e);
      b.box(0, 0.176, s * 1.838, 7.141, 0.017, 0.231, 0xe89239);
      b.box(0, 0.096, s * 2.449, 7.537, 0.072, 0.437, 0x747276, [s * 0.151, 0, 0]);
      b.box(s * 3.438, 0.183, 0, 0.119, 0.016, 4.083, 0xfff3d8);
    }
    b.box(0, 0.121, 0, 7.522, 0.092, 0.878, 0x726e6a);
    for (let i = -4; i < 5; i++) b.box(0.851 * i, 0.171, 0, 0.022, 0.01, 3.875, 0x383b3b);
  });
  const spans = [-128, -104, -81, -62, -44, -26, -9.07, 11.06, 31, 51, 70, 93, 112, 133, 153];
  for (let j = 0; j < spans.length; j++) {
    const x = spans[j],
      z = railZ(x),
      s = j % 3 === 1 ? 1 : -1;
    b.at(x, H, z, railAngle(x), () => {
      b.cyl(0, 3.848, s * 2.693, 0.129, 7.786, s > 0 ? 0x777779 : 0x817975, 8, null, 0.718);
      b.rod([0, 6.309, s * 2.738], [0, 6.309, -s * 0.846], 0.067, iron);
      b.rod([0, 7.302, s * 2.644], [0, 6.309, -s * 0.267], 0.026, iron);
      b.rod([0, 5.087, s * 2.619], [0, 6.309, s * 0.831], 0.041, iron);
      b.pipe(
        [
          [0, 6.173, s * 1.438],
          [0, 5.111, s * 0.447],
          [0, 5.04, -s * 0.187],
        ],
        0.024,
        iron
      );
      for (let k = 0; k < 5; k++) b.cyl(0, 6.276 - 0.068 * k, 0, 0.089, 0.035, 0xb3b5b2, 8);
      b.rod([0, 6.309, 0], [0, 5.926, 0], 0.027, silver);
      b.box(0, 2.211, s * 2.802, 0.198, 0.248, 0.052, 0xddd3b8);
    });
    if (j === 0) continue;
    const a = spans[j - 1],
      v = railZ(a);
    b.wire([a, H + 5.966, v], [x, H + 5.966, z], 0.51, 0.014, black);
    let prev;
    for (let k = 0; k <= 8; k++) {
      const t = k / 8,
        xx = a + t * (x - a),
        zz = railZ(xx),
        yy = H + 5.966 - 2.04 * t * (1 - t);
      const next = [xx, H + 5, zz];
      if (k !== 8 && k % 2 === 0) b.rod(next, [xx, yy, zz], 0.009, black, 4);
      if (prev) b.rod(prev, next, 0.015, black, 5);
      prev = next;
    }
  }
  b.flush('railway 1080901865');
}

function gate(b, scene, x, near) {
  const z = railZ(x) + (near ? -2.807 : 2.864),
    base = ground(x, z) + 0.047;
  const dir = Math.sign(x);
  const moving = new T.Group();
  scene.add(moving);
  moving.userData.dynamic = true;
  moving.position.set(x, base, z);
  const face = near ? PI : 0;
  b.at(x, base, z, face, () => {
    b.cyl(0, 0.184, 0, 0.319, 0.371, 0x878682, 8);
    b.box(0, 0.711, 0, 0.494, 0.951, 0.414, 0xc18624);
    b.cyl(0, 1.985, 0, 0.072, 3.786, black, 10);
    for (let j = 0; j < 7; j++) b.cyl(0, 0.572 + j * 0.447, 0, 0.074, 0.226, yellow, 10);
    b.box(0, 1.014, 0.223, 0.489, 0.073, 0.034, black);
    for (const s of [-1, 1]) {
      b.box(0, 3.59, 0.096 * s, 1.735, 0.193, 0.071, black, [0, 0, s * 0.672]);
      for (let j = -2; j <= 2; j += 2)
        b.box(j * 0.191, 3.59 + s * j * 0.151, 0.096 * s, 0.254, 0.194, 0.083, yellow, [0, 0, s * 0.672]);
    }
    b.cyl(0, 3.612, 0, 0.121, 0.241, 0x70716d, 7);
    b.box(0, 2.636, 0.012, 0.275, 0.923, 0.113, black);
    for (let j = 0; j < 2; j++) {
      const y = 2.369 + j * 0.496;
      b.cyl(0, y, 0.15, 0.224, 0.213, black, 20, [PI / 2, 0, 0]);
      b.cyl(0, y, 0.274, 0.163, 0.049, 0x672b24, 16, [PI / 2, 0, 0]);
      b.box(0, y + 0.222, 0.214, 0.331, 0.037, 0.33, black, [0.11, 0, 0]);
    }
    label(b, 0, 0.708, 0.216, 0.376, 0.279, '踏 切', '#231b17', '#f9b827');
    b.shade(0, 0.014, 0, 1.155, 0.88, 0.584);
  });
  b.flush('crossbuck');
  const bulbs = [];
  for (let j = 0; j < 2; j++) {
    const lamp = new T.Group();
    moving.add(lamp);
    bulbs.push(lamp);
    b.cyl(0, 2.369 + j * 0.496, near ? -0.302 : 0.302, 0.155, 0.014, 0xff3624, 16, [PI / 2, 0, 0], 1, 7);
    b.cyl(0, 2.369 + j * 0.496, near ? -0.313 : 0.313, 0.1, 0.012, 0xff9663, 14, [PI / 2, 0, 0], 1, 7);
    b.flush('crossing light', lamp);
  }
  const arm = new T.Group();
  arm.position.set(-dir * 0.21, 1.113, near ? 0.281 : -0.281);
  moving.add(arm);
  for (let j = 0; j < 12; j++)
    b.box(-dir * (j + 0.5) * 0.299, 0, 0, 0.301, 0.081, 0.072, j % 2 ? black : yellow);
  for (const k of [1, 2, 3]) b.box(-dir * k * 0.934, -0.128, 0, 0.116, 0.236, 0.017, 0xf39533);
  b.flush('barrier', arm);
  return (state) => {
    arm.rotation.z = -dir * (1 - state.gate) * 1.517;
    bulbs.forEach((l, j) => (l.visible = state.flash && Math.floor(state.phase * 2.28) % 2 === j));
  };
}

function equipment(b) {
  b.at(-4.763, ground(-4.763, -5.86), -5.86, PI + 0.212, () => {
    for (let k = 0; k < 2; k++) {
      const x = 0.81 * k;
      b.box(x, 0.752, 0, 0.721, 1.498, 0.467, 0xb7bab4);
      b.box(x, 1.504, 0, 0.785, 0.063, 0.519, 0x828583);
      for (let i = 0; i < 5; i++) b.box(x, 0.27 + i * 0.047, 0.24, 0.386, 0.021, 0.018, 0x5f6261);
      label(b, x, 1.152, 0.237, 0.326, 0.169, '高 圧', '#f3e9d1', '#b14c31');
    }
  });
  for (const side of [-1, 1]) {
    for (let j = 0; j < 26; j++) {
      const x = side * (4.184 + j * 1.93),
        z = railZ(x) - 2.014,
        xx = x + side * 1.93;
      b.cyl(x, H + 0.463, z, 0.048, 0.96, 0x697769, 8);
      for (const h of [0.284, 0.83]) b.rod([x, H + h, z], [xx, H + h, railZ(xx) - 2.014], 0.031, 0x94a397);
    }
  }
  for (let i = 0; i < 6; i++) {
    b.box(center(-4.2) - 2.858 + i * 1.094, grade(-4.2) + 0.033, -4.2, 0.68, 0.031, 0.144, 0xfff7dc);
  }
  b.box(center(-4.971) + 1.61, grade(-4.971) + 0.034, -4.971, 2.86, 0.025, 0.175, 0xfff9e7);
  b.at(-3.524, grade(-5.51), -5.51, PI - 0.08, () => {
    b.cyl(0, 0.701, 0, 0.04, 1.442, iron);
    b.box(0, 1.204, 0, 0.473, 0.731, 0.073, 0xd7d7cb);
    const warning = b.art.draw('warning', 189, 286, (g, w, h) => {
      g.fillStyle = '#fffaf0';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#d6503d';
      g.fillRect(0, 0, w, 51);
      type(g, '踏切注意', 94, 27, 35, '#fffcf3');
      type(g, '！', 95, 129, 102, '#cf4740');
      type(g, '線路内立入禁止', 94, 202, 24, '#273332');
      type(g, 'KEEP OUT', 94, 243, 26, '#db4536');
    });
    b.face(0, 1.202, 0.039, 0.45, 0.691, warning);
  });
  b.flush('wayside');
}
export function railway(b, scene) {
  track(b);
  equipment(b);
  const a = gate(b, scene, 3.744, true),
    c = gate(b, scene, -3.747, true);
  return (s) => {
    a(s);
    c(s);
  };
}
