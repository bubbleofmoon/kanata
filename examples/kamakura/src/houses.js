import * as T from 'three';
import { rng, pick, tint } from '../../sakura/src/mesh.js';
import { buildings, ground, center } from './geo.js';

const walls = [0xfff1d6, 0xe8dcc3, 0xe1e3dc, 0xe9dbcb, 0xf3e6d3, 0xebc5a7, 0xcddee2];
const slate = [0x474755, 0x59646e, 0x495364, 0x587785, 0x6d564e];
const steel = 0x636573,
  white = 0xfaf2e7;

function balcony(b, w, y, r) {
  b.box(0, y - 0.069, 0.548, w, 0.16, 1.108, 0xd8cec0);
  b.box(0, y + 0.163, 1.032, w, 0.403, 0.122, 0xc6b7a5);
  for (const h of [0.433, 1.032]) b.box(0, y + h, 1.042, w + 0.07, 0.043, 0.063, steel);
  for (let k = 0; k <= Math.floor(w / 0.165); k++)
    b.box(k * 0.165 - w * 0.5, y + 0.692, 1.044, 0.022, 0.621, 0.024, steel);
  for (const s of [-1, 1]) {
    b.box((s * w) / 2, y + 0.511, 0.557, 0.034, 1.026, 1.044, 0xbec4bb);
    b.box(s * (w / 2 - 0.464), y + 1, 0.253, 0.054, 1.953, 0.051, white);
  }
  b.rod([-0.42 * w, y + 1.88, 0.651], [0.42 * w, y + 1.88, 0.651], 0.022, steel);
  if (r() < 0.66)
    for (let k = 0; k < 3; k++) {
      const x = -1.03 + k * 0.916;
      b.box(
        x,
        y + 1.309,
        0.711,
        0.667,
        1.193,
        0.054,
        pick(r, [0xf8f5dd, 0x95bbd6, 0xede1d7, 0xf9dcdc]),
        [0.13, 0, 0.023]
      );
      for (const s of [-1, 1]) b.box(x + s * 0.238, y + 1.868, 0.69, 0.043, 0.126, 0.076, steel);
    }
}

function windowBay(b, x, y, w, h, trim, r, detail, school) {
  const pane = pick(r, [0x446482, 0x628193, 0x344e63, 0x607787, 0x506776]);
  b.box(x, y, 0.047, w, h, 0.086, trim);
  b.box(x, y, 0.097, w - 0.099, h - 0.096, 0.032, pane);
  if (!detail) return;
  const curtain = pick(r, [0xf1eae0, 0xe9d4b9, 0xb9d3cd, 0xcddcea]);
  if (r() > 0.28 && !school) {
    const width = w * r(0.17, 0.47);
    for (const s of [-1, 1]) {
      const tx = x + s * (w / 2 - width * 0.5 - 0.068);
      b.box(tx, y, 0.13, width, h - 0.16, 0.029, curtain);
      if (width > 0.36)
        for (let j = 0; j < 3; j++)
          b.box(tx + width * (j - 1) * 0.28, y, 0.152, 0.035, h - 0.16, 0.031, tint(curtain, 0.84));
    }
  }
  b.glass(x, y, 0.187, w - 0.065, h - 0.094);
  for (const s of [-1, 1]) b.box(x + s * (w * 0.5 - 0.028), y, 0.145, 0.069, h, 0.221, trim);
  b.box(x, y, 0.21, 0.046, h, 0.086, trim);
  b.box(x, y + 0.234 * h, 0.202, w, 0.042, 0.061, trim);
  b.box(x, y - h * 0.5, 0.179, w + 0.154, 0.078, 0.371, 0xacaaa2);
  b.box(x, y + h * 0.5 + 0.076, 0.221, w + 0.225, 0.078, 0.594, trim, [0.092, 0, 0]);
  if (school) b.box(x, y - 0.352, 0.235, w, 0.028, 0.054, 0xafaeab);
}

function facade(b, w, h, wall, roof, trim, school, close, r) {
  b.box(0, 0.184, 0.02, w, 0.368, 0.059, tint(wall, 0.68));
  b.box(0, h - 0.085, 0.103, w + 0.225, 0.16, 0.376, roof);
  if (w < 1.94 || !close) return;
  const floors = Math.max(1, Math.round(h / 3.25));
  const pitch = h / floors;
  if (school) {
    for (let j = 1; j < floors; j++) {
      b.box(0, j * pitch, 0.157, w, 0.26, 0.404, tint(wall, 0.859));
      b.box(0, j * pitch - 0.269, 0.113, w, 0.221, 0.256, wall);
    }
  } else {
    if (r() > 0.46)
      for (let y = 0.513; y < h - 0.29; y += 0.222) b.box(0, y, 0.016, w, 0.009, 0.024, tint(wall, 0.85));
    const gx = w / 2 - 0.224;
    b.cyl(gx, 0.5 * h, 0.169, 0.063, h, tint(wall, 0.77), 7);
    for (let j = 0; j < h; j += 1.78) b.cyl(gx, 0.257 + j, 0.169, 0.081, 0.066, 0x7b726a, 7);
    b.pipe(
      [
        [gx, 0.23, 0.17],
        [gx, 0.086, 0.302],
        [gx, -0.134, 0.302],
      ],
      0.059,
      steel
    );
  }
  const n = Math.max(1, Math.floor((w - 0.28) / (school ? 2.172 : 2.55)));
  const bay = (w - 0.42) / n;
  const balconyLevel = !school && w > 5.113 && r() > 0.37 ? 1 : -1;
  for (let j = 0; j < floors; j++) {
    const doorIndex = j === 0 && !school && r() > 0.52 ? 0 : -1;
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) * 0.5) * bay;
      if (i === doorIndex) {
        b.box(x, 1.131, 0.058, 1.42, 2.281, 0.18, trim);
        b.box(x, 1.14, 0.171, 1.265, 2.18, 0.062, 0x936952);
        for (let k = -3; k < 4; k++) b.box(x + k * 0.153, 1.114, 0.214, 0.028, 2.038, 0.077, 0x624637);
        b.box(x, 2.436, 0.502, 1.77, 0.128, 1.2, roof);
        b.box(x + 0.324, 1, 0.257, 0.055, 0.442, 0.087, 0xe6c791);
        continue;
      }
      const wh = j === balconyLevel ? pitch * 0.647 : pitch * (school ? 0.505 : 0.431);
      const ww = Math.min(school ? 3 : 2.016, bay * (school ? 0.914 : 0.734));
      const y = (j + (j === balconyLevel ? 0.432 : 0.555)) * pitch;
      windowBay(b, x, y, ww, wh, trim, r, w < 20 || i % 2 === 0, school);
    }
    if (j === balconyLevel) balcony(b, Math.min(5.766, w - 0.721), pitch * j + 0.296, r);
  }
}

// Loft each surveyed ring. The top is triangulated with the full concave
// boundary; the parapet and any roof pitch fit inside the recorded height.
export function architecture(b) {
  for (const building of buildings) {
    const { footprint: p, base, height: h, id } = building;
    const points = p.map(([x, z]) => new T.Vector2(x, z)),
      area = T.ShapeUtils.area(points);
    const axes = p.map(([x, z]) => Math.abs(x - center(z)));
    const near = Math.min(...axes) < 44 && Math.max(...p.map((v) => v[1])) > -137;
    const school = Math.abs(area) > 304;
    const r = rng(parseInt(id.slice(5, 13), 16));
    const wall = school ? 0xede6d7 : pick(r, walls),
      roof = pick(r, slate),
      trim = pick(r, [0x37455a, 0x5c5149, 0x544844]);
    const top = base + h;
    const cx = p.reduce((n, v) => n + v[0], 0) / p.length,
      cz = p.reduce((n, v) => n + v[1], 0) / p.length;
    const sloped =
      near &&
      !school &&
      h > 5 &&
      p.every(([x, z], j) => {
        const [xx, zz] = p[(j + 1) % p.length];
        return ((xx - x) * (cz - z) - (zz - z) * (cx - x)) * area >= 0;
      });
    const eave = top - (sloped ? 1.152 : 0.232);
    if (!sloped)
      for (const indices of T.ShapeUtils.triangulateShape(points, [])) {
        b.tri(...indices.map((i) => [p[i][0], eave, p[i][1]]), tint(roof, 1.32));
      }
    for (let i = 0; i < p.length; i++) {
      const [x, z] = p[i],
        [xx, zz] = p[(i + 1) % p.length];
      const w = Math.hypot(xx - x, zz - z);
      if (w < 0.01) continue;
      const bottom = Math.min(base - 0.632, ground(x, z) - 1.5, ground(xx, zz) - 1.5);
      b.quad([x, bottom, z], [xx, bottom, zz], [xx, eave, zz], [x, eave, z], wall, 5);
      if (sloped) b.tri([x, eave, z], [xx, eave, zz], [cx, top, cz], roof);
      const sign = Math.sign(area);
      const yaw = Math.atan2(sign * (zz - z), -sign * (xx - x));
      b.at((x + xx) * 0.5, base, (z + zz) * 0.5, yaw, () => {
        b.box(0, eave - base + 0.048, 0, w + 0.17, sloped ? 0.163 : 0.328, sloped ? 0.932 : 0.252, roof);
        if (near || w > 2) facade(b, w, eave - base, wall, roof, trim, school, near, r);
      });
    }
    if (near && h > 6) {
      b.cyl(cx, top + 0.922, cz, 0.022, 2.2, trim, 5);
      b.box(cx, top + 1.913, cz, 1.179, 0.036, 0.03, trim);
      for (let j = -3; j <= 3; j++) b.box(cx + j * 0.154, top + 1.931, cz, 0.021, 0.032, 0.929, trim);
    }
    b.flush('PLATEAU ' + id);
  }
}
