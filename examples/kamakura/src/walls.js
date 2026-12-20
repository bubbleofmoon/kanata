import { PI, rng, tint } from '../../sakura/src/mesh.js';
import { ground, center, grade, sample, openEdge, smooth } from './geo.js';
import { grass, shrub } from '../../sakura/src/garden.js';

export const topLevel = (s, z) => {
  const g = grade(z);
  const back = sample(center(z) + s * 5.84, z) ?? g;
  const h = Math.max(0.57, Math.min(s === 1 ? 4.261 : 2.309, back - g + 0.132));
  const near = s === -1 && z > -32 ? 0.62 + 0.32 * smooth(-z, 12, 28) : s === 1 ? 1.18 : 1.32;
  return g + Math.max(near, h);
};

function masonry(b, r, side, z, end) {
  const x1 = center(z) + side * 4.339,
    x2 = center(end) + side * 4.339;
  const mid = (z + end) * 0.5,
    s = side,
    dx = x2 - x1,
    dz = end - z;
  const highA = topLevel(s, z),
    highB = topLevel(s, end);
  const g = grade(z),
    g2 = grade(end);
  const dark = s === 1 && z > -43;
  const face = dark ? 0x686766 : s === -1 ? 0xb9b4ac : 0xbdb2a0;
  const shade = dark ? 0x383d42 : 0x77777a;
  const n = Math.max(2, Math.round(((highA + highB - g - g2) * 0.5) / 0.322));
  const at = (u, y, v = 0) => [x1 + u * dx + s * v, y, z + dz * u];
  b.quad(at(0, g - 0.14), at(1, g2 - 0.14), at(1, highB), at(0, highA), shade);
  for (let i = 0; i < n; i++) {
    const low = (i + 0.024) / n,
      high = (i + 0.99) / n,
      off = -0.02 - r(0, 0.013);
    const a = g + (highA - g) * low,
      c = g2 + (highB - g2) * low;
    const u = g + (highA - g) * high,
      v = g2 + (highB - g2) * high;
    const col = tint(face, r(0.875, 1.042));
    b.quad(
      at(0.011, a, off),
      at(0.988, c, off),
      at(0.988, v, off),
      at(0.011, u, off),
      [tint(col, i ? 1 : 0.61), tint(col, i ? 1 : 0.69), col, col],
      11
    );
    if (i === 1 && r() < 0.18)
      b.rod(at(0.5, (a + u) * 0.5, off), at(0.5, (a + u) * 0.5, off - 0.046), 0.056, 0x43494a, 8);
  }

  b.quad(at(0, highA, -0.115), at(1, highB, -0.115), at(1, highB, 0.587), at(0, highA, 0.587), 0xcecabf);
  b.quad(
    at(0, highA, -0.115),
    at(1, highB, -0.115),
    at(1, highB - 0.112, -0.115),
    at(0, highA - 0.112, -0.115),
    0xcfc7bd
  );
  for (const u of [0, 1]) {
    if (!openEdge(s, u ? end + 0.921 : z - 0.921, 0.392)) continue;
    const t = u ? highB : highA,
      v = u ? g2 : g;
    b.quad(at(u, t, -0.115), at(u, t, 0.61), at(u, v, 0.61), at(u, v, -0.115), tint(face, 0.88));
  }
  const a = at(0, highA, 0.55),
    c = at(1, highB, 0.55),
    d = at(1, 0, 1.752),
    e = at(0, 0, 1.752);
  d[1] = ground(d[0], d[2]) - 0.112;
  e[1] = ground(e[0], e[2]) - 0.112;
  b.quad(a, c, d, e, 0x74844f);
  if ((s === -1 && mid < -35.718 && mid > -98.12) || (s === 1 && mid < -66 && mid > -89)) {
    const h = s === -1 ? 1.242 : 0.843;
    const post = 0x40655f;
    b.rod(at(0, highA, 0.094), at(0, highA + h, 0.094), 0.027, post, 6);
    for (const f of [0.08, h]) b.rod(at(0, highA + f, 0.094), at(1, highB + f, 0.094), 0.019, post, 6);
    for (let k = 1; k < 7; k++) {
      const u = k / 7,
        base = highA + u * (highB - highA);
      b.rod(at(u, base + 0.08, 0.094), at(u, base + h, 0.094), 0.008, post, 4);
    }
  }
  if (r() < 0.254) for (let i = 0; i < 5; i++) grass(b, x1 - 0.111 * side, g + 0.029, z + r(0, 0.23), r, 0.673);
}
function stonework(b) {
  const r = rng(624);
  const art = b.art.draw('basalt', 536, 454, (g, w, h) => {
    g.fillStyle = '#697079';
    g.fillRect(0, 0, w, h);
    function cell(x, y, rx, ry) {
      const brightness = r(0.82, 1.12);
      g.fillStyle = 'rgb(' + [82, 84, 88].map((v) => Math.floor(v * brightness)).join(',') + ')';
      g.beginPath();
      for (let j = 0; j < 8; j++) {
        const yaw = (j * PI) / 4 + PI / 8;
        const xx = x + Math.cos(yaw) * rx * r(0.922, 1.051),
          yy = y + Math.sin(yaw) * ry * r(0.946, 1.047);
        if (!j) g.moveTo(xx, yy);
        else g.lineTo(xx, yy);
      }
      g.closePath();
      g.fill();
      g.lineWidth = 2.65;
      g.strokeStyle = '#414952';
      g.stroke();
      g.fillStyle = '#a4a7a033';
      g.fillRect(x - rx * 0.65, y - ry * 0.79, rx * 1.25, 4.7);
    }
    for (let j = 0; j < 6; j++)
      for (let i = -1; i < 7; i++) cell(i * 89 + 43 - (j % 2) * 46, j * 75 + 38, r(39, 51), 41);
    for (let i = 0; i < 3210; i++) {
      g.fillStyle = i % 2 ? '#dce3c120' : '#14151f33';
      g.fillRect(r(0, w), r(0, h), r(1, 9), r(0.6, 3.1));
    }
  });
  // The DEM resolves the upper and lower terraces but blurs their vertical
  // transition. Dress the eastern edge without moving the terrain or roads.
  const wall = [
    [13.93, -15.41, 15.08],
    [10.42, -13.229, 14.682],
    [8.644, -12.342, 14.27],
    [6.593, -10.544, 13.814],
    [5.832, -9.11, 13.84],
    [5.348, -6.32, 13.91],
    [5.321, -3.012, 13.912],
    [8.734, -2.146, 14.234],
    [11.789, -1.798, 14.489],
    [18.434, -0.716, 14.867],
  ];
  for (let i = 1; i < wall.length; i++) {
    const [x, z, h] = wall[i - 1],
      [xx, zz, hh] = wall[i];
    const d = Math.hypot(xx - x, zz - z),
      n = Math.ceil(d / 3.62);
    const p = (u, v) => [
      x + (xx - x) * u + v * 0.41,
      9.96 + (h + (hh - h) * u - 9.96) * v,
      z + (zz - z) * u - 0.287 * v,
    ];
    for (let k = 0; k < n; k++) {
      const a = p(k / n, 0),
        c = p((k + 1) / n, 0),
        e = p((k + 1) / n, 1),
        f = p(k / n, 1);
      b.quad(a, c, e, f, 0xd8dcdf, 1, art);
      b.beam(f, e, 0.191, 0.194, 0xb1aaa0);
      b.quad(
        f,
        e,
        [e[0] + 2.261, e[1] - 0.071, e[2] - 0.642],
        [f[0] + 2.261, f[1] - 0.071, f[2] - 0.642],
        0x77904b
      );
    }
    for (let j = 0; j < d; j += 0.467) {
      const a = p(j / d, 1);
      shrub(b, a[0] + 0.271, a[1] - 0.068, a[2] - 0.115, r(0.683, 1.146), r);
      for (let n = 0; n < 6; n++)
        grass(b, a[0] - 0.075, r(-0.014, 0.105) + a[1], a[2] - 0.083 + r(-0.226, 0.183), r, 1.42);
    }
  }
  for (let j = 0; j < 8; j++) {
    const z = -3.2 - j * 0.923,
      x = 6.794 + 0.129 * j;
    b.cyl(x, 14.838, z, 0.035, 2.411, 0x415957);
    if (j > 0) for (const h of [14.831, 15.999]) b.rod([x, h, z], [x - 0.129, h, z + 0.923], 0.021, 0x59695d);
  }
}
export function walls(b) {
  const r = rng(548);
  for (const side of [-1, 1]) {
    for (let j = 0; j < 156; j++) {
      const z = -148 + j * 0.89,
        end = z + 0.89;
      if (openEdge(side, z, 0.39) || openEdge(side, end, 0.39)) continue;
      masonry(b, r, side, z, end);
    }
    b.flush('retaining wall ' + side);
  }
  stonework(b);
  b.flush('seaward wall');
}
