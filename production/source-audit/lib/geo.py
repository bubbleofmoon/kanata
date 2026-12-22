"""日坂局部坐标、投影与几何工具（仅 Python 标准库）。

主实现严格按 JGD2011 / 日本第 IX 带平面直角坐标（EPSG:6677）：
GRS80 椭球，中央经线 139°50′，原点纬度 36°，比例因子 k0=0.9999。
局部坐标相对道口原点（35.3066013°N、139.5020923°E）：
  X 向东为正，Y 为高程（向上为正），Z 向南为正，水平单位米。

原始经纬度输入按 WGS84 近似 JGD2011，不作历元或地壳位移修正。
本文件同时保留仅供对照的既有样片简化局部公式和 production/src/geo.js
的等价实现；后者只用于差异报告，不用于原始重建。
"""
from __future__ import annotations

import math

ORIGIN = {
    "lat": 35.3066013,
    "lon": 139.5020923,
    "epsgLocal": "EPSG:6677",
}

PROJECTION = {
    "name": "JGD2011 / Japan Plane Rectangular CS IX (EPSG:6677) relative to crossing anchor",
    "a": 6378137.0,
    "invF": 298.257222101,
    "k0": 0.9999,
    "lat0Deg": 36.0,
    "lon0Deg": 139.0 + 50.0 / 60.0,
    "axes": "X=east(+), Y=up(elevation), Z=south(+)",
    "horizontalUnit": "metre",
    "lonLatOrder": "external GeoJSON/snapshot arrays are [longitude, latitude]; CityGML posList is latitude longitude height",
    "verticalDatum": "神奈川县 2021 财年裸地格网，东京湾平均海面（Tokyo Peil）",
}

_A = PROJECTION["a"]
_F = 1.0 / PROJECTION["invF"]
_E2 = _F * (2.0 - _F)
_K0 = PROJECTION["k0"]
_LAT0 = math.radians(PROJECTION["lat0Deg"])
_LON0 = math.radians(PROJECTION["lon0Deg"])
_DEG = math.pi / 180.0


def _meridian_arc(phi: float) -> float:
    e2 = _E2
    e4 = e2 * e2
    e6 = e4 * e2
    return _A * (
        (1 - e2 / 4 - 3 * e4 / 64 - 5 * e6 / 256) * phi
        - (3 * e2 / 8 + 3 * e4 / 32 + 45 * e6 / 1024) * math.sin(2 * phi)
        + (15 * e4 / 256 + 45 * e6 / 1024) * math.sin(4 * phi)
        - (35 * e6 / 3072) * math.sin(6 * phi)
    )


def project_absolute(lat_deg: float, lon_deg: float) -> dict:
    """经纬度（度）到第 IX 带北、东坐标（米）。

    注意：与若干简化实现不同，这里在纬度处计算 N，并对子午弧差乘 k0，
    结果与 production/inputs/source-manifest.json 的 origin 记录吻合到 1e-4 米内。
    """
    phi = lat_deg * _DEG
    lam = lon_deg * _DEG
    n = _A / math.sqrt(1.0 - _E2 * math.sin(phi) ** 2)
    t = math.tan(phi)
    eta2 = (_E2 / (1.0 - _E2)) * math.cos(phi) ** 2
    at = (lam - _LON0) * math.cos(phi)
    north = _K0 * (_meridian_arc(phi) - _meridian_arc(_LAT0)) + _K0 * n * t * (
        at**2 / 2
        + (5 - t * t + 9 * eta2 + 4 * eta2 * eta2) * at**4 / 24
        + (61 - 58 * t * t + t**4 + 270 * eta2 - 330 * t * t * eta2) * at**6 / 720
    )
    east = _K0 * n * (
        at
        + (1 - t * t + eta2) * at**3 / 6
        + (5 - 18 * t * t + t**4 + 14 * eta2 - 58 * t * t * eta2) * at**5 / 120
    )
    return {"north": north, "east": east}


_ANCHOR_ABS = project_absolute(ORIGIN["lat"], ORIGIN["lon"])
ANCHOR_EAST = _ANCHOR_ABS["east"]
ANCHOR_NORTH = _ANCHOR_ABS["north"]


def lonlat_to_local(lon_deg: float, lat_deg: float) -> dict:
    """经纬度到局部米制坐标（X 东、Z 南）。输入顺序为经度、纬度。"""
    p = project_absolute(lat_deg, lon_deg)
    return {
        "x": p["east"] - ANCHOR_EAST,
        "z": -(p["north"] - ANCHOR_NORTH),
    }


def local_to_lonlat(x: float, z: float) -> dict:
    """局部米制坐标回到经纬度；用于往返校验和定位。"""
    lat = ORIGIN["lat"] - z / 110950.0
    lon = ORIGIN["lon"] + x / (111320.0 * math.cos(ORIGIN["lat"] * _DEG))
    for _ in range(12):
        p = lonlat_to_local(lon, lat)
        ex = x - p["x"]
        ez = z - p["z"]
        if math.hypot(ex, ez) < 1e-11:
            break
        h = 1e-6
        pl = lonlat_to_local(lon + h, lat)
        pb = lonlat_to_local(lon, lat + h)
        j11 = (pl["x"] - p["x"]) / h
        j21 = (pl["z"] - p["z"]) / h
        j12 = (pb["x"] - p["x"]) / h
        j22 = (pb["z"] - p["z"]) / h
        det = j11 * j22 - j12 * j21
        if abs(det) < 1e-18:
            break
        lon += (ex * j22 - ez * j12) / det
        lat += (j11 * ez - j21 * ex) / det
    return {"lon": lon, "lat": lat}


def snapshot_simple_local(lon_deg: float, lat_deg: float) -> dict:
    """既有样片 examples/kamakura/src/geo.js 的简化局部公式，仅供对照。"""
    lon0 = ORIGIN["lon"]
    lat0 = ORIGIN["lat"]
    x = (lon_deg - lon0) * 90945.0
    z = (lat0 - lat_deg) * 110946.0
    return {"x": x - 0.0034 * z, "z": z + 0.0034 * x}


def production_geo_local(lon_deg: float, lat_deg: float) -> dict:
    """等价复刻 production/src/geo.js 的局部投影（仅用于差异报告）。

    该既有实现有两个与 EPSG:6677 标准式不同的细节：
      1) 卯酉圈半径 N 在原点纬度 36° 而非输入纬度处取值；
      2) 子午弧差不乘比例因子 k0。
    本次只读参考，不修改既有文件；差异在 route.json 中单独列出。
    """
    phi = lat_deg * _DEG
    lam = lon_deg * _DEG
    n = _A / math.sqrt(1.0 - _E2 * math.sin(_LAT0) ** 2)
    t = math.tan(phi)
    eta2 = (_E2 / (1.0 - _E2)) * math.cos(phi) ** 2
    at = (lam - _LON0) * math.cos(phi)
    north = (_meridian_arc(phi) - _meridian_arc(_LAT0)) + _K0 * n * t * (
        at**2 / 2
        + (5 - t * t + 9 * eta2 + 4 * eta2 * eta2) * at**4 / 24
        + (61 - 58 * t * t + t**4 + 270 * eta2 - 330 * t * t * eta2) * at**6 / 720
    )
    east = _K0 * n * (
        at
        + (1 - t * t + eta2) * at**3 / 6
        + (5 - 18 * t * t + t**4 + 14 * eta2 - 58 * t * t * eta2) * at**5 / 120
    )
    p0 = production_geo_absolute(ORIGIN["lat"], ORIGIN["lon"])
    return {"x": east - p0["east"], "z": -(north - p0["north"])}


def production_geo_absolute(lat_deg: float, lon_deg: float) -> dict:
    """等价复刻 production/src/geo.js 的绝对投影（仅用于差异报告）。"""
    phi = lat_deg * _DEG
    lam = lon_deg * _DEG
    n = _A / math.sqrt(1.0 - _E2 * math.sin(_LAT0) ** 2)
    t = math.tan(phi)
    eta2 = (_E2 / (1.0 - _E2)) * math.cos(phi) ** 2
    at = (lam - _LON0) * math.cos(phi)
    north = (_meridian_arc(phi) - _meridian_arc(_LAT0)) + _K0 * n * t * (
        at**2 / 2
        + (5 - t * t + 9 * eta2 + 4 * eta2 * eta2) * at**4 / 24
        + (61 - 58 * t * t + t**4 + 270 * eta2 - 330 * t * t * eta2) * at**6 / 720
    )
    east = _K0 * n * (
        at
        + (1 - t * t + eta2) * at**3 / 6
        + (5 - 18 * t * t + t**4 + 14 * eta2 - 58 * t * t * eta2) * at**5 / 120
    )
    return {"north": north, "east": east}


def geodesic_distance_grs80(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """GRS80 椭球上的 Vincenty 反算距离（米），作为路线长度的独立核对。"""
    a = _A
    f = _F
    b = (1.0 - f) * a
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    L = math.radians(lon2 - lon1)
    u1 = math.atan((1.0 - f) * math.tan(phi1))
    u2 = math.atan((1.0 - f) * math.tan(phi2))
    sin_u1, cos_u1 = math.sin(u1), math.cos(u1)
    sin_u2, cos_u2 = math.sin(u2), math.cos(u2)
    lam = L
    lam_prev = 0.0
    for _ in range(200):
        sin_lam = math.sin(lam)
        cos_lam = math.cos(lam)
        sin_sigma = math.sqrt(
            (cos_u2 * sin_lam) ** 2
            + (cos_u1 * sin_u2 - sin_u1 * cos_u2 * cos_lam) ** 2
        )
        if sin_sigma == 0.0:
            return 0.0
        cos_sigma = sin_u1 * sin_u2 + cos_u1 * cos_u2 * cos_lam
        sigma = math.atan2(sin_sigma, cos_sigma)
        sin_alpha = cos_u1 * cos_u2 * sin_lam / sin_sigma
        cos2_alpha = 1.0 - sin_alpha**2
        cos2_sigma_m = (
            cos_sigma - 2.0 * sin_u1 * sin_u2 / cos2_alpha
            if cos2_alpha != 0.0
            else 0.0
        )
        c = f / 16.0 * cos2_alpha * (4.0 + f * (4.0 - 3.0 * cos2_alpha))
        lam_prev = lam
        lam = L + (1.0 - c) * f * sin_alpha * (
            sigma
            + c
            * sin_sigma
            * (
                cos2_sigma_m
                + c * cos_sigma * (-1.0 + 2.0 * cos2_sigma_m**2)
            )
        )
        if abs(lam - lam_prev) < 1e-13:
            break
    u2_sq = cos2_alpha * (a * a - b * b) / (b * b)
    A = 1.0 + u2_sq / 16384.0 * (4096.0 + u2_sq * (-768.0 + u2_sq * (320.0 - 175.0 * u2_sq)))
    B = u2_sq / 1024.0 * (256.0 + u2_sq * (-128.0 + u2_sq * (74.0 - 47.0 * u2_sq)))
    delta_sigma = B * sin_sigma * (
        cos2_sigma_m
        + B
        / 4.0
        * (
            cos_sigma * (-1.0 + 2.0 * cos2_sigma_m**2)
            - B
            / 6.0
            * cos2_sigma_m
            * (-3.0 + 4.0 * sin_sigma**2)
            * (-3.0 + 4.0 * cos2_sigma_m**2)
        )
    )
    return b * A * (sigma - delta_sigma)


def bearing_from_delta(dx: float, dz: float) -> float:
    """方位角：格网北 0°，顺时针；局部 +X 东、+Z 南。"""
    deg = math.degrees(math.atan2(dx, -dz))
    if deg < 0:
        deg += 360.0
    return deg


def polyline_length(points: list[tuple[float, float]]) -> float:
    return sum(
        math.hypot(points[i + 1][0] - points[i][0], points[i + 1][1] - points[i][1])
        for i in range(len(points) - 1)
    )


def ring_is_closed(ring: list[dict], tol: float = 1e-9) -> bool:
    if len(ring) < 4:
        return False
    return abs(ring[0]["x"] - ring[-1]["x"]) <= tol and abs(ring[0]["z"] - ring[-1]["z"]) <= tol


def open_ring(ring: list[dict]) -> list[dict]:
    """去掉重复的闭合末点；保留其他顶点顺序。"""
    if len(ring) > 1 and abs(ring[0]["x"] - ring[-1]["x"]) <= 1e-9 and abs(ring[0]["z"] - ring[-1]["z"]) <= 1e-9:
        return ring[:-1]
    return list(ring)


def polygon_area(ring: list[dict]) -> float:
    n = len(ring)
    if n < 3:
        return 0.0
    s = 0.0
    for i in range(n):
        a = ring[i]
        b = ring[(i + 1) % n]
        s += a["x"] * b["z"] - b["x"] * a["z"]
    return abs(s) / 2.0


def polygon_centroid(ring: list[dict]) -> dict:
    n = len(ring)
    sx = sz = a = 0.0
    for i in range(n):
        p = ring[i]
        q = ring[(i + 1) % n]
        cross = p["x"] * q["z"] - q["x"] * p["z"]
        a += cross
        sx += (p["x"] + q["x"]) * cross
        sz += (p["z"] + q["z"]) * cross
    if abs(a) < 1e-9:
        return {"x": sum(p["x"] for p in ring) / n, "z": sum(p["z"] for p in ring) / n}
    return {"x": sx / (3.0 * a), "z": sz / (3.0 * a)}


def point_segment_distance(px: float, pz: float, a: dict, b: dict) -> float:
    dx = b["x"] - a["x"]
    dz = b["z"] - a["z"]
    l2 = dx * dx + dz * dz
    t = ((px - a["x"]) * dx + (pz - a["z"]) * dz) / l2 if l2 > 1e-24 else 0.0
    t = max(0.0, min(1.0, t))
    return math.hypot(px - (a["x"] + dx * t), pz - (a["z"] + dz * t))


def point_in_ring(px: float, pz: float, ring: list[dict]) -> bool:
    inside = False
    n = len(ring)
    for i in range(n):
        a = ring[i]
        b = ring[(i + 1) % n]
        if ((a["z"] > pz) != (b["z"] > pz)) and px < (b["x"] - a["x"]) * (pz - a["z"]) / (b["z"] - a["z"] + 1e-30) + a["x"]:
            inside = not inside
    return inside


def polygon_distance_to_point(ring: list[dict], px: float = 0.0, pz: float = 0.0) -> dict:
    """点到闭合环（开放顶点列表）的距离；环内距离为 0。"""
    n = len(ring)
    min_dist = float("inf")
    for i in range(n):
        d = point_segment_distance(px, pz, ring[i], ring[(i + 1) % n])
        if d < min_dist:
            min_dist = d
    if point_in_ring(px, pz, ring):
        return {"distance": 0.0, "inside": True, "intersects": True}
    return {"distance": min_dist, "inside": False, "intersects": False}


def footprint_distance_to_point(rings: list[list[dict]], px: float = 0.0, pz: float = 0.0) -> dict:
    """多环外轮廓到点的最小距离；任一环包含点则距离为 0。"""
    best = {"distance": float("inf"), "inside": False, "intersects": False}
    for ring in rings:
        if len(ring) < 3:
            continue
        d = polygon_distance_to_point(ring, px, pz)
        if d["inside"]:
            return {"distance": 0.0, "inside": True, "intersects": True}
        if d["distance"] < best["distance"]:
            best = {
                "distance": d["distance"],
                "inside": False,
                "intersects": d["distance"] <= 100.0,
            }
    return best
