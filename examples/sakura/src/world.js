export const grade = (z) => Math.max(0, z - 14) * 0.021;
export const curb = 0.105;
export const deck = 0.84;
export const pathX = (z) => Math.min(1, Math.max(0, (z - 35) / 15)) ** 2 * 2.2;
export function sidewalk(z) {
  return curb + grade(z);
}
export const stepHeight = (z) => curb + Math.max(0, Math.min(7, Math.ceil((12.3 - z) / 0.33))) * 0.105;
export function foot(x, z) {
  if (z <= 10 && x < -4.5) return deck;
  if (z <= 12.3 && x > -10.6 && x < -6.4) return stepHeight(z);
  if (Math.abs(x) >= 5.17 && Math.abs(z - (x > 0 ? 24 : 25)) < 4) {
    const s = clamp((Math.abs(x) - 5.17) / 0.46, 0, 1);
    return (1 - s) * sidewalk(z) + s * (sidewalk(x > 0 ? 24 : 25) + 0.097);
  }
  const d = Math.abs(x - pathX(z));
  return grade(z) + curb * Math.min(1, Math.max(0, (d - 2.86) / 0.31));
}
const clamp = (x, l, h) => Math.max(l, Math.min(h, x));
function legal(x, z, r) {
  const any = (a, b, c, d) => x >= a + r && x <= b - r && z >= c + r && z <= d - r;
  return (
    any(-5.79 + pathX(z), 5.79 + pathX(z), 10, 46) ||
    any(-18.4, -3, 10, 20.45) ||
    any(-10.57, -6.43, 5, 12.86) ||
    any(-37.8, -4.55, 1.86, 6.53) ||
    any(-4.2, 10.16, 3.41, 12.59) ||
    any(5.04, 10.65, 20.55, 27.45) ||
    any(-10.65, -5.04, 21.55, 28.45)
  );
}
export function move(pos, dx, dz, blocks) {
  const radius = 0.236;
  const steps = Math.max(1, Math.ceil(Math.hypot(dx, dz) / 0.12));
  for (let i = 0; i < steps; i++) {
    let x = pos.x + dx / steps,
      z = pos.z + dz / steps;
    if (!legal(x, z, radius)) {
      if (legal(x, pos.z, radius)) z = pos.z;
      else if (legal(pos.x, z, radius)) x = pos.x;
      else continue;
    }
    for (const o of blocks) {
      const sx = x - o.x,
        sz = z - o.z;
      if (o.r) {
        const dist = Math.hypot(sx, sz);
        if (dist > 0 && dist < o.r + radius) {
          x += sx * ((o.r + radius) / dist - 1);
          z += sz * ((o.r + radius) / dist - 1);
        }
      } else {
        const u = sx * o.c - sz * o.s,
          v = sx * o.s + sz * o.c;
        const du = u - clamp(u, -o.w, o.w),
          dv = v - clamp(v, -o.d, o.d);
        const dist = Math.hypot(du, dv);
        if (dist > 0 && dist < radius) {
          const k = radius / dist - 1;
          x += (du * o.c + dv * o.s) * k;
          z += (dv * o.c - du * o.s) * k;
        }
      }
    }
    if (legal(x, z, radius)) {
      pos.x = x;
      pos.z = z;
    }
  }
}

export function road(b) {
  b.ground(0, -0.15, 10, 212, 190, 0x97ae7c);
  b.ground(0, -0.022, -21, 135, 50, 0xb4b2a4);
  for (let z = 2; z < 68; z++) {
    const a = pathX(z),
      c = pathX(z + 1),
      h = grade(z),
      hh = grade(z + 1);
    const strip = (x1, x2, y, col, mode = 0) => {
      b.quad(
        [a + x1, h + y, z],
        [c + x1, hh + y, z + 1],
        [c + x2, hh + y, z + 1],
        [a + x2, h + y, z],
        col,
        mode
      );
    };
    strip(-29, 29, 0, 0x697082, 3);
    for (const s of [-1, 1]) {
      strip(2.85 * s, 2.935 * s, 0.004, 0xf3eddb);
      strip(3.02 * s, 3.35 * s, 0.002, 0xb3b3b3, 5);
      strip(3.16 * s, 27 * s, curb, 0xccc4bb, 5);
      b.quad(
        [a + 3.16 * s, h, z],
        [c + 3.16 * s, hh, z + 1],
        [c + 3.16 * s, hh + curb, z + 1],
        [a + 3.16 * s, h + curb, z],
        0x928883
      );
      b.quad(
        [a + 3.16 * s, h + curb + 0.003, z],
        [c + 3.16 * s, hh + curb + 0.003, z + 1],
        [c + 3.32 * s, hh + curb + 0.003, z + 1],
        [a + 3.32 * s, h + curb + 0.003, z],
        z % 3 === 0 ? 0xdbd6cd : 0xe0dcd0
      );
    }
  }
  for (let i = -4; i <= 4; i++) b.ground(i * 0.675, 0.011, 13, 0.37, 1.74, 0xf4f1e9);
  b.ground(0, 0.009, 4.16, 5.8, 0.275, 0xefeadd);
  b.ground(-1.45, grade(14.7) + 0.008, 14.7, 2.78, 0.28, 0xefeadd);
  b.ground(0, -0.003, -22, 6, 48, 0x697080, null, 0, 3);
  b.ground(-22, deck, 0.5 + 3.62, 35, 4.98, 0xdbd4c7, null, 0, 5);
  b.box(-22, 0.387, 4.08, 35, 0.89, 4.94, 0x7b7675);
  for (let i = 0; i < 7; i++)
    b.box(-8.5, curb + 0.105 * (i + 0.5), 12.3 - (i + 0.5) * 0.33, 4.2, 0.105, 0.33, 0xe3ddd0);
  b.box(-8.5, 0.42, 8.22, 4.2, 0.84, 3.56, 0xd0c8bd);
  b.flush('ground');
}

export const shops = [
  { x: 5.88, z: 24, w: 7.8, kind: 'flowers' },
  { x: -5.88, z: 25, w: 8, kind: 'sweets' },
  { x: 5.88, z: 16.54, w: 7, kind: 'mart' },
  { x: 5.88, z: 31.7, w: 7.5, kind: 'coffee' },
  { x: -5.88, z: 32.4, w: 6.7, kind: 'books' },
];

export const trees = [
  [-3.64, 6.46, 0.89],
  [4.03, 19.32, 0.92],
  [-4.04, 29.84, 1.07],
  [4.04, 29.12, 1.03],
  [-12.86, 15.72, 1.24],
  [4.92, 8.06, 1.08],
  [-4.05, 37.5, 0.96],
  [4.72, 39.4, 1.05],
  [-4.83, -6, 1.09],
  [4.7, -6, 0.92],
  [-18.45, 8.8, 0.92],
  [-23, 10.5, 1.2],
  [12, 4, 1.05],
];
