// Unity 编辑器菜单与批处理入口：生成/重开/导出/校正/查询对象来源。
using System;
using System.Collections.Generic;
using UnityEditor;
using UnityEngine;
using Kanata.Generator;

namespace Kanata.Generator.EditorTools
{
    public static class KanataGeneratorMenu
    {
        static void LogReport(string title, Dictionary<string, object> report)
        {
            Debug.Log("[" + title + "] " + MiniJson.Dump(report, false));
        }

        [MenuItem("KANATA/1. 生成日坂基础场景并导出")]
        public static void GenerateKamakura()
        {
            try
            {
                var report = KanataEditorPipeline.RunMap("kamakura", null, true, true, true);
                LogReport("KANATA 日坂", report);
                if (!Convert.ToBoolean(report["ok"])) Debug.LogError("日坂生成/导出存在失败项，请查看 dist/unity/kamakura/unity-export-report.json");
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        [MenuItem("KANATA/2. 生成自绘内陆弯路并导出")]
        public static void GenerateDrawn()
        {
            try
            {
                var report = KanataEditorPipeline.RunMap("drawn", null, true, true, true);
                LogReport("KANATA 自绘图", report);
                if (!Convert.ToBoolean(report["ok"])) Debug.LogError("自绘图生成/导出存在失败项，请查看 dist/unity/drawn/unity-export-report.json");
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        [MenuItem("KANATA/3. 应用 B3b 校正副本并导出")]
        public static void GenerateKamakuraB3bCorrection()
        {
            try
            {
                var report = KanataEditorPipeline.RunMap("kamakura", "kamakura.b3b.json", true, true, true);
                LogReport("KANATA 日坂校正副本(B3b)", report);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        [MenuItem("KANATA/4. 应用 B5b 单处手修副本并导出")]
        public static void GenerateKamakuraB5bCorrection()
        {
            try
            {
                var report = KanataEditorPipeline.RunMap("kamakura", "kamakura.b5b.json", true, true, true);
                LogReport("KANATA 日坂手修副本(B5b)", report);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        [MenuItem("KANATA/5. 重开场景并核对样楼")]
        public static void ReopenKamakura()
        {
            try
            {
                var report = KanataEditorPipeline.ReopenAndVerify("kamakura");
                LogReport("KANATA 重开校验", report);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
            }
        }

        [MenuItem("KANATA/6. 查询选中对象来源")]
        public static void InspectSelected()
        {
            var go = Selection.activeGameObject;
            if (go == null) { Debug.LogWarning("未选中对象"); return; }
            var info = go.GetComponent<KanataObjectInfo>();
            if (info == null) { Debug.LogWarning("选中对象没有 KanataObjectInfo 组件"); return; }
            Debug.Log("[KANATA 对象] id=" + info.ObjectId + " kind=" + info.Kind + " sourceId=" + info.SourceId + " buildingId=" + info.BuildingId + " base=" + info.BaseElevation + " height=" + info.TotalHeight + " hash=" + info.GeometryHash + " extras=" + info.ExtrasJson);
        }

        public static void BatchGenerateAll()
        {
            bool ok = true;
            try
            {
                foreach (var mapId in new[] { "kamakura", "drawn" })
                {
                    var report = KanataEditorPipeline.RunMap(mapId, null, true, true, true);
                    LogReport("KANATA 批处理 " + mapId, report);
                    if (!Convert.ToBoolean(report["ok"])) ok = false;
                }
                foreach (var pair in new[] { new[] { "kamakura", "kamakura.b3b.json" }, new[] { "kamakura", "kamakura.b5b.json" } })
                {
                    var report = KanataEditorPipeline.RunMap(pair[0], pair[1], true, true, true);
                    LogReport("KANATA 批处理校正 " + pair[1], report);
                    if (!Convert.ToBoolean(report["ok"])) ok = false;
                }
                var reopen = KanataEditorPipeline.ReopenAndVerify("kamakura");
                LogReport("KANATA 批处理重开", reopen);
                if (!Convert.ToBoolean(reopen["ok"])) ok = false;
            }
            catch (Exception e)
            {
                Debug.LogException(e);
                ok = false;
            }
            if (!ok && Application.isBatchMode) EditorApplication.Exit(1);
        }

        public static void BatchReopenVerify()
        {
            bool ok = true;
            try
            {
                var report = KanataEditorPipeline.ReopenAndVerify("kamakura");
                LogReport("KANATA 批处理重开", report);
                ok = Convert.ToBoolean(report["ok"]);
            }
            catch (Exception e)
            {
                Debug.LogException(e);
                ok = false;
            }
            if (!ok && Application.isBatchMode) EditorApplication.Exit(1);
        }
    }
}
