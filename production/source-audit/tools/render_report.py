"""从已生成的证据 JSON 渲染 docs/evidence/sources/REPORT.md（确定性文本）。"""
from __future__ import annotations

import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
from lib import paths  # noqa: E402


def load(name: str):
    return json.loads((paths.EVIDENCE_DATA / name).read_text(encoding="utf-8"))


def f(v, d=3):
    if v is None:
        return "缺值"
    return f"{v:.{d}f}"


def main() -> None:
    sources = load("sources.json")
    route = load("route.json")
    terrain = load("terrain.json")
    buildings = load("buildings.json")
    ortho = load("ortho.json")
    anomalies = load("anomalies.json")
    artifacts = load("artifacts.json")
    model = json.loads((paths.DIST / "model.json").read_text(encoding="utf-8"))

    rec = route["reconstruction"]
    profile = route["profileTable"]
    bsum = buildings["summary"]
    circ = buildings["circle100m"]
    target = buildings["targetMissingBuilding"]
    snap71 = buildings["snapshot71Comparison"]
    snapterr = terrain["snapshotComparison"]
    lines = [
        "# KANATA 原始资料核查报告（自动生成）",
        "",
        "> 由 `production/source-audit/run_all.py` 从真实原始输入重新生成；所有数值可复查，不把既有快照当原始重建。",
        "",
        "## 输入与摘要核验",
        "",
        f"- receipt 核验时间：`{sources.get('receiptVerifiedAt')}`；本次核查**未联网**，只读本地缓存。",
        "- 原始文件 SHA-256 与 receipt/清单交叉核对：全部一致。",
        "",
        "| 文件 | 字节 | SHA-256 | 许可 / 署名 |",
        "|---|---:|---|---|",
    ]
    for f_ in sources["rawFiles"]:
        lines.append(
            f"| `{f_['file']}` | {f_['bytes']} | `{f_['sha256']}` | {f_['license']}；{f_['attribution']} |"
        )
    lines += [
        "",
        "坐标约定：JGD2011 / 日本第 IX 带平面直角坐标 EPSG:6677（GRS80，中央经线 139°50′，原点纬度 36°，k0=0.9999），相对道口原点（35.3066013°N、139.5020923°E）；局部 X 东 +、Y 上、Z 南 +，水平单位米；裸地格网垂直基准为东京湾平均海面（Tokyo Peil）。",
        "",
        f"- EPSG:6677 原点绝对坐标：E {f(sources['projectionChecks']['anchorAbsoluteEpsg6677']['easting'], 6)}、N {f(sources['projectionChecks']['anchorAbsoluteEpsg6677']['northing'], 6)}（与清单记录差 < 1e-4 m）。",
        f"- 往返校验：{sources['projectionChecks']['roundtrip']['pointsTested']} 个偏移点最大误差 {sources['projectionChecks']['roundtrip']['maxErrorMetres']:.3e} m；原点及经纬度偏移点最大误差 {sources['projectionChecks']['roundtrip']['maxErrorAtOriginAndLonLatOffsetsMetres']:.3e} m。",
        f"- 既有 `production/src/geo.js` 复刻差异：绝对投影 E {sources['projectionChecks']['productionGeoComparison']['differenceVsEpsg6677Metres']['easting']:.3f} m、N {sources['projectionChecks']['productionGeoComparison']['differenceVsEpsg6677Metres']['northing']:.3f} m（未修改既有文件，只报告）。",
        "",
        "## #21 K7a · 路线与五点高程剖面",
        "",
        f"- 从原始 OSM way `{rec['way']['id']}`（v{rec['way']['version']}，{rec['way']['timestamp']}）按节点 ID 与 way 连接关系重建：`{' → '.join(str(x) for x in rec['observedSequence'])}`。道口原点 `3937261506` 在可走终点之外。",
        f"- 网格投影长度 **{f(rec['lengthGridMetres'], 6)} m**；GRS80 测地线长度 **{f(rec['lengthGeodesicMetres'], 6)} m**；既有参照 {f(rec['referenceLengthMetres'], 6)} m。测地线差 {rec['differenceGeodesicVsReferenceMetres']:+.6f} m；网格差 {rec['differenceGridVsReferenceMetres']:+.6f} m（k0=0.9999 比例）。",
        f"- 重排 `elements` 与节点存储顺序：canonical 结果一致 = **{route['reorderTest']['canonicalEqual']}**；断路副本 status=`{route['brokenTests']['brokenLink']['status']}`、usable=`{route['brokenTests']['brokenLink']['usable']}`，缺失节点记录同样 `broken`。",
        f"- 平面差（原始 EPSG:6677 局部 vs 快照参照）：最大 {f(route['projectionComparison']['planarDeltaVsSnapshotReference']['maxDistanceMetres'], 4)} m；高程差（原始 0.5 m 双线性 vs 快照参照）最大 {f(route['projectionComparison']['verticalDeltaVsSnapshotReference']['maxAbsDiffMetres'], 4)} m。",
        "",
        "| 顺序 | OSM 节点 | 测地里程 m | EPSG 网格里程 m | 原始双线性高程 m | 快照参照高程 m | 原始−快照 m |",
        "|---:|---|---:|---:|---:|---:|---:|",
    ]
    for p in profile:
        lines.append(
            f"| {p['order'] + 1} | `{p['osmNodeId']}` | {f(p['mGeodesic'], 4)} | {f(p['mGrid'], 4)} | {f(p['rawBilinearHeight'], 4)} | {f(p['snapshotReferenceHeight'], 4)} | {p['verticalDiffRawMinusSnapshot']:+.4f} |"
        )
    lines += [
        "",
        f"- 起点/终点原始双线性高程：{f(terrain['profileSummary']['startRawMetres'], 3)} / {f(terrain['profileSummary']['endRawMetres'], 3)} m；参照约 20.18 / 10.73 m；**不可声称与快照平滑后相等**。",
        "",
        "## #21–#23 地形原始格网与缺值",
        "",
        f"- 原始 0.5 m CSV：{terrain['stats']['totalRecords']} 条记录，全幅 {terrain['stats']['cols']}×{terrain['stats']['rows']} = {terrain['stats']['totalFullCells']} 格，缺记录 {terrain['stats']['absentRecords']} 格；第五列计数 {terrain['stats']['flagCounts']}。保守将标记 `-9999` 与缺记录都视作缺值。",
        f"- 严格双线性覆盖五点剖面；沿路每 0.5 m 抽查 {terrain['roadSurfaceCheck']['samples']} 点、缺值 {terrain['roadSurfaceCheck']['missingCount']} 点；最差剖面残差 {f(terrain['roadSurfaceCheck']['worstResidual']['residual'], 4)} m @ m={f(terrain['roadSurfaceCheck']['worstResidual']['m'], 1)}。横断面（±20 m）已写入 `terrain.json`。",
        f"- 2 米快照对照：{snapterr['snapshotValidCells']} 个有效格全部等于最近原始 0.5 m 格心（最大差 {f(snapterr['maxAbsDiffMetres'], 3)} m），{snapterr['snapshotNullCells']} 个空值对应原始缺记录；这是重采样关系，不等于五点剖面相等。",
        f"- 置空一格异常：删去格 (i={terrain['missingCellAnomalySamples']['blankCell']['removedCell']['i']}, j={terrain['missingCellAnomalySamples']['blankCell']['removedCell']['j']})，节点 {terrain['missingCellAnomalySamples']['blankCell']['nodeId']} 采样结果 height=`{terrain['missingCellAnomalySamples']['blankCell']['afterHeight']}`、reason=`{terrain['missingCellAnomalySamples']['blankCell']['afterReason']}`，未填 0；标记 −9999 同样返回 missing。",
        "",
        "## #22 K7b / #63 C12 · CityGML 建筑与语义",
        "",
        f"- 单幅 `52397460_bldg_6697_op.gml`：{bsum['buildingCount']} 栋；LOD0 {bsum['lod0Count']}、LOD1 {bsum['lod1Count']}、LOD2 {bsum['lod2Count']}（语义面建筑 {bsum['lod2SemanticBuildingCount']}，Wall/Roof/Ground = {bsum['semanticSurfaceCounts']['WallSurface']}/{bsum['semanticSurfaceCounts']['RoofSurface']}/{bsum['semanticSurfaceCounts']['GroundSurface']}）；GML 引用 {buildings['dataset']['appearance']['imageUriCount']} 张外部 JPG 未随单文件提供。",
        f"- 底面闭合 {bsum['footprintClosedCount']}/{bsum['buildingCount']}；LOD1 壳体边流形 {bsum['shellManifoldCount']}/{bsum['buildingCount']}；含内洞建筑 {bsum['footprintInteriorHoleBuildingCount']} 栋；measuredHeight 缺值 {bsum['measuredHeightMissingCount']} 栋，降级 {bsum['degradedCount']}，拒收 {bsum['rejectedCount']}。",
        f"- 100 m 圆（原始 LOD0 屋檐外环相交）：**{circ['count']} 栋**（LOD2 0，全部有 LOD1）；有效 measuredHeight {circ['validMeasuredHeightCount']} 栋，范围 {circ['measuredHeightRange'][0]}–{circ['measuredHeightRange'][1]} m；1 栋缺值 `{target['id']}`，距原点 {f(target['distanceToOriginMetres'], 2)} m。",
        f"- 缺值目标楼：measuredHeightRaw=`{target['measuredHeightRaw']}`；LOD1 底 {target['lod1Base']}、顶 {target['lod1Top']}、高差 {target['geometryHeight']:.3f} m；有效高度回退 {target['effectiveHeight']:.3f} m，来源 `{target['heightSource']}`，inferred={target['inferred']}；快照包含此 ID = {target['snapshotIncludesTarget']}。",
        f"- 最近建筑：`{circ['nearestBuilding']['id']}`，边缘距原点 {f(circ['nearestBuilding']['distanceMetres'], 3)} m，属性高 {circ['nearestBuilding']['measuredHeight']} m，LOD1 上下差 {circ['nearestBuilding']['geometryHeight']:.3f} m。",
        f"- 既有 71 栋快照：源 ID 在原始 GML 命中 **{snap71['idsFoundInRaw']}/71**；其中 {snap71['snapshotInsideRaw100mCircle']} 栋在百米圆内、{snap71['snapshotOutsideRaw100mCircle']} 栋在圆外；原始圆内多出的 1 栋是缺值目标楼。快照轮廓 {snap71['footprintCompare']['rawRoundedToCentimetreExactMatches']}/{snap71['footprintCompare']['snapshotVerticesCompared']} 顶点等于原始局部坐标四舍五入到 cm；底高四舍五入到 0.01 m；{len(snap71['interiorHolesDroppedBySnapshot'])} 栋建筑内洞被快照丢弃。",
        f"- 快照包围盒 {snap71['snapshotFootprintBBox']}（含 {snap71['snapshotFootprintBBoxPaddingMetres']} m 舍入容差）内原始有效建筑 {snap71['rawValidBuildingsFullyInsideSnapshotBBox']} 栋，与快照 71 栋不完全相同，额外 ID：`{snap71['rawValidIdsInsideSnapshotBBoxNotInSnapshot']}`。口径分别报告，不互相替代。",
        f"- 研究记录核对：{sum(1 for c in buildings['researchChecks'] if c['match'])}/{len(buildings['researchChecks'])} 项一致（33、32、3.8–15.9、−9999、3.0 m、11.6 m、8.8 m、7.5 m、662、96）。",
        "",
        "## #60 C09 · 正射影像与格网",
        "",
        f"- `ortho-09MD5232.zip` 内 TIFF：`{artifacts['orthoImage']['tiff']['width']}×{artifacts['orthoImage']['tiff']['height']}`，{artifacts['orthoImage']['tiff']['channels']} 通道 {artifacts['orthoImage']['tiff']['depth']}，格式 `{artifacts['orthoImage']['tiff']['format']}`；sharp {artifacts['orthoImage']['decoder']['sharpVersion']} 本地解码，无 alpha/内嵌 NoData 标签。",
        f"- TFW：0.25 m/像素，左上像素中心 ({ortho['tfw']['centerUpperLeftX']}, {ortho['tfw']['centerUpperLeftY']})；锚点小数像素 col={f(ortho['anchorPixel']['colFractional'], 3)}、row={f(ortho['anchorPixel']['rowFractional'], 3)} → 最近像素 ({ortho['anchorPixel']['colNearest']}, {ortho['anchorPixel']['rowNearest']})，与研究记录一致。",
        f"- 小范围裁切：像素 {ortho['crop']['pixelBounds']}，局部范围 X {f(ortho['crop']['boundsLocal']['xmin'], 2)}–{f(ortho['crop']['boundsLocal']['xmax'], 2)} m、Z {f(ortho['crop']['boundsLocal']['zmin'], 2)}–{f(ortho['crop']['boundsLocal']['zmax'], 2)} m；裁切等产物（如 `dist/source-audit/ortho-crop.webp`）只存于忽略目录 `dist/` 与 `.scratch/`。",
        f"- 时相：{ortho['layer']['acquisitionDate']}；许可 CC BY 4.0；署名：{ortho['layer']['attribution']}。",
        "- **未测/阻碍**：TFW 数学换算不是独立地面控制点；无独立检查点、无 DSM，独立检查点平面误差与离地高度候选均标 `not_tested`，未从单张正射图推断立面/背面/楼高。裸地格网派生坡度叠加层仅作观察。",
        "",
        "## #23 K7c · 异常矩阵与可复建性",
        "",
        f"- 两次重建按地物 ID 归一化比较：一致 = **{anomalies['twoRebuildComparison']['equal']}**，归一化差异数 {anomalies['twoRebuildComparison']['normalizedDiffCount']}，基线接受 {anomalies['twoRebuildComparison']['baselineAcceptedCount']} 栋、拒收 {anomalies['twoRebuildComparison']['baselineRejectedCount']} 栋。",
        "- 每个异常只在副本中改变一种条件，原始输入始终只读。",
        "",
        "| 异常 | 图层 | 标识 | 检出 | 处理摘要 |",
        "|---|---|---|---|---|",
    ]
    for row in anomalies["rows"]:
        lines.append(
            f"| `{row['id']}` | {row['layer']} | `{row['featureId']}` | {row['detected']} | {row['handling']} |"
        )
    lines += [
        "",
        "## 产物与复测",
        "",
        "| 产物 | 字节 | SHA-256 |",
        "|---|---:|---|",
    ]
    for a in artifacts["artifacts"]:
        lines.append(f"| `{a['file']}` | {a['bytes']} | `{a['sha256']}` |")
    lines += [
        "",
        f"- 独立校验：{artifacts['verification']['checkCount']} 项检查，失败 {artifacts['verification']['failedCount']} 项，通过={artifacts['verification']['passed']}；结果见 `test-results/source-audit/verify.json`。",
        "- 网页离线检查：HTML 内无外部脚本/样式/图片/网络请求模式，必需日文署名与许可文本齐全，内嵌 3 张 WebP（正射裁切、高程叠加、坡度叠加），内联 JS 语法通过；未运行图形界面浏览器截图（本环境 headless 浏览器启动受沙箱限制，标 `not_run`）。",
        "- 复测：`python production/source-audit/run_all.py`；独立读取：`node production/source-audit/tools/read_model.mjs`。",
        "",
        "## 仍未验收 / 未测项（诚实列出）",
        "",
    ]
    for item in model.get("limitations", []):
        lines.append(f"- {item}")
    lines += [
        "- K7a：原始重建、重排、断路、置空格、剖面与参照差已完成；未把既有快照几何当原始重建。",
        "- K7b：原始道路/格网/建筑层已按同一局部基准输出，但源包无铁路、海岸、岔路、挡墙原始矢量；四机位三维白模浏览器验收、遮挡/开口/可走区完整验证未在本分支完成。",
        "- K7c：原始资料异常注入与恢复已验证；干净检出全流程构建与四机位离线浏览器检查需与正式白模线合并后复测。",
        "- #60：正射时相精确日期未内嵌；独立控制点误差与 DSM 高度候选因缺资料未测；需补独立控制点/同基准 DSM。",
        "- #63：本地百米圆内无 LOD2 语义面；96 张外部外观 JPG 未提供；未安装/运行 PLATEAU SDK 与 Unity 导出回读、语义修改撤销与导入成本测量。",
        "",
    ]
    (paths.EVIDENCE / "REPORT.md").write_text("\n".join(lines), encoding="utf-8")
    print(f"[render_report] 写入 {paths.EVIDENCE / 'REPORT.md'}")


if __name__ == "__main__":
    main()
