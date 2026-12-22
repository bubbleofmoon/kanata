// 日坂局部坐标与共享地理工具。
// 约定：WGS84/JGD2011 经纬度输入，局部坐标 X 向东、Y 为统一高程基准、Z 向南，单位米。
// 投影采用日本第 IX 带平面直角坐标（GRS80，中央经线 139°50′，原点纬度 36°，比例因子 0.9999），
// 再平移到道口锚点。与快照中的相对坐标对照在厘米级以内。

export const ORIGIN = Object.freeze({
  lat: 35.3066013,
  lon: 139.5020923,
  epsgLocal: 'EPSG:6677',
});

export const PROJECTION = Object.freeze({
  name: 'JGD2011 / Japan Plane Rectangular CS IX (TM) relative to crossing anchor',
  a: 6378137.0,
  invF: 298.257222101,
  k0: 0.9999,
  lat0Deg: 36.0,
  lon0Deg: 139.0 + 50.0 / 60.0,
  axes: 'X=east(+), Y=up(elevation), Z=south(+)',
  horizontalUnit: 'metre',
  verticalDatum: 'Kanagawa FY2021 ground grid, Tokyo Bay mean sea level (Tokyo Peil)',
  lonLatOrder: 'input arrays are [longitude, latitude]',
});

const A = PROJECTION.a;
const F = 1 / PROJECTION.invF;
const E2 = F * (2 - F);
const K0 = PROJECTION.k0;
const LAT0 = (PROJECTION.lat0Deg * Math.PI) / 180;
const LON0 = (PROJECTION.lon0Deg * Math.PI) / 180;
const DEG = Math.PI / 180;

function meridianArc(phi) {
  const e2 = E2;
  const e4 = e2 * e2;
  const e6 = e4 * e2;
  return (
    A *
    ((1 - e2 / 4 - (3 * e4) / 64 - (5 * e6) / 256) * phi -
      ((3 * e2) / 8 + (3 * e4) / 32 + (45 * e6) / 1024) * Math.sin(2 * phi) +
      ((15 * e4) / 256 + (45 * e6) / 1024) * Math.sin(4 * phi) -
      ((35 * e6) / 3072) * Math.sin(6 * phi))
  );
}

/** 将经纬度（度）投影为第 IX 带北、东坐标（米）。 */
export function projectAbsolute(latDeg, lonDeg) {
  const lat = latDeg * DEG;
  const lon = lonDeg * DEG;
  const n = A / Math.sqrt(1 - E2 * Math.sin(LAT0) ** 2);
  const t = Math.tan(lat);
  const eta2 = (E2 / (1 - E2)) * Math.cos(lat) ** 2;
  const Aterm = (lon - LON0) * Math.cos(lat);
  const north =
    (meridianArc(lat) - meridianArc(LAT0)) +
    K0 *
      n *
      t *
      (Aterm ** 2 / 2 +
        ((5 - t * t + 9 * eta2 + 4 * eta2 * eta2) * Aterm ** 4) / 24 +
        ((61 - 58 * t * t + t ** 4 + 270 * eta2 - 330 * t * t * eta2) * Aterm ** 6) / 720);
  const east =
    K0 *
    n *
    (Aterm +
      ((1 - t * t + eta2) * Aterm ** 3) / 6 +
      ((5 - 18 * t * t + t ** 4 + 14 * eta2 - 58 * t * t * eta2) * Aterm ** 5) / 120);
  return { north, east };
}

const ANCHOR_ABS = projectAbsolute(ORIGIN.lat, ORIGIN.lon);

function projectOffset(latDeg, lonDeg) {
  const p = projectAbsolute(latDeg, lonDeg);
  return {
    x: p.east - ANCHOR_ABS.east,
    z: -(p.north - ANCHOR_ABS.north),
  };
}

/** 经纬度（度）到局部米制坐标。输入顺序为 (经度, 纬度) 或 {lon, lat}。 */
export function lonLatToLocal(lonDeg, latDeg) {
  if (typeof lonDeg === 'object' && lonDeg !== null) {
    return lonLatToLocal(lonDeg.lon ?? lonDeg.longitude, lonDeg.lat ?? lonDeg.latitude);
  }
  const p = projectOffset(latDeg, lonDeg);
  return { x: p.x, z: p.z };
}

/** 局部米制坐标回到经纬度，用于往返校验和定位标记。 */
export function localToLonLat(x, z) {
  let lat = ORIGIN.lat - z / 110950;
  let lon = ORIGIN.lon + x / (111320 * Math.cos(ORIGIN.lat * DEG));
  for (let i = 0; i < 8; i++) {
    const p = projectOffset(lat, lon);
    const ex = x - p.x;
    const ez = z - p.z;
    if (Math.abs(ex) < 1e-8 && Math.abs(ez) < 1e-8) break;
    const h = 1e-6;
    const pl = projectOffset(lat, lon + h);
    const pb = projectOffset(lat + h, lon);
    // 数值雅可比：x(lat,lon), z(lat,lon)
    const j11 = (pl.x - p.x) / h;
    const j21 = (pl.z - p.z) / h;
    const j12 = (pb.x - p.x) / h;
    const j22 = (pb.z - p.z) / h;
    const det = j11 * j22 - j12 * j21;
    if (Math.abs(det) < 1e-12) break;
    lon += (ex * j22 - ez * j12) / det;
    lat += (j11 * ez - j21 * ex) / det;
  }
  return { lon, lat };
}

/** 由经纬度点列转换为局部点列；保留原始经纬度。 */
export function convertLine(points) {
  return points.map(([lon, lat]) => {
    const p = lonLatToLocal(lon, lat);
    return { lon, lat, x: p.x, z: p.z };
  });
}

export function distance2D(a, b) {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

/** 方位角：以格网北为 0°，顺时针为正；局部 +X 东、+Z 南。 */
export function bearingFromDelta(dx, dz) {
  let deg = Math.atan2(dx, -dz) / DEG;
  if (deg < 0) deg += 360;
  return deg;
}

export function deltaFromBearing(bearingDeg) {
  const r = bearingDeg * DEG;
  return { x: Math.sin(r), z: -Math.cos(r) };
}

/** 在二维点列上按累计里程插值。 */
export function samplePolyline(points, m) {
  if (!points.length) return null;
  if (points.length === 1) {
    return { x: points[0].x, z: points[0].z, m: 0, segment: 0, t: 0, bearing: 0 };
  }
  let total = 0;
  const lens = [];
  for (let i = 0; i < points.length - 1; i++) {
    const len = distance2D(points[i], points[i + 1]);
    lens.push(len);
    total += len;
  }
  const target = Math.max(0, Math.min(total, m));
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const len = lens[i];
    if (target <= acc + len || i === points.length - 2) {
      const t = len > 1e-12 ? (target - acc) / len : 0;
      const a = points[i];
      const b = points[i + 1];
      return {
        x: a.x + (b.x - a.x) * t,
        z: a.z + (b.z - a.z) * t,
        m: target,
        segment: i,
        t,
        bearing: bearingFromDelta(b.x - a.x, b.z - a.z),
      };
    }
    acc += len;
  }
  return null;
}

/** 点在折线上的最近投影；距离并列时取较小里程，保证稳定。 */
export function projectPointToPolyline(points, x, z) {
  let best = null;
  let acc = 0;
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const len2 = dx * dx + dz * dz;
    const len = Math.sqrt(len2);
    let t = len2 > 1e-12 ? ((x - a.x) * dx + (z - a.z) * dz) / len2 : 0;
    t = Math.max(0, Math.min(1, t));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const dist = Math.hypot(x - px, z - pz);
    const m = acc + len * t;
    if (
      best === null ||
      dist < best.distance - 1e-9 ||
      (Math.abs(dist - best.distance) <= 1e-9 && m < best.m)
    ) {
      best = { m, distance: dist, x: px, z: pz, segment: i, t };
    }
    acc += len;
  }
  return best;
}

/** 地形格网采样：四角任一缺值都返回 null，绝不按海拔 0 处理。 */
export function makeTerrainSampler(terrain) {
  const { xmin, zmin, step, decimetres } = terrain;
  const rows = decimetres.length;
  const cols = rows ? decimetres[0].length : 0;
  const getCell = (r, c) => {
    if (r < 0 || c < 0 || r >= rows || c >= cols) return { valid: false, reason: 'out-of-range', cell: [r, c] };
    const v = decimetres[r][c];
    if (v === null || v === undefined || !Number.isFinite(v) || v <= -900) {
      return { valid: false, reason: 'null-value', raw: v, cell: [r, c] };
    }
    return { valid: true, value: v / 10, cell: [r, c] };
  };
  return function sampleTerrain(x, z) {
    const fx = (x - xmin) / step;
    const fz = (z - zmin) / step;
    const c = Math.floor(fx);
    const r = Math.floor(fz);
    const tx = fx - c;
    const tz = fz - r;
    const corners = [
      [r, c, (1 - tx) * (1 - tz)],
      [r, c + 1, tx * (1 - tz)],
      [r + 1, c, (1 - tx) * tz],
      [r + 1, c + 1, tx * tz],
    ].map(([rr, cc, w]) => ({ ...getCell(rr, cc), weight: w, row: rr, col: cc }));
    const bad = corners.filter((c2) => !c2.valid);
    if (bad.length) {
      return {
        height: null,
        status: 'missing',
        reason: bad[0].reason,
        missingCells: bad.map((b) => ({ row: b.row, col: b.col, reason: b.reason, raw: b.raw })),
        x,
        z,
      };
    }
    const height = corners.reduce((sum, c2) => sum + c2.value * c2.weight, 0);
    return { height, status: 'ok', x, z };
  };
}

/** 常用包围盒。 */
export function boundsOf(points) {
  const xs = points.map((p) => p.x);
  const zs = points.map((p) => p.z);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minZ: Math.min(...zs),
    maxZ: Math.max(...zs),
  };
}

export function pointSegmentDistance2D(px, pz, a, b) {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const l2 = dx * dx + dz * dz;
  let t = l2 > 1e-12 ? ((px - a.x) * dx + (pz - a.z) * dz) / l2 : 0;
  t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (a.x + dx * t), pz - (a.z + dz * t));
}

/** 多边形（闭合或不闭合环）与圆是否相交（圆与屋檐口径）。 */
export function polygonIntersectsCircle(ring, cx, cz, radius) {
  let inside = false;
  let minDist = Infinity;
  const n = ring.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const a = ring[j];
    const b = ring[i];
    const d = pointSegmentDistance2D(cx, cz, a, b);
    if (d < minDist) minDist = d;
    const intersect =
      a.z > cz !== b.z > cz &&
      cx < ((b.x - a.x) * (cz - a.z)) / (b.z - a.z + 1e-30) + a.x;
    if (intersect) inside = !inside;
  }
  if (inside) return { intersects: true, distance: 0, inside: true };
  return { intersects: minDist <= radius, distance: minDist, inside: false };
}

export function polygonArea(ring) {
  let s = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    s += a.x * b.z - b.x * a.z;
  }
  return Math.abs(s) / 2;
}

export function polygonCentroid(ring) {
  let sx = 0;
  let sz = 0;
  let a = 0;
  for (let i = 0; i < ring.length; i++) {
    const p = ring[i];
    const q = ring[(i + 1) % ring.length];
    const cross = p.x * q.z - q.x * p.z;
    a += cross;
    sx += (p.x + q.x) * cross;
    sz += (p.z + q.z) * cross;
  }
  if (Math.abs(a) < 1e-9) {
    return {
      x: ring.reduce((s, p) => s + p.x, 0) / ring.length,
      z: ring.reduce((s, p) => s + p.z, 0) / ring.length,
    };
  }
  return { x: sx / (3 * a), z: sz / (3 * a) };
}
