"""原始资料核查库的独立单元测试（仅 Python 标准库）。"""
from __future__ import annotations

import copy
import json
import math
import sys
import unittest
from pathlib import Path
from xml.etree import ElementTree as ET

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from lib import citygml, deliverable, geo, osm_route, terrain_grid  # noqa: E402

RAW = ROOT / "production" / ".scratch" / "raw"
EXAMPLES = ROOT / "examples" / "kamakura"
_GRID = None
_GML = None
_OSM = None


def get_grid():
    global _GRID
    if _GRID is None:
        _GRID = terrain_grid.load_zip_grid(
            RAW / "09MD5232.zip",
            {"xmin": -181.5, "xmax": 121.5, "zmin": -211.5, "zmax": 111.5},
        )
    return _GRID


def get_gml():
    global _GML
    if _GML is None:
        _GML = citygml.parse_gml(RAW / "52397460_bldg_6697_op.gml")
    return _GML


def get_osm():
    global _OSM
    if _OSM is None:
        _OSM = osm_route.load_osm_document(RAW / "osm-way-165632713.json")
    return _OSM


class TestProjection(unittest.TestCase):
    def test_anchor_matches_manifest_origin(self):
        self.assertAlmostEqual(geo.ANCHOR_EAST, -30122.206285009186, delta=1e-4)
        self.assertAlmostEqual(geo.ANCHOR_NORTH, -76876.36540315981, delta=1e-4)

    def test_origin_local_is_zero(self):
        p = geo.lonlat_to_local(geo.ORIGIN["lon"], geo.ORIGIN["lat"])
        self.assertLess(math.hypot(p["x"], p["z"]), 1e-9)

    def test_roundtrip_offsets(self):
        for x, z in [(0, 0), (50, 0), (0, 50), (-80, 120), (120, -210), (-180, 110)]:
            ll = geo.local_to_lonlat(x, z)
            back = geo.lonlat_to_local(ll["lon"], ll["lat"])
            self.assertLess(math.hypot(back["x"] - x, back["z"] - z), 1e-6)

    def test_roundtrip_lonlat_offsets(self):
        for lat, lon in [
            (geo.ORIGIN["lat"], geo.ORIGIN["lon"]),
            (geo.ORIGIN["lat"] + 0.001, geo.ORIGIN["lon"]),
            (geo.ORIGIN["lat"], geo.ORIGIN["lon"] + 0.001),
        ]:
            p = geo.lonlat_to_local(lon, lat)
            back = geo.local_to_lonlat(p["x"], p["z"])
            self.assertLess(abs(back["lon"] - lon), 1e-9)
            self.assertLess(abs(back["lat"] - lat), 1e-9)

    def test_bearing(self):
        self.assertAlmostEqual(geo.bearing_from_delta(0, -1), 0.0, places=6)  # 北
        self.assertAlmostEqual(geo.bearing_from_delta(1, 0), 90.0, places=6)  # 东
        self.assertAlmostEqual(geo.bearing_from_delta(0, 1), 180.0, places=6)  # 南

    def test_production_geo_difference_is_documented_not_used(self):
        prod = geo.production_geo_absolute(geo.ORIGIN["lat"], geo.ORIGIN["lon"])
        de = prod["east"] - geo.ANCHOR_EAST
        dn = prod["north"] - geo.ANCHOR_NORTH
        self.assertLess(abs(de), 1.5)
        self.assertGreater(abs(de), 1.0)
        self.assertLess(abs(dn), 8.0)
        self.assertGreater(abs(dn), 7.0)

    def test_geodesic_scale_relation(self):
        nodes = {e["id"]: e for e in get_osm()["elements"] if e["type"] == "node"}
        a, b = nodes[6282054869], nodes[6717865188]
        d_geo = geo.geodesic_distance_grs80(a["lat"], a["lon"], b["lat"], b["lon"])
        pa = geo.lonlat_to_local(a["lon"], a["lat"])
        pb = geo.lonlat_to_local(b["lon"], b["lat"])
        d_grid = math.hypot(pb["x"] - pa["x"], pb["z"] - pa["z"])
        self.assertAlmostEqual(d_grid / d_geo, 0.9999, delta=2e-4)


class TestRoute(unittest.TestCase):
    def test_reconstruct_from_ids_and_orientation(self):
        r = osm_route.reconstruct_route(get_osm())
        self.assertEqual(r["status"], "ok")
        self.assertTrue(r["usable"])
        self.assertEqual(
            [p["osmNodeId"] for p in r["route"]],
            [6282054869, 6717865188, 4347526780, 4347526786, 3937277730],
        )
        self.assertNotIn(3937261506, [p["osmNodeId"] for p in r["route"]])
        zs = [p["z"] for p in r["route"]]
        self.assertTrue(all(zs[i] < zs[i + 1] for i in range(len(zs) - 1)))
        lats = [p["lat"] for p in r["route"]]
        self.assertTrue(all(lats[i] > lats[i + 1] for i in range(len(lats) - 1)))

    def test_lengths_and_reference(self):
        r = osm_route.reconstruct_route(get_osm())
        ref = json.loads((EXAMPLES / "evidence/geography.json").read_text("utf-8"))
        self.assertAlmostEqual(r["lengthGridMetres"], 92.537032, delta=0.002)
        self.assertAlmostEqual(r["lengthGeodesicMetres"], 92.545252, delta=0.002)
        self.assertLess(abs(r["lengthGeodesicMetres"] - ref["lengthMetres"]), 0.001)
        self.assertLess(abs(r["lengthGridMetres"] - ref["lengthMetres"]), 0.01)

    def test_reorder_invariance(self):
        r1 = osm_route.reconstruct_route(get_osm())
        r2 = osm_route.reconstruct_route(osm_route.reordered_copy(get_osm(), seed=7))
        self.assertEqual(osm_route.route_canonical(r1), osm_route.route_canonical(r2))
        self.assertTrue(r2["usable"])

    def test_broken_link_detected_no_length(self):
        r = osm_route.reconstruct_route(osm_route.broken_link_copy(get_osm(), 4347526780))
        self.assertEqual(r["status"], "broken")
        self.assertFalse(r["usable"])
        self.assertIsNone(r["lengthGridMetres"])
        self.assertTrue(r["brokenLinks"])
        self.assertEqual(r["brokenLinks"][0]["fromNodeId"], 6717865188)
        self.assertEqual(r["brokenLinks"][0]["toNodeId"], 4347526780)

    def test_missing_node_record_detected(self):
        r = osm_route.reconstruct_route(osm_route.missing_node_record_copy(get_osm(), 4347526780))
        self.assertEqual(r["status"], "broken")
        self.assertFalse(r["usable"])
        codes = [e["code"] for e in r["errors"]]
        self.assertIn("missing-node-record", codes)

    def test_snapshot_path_matches_raw_lonlat(self):
        r = osm_route.reconstruct_route(get_osm())
        snap = json.loads((EXAMPLES / "data/kamakura.json").read_text("utf-8"))
        for p, q in zip(r["route"], snap["path"]):
            self.assertAlmostEqual(p["lon"], q[0], places=10)
            self.assertAlmostEqual(p["lat"], q[1], places=10)


class TestTerrain(unittest.TestCase):
    def test_grid_metadata(self):
        g = get_grid()
        self.assertEqual(g.stats["totalRecords"], 1724752)
        self.assertEqual(g.stats["totalFullCells"], 2300000)
        self.assertEqual(g.stats["absentRecords"], 575248)
        self.assertEqual(g.stats["cols"], 2000)
        self.assertEqual(g.stats["rows"], 1150)
        self.assertEqual(g.stats["flagCounts"]["-9999"], 22071)
        self.assertEqual(g.stats["flagCounts"]["0"], 860822)
        self.assertEqual(g.stats["flagCounts"]["1"], 841859)

    def test_anchor_nearest_cell_elevation(self):
        g = get_grid()
        # 最近格心：东 -30122.25、北 -76876.25；局部约 (-0.0437, -0.1154)
        c = g.nearest_cell(-0.043715, -0.115411)
        self.assertIsNotNone(c)
        self.assertEqual(c["value"], 10.3)

    def test_bilinear_and_strict_missing(self):
        g = get_grid()
        r = osm_route.reconstruct_route(get_osm())
        p = r["route"][2]
        s = g.sample_bilinear(p["x"], p["z"])
        self.assertEqual(s["status"], "ok")
        self.assertAlmostEqual(s["height"], 15.0, delta=1e-6)
        corner = max(s["corners"], key=lambda c: c["weight"])
        blank = g.copied_without_cell(corner["i"], corner["j"])
        s2 = blank.sample_bilinear(p["x"], p["z"])
        self.assertEqual(s2["status"], "missing")
        self.assertIsNone(s2["height"])
        self.assertEqual(s2["reason"], "absent-cell")
        self.assertTrue(s2["missingCells"])
        sentinel = g.copied_with_flag(corner["i"], corner["j"], -9999)
        s3 = sentinel.sample_bilinear(p["x"], p["z"])
        self.assertEqual(s3["status"], "missing")
        self.assertEqual(s3["reason"], "sentinel-flag--9999")
        out = g.sample_bilinear(10000.0, 10000.0)
        self.assertEqual(out["status"], "missing")
        self.assertIsNone(out["height"])

    def test_five_point_profile_and_snapshot_not_equal(self):
        g = get_grid()
        r = osm_route.reconstruct_route(get_osm())
        geog = json.loads((EXAMPLES / "evidence/geography.json").read_text("utf-8"))
        snap_terrain = json.loads((EXAMPLES / "data/terrain.json").read_text("utf-8"))
        sampled = [g.sample_bilinear(p["x"], p["z"])["height"] for p in r["route"]]
        expected = [20.2273, 17.4623, 15.0, 11.8394, 10.7900]
        for a, b in zip(sampled, expected):
            self.assertAlmostEqual(a, b, delta=1e-3)
        diffs = [a - b["h"] for a, b in zip(sampled, geog["datumNodes"])]
        self.assertGreater(max(abs(d) for d in diffs), 0.05)
        self.assertTrue(all(abs(d) > 1e-3 for d in diffs))
        # 起点/终点与约 20.18 / 10.73 的参照差在 0.1 米内，但如实分列。
        self.assertAlmostEqual(sampled[0], 20.18, delta=0.1)
        self.assertAlmostEqual(sampled[-1], 10.73, delta=0.1)
        # 复刻快照采样精确重现参照表。
        for p, ref in zip(r["route"], geog["datumNodes"]):
            c = geo.snapshot_simple_local(p["lon"], p["lat"])
            h = terrain_grid.sample_snapshot_terrain(snap_terrain, c["x"], c["z"])
            self.assertAlmostEqual(h, ref["h"], places=9)

    def test_snapshot_cells_equal_nearest_raw_cells(self):
        g = get_grid()
        snap = json.loads((EXAMPLES / "data/terrain.json").read_text("utf-8"))
        valid = nulls = mismatch = 0
        for r, row in enumerate(snap["decimetres"]):
            z = snap["zmin"] + r * snap["step"]
            for c, v in enumerate(row):
                x = snap["xmin"] + c * snap["step"]
                near = g.nearest_cell(x, z)
                if v is None:
                    nulls += 1
                    self.assertIsNone(near)
                else:
                    valid += 1
                    if near is None or abs(near["value"] - v / 10.0) > 0:
                        mismatch += 1
        self.assertEqual(valid, 13467)
        self.assertEqual(nulls, 852)
        self.assertEqual(mismatch, 0)


class TestBuildings(unittest.TestCase):
    def test_gml_counts_and_quality(self):
        g = get_gml()
        meta = g["metadata"]
        self.assertEqual(meta["buildingCount"], 662)
        self.assertEqual(meta["lod2Count"], 96)
        self.assertEqual(meta["lod2SemanticBuildingCount"], 96)
        self.assertEqual(meta["measuredHeightMissingCount"], 13)
        self.assertEqual(sum(1 for r in g["records"] if r["lod0"]["closed"]), 662)
        self.assertEqual(meta["shellManifoldCount"], 662)
        self.assertEqual(meta["rejectedCount"], 0)
        self.assertEqual(meta["degradedCount"], 13)
        self.assertEqual(meta["footprintInteriorHoleBuildingCount"], 5)
        self.assertEqual(meta["semanticSurfaceCounts"]["WallSurface"], 901)
        self.assertEqual(meta["semanticSurfaceCounts"]["RoofSurface"], 401)
        self.assertEqual(meta["semanticSurfaceCounts"]["GroundSurface"], 96)
        self.assertEqual(meta["appearanceImageUriCount"], 96)
        self.assertEqual(meta["appearanceTextureCoordinateCount"], 1306)
        self.assertEqual(g["envelope"]["srsName"], "http://www.opengis.net/def/crs/EPSG/0/6697")

    def test_circle_100m_and_target(self):
        recs = get_gml()["records"]
        circle = [r for r in recs if citygml.footprint_distance(r)["distance"] <= 100]
        self.assertEqual(len(circle), 33)
        self.assertEqual(sum(1 for r in circle if r["lod2"]["present"]), 0)
        valid = [r for r in circle if r["measuredHeightStatus"] == "valid"]
        self.assertEqual(len(valid), 32)
        self.assertEqual(min(r["measuredHeight"] for r in valid), 3.8)
        self.assertEqual(max(r["measuredHeight"] for r in valid), 15.9)
        target = next(r for r in recs if r["id"] == "bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc")
        self.assertEqual(target["measuredHeightStatus"], "missing_-9999")
        self.assertEqual(target["lod1"]["base"], 16.218)
        self.assertEqual(target["lod1"]["top"], 19.218)
        self.assertAlmostEqual(target["lod1"]["geometryHeight"], 3.0, places=9)
        self.assertAlmostEqual(target["_distanceToOrigin"]["distance"] if "_distanceToOrigin" in target else citygml.footprint_distance(target)["distance"], 84.98, delta=0.05)
        self.assertTrue(target["height"]["inferred"])
        self.assertEqual(target["height"]["effectiveHeightSource"], "lod1_geometry_top_minus_bottom")
        nearest = min(recs, key=lambda r: citygml.footprint_distance(r)["distance"])
        self.assertAlmostEqual(citygml.footprint_distance(nearest)["distance"], 11.644, delta=0.01)
        self.assertEqual(nearest["measuredHeight"], 8.8)
        self.assertAlmostEqual(nearest["lod1"]["geometryHeight"], 7.5, places=9)

    def test_snapshot71_coverage_and_differences(self):
        recs = get_gml()["records"]
        by_id = {r["id"]: r for r in recs}
        snap = json.loads((EXAMPLES / "data/plateau.json").read_text("utf-8"))
        snap_ids = [b["id"] for b in snap["buildings"]]
        self.assertEqual(len(snap_ids), 71)
        self.assertTrue(all(bid in by_id for bid in snap_ids))
        snap_circle = [bid for bid in snap_ids if citygml.footprint_distance(by_id[bid])["distance"] <= 100]
        self.assertEqual(len(snap_circle), 32)
        self.assertNotIn("bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc", snap_ids)
        holes_dropped = 0
        matched = total = 0
        for b in snap["buildings"]:
            raw = by_id[b["id"]]
            if raw["lod0"]["interiorRings"]:
                holes_dropped += 1
            ring = raw["lod0"]["exteriorRings"][0]["ring"]
            self.assertEqual(len(b["footprint"]), len(ring))
            rounded = [[round(p["x"], 2), round(p["z"], 2)] for p in ring]
            for px, pz in b["footprint"]:
                total += 1
                if any(abs(px - qx) < 1e-9 and abs(pz - qz) < 1e-9 for qx, qz in rounded):
                    matched += 1
            self.assertEqual(b["height"], raw["measuredHeight"])
            self.assertAlmostEqual(b["base"], raw["lod1"]["base"], delta=0.0051)
        self.assertEqual(holes_dropped, 3)
        self.assertEqual(matched, total)
        self.assertEqual(total, 599)

    def test_deliverable_license_and_restore(self):
        recs = get_gml()["records"]
        source_registry = {
            "plateau-2024-bldg-gml": {
                "file": "52397460_bldg_6697_op.gml",
                "license": "PDL 1.0",
                "attribution": "出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。",
            }
        }
        circle = [r for r in recs if citygml.footprint_distance(r)["distance"] <= 100]
        base = deliverable.build_building_deliverable(circle, source_registry)
        self.assertEqual(base["count"], 33)
        self.assertEqual(len(base["rejected"]), 0)
        base_hash = deliverable.canonical_deliverable(base)
        nearest = "bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499"
        neighbor = "bldg_adf323c2-4daa-4f44-b0a7-08e85a4bfdec"
        missing_license = deliverable.build_building_deliverable(
            circle, source_registry, per_feature_license={nearest: None}
        )
        self.assertEqual(missing_license["count"], 32)
        self.assertNotIn(nearest, [b["id"] for b in missing_license["buildings"]])
        self.assertIn(neighbor, [b["id"] for b in missing_license["buildings"]])
        self.assertEqual(missing_license["rejected"][0]["reason"], "missing-license")
        restored = deliverable.build_building_deliverable(circle, source_registry)
        self.assertEqual(deliverable.canonical_deliverable(restored), base_hash)

    def test_missing_face_and_bad_height_mutations(self):
        tree = ET.parse(RAW / "52397460_bldg_6697_op.gml")
        root = tree.getroot()
        target_el = None
        nearest_el = None
        for el in root.iter(citygml.PREFIX_B + "Building"):
            bid = el.get(citygml.PREFIX_G + "id")
            if bid == "bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc":
                target_el = el
            if bid == "bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499":
                nearest_el = el
        self.assertIsNotNone(target_el)
        self.assertIsNotNone(nearest_el)
        # 缺面：删去一个 surfaceMember。
        assert target_el is not None
        comp = target_el.find(citygml.PREFIX_B + "lod1Solid").find(
            ".//" + citygml.PREFIX_G + "CompositeSurface"
        )
        comp.remove(comp.findall(citygml.PREFIX_G + "surfaceMember")[0])
        rec = citygml.parse_building(target_el)
        self.assertEqual(rec["validation"]["status"], "rejected")
        self.assertTrue(any(e["code"] == "open-lod1-shell" for e in rec["validation"]["errors"]))
        self.assertFalse(rec["lod1"]["shell"]["manifold"])
        # 坏楼高：置 9999，回退几何高并降级。
        assert nearest_el is not None
        nearest_el.find(citygml.PREFIX_B + "measuredHeight").text = "9999"
        rec2 = citygml.parse_building(nearest_el, 70.575)
        self.assertEqual(rec2["measuredHeightStatus"], "invalid-out-of-range")
        self.assertEqual(rec2["validation"]["status"], "degraded")
        self.assertAlmostEqual(rec2["height"]["effectiveHeight"], 7.5, places=9)
        self.assertTrue(rec2["height"]["inferred"])


if __name__ == "__main__":
    unittest.main(verbosity=2)
