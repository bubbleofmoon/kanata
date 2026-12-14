# 镰仓高校前道口的公开三维数据

2026-12-14 核验。以北纬 35.3066013°、东经 139.5020923° 为中心，**周边可取得真实机载激光点云、0.5 米地形格网、0.25 米正射影像和建筑体块。100 米内没有 PLATEAU LOD2 建筑。** 可据此定位道路、轨道、坡面与建筑轮廓。立面、道闸、接触网和杆件细节仍需其他参考。

## 道口定位与地形

输入按 WGS84 经纬度近似对齐 JGD2011，未作历元或地壳位移修正。日本第 IX 带平面直角坐标 EPSG:6677 中，按东、北顺序约为 **−30,122.21、−76,876.37 米**。日本测量惯例 X 指北、Y 指东。下表将 LAS 的前两列按文件实际数值解释为东、北。所有距离都是平面距离，数值的小数位仅为复算保留。

| 资料 | 在指定点附近直接核验的结果 |
|---|---|
| [国土地理院实验矢量地图](https://maps.gsi.go.jp/development/vt.html)，[原始 PBF](https://cyberjapandata.gsi.go.jp/xyz/experimental_bvmap/16/58163/25890.pbf) | 2026-10-01 版。铁路 `ftCode=2801` 与道路 `2701` 线交点约为 35.30659884° N、139.50208887° E，距输入点约 0.41 米。取中心前后各约 10 米，轨道向东约 98.8°，道路向北约 5.8°，以格网北为 0° 顺时针计。吻合度不代表测量精度。 |
| [神奈川县 2021 财年机载激光](https://catalog.opendata.pref.kanagawa.jp/dataset/e078cff42ece2e6f42dd395dd59cf8ae)，[LAS 下载](https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Original/LAS/09/MD/52/09MD5232.zip) | [县发布的索引](https://gic-kanagawa.s3.ap-northeast-1.amazonaws.com/div/2021/Vectortile2025/orglas/14/14540/6472.pbf)命中 `09MD5232`。LAS 1.2，格式 1，无 RGB，文件头创建日 2022-03-10。整幅 4,532,879 点，半径 100 米内 296,834 点，1 米内 27 点，高程中位数 10.302 米。最近点平距 0.27 米，高程 10.315 米。 |
| 同幅 [0.5 米地面格网](https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Grid/CSV/09/MD/52/09MD5232.zip) 与 [正射 TIFF](https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Ortho/TIFF/09/MD/52/09MD5232.zip) | 最近格心为东 −30,122.25、北 −76,876.25 米，高程 **10.30 米**。正射图 4000 × 3000，TFW 指示每像素 0.25 米，在第 3511 列、1505 行命中有效影像。县级[资料说明](https://www.geospatial.jp/ckan/api/3/action/package_show?id=kanagawa-2021-pointcloud)以东京湾平均海面为垂直基准。LAS 未内嵌 CRS，宜按县说明和 TFW 校核。 |
| 国土地理院 [DEM1A](https://cyberjapandata.gsi.go.jp/xyz/dem1a_png/17/116327/51780.png) 与 [DEM5A](https://cyberjapandata.gsi.go.jp/xyz/dem5a_png/15/29081/12945.png) | PNG 左上角起，像素下标从 0 开始，分别为 (41,205)、(202,51)，RGB 同为 (0,4,0)，按[解码规则](https://maps.gsi.go.jp/development/demtile.html)均得 **10.24 米**。[1 米](https://maps.gsi.go.jp/xyz/fgd_dem1a_area_dtil/12/3635/1618.geojson)及 [5 米](https://maps.gsi.go.jp/xyz/fgd_dem5a_area_dtil/12/3635/1618.geojson)覆盖面均指向 2021 财年同一原典 `R03C0468`。两值同源，不能当作独立复测。 |

县格网与 GSI 瓦片差约 6 厘米。GSI 使用[平滑后的标高瓦片](https://maps.gsi.go.jp/development/ichiran.html#dem)，[2025 年还调整了标高成果](https://service.gsi.go.jp/kiban/app/)。精确拼接前应校正高程基准和采样位置，不能把 6 厘米当作固定改正值。地形高程不能直接视作轨顶标高。

## 镰仓市 PLATEAU 2024 财年

[市政府说明](https://www.city.kamakura.kanagawa.jp/plan/plateau.html)列明全市 LOD1、局部 LOD2。[发布目录](https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024)采用标准产品规格 4.1，目录创建于 2025-03-25，更新于 2026-04-07。[CityGML 包](https://assets.cms.plateau.reearth.io/assets/24/fdd285-69b7-4ded-acab-5182de9a966a/14204_kamakura-shi_city_2024_citygml_1_op.zip)约 469 MB，目标网格 `52397460`，GML 为 EPSG:6697，字段顺序是纬度、经度、标高。

- **建筑。** 解析 `udx/bldg/52397460_bldg_6697_op.gml` 并核对西、北和西北邻幅。主幅有 662 栋，其中 96 栋带 LOD2。按 LOD0 屋檐多边形与半径 100 米圆相交统计，33 栋均有 LOD1，LOD2 为 0。32 栋有有效 `measuredHeight`，范围 3.8–15.9 米，另 1 栋是缺值 −9999。最近建筑边缘距输入点约 11.6 米，属性高 8.8 米，LOD1 上下表面高差仅 7.5 米。包内元数据说明体块高度采用航空摄影点云的中位数，斜坡地面和屋顶细节需另行校准。
- **道路与铁路。** `udx/tran/52397460_tran_6697_op.gml` 内的道路面 `tran_3c4f5f67-7d29-4e8d-b289-1717d31c135f` 包含目标点，各顶点 Z 均为 0。包内地形由 5 米格网制成。[附属 GeoJSON](https://assets.cms.plateau.reearth.io/assets/73/cd626e-ca1d-4d26-b926-d1b3acbfb859/14204_kamakura-shi_2024_related.zip) 有江之电线和镰仓高校前站，线最近距输入点约 6.88 米，站点位于西偏北约 145 米。优先用上表 GSI 铁路线和正射影像校准道口。
- **影像。** [市级正射图包](https://assets.cms.plateau.reearth.io/assets/96/01684a-6cf6-47e4-87c1-e4777461939d/14204_kamakura-shi_city_2024_ortho_1_op.zip)约 819 MB。`52397460.tif` 为 EPSG:6668，目标处像素约 0.36 × 0.44 米，(524,434) 有图像。下载包亦支持 HTTP 分段读取。

## 署名与使用

县级数据为 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/deed.ja)，县目录指定署名「データ提供：（神奈川県環境農政局緑政部森林再生課）」。[PLATEAU 第 3 条](https://www.mlit.go.jp/plateau/site-policy/)说明模型权利归地方政府，原则上按 PDL 1.0 使用，允许商用并兼容 CC BY 4.0。[国土地理院条款](https://www.gsi.go.jp/kikakuchousei/kikakuchousei40182.html)及[矢量实验说明](https://github.com/gsi-cyberjapan/gsimaps-vector-experiment)要求标明来源。实际发布时保留各资料链接、许可及加工说明，注明镰仓市、国土地理院和「国土地理院ベクトルタイル提供実験」。如另行复制或使用测量成果，按用途核对日本《测量法》相关手续。
