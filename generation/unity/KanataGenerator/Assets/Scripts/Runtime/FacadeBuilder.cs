// 建筑外壳与临街立面规则（Unity 端与 Node 规则对齐）：凹角剖分、短边素墙、复杂屋面回退、入口门槛、稳定部位 ID 与人工校正。
using System;
using System.Collections.Generic;
using System.Globalization;
using UnityEngine;

namespace Kanata.Generator
{
    public class BuildingBuildResult
    {
        public SceneObjectData Shell;
        public List<SceneObjectData> Modules = new List<SceneObjectData>();
        public List<string> EdgeIds = new List<string>();
        public List<string> ModuleIds = new List<string>();
        public Dictionary<string, object> Report = new Dictionary<string, object>();
        public List<string> AppliedModuleIds = new List<string>();
    }

    public static class FacadeBuilder
    {
        const float CornerMargin = 0.45f;
        const float MinEdgeLengthForModules = 1.0f;
        const float MinUsableForModule = 0.95f;
        const float MinEntranceWidth = 2.2f;
        const float StreetFrontageMaxMetres = 18f;
        const float FacingDotMin = 0.1f;
        const float MinFloorHeight = 3.0f;
        const float WindowTargetBay = 2.35f;
        const float WindowMaxWidth = 1.55f;
        const float WindowHeightFactor = 0.42f;
        const float MaxGroundAboveBase = 0.35f;
        const float MaxGroundBelowBase = 1.5f;
        const float FrameDepthDefault = 0.14f;
        const float FrameBarDefault = 0.12f;
        const float BalconyMinWidth = 5.0f;
        const float BalconyProbability = 0.42f;

        static uint Hash32(string text)
        {
            uint h = 2166136261u;
            foreach (char c in text) { h ^= c; h *= 16777619u; }
            return h;
        }
        static float Rng01(string a, string b, string c)
        {
            uint state = Hash32(a + "|" + b + "|" + c);
            state = unchecked(state + 0x6d2b79f5u);
            uint t = unchecked((state ^ (state >> 15)) * (1u | state));
            t = unchecked((t + (uint)((int)t ^ (int)(t >> 7))) * (1u | t));
            return ((t ^ (t >> 14)) & 0xFFFFFFFFu) / 4294967296f;
        }
        static string NumStr(float v)
        {
            double r = Math.Round((double)v, 4);
            if (r == 0.0) r = 0.0;
            return r.ToString("0.####", CultureInfo.InvariantCulture);
        }
        static string EdgeKey(int index, Vector2 a, Vector2 b)
        {
            uint h = Hash32(NumStr(a.x) + "," + NumStr(a.y) + "|" + NumStr(b.x) + "," + NumStr(b.y));
            return "e" + index + "-" + h.ToString("x8");
        }

        static void MakeBox(MeshBuilder parts, string mat, string cat, Vector3 center, Vector3 ax, Vector3 ay, Vector3 az, float w, float h, float d, params string[] extraSkip)
        {
            var skip = new List<string> { "-Z" };
            if (extraSkip != null) skip.AddRange(extraSkip);
            parts.AddBox(mat, cat, center, ax, ay, az, w, h, d, skip.ToArray());
        }

        public static BuildingBuildResult Build(BaseMap map, BuildingData building, List<Dictionary<string, object>> corrections, float masterSeed)
        {
            var result = new BuildingBuildResult();
            var poly = GeomUtil.CleanPolygon(building.Footprint);
            float area = Mathf.Abs(GeomUtil.SignedArea(poly));
            var edges = GeomUtil.PolygonEdges(poly);
            bool concave = false;
            for (int i = 0; i < poly.Count; i++)
            {
                Vector2 p0 = poly[(i - 1 + poly.Count) % poly.Count], p1 = poly[i], p2 = poly[(i + 1) % poly.Count];
                float cr = (p1.x - p0.x) * (p2.y - p1.y) - (p1.y - p0.y) * (p2.x - p1.x);
                if (Mathf.Abs(cr) > 1e-4f && Mathf.Sign(cr) != Mathf.Sign(GeomUtil.SignedArea(poly))) concave = true;
            }
            Vector2 centroid = Vector2.zero;
            foreach (var p in poly) centroid += p;
            centroid /= poly.Count;
            bool fanUnsafe = false;
            float signedArea = GeomUtil.SignedArea(poly);
            for (int j = 0; j < poly.Count; j++)
            {
                Vector2 p = poly[j], q = poly[(j + 1) % poly.Count];
                if (((q.x - p.x) * (centroid.y - p.y) - (q.y - p.y) * (centroid.x - p.x)) * signedArea < 0f) fanUnsafe = true;
            }
            bool centroidInside = GeomUtil.PointInPolygon(centroid.x, centroid.y, poly, 1e-4f);
            float top = building.Base + building.Height;
            bool usePyramid = building.Height > 5f && !fanUnsafe && centroidInside;
            float rise = Mathf.Min(1.6f, Mathf.Max(0.6f, building.Height * 0.22f));
            float eave = usePyramid ? top - rise : top;
            float wallHeight = eave - building.Base;
            string roofType = usePyramid ? "pyramid" : "flat";
            string roofReason = fanUnsafe ? "fan_unsafe_contour_triangulated_flat" : !centroidInside ? "centroid_outside_flat" : building.Height <= 5f ? "low_building_flat" : "safe_fan_pyramid";

            var shellParts = new MeshBuilder();
            var shortEdgeIndices = new List<object>();
            foreach (var e in edges) if (e.Length < 1f) shortEdgeIndices.Add(e.Index);
            // 墙体：所有边保留，短边与凹角不漏面。
            foreach (var e in edges)
            {
                float ga = map.Terrain.GroundOrFilled(e.A.x, e.A.y);
                float gb = map.Terrain.GroundOrFilled(e.B.x, e.B.y);
                float bottom = Mathf.Min(building.Base - 0.632f, Mathf.Min(ga - 1.5f, gb - 1.5f));
                Vector3 n = new Vector3(e.Outward.x, 0f, e.Outward.y);
                shellParts.AddQuad("wall", "wall",
                    new Vector3(e.A.x, bottom, e.A.y), new Vector3(e.B.x, bottom, e.B.y),
                    new Vector3(e.B.x, eave, e.B.y), new Vector3(e.A.x, eave, e.A.y), n);
            }
            bool roofOutside = false;
            if (!usePyramid)
            {
                var tris = GeomUtil.TriangulatePolygon(poly);
                foreach (var tri in tris)
                {
                    Vector3 a = new Vector3(poly[tri[0]].x, eave, poly[tri[0]].y);
                    Vector3 b = new Vector3(poly[tri[1]].x, eave, poly[tri[1]].y);
                    Vector3 c = new Vector3(poly[tri[2]].x, eave, poly[tri[2]].y);
                    shellParts.AddTri("roof", "roof", a, b, c, Vector3.up);
                    if (!GeomUtil.PointInPolygon((a.x + b.x + c.x) / 3f, (a.z + b.z + c.z) / 3f, poly, 1e-3f)) roofOutside = true;
                }
            }
            else
            {
                Vector3 apex = new Vector3(centroid.x, top, centroid.y);
                foreach (var e in edges)
                {
                    Vector3 a = new Vector3(e.A.x, eave, e.A.y), b = new Vector3(e.B.x, eave, e.B.y);
                    Vector3 n = Vector3.Cross(b - a, apex - a);
                    if (n.y < 0f) n = -n;
                    shellParts.AddTri("roof", "roof", a, b, apex, n);
                    if (!GeomUtil.PointInPolygon((a.x + b.x + apex.x) / 3f, (a.z + b.z + apex.z) / 3f, poly, 1e-3f)) roofOutside = true;
                }
            }

            // 临街边判定
            var streetEdges = new List<StreetEdgeInfo>();
            var edgeInfos = new List<StreetEdgeInfo>();
            foreach (var e in edges)
            {
                StreetEdgeInfo info = new StreetEdgeInfo { Edge = e, EdgeId = EdgeKey(e.Index, e.A, e.B) };
                result.EdgeIds.Add(info.EdgeId);
                float bestGap = float.MaxValue;
                Vector2 nearPoint = e.Midpoint;
                string roadId = null;
                foreach (var road in map.Roads)
                {
                    float nm; Vector2 qp;
                    float dist = GeomUtil.NearestOnPolyline(e.Midpoint, road.Points, road.Distances, out nm, out qp);
                    float gap = dist - road.Width * 0.5f;
                    if (gap < bestGap) { bestGap = gap; nearPoint = qp; roadId = road.Id; }
                }
                if (map.Route != null)
                {
                    float nm; Vector2 qp;
                    float dist = GeomUtil.NearestOnPolyline(e.Midpoint, map.Route.Points, map.Route.Distances, out nm, out qp);
                    float gap = dist - map.Route.Width * 0.5f;
                    if (gap < bestGap) { bestGap = gap; nearPoint = qp; roadId = map.Route.Id; }
                }
                Vector2 v = nearPoint - e.Midpoint;
                float facing = v.magnitude > 1e-5f ? Vector2.Dot(e.Outward, v.normalized) : 1f;
                info.FrontageGap = bestGap;
                info.FacingDot = facing;
                info.NearestRoadId = roadId;
                info.StreetFacing = bestGap <= StreetFrontageMaxMetres && facing >= FacingDotMin;
                edgeInfos.Add(info);
                if (info.StreetFacing) streetEdges.Add(info);
            }
            streetEdges.Sort((a, b) => {
                int c = a.FrontageGap.CompareTo(b.FrontageGap);
                if (c != 0) return c;
                c = b.Edge.Length.CompareTo(a.Edge.Length);
                return c != 0 ? c : a.Edge.Index.CompareTo(b.Edge.Index);
            });
            StreetEdgeInfo entranceEdge = null;
            string entranceFallback = null;
            var thresholdChecks = new List<object>();
            foreach (var info in streetEdges)
            {
                float gm = map.Terrain.GroundOrFilled(info.Edge.Midpoint.x, info.Edge.Midpoint.y);
                float delta = gm - building.Base;
                float usable = info.Edge.Length - 2f * CornerMargin;
                bool tooNarrow = info.Edge.Length < MinEdgeLengthForModules || usable < MinEntranceWidth;
                bool buried = delta > MaxGroundAboveBase;
                bool tooHigh = delta < -MaxGroundBelowBase;
                bool ok = !tooNarrow && !buried && !tooHigh;
                info.ThresholdDelta = delta;
                info.ThresholdOk = ok;
                thresholdChecks.Add(new Dictionary<string, object> {
                    { "edgeId", info.EdgeId }, { "edgeIndex", info.Edge.Index }, { "length", info.Edge.Length },
                    { "thresholdDelta", delta }, { "ok", ok },
                    { "reason", tooNarrow ? "too_narrow" : buried ? "ground_above_floor" : tooHigh ? "floor_too_high" : null }
                });
                if (ok && entranceEdge == null) entranceEdge = info;
            }
            if (entranceEdge == null)
            {
                if (streetEdges.Count == 0) entranceFallback = "no_street_facing_edge";
                else
                {
                    bool allNarrow = true, anyBuried = false, anyHigh = false;
                    foreach (var info in streetEdges)
                    {
                        float usable = info.Edge.Length - 2f * CornerMargin;
                        bool narrow = info.Edge.Length < MinEdgeLengthForModules || usable < MinEntranceWidth;
                        if (!narrow) allNarrow = false;
                        if (info.ThresholdDelta > MaxGroundAboveBase) anyBuried = true;
                        if (info.ThresholdDelta < -MaxGroundBelowBase) anyHigh = true;
                    }
                    entranceFallback = allNarrow ? "insufficient_margin_for_entrance" : anyBuried ? "threshold_above_floor" : anyHigh ? "threshold_too_high" : "no_suitable_entrance_edge";
                }
            }

            // 立面模块规划
            var plans = new List<ModulePlan>();
            var facadeEdgeReports = new List<object>();
            var fallbackReasons = new List<string>();
            foreach (var info in edgeInfos)
            {
                var e = info.Edge;
                if (!info.StreetFacing)
                {
                    facadeEdgeReports.Add(new Dictionary<string, object> { { "edgeId", info.EdgeId }, { "edgeIndex", e.Index }, { "length", e.Length }, { "streetFacing", false }, { "modules", 0 }, { "reason", "not_street_facing" } });
                    continue;
                }
                if (e.Length < MinEdgeLengthForModules)
                {
                    fallbackReasons.Add("short_edge:" + info.EdgeId);
                    facadeEdgeReports.Add(new Dictionary<string, object> { { "edgeId", info.EdgeId }, { "edgeIndex", e.Index }, { "length", e.Length }, { "streetFacing", true }, { "modules", 0 }, { "reason", "short_edge_plain_wall" } });
                    continue;
                }
                float usable = e.Length - 2f * CornerMargin;
                if (usable < MinUsableForModule)
                {
                    fallbackReasons.Add("insufficient_margin:" + info.EdgeId);
                    facadeEdgeReports.Add(new Dictionary<string, object> { { "edgeId", info.EdgeId }, { "edgeIndex", e.Index }, { "length", e.Length }, { "streetFacing", true }, { "modules", 0 }, { "reason", "insufficient_margin_plain_wall" } });
                    continue;
                }
                int floors = Mathf.Max(1, Mathf.FloorToInt(wallHeight / MinFloorHeight));
                float floorPitch = wallHeight / floors;
                int n = Mathf.Max(1, Mathf.FloorToInt(usable / WindowTargetBay));
                float bay = usable / n;
                float winW = Mathf.Min(WindowMaxWidth, Mathf.Max(0.6f, bay * 0.62f));
                float winH = Mathf.Min(1.4f, floorPitch * WindowHeightFactor);
                bool isEntranceEdge = entranceEdge != null && entranceEdge.EdgeId == info.EdgeId;
                int doorSlot = isEntranceEdge ? (n - 1) / 2 : -1;
                int moduleCount = 0;
                for (int floor = 0; floor < floors; floor++)
                {
                    for (int slot = 0; slot < n; slot++)
                    {
                        bool isEntrance = isEntranceEdge && floor == 0 && slot == doorSlot;
                        var plan = new ModulePlan
                        {
                            ModuleId = building.Id + "/" + info.EdgeId + "/f" + floor + "/s" + slot,
                            EdgeId = info.EdgeId, EdgeIndex = e.Index, Floor = floor, Slot = slot,
                            FloorPitch = floorPitch, UOffset = -usable * 0.5f + (slot + 0.5f) * bay,
                            Kind = isEntrance ? "entrance" : "window", BaseKind = isEntrance ? "entrance" : "window",
                            Width = isEntrance ? Mathf.Min(1.25f, winW * 1.05f) : winW,
                            Height = isEntrance ? Mathf.Min(2.25f, floorPitch * 0.72f) : winH,
                            CenterV = isEntrance ? 0f : 0.55f * floorPitch,
                            FrameDepth = FrameDepthDefault, FrameBar = FrameBarDefault, Awning = false,
                            Edge = e
                        };
                        plans.Add(plan);
                        result.ModuleIds.Add(plan.ModuleId);
                        moduleCount++;
                    }
                }
                if (e.Length >= BalconyMinWidth && floors >= 2)
                {
                    if (Rng01(masterSeed.ToString(CultureInfo.InvariantCulture) + "|balcony", building.Id, info.EdgeId) < BalconyProbability)
                    {
                        var bplan = new ModulePlan
                        {
                            ModuleId = building.Id + "/" + info.EdgeId + "/balcony",
                            EdgeId = info.EdgeId, EdgeIndex = e.Index, Floor = 1, Slot = null,
                            FloorPitch = floorPitch, UOffset = 0f, Kind = "balcony", BaseKind = "balcony",
                            Width = Mathf.Min(4.4f, e.Length - 1f), Height = 0.9f, CenterV = 0f,
                            Edge = e
                        };
                        plans.Add(bplan);
                        result.ModuleIds.Add(bplan.ModuleId);
                        moduleCount++;
                    }
                }
                facadeEdgeReports.Add(new Dictionary<string, object> { { "edgeId", info.EdgeId }, { "edgeIndex", e.Index }, { "length", e.Length }, { "streetFacing", true }, { "modules", moduleCount }, { "reason", "modules" } });
            }

            // 人工校正：只在稳定 moduleId 上覆盖，不改种子/其他模块。
            foreach (var corr in corrections)
            {
                var target = corr.ContainsKey("target") ? corr["target"] as Dictionary<string, object> : null;
                if (target == null || MiniJson.Str(target, "buildingId") != building.Id) continue;
                string tModule = MiniJson.Str(target, "moduleId");
                string tEdge = MiniJson.Str(target, "edgeId");
                ModulePlan plan = null;
                foreach (var p in plans) if (p.ModuleId == tModule && p.EdgeId == tEdge) { plan = p; break; }
                if (plan == null || plan.Kind == "balcony") continue;
                var nv = corr.ContainsKey("new") ? corr["new"] as Dictionary<string, object> : null;
                if (nv == null) continue;
                string newKind = MiniJson.Str(nv, "kind");
                if (!string.IsNullOrEmpty(newKind) && newKind != plan.Kind && (newKind == "window" || newKind == "entrance"))
                {
                    plan.Kind = newKind;
                    if (newKind == "entrance")
                    {
                        plan.Width = Mathf.Min(1.25f, Mathf.Max(1f, plan.Width * 1.02f));
                        plan.Height = Mathf.Min(2.25f, plan.FloorPitch * 0.72f);
                        plan.CenterV = 0f;
                    }
                    else
                    {
                        plan.Height = Mathf.Min(1.4f, plan.FloorPitch * WindowHeightFactor);
                        plan.CenterV = 0.55f * plan.FloorPitch;
                    }
                }
                double fd = MiniJson.Num(nv, "frameDepth");
                if (!double.IsNaN(fd) && fd > 0) plan.FrameDepth = (float)fd;
                double fb = MiniJson.Num(nv, "frameBar");
                if (!double.IsNaN(fb) && fb > 0) plan.FrameBar = (float)fb;
                if (nv.ContainsKey("awning")) plan.Awning = MiniJson.Bool(nv, "awning", false);
                double ws = MiniJson.Num(nv, "widthScale");
                if (!double.IsNaN(ws) && ws > 0)
                {
                    float scale = Mathf.Clamp((float)ws, 0.5f, 1.4f);
                    plan.Width *= scale;
                    plan.Height *= scale;
                }
                plan.CorrectionId = MiniJson.Str(corr, "id");
                plan.CorrectionRecord = corr;
                result.AppliedModuleIds.Add(plan.ModuleId);
            }

            // 生成模块几何
            foreach (var plan in plans)
            {
                var parts = new MeshBuilder();
                BuildModuleGeometry(parts, plan, building, map);
                string nodeId = "facade:" + plan.ModuleId;
                var extras = new Dictionary<string, object>
                {
                    { "id", nodeId }, { "layer", "facade" }, { "kind", "facade-module" }, { "buildingId", building.Id },
                    { "moduleId", plan.ModuleId }, { "edgeId", plan.EdgeId }, { "edgeIndex", plan.EdgeIndex },
                    { "floor", plan.Floor }, { "slot", plan.Slot.HasValue ? (object)plan.Slot.Value : null },
                    { "moduleKind", plan.Kind }, { "baseKind", plan.BaseKind },
                    { "source", plan.CorrectionId != null ? "correction:" + plan.CorrectionId : "facade-rule" },
                    { "correctionId", plan.CorrectionId },
                    { "wallSegment", new Dictionary<string, object> { { "a", new List<object> { (double)plan.Edge.A.x, (double)plan.Edge.A.y } }, { "b", new List<object> { (double)plan.Edge.B.x, (double)plan.Edge.B.y } } } }
                };
                if (plan.CorrectionId != null)
                {
                    extras["originalValue"] = plan.CorrectionRecord.ContainsKey("original") ? plan.CorrectionRecord["original"] : null;
                    extras["newValue"] = plan.CorrectionRecord.ContainsKey("new") ? plan.CorrectionRecord["new"] : null;
                }
                var mod = new SceneObjectData
                {
                    Id = nodeId, Kind = "facade-module", Layer = "facade", SourceId = building.Id,
                    SeedKey = building.Id, OwnerBuildingId = building.Id, Builder = parts, Extras = extras
                };
                result.Modules.Add(mod);
            }

            var shellExtras = new Dictionary<string, object>
            {
                { "id", "building:" + building.Id }, { "layer", "building" }, { "kind", "building" },
                { "buildingId", building.Id }, { "sourceId", building.SourceId }, { "source", building.Source },
                { "base", building.Base }, { "height", building.Height }, { "top", top }, { "eave", eave },
                { "roofType", roofType }, { "roofReason", roofReason }, { "footprintArea", area },
                { "usage", building.Usage }, { "centroid", new List<object> { (double)centroid.x, (double)centroid.y } },
                { "wallSegmentCount", edges.Count }, { "shortEdgeCount", shortEdgeIndices.Count },
                { "concave", concave }, { "fanUnsafe", fanUnsafe }, { "roofTrianglesInside", !roofOutside }
            };
            result.Shell = new SceneObjectData
            {
                Id = "building:" + building.Id, Kind = "building", Layer = "building", SourceId = building.SourceId,
                SeedKey = building.Id, OwnerBuildingId = building.Id, Builder = shellParts, Extras = shellExtras,
                CentroidX = centroid.x
            };

            var streetEdgeReport = new List<object>();
            foreach (var info in streetEdges)
                streetEdgeReport.Add(new Dictionary<string, object> { { "edgeId", info.EdgeId }, { "edgeIndex", info.Edge.Index }, { "length", info.Edge.Length }, { "frontageGap", info.FrontageGap }, { "facingDot", info.FacingDot }, { "nearestRoadId", info.NearestRoadId } });
            int windows = 0, entrances = 0, balconies = 0;
            var moduleReport = new List<object>();
            foreach (var p in plans)
            {
                if (p.Kind == "window") windows++; else if (p.Kind == "entrance") entrances++; else if (p.Kind == "balcony") balconies++;
                moduleReport.Add(new Dictionary<string, object> {
                    { "moduleId", p.ModuleId }, { "edgeId", p.EdgeId }, { "edgeIndex", p.EdgeIndex }, { "floor", p.Floor },
                    { "slot", p.Slot.HasValue ? (object)p.Slot.Value : null }, { "kind", p.Kind }, { "baseKind", p.BaseKind },
                    { "width", p.Width }, { "height", p.Height }, { "correctionId", p.CorrectionId },
                    { "params", new Dictionary<string, object> { { "frameDepth", p.FrameDepth }, { "frameBar", p.FrameBar }, { "awning", p.Awning } } }
                });
            }
            result.Report = new Dictionary<string, object>
            {
                { "buildingId", building.Id }, { "base", building.Base }, { "height", building.Height }, { "top", top }, { "eave", eave },
                { "footprintArea", area }, { "edges", edges.Count }, { "shortEdgeIndices", shortEdgeIndices },
                { "concave", concave }, { "fanUnsafe", fanUnsafe }, { "roofType", roofType }, { "roofReason", roofReason },
                { "roofOutsideTriangles", roofOutside ? 1 : 0 }, { "centroidInside", centroidInside },
                { "streetEdges", streetEdgeReport }, { "entranceEdgeId", entranceEdge != null ? entranceEdge.EdgeId : null },
                { "entranceFallback", entranceFallback }, { "thresholdChecks", thresholdChecks },
                { "facadeEdges", facadeEdgeReports }, { "fallbackReasons", fallbackReasons },
                { "counts", new Dictionary<string, object> { { "windows", windows }, { "entrances", entrances }, { "balconies", balconies } } },
                { "modules", moduleReport }
            };
            return result;
        }

        class StreetEdgeInfo
        {
            public EdgeInfo Edge;
            public string EdgeId;
            public float FrontageGap, FacingDot, ThresholdDelta;
            public string NearestRoadId;
            public bool StreetFacing, ThresholdOk;
        }

        class ModulePlan
        {
            public string ModuleId, EdgeId, Kind, BaseKind, CorrectionId;
            public int EdgeIndex, Floor;
            public int? Slot;
            public float FloorPitch, UOffset, Width, Height, CenterV, FrameDepth, FrameBar;
            public bool Awning;
            public EdgeInfo Edge;
            public Dictionary<string, object> CorrectionRecord;
        }

        static void BuildModuleGeometry(MeshBuilder parts, ModulePlan plan, BuildingData building, BaseMap map)
        {
            EdgeInfo edge = plan.Edge;
            float midX = (edge.A.x + edge.B.x) * 0.5f, midZ = (edge.A.y + edge.B.y) * 0.5f;
            Vector3 ax = new Vector3(edge.Tangent.x, 0f, edge.Tangent.y);
            Vector3 ay = Vector3.up;
            Vector3 az = new Vector3(edge.Outward.x, 0f, edge.Outward.y);
            Vector3 Point(float u, float y, float d) { return new Vector3(midX + edge.Tangent.x * u + edge.Outward.x * d, y, midZ + edge.Tangent.y * u + edge.Outward.y * d); }
            float floorY = building.Base + plan.Floor * plan.FloorPitch;
            float u = plan.UOffset;
            float depth = plan.FrameDepth, bar = plan.FrameBar;
            if (plan.Kind == "balcony")
            {
                float w = plan.Width, d = 0.9f;
                MakeBox(parts, "stone", "stone", Point(u, floorY - 0.09f, d * 0.5f), ax, ay, az, w, 0.12f, d);
                MakeBox(parts, "trim", "trim", Point(u, floorY + 0.82f, d - 0.03f), ax, ay, az, w, 0.06f, 0.06f);
                MakeBox(parts, "trim", "trim", Point(u - w * 0.5f + 0.03f, floorY + 0.42f, d - 0.03f), ax, ay, az, 0.06f, 0.84f, 0.06f);
                MakeBox(parts, "trim", "trim", Point(u + w * 0.5f - 0.03f, floorY + 0.42f, d - 0.03f), ax, ay, az, 0.06f, 0.84f, 0.06f);
                for (int k = 1; k <= 3; k++)
                {
                    float uu = u - w * 0.5f + w * k / 4f;
                    MakeBox(parts, "trim", "trim", Point(uu, floorY + 0.42f, d - 0.03f), ax, ay, az, 0.035f, 0.78f, 0.035f);
                }
                return;
            }
            if (plan.Kind == "window")
            {
                float w = plan.Width, h = plan.Height, cy = floorY + plan.CenterV;
                parts.AddFrontQuad("glass", "glass", Point(u, cy, 0.055f), ax, ay, az, w, h);
                MakeBox(parts, "trim", "trim", Point(u - w * 0.5f - bar * 0.5f, cy, depth * 0.5f), ax, ay, az, bar, h + bar, depth, "+Y", "-Y");
                MakeBox(parts, "trim", "trim", Point(u + w * 0.5f + bar * 0.5f, cy, depth * 0.5f), ax, ay, az, bar, h + bar, depth, "+Y", "-Y");
                MakeBox(parts, "trim", "trim", Point(u, cy + h * 0.5f + bar * 0.5f, depth * 0.5f), ax, ay, az, w + 2f * bar, bar, depth, "+X", "-X");
                MakeBox(parts, "trim", "trim", Point(u, cy - h * 0.5f - bar * 0.5f, depth * 0.5f), ax, ay, az, w + 2f * bar, bar, depth, "+X", "-X");
                MakeBox(parts, "trim", "trim", Point(u, cy - h * 0.5f - bar - 0.04f, depth * 0.5f + 0.03f), ax, ay, az, w + 2f * bar + 0.14f, 0.08f, depth + 0.12f, "+X", "-X", "-Y");
                parts.AddFrontQuad("trim", "trim", Point(u, cy, depth * 0.82f), ax, ay, az, 0.045f, h);
                if (plan.Awning)
                {
                    float ay2 = cy + h * 0.5f + bar + 0.16f;
                    MakeBox(parts, "trim", "trim", Point(u, ay2, 0.34f), ax, ay, az, w + 0.55f, 0.07f, 0.68f);
                    MakeBox(parts, "trim", "trim", Point(u, ay2 - 0.1f, 0.66f), ax, ay, az, w + 0.55f, 0.16f, 0.06f);
                }
                return;
            }
            // 入口
            float dw = plan.Width, dh = plan.Height;
            float bottom = floorY + 0.02f;
            float cy2 = bottom + dh * 0.5f;
            MakeBox(parts, "trim", "trim", Point(u - dw * 0.5f - bar * 0.5f, cy2, depth * 0.5f), ax, ay, az, bar, dh + bar, depth);
            MakeBox(parts, "trim", "trim", Point(u + dw * 0.5f + bar * 0.5f, cy2, depth * 0.5f), ax, ay, az, bar, dh + bar, depth);
            MakeBox(parts, "trim", "trim", Point(u, bottom + dh + bar * 0.5f + 0.02f, depth * 0.5f), ax, ay, az, dw + 2f * bar, bar, depth);
            parts.AddFrontQuad("door", "door", Point(u, cy2, 0.06f), ax, ay, az, dw, dh);
            MakeBox(parts, "trim", "trim", Point(u + dw * 0.32f, bottom + dh * 0.5f, 0.105f), ax, ay, az, 0.055f, 0.42f, 0.055f);
            parts.AddFrontQuad("glass", "glass", Point(u, cy2 + dh * 0.14f, 0.075f), ax, ay, az, dw * 0.62f, dh * 0.38f);
            float groundMid = map.Terrain.GroundOrFilled(midX, midZ);
            float drop = building.Base - groundMid;
            if (!float.IsNaN(drop) && drop > 0.12f)
            {
                int steps = Mathf.Clamp(Mathf.CeilToInt(drop / 0.16f), 1, 5);
                for (int k = 0; k < steps; k++)
                {
                    float sy = bottom - 0.08f - k * 0.16f;
                    MakeBox(parts, "stone", "stone", Point(u, sy, 0.34f + k * 0.3f), ax, ay, az, dw + 0.5f, 0.16f, 0.32f);
                }
            }
            if (plan.Awning)
            {
                float ay2 = bottom + dh + bar + 0.2f;
                MakeBox(parts, "trim", "trim", Point(u, ay2, 0.36f), ax, ay, az, dw + 0.6f, 0.08f, 0.72f);
                MakeBox(parts, "trim", "trim", Point(u, ay2 - 0.11f, 0.7f), ax, ay, az, dw + 0.6f, 0.18f, 0.06f);
            }
        }
    }
}
