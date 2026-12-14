# 首项工单的数据核对表

[实验提交的独立数据](https://github.com/bubbleofmoon/kanata/tree/b3842817a86fe96ac9e5d293edfab26955c8b3c5/data)适合对照几何和画面。原型裁掉了部分源信息，不能拿裁剪结果证明原始数据质量。以下为 2026-12-14 调研结果，供 [#7](https://github.com/bubbleofmoon/kanata/issues/7) 复核。

## 文件级校验

下表使用 SHA-256。前三行按 Git 中的 LF 文件字节计算。Windows 检出如有换行转换，可直接读取 Git 对象做比较。后两行按实际下载的解压文件或 ZIP 原始字节计算。

| 对象 | SHA-256 |
|---|---|
| kamakura.json | `6a2a5f1d406dcd4a27b259d6d8c0a95a539c1b1dbecfb334ebba8f5b8165a193` |
| plateau.json | `91bbe32faf5d790055e77e79f57ad74341798d1da8624302a09c3c09a36424b0` |
| terrain.json | `69ec5886f061d29e0d555863c87142eef28c6fb4cacc34ec94fd90589a9970a3` |
| [CityGML 压缩包](https://assets.cms.plateau.reearth.io/assets/24/fdd285-69b7-4ded-acab-5182de9a966a/14204_kamakura-shi_city_2024_citygml_1_op.zip)内 udx/bldg/52397460_bldg_6697_op.gml | `109e4299a8ea1b27f99e63582b1a474e1ac811890b0791d622d619d6ed3a8cfd` |
| [神奈川县地面格网 09MD5232.zip](https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Grid/CSV/09/MD/52/09MD5232.zip) | `ed514bbb72e625770b5c092829063572209ea94280c5f4304077397d0bc30269` |

## 三个容易误用的数据点

1. **沿路顺序**。[道路 165632713](https://www.openstreetmap.org/way/165632713) 的实验快照时间为 2026-12-12T21:21:21Z。从坡顶往南的五个节点依次为 6282054869、6717865188、4347526780、4347526786、3937277730。[3937261506](https://www.openstreetmap.org/node/3937261506) 是道口原点，位于可走终点之外。更新时按 ID 重查节点和连通性，不能假定数组下标不变。实验视点的五个方向只是候选值，运行时回正固定朝向约 175°。道路信息 © OpenStreetMap contributors，[ODbL 1.0](https://www.openstreetmap.org/copyright)。
2. **楼高缺值**。原始建筑 `bldg_ea7d50d5-b497-4e98-8293-910d56b90cfc` 距原点约 85 米，属性高度 −9999，LOD1 几何上下差 3 米。样片跳过此项。正式导入要保留拒收或回退依据，不能把 3 米直接标成有效实测属性。建筑来源为镰仓市 PLATEAU 2024，以上为加工分析。
3. **高程与朝向**。格网的空值不是海拔零。样片在街道之外使用了简化补面。官方道路样本的 Z 为 0，也不能作为坡面高度。轨道、海岸用了手动近似方向，正式场景应将轨道、道口、电车和附属物绑定同一条实测基准线，并把人工修正单独记录。详见[数据研究](kamakura-geodata.md)和[署名说明](../../NOTICE)。

原始素材的公共链接可能更新。如摘要不符，记录下载日期和差异，再决定是否升级整组基线。
