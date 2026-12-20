import { PI, TAU, rng, pick } from './mesh.js';
import { grade, sidewalk, pathX } from './world.js';
import { type, blossom, dot } from './graphics.js';

function asphalt(b) {
  const r = rng(572);
  const manhole = b.art.draw('manhole', 256, 256, (g) => {
    dot(g, 128, 128, 128, '#424452');
    dot(g, 128, 128, 121, '#737483');
    dot(g, 128, 128, 117, '#323644');
    dot(g, 128, 128, 111, '#5a5860');
    g.translate(128, 128);
    for (let j = 0; j < 32; j++) {
      g.rotate(TAU / 32);
      for (let k = 0; k < 4; k++) {
        g.fillStyle = '#86848a';
        g.fillRect(-3, 43 + k * 18, 6, 13);
        g.fillStyle = '#45444d';
        g.fillRect(-5, 43 + k * 18, 3, 14);
      }
    }
    dot(g, 0, 0, 39, '#323544');
    dot(g, 0, 0, 34, '#86858c');
    blossom(g, 0, 0, 26, '#3a3944', '#929293');
  });
  const stop = b.art.draw('stop', 168, 597, (g, w, h) => {
    for (let j = 0; j < 3; j++) type(g, '止まれ'[j], 84, j * 198 + 104, 184, '#fffceb', 155);
    g.globalCompositeOperation = 'destination-out';
    for (let i = 0; i < 3600; i++) g.fillRect(r(0, w), r(0, h), r(0, 3), r(0, 3));
  });
  const thirty = b.art.draw('thirty', 222, 292, (g) => {
    g.scale(1, 2.19);
    type(g, '30', 110, 70, 157, '#efb458', 205);
  });
  const tilt = Math.atan(0.021);
  for (const [x, z] of [
    [2.01, 21.048],
    [-1.18, 11.379],
    [-2.13, 33.716],
    [1.4, 38.614],
  ]) {
    b.plane(x, grade(z) + 0.007, z, 0.853, 0.853, 0xffffff, [-PI / 2 - tilt * (z > 14 ? 1 : 0), 0, 0], manhole);
  }
  b.plane(-1.41, grade(18.224) + 0.009, 18.224, 1.184, 5.676, 0xf7f4e9, [-PI / 2 - tilt, 0, 0], stop);
  b.plane(1.22, grade(35) + 0.011, 35, 1.552, 2.979, 0xf7ebdb, [-PI / 2 + tilt, PI, 0], thirty);
  for (const z of [16.6, 20.23, 23.862, 27.495, 31.127, 34.759]) {
    b.plane(0, grade(z) + 0.009, z, 0.082, 1.774, 0xf1ae51, [-PI / 2 - tilt, 0, 0]);
  }
  for (let j = 0; j < 44; j++) {
    const x = r(-2.85, 2.85),
      z = r(4, 39);
    const c = pick(r, [0x5f6977, 0x606b7d, 0x787d8a]);
    for (let i = 0; i < 6; i++) {
      const a = x + r(-0.2, 0.2),
        l = z + r(-0.2, 0.2);
      b.rod([a, grade(l) + 0.004, l], [x, grade(z) + 0.005, z], 0.006, c, 3);
    }
  }
  for (let z = 4; z < 46; z += 1.5) {
    for (const s of [-1, 1]) {
      const x = pathX(z) + s * 3.047;
      const rz = z < 35 ? 0 : Math.atan(pathX(z + 1) - pathX(z));
      b.at(
        x,
        grade(z) + 0.008,
        z,
        rz,
        () => {
          b.box(0, 0, 0, 0.197, 0.01, 0.014, 0x696972);
          if (r() > 0.74) {
            b.box(0, 0.001, 0, 0.184, 0.012, 0.776, 0x464957);
            for (let i = 0; i < 14; i++) b.box(0, 0.011, i * 0.054 - 0.343, 0.178, 0.012, 0.025, 0x8a8986);
          }
          b.box(s * 0.207, 0.109, 0, 0.146, 0.009, 0.021, 0x8f8b88);
        },
        z > 14 ? -tilt : 0
      );
      if (z < 35)
        for (let i = 0; i < 3; i++) {
          const zz = z + i * 0.5;
          const end = s === -1 && zz < 20 ? 17.75 : 5.8;
          const start = 3.34;
          b.box((end + start) * 0.5 * s, sidewalk(zz) + 0.0006, zz, end - start, 0.002, 0.012, 0xaca49d);
          for (let k = 0; k < (end - start) / 0.738; k++) {
            const xx = s * (start + k * 0.738 + (i % 2) * 0.369);
            b.box(xx, sidewalk(zz + 0.25) + 0.001, zz + 0.25, 0.011, 0.002, 0.486, 0xada7a0, [
              zz >= 14 ? -tilt : 0,
              0,
              0,
            ]);
          }
        }
    }
  }
  b.flush('street details');
}

function van(b, x, z) {
  const d = 0x36404e,
    iv = 0xfaf3da;
  b.at(
    x,
    grade(z),
    z,
    PI,
    () => {
      b.block(0, 0, 1.637, 3.525);
      b.shade(0, 0.05, 0, 2.69, 5.215, 0.76);
      b.box(0, 0.686, 0, 1.512, 0.741, 3.366, iv);
      b.box(0, 1.223, -0.07, 1.446, 0.431, 3.184, d);
      b.box(0, 1.65, -0.121, 1.488, 0.396, 3.152, iv);
      b.box(0, 1.863, -0.141, 1.393, 0.047, 3.067, 0xe5e8da);
      for (const s of [-1, 1]) {
        for (const y of [-1.096, 1.112]) {
          b.cyl(0.697 * s, 0.331, y, 0.304, 0.181, 0x222633, 16, [0, 0, PI / 2]);
          b.cyl(0.791 * s, 0.331, y, 0.183, 0.029, 0x9fabb0, 12, [0, 0, PI / 2]);
          b.cyl(0.811 * s, 0.331, y, 0.058, 0.031, d, 10, [0, 0, PI / 2]);
        }
        b.box(0.733 * s, 1.289, -0.139, 0.031, 0.798, 3.075, iv);
        for (let j = -1; j <= 1; j++) {
          b.box(0.764 * s, 1.322, j * 0.973 - 0.135, 0.017, 0.591, 0.883, 0x465969);
          b.glass(0.782 * s, 1.327, j * 0.973 - 0.135, 0.87, 0.58, [0, PI / 2, 0]);
          b.box(0.779 * s, 0.91, j * 0.973 - 0.426, 0.019, 0.045, 0.139, d);
        }
        b.box(s * 0.677, 0.765, -1.712, 0.111, 0.495, 0.07, 0xb53335);
        b.box(s * 0.627, 0.783, 1.699, 0.201, 0.168, 0.081, 0xffe6c3);
        b.box(s * 0.859, 1.341, 1.225, 0.184, 0.237, 0.146, d);
        b.box(s * 0.779, 1.309, 1.176, 0.161, 0.053, 0.061, d);
      }
      b.box(0, 1.308, 1.522, 1.393, 0.768, 0.085, 0x425766, [-0.281, 0, 0]);
      b.glass(0, 1.329, 1.565, 1.369, 0.673, [-0.281, 0, 0]);
      b.box(0, 1.36, -1.706, 1.344, 0.654, 0.049, 0x425362);
      b.glass(0, 1.36, -1.736, 1.338, 0.642);
      b.box(0, 0.487, -1.732, 1.487, 0.142, 0.121, d);
      b.box(0, 0.467, 1.708, 1.489, 0.171, 0.124, d);
      b.box(0, 0.743, 1.716, 0.854, 0.166, 0.05, d);
      for (const zz of [-1.799, 1.781]) b.ground(0, 0.009, zz, 1.392, 0.716, 0x585962);
      b.at(0, 0, -1.755, PI, () => b.face(0, 0.631, 0, 0.339, 0.171, number(b)));
      b.face(0, 0.511, 1.784, 0.337, 0.173, number(b));
    },
    0.021
  );
}
function number(b) {
  return b.art.draw('van', 152, 73, (g) => {
    g.fillStyle = '#e8bf56';
    g.fillRect(0, 0, 152, 73);
    type(g, '82-16', 76, 42, 46, '#252c36');
  });
}
export function street(b) {
  asphalt(b);
  van(b, -1.86, 42);
  b.flush('delivery van');
}
