// 输入读取：镰仓三份精简快照与 Tiled 对象层自绘图，统一到基础模型。
using System;
using System.Collections.Generic;
using System.IO;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace Kanata.Generator
{
    public static class MapReaders
    {
        static readonly Dictionary<string, float> RoadWidths = new Dictionary<string, float>
        {
            { "trunk", 9.4f }, { "tertiary", 5.6f }, { "service", 3.45f }, { "residential", 4.1f },
            { "unclassified", 4.34f }, { "footway", 1.54f }, { "steps", 1.65f }, { "pedestrian", 1.82f },
            { "path", 1.3f }, { "living_street", 4.0f }, { "track", 2.8f }
        };

        public static float RoadWidth(string kind, float overrideWidth = float.NaN)
        {
            if (!float.IsNaN(overrideWidth) && overrideWidth > 0f) return overrideWidth;
            float w;
            return kind != null && RoadWidths.TryGetValue(kind, out w) ? w : 3.0f;
        }

        static string ReadText(string path)
        {
            return File.ReadAllText(path, Encoding.UTF8);
        }

        public static string Sha256OfFile(string path)
        {
            using (var sha = SHA256.Create())
            using (var fs = File.OpenRead(path))
            {
                byte[] hash = sha.ComputeHash(fs);
                var sb = new StringBuilder();
                foreach (byte b in hash) sb.Append(b.ToString("x2"));
                return sb.ToString();
            }
        }

        static List<Vector2> ParsePoints(List<object> list)
        {
            var outPts = new List<Vector2>();
            if (list == null) return outPts;
            foreach (var item in list)
            {
                var pair = item as List<object>;
                if (pair == null || pair.Count < 2) continue;
                outPts.Add(new Vector2((float)Convert.ToDouble(pair[0]), (float)Convert.ToDouble(pair[1])));
            }
            return outPts;
        }

        static Dictionary<string, object> LoadManifest(string inputRoot)
        {
            string path = Path.Combine(inputRoot, "input-manifest.json");
            if (!File.Exists(path)) return new Dictionary<string, object>();
            return MiniJson.AsDict(MiniJson.Parse(ReadText(path)));
        }

        static void AddInputFromManifest(BaseMap map, Dictionary<string, object> manifest, string key, string path, bool verify, List<Diagnostic> diags)
        {
            var info = new InputFileInfo { Key = key, Path = path, Bytes = File.Exists(path) ? new FileInfo(path).Length : 0, Sha256 = File.Exists(path) ? Sha256OfFile(path) : null };
            var files = manifest != null ? MiniJson.DictField(manifest, "files") : null;
            var entry = files != null ? MiniJson.DictField(files, key) : null;
            if (entry != null)
            {
                info.Source = MiniJson.Str(entry, "source");
                info.License = MiniJson.Str(entry, "license");
                info.Attribution = MiniJson.Str(entry, "attribution");
                info.Role = MiniJson.Str(entry, "role");
                string expected = MiniJson.Str(entry, "sha256");
                if (verify && !string.IsNullOrEmpty(expected) && expected != info.Sha256)
                {
                    diags.Add(new Diagnostic { Code = "input_hash_mismatch", Severity = "error", File = key, Message = "输入摘要与清单不符", Details = { { "expected", expected }, { "actual", info.Sha256 } } });
                }
            }
            map.Inputs.Add(info);
        }

        // ---------- 地形 ----------
        public static TerrainGrid BuildGridTerrain(Dictionary<string, object> terrainJson, List<Diagnostic> diags)
        {
            float xmin = (float)MiniJson.Num(terrainJson, "xmin");
            float zmin = (float)MiniJson.Num(terrainJson, "zmin");
            float step = (float)MiniJson.Num(terrainJson, "step");
            var rowsRaw = MiniJson.ListField(terrainJson, "decimetres");
            if (rowsRaw == null || rowsRaw.Count == 0 || !(step > 0))
            {
                diags.Add(new Diagnostic { Code = "invalid_terrain_grid", Severity = "error", Field = "decimetres", Message = "缺少高程数组或步长无效" });
                return null;
            }
            int rows = rowsRaw.Count;
            int cols = -1;
            var raw = new List<List<double>>();
            for (int j = 0; j < rows; j++)
            {
                var row = rowsRaw[j] as List<object>;
                if (row == null)
                {
                    diags.Add(new Diagnostic { Code = "invalid_terrain_grid", Severity = "error", Message = "第 " + j + " 行不是数组", Details = { { "row", j } } });
                    continue;
                }
                if (cols < 0) cols = row.Count;
                if (row.Count != cols)
                {
                    diags.Add(new Diagnostic { Code = "invalid_terrain_grid", Severity = "error", Message = "第 " + j + " 行列数不一致", Details = { { "row", j }, { "expectedCols", cols }, { "actualCols", row.Count } } });
                    continue;
                }
                var values = new List<double>(cols);
                for (int i = 0; i < cols; i++)
                {
                    object v = row[i];
                    if (v == null) values.Add(double.NaN);
                    else if (v is double) values.Add((double)v);
                    else
                    {
                        diags.Add(new Diagnostic { Code = "invalid_terrain_grid", Severity = "error", Message = "非数值或 null 高程", Details = { { "row", j }, { "col", i }, { "value", v } } });
                        values.Add(double.NaN);
                    }
                }
                raw.Add(values);
            }
            if (diags.Exists(d => d.Severity == "error" && d.Code == "invalid_terrain_grid")) return null;
            var terrain = new TerrainGrid
            {
                Model = "grid", Xmin = xmin, Zmin = zmin, Step = step, Cols = cols, Rows = rows,
                RawDecimetres = new double[rows, cols], Heights = new float[rows, cols]
            };
            int missingCount = 0;
            for (int j = 0; j < rows; j++)
            {
                for (int i = 0; i < cols; i++)
                {
                    double v = raw[j][i];
                    terrain.RawDecimetres[j, i] = v;
                    terrain.Heights[j, i] = double.IsNaN(v) ? float.NaN : (float)v / 10f;
                    if (double.IsNaN(v))
                    {
                        missingCount++;
                        terrain.Missing.Add(new Vector2(Mathf.Round((xmin + i * step) * 1e4f) / 1e4f, Mathf.Round((zmin + j * step) * 1e4f) / 1e4f));
                    }
                }
            }
            // 渲染网格缺值按有效 8 邻域迭代平均填充；原始缺值列表保留。
            int remaining = missingCount;
            int passes = 0;
            while (remaining > 0 && passes < 200)
            {
                passes++;
                float[,] next = (float[,])terrain.Heights.Clone();
                int changed = 0;
                for (int j = 0; j < rows; j++)
                {
                    for (int i = 0; i < cols; i++)
                    {
                        if (!float.IsNaN(terrain.Heights[j, i])) continue;
                        float sum = 0f; int n = 0;
                        for (int dy = -1; dy <= 1; dy++)
                        {
                            for (int dx = -1; dx <= 1; dx++)
                            {
                                if (dx == 0 && dy == 0) continue;
                                int ii = i + dx, jj = j + dy;
                                if (ii < 0 || jj < 0 || ii >= cols || jj >= rows) continue;
                                float val = terrain.Heights[jj, ii];
                                if (!float.IsNaN(val)) { sum += val; n++; }
                            }
                        }
                        if (n > 0) { next[j, i] = sum / n; changed++; remaining--; }
                    }
                }
                terrain.Heights = next;
                if (changed == 0) break;
            }
            for (int j = 0; j < rows; j++)
                for (int i = 0; i < cols; i++)
                    if (float.IsNaN(terrain.Heights[j, i])) terrain.Heights[j, i] = 0f;
            terrain.FillInfo["method"] = "8-neighbor iterative average for render mesh only; raw sample ignores null weights";
            terrain.FillInfo["filledCells"] = missingCount;
            terrain.FillInfo["passes"] = passes;
            return terrain;
        }

        public static TerrainGrid BuildPlaneTerrain(float xmin, float zmin, float xmax, float zmax, float ax, float az, float ah, float bx, float bz, float bh, float step)
        {
            int cols = Mathf.RoundToInt((xmax - xmin) / step) + 1;
            int rows = Mathf.RoundToInt((zmax - zmin) / step) + 1;
            var t = new TerrainGrid
            {
                Model = "plane", Xmin = xmin, Zmin = zmin, Step = step, Cols = cols, Rows = rows,
                PlaneAx = ax, PlaneAz = az, PlaneAh = ah, PlaneBx = bx, PlaneBz = bz, PlaneBh = bh,
                RawDecimetres = new double[rows, cols], Heights = new float[rows, cols]
            };
            for (int j = 0; j < rows; j++)
                for (int i = 0; i < cols; i++)
                {
                    float x = xmin + i * step, z = zmin + j * step;
                    float h = t.ElevationAt(x, z);
                    t.Heights[j, i] = h;
                    t.RawDecimetres[j, i] = h * 10.0;
                }
            t.FillInfo["method"] = "analytic plane";
            return t;
        }

        // ---------- 路线与标记 ----------
        public static RouteData MakeRoute(string id, string sourceId, List<Vector2> pts, TerrainGrid terrain, float width, bool calibrated, List<Diagnostic> diags)
        {
            var route = new RouteData { Id = id, SourceId = sourceId, Width = width, Calibrated = calibrated };
            route.Points.AddRange(pts);
            route.Distances = GeomUtil.Distances(pts);
            route.Length = route.Distances[route.Distances.Count - 1];
            for (int i = 0; i < pts.Count; i++)
            {
                float raw = terrain.SampleRaw(pts[i].x, pts[i].y);
                if (float.IsNaN(raw))
                {
                    raw = terrain.SampleMesh(pts[i].x, pts[i].y);
                    diags.Add(new Diagnostic { Code = "route_node_height_missing", Severity = "warning", Message = "路线节点原始高程缺值，使用渲染估计", Details = { { "node", i } } });
                }
                route.Elevations.Add(raw);
                route.Points3D.Add(new Vector3(pts[i].x, raw, pts[i].y));
                route.Nodes.Add(new RouteNode { Index = i, X = pts[i].x, Z = pts[i].y, H = raw, M = route.Distances[i] });
            }
            route.Connected = true;
            route.Walkable = calibrated;
            return route;
        }

        public static List<MarkerData> MakeMarkers(TerrainGrid terrain, RouteData route)
        {
            var markers = new List<MarkerData>();
            if (terrain == null || route == null) return markers;
            float oy = terrain.GroundOrFilled(0f, 0f);
            float ey = terrain.GroundOrFilled(1f, 0f);
            float sy = terrain.GroundOrFilled(0f, 1f);
            markers.Add(new MarkerData { Id = "marker-origin", Role = "origin", ExpectedPosition = new Vector3(0f, oy, 0f), Note = "局部米制原点 (0,0)，Y 取该处地面高程", Source = "computed from input" });
            markers.Add(new MarkerData { Id = "marker-east-1m", Role = "east-1m", ExpectedPosition = new Vector3(1f, ey, 0f), Note = "原点向东 1 米", Source = "computed from input" });
            markers.Add(new MarkerData { Id = "marker-south-1m", Role = "south-1m", ExpectedPosition = new Vector3(0f, sy, 1f), Note = "原点向南 1 米", Source = "computed from input" });
            RouteNode hi = route.Nodes[0];
            foreach (var n in route.Nodes) if (n.H > hi.H) hi = n;
            Vector3 p0 = route.At(hi.M);
            Vector2 tan = route.TangentAt(hi.M);
            Vector2 right = new Vector2(-tan.y, tan.x);
            float off = route.Width * 0.5f + 2f;
            float ex = hi.X + right.x * off, ez = hi.Z + right.y * off;
            float ey2 = terrain.GroundOrFilled(ex, ez);
            markers.Add(new MarkerData { Id = "marker-elevation", Role = "known-elevation", ExpectedPosition = new Vector3(ex, ey2, ez), Note = "最高路线节点旁路线外侧（已知非零标高）", Source = "computed from input" });
            return markers;
        }

        // ---------- 拓扑：端点相接、平面交叉待核、支路开口 ----------
        public static void AnalyzeTopology(BaseMap map)
        {
            var roads = map.Roads;
            var route = map.Route;
            if (route == null) return;
            for (int ia = 0; ia < roads.Count; ia++)
            {
                for (int ib = ia + 1; ib < roads.Count; ib++)
                {
                    RoadData a = roads[ia], b = roads[ib];
                    foreach (var ep in a.Points)
                    {
                        float m; Vector2 q;
                        float d = GeomUtil.NearestOnPolyline(ep, b.Points, b.Distances, out m, out q);
                        if (d <= 0.05f)
                            map.Connections.Add(new Dictionary<string, object> { { "kind", m <= 0.05f || m >= b.Length - 0.05f ? "shared_endpoint" : "endpoint_on_polyline" }, { "roads", new List<object> { a.Id, b.Id } }, { "point", new List<object> { q.x, q.y } }, { "distanceMetres", d }, { "autoConnected", true } });
                    }
                    foreach (var ep in b.Points)
                    {
                        float m; Vector2 q;
                        float d = GeomUtil.NearestOnPolyline(ep, a.Points, a.Distances, out m, out q);
                        if (d <= 0.05f)
                            map.Connections.Add(new Dictionary<string, object> { { "kind", m <= 0.05f || m >= a.Length - 0.05f ? "shared_endpoint" : "endpoint_on_polyline" }, { "roads", new List<object> { a.Id, b.Id } }, { "point", new List<object> { q.x, q.y } }, { "distanceMetres", d }, { "autoConnected", true } });
                    }
                    // 平面相交不自动接通（缺层级/标高证据时标待核）。
                    for (int sa = 1; sa < a.Points.Count; sa++)
                    {
                        for (int sb = 1; sb < b.Points.Count; sb++)
                        {
                            Vector2 pa = a.Points[sa - 1], pb = a.Points[sa], pc = b.Points[sb - 1], pd = b.Points[sb];
                            Vector2 r = pb - pa, s = pd - pc;
                            float denom = r.x * s.y - r.y * s.x;
                            if (Mathf.Abs(denom) < 1e-7f) continue;
                            float t = ((pc.x - pa.x) * s.y - (pc.y - pa.y) * s.x) / denom;
                            float u = ((pc.x - pa.x) * r.y - (pc.y - pa.y) * r.x) / denom;
                            if (t < 0f || t > 1f || u < 0f || u > 1f) continue;
                            if ((t < 0.05f || t > 0.95f) && (u < 0.05f || u > 0.95f)) continue;
                            map.Connections.Add(new Dictionary<string, object> {
                                { "kind", "planar_crossing" }, { "roads", new List<object> { a.Id, b.Id } },
                                { "point", new List<object> { pa.x + r.x * t, pa.y + r.y * t } },
                                { "status", "needs-review: planar crossing without level/layer evidence; not auto-connected" },
                                { "autoConnected", false }
                            });
                        }
                    }
                }
            }
            // 支路开口：与路线共线的车行道不算支路。
            foreach (var road in roads)
            {
                if (route.FollowsRoadFeatureId != null && route.FollowsRoadFeatureId == road.Id) continue;
                var samples = new List<Vector3>(); // x=m, y=distance, z=signedOffset
                int total = 0;
                for (float s = 0; s <= road.Length + 1e-6f; s += 0.5f)
                {
                    total++;
                    Vector2 p = Sample2D(road.Points, road.Distances, Mathf.Min(s, road.Length));
                    float nearM; Vector2 q;
                    float dist = GeomUtil.NearestOnPolyline(p, route.Points, route.Distances, out nearM, out q);
                    Vector3 rp = route.At(nearM);
                    Vector2 tan = route.TangentAt(nearM);
                    float signed = tan.x * (p.y - rp.z) - tan.y * (p.x - rp.x);
                    samples.Add(new Vector3(nearM, dist, signed));
                }
                if (samples.Count == 0) continue;
                int overlap = 0;
                float sideSum = 0f;
                foreach (var sm in samples) { if (sm.y <= 0.3f) overlap++; sideSum += sm.z; }
                if (overlap > total * 0.7f) continue;
                float threshold = route.Width * 0.5f + road.Width * 0.5f + 0.1f;
                var near = new List<Vector3>();
                foreach (var sm in samples) if (sm.y <= threshold) near.Add(sm);
                if (near.Count == 0) continue;
                near.Sort((u, v) => u.x.CompareTo(v.x));
                float mStart = near[0].x, mEnd = near[0].x, minDist = near[0].y;
                string side = sideSum >= 0f ? "right" : "left";
                for (int i = 1; i <= near.Count; i++)
                {
                    if (i < near.Count && near[i].x - mEnd <= 2.0f)
                    {
                        mEnd = near[i].x;
                        minDist = Mathf.Min(minDist, near[i].y);
                    }
                    else
                    {
                        map.Openings.Add(new Dictionary<string, object> {
                            { "roadId", road.Id }, { "sourceId", road.SourceId }, { "side", side },
                            { "mStart", (double)(Mathf.Round(mStart * 1000f) / 1000f) }, { "mEnd", (double)(Mathf.Round(mEnd * 1000f) / 1000f) },
                            { "minCenterDistanceMetres", (double)minDist }, { "widthMetres", (double)road.Width }, { "connectsToRoute", true }
                        });
                        if (i < near.Count) { mStart = near[i].x; mEnd = near[i].x; minDist = near[i].y; }
                    }
                }
            }
        }

        public static Vector2 Sample2D(IList<Vector2> points, IList<float> dist, float m)
        {
            float s = Mathf.Clamp(m, 0f, dist[dist.Count - 1]);
            int i = 1;
            while (i < points.Count - 1 && s > dist[i]) i++;
            float span = dist[i] - dist[i - 1];
            float t = span > 1e-9f ? (s - dist[i - 1]) / span : 0f;
            return Vector2.Lerp(points[i - 1], points[i], t);
        }

        public static Dictionary<string, object> AnalyzeRailCrossing(BaseMap map)
        {
            if (map.Rails == null || map.Rails.Count == 0 || map.Route == null) return null;
            float bestDist = float.MaxValue;
            Dictionary<string, object> best = null;
            foreach (var rail in map.Rails)
            {
                for (int i = 1; i < rail.Points.Count; i++)
                {
                    for (int k = 0; k <= 50; k++)
                    {
                        Vector2 p = Vector2.Lerp(rail.Points[i - 1], rail.Points[i], k / 50f);
                        float nearM; Vector2 q;
                        float d = GeomUtil.NearestOnPolyline(p, map.Route.Points, map.Route.Distances, out nearM, out q);
                        if (d < bestDist)
                        {
                            bestDist = d;
                            float h = map.Terrain != null ? map.Terrain.GroundOrFilled(p.x, p.y) : 0f;
                            best = new Dictionary<string, object> {
                                { "railId", rail.Id }, { "anchor", new List<object> { (double)p.x, (double)h, (double)p.y } },
                                { "distanceToRouteMetres", Math.Round((double)d, 4) }, { "routeM", Math.Round((double)nearM, 4) },
                                { "demo", new Dictionary<string, object> { { "passTimeSeconds", 13.4 }, { "speedMetresPerSecond", 9.6 }, { "periodSeconds", 30 }, { "note", "网页演示时序（艺术演绎），非实测时刻" } } }
                            };
                        }
                    }
                }
            }
            return bestDist <= 12f ? best : null;
        }

        // ---------- 镰仓读取 ----------
        public static BaseMap ReadKamakura(string inputRoot, bool verifyHashes)
        {
            string dir = Path.Combine(inputRoot, "kamakura");
            string kPath = Path.Combine(dir, "kamakura.json");
            string tPath = Path.Combine(dir, "terrain.json");
            string pPath = Path.Combine(dir, "plateau.json");
            var diags = new List<Diagnostic>();
            var manifest = LoadManifest(inputRoot);
            var map = new BaseMap { MapId = "kamakura", MapKind = "real", Title = "镰仓日坂", Calibrated = true };
            AddInputFromManifest(map, manifest, "kamakura/kamakura.json", kPath, verifyHashes, diags);
            AddInputFromManifest(map, manifest, "kamakura/terrain.json", tPath, verifyHashes, diags);
            AddInputFromManifest(map, manifest, "kamakura/plateau.json", pPath, verifyHashes, diags);
            if (!File.Exists(kPath) || !File.Exists(tPath) || !File.Exists(pPath))
            {
                diags.Add(new Diagnostic { Code = "missing_input_file", Severity = "error", Message = "StreamingAssets/inputs/kamakura 缺少输入 JSON" });
                map.Diagnostics = diags;
                return map;
            }
            var k = MiniJson.AsDict(MiniJson.Parse(ReadText(kPath)));
            var t = MiniJson.AsDict(MiniJson.Parse(ReadText(tPath)));
            var p = MiniJson.AsDict(MiniJson.Parse(ReadText(pPath)));
            foreach (var f in new[] { "license", "attribution", "source" })
                if (string.IsNullOrEmpty(MiniJson.Str(k, f)))
                    diags.Add(new Diagnostic { Code = "missing_provenance", Severity = "error", File = "kamakura.json", Field = f, Message = "缺少来源/许可字段 " + f });
            if (string.IsNullOrEmpty(MiniJson.Str(t, "source")))
                diags.Add(new Diagnostic { Code = "missing_provenance", Severity = "error", File = "terrain.json", Field = "source", Message = "缺少来源字段 source" });
            if (string.IsNullOrEmpty(MiniJson.Str(p, "source")))
                diags.Add(new Diagnostic { Code = "missing_provenance", Severity = "error", File = "plateau.json", Field = "source", Message = "缺少来源字段 source" });
            var originList = MiniJson.ListField(k, "origin");
            if (originList == null || originList.Count < 2)
            {
                diags.Add(new Diagnostic { Code = "invalid_origin", Severity = "error", Message = "缺少 origin 经纬度" });
                map.Diagnostics = diags;
                return map;
            }
            double lon0 = Convert.ToDouble(originList[0]), lat0 = Convert.ToDouble(originList[1]);
            map.CoordinateText = "局部米制：原点为道口，X 东、Y 上、Z 南；经纬度折线按样片近似投影；地形格网为 2 米间距、分米高程。";

            map.Terrain = BuildGridTerrain(t, diags);
            if (map.Terrain == null)
            {
                map.Diagnostics = diags;
                return map;
            }

            var featureObj = MiniJson.ListField(k, "features") ?? new List<object>();
            foreach (var fo in featureObj)
            {
                var f = fo as Dictionary<string, object>;
                if (f == null) continue;
                string type = MiniJson.Str(f, "type", "");
                string kind = MiniJson.Str(f, "kind", "");
                long fid = (long)MiniJson.Num(f, "id", 0);
                string sourceId = Convert.ToString(fid);
                var rawPts = MiniJson.ListField(f, "points");
                var pts = new List<Vector2>();
                if (rawPts != null)
                {
                    foreach (var po in rawPts)
                    {
                        var pair = po as List<object>;
                        if (pair == null || pair.Count < 2) continue;
                        pts.Add(CoordinateSystem.KamakuraLocal(lon0, lat0, Convert.ToDouble(pair[0]), Convert.ToDouble(pair[1])));
                    }
                }
                if (pts.Count < 2) continue;
                if (type == "road")
                {
                    var r = new RoadData { Id = "feature:" + sourceId, SourceId = sourceId, Kind = kind, Width = RoadWidth(kind) };
                    r.Points.AddRange(pts);
                    r.Distances = GeomUtil.Distances(pts);
                    r.Length = r.Distances[r.Distances.Count - 1];
                    map.Roads.Add(r);
                }
                else if (type == "rail")
                {
                    var r = new RailData { Id = "feature:" + sourceId, SourceId = sourceId };
                    r.Points.AddRange(pts);
                    map.Rails.Add(r);
                }
                else if (type == "coast")
                {
                    var r = new RailData { Id = "feature:" + sourceId, SourceId = sourceId };
                    r.Points.AddRange(pts);
                    map.Coasts.Add(r);
                }
            }
            map.Roads.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            map.Rails.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            map.Coasts.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));

            var bList = MiniJson.ListField(p, "buildings") ?? new List<object>();
            var seen = new HashSet<string>();
            foreach (var bo in bList)
            {
                var b = bo as Dictionary<string, object>;
                if (b == null) continue;
                string id = MiniJson.Str(b, "id");
                if (string.IsNullOrEmpty(id) || !seen.Add(id))
                {
                    diags.Add(new Diagnostic { Code = "building_missing_id", Severity = "error", Message = "建筑缺少或重复 ID", BuildingId = id });
                    continue;
                }
                var fpRaw = MiniJson.ListField(b, "footprint");
                var fp = new List<Vector2>();
                if (fpRaw != null)
                    foreach (var po in fpRaw)
                    {
                        var pair = po as List<object>;
                        if (pair != null && pair.Count >= 2) fp.Add(new Vector2((float)Convert.ToDouble(pair[0]), (float)Convert.ToDouble(pair[1])));
                    }
                if (fp.Count < 3)
                {
                    diags.Add(new Diagnostic { Code = "building_invalid_footprint", Severity = "error", BuildingId = id, Message = "建筑轮廓无效" });
                    continue;
                }
                double height = MiniJson.Num(b, "height");
                double baseH = MiniJson.Num(b, "base");
                if (double.IsNaN(height) || height <= 0)
                {
                    diags.Add(new Diagnostic { Code = "building_missing_height", Severity = "error", BuildingId = id, Field = "height", Message = "建筑缺高，不得估算为实测值" });
                    continue;
                }
                if (double.IsNaN(baseH))
                {
                    diags.Add(new Diagnostic { Code = "building_missing_base", Severity = "error", BuildingId = id, Field = "base", Message = "建筑缺底高" });
                    continue;
                }
                map.Buildings.Add(new BuildingData { Id = id, SourceId = id, Footprint = fp, Base = (float)baseH, Height = (float)height, Usage = "unknown", Source = MiniJson.Str(p, "source") });
            }
            map.Buildings.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));

            var vegList = MiniJson.ListField(k, "vegetation");
            if (vegList != null)
            {
                foreach (var vo in vegList)
                {
                    var v = vo as Dictionary<string, object>;
                    if (v == null) continue;
                    var ll = MiniJson.ListField(v, "lonlat");
                    Vector2 p2 = ll != null && ll.Count >= 2
                        ? CoordinateSystem.KamakuraLocal(lon0, lat0, Convert.ToDouble(ll[0]), Convert.ToDouble(ll[1]))
                        : new Vector2((float)MiniJson.Num(v, "x"), (float)MiniJson.Num(v, "z"));
                    map.Vegetation.Add(new VegetationEvidence { Id = MiniJson.Str(v, "id", "veg-" + map.Vegetation.Count), Kind = MiniJson.Str(v, "kind", "tree"), Species = MiniJson.Str(v, "species"), X = p2.x, Z = p2.y, Source = "input vegetation evidence" });
                }
            }

            var pathRaw = MiniJson.ListField(k, "path");
            if (pathRaw == null || pathRaw.Count < 2)
            {
                diags.Add(new Diagnostic { Code = "route_missing", Severity = "error", File = "kamakura.json", Message = "缺少漫游路线 path" });
            }
            else
            {
                var routePts = new List<Vector2>();
                foreach (var po in pathRaw)
                {
                    var pair = po as List<object>;
                    if (pair != null && pair.Count >= 2) routePts.Add(CoordinateSystem.KamakuraLocal(lon0, lat0, Convert.ToDouble(pair[0]), Convert.ToDouble(pair[1])));
                }
                map.Route = MakeRoute("walk-main", "path", routePts, map.Terrain, RoadWidth("tertiary"), true, diags);
                var ways = MiniJson.ListField(k, "ways");
                if (ways != null && ways.Count > 0)
                {
                    long mainWay = (long)Convert.ToDouble(ways[0]);
                    map.Route.FollowsRoadFeatureId = "feature:" + mainWay;
                }
                var viewsRaw = MiniJson.ListField(k, "views") ?? new List<object>();
                for (int i = 0; i < viewsRaw.Count; i++)
                {
                    var v = viewsRaw[i] as Dictionary<string, object>;
                    if (v == null) continue;
                    int idx = MiniJson.Int(v, "index", i);
                    if (idx < 0 || idx >= map.Route.Nodes.Count) continue;
                    RouteNode n = map.Route.Nodes[idx];
                    Vector3 p3 = map.Route.At(n.M);
                    map.Viewpoints.Add(new ViewPointData
                    {
                        Id = "view-" + idx, Name = "视点 " + (idx + 1), RouteId = map.Route.Id, M = n.M,
                        X = p3.x, Y = p3.y, Z = p3.z, BearingDeg = (float)MiniJson.Num(v, "bearing", 175)
                    });
                }
                map.Markers = MakeMarkers(map.Terrain, map.Route);
                AnalyzeTopology(map);
                map.RailCrossing = AnalyzeRailCrossing(map);
            }
            map.Layers["terrain"] = 1;
            map.Layers["road"] = map.Roads.Count;
            map.Layers["building"] = map.Buildings.Count;
            map.Layers["rail"] = map.Rails.Count;
            map.Layers["coast"] = map.Coasts.Count;
            map.Layers["vegetation"] = map.Vegetation.Count;
            map.Layers["marker"] = map.Markers.Count;
            map.Sources["roads"] = MiniJson.Str(k, "source");
            map.Sources["roadsLicense"] = MiniJson.Str(k, "license");
            map.Sources["roadsAttribution"] = MiniJson.Str(k, "attribution");
            map.Sources["terrain"] = MiniJson.Str(t, "source");
            map.Sources["buildings"] = MiniJson.Str(p, "source");
            map.Sources["snapshot"] = MiniJson.Str(k, "snapshot");
            map.Diagnostics = diags;
            map.Unknowns.Add("建筑用途：快照仅有 ID、轮廓、底高与高度");
            map.Unknowns.Add("树种与植被：输入没有植被要素；还原模式留空");
            map.Unknowns.Add("立面细节：门窗、阳台、屋面细部为规则生成或艺术演绎");
            return map;
        }

        // ---------- Tiled 自绘图读取 ----------
        public static BaseMap ReadTiled(string mapPath, bool verifyHashes, string expectedSha = null)
        {
            var diags = new List<Diagnostic>();
            var map = new BaseMap { MapId = "drawn", MapKind = "fictional", Title = "内陆弯路", Calibrated = true };
            if (!File.Exists(mapPath))
            {
                diags.Add(new Diagnostic { Code = "missing_input_file", Severity = "error", Message = "缺少自绘图 Tiled JSON：" + mapPath });
                map.Diagnostics = diags;
                return map;
            }
            string jsonText = ReadText(mapPath);
            string actualSha = Sha256OfFile(mapPath);
            map.Inputs.Add(new InputFileInfo { Key = "drawn", Path = mapPath, Bytes = new FileInfo(mapPath).Length, Sha256 = actualSha, Role = "Tiled 1.10 对象层", Source = "原创作者脚本", License = "PolyForm Noncommercial 1.0.0（项目原创）" });
            if (verifyHashes && !string.IsNullOrEmpty(expectedSha) && expectedSha != actualSha)
                diags.Add(new Diagnostic { Code = "input_hash_mismatch", Severity = "error", File = mapPath, Message = "自绘图输入摘要与清单不符", Details = { { "expected", expectedSha }, { "actual", actualSha } } });
            var root = MiniJson.AsDict(MiniJson.Parse(jsonText));
            var props = MiniJson.PropsToDict(root.ContainsKey("properties") ? root["properties"] : null);
            foreach (var f in new[] { "license", "author", "mapKind" })
                if (!props.ContainsKey(f) || props[f] == null || string.IsNullOrEmpty(Convert.ToString(props[f])))
                    diags.Add(new Diagnostic { Code = "missing_provenance", Severity = "error", Field = f, Message = "地图属性缺少 " + f });
            map.MapKind = props.ContainsKey("mapKind") ? Convert.ToString(props["mapKind"]) : "fictional";
            map.Title = props.ContainsKey("title") ? Convert.ToString(props["title"]) : "自绘地图";
            double pxPerM = double.NaN;
            if (props.ContainsKey("pixelsPerMetre")) pxPerM = Convert.ToDouble(props["pixelsPerMetre"]);
            else if (props.ContainsKey("metresPerPixel")) pxPerM = 1.0 / Convert.ToDouble(props["metresPerPixel"]);
            if (double.IsNaN(pxPerM) || !(pxPerM > 0))
            {
                map.Calibrated = false;
                pxPerM = 1.0;
                diags.Add(new Diagnostic { Code = "missing_scale", Severity = "error", Fields = { "pixelsPerMetre", "metresPerPixel" }, Message = "缺少米/像素比例；只能输出相对布局预览" });
            }
            float fpx = (float)pxPerM;
            float originPxX = 700f, originPxY = 750f;
            if (props.ContainsKey("pixelOrigin"))
            {
                var parts = Convert.ToString(props["pixelOrigin"]).Split(',');
                if (parts.Length >= 2) { float.TryParse(parts[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out originPxX); float.TryParse(parts[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out originPxY); }
            }
            Vector2 ToLocal(Vector2 px) { return new Vector2((px.x - originPxX) / fpx, (px.y - originPxY) / fpx); }
            float extMinX = -65, extMinZ = -70, extMaxX = 65, extMaxZ = 50;
            if (props.ContainsKey("terrainExtentLocal"))
            {
                var ps = Convert.ToString(props["terrainExtentLocal"]).Split(',');
                if (ps.Length >= 4)
                {
                    float.TryParse(ps[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out extMinX);
                    float.TryParse(ps[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out extMinZ);
                    float.TryParse(ps[2], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out extMaxX);
                    float.TryParse(ps[3], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out extMaxZ);
                }
            }
            float aX = 0, aZ = 0, aH = 0, bX = 1, bZ = 0, bH = 0;
            bool hasElev = false;
            if (props.ContainsKey("elevationRefA") && props.ContainsKey("elevationRefB"))
            {
                var a = Convert.ToString(props["elevationRefA"]).Split(',');
                var b = Convert.ToString(props["elevationRefB"]).Split(',');
                if (a.Length >= 2 && b.Length >= 2)
                {
                    float.TryParse(a[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out aX);
                    float.TryParse(a[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out aZ);
                    float.TryParse(b[0], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out bX);
                    float.TryParse(b[1], System.Globalization.NumberStyles.Float, System.Globalization.CultureInfo.InvariantCulture, out bZ);
                    aH = (float)Convert.ToDouble(props["elevA_Metres"]);
                    bH = (float)Convert.ToDouble(props["elevB_Metres"]);
                    hasElev = true;
                }
            }
            if (!hasElev)
                diags.Add(new Diagnostic { Code = "missing_elevation_model", Severity = "warning", Message = "缺少两处标高；预览用 0 米平面并记录缺口" });
            float step = props.ContainsKey("terrainStepMetres") ? (float)Convert.ToDouble(props["terrainStepMetres"]) : 2f;
            map.Terrain = BuildPlaneTerrain(extMinX, extMinZ, extMaxX, extMaxZ, aX, aZ, aH, bX, bZ, bH, step);
            map.CoordinateText = "Tiled 像素坐标转局部米制：X 东、Y 上、Z 南；地面为两点确定的平面坡。";

            var layers = MiniJson.ListField(root, "layers") ?? new List<object>();
            var walkGroups = new Dictionary<string, List<Dictionary<string, object>>>();
            var walkOrder = new List<string>();
            var viewRawList = new List<Dictionary<string, object>>();
            float routeTol = props.ContainsKey("routeConnectionToleranceMetres") ? (float)Convert.ToDouble(props["routeConnectionToleranceMetres"]) : 0.05f;
            var seen = new HashSet<string>();

            foreach (var lo in layers)
            {
                var layer = lo as Dictionary<string, object>;
                if (layer == null || MiniJson.Str(layer, "type") != "objectgroup") continue;
                string layerName = MiniJson.Str(layer, "name", "");
                var objs = MiniJson.ListField(layer, "objects") ?? new List<object>();
                foreach (var oo in objs)
                {
                    var obj = oo as Dictionary<string, object>;
                    if (obj == null) continue;
                    string name = MiniJson.Str(obj, "name", layerName + "-" + MiniJson.Int(obj, "id"));
                    string cls = MiniJson.Str(obj, "class", MiniJson.Str(obj, "type", ""));
                    var oProps = MiniJson.PropsToDict(obj.ContainsKey("properties") ? obj["properties"] : null);
                    bool isPoint = MiniJson.Bool(obj, "point");
                    var worldPx = new List<Vector2>();
                    if (isPoint)
                    {
                        worldPx.Add(new Vector2((float)MiniJson.Num(obj, "x"), (float)MiniJson.Num(obj, "y")));
                    }
                    else
                    {
                        var rel = MiniJson.ListField(obj, "polygon");
                        if (rel == null) rel = MiniJson.ListField(obj, "polyline");
                        if (rel != null)
                        {
                            float ox = (float)MiniJson.Num(obj, "x"), oy = (float)MiniJson.Num(obj, "y");
                            float rot = (float)MiniJson.Num(obj, "rotation", 0) * Mathf.Deg2Rad;
                            float cs = Mathf.Cos(rot), sn = Mathf.Sin(rot);
                            float scale = oProps.ContainsKey("scale") ? (float)Convert.ToDouble(oProps["scale"]) : 1f;
                            foreach (var po in rel)
                            {
                                var pt = po as Dictionary<string, object>;
                                if (pt == null) continue;
                                float dx = (float)MiniJson.Num(pt, "x") * scale, dy = (float)MiniJson.Num(pt, "y") * scale;
                                worldPx.Add(new Vector2(ox + dx * cs - dy * sn, oy + dx * sn + dy * cs));
                            }
                        }
                    }
                    if (worldPx.Count == 0) continue;
                    var localPts = new List<Vector2>();
                    foreach (var px in worldPx) localPts.Add(ToLocal(px));

                    if (cls == "road" || layerName == "roads")
                    {
                        if (localPts.Count < 2) { diags.Add(new Diagnostic { Code = "invalid_road", Severity = "error", Message = "道路不足两点", Details = { { "object", name } } }); continue; }
                        string kind = oProps.ContainsKey("kind") ? Convert.ToString(oProps["kind"]) : "residential";
                        float widthOverride = oProps.ContainsKey("widthMetres") ? (float)Convert.ToDouble(oProps["widthMetres"]) : float.NaN;
                        var road = new RoadData { Id = name, SourceId = oProps.ContainsKey("sourceId") ? Convert.ToString(oProps["sourceId"]) : name, Kind = kind, Width = RoadWidth(kind, widthOverride) };
                        road.Points.AddRange(localPts);
                        road.Distances = GeomUtil.Distances(localPts);
                        road.Length = road.Distances[road.Distances.Count - 1];
                        foreach (var kv in oProps) road.Tags[kv.Key] = kv.Value;
                        map.Roads.Add(road);
                    }
                    else if (cls == "walk" || layerName == "walk")
                    {
                        if (localPts.Count < 2) { diags.Add(new Diagnostic { Code = "invalid_route", Severity = "error", Message = "行走路径不足两点" }); continue; }
                        string routeId = oProps.ContainsKey("routeId") ? Convert.ToString(oProps["routeId"]) : name;
                        if (!walkGroups.ContainsKey(routeId)) { walkGroups[routeId] = new List<Dictionary<string, object>>(); walkOrder.Add(routeId); }
                        walkGroups[routeId].Add(new Dictionary<string, object> { { "object", name }, { "points", localPts }, { "width", oProps.ContainsKey("widthMetres") ? (float)Convert.ToDouble(oProps["widthMetres"]) : 4f } });
                    }
                    else if (cls == "building" || layerName == "buildings")
                    {
                        var fp = GeomUtil.CleanPolygon(localPts);
                        if (fp.Count < 3) { diags.Add(new Diagnostic { Code = "building_invalid_footprint", Severity = "error", Details = { { "object", name } } }); continue; }
                        if (!seen.Add("building:" + name)) diags.Add(new Diagnostic { Code = "duplicate_id", Severity = "error", Details = { { "object", name } } });
                        if (!oProps.ContainsKey("heightMetres"))
                        {
                            diags.Add(new Diagnostic { Code = "building_missing_height", Severity = "error", BuildingId = name, Message = "建筑缺高，不得估算为实测值" });
                            continue;
                        }
                        float height = (float)Convert.ToDouble(oProps["heightMetres"]);
                        float baseH;
                        string baseSource;
                        if (oProps.ContainsKey("baseMetres")) { baseH = (float)Convert.ToDouble(oProps["baseMetres"]); baseSource = "author"; }
                        else
                        {
                            Vector2 c = Vector2.zero;
                            foreach (var q in fp) c += q;
                            c /= fp.Count;
                            baseH = map.Terrain.ElevationAt(c.x, c.y);
                            baseSource = "calculated from terrain elevation at centroid (author base missing)";
                            diags.Add(new Diagnostic { Code = "building_base_derived", Severity = "warning", BuildingId = name, Message = "建筑未给底高，按地形估算并记录" });
                        }
                        map.Buildings.Add(new BuildingData
                        {
                            Id = name, SourceId = oProps.ContainsKey("sourceId") ? Convert.ToString(oProps["sourceId"]) : name,
                            Footprint = fp, Base = baseH, Height = height, BaseSource = baseSource,
                            Usage = oProps.ContainsKey("use") ? Convert.ToString(oProps["use"]) : "unknown", Source = "author drawn map"
                        });
                    }
                    else if (cls == "view" || layerName == "views")
                    {
                        viewRawList.Add(new Dictionary<string, object> {
                            { "name", name }, { "x", localPts[0].x }, { "z", localPts[0].y },
                            { "routeId", oProps.ContainsKey("routeId") ? Convert.ToString(oProps["routeId"]) : "walk-main" },
                            { "atMetres", oProps.ContainsKey("atMetres") ? Convert.ToDouble(oProps["atMetres"]) : double.NaN },
                            { "bearingDeg", oProps.ContainsKey("bearingDeg") ? Convert.ToDouble(oProps["bearingDeg"]) : 0.0 },
                            { "label", oProps.ContainsKey("label") ? Convert.ToString(oProps["label"]) : name }
                        });
                    }
                    else if (cls == "tree" || cls == "shrub" || layerName == "vegetation")
                    {
                        map.Vegetation.Add(new VegetationEvidence
                        {
                            Id = name, Kind = cls == "shrub" ? "shrub" : "tree",
                            Species = oProps.ContainsKey("species") && oProps["species"] != null && Convert.ToString(oProps["species"]).Length > 0 ? Convert.ToString(oProps["species"]) : null,
                            X = localPts[0].x, Z = localPts[0].y, Source = "input vegetation evidence"
                        });
                    }
                }
            }
            map.Roads.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));
            map.Buildings.Sort((a, b) => string.CompareOrdinal(a.Id, b.Id));

            if (walkOrder.Count > 0)
            {
                string routeId = walkOrder[0];
                var segs = walkGroups[routeId];
                var acc = new List<Vector2>();
                var accObjects = new List<string>();
                float width = 4f;
                var breaks = new List<Dictionary<string, object>>();
                foreach (var seg in segs)
                {
                    var pts = seg["points"] as List<Vector2>;
                    if (acc.Count == 0)
                    {
                        acc.AddRange(pts);
                        width = (float)seg["width"];
                        accObjects.Add(Convert.ToString(seg["object"]));
                        continue;
                    }
                    Vector2 last = acc[acc.Count - 1], first = pts[0];
                    float gap = Vector2.Distance(last, first);
                    if (gap <= routeTol)
                    {
                        for (int i = 1; i < pts.Count; i++) acc.Add(pts[i]);
                        accObjects.Add(Convert.ToString(seg["object"]));
                    }
                    else
                    {
                        breaks.Add(new Dictionary<string, object> {
                            { "routeId", routeId },
                            { "from", new Dictionary<string, object> { { "x", last.x }, { "z", last.y }, { "object", accObjects[accObjects.Count - 1] } } },
                            { "to", new Dictionary<string, object> { { "x", first.x }, { "z", first.y }, { "object", Convert.ToString(seg["object"]) } } },
                            { "gapMetres", gap }, { "toleranceMetres", routeTol }
                        });
                        diags.Add(new Diagnostic { Code = "route_disconnected", Severity = "error", Message = "路线段端点不连续，未自动补连", Details = breaks[breaks.Count - 1] });
                        acc = new List<Vector2>(pts);
                        width = (float)seg["width"];
                        accObjects.Clear();
                        accObjects.Add(Convert.ToString(seg["object"]));
                    }
                }
                map.Route = MakeRoute(routeId, "walk:" + routeId, acc, map.Terrain, width, map.Calibrated, diags);
                if (breaks.Count > 0)
                {
                    map.Route.Connected = false;
                    map.Route.Walkable = false;
                    map.Route.Breaks.AddRange(breaks);
                }
                if (!map.Calibrated) { map.Route.Walkable = false; map.Route.Connected = false; }
                foreach (var v in viewRawList)
                {
                    if (Convert.ToString(v["routeId"]) != routeId) continue;
                    double atM = (double)v["atMetres"];
                    if (double.IsNaN(atM)) { diags.Add(new Diagnostic { Code = "view_missing_mileage", Severity = "error", Message = "视点缺少里程" }); continue; }
                    float m = Mathf.Clamp((float)atM, 0f, map.Route.Length);
                    Vector3 p3 = map.Route.At(m);
                    float ax = (float)v["x"], az = (float)v["z"];
                    float off = new Vector2(ax - p3.x, az - p3.z).magnitude;
                    if (off > 0.25f)
                        diags.Add(new Diagnostic { Code = "view_anchor_offset", Severity = "warning", Message = "视点登记坐标与里程采样有偏移，以里程为准", Details = { { "view", v["name"] }, { "anchorErrorMetres", off } } });
                    map.Viewpoints.Add(new ViewPointData
                    {
                        Id = Convert.ToString(v["name"]), Name = Convert.ToString(v["label"]), RouteId = routeId, M = m,
                        X = p3.x, Y = p3.y, Z = p3.z, BearingDeg = (float)(double)v["bearingDeg"]
                    });
                }
                map.Markers = MakeMarkers(map.Terrain, map.Route);
                AnalyzeTopology(map);
            }
            map.Layers["terrain"] = 1;
            map.Layers["road"] = map.Roads.Count;
            map.Layers["walk"] = map.Route != null ? 1 : 0;
            map.Layers["building"] = map.Buildings.Count;
            map.Layers["vegetation"] = map.Vegetation.Count;
            map.Layers["view"] = map.Viewpoints.Count;
            map.Layers["coast"] = 0;
            map.Layers["rail"] = 0;
            map.Layers["marker"] = map.Markers.Count;
            map.Diagnostics = diags;
            map.Unknowns.Add("建筑用途未知；树种未知；海岸与铁路未提供。");
            return map;
        }
    }
}
