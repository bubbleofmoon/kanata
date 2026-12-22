# KANATA 原始资料核查报告（自动生成）

> 由 `production/source-audit/run_all.py` 从真实原始输入重新生成；所有数值可复查，不把既有快照当原始重建。

## 输入与摘要核验

- receipt 核验时间：`2026-12-22T11:54:20.003429+00:00`；本次核查**未联网**，只读本地缓存。
- 原始文件 SHA-256 与 receipt/清单交叉核对：全部一致。

| 文件 | 字节 | SHA-256 | 许可 / 署名 |
|---|---:|---|---|
| `production/.scratch/raw/osm-way-165632713.json` | 6178 | `89409718b0f6da6f92869fc232070fd7a0f35599ebe8eae474aa3c6ee92a1b6d` | ODbL 1.0；© OpenStreetMap contributors |
| `production/.scratch/raw/52397460_bldg_6697_op.gml` | 8028250 | `109e4299a8ea1b27f99e63582b1a474e1ac811890b0791d622d619d6ed3a8cfd` | PDL 1.0（原则）/ PLATEAU 第 3 条允许商用并与 CC BY 4.0 兼容；模型权利归镰仓市；出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。 |
| `production/.scratch/raw/09MD5232.zip` | 8008990 | `ed514bbb72e625770b5c092829063572209ea94280c5f4304077397d0bc30269` | CC BY 4.0；データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0 |
| `production/.scratch/raw/ortho-09MD5232.zip` | 25092058 | `6101e9b8aaf6d74725821fb3a2449eb8af3b9e63dfaa52efc8f79cbf6719d00c` | CC BY 4.0；データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0 |

坐标约定：JGD2011 / 日本第 IX 带平面直角坐标 EPSG:6677（GRS80，中央经线 139°50′，原点纬度 36°，k0=0.9999），相对道口原点（35.3066013°N、139.5020923°E）；局部 X 东 +、Y 上、Z 南 +，水平单位米；裸地格网垂直基准为东京湾平均海面（Tokyo Peil）。

- EPSG:6677 原点绝对坐标：E -30122.206285、N -76876.365411（与清单记录差 < 1e-4 m）。
- 往返校验：8 个偏移点最大误差 2.093e-09 m；原点及经纬度偏移点最大误差 0.000e+00 m。
- 既有 `production/src/geo.js` 复刻差异：绝对投影 E -1.158 m、N -7.692 m（未修改既有文件，只报告）。

## #21 K7a · 路线与五点高程剖面

- 从原始 OSM way `165632713`（v17，2024-02-25T00:26:57Z）按节点 ID 与 way 连接关系重建：`6282054869 → 6717865188 → 4347526780 → 4347526786 → 3937277730`。道口原点 `3937261506` 在可走终点之外。
- 网格投影长度 **92.537032 m**；GRS80 测地线长度 **92.545252 m**；既有参照 92.545606 m。测地线差 -0.000354 m；网格差 -0.008574 m（k0=0.9999 比例）。
- 重排 `elements` 与节点存储顺序：canonical 结果一致 = **True**；断路副本 status=`broken`、usable=`False`，缺失节点记录同样 `broken`。
- 平面差（原始 EPSG:6677 局部 vs 快照参照）：最大 0.0109 m；高程差（原始 0.5 m 双线性 vs 快照参照）最大 0.0567 m。

| 顺序 | OSM 节点 | 测地里程 m | EPSG 网格里程 m | 原始双线性高程 m | 快照参照高程 m | 原始−快照 m |
|---:|---|---:|---:|---:|---:|---:|
| 1 | `6282054869` | 0.0000 | 0.0000 | 20.2273 | 20.1773 | +0.0500 |
| 2 | `6717865188` | 28.8806 | 28.8780 | 17.4623 | 17.4928 | -0.0305 |
| 3 | `4347526780` | 52.9449 | 52.9402 | 15.0000 | 15.0102 | -0.0102 |
| 4 | `4347526786` | 82.3471 | 82.3398 | 11.8394 | 11.8292 | +0.0102 |
| 5 | `3937277730` | 92.5453 | 92.5370 | 10.7900 | 10.7333 | +0.0567 |

- 起点/终点原始双线性高程：20.227 / 10.790 m；参照约 20.18 / 10.73 m；**不可声称与快照平滑后相等**。

## #21–#23 地形原始格网与缺值

- 原始 0.5 m CSV：1724752 条记录，全幅 2000×1150 = 2300000 格，缺记录 575248 格；第五列计数 {'0': 860822, '1': 841859, '-9999': 22071}。保守将标记 `-9999` 与缺记录都视作缺值。
- 严格双线性覆盖五点剖面；沿路每 0.5 m 抽查 186 点、缺值 0 点；最差剖面残差 -0.1747 m @ m=77.0。横断面（±20 m）已写入 `terrain.json`。
- 2 米快照对照：13467 个有效格全部等于最近原始 0.5 m 格心（最大差 0.000 m），852 个空值对应原始缺记录；这是重采样关系，不等于五点剖面相等。
- 置空一格异常：删去格 (i=1753, j=660)，节点 4347526780 采样结果 height=`None`、reason=`absent-cell`，未填 0；标记 −9999 同样返回 missing。

## #22 K7b / #63 C12 · CityGML 建筑与语义

- 单幅 `52397460_bldg_6697_op.gml`：662 栋；LOD0 662、LOD1 662、LOD2 96（语义面建筑 96，Wall/Roof/Ground = 901/401/96）；GML 引用 96 张外部 JPG 未随单文件提供。
- 底面闭合 662/662；LOD1 壳体边流形 662/662；含内洞建筑 5 栋；measuredHeight 缺值 13 栋，降级 13，拒收 0。
- 100 m 圆（原始 LOD0 屋檐外环相交）：**33 栋**（LOD2 0，全部有 LOD1）；有效 measuredHeight 32 栋，范围 3.8–15.9 m；1 栋缺值 `bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc`，距原点 84.98 m。
- 缺值目标楼：measuredHeightRaw=`-9999`；LOD1 底 16.218、顶 19.218、高差 3.000 m；有效高度回退 3.000 m，来源 `lod1_geometry_top_minus_bottom`，inferred=True；快照包含此 ID = False。
- 最近建筑：`bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499`，边缘距原点 11.644 m，属性高 8.8 m，LOD1 上下差 7.500 m。
- 既有 71 栋快照：源 ID 在原始 GML 命中 **71/71**；其中 32 栋在百米圆内、39 栋在圆外；原始圆内多出的 1 栋是缺值目标楼。快照轮廓 599/599 顶点等于原始局部坐标四舍五入到 cm；底高四舍五入到 0.01 m；3 栋建筑内洞被快照丢弃。
- 快照包围盒 {'xmin': -172.0, 'xmax': 141.9, 'zmin': -188.97, 'zmax': 8.9}（含 0.02 m 舍入容差）内原始有效建筑 73 栋，与快照 71 栋不完全相同，额外 ID：`['bldg_5892f9b4-8729-4e83-b3af-b59a18251f8d', 'bldg_ec827632-796e-493f-8a23-7ecbf60ed417']`。口径分别报告，不互相替代。
- 研究记录核对：10/10 项一致（33、32、3.8–15.9、−9999、3.0 m、11.6 m、8.8 m、7.5 m、662、96）。

## #60 C09 · 正射影像与格网

- `ortho-09MD5232.zip` 内 TIFF：`4000×3000`，3 通道 uchar，格式 `tiff`；sharp 0.35.6 本地解码，无 alpha/内嵌 NoData 标签。
- TFW：0.25 m/像素，左上像素中心 (-30999.875, -76500.125)；锚点小数像素 col=3510.675、row=1504.962 → 最近像素 (3511, 1505)，与研究记录一致。
- 小范围裁切：像素 {'left': 2790, 'top': 664, 'rightExclusive': 3991, 'bottomExclusive': 1945, 'width': 1201, 'height': 1281}，局部范围 X -180.29–119.96 m、Z -210.37–109.88 m；裁切等产物（如 `dist/source-audit/ortho-crop.webp`）只存于忽略目录 `dist/` 与 `.scratch/`。
- 时相：未内嵌精确日期；目录年代为 2021 财年，来源 URL 路径 2021/01；许可 CC BY 4.0；署名：データ提供：（神奈川県環境農政局緑政部森林再生課）／ CC BY 4.0。
- **未测/阻碍**：TFW 数学换算不是独立地面控制点；无独立检查点、无 DSM，独立检查点平面误差与离地高度候选均标 `not_tested`，未从单张正射图推断立面/背面/楼高。裸地格网派生坡度叠加层仅作观察。

## #23 K7c · 异常矩阵与可复建性

- 两次重建按地物 ID 归一化比较：一致 = **True**，归一化差异数 0，基线接受 33 栋、拒收 0 栋。
- 每个异常只在副本中改变一种条件，原始输入始终只读。

| 异常 | 图层 | 标识 | 检出 | 处理摘要 |
|---|---|---|---|---|
| `broken-route-link` | road | `way/165632713` | True | route.status=broken、usable=false；报告断点与缺失节点；不计算/不冒充连通路线长度。 |
| `missing-node-record` | road | `node/4347526780` | True | route.status=broken；明确报 missing-node-record，不以数组下标继续拼接。 |
| `grid-blank-cell` | terrain | `cell(i=1753,j=660)` | True | 采样返回 height=null、status=missing、reason=absent-cell；报告缺值格位置与四角信息；未填 0。 |
| `grid-sentinel-flag` | terrain | `cell(i=1754,j=660)` | True | 采样返回 height=null、reason=sentinel-flag--9999；保守拒用该格，不把其数值当有效高程。 |
| `raw-missing-height--9999` | buildings | `bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc` | True | 保留 measuredHeightStatus=missing_-9999；以 LOD1 顶 19.218 - 底 16.218 = 3.000 米作几何回退，标记 inferred=true / degraded；未标为实测属性。 |
| `bad-building-height` | buildings | `bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499` | True | 标记 invalid-out-of-range；保留原始值 9999；以 LOD1 几何高 7.500 米回退，inferred=true、degraded；交付包中保留但带降级标记。 |
| `missing-lod1-face` | buildings | `bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc` | True | 壳体边流形检查发现开放边，标记 open-lod1-shell；该对象拒收，不进入交付包；相邻合法对象仍保留。 |
| `missing-license-object` | buildings | `bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499` | True | 拒收 missing-license，不进入交付包；合法相邻对象仍带 license/attribution/sourceRecord 可追溯；恢复合法输入后从空输出重建与基线一致。 |
| `unknown-source-object` | buildings | `bldg_aa9db5fa-2164-46f1-95cb-c2a50ee34499` | True | 拒收 unknown-source，不进入交付包；相邻合法对象保留；恢复后从空输出重建与基线一致。 |

## 产物与复测

| 产物 | 字节 | SHA-256 |
|---|---:|---|
| `dist/source-audit/kamakura-source-audit.html` | 711926 | `537c448b7c5899fe682410014db0a5db7ec93ee26d34574187ab7c209d0ab6dc` |
| `dist/source-audit/model.json` | 119802 | `34d6dcde8869a02dc8d12be81764e94f8621c94d74c4563c1c68d96d6f08d19d` |
| `dist/source-audit/ortho-crop.webp` | 205312 | `3f6ce17d189e842ffc06189d3ec175ad142227e8f8178cddfb9599ee182512b5` |
| `dist/source-audit/terrain-elevation.webp` | 91058 | `35c9ffda88d924842fdf9630686d6dd71c4cc489fdc18d0e81ad77a2f7c8d352` |
| `dist/source-audit/terrain-slope.webp` | 98338 | `d42d0f2aba4a2de96c89b7aa04b6489bdbfb62ce7abad81ea3ea02fb45a5d3f4` |
| `dist/source-audit/ortho-crop.json` | 4425 | `c97b8fc1de98b5547b16615aa77e06855c91ee9d5b47c2d1a38592c985c53cd1` |
| `dist/source-audit/manifest.json` | 1154 | `46c86d68c1b8b1090db9e56af226d12500781b323918eb980868e85ee46c1045` |

- 独立校验：64 项检查，失败 0 项，通过=True；结果见 `test-results/source-audit/verify.json`。
- 网页离线检查：HTML 内无外部脚本/样式/图片/网络请求模式，必需日文署名与许可文本齐全，内嵌 3 张 WebP（正射裁切、高程叠加、坡度叠加），内联 JS 语法通过；未运行图形界面浏览器截图（本环境 headless 浏览器启动受沙箱限制，标 `not_run`）。
- 复测：`python production/source-audit/run_all.py`；独立读取：`node production/source-audit/tools/read_model.mjs`。

## 仍未验收 / 未测项（诚实列出）

- 原始四份输入仅含单条 OSM 主路 way、裸地格网、LOD1 建筑单幅与同幅正射；不含铁路、海岸、岔路、挡墙的原始矢量，未用快照几何冒充原始重建。
- 没有独立地面控制点与 DSM；正射只做 TFW 数学配准与目视叠加，未测独立检查点误差，未做离地高度候选。
- 未在浏览器/3D 白模中完成四机位交互与完整可走区验收；本页为离线二维核查视图。
- GML 引用的 96 张外部外观 JPG 未提供；百米圆内无 LOD2 语义/材质。
- 路线节点有 OSM 原始版本；snapshot 参照不是真值，差值已分列。
- K7a：原始重建、重排、断路、置空格、剖面与参照差已完成；未把既有快照几何当原始重建。
- K7b：原始道路/格网/建筑层已按同一局部基准输出，但源包无铁路、海岸、岔路、挡墙原始矢量；四机位三维白模浏览器验收、遮挡/开口/可走区完整验证未在本分支完成。
- K7c：原始资料异常注入与恢复已验证；干净检出全流程构建与四机位离线浏览器检查需与正式白模线合并后复测。
- #60：正射时相精确日期未内嵌；独立控制点误差与 DSM 高度候选因缺资料未测；需补独立控制点/同基准 DSM。
- #63：本地百米圆内无 LOD2 语义面；96 张外部外观 JPG 未提供；未安装/运行 PLATEAU SDK 与 Unity 导出回读、语义修改撤销与导入成本测量。
