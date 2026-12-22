// Khronos UnityGLTF 2.25.1. Read bytes from the current scene root, never a stale export.
using System;
using System.IO;
using UnityEngine;
using UnityGLTF;

namespace Kanata.Generator.EditorTools
{
    public static class KanataUnityGlbExporter
    {
        public static bool ExportGlb(GameObject root, string outputPath, out string error)
        {
            error = null;
            try
            {
                if (root == null || !root.activeInHierarchy || root.GetComponentsInChildren<MeshFilter>().Length == 0)
                    throw new InvalidDataException("导出根对象未启用或没有网格。");
                var exporter = new GLTFSceneExporter(new[] {root.transform}, new ExportContext());
                var bytes = exporter.SaveGLBToByteArray(Path.GetFileNameWithoutExtension(outputPath));
                if (bytes == null || bytes.Length < 20 || BitConverter.ToUInt32(bytes, 0) != 0x46546c67 ||
                    BitConverter.ToUInt32(bytes, 4) != 2 || BitConverter.ToUInt32(bytes, 8) != bytes.Length)
                    throw new InvalidDataException("导出器返回的 GLB 头或文件长度无效。");
                Directory.CreateDirectory(Path.GetDirectoryName(outputPath));
                File.WriteAllBytes(outputPath, bytes);
                return true;
            }
            catch (Exception ex)
            {
                error = ex.ToString();
                return false;
            }
        }
    }
}
