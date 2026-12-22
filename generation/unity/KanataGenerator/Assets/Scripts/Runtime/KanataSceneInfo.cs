// 挂在场景与对象上的元数据组件：关闭 Unity 重开后仍可查询地物 ID、来源、底高、部位和校正标识。
using System;
using UnityEngine;

namespace Kanata.Generator
{
    public class KanataSceneInfo : MonoBehaviour
    {
        public string MapId;
        public string MapKind;
        public string Title;
        public string InputDigest;
        public string GeneratorVersion = "kanata-generation/1.0.0";
        public string CoordinateNote = "局部米制 X 东 Y 上 Z 南；Unity 编辑坐标 X=-东，由 UnityGLTF 导出还原";
        public int BuildingCount;
        public int RoadCount;
        public int RailCount;
        public int CoastCount;
        public string MasterSeed = "20261220";
        public string StyleTemplate = "kanata-toon-v1";
        public string Note;
    }

}
