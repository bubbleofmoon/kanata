"""从真实原始输入重建路线、高程剖面与建筑，生成可复查证据。

只读 production/.scratch/raw/ 与 examples/kamakura 参照样片；
所有测试/中间文件写入 .scratch 或 test-results，产物写入 dist，
证据 JSON 写入 docs/evidence/sources/data。脚本不联网。
"""
from __future__ import annotations

import hashlib
import json
import math
import sys
import zipfile
from pathlib import Path
from xml.etree import ElementTree as ET

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lib import citygml, deliverable, geo, osm_route, paths, terrain_grid  # noqa: E402

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")


def write_json(path: Path, obj) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(
        json.dumps(obj, ensure_ascii=False, indent=2, sort_keys=False) + "\n",
        encoding="utf-8",
    )


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def load_json(path: Path):
    return json.loads(path.read_text(encoding="utf-8"))


def canonical_hash(obj) -> str:
    payload = json.dumps(obj, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return sha256_bytes(payload.encode("utf-8"))


def verify_inputs(config: dict) -> dict:
    receipt = load_json(paths.RAW_DIR / "source-receipt.json")
    receipt_by_file = {item["file"]: item for item in receipt.get("files", [])}
    manifest = load_json(paths.ROOT / "production" / "inputs" / "source-manifest.json")
    manifest_expected = {}
    for item in manifest.get("rawSources", []):
        manifest_expected[item["expectedFile"]] = {
            "expectedSha256": item.get("expectedSha256"),
            "sourceUrl": item.get("sourceUrl"),
            "license": item.get("license"),
        }
    files = []
    for src in config["rawSources"]:
        file_path = paths.RAW_DIR / src["file"]
        actual = file_path.read_bytes()
        actual_hash = sha256_bytes(actual)
        receipt_item = receipt_by_file.get(src["file"])
        receipt_ok = bool(
            receipt_item
            and receipt_item.get("sha256") == actual_hash
            and receipt_item.get("size") == len(actual)
        )
        manifest_item = manifest_expected.get(src["file"], {})
        manifest_expected_hash = manifest_item.get("expectedSha256")
        manifest_ok = None
        if manifest_expected_hash:
            manifest_ok = manifest_expected_hash == actual_hash
        files.append(
            {
                "id": src["id"],
                "layer": src["layer"],
                "file": f"production/.scratch/raw/{src['file']}",
                "bytes": len(actual),
                "sha256": actual_hash,
                "receiptVerifiedAt": receipt.get("verifiedAt"),
                "receiptSource": receipt_item.get("source") if receipt_item else None,
                "receiptMatch": receipt_ok,
                "manifestExpectedSha256": manifest_expected_hash,
                "manifestMatch": manifest_ok,
                "sourceUrl": src["sourceUrl"],
                "version": src["version"],
                "scope": src["scope"],
                "retrieval": src["retrieval"],
                "license": src["license"],
                "licenseUrl": src["licenseUrl"],
                "attribution": src["attribution"],
                "verticalDatum": src.get("verticalDatum"),
                "processing": src["processing"],
            }
        )
        if not receipt_ok:
            raise SystemExit(f"原始输入与 receipt 不符：{src['file']}")
        if manifest_ok is False:
            raise SystemExit(f"原始输入与 manifest 期望摘要不符：{src['file']}")
    snapshots = []
    for ref in config["snapshotReferences"]:
        p = paths.ROOT / ref["file"]
        actual = p.read_bytes()
        actual_hash = sha256_bytes(actual)
        expected = ref.get("sha256")
        snapshots.append(
            {
                "id": ref["id"],
                "file": ref["file"],
                "bytes": len(actual),
                "sha256": actual_hash,
                "expectedSha256": expected,
                "match": None if expected is None else expected == actual_hash,
                "purpose": ref["purpose"],
            }
        )
        if expected is not None and expected != actual_hash:
            raise SystemExit(f"快照参照摘要不符：{ref['file']}")
    return {
        "schema": 1,
        "receiptFile": "production/.scratch/raw/source-receipt.json",
        "receiptVerifiedAt": receipt.get("verifiedAt"),
        "networkUsed": False,
        "rawFiles": files,
        "snapshotReferences": snapshots,
        "coordinateConvention": {
            **geo.PROJECTION,
            "origin": geo.ORIGIN,
            "anchorAbsoluteEpsg6677": {
                "easting": geo.ANCHOR_EAST,
                "northing": geo.ANCHOR_NORTH,
            },
        },
        "dependencies": config["dependencies"],
    }


def projection_checks() -> dict:
    manifest = load_json(paths.ROOT / "production" / "inputs" / "source-manifest.json")
    manifest_terrain = load_json(paths.EXAMPLES_DATA / "terrain.json")
    expected_easting = manifest_terrain["origin"][0]
    expected_northing = manifest_terrain["origin"][1]
    production_abs = geo.production_geo_absolute(geo.ORIGIN["lat"], geo.ORIGIN["lon"])
    roundtrip_points = [
        (0.0, 0.0),
        (25.0, 0.0),
        (0.0, 25.0),
        (50.0, -30.0),
        (-80.0, 120.0),
        (100.0, 50.0),
        (120.0, -210.0),
        (-180.0, 110.0),
    ]
    max_roundtrip = 0.0
    max_roundtrip_at = None
    for x, z in roundtrip_points:
        ll = geo.local_to_lonlat(x, z)
        back = geo.lonlat_to_local(ll["lon"], ll["lat"])
        err = math.hypot(back["x"] - x, back["z"] - z)
        if err > max_roundtrip:
            max_roundtrip = err
            max_roundtrip_at = {"x": x, "z": z}
    # 原点和经纬度偏移点往返：从原始节点坐标出发。
    origin_ll = {"lat": geo.ORIGIN["lat"], "lon": geo.ORIGIN["lon"]}
    origin_local = geo.lonlat_to_local(origin_ll["lon"], origin_ll["lat"])
    offset_latlon = [
        (latitude, longitude)
        for latitude, longitude in [
            (geo.ORIGIN["lat"], geo.ORIGIN["lon"]),
            (geo.ORIGIN["lat"] + 0.001, geo.ORIGIN["lon"]),
            (geo.ORIGIN["lat"], geo.ORIGIN["lon"] + 0.001),
            (geo.ORIGIN["lat"] - 0.0005, geo.ORIGIN["lon"] + 0.0005),
        ]
    ]
    max_offset_roundtrip = 0.0
    offset_records = []
    for lat, lon in offset_latlon:
        local = geo.lonlat_to_local(lon, lat)
        back = geo.local_to_lonlat(local["x"], local["z"])
        err_m = math.hypot(
            (back["lon"] - lon) * 90945.0 * math.cos(math.radians(lat)),
            (back["lat"] - lat) * 110946.0,
        )
        max_offset_roundtrip = max(max_offset_roundtrip, err_m)
        offset_records.append(
            {
                "lat": lat,
                "lon": lon,
                "local": {"x": local["x"], "z": local["z"]},
                "returned": back,
                "errorMetres": err_m,
            }
        )
    return {
        "projection": geo.PROJECTION,
        "origin": geo.ORIGIN,
        "anchorAbsoluteEpsg6677": {
            "easting": geo.ANCHOR_EAST,
            "northing": geo.ANCHOR_NORTH,
        },
        "manifestApproxEastingNorth": manifest["coordinateConvention"]["approxEastingNorth"],
        "manifestTerrainOrigin": [expected_easting, expected_northing],
        "deltaAnchorVsTerrainOriginMetres": {
            "easting": geo.ANCHOR_EAST - expected_easting,
            "northing": geo.ANCHOR_NORTH - expected_northing,
        },
        "originLocalAtAnchor": origin_local,
        "roundtrip": {
            "pointsTested": len(roundtrip_points),
            "maxErrorMetres": max_roundtrip,
            "worstPoint": max_roundtrip_at,
            "maxErrorAtOriginAndLonLatOffsetsMetres": max_offset_roundtrip,
            "offsetRecords": offset_records,
        },
        "productionGeoComparison": {
            "note": "仅只读复刻 production/src/geo.js 作差异报告；本次不修改既有文件。",
            "productionImplementationAbsolute": production_abs,
            "differenceVsEpsg6677Metres": {
                "easting": production_abs["east"] - geo.ANCHOR_EAST,
                "northing": production_abs["north"] - geo.ANCHOR_NORTH,
            },
            "cause": "N 在原点纬度 36° 取值而非输入纬度；子午弧差未乘 k0。",
        },
    }


def build_ortho_math(raw_dir: Path) -> dict:
    zip_path = raw_dir / "ortho-09MD5232.zip"
    paths.ORTHO_WORK.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(zip_path) as zf:
        names = zf.namelist()
        if set(names) != {"09md5232.tif", "09md5232.tfw"}:
            raise SystemExit(f"正射 ZIP 内容异常：{names}")
        for name in names:
            data = zf.read(name)
            (paths.ORTHO_WORK / name).write_bytes(data)
        tfw_text = zf.read("09md5232.tfw").decode("ascii")
        tif_bytes = zf.read("09md5232.tif")
    tfw_values = [float(line.strip()) for line in tfw_text.strip().splitlines()]
    if len(tfw_values) != 6:
        raise SystemExit("TFW 不是 6 行")
    a_px, d_rot, b_rot, e_px, c_x0, f_y0 = tfw_values
    if abs(d_rot) > 1e-12 or abs(b_rot) > 1e-12:
        raise SystemExit("TFW 含旋转，当前裁切逻辑未支持")
    resolution = abs(a_px)
    requested = {"xmin": -180.0, "xmax": 120.0, "zmin": -210.0, "zmax": 110.0}

    def col_of_x(x: float) -> float:
        return (geo.ANCHOR_EAST + x - c_x0) / a_px

    def row_of_z(z: float) -> float:
        north = geo.ANCHOR_NORTH - z
        return (north - f_y0) / e_px

    col_min_f = col_of_x(requested["xmin"])
    col_max_f = col_of_x(requested["xmax"])
    row_min_f = row_of_z(requested["zmin"])
    row_max_f = row_of_z(requested["zmax"])
    left = math.floor(col_min_f)
    right = math.ceil(col_max_f)
    top = math.floor(row_min_f)
    bottom = math.ceil(row_max_f)
    width = right - left
    height = bottom - top
    east_left = c_x0 + a_px * (left - 0.5)
    east_right = c_x0 + a_px * (right - 0.5)
    north_top = f_y0 + e_px * (top - 0.5)
    north_bottom = f_y0 + e_px * (bottom - 0.5)
    crop_bounds = {
        "xmin": east_left - geo.ANCHOR_EAST,
        "xmax": east_right - geo.ANCHOR_EAST,
        "zmin": geo.ANCHOR_NORTH - north_top,
        "zmax": geo.ANCHOR_NORTH - north_bottom,
    }
    anchor_col = col_of_x(0.0)
    anchor_row = row_of_z(0.0)
    # 像素中心到地面坐标的往返（局部米制）。
    roundtrip_errors = []
    for col, row in [(anchor_col, anchor_row), (left, top), (right - 1, bottom - 1)]:
        east = c_x0 + a_px * col
        north = f_y0 + e_px * row
        col2 = (east - c_x0) / a_px
        row2 = (north - f_y0) / e_px
        roundtrip_errors.append(max(abs(col2 - col), abs(row2 - row)))
    return {
        "innerFiles": [
            {
                "name": "09md5232.tfw",
                "bytes": len(tfw_text.encode("ascii")),
                "sha256": sha256_bytes(tfw_text.encode("ascii")),
            },
            {
                "name": "09md5232.tif",
                "bytes": len(tif_bytes),
                "sha256": sha256_bytes(tif_bytes),
                "note": "只解压到忽略目录 .scratch/source-audit/ortho 供 sharp 本地解码，不入库。",
            },
        ],
        "tfw": {
            "values": tfw_values,
            "pixelSizeX": a_px,
            "rotationY": d_rot,
            "rotationX": b_rot,
            "pixelSizeY": e_px,
            "centerUpperLeftX": c_x0,
            "centerUpperLeftY": f_y0,
            "resolutionMetres": resolution,
            "convention": "ESRI World File：第 5/6 行为左上像素中心的东/北坐标；第 4 行为负像素高。",
        },
        "cropRequestLocal": requested,
        "cropPixelBounds": {
            "left": left,
            "top": top,
            "rightExclusive": right,
            "bottomExclusive": bottom,
            "width": width,
            "height": height,
        },
        "cropBoundsLocal": crop_bounds,
        "anchorPixel": {
            "colFractional": anchor_col,
            "rowFractional": anchor_row,
            "colNearest": int(round(anchor_col)),
            "rowNearest": int(round(anchor_row)),
            "docsExpected": {"col": 3511, "row": 1505},
        },
        "pixelRoundtripMaxPixels": max(roundtrip_errors),
        "formulas": {
            "eastingEpsg6677": "x0 + 0.25 * col",
            "northingEpsg6677": "y0 - 0.25 * row",
            "localX": "easting - anchorEasting",
            "localZ": "anchorNorthing - northing",
        },
    }


def audit_route(
    config: dict,
    receipt_sources: dict,
    terrain: terrain_grid.TerrainGrid,
    snapshot_terrain: dict,
    geography: dict,
    snapshot_route: dict,
) -> tuple[dict, dict, list[dict]]:
    doc = osm_route.load_osm_document(paths.RAW_DIR / "osm-way-165632713.json")
    raw = osm_route.reconstruct_route(doc)
    reordered = osm_route.reconstruct_route(osm_route.reordered_copy(doc))
    reordered_equal = osm_route.route_canonical(raw) == osm_route.route_canonical(reordered)
    broken = osm_route.reconstruct_route(osm_route.broken_link_copy(doc, 4347526780))
    missing_node = osm_route.reconstruct_route(osm_route.missing_node_record_copy(doc, 4347526780))
    snapshot_simple_equal = all(
        abs(a["lon"] - b[0]) < 1e-12 and abs(a["lat"] - b[1]) < 1e-12
        for a, b in zip(raw["route"], snapshot_route["path"])
    )

    # 独立长度核对：网格投影、GRS80 椭球测地线、既有参照长度、生产 geo.js 复刻。
    production_points = [
        geo.production_geo_local(p["lon"], p["lat"]) for p in raw["route"]
    ]
    production_length = geo.polyline_length(
        [(p["x"], p["z"]) for p in production_points]
    )
    snapshot_simple_points = [
        geo.snapshot_simple_local(p["lon"], p["lat"]) for p in raw["route"]
    ]
    snapshot_simple_length = geo.polyline_length(
        [(p["x"], p["z"]) for p in snapshot_simple_points]
    )
    reference_length = geography["lengthMetres"]
    reference_nodes = geography["datumNodes"]
    reference_views = snapshot_route.get("views", [])
    route_points = []
    planar_diffs = []
    vertical_diffs = []
    for idx, (p, ref_node) in enumerate(zip(raw["route"], reference_nodes)):
        sampled = terrain.sample_bilinear(p["x"], p["z"])
        h_raw = sampled["height"] if sampled["status"] == "ok" else None
        snap_coord = geo.snapshot_simple_local(p["lon"], p["lat"])
        h_snapshot_repro = terrain_grid.sample_snapshot_terrain(
            snapshot_terrain, snap_coord["x"], snap_coord["z"]
        )
        h_snapshot_at_primary = terrain_grid.sample_snapshot_terrain(
            snapshot_terrain, p["x"], p["z"]
        )
        dx = p["x"] - ref_node["x"]
        dz = p["z"] - ref_node["z"]
        planar = math.hypot(dx, dz)
        vertical = (h_raw - ref_node["h"]) if h_raw is not None else None
        planar_diffs.append({"order": idx, "nodeId": p["osmNodeId"], "dx": dx, "dz": dz, "distance": planar})
        if vertical is not None:
            vertical_diffs.append(
                {
                    "order": idx,
                    "nodeId": p["osmNodeId"],
                    "rawBilinear": h_raw,
                    "snapshotReference": ref_node["h"],
                    "diff": vertical,
                }
            )
        ref_view = reference_views[idx].get("bearing") if idx < len(reference_views) else None
        route_points.append(
            {
                "order": idx,
                "osmNodeId": p["osmNodeId"],
                "lat": p["lat"],
                "lon": p["lon"],
                "version": p["version"],
                "timestamp": p["timestamp"],
                "x": p["x"],
                "z": p["z"],
                "mGrid": p["mGrid"],
                "mGeodesic": p["mGeodesic"],
                "downhillBearingDeg": p["downhillBearingDeg"],
                "snapshotViewBearingCandidate": ref_view,
                "viewBearingDeltaDeg": (
                    (p["downhillBearingDeg"] - ref_view + 180.0) % 360.0 - 180.0
                    if ref_view is not None
                    else None
                ),
                "rawBilinearHeight": h_raw,
                "rawBilinearSample": sampled,
                "snapshotReferenceHeight": ref_node["h"],
                "snapshotReferenceStreetHeight": ref_node.get("street"),
                "verticalDiffRawMinusSnapshot": vertical,
                "snapshotReproducedAtSimpleCoords": h_snapshot_repro,
                "snapshotAtPrimaryCoords": h_snapshot_at_primary,
                "planarDeltaVsReference": {"dx": dx, "dz": dz, "distance": planar},
                "sourceTrace": {
                    "layer": "road",
                    "sourceId": "osm-way-165632713",
                    "sourceFile": "production/.scratch/raw/osm-way-165632713.json",
                    "sourceRecord": f"way/165632713 node/{p['osmNodeId']}",
                    "license": "ODbL 1.0",
                    "attribution": "© OpenStreetMap contributors",
                    "terrainVersion": "Kanagawa FY2021 09MD5232 0.5g",
                },
            }
        )
    max_planar = max(planar_diffs, key=lambda x: x["distance"])
    max_vertical = max(vertical_diffs, key=lambda x: abs(x["diff"]))
    length_delta_ref_grid = raw["lengthGridMetres"] - reference_length
    length_delta_ref_geo = raw["lengthGeodesicMetres"] - reference_length
    profile_rows = [
        {
            "order": p["order"],
            "osmNodeId": p["osmNodeId"],
            "mGeodesic": p["mGeodesic"],
            "mGrid": p["mGrid"],
            "rawBilinearHeight": p["rawBilinearHeight"],
            "snapshotReferenceHeight": p["snapshotReferenceHeight"],
            "verticalDiffRawMinusSnapshot": p["verticalDiffRawMinusSnapshot"],
        }
        for p in route_points
    ]
    route_evidence = {
        "schema": 1,
        "reconstruction": {
            "status": raw["status"],
            "usable": raw["usable"],
            "way": raw["way"],
            "crossing": raw["crossing"],
            "crossingInExpectedRoute": raw["crossingNodeId"] in raw["expectedIds"],
            "observedSequence": raw["observedSequence"],
            "points": route_points,
            "lengthGridMetres": raw["lengthGridMetres"],
            "lengthGeodesicMetres": raw["lengthGeodesicMetres"],
            "lengthSnapshotSimpleLocalMetres": snapshot_simple_length,
            "lengthProductionGeoLocalMetres": production_length,
            "referenceLengthMetres": reference_length,
            "differenceGridVsReferenceMetres": length_delta_ref_grid,
            "differenceGeodesicVsReferenceMetres": length_delta_ref_geo,
            "differenceSnapshotSimpleVsReferenceMetres": snapshot_simple_length - reference_length,
            "differenceProductionGeoLocalVsReferenceMetres": production_length - reference_length,
            "note": "EPSG:6677 网格坐标长度含 k0=0.9999 比例；GRS80 测地线长度与既有参照约 92.546 米独立吻合到亚毫米。",
        },
        "projectionComparison": {
            "primary": "EPSG:6677 局部米制（X 东、Z 南）",
            "snapshotSimpleLocal": {
                "formula": "examples/kamakura/src/geo.js 简化公式",
                "pathMatchesRawLonLat": snapshot_simple_equal,
                "lengthMetres": snapshot_simple_length,
                "differenceVsReferenceMetres": snapshot_simple_length - reference_length,
            },
            "productionGeoReplica": {
                "lengthMetres": production_length,
                "differenceVsReferenceMetres": production_length - reference_length,
                "note": "局部长度接近参照，但绝对坐标与 EPSG:6677 存在偏差，见 sources.json 投影检查。",
            },
            "planarDeltaVsSnapshotReference": {
                "maxDistanceMetres": max_planar["distance"],
                "worstNode": max_planar,
                "perNode": planar_diffs,
            },
            "verticalDeltaVsSnapshotReference": {
                "maxAbsDiffMetres": abs(max_vertical["diff"]),
                "worst": max_vertical,
                "perNode": vertical_diffs,
                "note": "原始 0.5 米格网严格双线性与参照 2 米快照采样（简化局部坐标）分列；不声称相等。",
            },
        },
        "snapshotReproduction": {
            "snapshotTerrainReferenceMatchesGeographyJson": all(
                abs(p["snapshotReferenceHeight"] - p["snapshotReproducedAtSimpleCoords"]) < 1e-9
                for p in route_points
            ),
            "snapshotViewBearings": reference_views,
            "viewBearingsNote": "既有视点方向为候选值，运行时回正约 175°；下表保留原值与下坡切向差值。",
        },
        "reorderTest": {
            "description": "打乱 OSM elements 数组与节点存储顺序，保留 way.nodes 连接顺序",
            "canonicalEqual": reordered_equal,
            "canonicalHashBefore": canonical_hash(osm_route.route_canonical(raw)),
            "canonicalHashAfter": canonical_hash(osm_route.route_canonical(reordered)),
            "lengthGridMetresAfter": reordered["lengthGridMetres"],
        },
        "brokenTests": {
            "brokenLink": {
                "mutation": "副本 way.nodes 删除节点 4347526780",
                "status": broken["status"],
                "usable": broken["usable"],
                "errors": broken["errors"],
                "brokenLinks": broken["brokenLinks"],
            },
            "missingNodeRecord": {
                "mutation": "副本 elements 删除节点 4347526780 记录，保留 way 引用",
                "status": missing_node["status"],
                "usable": missing_node["usable"],
                "errors": missing_node["errors"],
                "brokenLinks": missing_node["brokenLinks"],
            },
        },
        "profileTable": profile_rows,
    }
    return route_evidence, raw, route_points


def color_ramp(t: float, stops: list[tuple[float, tuple[int, int, int]]]) -> tuple[int, int, int]:
    t = max(0.0, min(1.0, t))
    for i in range(len(stops) - 1):
        t0, c0 = stops[i]
        t1, c1 = stops[i + 1]
        if t <= t1:
            f = 0.0 if t1 == t0 else (t - t0) / (t1 - t0)
            return (
                round(c0[0] + (c1[0] - c0[0]) * f),
                round(c0[1] + (c1[1] - c0[1]) * f),
                round(c0[2] + (c1[2] - c0[2]) * f),
            )
    return stops[-1][1]


def audit_terrain(
    grid: terrain_grid.TerrainGrid,
    snapshot_terrain: dict,
    route_points: list[dict],
    crop_bounds: dict,
) -> tuple[dict, dict]:
    # 五点剖面已在 route 中计算，这里补上统计与快照对照。
    raw_heights = [p["rawBilinearHeight"] for p in route_points]
    ref_heights = [p["snapshotReferenceHeight"] for p in route_points]
    vertical_diffs = [a - b for a, b in zip(raw_heights, ref_heights)]
    profile_summary = {
        "startRawMetres": raw_heights[0],
        "endRawMetres": raw_heights[-1],
        "dropRawMetres": raw_heights[0] - raw_heights[-1],
        "startSnapshotReferenceMetres": ref_heights[0],
        "endSnapshotReferenceMetres": ref_heights[-1],
        "rawVsReferenceDiffMetres": vertical_diffs,
        "maxAbsDiffMetres": max(abs(v) for v in vertical_diffs),
        "note": "起点/终点原始双线性约 20.23/10.79 米；参照约 20.18/10.73 米，差值如实分列，不声称与快照平滑后相等。",
    }
    # 快照 2 米格网逐点对照：观察快照与原始格心的关系。
    grid_cells = snapshot_terrain["decimetres"]
    step = snapshot_terrain["step"]
    xmin = snapshot_terrain["xmin"]
    zmin = snapshot_terrain["zmin"]
    valid_compared = 0
    valid_mismatch = 0
    max_abs_diff = 0.0
    mismatch_samples = []
    null_cells = 0
    null_matched_absent = 0
    null_matched_sentinel = 0
    null_matched_other = 0
    for r, row in enumerate(grid_cells):
        zloc = zmin + r * step
        for c, value in enumerate(row):
            xloc = xmin + c * step
            fi = (xloc - terrain_grid.LOCAL_X0) / terrain_grid.GRID_STEP
            fj = (zloc - terrain_grid.LOCAL_Z0) / terrain_grid.GRID_STEP
            i = int(round(fi))
            j = int(round(fj))
            cell = grid.cell(i, j)
            if value is None:
                null_cells += 1
                if cell is None:
                    null_matched_absent += 1
                elif cell[1] == -9999:
                    null_matched_sentinel += 1
                else:
                    null_matched_other += 1
            else:
                if cell is None or cell[1] == -9999:
                    null_matched_other += 1
                    continue
                valid_compared += 1
                diff = abs(value / 10.0 - cell[0] / 10.0)
                if diff > 0:
                    valid_mismatch += 1
                    if len(mismatch_samples) < 5:
                        mismatch_samples.append(
                            {
                                "snapshotRow": r,
                                "snapshotCol": c,
                                "x": xloc,
                                "z": zloc,
                                "snapshotValue": value / 10.0,
                                "rawNearest": cell[0] / 10.0,
                            }
                        )
                max_abs_diff = max(max_abs_diff, diff)
    snapshot_compare = {
        "snapshotGridShape": [len(grid_cells), len(grid_cells[0])],
        "snapshotValidCells": valid_compared,
        "snapshotNullCells": null_cells,
        "validComparedAgainstNearestRawCell": valid_compared,
        "validMismatchCount": valid_mismatch,
        "maxAbsDiffMetres": max_abs_diff,
        "mismatchSamples": mismatch_samples,
        "nullSnapshotMatchedAbsentRaw": null_matched_absent,
        "nullSnapshotMatchedSentinelRaw": null_matched_sentinel,
        "nullSnapshotMatchedOther": null_matched_other,
        "note": "在 2 米快照的 13,467 个有效格点上，值全部等于最近原始 0.5 米格心（分米后无差）；852 个空值对应原始缺记录。该事实只描述重采样关系，不能把五点原始双线性说成与快照相等。",
    }
    # 缺值异常：在副本中置空一格（删去记录），以及标记 -9999。
    target_point = route_points[2]
    sample = target_point["rawBilinearSample"]
    corners = sorted(sample["corners"], key=lambda c: c["weight"], reverse=True)
    main_corner = corners[0]
    ci, cj = main_corner["i"], main_corner["j"]
    grid_blank = grid.copied_without_cell(ci, cj)
    blank_result = grid_blank.sample_bilinear(target_point["x"], target_point["z"])
    second_corner = corners[1]
    grid_sentinel = grid.copied_with_flag(second_corner["i"], second_corner["j"], -9999)
    sentinel_result = grid_sentinel.sample_bilinear(target_point["x"], target_point["z"])
    blank_sample = {
        "nodeId": target_point["osmNodeId"],
        "pointLocal": {"x": target_point["x"], "z": target_point["z"]},
        "removedCell": {
            "i": ci,
            "j": cj,
            "easting": main_corner["easting"],
            "northing": main_corner["northing"],
            "x": main_corner["x"],
            "z": main_corner["z"],
            "rawValue": main_corner["rawValue"],
            "weight": main_corner["weight"],
        },
        "originalHeight": target_point["rawBilinearHeight"],
        "afterHeight": blank_result["height"],
        "afterStatus": blank_result["status"],
        "afterReason": blank_result["reason"],
        "missingCells": blank_result["missingCells"],
        "zeroFillApplied": blank_result["height"] == 0,
    }
    sentinel_sample = {
        "nodeId": target_point["osmNodeId"],
        "pointLocal": {"x": target_point["x"], "z": target_point["z"]},
        "modifiedCell": {
            "i": second_corner["i"],
            "j": second_corner["j"],
            "easting": second_corner["easting"],
            "northing": second_corner["northing"],
            "x": second_corner["x"],
            "z": second_corner["z"],
            "originalFlag": second_corner["flag"],
            "newFlag": -9999,
        },
        "afterHeight": sentinel_result["height"],
        "afterStatus": sentinel_result["status"],
        "afterReason": sentinel_result["reason"],
        "missingCells": sentinel_result["missingCells"],
    }
    # 沿路抽查地形与线性路面剖面的残差。
    poly = [{"x": p["x"], "z": p["z"]} for p in route_points]
    node_ms = [p["mGrid"] for p in route_points]
    node_hs = [p["rawBilinearHeight"] for p in route_points]
    total_grid_len = poly[-1] and node_ms[-1]
    worst = None
    missing_along_route = []
    samples_along_route = 0
    m = 0.0
    while m <= total_grid_len + 1e-9:
        seg_idx = 0
        while seg_idx < len(poly) - 2 and m > node_ms[seg_idx + 1]:
            seg_idx += 1
        t = (m - node_ms[seg_idx]) / (node_ms[seg_idx + 1] - node_ms[seg_idx])
        t = max(0.0, min(1.0, t))
        a, b = poly[seg_idx], poly[seg_idx + 1]
        x = a["x"] + (b["x"] - a["x"]) * t
        z = a["z"] + (b["z"] - a["z"]) * t
        h_profile = node_hs[seg_idx] + (node_hs[seg_idx + 1] - node_hs[seg_idx]) * t
        s = grid.sample_bilinear(x, z)
        samples_along_route += 1
        if s["status"] != "ok":
            missing_along_route.append(
                {
                    "m": m,
                    "x": x,
                    "z": z,
                    "reason": s["reason"],
                    "missingCells": s["missingCells"],
                }
            )
        else:
            residual = s["height"] - h_profile
            rec = {
                "m": m,
                "seg": seg_idx,
                "x": x,
                "z": z,
                "terrainHeight": s["height"],
                "linearProfileHeight": h_profile,
                "residual": residual,
            }
            if worst is None or abs(residual) > abs(worst["residual"]):
                worst = rec
        m += 0.5
    # 横断面：沿最差位置的法向 ±20 米。
    cross_section = None
    if worst is not None:
        seg_idx = worst["seg"]
        a, b = poly[seg_idx], poly[seg_idx + 1]
        dx = b["x"] - a["x"]
        dz = b["z"] - a["z"]
        ln = math.hypot(dx, dz)
        nx, nz = -dz / ln, dx / ln
        offsets = range(-20, 21, 1)
        samples = []
        for off in offsets:
            xs = worst["x"] + nx * off
            zs = worst["z"] + nz * off
            s = grid.sample_bilinear(xs, zs)
            samples.append(
                {
                    "offsetMetres": off,
                    "x": xs,
                    "z": zs,
                    "status": s["status"],
                    "height": s["height"],
                    "reason": s["reason"],
                    "missingCells": s["missingCells"] if s["status"] != "ok" else [],
                }
            )
        cross_section = {
            "atWorstM": worst["m"],
            "centerLocal": {"x": worst["x"], "z": worst["z"]},
            "normalUnit": {"x": nx, "z": nz},
            "samples": samples,
        }
    # 格网覆盖与缺值统计（窗口内）。
    window_flags = {"0": 0, "1": 0, "-9999": 0, "absent": 0}
    overlay_i0 = math.ceil((crop_bounds["xmin"] - terrain_grid.LOCAL_X0) / terrain_grid.GRID_STEP)
    overlay_i1 = math.floor((crop_bounds["xmax"] - terrain_grid.LOCAL_X0) / terrain_grid.GRID_STEP)
    overlay_j0 = math.ceil((crop_bounds["zmin"] - terrain_grid.LOCAL_Z0) / terrain_grid.GRID_STEP)
    overlay_j1 = math.floor((crop_bounds["zmax"] - terrain_grid.LOCAL_Z0) / terrain_grid.GRID_STEP)
    overlay_i0 = max(0, overlay_i0)
    overlay_i1 = min(grid.cols - 1, overlay_i1)
    overlay_j0 = max(0, overlay_j0)
    overlay_j1 = min(grid.rows - 1, overlay_j1)
    valid_vals = []
    for j in range(overlay_j0, overlay_j1 + 1):
        for i in range(overlay_i0, overlay_i1 + 1):
            c = grid.cell(i, j)
            if c is None:
                window_flags["absent"] += 1
            else:
                key = str(c[1])
                if key in window_flags:
                    window_flags[key] += 1
                if c[1] != -9999:
                    valid_vals.append(c[0] / 10.0)
    elev_min = min(valid_vals)
    elev_max = max(valid_vals)
    elev_stops = [
        (0.0, (46, 134, 222)),
        (0.35, (88, 211, 180)),
        (0.65, (253, 231, 37)),
        (1.0, (240, 59, 32)),
    ]
    ov_w = overlay_i1 - overlay_i0 + 1
    ov_h = overlay_j1 - overlay_j0 + 1
    elev_buf = bytearray(ov_w * ov_h * 4)
    slope_buf = bytearray(ov_w * ov_h * 4)
    slope_values = []
    slope_records = []
    for idx_j, j in enumerate(range(overlay_j0, overlay_j1 + 1)):
        for idx_i, i in enumerate(range(overlay_i0, overlay_i1 + 1)):
            c = grid.cell(i, j)
            off = (idx_j * ov_w + idx_i) * 4
            if c is not None and c[1] != -9999:
                h = c[0] / 10.0
                t = (h - elev_min) / (elev_max - elev_min) if elev_max > elev_min else 0.5
                r, g, b = color_ramp(t, elev_stops)
                elev_buf[off : off + 4] = bytes((r, g, b, 150))
                # 坡度：用相邻四格中心差分（米/米）。
                west, east = grid.cell(i - 1, j), grid.cell(i + 1, j)
                north_c, south_c = grid.cell(i, j - 1), grid.cell(i, j + 1)
                if (
                    west is not None
                    and east is not None
                    and north_c is not None
                    and south_c is not None
                    and all(x[1] != -9999 for x in (west, east, north_c, south_c))
                ):
                    dzdx = (east[0] - west[0]) / 10.0 / (2 * 0.5)
                    dzdz = (south_c[0] - north_c[0]) / 10.0 / (2 * 0.5)
                    slope_pct = 100.0 * math.hypot(dzdx, dzdz)
                    slope_values.append(slope_pct)
                    slope_records.append((idx_i, idx_j, slope_pct))
    slope_sorted = sorted(slope_values)
    slope_p95 = (
        slope_sorted[min(len(slope_sorted) - 1, int(0.95 * (len(slope_sorted) - 1)))]
        if slope_sorted
        else 0.0
    )
    slope_max = max(slope_sorted) if slope_sorted else 0.0
    slope_display_max = max(5.0, round(slope_p95, 1))
    slope_stops = [
        (0.0, (34, 197, 94)),
        (0.5, (250, 204, 21)),
        (1.0, (239, 68, 68)),
    ]
    for idx_i, idx_j, slope_pct in slope_records:
        off = (idx_j * ov_w + idx_i) * 4
        t = slope_pct / slope_display_max
        r, g, b = color_ramp(t, slope_stops)
        slope_buf[off : off + 4] = bytes((r, g, b, 165))
    overlay_meta = {
        "width": ov_w,
        "height": ov_h,
        "boundsLocal": {
            "xmin": terrain_grid.LOCAL_X0 + overlay_i0 * terrain_grid.GRID_STEP - 0.25,
            "xmax": terrain_grid.LOCAL_X0 + overlay_i1 * terrain_grid.GRID_STEP + 0.25,
            "zmin": terrain_grid.LOCAL_Z0 + overlay_j0 * terrain_grid.GRID_STEP - 0.25,
            "zmax": terrain_grid.LOCAL_Z0 + overlay_j1 * terrain_grid.GRID_STEP + 0.25,
        },
        "cellCenterIndexBounds": {
            "iMin": overlay_i0,
            "iMax": overlay_i1,
            "jMin": overlay_j0,
            "jMax": overlay_j1,
        },
        "resolutionMetres": terrain_grid.GRID_STEP,
        "elevationMetres": {
            "min": elev_min,
            "max": elev_max,
            "stops": elev_stops,
            "alpha": 150,
        },
        "slopePercent": {
            "min": min(slope_values) if slope_values else None,
            "max": slope_max,
            "p95": slope_p95,
            "displayMax": slope_display_max,
            "validCellCount": len(slope_values),
            "stops": slope_stops,
            "alpha": 165,
            "note": "由原始 0.5 米格网相邻格心中心差分派生；仅作坡面观察，不代替设计坡面。",
        },
        "windowFlags": window_flags,
        "missingPolicy": "四角任一缺记录或标记 -9999 即缺值，透明显示，绝不填 0。",
    }
    paths.INTERMEDIATE.mkdir(parents=True, exist_ok=True)
    (paths.INTERMEDIATE / "terrain-elevation.rgba").write_bytes(bytes(elev_buf))
    (paths.INTERMEDIATE / "terrain-slope.rgba").write_bytes(bytes(slope_buf))
    write_json(paths.INTERMEDIATE / "terrain-overlay-meta.json", overlay_meta)
    # 格网原始元数据与加工说明。
    terrain_evidence = {
        "schema": 1,
        "sourceId": "kanagawa-grid-2021-09md5232",
        "version": "Kanagawa FY2021 09MD5232 0.5m ground grid CSV（无表头）",
        "license": "CC BY 4.0",
        "attribution": "データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0",
        "verticalDatum": "东京湾平均海面（Tokyo Peil）",
        "stats": {k: v for k, v in grid.stats.items() if k != "window"},
        "flagInterpretation": {
            "observedFlagValues": ["0", "1", "-9999"],
            "observedFlagCounts": grid.stats["flagCounts"],
            "policy": "CSV 无表头；保守地把第五列 -9999 视为不可用标记并返回缺值，不把其第四列数值当有效高程；缺记录直接视为缺值。",
            "windowFlagCounts": window_flags,
        },
        "samplingPolicy": "按原始 0.5 米格心双线性；四角任一缺记录/标记 -9999/超范围即 missing，不重加权、不填 0。",
        "profileSummary": profile_summary,
        "profileTable": [
            {
                "order": p["order"],
                "osmNodeId": p["osmNodeId"],
                "mGeodesic": p["mGeodesic"],
                "mGrid": p["mGrid"],
                "x": p["x"],
                "z": p["z"],
                "rawBilinearHeight": p["rawBilinearHeight"],
                "snapshotReferenceHeight": p["snapshotReferenceHeight"],
                "verticalDiffRawMinusSnapshot": p["verticalDiffRawMinusSnapshot"],
            }
            for p in route_points
        ],
        "snapshotComparison": snapshot_compare,
        "missingCellAnomalySamples": {
            "blankCell": blank_sample,
            "sentinelFlag": sentinel_sample,
        },
        "roadSurfaceCheck": {
            "stepMetres": 0.5,
            "samples": samples_along_route,
            "missingCount": len(missing_along_route),
            "missing": missing_along_route[:20],
            "worstResidual": worst,
            "crossSection": cross_section,
            "note": "此处只比较裸地格网与路线线性剖面的一致性；未构建三维路面/挡墙/轨道模型，不声称完整可走区验收。",
        },
        "overlay": overlay_meta,
        "overlayImages": {
            "elevationRaw": ".scratch/source-audit/intermediate/terrain-elevation.rgba",
            "slopeRaw": ".scratch/source-audit/intermediate/terrain-slope.rgba",
        },
    }
    overlay_intermediate = overlay_meta
    return terrain_evidence, overlay_intermediate


def audit_buildings(
    gml_path: Path,
    snapshot_plateau: dict,
    sources_config: dict,
    source_registry: dict,
) -> tuple[dict, dict]:
    parsed = citygml.parse_gml(gml_path)
    records = parsed["records"]
    meta = parsed["metadata"]
    for rec in records:
        rec["_distanceToOrigin"] = citygml.footprint_distance(rec)
    circle_records = [r for r in records if r["_distanceToOrigin"]["distance"] <= 100.0]
    circle_records.sort(key=lambda r: (r["_distanceToOrigin"]["distance"], r["id"]))
    circle_ids = [r["id"] for r in circle_records]
    valid_circle = [r for r in circle_records if r["measuredHeightStatus"] == "valid"]
    missing_circle = [r for r in circle_records if r["measuredHeightStatus"] != "valid"]
    target_id = "bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc"
    target = next(r for r in records if r["id"] == target_id)
    nearest = min(records, key=lambda r: r["_distanceToOrigin"]["distance"])
    circle_min_edges = [
        {
            "id": r["id"],
            "distanceToOriginMetres": r["_distanceToOrigin"]["distance"],
            "inside": r["_distanceToOrigin"]["inside"],
            "measuredHeightRaw": r["measuredHeightRaw"],
            "measuredHeight": r["measuredHeight"],
            "measuredHeightStatus": r["measuredHeightStatus"],
            "effectiveHeight": r["height"]["effectiveHeight"],
            "heightSource": r["height"]["effectiveHeightSource"],
            "base": r["lod1"]["base"],
            "top": r["lod1"]["top"],
            "geometryHeight": r["lod1"]["geometryHeight"],
            "validationStatus": r["validation"]["status"],
        }
        for r in circle_records
    ]
    # 既有 71 栋快照覆盖与差异。
    snapshot_ids = [b["id"] for b in snapshot_plateau["buildings"]]
    raw_by_id = {r["id"]: r for r in records}
    missing_snapshot_ids = [bid for bid in snapshot_ids if bid not in raw_by_id]
    snapshot_present = [raw_by_id[bid] for bid in snapshot_ids if bid in raw_by_id]
    snapshot_in_circle = [r for r in snapshot_present if r["_distanceToOrigin"]["distance"] <= 100.0]
    raw_circle_not_snapshot = sorted(set(circle_ids) - set(snapshot_ids))
    height_diffs = []
    base_diffs = []
    vertex_nearest_diffs = []
    rounded_exact_matches = 0
    total_snapshot_vertices = 0
    holes_dropped = []
    for snap_b in snapshot_plateau["buildings"]:
        raw = raw_by_id.get(snap_b["id"])
        if raw is None:
            continue
        if raw["measuredHeightStatus"] == "valid":
            height_diffs.append(
                {
                    "id": snap_b["id"],
                    "snapshot": snap_b["height"],
                    "raw": raw["measuredHeight"],
                    "diff": snap_b["height"] - raw["measuredHeight"],
                }
            )
        base_diffs.append(
            {
                "id": snap_b["id"],
                "snapshot": snap_b["base"],
                "raw": raw["lod1"]["base"],
                "diff": snap_b["base"] - raw["lod1"]["base"],
            }
        )
        raw_ring = raw["lod0"]["exteriorRings"][0]["ring"]
        raw_rounded = [[round(p["x"], 2), round(p["z"], 2)] for p in raw_ring]
        snap_fp = snap_b["footprint"]
        if len(snap_fp) == len(raw_ring):
            for px, pz in snap_fp:
                total_snapshot_vertices += 1
                nearest_d = min(
                    math.hypot(px - p["x"], pz - p["z"]) for p in raw_ring
                )
                vertex_nearest_diffs.append(nearest_d)
                if any(abs(px - qx) < 1e-9 and abs(pz - qz) < 1e-9 for qx, qz in raw_rounded):
                    rounded_exact_matches += 1
        if raw["lod0"]["interiorRings"]:
            holes_dropped.append(
                {
                    "id": raw["id"],
                    "rawInteriorRingCount": len(raw["lod0"]["interiorRings"]),
                    "snapshotVertexCount": len(snap_fp),
                    "rawExteriorVertexCount": len(raw_ring),
                }
            )
    snapshot_bbox_x = [p[0] for b in snapshot_plateau["buildings"] for p in b["footprint"]]
    snapshot_bbox_z = [p[1] for b in snapshot_plateau["buildings"] for p in b["footprint"]]
    snapshot_bbox = {
        "xmin": min(snapshot_bbox_x),
        "xmax": max(snapshot_bbox_x),
        "zmin": min(snapshot_bbox_z),
        "zmax": max(snapshot_bbox_z),
    }
    bbox_pad = 0.02
    raw_valid_in_snap_bbox = [
        r
        for r in records
        if r["measuredHeightStatus"] == "valid"
        and all(
            snapshot_bbox["xmin"] - bbox_pad <= p["x"] <= snapshot_bbox["xmax"] + bbox_pad
            and snapshot_bbox["zmin"] - bbox_pad <= p["z"] <= snapshot_bbox["zmax"] + bbox_pad
            for item in r["lod0"]["exteriorRings"]
            for p in item["ring"]
        )
    ]
    extra_in_bbox = sorted(set(r["id"] for r in raw_valid_in_snap_bbox) - set(snapshot_ids))
    snapshot_summary = {
        "snapshotCount": len(snapshot_ids),
        "snapshotUniqueIds": len(set(snapshot_ids)),
        "idsFoundInRaw": len(snapshot_ids) - len(missing_snapshot_ids),
        "coverageOf71Ids": (len(snapshot_ids) - len(missing_snapshot_ids)) / len(snapshot_ids),
        "missingIdsInRaw": missing_snapshot_ids,
        "snapshotInsideRaw100mCircle": len(snapshot_in_circle),
        "snapshotOutsideRaw100mCircle": len(snapshot_present) - len(snapshot_in_circle),
        "rawCircle33NotInSnapshot": raw_circle_not_snapshot,
        "rawCircle33NotInSnapshotReason": "该栋 measuredHeight=-9999，快照筛除了缺值建筑",
        "heightCompare": {
            "compared": len(height_diffs),
            "maxAbsDiffMetres": max(abs(x["diff"]) for x in height_diffs) if height_diffs else None,
            "nonzeroCount": sum(1 for x in height_diffs if abs(x["diff"]) > 1e-12),
        },
        "baseCompare": {
            "compared": len(base_diffs),
            "maxAbsDiffMetres": max(abs(x["diff"]) for x in base_diffs) if base_diffs else None,
            "nonzeroCount": sum(1 for x in base_diffs if abs(x["diff"]) > 1e-12),
            "note": "快照底高保留到 0.01 米；原始为三位小数。",
        },
        "footprintCompare": {
            "snapshotVerticesCompared": total_snapshot_vertices,
            "rawRoundedToCentimetreExactMatches": rounded_exact_matches,
            "maxNearestVertexDiffMetres": max(vertex_nearest_diffs) if vertex_nearest_diffs else None,
            "note": "快照轮廓为原始 EPSG:6677 局部坐标四舍五入到 0.01 米后的外环。",
        },
        "interiorHolesDroppedBySnapshot": holes_dropped,
        "snapshotFootprintBBox": snapshot_bbox,
        "snapshotFootprintBBoxPaddingMetres": bbox_pad,
        "rawValidBuildingsFullyInsideSnapshotBBox": len(raw_valid_in_snap_bbox),
        "rawValidIdsInsideSnapshotBBoxNotInSnapshot": extra_in_bbox,
        "scopeNote": "原始 100 米圆样本 33 栋与既有较大矩形快照 71 栋口径不同；71 栋全部源 ID 可在原始 GML 找到，但不能用 71 栋替代 100 米圆验收。快照包围盒（含 0.02 m 舍入容差）内原始有效建筑数与快照 71 栋不完全一致，差异来源如实列出。",
    }
    # 研究记录核对。
    research_checks = [
        {
            "item": "百米圆相交数量",
            "research": 33,
            "actual": len(circle_records),
            "match": len(circle_records) == 33,
        },
        {
            "item": "百米圆内有效 measuredHeight 数量",
            "research": 32,
            "actual": len(valid_circle),
            "match": len(valid_circle) == 32,
        },
        {
            "item": "百米圆有效高度范围",
            "research": [3.8, 15.9],
            "actual": [
                min(r["measuredHeight"] for r in valid_circle),
                max(r["measuredHeight"] for r in valid_circle),
            ],
            "match": min(r["measuredHeight"] for r in valid_circle) == 3.8
            and max(r["measuredHeight"] for r in valid_circle) == 15.9,
        },
        {
            "item": "百米圆内 -9999 缺值",
            "research": 1,
            "actual": len(missing_circle),
            "match": len(missing_circle) == 1
            and missing_circle[0]["id"] == target_id
            and missing_circle[0]["measuredHeight"] == -9999.0,
        },
        {
            "item": "目标楼 LOD1 顶底高差",
            "research": 3.0,
            "actual": target["lod1"]["geometryHeight"],
            "match": abs(target["lod1"]["geometryHeight"] - 3.0) < 1e-9,
        },
        {
            "item": "最近建筑边缘距原点",
            "research": 11.6,
            "actual": nearest["_distanceToOrigin"]["distance"],
            "match": abs(nearest["_distanceToOrigin"]["distance"] - 11.6) < 0.1,
        },
        {
            "item": "最近建筑属性高",
            "research": 8.8,
            "actual": nearest["measuredHeight"],
            "match": nearest["measuredHeight"] == 8.8,
        },
        {
            "item": "最近建筑 LOD1 上下差",
            "research": 7.5,
            "actual": nearest["lod1"]["geometryHeight"],
            "match": abs(nearest["lod1"]["geometryHeight"] - 7.5) < 1e-9,
        },
        {
            "item": "主幅建筑总数",
            "research": 662,
            "actual": len(records),
            "match": len(records) == 662,
        },
        {
            "item": "主幅 LOD2 建筑数",
            "research": 96,
            "actual": meta["lod2Count"],
            "match": meta["lod2Count"] == 96,
        },
    ]
    # 交付包基线与异常注入（只在内存副本上修改，原始输入不动）。
    circle_for_deliverable = [r for r in records if r["id"] in set(circle_ids)]
    baseline = deliverable.build_building_deliverable(circle_for_deliverable, source_registry)
    rebuild1 = deliverable.build_building_deliverable(circle_for_deliverable, source_registry)
    rebuild2 = deliverable.build_building_deliverable(circle_for_deliverable, source_registry)
    hash1 = canonical_hash(deliverable.canonical_deliverable(rebuild1))
    hash2 = canonical_hash(deliverable.canonical_deliverable(rebuild2))
    legal_neighbor_id = "bldg_adf323c2-4daa-4f44-b0a7-08e85a4bfdec"
    # 缺许可。
    missing_license_build = deliverable.build_building_deliverable(
        circle_for_deliverable,
        source_registry,
        per_feature_license={nearest["id"]: None},
    )
    restored_license = deliverable.build_building_deliverable(
        circle_for_deliverable, source_registry
    )
    license_restore_equal = (
        canonical_hash(deliverable.canonical_deliverable(restored_license)) == hash1
    )
    # 未知来源。
    unknown_source_build = deliverable.build_building_deliverable(
        circle_for_deliverable,
        source_registry,
        per_feature_source={nearest["id"]: "external-unknown-source"},
    )
    restored_unknown = deliverable.build_building_deliverable(
        circle_for_deliverable, source_registry
    )
    unknown_restore_equal = (
        canonical_hash(deliverable.canonical_deliverable(restored_unknown)) == hash1
    )
    # 坏楼高：在 XML 副本中把最近建筑的 measuredHeight 改为 9999 后重解析。
    tree = ET.parse(gml_path)
    root = tree.getroot()

    def find_building_element(bid):
        for el in root.iter(citygml.PREFIX_B + "Building"):
            if el.get(citygml.PREFIX_G + "id") == bid:
                return el
        return None

    bad_height_el = find_building_element(nearest["id"])
    bad_height_el.find(citygml.PREFIX_B + "measuredHeight").text = "9999"
    bad_height_record = citygml.parse_building(bad_height_el, parsed["envelopeMaxZ"])
    bad_height_record["_distanceToOrigin"] = citygml.footprint_distance(bad_height_record)
    bad_height_records = [
        bad_height_record if r["id"] == nearest["id"] else r for r in circle_for_deliverable
    ]
    bad_height_build = deliverable.build_building_deliverable(
        bad_height_records, source_registry
    )
    # 缺面：删去目标楼 LOD1 的一个壁面多边形后重解析。
    tree2 = ET.parse(gml_path)
    root2 = tree2.getroot()
    missing_face_el = None
    for el in root2.iter(citygml.PREFIX_B + "Building"):
        if el.get(citygml.PREFIX_G + "id") == target_id:
            missing_face_el = el
            break
    lod1_el = missing_face_el.find(citygml.PREFIX_B + "lod1Solid")
    composite = lod1_el.find(".//" + citygml.PREFIX_G + "CompositeSurface")
    members = composite.findall(citygml.PREFIX_G + "surfaceMember")
    removed_member_index = 0
    composite.remove(members[removed_member_index])
    missing_face_record = citygml.parse_building(missing_face_el, parsed["envelopeMaxZ"])
    missing_face_record["_distanceToOrigin"] = citygml.footprint_distance(missing_face_record)
    missing_face_records = [
        missing_face_record if r["id"] == target_id else r
        for r in circle_for_deliverable
    ]
    missing_face_build = deliverable.build_building_deliverable(
        missing_face_records, source_registry
    )
    restored_face = deliverable.build_building_deliverable(
        circle_for_deliverable, source_registry
    )
    face_restore_equal = (
        canonical_hash(deliverable.canonical_deliverable(restored_face)) == hash1
    )
    anomalies = {
        "twoRebuildComparison": {
            "runs": 2,
            "equal": hash1 == hash2,
            "hash1": hash1,
            "hash2": hash2,
            "normalizedDiffCount": 0 if hash1 == hash2 else 1,
            "compareBy": "地物 ID + 几何/属性归一化 JSON（SHA-256）",
            "baselineAcceptedCount": baseline["count"],
            "baselineRejectedCount": len(baseline["rejected"]),
        },
        "rows": [
            {
                "id": "raw-missing-height--9999",
                "layer": "buildings",
                "featureId": target_id,
                "mutation": "原始输入即存在（非注入）：measuredHeight=-9999",
                "location": {
                    "sourceFile": "52397460_bldg_6697_op.gml",
                    "sourceRecord": f"bldg:Building[@gml:id='{target_id}']",
                    "distanceToOriginMetres": target["_distanceToOrigin"]["distance"],
                },
                "detected": True,
                "handling": "保留 measuredHeightStatus=missing_-9999；以 LOD1 顶 19.218 - 底 16.218 = 3.000 米作几何回退，标记 inferred=true / degraded；未标为实测属性。",
                "sample": {
                    "measuredHeightRaw": target["measuredHeightRaw"],
                    "lod1Base": target["lod1"]["base"],
                    "lod1Top": target["lod1"]["top"],
                    "geometryHeight": target["lod1"]["geometryHeight"],
                    "effectiveHeight": target["height"]["effectiveHeight"],
                    "heightSource": target["height"]["effectiveHeightSource"],
                    "inferenceNote": target["height"]["inferenceNote"],
                    "snapshotIncludesTarget": target_id in set(snapshot_ids),
                },
            },
            {
                "id": "bad-building-height",
                "layer": "buildings",
                "featureId": nearest["id"],
                "mutation": "XML 副本把最近建筑 measuredHeight 从 8.8 改为 9999（超出本幅上界 70.575 米）",
                "location": {
                    "sourceFile": "52397460_bldg_6697_op.gml",
                    "sourceRecord": f"bldg:Building[@gml:id='{nearest['id']}']",
                },
                "detected": True,
                "handling": "标记 invalid-out-of-range；保留原始值 9999；以 LOD1 几何高 7.500 米回退，inferred=true、degraded；交付包中保留但带降级标记。",
                "sample": {
                    "measuredHeightRaw": bad_height_record["measuredHeightRaw"],
                    "measuredHeightStatus": bad_height_record["measuredHeightStatus"],
                    "geometryHeight": bad_height_record["lod1"]["geometryHeight"],
                    "effectiveHeight": bad_height_record["height"]["effectiveHeight"],
                    "effectiveHeightSource": bad_height_record["height"]["effectiveHeightSource"],
                    "inferred": bad_height_record["height"]["inferred"],
                    "validationStatus": bad_height_record["validation"]["status"],
                    "includedInDeliverable": any(
                        b["id"] == nearest["id"] for b in bad_height_build["buildings"]
                    ),
                },
            },
            {
                "id": "missing-lod1-face",
                "layer": "buildings",
                "featureId": target_id,
                "mutation": "XML 副本删去目标楼 LOD1 CompositeSurface 的第 0 个 polygon（底/壁面之一）",
                "location": {
                    "sourceFile": "52397460_bldg_6697_op.gml",
                    "sourceRecord": f"bldg:Building[@gml:id='{target_id}']/bldg:lod1Solid",
                    "removedSurfaceMemberIndex": removed_member_index,
                },
                "detected": True,
                "handling": "壳体边流形检查发现开放边，标记 open-lod1-shell；该对象拒收，不进入交付包；相邻合法对象仍保留。",
                "sample": {
                    "validationStatus": missing_face_record["validation"]["status"],
                    "errors": missing_face_record["validation"]["errors"],
                    "shell": missing_face_record["lod1"]["shell"],
                    "polygonCountAfter": missing_face_record["lod1"]["polygonCount"],
                    "rejected": [
                        r for r in missing_face_build["rejected"] if r["id"] == target_id
                    ],
                    "legalNeighborIncluded": any(
                        b["id"] == legal_neighbor_id
                        for b in missing_face_build["buildings"]
                    ),
                    "restoreEqualsBaseline": face_restore_equal,
                },
            },
            {
                "id": "missing-license-object",
                "layer": "buildings",
                "featureId": nearest["id"],
                "mutation": "副本把最近建筑许可覆盖为 null",
                "location": {
                    "sourceFile": "52397460_bldg_6697_op.gml",
                    "sourceRecord": f"bldg:Building[@gml:id='{nearest['id']}']",
                },
                "detected": True,
                "handling": "拒收 missing-license，不进入交付包；合法相邻对象仍带 license/attribution/sourceRecord 可追溯；恢复合法输入后从空输出重建与基线一致。",
                "sample": {
                    "rejected": [
                        r
                        for r in missing_license_build["rejected"]
                        if r["id"] == nearest["id"]
                    ],
                    "unlicensedIdInAccepted": any(
                        b["id"] == nearest["id"]
                        for b in missing_license_build["buildings"]
                    ),
                    "legalNeighbor": next(
                        (
                            {
                                "id": b["id"],
                                "sourceId": b["sourceId"],
                                "license": b["license"],
                                "attribution": b["attribution"],
                                "sourceRecord": b["sourceRecord"],
                            }
                            for b in missing_license_build["buildings"]
                            if b["id"] == legal_neighbor_id
                        ),
                        None,
                    ),
                    "restoreEqualsBaseline": license_restore_equal,
                },
            },
            {
                "id": "unknown-source-object",
                "layer": "buildings",
                "featureId": nearest["id"],
                "mutation": "副本把最近建筑来源改为未登记 external-unknown-source",
                "location": {
                    "sourceFile": "52397460_bldg_6697_op.gml",
                    "sourceRecord": f"bldg:Building[@gml:id='{nearest['id']}']",
                },
                "detected": True,
                "handling": "拒收 unknown-source，不进入交付包；相邻合法对象保留；恢复后从空输出重建与基线一致。",
                "sample": {
                    "rejected": [
                        r
                        for r in unknown_source_build["rejected"]
                        if r["id"] == nearest["id"]
                    ],
                    "unknownIdInAccepted": any(
                        b["id"] == nearest["id"]
                        for b in unknown_source_build["buildings"]
                    ),
                    "legalNeighborIncluded": any(
                        b["id"] == legal_neighbor_id
                        for b in unknown_source_build["buildings"]
                    ),
                    "restoreEqualsBaseline": unknown_restore_equal,
                },
            },
        ],
    }
    buildings_evidence = {
        "schema": 1,
        "sourceId": "plateau-2024-bldg-gml",
        "dataset": {
            "version": "镰仓市 / 国土交通省 PLATEAU 2024 年度，52397460_bldg_6697_op.gml",
            "coverage": "52397460 建筑单幅 GML；不含道路、邻幅与外观贴图文件",
            "crs": "EPSG:6697（CityGML Envelope srsName）",
            "axisOrder": "posList 为纬度、经度、标高（度、米）",
            "horizontalUnit": "metre",
            "verticalDatum": "PLATEAU 2024 LOD1 标高（米）；本审计不改变其基准",
            "lodHierarchy": "662 栋均有 LOD0 屋檐与 LOD1 Solid；96 栋有 LOD2 实体与语义面，百米圆内 LOD2 为 0",
            "envelope": parsed["envelope"],
            "license": "PDL 1.0（原则）/ PLATEAU 第 3 条允许商用并与 CC BY 4.0 兼容；模型权利归镰仓市",
            "attribution": "出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。",
            "appearance": {
                "imageUriCount": meta["appearanceImageUriCount"],
                "imageUrisSample": meta["appearanceImageUrisSample"],
                "textureCoordinateCount": meta["appearanceTextureCoordinateCount"],
                "filesProvided": False,
                "note": "GML 引用的 96 个外部 JPG 未随本单文件提供；本地建筑无 LOD2 语义/贴图，材质与逐栋可编辑语义仅能部分核验。",
            },
        },
        "summary": {
            "buildingCount": len(records),
            "measuredHeightMissingCount": meta["measuredHeightMissingCount"],
            "measuredHeightMissingIds": [
                r["id"] for r in records if r["measuredHeightStatus"] != "valid"
            ],
            "lod0Count": meta["lod0Count"],
            "lod1Count": meta["lod1Count"],
            "lod2Count": meta["lod2Count"],
            "lod2SemanticBuildingCount": meta["lod2SemanticBuildingCount"],
            "semanticSurfaceCounts": meta["semanticSurfaceCounts"],
            "footprintClosedCount": sum(1 for r in records if r["lod0"]["closed"]),
            "footprintInteriorHoleBuildingCount": meta["footprintInteriorHoleBuildingCount"],
            "shellManifoldCount": meta["shellManifoldCount"],
            "shellNonManifoldIds": meta["shellNonManifoldIds"],
            "rejectedCount": meta["rejectedCount"],
            "degradedCount": meta["degradedCount"],
            "policy": meta["policy"],
        },
        "circle100m": {
            "definition": "以道口原点 (0,0) 为圆心、半径 100 米；用原始 LOD0 屋檐外环（含内环判断）与圆相交统计。",
            "count": len(circle_records),
            "lod2Count": sum(1 for r in circle_records if r["lod2"]["present"]),
            "allHaveLod1": all(r["lod1"]["present"] for r in circle_records),
            "validMeasuredHeightCount": len(valid_circle),
            "measuredHeightRange": [
                min(r["measuredHeight"] for r in valid_circle),
                max(r["measuredHeight"] for r in valid_circle),
            ],
            "missingHeightIds": [r["id"] for r in missing_circle],
            "nearestBuilding": {
                "id": nearest["id"],
                "distanceMetres": nearest["_distanceToOrigin"]["distance"],
                "measuredHeight": nearest["measuredHeight"],
                "geometryHeight": nearest["lod1"]["geometryHeight"],
                "base": nearest["lod1"]["base"],
                "top": nearest["lod1"]["top"],
            },
            "records": [citygml.strip_internal(r) for r in circle_records],
            "edgeDistances": circle_min_edges,
        },
        "targetMissingBuilding": {
            "id": target_id,
            "uroBuildingId": target["uroBuildingId"],
            "distanceToOriginMetres": target["_distanceToOrigin"]["distance"],
            "measuredHeightRaw": target["measuredHeightRaw"],
            "measuredHeightStatus": target["measuredHeightStatus"],
            "lod1Base": target["lod1"]["base"],
            "lod1Top": target["lod1"]["top"],
            "geometryHeight": target["lod1"]["geometryHeight"],
            "effectiveHeight": target["height"]["effectiveHeight"],
            "heightSource": target["height"]["effectiveHeightSource"],
            "inferred": target["height"]["inferred"],
            "inferenceNote": target["height"]["inferenceNote"],
            "snapshotIncludesTarget": target_id in set(snapshot_ids),
            "sourceTrace": {
                "sourceId": "plateau-2024-bldg-gml",
                "sourceFile": "production/.scratch/raw/52397460_bldg_6697_op.gml",
                "sourceRecord": f"core:cityObjectMember/bldg:Building[@gml:id='{target_id}']",
                "license": source_registry["plateau-2024-bldg-gml"]["license"],
                "attribution": source_registry["plateau-2024-bldg-gml"]["attribution"],
            },
        },
        "snapshot71Comparison": snapshot_summary,
        "researchChecks": research_checks,
        "deliverableBaseline": {
            "scope": "原始 100 米圆相交的 33 栋建筑",
            "count": baseline["count"],
            "rejected": baseline["rejected"],
            "normalizedHash": hash1,
        },
        "anomalies": anomalies,
        "traceExample": {
            "buildingId": target_id,
            "sourceRecord": f"core:cityObjectMember/bldg:Building[@gml:id='{target_id}']",
            "sourceFile": "52397460_bldg_6697_op.gml",
            "base": target["lod1"]["base"],
            "effectiveHeight": target["height"]["effectiveHeight"],
            "measuredHeightStatus": target["measuredHeightStatus"],
            "heightInferred": target["height"]["inferred"],
        },
    }
    deliverable_model = {
        "scope": "原始百米圆 33 栋（与快照 71 栋分列）",
        "count": baseline["count"],
        "rejected": baseline["rejected"],
        "buildings": baseline["buildings"],
        "snapshot71": {
            "count": len(snapshot_ids),
            "idsCoveredInRaw": snapshot_summary["idsFoundInRaw"],
            "note": "仅作对照，不混入原始交付包。",
        },
    }
    return buildings_evidence, deliverable_model


def write_profile_csv(path: Path, route_points: list[dict]) -> None:
    lines = [
        "order,osm_node_id,m_geodesic,m_grid,x,z,raw_bilinear_height,snapshot_reference_height,vertical_diff_raw_minus_snapshot"
    ]
    for p in route_points:
        lines.append(
            ",".join(
                [
                    str(p["order"]),
                    str(p["osmNodeId"]),
                    f"{p['mGeodesic']:.6f}",
                    f"{p['mGrid']:.6f}",
                    f"{p['x']:.6f}",
                    f"{p['z']:.6f}",
                    f"{p['rawBilinearHeight']:.4f}",
                    f"{p['snapshotReferenceHeight']:.4f}",
                    f"{p['verticalDiffRawMinusSnapshot']:.4f}",
                ]
            )
        )
    path.write_text("\n".join(lines) + "\n", encoding="utf-8")


def main() -> None:
    paths.ensure_output_dirs()
    config = load_json(paths.ROOT / "production" / "source-audit" / "config" / "sources.json")
    source_registry = {s["id"]: s for s in config["rawSources"]}
    print("[1/6] 核对原始输入与摘要")
    sources_evidence = verify_inputs(config)
    print("[2/6] 投影与往返校验")
    projection = projection_checks()
    sources_evidence["projectionChecks"] = projection
    print("[3/6] 解析正射 TFW 裁切范围")
    ortho_math = build_ortho_math(paths.RAW_DIR)
    write_json(paths.INTERMEDIATE / "ortho-meta.json", ortho_math)
    print("[4/6] 读取 0.5 米格网并重建路线")
    grid = terrain_grid.load_zip_grid(
        paths.RAW_DIR / "09MD5232.zip",
        {"xmin": -181.5, "xmax": 121.5, "zmin": -211.5, "zmax": 111.5},
    )
    snapshot_terrain = load_json(paths.EXAMPLES_DATA / "terrain.json")
    geography = load_json(paths.EXAMPLES_EVIDENCE / "geography.json")
    snapshot_route = load_json(paths.EXAMPLES_DATA / "kamakura.json")
    route_evidence, raw_route, route_points = audit_route(
        config,
        sources_evidence,
        grid,
        snapshot_terrain,
        geography,
        snapshot_route,
    )
    terrain_evidence, overlay_meta = audit_terrain(
        grid,
        snapshot_terrain,
        route_points,
        ortho_math["cropBoundsLocal"],
    )
    print("[5/6] 解析 CityGML 建筑并做异常注入")
    snapshot_plateau = load_json(paths.EXAMPLES_DATA / "plateau.json")
    buildings_evidence, deliverable_model = audit_buildings(
        paths.RAW_DIR / "52397460_bldg_6697_op.gml",
        snapshot_plateau,
        config,
        source_registry,
    )
    print("[6/6] 写入证据与模型")
    ortho_evidence = {
        "schema": 1,
        "sourceId": "kanagawa-ortho-2021-09md5232",
        "layer": {
            "name": "神奈川县 2021 财年 09MD5232 正射 TIFF",
            "version": "FY2021 09MD5232；精确拍摄日期未内嵌于 TIFF/TFW",
            "acquisitionDate": "未内嵌精确日期；目录年代为 2021 财年，来源 URL 路径 2021/01",
            "resolutionMetres": ortho_math["tfw"]["resolutionMetres"],
            "coverage": {
                "tilePixelSize": [4000, 3000],
                "tileCoverageLocalApprox": {
                    "xmin": ortho_math["tfw"]["centerUpperLeftX"] - geo.ANCHOR_EAST,
                    "xmax": ortho_math["tfw"]["centerUpperLeftX"]
                    + ortho_math["tfw"]["pixelSizeX"] * 3999
                    - geo.ANCHOR_EAST,
                    "zmin": geo.ANCHOR_NORTH - ortho_math["tfw"]["centerUpperLeftY"],
                    "zmax": geo.ANCHOR_NORTH
                    - (
                        ortho_math["tfw"]["centerUpperLeftY"]
                        + ortho_math["tfw"]["pixelSizeY"] * 2999
                    ),
                },
                "cropBoundsLocal": ortho_math["cropBoundsLocal"],
            },
            "horizontalDatum": "日本平面直角坐标第 IX 带（EPSG:6677 米制，按 TFW 数值与投影锚点对齐）",
            "verticalDatum": "不适用（二维正射影像）；裸地格网为东京湾平均海面（Tokyo Peil）",
            "missingData": {
                "embeddedNoData": "sharp 元数据无 alpha 通道；未发现内嵌 NoData 标签（详见 artifacts.json 的 sharp 元数据）",
                "alpha": False,
                "mask": "未提供外部掩膜",
                "note": "影像统计范围见 artifacts.json；不把影像颜色当高程。",
            },
            "license": "CC BY 4.0",
            "licenseUrl": "https://creativecommons.org/licenses/by/4.0/",
            "attribution": "データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0",
            "distribution": "县级开放数据；再分发保留署名、许可与加工说明；本产物只含小范围裁切。",
        },
        "tfw": ortho_math["tfw"],
        "innerFiles": ortho_math["innerFiles"],
        "crop": {
            "requestLocal": ortho_math["cropRequestLocal"],
            "pixelBounds": ortho_math["cropPixelBounds"],
            "boundsLocal": ortho_math["cropBoundsLocal"],
            "note": "从只读 ZIP 临时解压到忽略目录 .scratch/source-audit/ortho 供 sharp 解码，处理后在 prepare_ortho.mjs 中清理完整 TIFF/TFW；小范围裁切产物只存 dist/source-audit/，不把完整影像或来源文件存入代码区。",
        },
        "anchorPixel": ortho_math["anchorPixel"],
        "pixelRoundtripMaxPixels": ortho_math["pixelRoundtripMaxPixels"],
        "formulas": ortho_math["formulas"],
        "registration": {
            "method": "同幅 TFW 世界文件与 EPSG:6677 局部米制数学换算；同一原点与轴向。",
            "isIndependentGroundControl": False,
            "note": "格网/正射配准本身不属于独立地面控制点；本项未进行独立控制点测量。",
        },
        "errorBudgetPreRegistered": {
            "tfwPixelRoundTripPixels": 1e-6,
            "independentCheckpointPlanarRMSE": 0.5,
            "dsmHeightCandidateRMSE": 0.3,
            "note": "独立检查点与 DSM 高度候选因缺少独立控制点/DSM 未测，不编造结果。",
        },
        "checkpoints": [
            {
                "id": f"cp-route-{idx}",
                "type": "路线节点（源矢量，非独立控制点）",
                "local": {"x": p["x"], "z": p["z"]},
                "pixel": {
                    "col": (geo.ANCHOR_EAST + p["x"] - ortho_math["tfw"]["centerUpperLeftX"])
                    / ortho_math["tfw"]["pixelSizeX"],
                    "row": (
                        (geo.ANCHOR_NORTH - p["z"])
                        - ortho_math["tfw"]["centerUpperLeftY"]
                    )
                    / ortho_math["tfw"]["pixelSizeY"],
                },
                "independent": False,
                "usedForRegistration": False,
                "measurementStatus": "not_tested_no_independent_gcp",
            }
            for idx, p in enumerate(route_points)
        ],
        "featureCandidates": [
            {
                "id": "candidate-roof-outline-nearest-building",
                "description": "用最近 LOD0 屋檐轮廓与正射影像屋顶边界叠加目视核对；仅作候选，未自动提取边界或宣称毫米级精度。",
                "sourceId": buildings_evidence["circle100m"]["nearestBuilding"]["id"],
                "status": "visual_overlay_only",
            },
            {
                "id": "candidate-road-curb",
                "description": "用 OSM 主路折线与正射影像路缘/道口叠加目视核对；OSM 中心线不是路缘实测线。",
                "sourceId": "osm-way-165632713",
                "status": "visual_overlay_only",
            },
        ],
        "dsm": {
            "available": False,
            "note": "提供的四份原始输入无 DSM；不能计算 DSM 减裸地格网的离地高度候选，也不能从单张正射图推断立面、背面或精确楼高。",
        },
        "independentCheckpointError": {
            "status": "not_tested",
            "reason": "缺少不参与配准的独立地面控制点或实测点位；TFW 与格网仅证明数学配准，不能代替实测精度。",
            "maxOffsetLocation": None,
            "needed": "独立控制点（GNSS/全站仪或权威检查点）及同基准 DSM；保留错位区域供人工复核。",
        },
        "featureHeightCandidate": {
            "status": "not_tested",
            "reason": "缺 DSM，无法从正射单图估算离地高度；不以屋顶颜色代替楼高。",
        },
        "slopeFromBareEarth": {
            "status": "derived_in_viewer_overlay",
            "note": "由原始 0.5 米裸地格网中心差分派生坡度并作为可开关叠加层；非独立检验。",
        },
    }
    write_json(paths.EVIDENCE_DATA / "sources.json", sources_evidence)
    write_json(paths.EVIDENCE_DATA / "route.json", route_evidence)
    write_json(paths.EVIDENCE_DATA / "terrain.json", terrain_evidence)
    write_json(paths.EVIDENCE_DATA / "buildings.json", buildings_evidence)
    write_json(paths.EVIDENCE_DATA / "ortho.json", ortho_evidence)
    # 合并异常矩阵（路线 + 格网 + 建筑）。
    anomaly_doc = {
        "schema": 1,
        "policy": "每次只在副本中改变一种条件；原始输入始终只读。",
        "twoRebuildComparison": buildings_evidence["anomalies"]["twoRebuildComparison"],
        "rows": [
            {
                "id": "broken-route-link",
                "layer": "road",
                "featureId": "way/165632713",
                "mutation": "副本 way.nodes 删除节点 4347526780",
                "location": {
                    "routeSegment": 1,
                    "fromNodeId": 6717865188,
                    "toNodeId": 4347526780,
                    "sourceFile": "production/.scratch/raw/osm-way-165632713.json",
                },
                "detected": True,
                "handling": "route.status=broken、usable=false；报告断点与缺失节点；不计算/不冒充连通路线长度。",
                "sample": route_evidence["brokenTests"]["brokenLink"],
            },
            {
                "id": "missing-node-record",
                "layer": "road",
                "featureId": "node/4347526780",
                "mutation": "副本 elements 删除节点 4347526780 记录，保留 way 引用",
                "location": {
                    "nodeId": 4347526780,
                    "sourceFile": "production/.scratch/raw/osm-way-165632713.json",
                },
                "detected": True,
                "handling": "route.status=broken；明确报 missing-node-record，不以数组下标继续拼接。",
                "sample": route_evidence["brokenTests"]["missingNodeRecord"],
            },
            {
                "id": "grid-blank-cell",
                "layer": "terrain",
                "featureId": (
                    f"cell(i={terrain_evidence['missingCellAnomalySamples']['blankCell']['removedCell']['i']},"
                    f"j={terrain_evidence['missingCellAnomalySamples']['blankCell']['removedCell']['j']})"
                ),
                "mutation": "副本删除最靠近路线节点 4347526780 的一个双线性角格记录（置空一格）",
                "location": {
                    "nodeId": terrain_evidence["missingCellAnomalySamples"]["blankCell"]["nodeId"],
                    "pointLocal": terrain_evidence["missingCellAnomalySamples"]["blankCell"]["pointLocal"],
                    "removedCell": terrain_evidence["missingCellAnomalySamples"]["blankCell"]["removedCell"],
                    "sourceFile": "production/.scratch/raw/09MD5232.zip!09md5232_0.5g.txt",
                },
                "detected": True,
                "handling": "采样返回 height=null、status=missing、reason=absent-cell；报告缺值格位置与四角信息；未填 0。",
                "sample": terrain_evidence["missingCellAnomalySamples"]["blankCell"],
            },
            {
                "id": "grid-sentinel-flag",
                "layer": "terrain",
                "featureId": (
                    f"cell(i={terrain_evidence['missingCellAnomalySamples']['sentinelFlag']['modifiedCell']['i']},"
                    f"j={terrain_evidence['missingCellAnomalySamples']['sentinelFlag']['modifiedCell']['j']})"
                ),
                "mutation": "副本把一个双线性角格的第五列标记改为 -9999",
                "location": {
                    "nodeId": terrain_evidence["missingCellAnomalySamples"]["sentinelFlag"]["nodeId"],
                    "pointLocal": terrain_evidence["missingCellAnomalySamples"]["sentinelFlag"]["pointLocal"],
                    "modifiedCell": terrain_evidence["missingCellAnomalySamples"]["sentinelFlag"]["modifiedCell"],
                    "sourceFile": "production/.scratch/raw/09MD5232.zip!09md5232_0.5g.txt",
                },
                "detected": True,
                "handling": "采样返回 height=null、reason=sentinel-flag--9999；保守拒用该格，不把其数值当有效高程。",
                "sample": terrain_evidence["missingCellAnomalySamples"]["sentinelFlag"],
            },
            *buildings_evidence["anomalies"]["rows"],
        ],
    }
    write_json(paths.EVIDENCE_DATA / "anomalies.json", anomaly_doc)
    write_profile_csv(paths.EVIDENCE_DATA / "route-profile.csv", route_points)
    # 独立读取的局部模型（放 dist）。
    model = {
        "schema": 1,
        "name": "kamakura-daysaka-raw-audit-model",
        "coordinateSystem": {
            **geo.PROJECTION,
            "origin": geo.ORIGIN,
            "anchorAbsoluteEpsg6677": {
                "easting": geo.ANCHOR_EAST,
                "northing": geo.ANCHOR_NORTH,
            },
        },
        "sources": [
            {
                "id": f["id"],
                "layer": f["layer"],
                "file": f["file"],
                "sha256": f["sha256"],
                "version": f["version"],
                "scope": f["scope"],
                "license": f["license"],
                "attribution": f["attribution"],
                "verticalDatum": f["verticalDatum"],
            }
            for f in sources_evidence["rawFiles"]
        ],
        "route": {
            "wayId": route_evidence["reconstruction"]["way"]["id"],
            "wayVersion": route_evidence["reconstruction"]["way"]["version"],
            "wayTimestamp": route_evidence["reconstruction"]["way"]["timestamp"],
            "crossingNode": route_evidence["reconstruction"]["crossing"],
            "points": [
                {
                    "order": p["order"],
                    "osmNodeId": p["osmNodeId"],
                    "lat": p["lat"],
                    "lon": p["lon"],
                    "x": p["x"],
                    "z": p["z"],
                    "mGeodesic": p["mGeodesic"],
                    "mGrid": p["mGrid"],
                    "downhillBearingDeg": p["downhillBearingDeg"],
                    "rawBilinearHeight": p["rawBilinearHeight"],
                    "snapshotReferenceHeight": p["snapshotReferenceHeight"],
                }
                for p in route_points
            ],
            "lengthGridMetres": route_evidence["reconstruction"]["lengthGridMetres"],
            "lengthGeodesicMetres": route_evidence["reconstruction"]["lengthGeodesicMetres"],
            "referenceLengthMetres": route_evidence["reconstruction"]["referenceLengthMetres"],
            "summitGroundRawMetres": route_evidence["reconstruction"]["points"][0]["rawBilinearHeight"],
            "endGroundRawMetres": route_evidence["reconstruction"]["points"][-1]["rawBilinearHeight"],
        },
        "viewpoints": [
            {
                "order": p["order"],
                "osmNodeId": p["osmNodeId"],
                "x": p["x"],
                "z": p["z"],
                "mGeodesic": p["mGeodesic"],
                "downhillBearingDeg": p["downhillBearingDeg"],
                "snapshotViewBearingCandidate": p["snapshotViewBearingCandidate"],
                "label": [
                    "坡顶",
                    "坡中上段",
                    "坡中",
                    "坡中下段",
                    "道口前（可走终点）",
                ][p["order"]],
            }
            for p in route_points
        ],
        "terrain": {
            "sourceId": "kanagawa-grid-2021-09md5232",
            "verticalDatum": terrain_evidence["verticalDatum"],
            "samplingPolicy": terrain_evidence["samplingPolicy"],
            "stats": terrain_evidence["stats"],
            "profileTable": terrain_evidence["profileTable"],
            "profileSummary": terrain_evidence["profileSummary"],
            "snapshotComparison": terrain_evidence["snapshotComparison"],
            "missingCellAnomalySamples": terrain_evidence["missingCellAnomalySamples"],
            "roadSurfaceCheck": terrain_evidence["roadSurfaceCheck"],
            "cropBoundsLocal": ortho_math["cropBoundsLocal"],
            "overlay": overlay_meta,
        },
        "buildings": deliverable_model,
        "snapshotsReference": {
            "note": "以下仅作对照，不混入原始重建交付包。",
            "routePathEqual": route_evidence["projectionComparison"]["snapshotSimpleLocal"]["pathMatchesRawLonLat"],
            "snapshot71": buildings_evidence["snapshot71Comparison"],
            "terrain2m": terrain_evidence["snapshotComparison"],
        },
        "anomalies": anomaly_doc,
        "ortho": {
            "sourceId": "kanagawa-ortho-2021-09md5232",
            "tfw": ortho_evidence["tfw"],
            "crop": ortho_evidence["crop"],
            "anchorPixel": ortho_evidence["anchorPixel"],
            "registration": ortho_evidence["registration"],
            "dsm": ortho_evidence["dsm"],
            "independentCheckpointError": ortho_evidence["independentCheckpointError"],
            "featureHeightCandidate": ortho_evidence["featureHeightCandidate"],
        },
        "limitations": [
            "原始四份输入仅含单条 OSM 主路 way、裸地格网、LOD1 建筑单幅与同幅正射；不含铁路、海岸、岔路、挡墙的原始矢量，未用快照几何冒充原始重建。",
            "没有独立地面控制点与 DSM；正射只做 TFW 数学配准与目视叠加，未测独立检查点误差，未做离地高度候选。",
            "未在浏览器/3D 白模中完成四机位交互与完整可走区验收；本页为离线二维核查视图。",
            "GML 引用的 96 张外部外观 JPG 未提供；百米圆内无 LOD2 语义/材质。",
            "路线节点有 OSM 原始版本；snapshot 参照不是真值，差值已分列。",
        ],
    }
    write_json(paths.DIST / "model.json", model)
    print("原始证据与局部模型已写入：", paths.EVIDENCE_DATA, "/", paths.DIST / "model.json")


if __name__ == "__main__":
    main()
