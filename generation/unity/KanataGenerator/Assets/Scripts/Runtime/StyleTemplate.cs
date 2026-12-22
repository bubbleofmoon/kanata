// 三渲二风格模板（Unity 端）：只控制材质配色/受光/私有参数记录；几何与布景分离。
using System;
using System.Collections.Generic;
using System.IO;
using UnityEngine;

namespace Kanata.Generator
{
    public class StyleTemplateData
    {
        public Dictionary<string, object> Raw;
        public string Name = "kanata-toon-v1";
        public string Version = "1.0.0";
        public Dictionary<string, string> Palette = new Dictionary<string, string>();
        public Dictionary<string, List<string>> Variation = new Dictionary<string, List<string>>();
        public Dictionary<string, object> Shading = new Dictionary<string, object>();
        public Dictionary<string, object> Ink = new Dictionary<string, object>();
        public Dictionary<string, object> Fog = new Dictionary<string, object>();
        public Dictionary<string, object> Materials = new Dictionary<string, object>();

        public static StyleTemplateData Load(string path)
        {
            var data = new StyleTemplateData();
            if (!File.Exists(path)) return data;
            var d = MiniJson.AsDict(MiniJson.Parse(File.ReadAllText(path)));
            data.Raw = d;
            data.Name = MiniJson.Str(d, "name", data.Name);
            data.Version = MiniJson.Str(d, "version", data.Version);
            var pal = MiniJson.DictField(d, "palette");
            if (pal != null) foreach (var kv in pal) data.Palette[kv.Key] = Convert.ToString(kv.Value);
            var varDict = MiniJson.DictField(d, "variation");
            if (varDict != null)
            {
                foreach (var kv in varDict)
                {
                    var vd = kv.Value as Dictionary<string, object>;
                    var colors = vd != null ? MiniJson.ListField(vd, "colors") : null;
                    if (colors == null) continue;
                    var list = new List<string>();
                    foreach (var c in colors) list.Add(Convert.ToString(c));
                    data.Variation[kv.Key] = list;
                }
            }
            data.Shading = MiniJson.DictField(d, "shading") ?? data.Shading;
            data.Ink = MiniJson.DictField(d, "ink") ?? data.Ink;
            data.Fog = MiniJson.DictField(d, "fog") ?? data.Fog;
            data.Materials = MiniJson.DictField(d, "materials") ?? data.Materials;
            return data;
        }

        public static readonly Dictionary<string, string> BasePalette = new Dictionary<string, string>
        {
            { "terrain", "#d8d6cf" }, { "roadAsphalt", "#a7a7a2" }, { "roadRoute", "#9d9e9a" }, { "roadShoulder", "#c2bfb4" },
            { "wall", "#ece6da" }, { "roof", "#9d9c98" }, { "trim", "#83827e" }, { "glass", "#b7c7cc" }, { "door", "#a99c8e" },
            { "stone", "#bdb8ad" }, { "rail", "#777a7d" }, { "railBed", "#b8b1a4" }, { "coast", "#dfd9c8" }, { "sea", "#b6c3c7" },
            { "markerOrigin", "#c9553d" }, { "markerEast", "#4f9465" }, { "markerSouth", "#517cb8" }, { "markerElevation", "#d18b35" }
        };

        public string ResolveHex(string category, string seedKey, bool styled)
        {
            if (!styled)
            {
                string baseHex;
                return BasePalette.TryGetValue(category, out baseHex) ? baseHex : "#d8d6cf";
            }
            var colors = Variation.ContainsKey(category) ? Variation[category] : null;
            if (colors != null && colors.Count > 0 && !string.IsNullOrEmpty(seedKey))
            {
                uint h = 2166136261u;
                foreach (char ch in (Name + "|" + seedKey + "|" + category)) { h ^= ch; h *= 16777619u; }
                return colors[(int)(h % (uint)colors.Count)];
            }
            string hex;
            return Palette.TryGetValue(category, out hex) && !string.IsNullOrEmpty(hex) ? hex : (BasePalette.ContainsKey(category) ? BasePalette[category] : "#d8d6cf");
        }

        public static Color HexColor(string hex, Color fallback)
        {
            Color c;
            return ColorUtility.TryParseHtmlString(hex, out c) ? c : fallback;
        }

        public static Texture2D MakeGrainTexture(int size = 64)
        {
            var tex = new Texture2D(size, size, TextureFormat.RGBA32, true);
            uint s = 20261220u;
            var pixels = new Color32[size * size];
            for (int y = 0; y < size; y++)
            {
                for (int x = 0; x < size; x++)
                {
                    s = (uint)(unchecked((int)(s * 1664525u + 1013904223u)));
                    float rnd = (s & 0xFFFFFF) / 16777216f;
                    byte v = (byte)Mathf.Clamp((int)(238 + Mathf.Sin((x / (float)size) * Mathf.PI * 2f) * 6f + rnd * 18f - 14f), 0, 255);
                    pixels[y * size + x] = new Color32(v, v, (byte)Mathf.Clamp(v - 3, 0, 255), 255);
                }
            }
            tex.SetPixels32(pixels);
            tex.name = "kanata_local_grain";
            tex.wrapMode = TextureWrapMode.Repeat;
            tex.Apply();
            return tex;
        }

        public Material CreateMaterial(string category, string seedKey, bool styled, Texture2D grain)
        {
            string hex = ResolveHex(category, seedKey, styled);
            Color color = HexColor(hex, Color.gray);
            Shader shader = Shader.Find("Standard");
            if (shader == null) shader = Shader.Find("Universal Render Pipeline/Lit");
            if (shader == null) shader = Shader.Find("Diffuse");
            var mat = new Material(shader);
            mat.name = "kanata_" + category + "_" + hex;
            mat.color = color;
            if (mat.HasProperty("_Color")) mat.SetColor("_Color", color);
            if (mat.HasProperty("_BaseColor")) mat.SetColor("_BaseColor", color);
            bool glass = category == "glass";
            if (mat.HasProperty("_Glossiness")) mat.SetFloat("_Glossiness", glass ? 0.82f : 0.18f);
            if (mat.HasProperty("_Metallic")) mat.SetFloat("_Metallic", category == "rail" ? 0.35f : 0f);
            if (category == "sea" || glass)
            {
                // Standard 透明模式设置。
                if (mat.HasProperty("_Mode"))
                {
                    mat.SetFloat("_Mode", 3f);
                    mat.SetInt("_SrcBlend", (int)UnityEngine.Rendering.BlendMode.SrcAlpha);
                    mat.SetInt("_DstBlend", (int)UnityEngine.Rendering.BlendMode.OneMinusSrcAlpha);
                    mat.SetInt("_ZWrite", 0);
                    mat.DisableKeyword("_ALPHATEST_ON");
                    mat.EnableKeyword("_ALPHABLEND_ON");
                    mat.DisableKeyword("_ALPHAPREMULTIPLY_ON");
                    mat.renderQueue = 3000;
                }
                var c = mat.color; c.a = glass ? 0.55f : 1f; mat.color = c;
                if (mat.HasProperty("_Color")) mat.SetColor("_Color", c);
            }
            if (grain != null && category != "glass" && category != "sea")
            {
                mat.mainTexture = grain;
                mat.mainTextureScale = new Vector2(1f, 1f);
            }
            return mat;
        }
    }
}
