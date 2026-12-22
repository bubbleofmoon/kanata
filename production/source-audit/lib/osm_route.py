"""从原始 OSM way 重建日坂五节点下坡路线。"""
from __future__ import annotations

import hashlib
import json
import math
import random
from pathlib import Path

from . import geo

WAY_ID = 165632713
CROSSING_ID = 3937261506
ROUTE_ENDPOINT_ID = 6282054869
EXPECTED_ROUTE_IDS = [
    6282054869,  # 坡顶
    6717865188,
    4347526780,
    4347526786,
    3937277730,  # 可走终点，道口北侧
]


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as f:
        for chunk in iter(lambda: f.read(1024 * 1024), b""):
            h.update(chunk)
    return h.hexdigest()


def load_osm_document(path: Path) -> dict:
    doc = json.loads(Path(path).read_text(encoding="utf-8"))
    if not isinstance(doc, dict) or "elements" not in doc:
        raise ValueError("OSM JSON 缺少 elements")
    return doc


def index_document(doc: dict) -> tuple[dict, dict]:
    nodes = {}
    ways = {}
    for el in doc.get("elements", []):
        if el.get("type") == "node":
            nodes[el["id"]] = el
        elif el.get("type") == "way":
            ways[el["id"]] = el
    return nodes, ways


def reordered_copy(doc: dict, seed: int = 20261222) -> dict:
    """重排 elements 数组并打乱节点存储顺序；way.nodes 连接顺序保持不变。"""
    copy = json.loads(json.dumps(doc, ensure_ascii=False))
    rng = random.Random(seed)
    rng.shuffle(copy["elements"])
    return copy


def _node_geo(node: dict) -> tuple[float, float]:
    return float(node["lat"]), float(node["lon"])


def reconstruct_route(
    doc: dict,
    way_id: int = WAY_ID,
    crossing_id: int = CROSSING_ID,
    expected_ids: list[int] | None = None,
) -> dict:
    """按源节点标识和 way 连接关系重建路线。

    任何缺失节点、非相邻连接或缺失期望节点都标记 broken/不可用，
    不会跨过断点静默拼接，也不以数组下标代替 ID。
    """
    expected = list(expected_ids if expected_ids is not None else EXPECTED_ROUTE_IDS)
    nodes, ways = index_document(doc)
    way = ways.get(way_id)
    if way is None:
        return {
            "status": "broken",
            "usable": False,
            "errors": [{"code": "missing-way", "wayId": way_id}],
            "brokenLinks": [],
            "expectedIds": expected,
        }
    way_nodes = list(way.get("nodes", []))
    way_meta = {
        "id": way.get("id"),
        "version": way.get("version"),
        "timestamp": way.get("timestamp"),
        "changeset": way.get("changeset"),
        "user": way.get("user"),
        "uid": way.get("uid"),
        "tags": way.get("tags", {}),
        "nodeCount": len(way_nodes),
        "nodeIds": way_nodes,
    }
    errors = []
    broken_links = []
    crossing = nodes.get(crossing_id)
    if crossing is None:
        errors.append({"code": "missing-crossing-node", "nodeId": crossing_id})
    if crossing_id not in way_nodes:
        errors.append({"code": "crossing-not-in-way", "nodeId": crossing_id})
    else:
        crossing_index = way_nodes.index(crossing_id)

    index_in_way = {nid: idx for idx, nid in enumerate(way_nodes)}
    seen = set()
    duplicates = []
    for nid in way_nodes:
        if nid in seen:
            duplicates.append(nid)
        seen.add(nid)
    if duplicates:
        errors.append({"code": "duplicate-node-in-way", "nodeIds": duplicates})

    # 逐步核对期望节点与连接关系。
    for idx, nid in enumerate(expected):
        if nid not in way_nodes:
            errors.append(
                {
                    "code": "route-node-missing-from-way",
                    "routeIndex": idx,
                    "nodeId": nid,
                }
            )
        if nid not in nodes:
            errors.append(
                {
                    "code": "missing-node-record",
                    "routeIndex": idx,
                    "nodeId": nid,
                }
            )
    for idx in range(len(expected) - 1):
        a, b = expected[idx], expected[idx + 1]
        ia, ib = index_in_way.get(a), index_in_way.get(b)
        if ia is None or ib is None:
            broken_links.append(
                {
                    "routeSegment": idx,
                    "fromNodeId": a,
                    "toNodeId": b,
                    "reason": "node-missing-from-way",
                    "fromWayIndex": ia,
                    "toWayIndex": ib,
                }
            )
        elif abs(ia - ib) != 1:
            broken_links.append(
                {
                    "routeSegment": idx,
                    "fromNodeId": a,
                    "toNodeId": b,
                    "reason": "not-adjacent-in-way",
                    "fromWayIndex": ia,
                    "toWayIndex": ib,
                }
            )
    if crossing_id in way_nodes and expected:
        last = expected[-1]
        if last in index_in_way and abs(index_in_way[last] - index_in_way[crossing_id]) != 1:
            errors.append(
                {
                    "code": "walkable-end-not-adjacent-to-crossing",
                    "endNodeId": last,
                    "crossingNodeId": crossing_id,
                    "endWayIndex": index_in_way[last],
                    "crossingWayIndex": index_in_way[crossing_id],
                }
            )
    if broken_links:
        errors.append(
            {
                "code": "broken-route-link",
                "firstBrokenSegment": broken_links[0]["routeSegment"],
                "fromNodeId": broken_links[0]["fromNodeId"],
                "toNodeId": broken_links[0]["toNodeId"],
                "reason": broken_links[0]["reason"],
            }
        )

    # 仅在 way 内提取从期望端点直到道口相邻节点的一段，随后按纬度确定下坡方向。
    observed_seq = []
    if way_id in ways and expected and expected[0] in index_in_way and crossing_id in index_in_way:
        ci = index_in_way[crossing_id]
        ei = index_in_way[expected[0]]
        if ei > ci:
            observed_seq = list(reversed(way_nodes[ci + 1 : ei + 1]))
        elif ei < ci:
            observed_seq = list(way_nodes[ei:ci])
        # 按纬度从北到南定向（纬度大者在北）；缺坐标时保持原顺序并报错。
        if len(observed_seq) >= 2 and observed_seq[0] in nodes and observed_seq[-1] in nodes:
            lat0, _ = _node_geo(nodes[observed_seq[0]])
            lat1, _ = _node_geo(nodes[observed_seq[-1]])
            if lat0 < lat1:
                observed_seq.reverse()
        if observed_seq != expected:
            errors.append(
                {
                    "code": "route-sequence-mismatch",
                    "observed": observed_seq,
                    "expected": expected,
                }
            )
    else:
        errors.append({"code": "cannot-extract-route-sequence"})

    if errors or broken_links:
        return {
            "status": "broken",
            "usable": False,
            "way": way_meta,
            "crossingNodeId": crossing_id,
            "expectedIds": expected,
            "observedSequence": observed_seq,
            "errors": errors,
            "brokenLinks": broken_links,
            "route": [],
            "lengthGridMetres": None,
            "lengthGeodesicMetres": None,
        }

    # 全部通过后生成路线记录。
    route = []
    cumulative_grid = 0.0
    cumulative_geodesic = 0.0
    for idx, nid in enumerate(observed_seq):
        node = nodes[nid]
        lat, lon = _node_geo(node)
        local = geo.lonlat_to_local(lon, lat)
        snap_local = geo.snapshot_simple_local(lon, lat)
        route.append(
            {
                "order": idx,
                "osmNodeId": nid,
                "lat": lat,
                "lon": lon,
                "version": node.get("version"),
                "timestamp": node.get("timestamp"),
                "changeset": node.get("changeset"),
                "user": node.get("user"),
                "uid": node.get("uid"),
                "x": local["x"],
                "z": local["z"],
                "snapshotReference": {"x": snap_local["x"], "z": snap_local["z"]},
            }
        )

    for idx in range(len(route) - 1):
        a, b = route[idx], route[idx + 1]
        dx = b["x"] - a["x"]
        dz = b["z"] - a["z"]
        seg_grid = math.hypot(dx, dz)
        seg_geo = geo.geodesic_distance_grs80(a["lat"], a["lon"], b["lat"], b["lon"])
        cumulative_grid += seg_grid
        cumulative_geodesic += seg_geo
        a["segmentToNext"] = {
            "toNodeId": b["osmNodeId"],
            "dx": dx,
            "dz": dz,
            "gridLengthMetres": seg_grid,
            "geodesicLengthMetres": seg_geo,
            "gridBearingDeg": geo.bearing_from_delta(dx, dz),
        }
        b["mGrid"] = cumulative_grid
        b["mGeodesic"] = cumulative_geodesic
    route[0]["mGrid"] = 0.0
    route[0]["mGeodesic"] = 0.0
    route[-1]["mGrid"] = cumulative_grid
    route[-1]["mGeodesic"] = cumulative_geodesic

    # 候选朝向：沿下坡方向下一段；末节点沿用进入末节点的方向。
    for idx, p in enumerate(route):
        if idx < len(route) - 1:
            seg = p["segmentToNext"]
            p["downhillBearingDeg"] = seg["gridBearingDeg"]
        else:
            prev = route[idx - 1]
            p["downhillBearingDeg"] = prev["segmentToNext"]["gridBearingDeg"]

    crossing_info = None
    if crossing is not None:
        c_lat, c_lon = _node_geo(crossing)
        c_local = geo.lonlat_to_local(c_lon, c_lat)
        crossing_info = {
            "osmNodeId": crossing_id,
            "lat": c_lat,
            "lon": c_lon,
            "version": crossing.get("version"),
            "timestamp": crossing.get("timestamp"),
            "tags": crossing.get("tags", {}),
            "x": c_local["x"],
            "z": c_local["z"],
            "role": "道口原点，在可走终点之外",
        }

    return {
        "status": "ok",
        "usable": True,
        "way": way_meta,
        "crossing": crossing_info,
        "crossingNodeId": crossing_id,
        "expectedIds": expected,
        "observedSequence": observed_seq,
        "route": route,
        "lengthGridMetres": cumulative_grid,
        "lengthGeodesicMetres": cumulative_geodesic,
        "errors": [],
        "brokenLinks": [],
    }


def broken_link_copy(doc: dict, remove_node_id: int = 4347526780) -> dict:
    """在副本中从 way 节点序列删去一个连接节点，制造断路。"""
    copy = json.loads(json.dumps(doc, ensure_ascii=False))
    nodes, ways = index_document(copy)
    if WAY_ID in ways:
        ways[WAY_ID]["nodes"] = [n for n in ways[WAY_ID]["nodes"] if n != remove_node_id]
    return copy


def missing_node_record_copy(doc: dict, remove_node_id: int = 4347526780) -> dict:
    """在副本中保留 way 引用但删去节点记录，制造缺节点。"""
    copy = json.loads(json.dumps(doc, ensure_ascii=False))
    copy["elements"] = [
        el
        for el in copy["elements"]
        if not (el.get("type") == "node" and el.get("id") == remove_node_id)
    ]
    return copy


def route_canonical(route_result: dict) -> dict:
    """用于重排前后对照的稳定归一化摘要。"""
    return {
        "status": route_result.get("status"),
        "usable": route_result.get("usable"),
        "ids": [p["osmNodeId"] for p in route_result.get("route", [])],
        "points": [
            [p["osmNodeId"], round(p["x"], 9), round(p["z"], 9)]
            for p in route_result.get("route", [])
        ],
        "lengthGridMetres": route_result.get("lengthGridMetres"),
    }
