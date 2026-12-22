"""PLATEAU 2024 CityGML 建筑解析、质量核验与高度回退策略。"""
from __future__ import annotations

import math
import xml.etree.ElementTree as ET
from collections import Counter
from pathlib import Path

from . import geo

NS_BLDG = "http://www.opengis.net/citygml/building/2.0"
NS_GML = "http://www.opengis.net/gml"
NS_CORE = "http://www.opengis.net/citygml/2.0"
NS_APP = "http://www.opengis.net/citygml/appearance/2.0"
NS_URO = "https://www.geospatial.jp/iur/uro/3.1"

PREFIX_B = "{" + NS_BLDG + "}"
PREFIX_G = "{" + NS_GML + "}"
PREFIX_C = "{" + NS_CORE + "}"
PREFIX_A = "{" + NS_APP + "}"
PREFIX_U = "{" + NS_URO + "}"

SYSTEM_DEFAULT_POLICY = {
    "missingHeightSentinel": -9999,
    "fallback": "当 measuredHeight 缺值或异常且 LOD1 壳体有效时，以 LOD1 顶底高差作为推断有效高度，并标记 inferred=true；否则拒收。",
    "heightRangeMetres": [0.0, 70.575],
    "note": "70.575 米来自本 GML gml:Envelope 上界标高；仅作异常范围检查。",
}


def _text(el, default=None):
    if el is None or el.text is None:
        return default
    return el.text.strip()


def _parse_ring(pos_list_text: str) -> list[dict]:
    tokens = pos_list_text.split()
    if len(tokens) % 3 != 0:
        raise ValueError("posList 不是 3 元组")
    pts = []
    for i in range(0, len(tokens), 3):
        lat = float(tokens[i])
        lon = float(tokens[i + 1])
        h = float(tokens[i + 2])
        local = geo.lonlat_to_local(lon, lat)
        pts.append(
            {
                "lat": lat,
                "lon": lon,
                "h": h,
                "x": local["x"],
                "z": local["z"],
            }
        )
    return pts


def _edge_key(a: tuple, b: tuple):
    return (a, b) if a <= b else (b, a)


def _check_shell(polygon_rings: list[list[dict]]) -> dict:
    """检查 LOD1 Solid 壳的边是否均被两个面共享。"""
    edges = Counter()
    vertex_count = 0
    for ring in polygon_rings:
        pts = ring[:-1] if len(ring) > 1 and ring[0] == ring[-1] else ring
        vertex_count += len(pts)
        for i in range(len(pts)):
            a = (round(pts[i]["lat"], 9), round(pts[i]["lon"], 9), round(pts[i]["h"], 3))
            b = (
                round(pts[(i + 1) % len(pts)]["lat"], 9),
                round(pts[(i + 1) % len(pts)]["lon"], 9),
                round(pts[(i + 1) % len(pts)]["h"], 3),
            )
            edges[_edge_key(a, b)] += 1
    open_edges = sum(1 for c in edges.values() if c != 2)
    return {
        "manifold": open_edges == 0,
        "openEdgeCount": open_edges,
        "edgeCount": len(edges),
        "vertexIncidences": vertex_count,
    }


def _semantic_surfaces(building) -> dict:
    counts = Counter()
    for child in building:
        if child.tag.split("}")[-1] != "boundedBy":
            continue
        for surface in child:
            tag = surface.tag.split("}")[-1]
            if tag in ("RoofSurface", "WallSurface", "GroundSurface"):
                counts[tag] += 1
    return {
        "counts": dict(counts),
        "total": sum(counts.values()),
        "hasSemantics": bool(counts),
    }


def parse_building(building, envelope_max_z: float = 70.575) -> dict:
    bid = building.get(PREFIX_G + "id")
    measured_el = building.find(PREFIX_B + "measuredHeight")
    raw_measured = _text(measured_el)
    measured = None
    measured_status = "missing"
    if raw_measured is not None:
        try:
            measured = float(raw_measured)
        except ValueError:
            measured = None
    if measured is None:
        measured_status = "missing-non-numeric"
    elif measured == -9999.0:
        measured_status = "missing_-9999"
    elif measured <= 0 or measured > envelope_max_z:
        measured_status = "invalid-out-of-range"
    else:
        measured_status = "valid"

    creation = _text(building.find(PREFIX_C + "creationDate"))
    klass = _text(building.find(PREFIX_B + "class"))
    usage = _text(building.find(PREFIX_B + "usage"))
    storeys = _text(building.find(PREFIX_B + "storeysAboveGround"))
    uro_id = _text(building.find(".//" + PREFIX_U + "buildingID"))

    # LOD0 屋檐多边形：外环与内环分开保留。
    lod0_rings = []
    lod0_interior = []
    lod0_polygon_count = 0
    lod0_el = building.find(PREFIX_B + "lod0RoofEdge")
    if lod0_el is not None:
        for poly in lod0_el.iter(PREFIX_G + "Polygon"):
            lod0_polygon_count += 1
            ext = poly.find(PREFIX_G + "exterior")
            if ext is not None:
                pl = ext.find(".//" + PREFIX_G + "posList")
                if pl is not None and pl.text:
                    ring = _parse_ring(pl.text)
                    closed = (
                        len(ring) >= 4
                        and abs(ring[0]["x"] - ring[-1]["x"]) <= 1e-8
                        and abs(ring[0]["z"] - ring[-1]["z"]) <= 1e-8
                    )
                    lod0_rings.append(
                        {
                            "closed": closed,
                            "rawVertexCount": len(ring),
                            "ring": geo.open_ring(ring) if closed else ring,
                        }
                    )
            for interior in poly.findall(PREFIX_G + "interior"):
                pl = interior.find(".//" + PREFIX_G + "posList")
                if pl is not None and pl.text:
                    ring = _parse_ring(pl.text)
                    closed = (
                        len(ring) >= 4
                        and abs(ring[0]["x"] - ring[-1]["x"]) <= 1e-8
                        and abs(ring[0]["z"] - ring[-1]["z"]) <= 1e-8
                    )
                    lod0_interior.append(
                        {
                            "closed": closed,
                            "rawVertexCount": len(ring),
                            "ring": geo.open_ring(ring) if closed else ring,
                        }
                    )

    # LOD1 Solid：收集所有多边形外/内环、标高与壳体检查。
    lod1_el = building.find(PREFIX_B + "lod1Solid")
    lod1_present = lod1_el is not None
    lod1_polygons = 0
    lod1_rings = []
    lod1_heights = []
    lod1_interior_count = 0
    if lod1_el is not None:
        for poly in lod1_el.iter(PREFIX_G + "Polygon"):
            lod1_polygons += 1
            ext = poly.find(PREFIX_G + "exterior")
            if ext is not None:
                pl = ext.find(".//" + PREFIX_G + "posList")
                if pl is not None and pl.text:
                    ring = _parse_ring(pl.text)
                    lod1_rings.append(ring)
                    lod1_heights.extend(p["h"] for p in ring)
            for interior in poly.findall(PREFIX_G + "interior"):
                lod1_interior_count += 1
                pl = interior.find(".//" + PREFIX_G + "posList")
                if pl is not None and pl.text:
                    ring = _parse_ring(pl.text)
                    lod1_rings.append(ring)
                    lod1_heights.extend(p["h"] for p in ring)
    shell = _check_shell(lod1_rings) if lod1_rings else {
        "manifold": False,
        "openEdgeCount": 0,
        "edgeCount": 0,
        "vertexIncidences": 0,
    }
    base = min(lod1_heights) if lod1_heights else None
    top = max(lod1_heights) if lod1_heights else None
    geometry_height = (top - base) if base is not None and top is not None else None

    lod2_el = building.find(PREFIX_B + "lod2Solid")
    semantics = _semantic_surfaces(building)
    lod2_present = lod2_el is not None
    lod2_semantic_surfaces = semantics["counts"]

    errors = []
    warnings = []
    if not lod0_rings:
        errors.append({"code": "missing-lod0-footprint"})
    for idx, item in enumerate(lod0_rings):
        if not item["closed"]:
            errors.append({"code": "unclosed-lod0-ring", "ringIndex": idx})
        elif len(item["ring"]) < 3 or geo.polygon_area(
            [{"x": p["x"], "z": p["z"], "h": p["h"]} for p in item["ring"]]
        ) <= 1e-6:
            errors.append({"code": "degenerate-lod0-ring", "ringIndex": idx})
    if not lod1_present:
        errors.append({"code": "missing-lod1-solid"})
    elif geometry_height is None or geometry_height <= 0:
        errors.append({"code": "invalid-lod1-height"})
    if lod1_present and not shell["manifold"]:
        errors.append(
            {
                "code": "open-lod1-shell",
                "openEdgeCount": shell["openEdgeCount"],
            }
        )
    if base is not None and (base < -50 or base > envelope_max_z):
        errors.append({"code": "lod1-base-out-of-range", "base": base})
    if top is not None and (top < -50 or top > envelope_max_z):
        errors.append({"code": "lod1-top-out-of-range", "top": top})

    effective_height = None
    height_source = None
    inferred = False
    degraded = False
    inference_note = None
    if measured_status == "valid":
        effective_height = measured
        height_source = "measuredHeight"
    else:
        if geometry_height is not None and geometry_height > 0 and shell["manifold"] and not any(
            e["code"] in ("missing-lod1-solid", "invalid-lod1-height")
            for e in errors
        ):
            effective_height = geometry_height
            height_source = "lod1_geometry_top_minus_bottom"
            inferred = True
            degraded = True
            inference_note = (
                f"measuredHeight 原始值 {raw_measured!r}（{measured_status}）；"
                f"以 LOD1 顶标高 {top} 减底标高 {base} = {geometry_height:.3f} 米回退，"
                "属几何推断，不是有效实测属性。"
            )
            warnings.append({"code": "height-fallback-to-lod1-span", "geometryHeight": geometry_height})
        else:
            warnings.append({"code": "height-missing-no-valid-geometry"})

    status = "ok"
    if errors:
        status = "rejected"
    elif degraded or warnings:
        status = "degraded"

    return {
        "id": bid,
        "uroBuildingId": uro_id,
        "creationDate": creation,
        "class": klass,
        "usage": usage,
        "storeysAboveGround": storeys,
        "measuredHeightRaw": raw_measured,
        "measuredHeight": measured,
        "measuredHeightStatus": measured_status,
        "lod0": {
            "polygonCount": lod0_polygon_count,
            "exteriorRings": lod0_rings,
            "interiorRings": lod0_interior,
            "closed": all(r["closed"] for r in lod0_rings) if lod0_rings else False,
        },
        "lod1": {
            "present": lod1_present,
            "polygonCount": lod1_polygons,
            "ringCount": len(lod1_rings),
            "interiorRingCount": lod1_interior_count,
            "base": base,
            "top": top,
            "geometryHeight": geometry_height,
            "shell": shell,
        },
        "lod2": {
            "present": lod2_present,
            "semanticSurfaces": lod2_semantic_surfaces,
            "hasSemantics": semantics["hasSemantics"],
        },
        "height": {
            "effectiveHeight": effective_height,
            "effectiveHeightSource": height_source,
            "inferred": inferred,
            "degraded": degraded,
            "inferenceNote": inference_note,
            "status": (
                "valid_attribute"
                if measured_status == "valid"
                else ("inferred_geometry_fallback" if inferred else "missing")
            ),
        },
        "validation": {
            "status": status,
            "errors": errors,
            "warnings": warnings,
        },
        "_lod1_rings": lod1_rings,
    }


def parse_gml(path: Path) -> dict:
    tree = ET.parse(path)
    root = tree.getroot()
    envelope = None
    bounded = root.find(PREFIX_C + "boundedBy") or root.find(PREFIX_G + "boundedBy")
    if bounded is not None:
        env_el = bounded.find(PREFIX_G + "Envelope")
        if env_el is not None:
            envelope = {
                "srsName": env_el.get("srsName"),
                "srsDimension": env_el.get("srsDimension"),
                "lowerCorner": _text(env_el.find(PREFIX_G + "lowerCorner")),
                "upperCorner": _text(env_el.find(PREFIX_G + "upperCorner")),
            }
    max_z = 70.575
    if envelope and envelope.get("upperCorner"):
        try:
            max_z = float(envelope["upperCorner"].split()[2])
        except (ValueError, IndexError):
            pass
    records = []
    for b in root.iter(PREFIX_B + "Building"):
        records.append(parse_building(b, envelope_max_z=max_z))
    image_uris = [
        (e.text or "").strip()
        for e in root.iter(PREFIX_A + "imageURI")
        if (e.text or "").strip()
    ]
    texture_coordinates = sum(1 for _ in root.iter(PREFIX_A + "textureCoordinates"))
    return {
        "envelope": envelope,
        "envelopeMaxZ": max_z,
        "records": records,
        "metadata": {
            "buildingCount": len(records),
            "measuredHeightMissingCount": sum(
                1
                for r in records
                if r["measuredHeightStatus"] != "valid"
            ),
            "lod0Count": sum(1 for r in records if r["lod0"]["exteriorRings"]),
            "lod1Count": sum(1 for r in records if r["lod1"]["present"]),
            "lod2Count": sum(1 for r in records if r["lod2"]["present"]),
            "lod2SemanticBuildingCount": sum(
                1 for r in records if r["lod2"]["hasSemantics"]
            ),
            "semanticSurfaceCounts": dict(
                Counter(
                    {
                        "WallSurface": sum(
                            r["lod2"]["semanticSurfaces"].get("WallSurface", 0)
                            for r in records
                        ),
                        "RoofSurface": sum(
                            r["lod2"]["semanticSurfaces"].get("RoofSurface", 0)
                            for r in records
                        ),
                        "GroundSurface": sum(
                            r["lod2"]["semanticSurfaces"].get("GroundSurface", 0)
                            for r in records
                        ),
                    }
                )
            ),
            "multiRingFootprintCount": sum(
                1 for r in records if len(r["lod0"]["exteriorRings"]) > 1
            ),
            "footprintInteriorHoleBuildingCount": sum(
                1 for r in records if r["lod0"]["interiorRings"]
            ),
            "appearanceImageUriCount": len(image_uris),
            "appearanceImageUrisSample": image_uris[:5],
            "appearanceTextureCoordinateCount": texture_coordinates,
            "shellManifoldCount": sum(
                1 for r in records if r["lod1"]["shell"]["manifold"]
            ),
            "shellNonManifoldIds": [
                r["id"] for r in records if not r["lod1"]["shell"]["manifold"]
            ],
            "rejectedCount": sum(
                1 for r in records if r["validation"]["status"] == "rejected"
            ),
            "degradedCount": sum(
                1 for r in records if r["validation"]["status"] == "degraded"
            ),
            "policy": SYSTEM_DEFAULT_POLICY,
        },
    }


def strip_internal(record: dict) -> dict:
    """导出记录时去掉仅供内部检查的 LOD1 环。"""
    out = {k: v for k, v in record.items() if not k.startswith("_")}
    return out


def footprint_rings_pairs(record: dict) -> list[list[list[float]]]:
    return [
        [[round(p["x"], 6), round(p["z"], 6)] for p in ring["ring"]]
        for ring in record["lod0"]["exteriorRings"]
    ]


def interior_rings_pairs(record: dict) -> list[list[list[float]]]:
    return [
        [[round(p["x"], 6), round(p["z"], 6)] for p in ring["ring"]]
        for ring in record["lod0"]["interiorRings"]
    ]


def footprint_distance(record: dict) -> dict:
    rings = [
        [{"x": p["x"], "z": p["z"]} for p in item["ring"]]
        for item in record["lod0"]["exteriorRings"]
    ]
    return geo.footprint_distance_to_point(rings, 0.0, 0.0)
