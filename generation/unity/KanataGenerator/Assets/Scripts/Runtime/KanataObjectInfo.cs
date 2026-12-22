// 挂在场景与对象上的元数据组件：关闭 Unity 重开后仍可查询地物 ID、来源、底高、部位和校正标识。
using System;
using UnityEngine;

namespace Kanata.Generator
{
    public class KanataObjectInfo : MonoBehaviour
    {
        public string ObjectId;
        public string Kind;
        public string Layer;
        public string SourceId;
        public string Part;
        public string BuildingId;
        public string ModuleId;
        public string EdgeId;
        public float BaseElevation;
        public float TotalHeight;
        public string GeometryHash;
        public string CorrectionId;
        public string SourceNote;
        public string ExtrasJson;
    }
}
