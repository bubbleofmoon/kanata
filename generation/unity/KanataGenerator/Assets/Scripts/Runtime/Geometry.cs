// 纯几何工具：耳切剖分、折线里程采样、网格累积与 GLB/Unity 共用面片构建。
using System;
using System.Collections.Generic;
using System.Security.Cryptography;
using System.Text;
using UnityEngine;

namespace Kanata.Generator
{
    public class MeshPart
    {
        public string Material;
        public string Category;
        public List<Vector3> Positions = new List<Vector3>();
        public List<Vector3> Normals = new List<Vector3>();
        public List<Vector2> UVs = new List<Vector2>();
        public List<int> Indices = new List<int>();
    }

    public class EdgeInfo
    {
        public int Index;
        public Vector2 A, B, Midpoint, Tangent, Outward;
        public float Length;
    }

    public static class GeomUtil
    {
        public static float SignedArea(IList<Vector2> points)
        {
            float a = 0f;
            for (int i = 0; i < points.Count; i++)
            {
                Vector2 p = points[i], q = points[(i + 1) % points.Count];
                a += p.x * q.y - q.x * p.y;
            }
            return a * 0.5f;
        }

        public static List<Vector2> CleanPolygon(IList<Vector2> points)
        {
            var outPts = new List<Vector2>();
            foreach (var p in points)
            {
                if (!IsFinite(p.x) || !IsFinite(p.y)) continue;
                if (outPts.Count == 0 || (p - outPts[outPts.Count - 1]).magnitude > 1e-7f) outPts.Add(p);
            }
            if (outPts.Count > 1 && (outPts[0] - outPts[outPts.Count - 1]).magnitude <= 1e-7f) outPts.RemoveAt(outPts.Count - 1);
            return outPts;
        }

        public static bool IsFinite(float v) { return !float.IsNaN(v) && !float.IsInfinity(v); }

        public static bool PointInPolygon(float x, float z, IList<Vector2> poly, float eps = 1e-4f)
        {
            bool inside = false;
            int n = poly.Count;
            for (int i = 0, j = n - 1; i < n; j = i++)
            {
                Vector2 pi = poly[i], pj = poly[j];
                float edgeLen = Vector2.Distance(pi, pj);
                float minX = Mathf.Min(pi.x, pj.x) - eps, maxX = Mathf.Max(pi.x, pj.x) + eps;
                float minZ = Mathf.Min(pi.y, pj.y) - eps, maxZ = Mathf.Max(pi.y, pj.y) + eps;
                if (x >= minX && x <= maxX && z >= minZ && z <= maxZ)
                {
                    float cr = (x - pi.x) * (pj.y - pi.y) - (z - pi.y) * (pj.x - pi.x);
                    if (Mathf.Abs(cr) <= eps * Mathf.Max(1f, edgeLen))
                    {
                        float dot = (x - pi.x) * (pj.x - pi.x) + (z - pi.y) * (pj.y - pi.y);
                        float len2 = (pj.x - pi.x) * (pj.x - pi.x) + (pj.y - pi.y) * (pj.y - pi.y);
                        if (dot >= -eps && dot <= len2 + eps) return true;
                    }
                }
                if ((pi.y > z) != (pj.y > z))
                {
                    float xCross = ((pj.x - pi.x) * (z - pi.y)) / (pj.y - pi.y) + pi.x;
                    if (x < xCross) inside = !inside;
                }
            }
            return inside;
        }

        static float Cross2(Vector2 a, Vector2 b, Vector2 c)
        {
            return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
        }

        // 耳切法；返回原始顶点索引三元组。
        public static List<int[]> TriangulatePolygon(IList<Vector2> input)
        {
            var pts = CleanPolygon(input);
            int n = pts.Count;
            var result = new List<int[]>();
            if (n < 3) return result;
            float area = SignedArea(pts);
            if (Mathf.Abs(area) < 1e-9f) return result;
            float sign = area > 0 ? 1f : -1f;
            var idx = new List<int>();
            for (int i = 0; i < n; i++) idx.Add(i);
            bool InsideTri(Vector2 p, Vector2 a, Vector2 b, Vector2 c)
            {
                return Cross2(a, b, p) * sign >= -1e-7f && Cross2(b, c, p) * sign >= -1e-7f && Cross2(c, a, p) * sign >= -1e-7f;
            }
            int guard = 0;
            while (idx.Count > 3 && guard++ < n * n * 4)
            {
                bool clipped = false;
                for (int i = 0; i < idx.Count; i++)
                {
                    int ia = idx[(i - 1 + idx.Count) % idx.Count], ib = idx[i], ic = idx[(i + 1) % idx.Count];
                    Vector2 a = pts[ia], b = pts[ib], c = pts[ic];
                    if (Cross2(a, b, c) * sign <= 1e-9f) continue;
                    bool contains = false;
                    for (int k = 0; k < idx.Count; k++)
                    {
                        int j = idx[k];
                        if (j == ia || j == ib || j == ic) continue;
                        if (InsideTri(pts[j], a, b, c)) { contains = true; break; }
                    }
                    if (contains) continue;
                    result.Add(new[] { ia, ib, ic });
                    idx.RemoveAt(i);
                    clipped = true;
                    break;
                }
                if (!clipped)
                {
                    for (int i = 1; i + 1 < idx.Count; i++) result.Add(new[] { idx[0], idx[i], idx[i + 1] });
                    idx.Clear();
                    break;
                }
            }
            if (idx.Count == 3 && Mathf.Abs(Cross2(pts[idx[0]], pts[idx[1]], pts[idx[2]])) > 1e-9f)
                result.Add(new[] { idx[0], idx[1], idx[2] });
            return result;
        }

        public static List<EdgeInfo> PolygonEdges(IList<Vector2> poly)
        {
            var edges = new List<EdgeInfo>();
            float area = SignedArea(poly);
            for (int i = 0; i < poly.Count; i++)
            {
                Vector2 a = poly[i], b = poly[(i + 1) % poly.Count];
                Vector2 d = b - a;
                float len = d.magnitude;
                if (len < 1e-9f) continue;
                Vector2 tangent = d / len;
                Vector2 outward = area > 0 ? new Vector2(tangent.y, -tangent.x) : new Vector2(-tangent.y, tangent.x);
                edges.Add(new EdgeInfo
                {
                    Index = i, A = a, B = b, Length = len, Tangent = tangent, Outward = outward, Midpoint = (a + b) * 0.5f
                });
            }
            return edges;
        }

        public static float PointSegmentDistance(Vector2 p, Vector2 a, Vector2 b)
        {
            Vector2 d = b - a;
            float len2 = d.sqrMagnitude;
            float t = len2 > 1e-12f ? Mathf.Clamp01(Vector2.Dot(p - a, d) / len2) : 0f;
            return Vector2.Distance(p, a + d * t);
        }

        public static float DistanceToPolyline(Vector2 p, IList<Vector2> poly)
        {
            float best = float.MaxValue;
            for (int i = 1; i < poly.Count; i++) best = Mathf.Min(best, PointSegmentDistance(p, poly[i - 1], poly[i]));
            return best;
        }

        public static float NearestOnPolyline(Vector2 p, IList<Vector2> poly, IList<float> dist, out float outM, out Vector2 outPoint)
        {
            float best = float.MaxValue;
            outM = 0f;
            outPoint = p;
            for (int i = 1; i < poly.Count; i++)
            {
                Vector2 a = poly[i - 1], b = poly[i];
                Vector2 d = b - a;
                float len2 = d.sqrMagnitude;
                float t = len2 > 1e-12f ? Mathf.Clamp01(Vector2.Dot(p - a, d) / len2) : 0f;
                Vector2 q = a + d * t;
                float dd = Vector2.Distance(p, q);
                if (dd < best)
                {
                    best = dd;
                    outPoint = q;
                    float span = dist[i] - dist[i - 1];
                    outM = dist[i - 1] + t * span;
                }
            }
            return best;
        }

        public static List<float> Distances(IList<Vector2> pts)
        {
            var d = new List<float> { 0f };
            for (int i = 1; i < pts.Count; i++) d.Add(d[i - 1] + Vector2.Distance(pts[i], pts[i - 1]));
            return d;
        }
    }

    public class MeshBuilder
    {
        readonly Dictionary<string, MeshPart> parts = new Dictionary<string, MeshPart>();

        public MeshPart Part(string material, string category)
        {
            MeshPart p;
            if (!parts.TryGetValue(material, out p))
            {
                p = new MeshPart { Material = material, Category = category ?? material };
                parts[material] = p;
            }
            return p;
        }

        static Vector2 AutoUV(Vector3 v) { return new Vector2(v.x * 0.5f + v.z * 0.13f, v.y * 0.5f + v.z * 0.07f); }

        public void AddTri(string mat, string cat, Vector3 a, Vector3 b, Vector3 c, Vector3? normal = null)
        {
            Vector3 cr = Vector3.Cross(b - a, c - a);
            float len = cr.magnitude;
            if (len < 1e-9f) return;
            Vector3 n = normal ?? (cr / len);
            MeshPart p = Part(mat, cat);
            int baseIndex = p.Positions.Count;
            if (Vector3.Dot(cr, n) < 0f) { Vector3 tmp = b; b = c; c = tmp; }
            p.Positions.Add(a); p.Positions.Add(b); p.Positions.Add(c);
            n = n.normalized;
            p.Normals.Add(n); p.Normals.Add(n); p.Normals.Add(n);
            p.UVs.Add(AutoUV(a)); p.UVs.Add(AutoUV(b)); p.UVs.Add(AutoUV(c));
            p.Indices.Add(baseIndex); p.Indices.Add(baseIndex + 1); p.Indices.Add(baseIndex + 2);
        }

        public void AddQuad(string mat, string cat, Vector3 a, Vector3 b, Vector3 c, Vector3 d, Vector3? normal = null)
        {
            Vector3 cr = Vector3.Cross(b - a, c - a);
            Vector3 n = normal ?? cr.normalized;
            if (cr.sqrMagnitude < 1e-16f) return;
            Vector3[] vs = { a, b, c, d };
            if (Vector3.Dot(cr, n) < 0f) { vs = new[] { a, d, c, b }; }
            n = n.normalized;
            MeshPart p = Part(mat, cat);
            int baseIndex = p.Positions.Count;
            foreach (var v in vs)
            {
                p.Positions.Add(v);
                p.Normals.Add(n);
                p.UVs.Add(AutoUV(v));
            }
            p.Indices.Add(baseIndex); p.Indices.Add(baseIndex + 1); p.Indices.Add(baseIndex + 2);
            p.Indices.Add(baseIndex); p.Indices.Add(baseIndex + 2); p.Indices.Add(baseIndex + 3);
        }

        public void AddFrontQuad(string mat, string cat, Vector3 center, Vector3 ax, Vector3 ay, Vector3 az, float w, float h)
        {
            Vector3 Corner(float sx, float sy) { return center + ax * (sx * w * 0.5f) + ay * (sy * h * 0.5f); }
            AddQuad(mat, cat, Corner(-1, -1), Corner(1, -1), Corner(1, 1), Corner(-1, 1), az);
        }

        public void AddBox(string mat, string cat, Vector3 center, Vector3 ax, Vector3 ay, Vector3 az, float w, float h, float d, string[] skip = null)
        {
            var skipSet = new HashSet<string>();
            if (skip != null) foreach (var s in skip) skipSet.Add(s);
            Vector3 P(float sx, float sy, float sz)
            {
                return center + ax * (sx * w * 0.5f) + ay * (sy * h * 0.5f) + az * (sz * d * 0.5f);
            }
            if (!skipSet.Contains("+X")) AddQuad(mat, cat, P(1, -1, -1), P(1, 1, -1), P(1, 1, 1), P(1, -1, 1), ax);
            if (!skipSet.Contains("-X")) AddQuad(mat, cat, P(-1, -1, 1), P(-1, 1, 1), P(-1, 1, -1), P(-1, -1, -1), -ax);
            if (!skipSet.Contains("+Y")) AddQuad(mat, cat, P(-1, 1, -1), P(-1, 1, 1), P(1, 1, 1), P(1, 1, -1), ay);
            if (!skipSet.Contains("-Y")) AddQuad(mat, cat, P(-1, -1, 1), P(-1, -1, -1), P(1, -1, -1), P(1, -1, 1), -ay);
            if (!skipSet.Contains("+Z")) AddQuad(mat, cat, P(1, -1, 1), P(1, 1, 1), P(-1, 1, 1), P(-1, -1, 1), az);
            if (!skipSet.Contains("-Z")) AddQuad(mat, cat, P(-1, -1, -1), P(-1, 1, -1), P(1, 1, -1), P(1, -1, -1), -az);
        }

        public void AddBoxAxisAligned(string mat, string cat, Vector3 center, float w, float h, float d)
        {
            AddBox(mat, cat, center, Vector3.right, Vector3.up, Vector3.forward, w, h, d);
        }

        public void AddIndexed(string mat, string cat, IList<Vector3> positions, IList<Vector3> normals, IList<Vector2> uvs, IList<int> indices)
        {
            MeshPart p = Part(mat, cat);
            int baseIndex = p.Positions.Count;
            p.Positions.AddRange(positions);
            p.Normals.AddRange(normals);
            p.UVs.AddRange(uvs);
            foreach (int i in indices) p.Indices.Add(baseIndex + i);
        }

        public List<MeshPart> Parts()
        {
            var list = new List<MeshPart>();
            foreach (var p in parts.Values) if (p.Positions.Count > 0) list.Add(p);
            list.Sort((a, b) => string.CompareOrdinal(a.Material, b.Material));
            return list;
        }

        public string GeometryHash()
        {
            using (var sha = SHA256.Create())
            {
                var buf = new List<byte>();
                foreach (var p in Parts())
                {
                    buf.AddRange(Encoding.UTF8.GetBytes(p.Material + "|" + p.Category + "|"));
                    foreach (var v in p.Positions) { buf.AddRange(BitConverter.GetBytes(v.x)); buf.AddRange(BitConverter.GetBytes(v.y)); buf.AddRange(BitConverter.GetBytes(v.z)); }
                    foreach (var v in p.Normals) { buf.AddRange(BitConverter.GetBytes(v.x)); buf.AddRange(BitConverter.GetBytes(v.y)); buf.AddRange(BitConverter.GetBytes(v.z)); }
                    foreach (var v in p.UVs) { buf.AddRange(BitConverter.GetBytes(v.x)); buf.AddRange(BitConverter.GetBytes(v.y)); }
                    foreach (var i in p.Indices) buf.AddRange(BitConverter.GetBytes(i));
                }
                return BitConverter.ToString(sha.ComputeHash(buf.ToArray())).Replace("-", "").ToLowerInvariant();
            }
        }
    }
}
