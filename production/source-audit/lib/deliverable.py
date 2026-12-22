"""按许可与几何有效性筛选白模建筑交付记录；用于异常注入与恢复核验。"""
from __future__ import annotations

import copy

from . import citygml

DEFAULT_BUILDING_SOURCE = "plateau-2024-bldg-gml"


def compact_building(record: dict) -> dict:
    """输出保留源 ID、闭合底面、底高、有效高度与缺失/推断状态的记录。"""
    footprint = [
        [[round(p["x"], 4), round(p["z"], 4)] for p in item["ring"]]
        for item in record["lod0"]["exteriorRings"]
    ]
    holes = [
        [[round(p["x"], 4), round(p["z"], 4)] for p in item["ring"]]
        for item in record["lod0"]["interiorRings"]
    ]
    return {
        "id": record["id"],
        "uroBuildingId": record.get("uroBuildingId"),
        "footprintExterior": footprint,
        "footprintInteriorHoles": holes,
        "footprintClosed": record["lod0"]["closed"],
        "base": record["lod1"]["base"],
        "top": record["lod1"]["top"],
        "measuredHeightRaw": record["measuredHeightRaw"],
        "measuredHeightStatus": record["measuredHeightStatus"],
        "effectiveHeight": record["height"]["effectiveHeight"],
        "effectiveHeightSource": record["height"]["effectiveHeightSource"],
        "heightInferred": record["height"]["inferred"],
        "heightStatus": record["height"]["status"],
        "heightInferenceNote": record["height"]["inferenceNote"],
        "lod1PolygonCount": record["lod1"]["polygonCount"],
        "lod1ShellManifold": record["lod1"]["shell"]["manifold"],
        "lod2Present": record["lod2"]["present"],
        "lod2SemanticSurfaces": record["lod2"]["semanticSurfaces"],
        "validationStatus": record["validation"]["status"],
        "validationErrors": record["validation"]["errors"],
        "validationWarnings": record["validation"]["warnings"],
        "class": record.get("class"),
        "usage": record.get("usage"),
        "creationDate": record.get("creationDate"),
    }


def build_building_deliverable(
    records: list[dict],
    source_registry: dict,
    source_id: str = DEFAULT_BUILDING_SOURCE,
    per_feature_license: dict | None = None,
    per_feature_source: dict | None = None,
) -> dict:
    """从空输出构造建筑交付包；不合法对象明确拒收并保留相邻合法对象。"""
    per_feature_license = per_feature_license or {}
    per_feature_source = per_feature_source or {}
    accepted = []
    rejected = []
    for rec in records:
        bid = rec["id"]
        sid = per_feature_source.get(bid, source_id)
        src = source_registry.get(sid)
        if src is None:
            rejected.append(
                {
                    "id": bid,
                    "layer": "buildings",
                    "sourceId": sid,
                    "reason": "unknown-source",
                    "detail": "来源登记表不存在该 sourceId",
                }
            )
            continue
        license_value = (
            per_feature_license[bid]
            if bid in per_feature_license
            else src.get("license")
        )
        if not license_value:
            rejected.append(
                {
                    "id": bid,
                    "layer": "buildings",
                    "sourceId": sid,
                    "reason": "missing-license",
                    "detail": "对象缺少许可标记，未进入交付包",
                }
            )
            continue
        if not src.get("attribution"):
            rejected.append(
                {
                    "id": bid,
                    "layer": "buildings",
                    "sourceId": sid,
                    "reason": "missing-attribution",
                    "detail": "来源缺少署名",
                }
            )
            continue
        if rec["validation"]["status"] == "rejected":
            rejected.append(
                {
                    "id": bid,
                    "layer": "buildings",
                    "sourceId": sid,
                    "reason": "geometry-invalid",
                    "detail": rec["validation"]["errors"],
                }
            )
            continue
        item = compact_building(rec)
        item.update(
            {
                "sourceId": sid,
                "sourceFile": src["file"],
                "sourceRecord": f"core:cityObjectMember/bldg:Building[@gml:id='{bid}']",
                "license": license_value,
                "attribution": src["attribution"],
            }
        )
        accepted.append(item)
    accepted.sort(key=lambda x: x["id"])
    rejected.sort(key=lambda x: (x["layer"], x["id"], x["reason"]))
    return {
        "layer": "buildings",
        "count": len(accepted),
        "buildings": accepted,
        "rejected": rejected,
    }


def canonical_deliverable(deliverable: dict) -> dict:
    """按地物 ID 归一化的摘要，用于两次重建/恢复重建比较。"""
    return {
        "count": deliverable["count"],
        "ids": [b["id"] for b in deliverable["buildings"]],
        "rejected": [
            (r["layer"], r["id"], r["reason"]) for r in deliverable["rejected"]
        ],
        "records": copy.deepcopy(deliverable["buildings"]),
    }
