// Unity 编辑器流水线：从 StreamingAssets 读取输入，生成可编辑场景，保存、重开校验并导出 GLB/说明。
using System;
using System.Collections.Generic;
using System.IO;
using System.Linq;
using System.Text;
using UnityEditor;
using UnityEditor.SceneManagement;
using UnityEngine;
using UnityEngine.SceneManagement;
using Kanata.Generator.EditorTools;

namespace Kanata.Generator
{
    public static class KanataEditorPipeline
    {
        public static string StreamingRoot { get { return Path.Combine(Application.dataPath, "StreamingAssets"); } }
        public static string InputRoot { get { return Path.Combine(StreamingRoot, "inputs"); } }
        public static string ConfigRoot { get { return Path.Combine(InputRoot, "config"); } }
        public static string DistRoot { get { return Path.GetFullPath(Path.Combine(Application.dataPath, "../../../dist/unity")); } }
        public const string SceneDir = "Assets/Scenes";

        // Persist all procedural meshes, materials and local textures as one asset per run.
        // A new destination also keeps earlier artist edits intact.
        static string PersistResources(GameObject root, string name)
        {
            if (!AssetDatabase.IsValidFolder(SceneDir)) AssetDatabase.CreateFolder("Assets", "Scenes");
            string assetPath = AssetDatabase.GenerateUniqueAssetPath(SceneDir + "/" + name + "-resources.asset");
            var owned = new List<UnityEngine.Object>();
            owned.AddRange(root.GetComponentsInChildren<MeshFilter>().Select(f => f.sharedMesh));
            var mats = root.GetComponentsInChildren<MeshRenderer>().SelectMany(m => m.sharedMaterials).Distinct().ToArray();
            owned.AddRange(mats);
            owned.AddRange(mats.Where(m => m != null).Select(m => m.mainTexture));
            var assets = owned.Where(a => a != null && !EditorUtility.IsPersistent(a)).Distinct().ToArray();
            if (assets.Length == 0) throw new InvalidDataException("没有可保存的场景资源。");
            AssetDatabase.CreateAsset(assets[0], assetPath);
            foreach (var a in assets.Skip(1)) AssetDatabase.AddObjectToAsset(a, assetPath);
            AssetDatabase.SaveAssets();
            AssetDatabase.ImportAsset(assetPath);
            return assetPath;
        }

        static void ProtectUnsavedScene()
        {
            for (int i = 0; i < SceneManager.sceneCount; i++)
                if (SceneManager.GetSceneAt(i).isDirty)
                {
                    if (Application.isBatchMode || !EditorSceneManager.SaveCurrentModifiedScenesIfUserWantsTo())
                        throw new OperationCanceledException("请先保存当前场景。");
                    break;
                }
        }

        static void WriteJson(string path, object value)
        {
            Directory.CreateDirectory(Path.GetDirectoryName(path));
            File.WriteAllText(path, MiniJson.Dump(value, true), new UTF8Encoding(false));
        }

        static string ExpectedDrawnSha()
        {
            string manifestPath = Path.Combine(InputRoot, "input-manifest.json");
            if (!File.Exists(manifestPath)) return null;
            var manifest = MiniJson.AsDict(MiniJson.Parse(File.ReadAllText(manifestPath)));
            var files = MiniJson.DictField(manifest, "files");
            var mapEntry = files != null ? MiniJson.DictField(files, "drawn-map.json") : null;
            return mapEntry != null ? MiniJson.Str(mapEntry, "sha256") : null;
        }

        static List<Dictionary<string, object>> LoadCorrections(string correctionFile)
        {
            var list = new List<Dictionary<string, object>>();
            if (string.IsNullOrEmpty(correctionFile)) return list;
            string path = Path.IsPathRooted(correctionFile) ? correctionFile : Path.Combine(ConfigRoot, "corrections", correctionFile);
            if (!File.Exists(path)) return list;
            var root = MiniJson.AsDict(MiniJson.Parse(File.ReadAllText(path)));
            var arr = MiniJson.ListField(root, "corrections");
            if (arr != null)
                foreach (var item in arr)
                {
                    var d = item as Dictionary<string, object>;
                    if (d != null) list.Add(d);
                }
            return list;
        }

        public static BaseMap ReadMap(string mapId, bool verifyHashes)
        {
            if (mapId == "kamakura") return MapReaders.ReadKamakura(InputRoot, verifyHashes);
            return MapReaders.ReadTiled(Path.Combine(InputRoot, "drawn-map.json"), verifyHashes, ExpectedDrawnSha());
        }

        public static Dictionary<string, object> RunMap(string mapId, string correctionFile = null, bool saveScene = true, bool exportGlb = true, bool styled = true)
        {
            var report = new Dictionary<string, object>
            {
                { "schema", "kanata.unity-export-report/1" }, { "mapId", mapId },
                { "unityVersion", Application.unityVersion }, { "generator", "kanata-unity-authoring/1.0.0" },
                { "correctionFile", correctionFile }, { "ok", false }, { "warnings", new List<object>() }, { "errors", new List<object>() }
            };
            string runId = string.IsNullOrEmpty(correctionFile) ? mapId : Path.GetFileNameWithoutExtension(correctionFile);
            string outDir = Path.Combine(DistRoot, runId);
            Directory.CreateDirectory(outDir);
            BaseMap map;
            try
            {
                map = ReadMap(mapId, true);
            }
            catch (Exception e)
            {
                ((List<object>)report["errors"]).Add(e.ToString());
                WriteJson(Path.Combine(outDir, "unity-export-report.json"), report);
                return report;
            }
            report["diagnostics"] = map.Diagnostics.Select(d => (object)new Dictionary<string, object> { { "code", d.Code }, { "severity", d.Severity }, { "message", d.Message }, { "buildingId", d.BuildingId }, { "details", d.Details } }).ToList();
            if (map.HasErrors)
            {
                ((List<object>)report["errors"]).Add("输入校验存在 error，未生成场景/GLB；请查看 diagnostics。");
                WriteJson(Path.Combine(outDir, "unity-export-report.json"), report);
                return report;
            }
            var template = StyleTemplateData.Load(Path.Combine(ConfigRoot, "toon.json"));
            var corrections = LoadCorrections(correctionFile);
            var result = SceneBuilder.Build(map, corrections, 20261220f);
            var desc = SceneBuilder.ToSceneDescription(result, template);
            desc["unityAuthoring"] = new Dictionary<string, object> {
                { "coordinateFlipNote", "Unity 编辑坐标 X=-东；UnityGLTF 导出时转换回 glTF X 东。若重复翻转会导致镜像。" },
                { "unityVersion", Application.unityVersion }, { "renderPipeline", "Built-in Standard（若改用 URP/HDRP 需复核材质兼容）" }
            };
            // 新建场景并生成对象层次
            ProtectUnsavedScene();
            var scene = EditorSceneManager.NewScene(NewSceneSetup.EmptyScene, NewSceneMode.Single);
            GameObject root;
            Dictionary<string, object> materialInfo;
            SceneBuilder.CreateSceneObjects(result, template, styled, out root, out materialInfo);
            desc["materials"] = materialInfo;
            WriteJson(Path.Combine(outDir, "unity.scene.json"), desc);
            if (saveScene)
            {
                report["resourceAsset"] = PersistResources(root, runId);
                string scenePath = AssetDatabase.GenerateUniqueAssetPath(SceneDir + "/" + runId + ".unity");
                if (!EditorSceneManager.SaveScene(scene, scenePath))
                    throw new IOException("无法保存 " + scenePath);
                report["scenePath"] = scenePath;
                report["sceneSaved"] = true;
            }
            bool ok = true;
            if (exportGlb)
            {
                string styledPath = Path.Combine(outDir, "unity-styled.glb");
                string err;
                bool styledOk = KanataUnityGlbExporter.ExportGlb(root, styledPath, out err);
                report["styledGlb"] = new Dictionary<string, object> { { "path", styledPath }, { "ok", styledOk }, { "error", err } };
                if (!styledOk) { ok = false; ((List<object>)report["errors"]).Add("unity-styled.glb 导出失败：" + err); }
                // 基础模型（白模中性配色）另存一份 GLB，再移除临时根对象。
                GameObject baseRoot;
                Dictionary<string, object> baseInfo;
                SceneBuilder.CreateSceneObjects(result, template, false, out baseRoot, out baseInfo);
                baseRoot.SetActive(true);
                string basePath = Path.Combine(outDir, "unity-base.glb");
                bool baseOk = KanataUnityGlbExporter.ExportGlb(baseRoot, basePath, out err);
                report["baseGlb"] = new Dictionary<string, object> { { "path", basePath }, { "ok", baseOk }, { "error", err } };
                if (!baseOk) { ok = false; ((List<object>)report["errors"]).Add("unity-base.glb 导出失败：" + err); }
                UnityEngine.Object.DestroyImmediate(baseRoot);
                if (saveScene) EditorSceneManager.SaveScene(scene);
            }
            report["objects"] = result.Objects.Count;
            report["buildings"] = result.Objects.Count(o => o.Kind == "building");
            report["buildingRisks"] = result.BuildingRisks;
            report["facadeSummary"] = result.FacadeSummary;
            report["correctionsApplied"] = result.CorrectionsApplied.Count;
            report["correctionsInvalid"] = result.InvalidCorrections;
            report["ok"] = ok;
            WriteJson(Path.Combine(outDir, "unity-export-report.json"), report);
            return report;
        }

        public static Dictionary<string, object> ReopenAndVerify(string mapId, string sceneName = null)
        {
            var report = new Dictionary<string, object> { { "schema", "kanata.unity-reopen-check/1" }, { "mapId", mapId }, { "ok", false } };
            string scenePath = SceneDir + "/" + (sceneName ?? mapId) + ".unity";
            string exportRecord = Path.Combine(DistRoot, sceneName ?? mapId, "unity-export-report.json");
            if (File.Exists(exportRecord))
            {
                var exported = MiniJson.AsDict(MiniJson.Parse(File.ReadAllText(exportRecord)));
                if (exported.ContainsKey("scenePath")) scenePath = Convert.ToString(exported["scenePath"]);
            }
            if (!File.Exists(scenePath))
            {
                report["error"] = "场景文件不存在：" + scenePath;
                return report;
            }
            ProtectUnsavedScene();
            EditorSceneManager.OpenScene(scenePath, OpenSceneMode.Single);
            var info = UnityEngine.Object.FindObjectOfType<KanataSceneInfo>();
            if (info == null)
            {
                report["error"] = "打开场景后未找到 KanataSceneInfo 根组件";
                return report;
            }
            var all = UnityEngine.Object.FindObjectsOfType<KanataObjectInfo>();
            var buildings = all.Where(o => o.Kind == "building").ToList();
            var sample = buildings.FirstOrDefault(o => o.BuildingId == "bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8") ?? buildings.FirstOrDefault();
            report["scenePath"] = scenePath;
            report["sceneInfo"] = new Dictionary<string, object> {
                { "mapId", info.MapId }, { "mapKind", info.MapKind }, { "title", info.Title }, { "buildingCount", info.BuildingCount },
                { "roadCount", info.RoadCount }, { "railCount", info.RailCount }, { "coastCount", info.CoastCount }, { "generatorVersion", info.GeneratorVersion }
            };
            report["objectComponents"] = all.Length;
            report["buildingComponents"] = buildings.Count;
            if (sample != null)
            {
                report["selectedBuilding"] = new Dictionary<string, object> {
                    { "objectId", sample.ObjectId }, { "buildingId", sample.BuildingId }, { "sourceId", sample.SourceId },
                    { "base", sample.BaseElevation }, { "height", sample.TotalHeight }, { "geometryHash", sample.GeometryHash },
                    { "part", sample.Part }, { "extrasJson", sample.ExtrasJson }
                };
            }
            var broken = all.Where(o => {
                var mf = o.GetComponent<MeshFilter>();
                var mr = o.GetComponent<MeshRenderer>();
                return mf == null || mf.sharedMesh == null || !EditorUtility.IsPersistent(mf.sharedMesh) ||
                    mr == null || mr.sharedMaterials.Length != mf.sharedMesh.subMeshCount ||
                    mr.sharedMaterials.Any(m => m == null || !EditorUtility.IsPersistent(m));
            }).Select(o => o.ObjectId).ToList();
            report["brokenResourceIds"] = broken;
            report["parsed"] = true;
            report["ok"] = broken.Count == 0 && info.MapId == mapId && all.Length > 0 && buildings.Count == info.BuildingCount && sample != null;
            WriteJson(Path.Combine(DistRoot, sceneName ?? mapId, "unity-reopen-check.json"), report);
            return report;
        }
    }
}
