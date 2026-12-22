// 由基础模型生成全部场景对象与独立场景说明（Unity 制作端）。
using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace Kanata.Generator
{
    public class SceneObjectData
    {
        public string Id, Kind, Layer, SourceId, SeedKey, OwnerBuildingId;
        public float CentroidX;
        public MeshBuilder Builder;
        public Dictionary<string, object> Extras = new Dictionary<string, object>();
        public string GeometryHash;
        public int Vertices, Triangles;
    }

    public class SceneBuildResult
    {
        public BaseMap Map;
        public List<SceneObjectData> Objects = new List<SceneObjectData>();
        public List<Dictionary<string, object>> BuildingReports = new List<Dictionary<string, object>>();
        public Dictionary<string, object> BuildingRisks = new Dictionary<string, object>();
        public Dictionary<string, object> FacadeSummary = new Dictionary<string, object>();
        public List<Dictionary<string, object>> CorrectionsApplied = new List<Dictionary<string, object>>();
        public List<Dictionary<string, object>> InvalidCorrections = new List<Dictionary<string, object>>();
        public Dictionary<string, object> TerrainMeta = new Dictionary<string, object>();
    }

    public static class SceneBuilder
    {
        static readonly Dictionary<string, float> Widths = new Dictionary<string, float>
        {
            { "trunk", 9.4f }, { "tertiary", 5.6f }, { "service", 3.45f }, { "residential", 4.1f },
            { "unclassified", 4.34f }, { "footway", 1.54f }, { "steps", 1.65f }, { "pedestrian", 1.82f },
            { "path", 1.3f }, { "living_street", 4.0f }, { "track", 2.8f }
        };

        static float ComputeRoadElevation(BaseMap map, RoadData road, float x, float z)
        {
            if (map.Route != null)
            {
                float m; Vector2 qp;
                float d = GeomUtil.NearestOnPolyline(new Vector2(x, z), map.Route.Points, map.Route.Distances, out m, out qp);
                float threshold = Mathf.Max(map.Route.Width, road.Width) * 0.5f + 1.5f;
                if (d <= threshold) return map.Route.At(m).y;
            }
            float raw = map.Terrain.SampleRaw(x, z);
            return float.IsNaN(raw) ? map.Terrain.SampleMesh(x, z) : raw;
        }

        static SceneObjectData BuildTerrain(SceneBuildResult result)
        {
            BaseMap map = result.Map;
            TerrainGrid terrain = map.Terrain;
            int cols = terrain.Cols, rows = terrain.Rows;
            float step = terrain.Step, xmin = terrain.Xmin, zmin = terrain.Zmin;
            float[,] graded = (float[,])terrain.Heights.Clone();
            int affected = 0;
            float maxDelta = 0f;
            var sortedRoads = new List<RoadData>(map.Roads);
            sortedRoads.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            for (int j = 0; j < rows; j++)
            {
                for (int i = 0; i < cols; i++)
                {
                    float x = xmin + i * step, z = zmin + j * step;
                    float y = terrain.Heights[j, i];
                    if (map.Route != null)
                    {
                        foreach (var road in sortedRoads)
                        {
                            float nm; Vector2 qp;
                            float d = GeomUtil.NearestOnPolyline(new Vector2(x, z), road.Points, road.Distances, out nm, out qp);
                            float half = road.Width * 0.5f;
                            if (d > half + 3.5f) continue;
                            float roadY = ComputeRoadElevation(map, road, qp.x, qp.y);
                            float w = 1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(half + 0.8f, half + 3.5f, d));
                            y = Mathf.Lerp(y, roadY - 0.05f, w);
                        }
                        float rm; Vector2 rqp;
                        float rd = GeomUtil.NearestOnPolyline(new Vector2(x, z), map.Route.Points, map.Route.Distances, out rm, out rqp);
                        float rhalf = map.Route.Width * 0.5f;
                        if (rd <= rhalf + 4f)
                        {
                            float w = 1f - Mathf.SmoothStep(0f, 1f, Mathf.InverseLerp(rhalf + 0.8f, rhalf + 4f, rd));
                            y = Mathf.Lerp(y, map.Route.At(rm).y - 0.045f, w);
                        }
                    }
                    float delta = Mathf.Abs(y - terrain.Heights[j, i]);
                    if (delta > 1e-6f) affected++;
                    maxDelta = Mathf.Max(maxDelta, delta);
                    graded[j, i] = y;
                }
            }
            var normals = new Vector3[rows, cols];
            for (int j = 0; j < rows; j++)
            {
                for (int i = 0; i < cols; i++)
                {
                    float hl = graded[j, Mathf.Max(0, i - 1)], hr = graded[j, Mathf.Min(cols - 1, i + 1)];
                    float hd = graded[Mathf.Max(0, j - 1), i], hu = graded[Mathf.Min(rows - 1, j + 1), i];
                    Vector3 n = new Vector3((hl - hr) / (2f * step), 1f, (hd - hu) / (2f * step)).normalized;
                    normals[j, i] = n;
                }
            }
            var builder = new MeshBuilder();
            var pos = new List<Vector3>();
            var nrm = new List<Vector3>();
            var uvs = new List<Vector2>();
            var idx = new List<int>();
            for (int j = 0; j < rows; j++)
                for (int i = 0; i < cols; i++)
                {
                    float x = xmin + i * step, z = zmin + j * step;
                    pos.Add(new Vector3(x, graded[j, i], z));
                    nrm.Add(normals[j, i]);
                    uvs.Add(new Vector2(x * 0.12f, z * 0.12f));
                }
            for (int j = 0; j < rows - 1; j++)
                for (int i = 0; i < cols - 1; i++)
                {
                    int a = j * cols + i, b = j * cols + i + 1, c = (j + 1) * cols + i, d = (j + 1) * cols + i + 1;
                    idx.Add(a); idx.Add(c); idx.Add(b);
                    idx.Add(b); idx.Add(c); idx.Add(d);
                }
            builder.AddIndexed("terrain", "terrain", pos, nrm, uvs, idx);
            var extras = new Dictionary<string, object>
            {
                { "id", "layer:terrain" }, { "layer", "terrain" }, { "kind", "terrain" },
                { "grid", new Dictionary<string, object> { { "xmin", xmin }, { "zmin", zmin }, { "step", step }, { "cols", cols }, { "rows", rows } } },
                { "missingCount", terrain.Missing.Count },
                { "fill", terrain.FillInfo },
                { "grading", new Dictionary<string, object> { { "rule", "road/route corridor graded toward route profile and road bed; outside untouched" }, { "affectedVertices", affected }, { "maxDeltaMetres", maxDelta } } }
            };
            result.TerrainMeta = new Dictionary<string, object>
            {
                { "model", terrain.Model }, { "xmin", terrain.Xmin }, { "zmin", terrain.Zmin }, { "step", terrain.Step },
                { "cols", terrain.Cols }, { "rows", terrain.Rows },
                { "extent", new Dictionary<string, object> { { "xmin", terrain.Xmin }, { "xmax", terrain.XMax }, { "zmin", terrain.Zmin }, { "zmax", terrain.ZMax } } },
                { "missingCount", terrain.Missing.Count }, { "fill", terrain.FillInfo },
                { "grading", extras["grading"] }
            };
            return new SceneObjectData
            {
                Id = "layer:terrain", Kind = "terrain", Layer = "terrain", SourceId = "terrain", SeedKey = "terrain",
                Builder = builder, Extras = extras
            };
        }

        // 通用带状网格：每段加左/中/右顶点，中心线精确落在路线剖面上。
        static void Ribbon(MeshBuilder parts, string mat, string cat, List<Vector2> points, float width, Func<int, Vector2, float> yAt, float lift)
        {
            if (points == null || points.Count < 2) return;
            int n = points.Count;
            var normals = new Vector2[n];
            for (int i = 0; i < n; i++)
            {
                Vector2 p = points[i];
                Vector2? d1 = i > 0 ? (p - points[i - 1]).normalized : (Vector2?)null;
                Vector2? d2 = i < n - 1 ? (points[i + 1] - p).normalized : (Vector2?)null;
                Vector2 tan;
                if (d1.HasValue && d2.HasValue)
                {
                    Vector2 avg = d1.Value + d2.Value;
                    tan = avg.sqrMagnitude > 1e-10f ? avg.normalized : d1.Value;
                }
                else tan = (d1 ?? d2 ?? new Vector2(0, 1)).normalized;
                Vector2 nn = new Vector2(-tan.y, tan.x);
                float miter = 1f;
                if (d1.HasValue && d2.HasValue)
                {
                    float dot = Vector2.Dot(nn, new Vector2(-d1.Value.y, d1.Value.x));
                    miter = Mathf.Clamp(1f / Mathf.Max(0.35f, dot), 0.5f, 2f);
                }
                normals[i] = nn * miter;
            }
            Vector3 Vert(int i, float lateral)
            {
                Vector2 p = points[i];
                Vector2 nn = normals[i];
                float x = p.x + nn.x * lateral, z = p.y + nn.y * lateral;
                float y = yAt(i, p) + lift;
                return new Vector3(x, y, z);
            }
            for (int i = 1; i < n; i++)
            {
                float off0 = -width * 0.5f, off1 = width * 0.5f;
                Vector3 Lp = Vert(i - 1, off0), Mp = Vert(i - 1, 0f), Rp = Vert(i - 1, off1);
                Vector3 Lc = Vert(i, off0), Mc = Vert(i, 0f), Rc = Vert(i, off1);
                var positions = new List<Vector3> { Lp, Mp, Rp, Lc, Mc, Rc };
                var nrm = new List<Vector3> { Vector3.up, Vector3.up, Vector3.up, Vector3.up, Vector3.up, Vector3.up };
                var uvs = new List<Vector2>();
                foreach (var v in positions) uvs.Add(new Vector2(v.x * 0.5f + v.z * 0.13f, v.y * 0.5f + v.z * 0.07f));
                var indices = new List<int> { 0, 1, 4, 0, 4, 3, 1, 2, 5, 1, 5, 4 };
                parts.AddIndexed(mat, cat, positions, nrm, uvs, indices);
            }
        }

        static SceneObjectData BuildRoad(BaseMap map, RoadData road)
        {
            var parts = new MeshBuilder();
            var pts = new List<Vector2>(road.Points);
            Func<int, Vector2, float> yAt = (i, p) => ComputeRoadElevation(map, road, p.x, p.y);
            bool built = false;
            if (map.Route != null && map.Route.FollowsRoadFeatureId != road.Id)
            {
                float minDist = float.MaxValue;
                int overlap = 0;
                for (int i = 0; i <= 40; i++)
                {
                    Vector2 p = MapReaders.Sample2D(road.Points, road.Distances, road.Length * i / 40f);
                    float nm; Vector2 qp;
                    float d = GeomUtil.NearestOnPolyline(p, map.Route.Points, map.Route.Distances, out nm, out qp);
                    if (d < minDist) minDist = d;
                    if (d <= 0.3f) overlap++;
                }
                bool sameAsRoute = overlap / 41f > 0.7f;
                if (!sameAsRoute && minDist <= map.Route.Width * 0.5f + road.Width * 0.5f + 1f)
                {
                    var run = new List<Vector2>();
                    Action flush = () => {
                        if (run.Count >= 2)
                        {
                            float len = 0f;
                            for (int i = 1; i < run.Count; i++) len += Vector2.Distance(run[i], run[i - 1]);
                            if (len > 0.15f) Ribbon(parts, "roadAsphalt", "roadAsphalt", new List<Vector2>(run), road.Width, yAt, 0.006f);
                        }
                        run.Clear();
                    };
                    for (float s = 0f; s <= road.Length + 1e-5f; s += 0.5f)
                    {
                        Vector2 p = MapReaders.Sample2D(road.Points, road.Distances, Mathf.Min(s, road.Length));
                        float nm; Vector2 qp;
                        float d = GeomUtil.NearestOnPolyline(p, map.Route.Points, map.Route.Distances, out nm, out qp);
                        if (d > map.Route.Width * 0.5f - 0.05f) run.Add(p); else flush();
                    }
                    flush();
                    built = true;
                }
            }
            if (!built)
            {
                if (map.Route != null && map.Route.FollowsRoadFeatureId == road.Id && road.Id == map.Route.FollowsRoadFeatureId)
                {
                    // 跟随主路线的车行道：顶点高程按路线里程取值，仍略低于主路线带 4 毫米。
                    Func<int, Vector2, float> routeYAt = (i, p) => {
                        float nm; Vector2 qp;
                        float d = GeomUtil.NearestOnPolyline(p, map.Route.Points, map.Route.Distances, out nm, out qp);
                        return map.Route.At(nm).y - 0.004f;
                    };
                    Ribbon(parts, "roadAsphalt", "roadAsphalt", pts, road.Width, routeYAt, 0f);
                }
                else Ribbon(parts, "roadAsphalt", "roadAsphalt", pts, road.Width, yAt, 0.006f);
            }
            return new SceneObjectData
            {
                Id = "road:" + road.SourceId, Kind = "road", Layer = "road", SourceId = road.SourceId, SeedKey = "road:" + road.SourceId,
                Builder = parts, Extras = new Dictionary<string, object> {
                    { "id", "road:" + road.SourceId }, { "layer", "road" }, { "kind", "road" }, { "sourceId", road.SourceId },
                    { "roadKind", road.Kind }, { "widthMetres", road.Width }, { "lengthMetres", road.Length }
                }
            };
        }

        static SceneObjectData BuildRouteObject(BaseMap map, RouteData route, List<Dictionary<string, object>> openings)
        {
            var parts = new MeshBuilder();
            Func<int, Vector2, float> routeYAt = (i, p) => route.Elevations[Mathf.Min(i, route.Elevations.Count - 1)];
            Ribbon(parts, "roadRoute", "roadRoute", route.Points, route.Width, routeYAt, 0.01f);
            // 路肩：0.5 米里程采样，按支路开口留缺口。
            float half = route.Width * 0.5f, shoulderWidth = 0.45f;
            for (int side = -1; side <= 1; side += 2)
            {
                Vector3 Sample(float m, float lateral)
                {
                    Vector3 p = route.At(m);
                    Vector2 tan = route.TangentAt(m);
                    Vector2 right = new Vector2(-tan.y, tan.x);
                    return new Vector3(p.x + right.x * lateral, p.y - 0.015f, p.z + right.y * lateral);
                }
                bool IsOpen(float m)
                {
                    foreach (var o in openings)
                    {
                        string sSide = Convert.ToString(o["side"]);
                        if (sSide != (side > 0 ? "right" : "left")) continue;
                        float a = (float)Convert.ToDouble(o["mStart"]), b = (float)Convert.ToDouble(o["mEnd"]);
                        if (m >= a - 0.25f && m <= b + 0.25f) return true;
                    }
                    return false;
                }
                for (float m = 0f; m < route.Length - 1e-5f; m += 0.5f)
                {
                    float m2 = Mathf.Min(route.Length, m + 0.5f);
                    if (IsOpen((m + m2) * 0.5f)) continue;
                    Vector3 innerA = Sample(m, side * half), outerA = Sample(m, side * (half + shoulderWidth));
                    Vector3 innerB = Sample(m2, side * half), outerB = Sample(m2, side * (half + shoulderWidth));
                    parts.AddQuad("roadShoulder", "roadShoulder", innerA, outerA, outerB, innerB, Vector3.up);
                }
            }
            return new SceneObjectData
            {
                Id = "route:" + route.Id, Kind = "route", Layer = "road", SourceId = route.SourceId, SeedKey = "route:" + route.Id,
                Builder = parts, Extras = new Dictionary<string, object> {
                    { "id", "route:" + route.Id }, { "layer", "road" }, { "kind", "route" }, { "routeId", route.Id },
                    { "sourceId", route.SourceId }, { "lengthMetres", route.Length }, { "widthMetres", route.Width },
                    { "surfaceLiftMetres", 0.01 }, { "walkable", route.Walkable }, { "calibrated", route.Calibrated }
                }
            };
        }

        static SceneObjectData BuildRail(BaseMap map, RailData rail)
        {
            var parts = new MeshBuilder();
            Func<int, Vector2, float> terrainY = (i, p) => {
                float raw = map.Terrain.SampleRaw(p.x, p.y);
                return float.IsNaN(raw) ? map.Terrain.SampleMesh(p.x, p.y) : raw;
            };
            Ribbon(parts, "railBed", "railBed", rail.Points, 2.9f, terrainY, 0.018f);
            foreach (float off in new[] { -0.52f, 0.52f })
            {
                // 窄钢轨带偏移
                var shifted = new List<Vector2>();
                for (int i = 0; i < rail.Points.Count; i++)
                {
                    Vector2 prev = rail.Points[Mathf.Max(0, i - 1)], next = rail.Points[Mathf.Min(rail.Points.Count - 1, i + 1)];
                    Vector2 tan = (next - prev).normalized;
                    shifted.Add(rail.Points[i] + new Vector2(-tan.y, tan.x) * off);
                }
                Ribbon(parts, "rail", "rail", shifted, 0.13f, terrainY, 0.07f);
            }
            return new SceneObjectData
            {
                Id = "rail:" + rail.SourceId, Kind = "rail", Layer = "rail", SourceId = rail.SourceId, SeedKey = "rail:" + rail.SourceId,
                Builder = parts, Extras = new Dictionary<string, object> {
                    { "id", "rail:" + rail.SourceId }, { "layer", "rail" }, { "kind", "rail" }, { "sourceId", rail.SourceId },
                    { "widthMetres", 2.9 }, { "railGaugeMetres", 1.04 }, { "elevationSource", "terrain-derived (simplified track bed)" }
                }
            };
        }

        static List<SceneObjectData> BuildCoast(BaseMap map, RailData coast)
        {
            var list = new List<SceneObjectData>();
            var parts = new MeshBuilder();
            Func<int, Vector2, float> terrainY = (i, p) => {
                float raw = map.Terrain.SampleRaw(p.x, p.y);
                return float.IsNaN(raw) ? -0.22f : raw;
            };
            Ribbon(parts, "coast", "coast", coast.Points, 2.5f, terrainY, 0.02f);
            list.Add(new SceneObjectData
            {
                Id = "coast:" + coast.SourceId, Kind = "coast", Layer = "coast", SourceId = coast.SourceId, SeedKey = "coast:" + coast.SourceId,
                Builder = parts, Extras = new Dictionary<string, object> { { "id", "coast:" + coast.SourceId }, { "layer", "coast" }, { "kind", "coast" }, { "sourceId", coast.SourceId } }
            });
            var sorted = new List<Vector2>(coast.Points);
            sorted.Sort((a, b) => a.x.CompareTo(b.x));
            float minX = sorted[0].x, maxX = sorted[0].x;
            foreach (var p in sorted) { minX = Mathf.Min(minX, p.x); maxX = Mathf.Max(maxX, p.x); }
            float farZ = map.Terrain.ZMax + 120f;
            var poly = new List<Vector2>(sorted) { new Vector2(maxX + 150f, farZ), new Vector2(minX - 150f, farZ) };
            var seaParts = new MeshBuilder();
            foreach (var tri in GeomUtil.TriangulatePolygon(poly))
            {
                Vector3 a = new Vector3(poly[tri[0]].x, -0.22f, poly[tri[0]].y);
                Vector3 b = new Vector3(poly[tri[1]].x, -0.22f, poly[tri[1]].y);
                Vector3 c = new Vector3(poly[tri[2]].x, -0.22f, poly[tri[2]].y);
                seaParts.AddTri("sea", "sea", a, b, c, Vector3.up);
            }
            list.Add(new SceneObjectData
            {
                Id = "sea:" + coast.SourceId, Kind = "sea", Layer = "coast", SourceId = coast.SourceId, SeedKey = "sea:" + coast.SourceId,
                Builder = seaParts, Extras = new Dictionary<string, object> {
                    { "id", "sea:" + coast.SourceId }, { "layer", "coast" }, { "kind", "sea" }, { "derivedFromCoast", coast.SourceId }, { "elevationMetres", -0.22 }
                }
            });
            return list;
        }

        static SceneObjectData BuildMarker(MarkerData marker)
        {
            var parts = new MeshBuilder();
            string mat = marker.Role == "origin" ? "markerOrigin" : marker.Role == "east-1m" ? "markerEast" : marker.Role == "south-1m" ? "markerSouth" : "markerElevation";
            parts.AddBoxAxisAligned(mat, mat, marker.ExpectedPosition, 0.18f, 0.18f, 0.18f);
            return new SceneObjectData
            {
                Id = "marker:" + marker.Role, Kind = "marker", Layer = "marker", SourceId = marker.Id, SeedKey = "marker:" + marker.Role,
                Builder = parts, Extras = new Dictionary<string, object> {
                    { "id", "marker:" + marker.Role }, { "layer", "marker" }, { "kind", "marker" }, { "markerId", marker.Id },
                    { "role", marker.Role }, { "expectedPosition", new List<object> { (double)marker.ExpectedPosition.x, (double)marker.ExpectedPosition.y, (double)marker.ExpectedPosition.z } },
                    { "toleranceMetres", marker.ToleranceMetres }, { "note", marker.Note }, { "source", marker.Source }
                }
            };
        }

        public static SceneBuildResult Build(BaseMap map, List<Dictionary<string, object>> corrections, float masterSeed = 20261220f)
        {
            if (corrections == null) corrections = new List<Dictionary<string, object>>();
            var result = new SceneBuildResult { Map = map };
            if (map.Terrain != null) result.Objects.Add(BuildTerrain(result));
            foreach (var road in map.Roads) result.Objects.Add(BuildRoad(map, road));
            if (map.Route != null) result.Objects.Add(BuildRouteObject(map, map.Route, map.Openings));
            foreach (var rail in map.Rails) result.Objects.Add(BuildRail(map, rail));
            foreach (var coast in map.Coasts) result.Objects.AddRange(BuildCoast(map, coast));
            foreach (var marker in map.Markers) result.Objects.Add(BuildMarker(marker));

            var buildingIds = new HashSet<string>();
            var edgeIds = new Dictionary<string, HashSet<string>>();
            var moduleIds = new HashSet<string>();
            var appliedIds = new HashSet<string>();
            foreach (var b in map.Buildings)
            {
                buildingIds.Add(b.Id);
                var built = FacadeBuilder.Build(map, b, corrections, masterSeed);
                result.Objects.Add(built.Shell);
                result.Objects.AddRange(built.Modules);
                result.BuildingReports.Add(built.Report);
                edgeIds[b.Id] = new HashSet<string>(built.EdgeIds);
                foreach (var id in built.ModuleIds) moduleIds.Add(id);
                foreach (var id in built.AppliedModuleIds)
                {
                    if (!appliedIds.Add(id)) continue;
                    foreach (var corr in corrections)
                    {
                        var target = corr.ContainsKey("target") ? corr["target"] as Dictionary<string, object> : null;
                        if (target != null && MiniJson.Str(target, "buildingId") == b.Id && MiniJson.Str(target, "moduleId") == id)
                        {
                            result.CorrectionsApplied.Add(new Dictionary<string, object> {
                                { "correctionId", MiniJson.Str(corr, "id") }, { "target", target },
                                { "original", corr.ContainsKey("original") ? corr["original"] : null },
                                { "newValue", corr.ContainsKey("new") ? corr["new"] : null },
                                { "reason", MiniJson.Str(corr, "reason") }, { "applied", true }
                            });
                            break;
                        }
                    }
                }
            }
            // 失效校正定位：不迁移邻栋
            foreach (var corr in corrections)
            {
                string cid = MiniJson.Str(corr, "id");
                bool applied = false;
                foreach (var a in result.CorrectionsApplied) if (Convert.ToString(a["correctionId"]) == cid) { applied = true; break; }
                if (applied) continue;
                var target = corr.ContainsKey("target") ? corr["target"] as Dictionary<string, object> : null;
                string bid = target != null ? MiniJson.Str(target, "buildingId") : null;
                string eid = target != null ? MiniJson.Str(target, "edgeId") : null;
                string mid = target != null ? MiniJson.Str(target, "moduleId") : null;
                string reason, message;
                if (string.IsNullOrEmpty(bid) || !buildingIds.Contains(bid)) { reason = "building_missing"; message = "目标建筑不存在，未迁移到邻栋"; }
                else if (string.IsNullOrEmpty(eid) || !edgeIds.ContainsKey(bid) || !edgeIds[bid].Contains(eid)) { reason = "wall_segment_changed"; message = "目标墙段端点变化或不存在，校正判为失效"; }
                else if (string.IsNullOrEmpty(mid) || !moduleIds.Contains(mid)) { reason = "module_missing"; message = "目标部位在当前规则/种子下不存在"; }
                else { reason = "unknown_target"; message = "校正目标未找到"; }
                result.InvalidCorrections.Add(new Dictionary<string, object> {
                    { "correctionId", cid }, { "target", target }, { "applied", false }, { "reason", reason }, { "message", message }
                });
            }
            result.Objects.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            foreach (var o in result.Objects)
            {
                o.GeometryHash = o.Builder.GeometryHash();
                o.Extras["geometryHash"] = o.GeometryHash;
                int verts = 0, tris = 0;
                foreach (var p in o.Builder.Parts()) { verts += p.Positions.Count; tris += p.Indices.Count / 3; }
                o.Vertices = verts; o.Triangles = tris;
                o.Extras["vertices"] = verts; o.Extras["triangles"] = tris;
            }
            // 汇总统计与场景说明
            int totalEdges = 0, shortEdges = 0, shortBuildings = 0, concave = 0, fanUnsafe = 0, roofOutside = 0, windows = 0, entrances = 0, balconies = 0, withEntrance = 0;
            foreach (var r in result.BuildingReports)
            {
                totalEdges += Convert.ToInt32(r["edges"]);
                var shortList = r["shortEdgeIndices"] as List<object>;
                if (shortList != null && shortList.Count > 0) { shortEdges += shortList.Count; shortBuildings++; }
                if (Convert.ToBoolean(r["concave"])) concave++;
                if (Convert.ToBoolean(r["fanUnsafe"])) fanUnsafe++;
                if (Convert.ToBoolean(r["roofOutsideTriangles"] != null && Convert.ToInt32(r["roofOutsideTriangles"]) > 0)) roofOutside++;
                var counts = r["counts"] as Dictionary<string, object>;
                if (counts != null)
                {
                    windows += Convert.ToInt32(counts["windows"]); entrances += Convert.ToInt32(counts["entrances"]); balconies += Convert.ToInt32(counts["balconies"]);
                }
                if (r["entranceEdgeId"] != null) withEntrance++;
            }
            result.BuildingRisks = new Dictionary<string, object> {
                { "buildingCount", result.BuildingReports.Count }, { "totalEdges", totalEdges }, { "shortEdgesBelow1m", shortEdges },
                { "shortEdgeBuildings", shortBuildings }, { "concaveBuildings", concave }, { "fanUnsafeBuildings", fanUnsafe },
                { "roofOutsideTriangles", roofOutside }
            };
            result.FacadeSummary = new Dictionary<string, object> {
                { "windows", windows }, { "entrances", entrances }, { "balconies", balconies }, { "buildingsWithEntrance", withEntrance }
            };
            return result;
        }

        // ---------- 独立场景说明 JSON ----------
        public static Dictionary<string, object> ToSceneDescription(SceneBuildResult result, StyleTemplateData template)
        {
            BaseMap map = result.Map;
            var doc = new Dictionary<string, object>
            {
                { "schema", "kanata.scene-description/1" }, { "mapId", map.MapId }, { "title", map.Title }, { "mapKind", map.MapKind },
                { "calibrated", map.Calibrated },
                { "generator", new Dictionary<string, object> { { "name", "kanata-unity-authoring" }, { "version", "1.0.0" }, { "note", "Unity 制作端导出；GLB 由 UnityGLTF 导出记录为准" } } },
                { "coordinateSystem", new Dictionary<string, object> { { "axes", "X east, Y up, Z south" }, { "units", "metres" }, { "note", map.CoordinateText } } },
                { "inputs", map.Inputs.Select(i => (object)new Dictionary<string, object> { { "key", i.Key }, { "path", System.IO.Path.GetFileName(i.Path) }, { "bytes", i.Bytes }, { "sha256", i.Sha256 }, { "source", i.Source }, { "license", i.License }, { "attribution", i.Attribution } }).ToList() },
                { "sources", map.Sources },
                { "layers", map.Layers },
                { "diagnostics", map.Diagnostics.Select(d => (object)new Dictionary<string, object> { { "code", d.Code }, { "severity", d.Severity }, { "message", d.Message }, { "field", d.Field }, { "buildingId", d.BuildingId }, { "details", d.Details } }).ToList() },
                { "unknowns", map.Unknowns.Select(u => (object)u).ToList() },
                { "terrain", result.TerrainMeta },
                { "routes", map.Route != null ? new List<object> { RouteToDict(map.Route) } : new List<object>() },
                { "viewpoints", map.Viewpoints.Select(v => (object)new Dictionary<string, object> { { "id", v.Id }, { "name", v.Name }, { "routeId", v.RouteId }, { "m", v.M }, { "x", v.X }, { "y", v.Y }, { "z", v.Z }, { "bearingDeg", v.BearingDeg } }).ToList() },
                { "markers", map.Markers.Select(m => (object)new Dictionary<string, object> { { "id", m.Id }, { "role", m.Role }, { "expectedPosition", new List<object> { (double)m.ExpectedPosition.x, (double)m.ExpectedPosition.y, (double)m.ExpectedPosition.z } }, { "toleranceMetres", m.ToleranceMetres } }).ToList() },
                { "connections", map.Connections }, { "openings", map.Openings }, { "railCrossing", map.RailCrossing },
                { "rails", map.Rails.Select(r => (object)new Dictionary<string, object> { { "id", r.Id }, { "sourceId", r.SourceId }, { "points", r.Points.Select(p => (object)new List<object> { (double)p.x, (double)p.y }).ToList() } }).ToList() },
                { "buildings", map.Buildings.Select(b => (object)new Dictionary<string, object> {
                    { "id", b.Id }, { "sourceId", b.SourceId }, { "footprint", b.Footprint.Select(p => (object)new List<object> { (double)p.x, (double)p.y }).ToList() },
                    { "base", b.Base }, { "height", b.Height }, { "top", b.Top }, { "usage", b.Usage }, { "source", b.Source }, { "baseSource", b.BaseSource }
                }).ToList() },
                { "buildingAnalysis", result.BuildingReports },
                { "buildingRisks", result.BuildingRisks }, { "facadeSummary", result.FacadeSummary },
                { "corrections", new Dictionary<string, object> { { "applied", result.CorrectionsApplied }, { "invalid", result.InvalidCorrections } } },
                { "dressingEvidence", new Dictionary<string, object> { { "vegetationCount", map.Vegetation.Count }, { "coastCount", map.Coasts.Count }, { "railCount", map.Rails.Count }, { "buildingUsageKnownCount", map.Buildings.Count(b => b.Usage != "unknown") }, { "noFlowerTask", true } } },
                { "style", new Dictionary<string, object> {
                    { "templateName", template.Name }, { "templateVersion", template.Version }, { "palette", template.Palette },
                    { "shading", template.Shading }, { "ink", template.Ink }, { "fog", template.Fog },
                    { "note", "私有描线/雾效/受光参数独立保存；标准 GLB 只保留材质与顶点/贴图" }
                } },
                { "objects", result.Objects.Select(o => (object)new Dictionary<string, object> {
                    { "id", o.Id }, { "nodeName", o.Id }, { "kind", o.Kind }, { "layer", o.Layer },
                    { "sourceId", o.SourceId }, { "geometryHash", o.GeometryHash }, { "vertices", o.Vertices }, { "triangles", o.Triangles },
                    { "parts", o.Builder.Parts().Select(p => (object)new Dictionary<string, object> { { "material", p.Material }, { "category", p.Category }, { "triangles", p.Indices.Count / 3 }, { "vertices", p.Positions.Count } }).ToList() },
                    { "extras", o.Extras }, { "ownerBuildingId", o.OwnerBuildingId }
                }).ToList() }
            };
            return doc;
        }

        static Dictionary<string, object> RouteToDict(RouteData r)
        {
            return new Dictionary<string, object>
            {
                { "id", r.Id }, { "sourceId", r.SourceId }, { "width", r.Width },
                { "points", r.Points.Select(p => (object)new List<object> { (double)p.x, (double)p.y }).ToList() },
                { "distances", r.Distances.Select(d => (object)(double)d).ToList() },
                { "length", r.Length },
                { "elevations", r.Elevations.Select(e => (object)(double)e).ToList() },
                { "points3d", r.Points3D.Select(p => (object)new List<object> { (double)p.x, (double)p.y, (double)p.z }).ToList() },
                { "walkable", r.Walkable }, { "calibrated", r.Calibrated }, { "connected", r.Connected }, { "breaks", r.Breaks }
            };
        }

        // ---------- Unity 场景对象 ----------
        static Mesh ToUnityMesh(SceneObjectData data, out List<string> categories)
        {
            var parts = data.Builder.Parts();
            categories = new List<string>();
            var mesh = new Mesh { name = data.Id };
            var verts = new List<Vector3>();
            var normals = new List<Vector3>();
            var uvs = new List<Vector2>();
            var subTris = new List<List<int>>();
            foreach (var part in parts)
            {
                categories.Add(part.Category);
                int baseIndex = verts.Count;
                foreach (var p in part.Positions) verts.Add(CoordinateSystem.ToUnity(p));
                foreach (var n in part.Normals) normals.Add(CoordinateSystem.ToUnity(n));
                uvs.AddRange(part.UVs);
                var tris = new List<int>();
                for (int i = 0; i < part.Indices.Count; i += 3)
                {
                    // 反射 X 后保持 Unity 左手面的正面绕序。
                    tris.Add(baseIndex + part.Indices[i]);
                    tris.Add(baseIndex + part.Indices[i + 2]);
                    tris.Add(baseIndex + part.Indices[i + 1]);
                }
                subTris.Add(tris);
            }
            if (verts.Count > 65535) mesh.indexFormat = UnityEngine.Rendering.IndexFormat.UInt32;
            mesh.SetVertices(verts);
            mesh.SetNormals(normals);
            mesh.SetUVs(0, uvs);
            mesh.subMeshCount = subTris.Count;
            for (int i = 0; i < subTris.Count; i++) mesh.SetTriangles(subTris[i], i);
            mesh.RecalculateBounds();
            return mesh;
        }

        public static GameObject CreateSceneObjects(SceneBuildResult result, StyleTemplateData template, bool styled, out GameObject root, out Dictionary<string, object> materialInfo)
        {
            root = new GameObject("KANATA_" + result.Map.MapId);
            var sceneInfo = root.AddComponent<KanataSceneInfo>();
            sceneInfo.MapId = result.Map.MapId;
            sceneInfo.MapKind = result.Map.MapKind;
            sceneInfo.Title = result.Map.Title;
            sceneInfo.BuildingCount = result.Map.Buildings.Count;
            sceneInfo.RoadCount = result.Map.Roads.Count;
            sceneInfo.RailCount = result.Map.Rails.Count;
            sceneInfo.CoastCount = result.Map.Coasts.Count;
            sceneInfo.StyleTemplate = template.Name + "@" + template.Version;
            sceneInfo.InputDigest = result.Map.Inputs.Count > 0 ? result.Map.Inputs[0].Sha256 : null;
            Texture2D grain = styled ? StyleTemplateData.MakeGrainTexture() : null;
            var materials = new Dictionary<string, Material>();
            var matInfo = new Dictionary<string, object>();
            foreach (var data in result.Objects)
            {
                List<string> cats;
                Mesh mesh = ToUnityMesh(data, out cats);
                GameObject go = new GameObject(data.Id.Replace("/", "_").Replace(":", "_"));
                go.transform.SetParent(root.transform, false);
                go.AddComponent<MeshFilter>().sharedMesh = mesh;
                var mr = go.AddComponent<MeshRenderer>();
                var mats = new Material[cats.Count];
                for (int i = 0; i < cats.Count; i++)
                {
                    string key = cats[i] + "|" + (cats[i] == "wall" || cats[i] == "roof" ? (data.SeedKey ?? data.Id) : "");
                    Material mat;
                    if (!materials.TryGetValue(key, out mat))
                    {
                        mat = template.CreateMaterial(cats[i], data.SeedKey ?? data.Id, styled, grain);
                        materials[key] = mat;
                    }
                    mats[i] = mat;
                    matInfo[key] = new Dictionary<string, object> { { "category", cats[i] }, { "colorHex", template.ResolveHex(cats[i], data.SeedKey ?? data.Id, styled) } };
                }
                mr.sharedMaterials = mats;
                var info = go.AddComponent<KanataObjectInfo>();
                info.ObjectId = data.Id;
                info.Kind = data.Kind;
                info.Layer = data.Layer;
                info.SourceId = data.SourceId;
                info.BuildingId = data.Extras.ContainsKey("buildingId") ? Convert.ToString(data.Extras["buildingId"]) : data.OwnerBuildingId;
                info.ModuleId = data.Extras.ContainsKey("moduleId") ? Convert.ToString(data.Extras["moduleId"]) : null;
                info.EdgeId = data.Extras.ContainsKey("edgeId") ? Convert.ToString(data.Extras["edgeId"]) : null;
                info.Part = data.Kind;
                info.GeometryHash = data.GeometryHash;
                info.CorrectionId = data.Extras.ContainsKey("correctionId") ? Convert.ToString(data.Extras["correctionId"]) : null;
                info.ExtrasJson = MiniJson.Dump(data.Extras, false);
                if (data.Extras.ContainsKey("base")) info.BaseElevation = Convert.ToSingle(data.Extras["base"]);
                if (data.Extras.ContainsKey("height")) info.TotalHeight = Convert.ToSingle(data.Extras["height"]);
                info.SourceNote = "来源与部件信息见 ExtrasJson；基底与高度来自输入或规则计算。";
                if (data.Kind == "terrain" || data.Kind == "building" || data.Kind == "route" || data.Kind == "road")
                {
                    var mc = go.AddComponent<MeshCollider>();
                    mc.sharedMesh = mesh;
                }
            }
            materialInfo = matInfo;
            return root;
        }
    }
}
