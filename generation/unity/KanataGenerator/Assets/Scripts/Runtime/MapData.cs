// 统一米制基础模型与坐标约定。
// 局部约定（与 Node 生成层、glTF、Three.js 一致）：X 东、Y 上、Z 南，单位米。
// Unity 编辑坐标 = (-东, 上, 南)，由 UnityGLTF 导出时的 X 轴反向转换还原为 glTF X 东；不可重复翻转。
using System;
using System.Collections.Generic;
using UnityEngine;

namespace Kanata.Generator
{
    public class Diagnostic
    {
        public string Code;
        public string Severity = "warning";
        public string Message;
        public string File;
        public string Field;
        public string BuildingId;
        public List<string> Fields = new List<string>();
        public Dictionary<string, object> Details = new Dictionary<string, object>();
    }

    public class InputFileInfo
    {
        public string Key;
        public string Path;
        public long Bytes;
        public string Sha256;
        public string Role;
        public string Source;
        public string Attribution;
        public string License;
    }

    public static class CoordinateSystem
    {
        public const double KamakuraScaleX = 90945.0;
        public const double KamakuraScaleZ = 110946.0;
        public const double KamakuraConvergence = 0.0034;

        // 经纬度 -> 局部米制（X 东、Z 南），复用样片近似投影与 0.0034 rad 收敛修正。
        public static Vector2 KamakuraLocal(double lon0, double lat0, double lon, double lat)
        {
            double x = (lon - lon0) * KamakuraScaleX;
            double z = (lat0 - lat) * KamakuraScaleZ;
            return new Vector2((float)(x - KamakuraConvergence * z), (float)(z + KamakuraConvergence * x));
        }

        public static Vector2 KamakuraInverse(double lon0, double lat0, Vector2 local)
        {
            double ex = local.x, ez = local.y;
            double det = 1.0 + KamakuraConvergence * KamakuraConvergence;
            double x = (ex + KamakuraConvergence * ez) / det;
            double z = (-KamakuraConvergence * ex + ez) / det;
            return new Vector2((float)(lon0 + x / KamakuraScaleX), (float)(lat0 - z / KamakuraScaleZ));
        }

        // 平面旋转 (x,z) -> (-z,x)，用于检查转图/逆变换。
        public static Vector2 Rotate90(Vector2 p) { return new Vector2(-p.y, p.x); }
        public static Vector2 InverseRotate90(Vector2 p) { return new Vector2(p.y, -p.x); }

        // 局部米制（glTF/Three.js 约定）-> Unity 左手编辑坐标。
        public static Vector3 ToUnity(Vector3 local) { return new Vector3(-local.x, local.y, local.z); }
        public static Vector3 ToUnity(float x, float y, float z) { return new Vector3(-x, y, z); }
        public static Vector3 FromUnity(Vector3 unity) { return new Vector3(-unity.x, unity.y, unity.z); }
        public static Vector3 FromUnity(float x, float y, float z) { return new Vector3(-x, y, z); }
    }

    public class TerrainGrid
    {
        public string Model = "grid"; // grid | plane
        public float Xmin, Zmin, Step = 2f;
        public int Cols, Rows;
        public float[,] Heights; // 米；缺值已按渲染估计填充
        public double[,] RawDecimetres; // 原始分米值；NaN 表示缺值
        public List<Vector2> Missing = new List<Vector2>();
        public float PlaneAx, PlaneAz, PlaneAh, PlaneBx, PlaneBz, PlaneBh;
        public Dictionary<string, object> FillInfo = new Dictionary<string, object>();

        public float XMax { get { return Xmin + (Cols - 1) * Step; } }
        public float ZMax { get { return Zmin + (Rows - 1) * Step; } }

        public float SampleRaw(float x, float z)
        {
            if (Model == "plane") return ElevationAt(x, z);
            float u = Mathf.Clamp((x - Xmin) / Step, 0, Cols - 1.001f);
            float v = Mathf.Clamp((z - Zmin) / Step, 0, Rows - 1.001f);
            int i = Mathf.FloorToInt(u), j = Mathf.FloorToInt(v);
            float n = 0f, weight = 0f;
            for (int dy = 0; dy <= 1; dy++)
            {
                for (int dx = 0; dx <= 1; dx++)
                {
                    int ii = i + dx, jj = j + dy;
                    if (ii < 0 || jj < 0 || ii >= Cols || jj >= Rows) continue;
                    double h = RawDecimetres[jj, ii];
                    if (double.IsNaN(h)) continue;
                    float w = (1f - Mathf.Abs(u - i - dx)) * (1f - Mathf.Abs(v - j - dy));
                    n += (float)h * w;
                    weight += w;
                }
            }
            return weight < 1e-8f ? float.NaN : n / (10f * weight);
        }

        public float SampleMesh(float x, float z)
        {
            if (Model == "plane") return ElevationAt(x, z);
            float u = Mathf.Clamp((x - Xmin) / Step, 0, Cols - 1.001f);
            float v = Mathf.Clamp((z - Zmin) / Step, 0, Rows - 1.001f);
            int i = Mathf.FloorToInt(u), j = Mathf.FloorToInt(v);
            float fx = u - i, fz = v - j;
            float h00 = Heights[j, i], h10 = Heights[j, i + 1], h01 = Heights[j + 1, i], h11 = Heights[j + 1, i + 1];
            return Mathf.Lerp(Mathf.Lerp(h00, h10, fx), Mathf.Lerp(h01, h11, fx), fz);
        }

        public float ElevationAt(float x, float z)
        {
            double dx = PlaneBx - PlaneAx, dz = PlaneBz - PlaneAz;
            double len2 = dx * dx + dz * dz;
            if (len2 < 1e-12) return PlaneAh;
            double t = ((x - PlaneAx) * dx + (z - PlaneAz) * dz) / len2;
            return (float)(PlaneAh + (PlaneBh - PlaneAh) * t);
        }

        public float GroundOrFilled(float x, float z)
        {
            float raw = SampleRaw(x, z);
            return float.IsNaN(raw) ? SampleMesh(x, z) : raw;
        }
    }

    public class RoadData
    {
        public string Id;
        public string SourceId;
        public string Kind = "";
        public float Width = 3f;
        public List<Vector2> Points = new List<Vector2>();
        public List<float> Distances = new List<float>();
        public float Length;
        public Dictionary<string, object> Tags = new Dictionary<string, object>();
    }

    public class RailData
    {
        public string Id;
        public string SourceId;
        public List<Vector2> Points = new List<Vector2>();
    }

    public class BuildingData
    {
        public string Id;
        public string SourceId;
        public List<Vector2> Footprint = new List<Vector2>();
        public float Base;
        public float Height;
        public string Usage = "unknown";
        public string Source;
        public string BaseSource = "input base";
        public float Top { get { return Base + Height; } }
    }

    public class RouteNode
    {
        public int Index;
        public float X, Z, H, M;
    }

    public class RouteData
    {
        public string Id;
        public string SourceId;
        public float Width = 4f;
        public List<Vector2> Points = new List<Vector2>();
        public List<Vector3> Points3D = new List<Vector3>(); // x=东, y=高程, z=南
        public List<float> Distances = new List<float>();
        public List<float> Elevations = new List<float>();
        public float Length;
        public bool Calibrated = true;
        public bool Connected = true;
        public bool Walkable = true;
        public List<RouteNode> Nodes = new List<RouteNode>();
        public List<Dictionary<string, object>> Breaks = new List<Dictionary<string, object>>();
        public string FollowsRoadFeatureId;

        public Vector3 At(float m)
        {
            float s = Mathf.Clamp(m, 0f, Length);
            int i = 1;
            while (i < Points3D.Count - 1 && s > Distances[i]) i++;
            Vector3 a = Points3D[i - 1], b = Points3D[i];
            float span = Distances[i] - Distances[i - 1];
            float t = span > 1e-9f ? (s - Distances[i - 1]) / span : 0f;
            return new Vector3(Mathf.Lerp(a.x, b.x, t), Mathf.Lerp(a.y, b.y, t), Mathf.Lerp(a.z, b.z, t));
        }

        public Vector2 TangentAt(float m)
        {
            float s = Mathf.Clamp(m, 0f, Length);
            int i = 1;
            while (i < Points3D.Count - 1 && s > Distances[i]) i++;
            Vector3 a = Points3D[i - 1], b = Points3D[i];
            Vector2 d = new Vector2(b.x - a.x, b.z - a.z);
            return d.sqrMagnitude > 1e-16f ? d.normalized : new Vector2(0, 1);
        }
    }

    public class ViewPointData
    {
        public string Id;
        public string Name;
        public string RouteId;
        public float M, X, Y, Z, BearingDeg;
    }

    public class MarkerData
    {
        public string Id;
        public string Role;
        public Vector3 ExpectedPosition;
        public float ToleranceMetres = 0.01f;
        public string Note;
        public string Source;
    }

    public class VegetationEvidence
    {
        public string Id;
        public string Kind;
        public string Species;
        public float X, Z;
        public string Source;
    }

    public class BaseMap
    {
        public string MapId;
        public string MapKind;
        public string Title;
        public bool Calibrated = true;
        public string CoordinateText;
        public List<InputFileInfo> Inputs = new List<InputFileInfo>();
        public Dictionary<string, object> Sources = new Dictionary<string, object>();
        public List<Diagnostic> Diagnostics = new List<Diagnostic>();
        public TerrainGrid Terrain;
        public List<RoadData> Roads = new List<RoadData>();
        public List<RailData> Rails = new List<RailData>();
        public List<RailData> Coasts = new List<RailData>();
        public List<BuildingData> Buildings = new List<BuildingData>();
        public List<VegetationEvidence> Vegetation = new List<VegetationEvidence>();
        public RouteData Route;
        public List<ViewPointData> Viewpoints = new List<ViewPointData>();
        public List<MarkerData> Markers = new List<MarkerData>();
        public List<Dictionary<string, object>> Connections = new List<Dictionary<string, object>>();
        public List<Dictionary<string, object>> Openings = new List<Dictionary<string, object>>();
        public Dictionary<string, object> RailCrossing = null;
        public Dictionary<string, object> Layers = new Dictionary<string, object>();
        public List<string> Unknowns = new List<string>();
        public bool HasErrors
        {
            get
            {
                foreach (var d in Diagnostics) if (d.Severity == "error") return true;
                return false;
            }
        }
    }
}
