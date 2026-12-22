# 日坂原始资料核查（K7a/b/c #21–23 · 影像 #60 · #63）

本目录从 `production/.scratch/raw/` 的四份真实开放输入重建并回查日坂路线、0.5 米裸地格网、PLATEAU 2024 LOD1 建筑和同幅正射影像；既有 `examples/kamakura/data` 快照只作对照，不冒充原始重建。

本目录只新增源码，不修改任何既有文件；原始输入只读；运行全程不联网。测试输出写入 `test-results/source-audit/` 与 `.scratch/`，小范围产物写入 `dist/source-audit/`，授权出处、重跑说明和证据写入 `docs/evidence/sources/`。

## 目录

| 路径 | 用途 |
|---|---|
| `lib/geo.py` | 严格 EPSG:6677 投影、局部米制、往返变换、GRS80 Vincenty 测地线、多边形/圆相交；保留既有简化公式与 `production/src/geo.js` 复刻仅作差异报告 |
| `lib/osm_route.py` | 按源节点 ID 与 way 连接顺序重建五节点路线；重排、断路、缺节点检测 |
| `lib/terrain_grid.py` | 流式读取 0.5 米格网 CSV（ZIP 内），严格双线性采样，缺记录/超范围/标记 −9999 均返回 missing |
| `lib/citygml.py` | 解析 LOD0 屋檐、LOD1 Solid、measuredHeight、LOD2 语义面；底面闭合、壳体边流形与高度回退策略 |
| `lib/deliverable.py` | 许可/来源/几何有效性筛选，输出可追溯建筑交付包与拒收记录 |
| `lib/paths.py` | 统一只读输入与忽略输出目录 |
| `config/sources.json` | 原始来源、版本、范围、获取方式、许可、署名与加工说明登记 |
| `tools/audit_sources.py` | 主审计：核对摘要、投影往返、路线/格网/建筑重建、异常注入、证据与 `dist/source-audit/model.json` |
| `tools/prepare_ortho.mjs` | 用本地 `examples/sakura/node_modules/sharp` 解码 TIFF，按 `.tfw` 裁小范围 WebP，并把格网叠加层编码为 WebP |
| `tools/build_viewer.mjs` | 生成单文件离线 HTML（内嵌裁切影像、格网/坡度叠加、原始/快照矢量、路线、剖面与署名） |
| `tools/read_model.mjs` | 无图形上下文独立读取 `model.json`，输出单位、范围、视点、图层与源追溯 |
| `tools/verify_outputs.mjs` | 独立 Node 校验：原始 SHA-256、独立重算路线长度、CityGML 计数、TFW 映射、离线 HTML 结构与数据 |
| `tools/render_report.py` | 从证据 JSON 生成 `docs/evidence/sources/REPORT.md` |
| `run_all.py` | 一键复测入口，日志写 `test-results/source-audit/run.log` |
| `tests/test_source_audit.py` | 23 项 Python 单元测试（真实原始输入） |

## 一键复测

在仓库根目录运行（Python 3 仅标准库；Node 使用本地已有 sharp，无需安装依赖）：

```powershell
python production/source-audit/run_all.py
```

分步命令：

```powershell
python -m unittest discover -s production/source-audit/tests -v
python production/source-audit/tools/audit_sources.py
node production/source-audit/tools/prepare_ortho.mjs
node production/source-audit/tools/build_viewer.mjs
node production/source-audit/tools/read_model.mjs
node production/source-audit/tools/verify_outputs.mjs
python production/source-audit/tools/render_report.py
```

## 输出位置

- 产物：`dist/source-audit/kamakura-source-audit.html`（离线打开）、`model.json`、`ortho-crop.webp`、`terrain-elevation.webp`、`terrain-slope.webp`、`ortho-crop.json`、`manifest.json`。
- 测试与日志：`test-results/source-audit/run.log`、`verify.json`、`model-readback.json`。
- 证据：`docs/evidence/sources/data/*.json`、`route-profile.csv` 与 `docs/evidence/sources/REPORT.md`。
- 临时/忽略目录：`.scratch/source-audit/`（TIFF 解压与 RGBA 中间文件；不进入版本库）。

## 关键约定

- 坐标：JGD2011 / 日本第 IX 带平面直角坐标 EPSG:6677（GRS80、k0=0.9999、中央经线 139°50′、原点纬度 36°），相对道口原点 35.3066013°N、139.5020923°E；局部 X 东 +、Y 上、Z 南 +，米；裸地格网垂直基准为东京湾平均海面（Tokyo Peil）。
- 经纬度顺序：快照/GeoJSON 为 `[lon, lat]`；CityGML `posList` 为 `lat lon height`；本库对外记录均显式标注字段。
- 既有 `production/src/geo.js` 只读参考；本审计发现其绝对投影与 EPSG:6677 有约 E −1.158 m / N −7.692 m 偏差，只在证据中报告，未改既有文件。
- 原始与快照分列：不把快照路线（简化局部公式）、2 米格网或 71 栋较大矩形建筑当作原始重建。
- 格网缺值：四角任一缺记录、超范围或标记 −9999 即返回 `null`/`missing`，不重加权、不填 0。
- 建筑缺值：`measuredHeight=-9999` 保留缺失状态；几何回退 3.000 m 明确标 `inferred=true`，不当作实测属性。
- 离线：HTML 无外部脚本/样式/字体/图片/地图请求；正射仅按 TFW 数学配准，不是独立控制点；无 DSM，不估算立面或精确楼高。

## 未测项与边界

- 源包不含铁路、海岸、岔路、挡墙原始矢量，未用快照补齐原始层；四机位三维白模、遮挡/可走区完整验收未在本分支完成。
- 正射精确拍摄日期未内嵌于 TIFF/TFW；独立检查点平面误差与 DSM 高度候选因缺独立控制点/DSM 标未测。
- 百米圆内无 LOD2 语义面；GML 引用的 96 张外部外观 JPG 未提供；未运行 PLATEAU SDK/Unity 导出回读与语义修改撤销测试。
- 本环境 headless Chrome 启动受沙箱限制，未自动截图；已做结构、内联 JS 语法与数据一致性检查，建议在普通浏览器断网打开 HTML 人工查看。
