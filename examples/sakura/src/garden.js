import { V, TAU, sin, cos, rng, tint, pick } from './mesh.js';
import { blossom, dot } from './graphics.js';
import { trees, sidewalk } from './world.js';

function flowers(b, id, green = false) {
  return b.art.draw('crown' + id + green, 256, 256, (g) => {
    const r = rng(1304 + id * 59),
      pinks = ['#e78fae', '#f4aaca', '#f9b6cc', '#ffcadd', '#ffe0e6', '#fff1ee'];
    const greens = ['#316251', '#569054', '#74a951', '#99c357', '#b9d660', '#edea86'];
    const pal = green ? greens : pinks;
    const bunches = [];
    for (let i = 0; i < 27; i++) {
      const a = r(0, TAU),
        d = Math.sqrt(r()) * 88;
      bunches.push([128 + cos(a) * d, 128 + sin(a) * d * 0.82, r(0.68, 1.33)]);
    }
    bunches.sort((a, b) => b[1] - a[1]);
    for (const [x, y, s] of bunches) {
      const level = Math.floor((210 - y) / 84 + r(0, 1.3));
      for (let k = 0; k < 53; k++) {
        const a = r(0, TAU),
          d = Math.sqrt(r()) * r(13, 35) * s;
        const px = x + d * cos(a),
          py = y + d * sin(a);
        const index = Math.min(5, Math.max(0, Math.floor(level + r(-0.6, 1.9) + (y - py) / 18)));
        const color = pal[index],
          sz = r(3, 10) * s;
        if (green) {
          g.beginPath();
          g.fillStyle = color;
          g.ellipse(px, py, sz * 1.5, sz * 0.63, a, 0, TAU);
          g.fill();
        } else if (k > 40) blossom(g, px, py, sz * 0.78, color, k % 3 ? '#ed8da7' : '#fff2cd');
        else dot(g, px, py, sz, color);
      }
    }
    for (let j = 0; j < 170; j++) {
      const a = r(0, TAU),
        d = r(54, 122);
      dot(g, 128 + d * cos(a), 128 + d * sin(a) * 0.87, r(0.9, 3.4), pick(r, pal));
    }
  });
}

// A continuous tapered trunk with a ridged cross section and alternating
// light/dark faces. The same routine handles the finer branch junctions.
function wood(b, pts, radii, r, sides = 8) {
  const rings = [];
  const bark = [0x65414a, 0x714747, 0x81544e, 0x5b3c43, 0x704647, 0x60414a];
  let u = V(1, 0, 0);
  for (let i = 0; i < pts.length; i++) {
    const n = V()
      .subVectors(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(0, i - 1)])
      .normalize();
    const v = V().crossVectors(n, u).normalize();
    u = V().crossVectors(v, n);
    const row = [];
    for (let j = 0; j < sides; j++) {
      const a = (TAU * j) / sides + i * 0.059;
      const radius = radii[i] * (j % 2 ? 0.935 : 1.06) * r(0.96, 1.05);
      row.push(
        pts[i]
          .clone()
          .addScaledVector(u, radius * cos(a))
          .addScaledVector(v, radius * sin(a))
          .toArray()
      );
    }
    rings.push(row);
  }
  for (let j = 0; j < sides; j++) {
    const k = (j + 1) % sides,
      c = pick(r, bark);
    for (let i = 1; i < rings.length; i++) {
      const a = rings[i - 1],
        d = rings[i];
      b.quad(a[j], a[k], d[k], d[j], tint(c, r(0.91, 1.08)), 4);
    }
  }
}

function canopy(b, r, p, radius, depth, green = false) {
  const variation = green
    ? tint(0xf0ffde, r(0.83, 1.12))
    : tint(p.y > 5.4 ? 0xfffafa : 0xffe6f7, r(0.92, 1.08));
  const turn = r(0, TAU),
    cards = depth === 0 ? 5 : 3;
  b.wiggle = green ? 0.012 : 0.033;
  for (let j = 0; j < cards; j++) {
    const a = turn + j * 2.39996;
    const tex = flowers(b, Math.floor(r(0, green ? 3 : 6)), green);
    const tilt = j === 0 ? -1.4 : j === 1 ? 0.28 : r(-1.1, 1.05);
    b.plane(
      p.x + cos(a) * radius * 0.115,
      p.y + sin(a) * radius * 0.17,
      p.z + sin(a) * radius * 0.115,
      radius * r(1.96, 2.48),
      radius * r(1.55, 2.22),
      variation,
      [tilt, a, r(-0.62, 0.62)],
      tex,
      green ? 8 : 2
    );
  }
  b.wiggle = 0;
}

function cherry(b, x, z, scale, seed, far = false) {
  const r = rng(seed),
    h = z >= 2 ? sidewalk(z) : 0;
  b.at(x, h, z, r(-0.08, 0.08), () => {
    const bend = r(-0.28, 0.28) * scale;
    const trunk = [
      V(0, -0.14, 0),
      V(0.012, 0.18, 0),
      V(bend, 0.96, 0.07),
      V(0.65 * bend, 1.49, 0.13),
      V(-0.51 * bend, 2.1, 0.04),
    ].map((p) => p.multiplyScalar(scale));
    wood(
      b,
      trunk,
      [0.435, 0.305, 0.246, 0.25, 0.191].map((a) => a * scale),
      r,
      far ? 7 : 15
    );
    if (!far) {
      for (let j = 0; j < 9; j++) {
        const a = j * 2.38;
        wood(
          b,
          [
            V(0.11 * cos(a), 0.46, 0.11 * sin(a)),
            V(0.36 * cos(a), 0.105, 0.36 * sin(a)),
            V(0.77 * cos(a), -0.02, 0.77 * sin(a)),
          ].map((p) => p.multiplyScalar(scale)),
          [0.164, 0.108, 0.022],
          r,
          6
        );
      }
      for (let j = 0; j < 6; j++) {
        const a = r(0, TAU),
          y = r(0.5, 1.6);
        b.rod(
          [bend * 0.67, y, 0],
          [bend * 0.67 + cos(a) * 0.342, y + 0.11, sin(a) * 0.342],
          0.079,
          0x634147,
          7,
          0.68
        );
      }
    }
    const start = r(0, TAU);
    for (let i = 0; i < 9; i++) {
      const a = i * 2.39996 + start,
        dir = V(cos(a), 0, sin(a)),
        perp = V(-sin(a), 0, cos(a));
      const t = trunk[i % 2 ? 3 : 4],
        rise = r(3.96, 4.85) + (i % 3 === 0 ? 1.25 : 0.05);
      const reach = scale * (i % 3 === 0 ? r(0.95, 1.96) : r(2.12, 2.97));
      const v1 = t.clone().addScaledVector(dir, scale * r(0.46, 0.87));
      v1.y += r(0.54, 1.03) * scale;
      const v2 = t
        .clone()
        .addScaledVector(dir, reach * 0.67)
        .addScaledVector(perp, r(-0.36, 0.36));
      v2.y = rise * scale - r(0.28, 0.76);
      const tip = t.clone().addScaledVector(dir, reach);
      tip.y = rise * scale;
      wood(b, [t, v1, v2, tip], [r(0.089, 0.155) * scale, 0.096 * scale, 0.063 * scale, 0.036], r, far ? 5 : 8);
      const n = far ? 3 : 6;
      for (let j = 0; j < n; j++) {
        const node = j < 2 ? v2 : tip;
        const angle = a + r(-1.42, 1.42);
        const limb = node
          .clone()
          .add(V(cos(angle) * r(0.24, 0.9), r(-0.18, 1.13), sin(angle) * r(0.24, 0.9)).multiplyScalar(scale));
        const end = limb
          .clone()
          .add(V(cos(angle + 0.4) * r(0.25, 0.75), r(0.05, 0.62), sin(angle + 0.4) * r(0.25, 0.75)));
        b.rod(node.toArray(), limb.toArray(), r(0.026, 0.061) * scale, 0x654147, 5, 0.57);
        b.rod(limb.toArray(), end.toArray(), 0.023 * scale, 0x6f4546, 5, 0.39);
        const size = r(0.5, 0.948) * scale * (far ? 1.4 : 1);
        canopy(b, r, end, size, far ? 1 : 0);
        if (!far) {
          const leaf = limb.clone().addScaledVector(perp, r(-0.74, 0.74));
          leaf.y += r(-0.45, 0.64);
          leaf.x += r(-0.23, 0.23);
          b.rod(limb.toArray(), leaf.toArray(), 0.02, 0x704652, 4, 0.35);
          canopy(b, r, leaf, size * 0.77, 1);
          const spur = node.clone().lerp(limb, 0.45).addScaledVector(perp, r(-0.42, 0.42));
          spur.y -= r(0.06, 0.55);
          b.rod(node.toArray(), spur.toArray(), 0.019, 0x6c444a, 4, 0.5);
          canopy(b, r, spur, size * 0.41, 1);
        }
      }
      canopy(b, r, tip, 0.86 * scale, 1);
    }
    b.shade(0, 0.017, 0, 2.64, 2.23, 0.68);
  });
  if (!far) {
    b.circle(x, z, 0.49 * scale);
    if (x !== -12.86) {
      b.at(x, h + 0.016, z, 0, () => {
        b.ground(0, 0, 0, 1.29, 1.29, 0x795949);
        for (const s of [-1, 1]) {
          b.box(0.68 * s, 0.042, 0, 0.086, 0.108, 1.44, 0xaca198);
          b.box(0, 0.042, 0.68 * s, 1.29, 0.108, 0.086, 0xb7ada4);
        }
        for (let j = 0; j < 50; j++) grass(b, r(0.42, 0.62) * (r() < 0.5 ? 1 : -1), 0.018, r(-0.63, 0.63), r);
      });
    }
  }
}
export function grass(b, x, y, z, r, scale = 1) {
  for (let i = 0; i < 4; i++) {
    const xx = x + r(-0.06, 0.06),
      zz = z + r(-0.04, 0.04),
      w = r(0.007, 0.024) * scale;
    b.tri(
      [xx - w, y, zz - w],
      [xx + w, y, zz + w],
      [xx + r(-0.076, 0.076), y + r(0.045, 0.216) * scale, zz + r(-0.06, 0.06)],
      pick(r, [0x80994f, 0x657e3b, 0xb2bb65, 0x718d4d])
    );
  }
}
export function shrub(b, x, y, z, size, r) {
  for (let i = 0; i < 6; i++)
    canopy(
      b,
      r,
      V(x + r(-0.25, 0.25) * size, y + r(0.15, 0.58) * size, z + r(-0.25, 0.25) * size),
      r(0.43, 0.76) * size,
      1,
      true
    );
  b.shade(x, y + 0.02, z, size * 1.8, size * 1.84, 0.45);
}
export function grow(b) {
  for (const [i, [x, z, s]] of trees.entries()) {
    cherry(b, x, z, s, 41309 + i * 21539, i > 7);
    b.flush('cherry' + i);
  }
  for (const [i, [x, z, s]] of [
    [-29, 8, 0.97],
    [-12, -8, 0.99],
    [9, -8, 1.21],
    [19, -7, 1],
    [4, -16, 1],
    [-4, -20, 0.8],
    [-4.2, 45, 0.98],
    [6.1, 46, 1.1],
    [7, 55, 0.84],
    [-2.4, 55, 1.23],
  ].entries()) {
    cherry(b, x, z, s, 9251 + i * 3469, true);
  }
  b.flush('orchard');
}
