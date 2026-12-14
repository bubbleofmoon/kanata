# 镰仓高校前 1 号道口周边的街景与三维重建依据

**核查日期为 2026 年 12 月 14 日。** 以道口中心 35.3066013° N、139.5020923° E 为原点，取地面水平距离 120 米以内。以下偏移量按（东、北）列出，单位为米，负数分别表示西、南。方位角从正北顺时针量起。

**北侧日坂没有查到足以连续重建整条坡路的开放照片序列。** 有效的连续拍摄集中在[南侧国道 134 号](https://www.openstreetmap.org/way/379988026)。这组照片可以辅助确定沿海道路和临海立面，坡脚有几组相向视角，坡中和坡顶仍需结合地形、道路及建筑数据建模。以下结论基于公开元数据与选定缩略图、标准清晰度全景的目视核对，未运行三维匹配或测量重投影误差。

## 沿海国道的连续照片

| 来源和拍摄日期 | 圆内数量及帧号 | 图像和方向 | 相邻帧间距中位数（最小至最大） | 最近机位 |
|---|---|---|---|---|
| [Panoramax 普通相机](https://api.panoramax.xyz/api/collections/239acb97-0f00-4221-b9bc-219ca916a8c2/items/3388f838-074c-4558-8f21-9793a2ad0e6d) 2025-07-28 | 42 张，1376–1417 | 4032 × 3024，透视，270°–288° | 5.6 米（2.9–8.1） | 1401，(+1.2, −15.2) |
| [Panoramax 全景](https://api.panoramax.xyz/api/collections/218a8410-709f-4294-ba1b-023094db1131/items/98440a9c-133d-48a1-8adb-99c6aee8cb1f) 2025-07-28 | 11 张，368–378 | 6080 × 3040，360° 等距柱状投影，中心朝向 270°–280° | 17.5 米（4.5–39.3） | 375，(−2.3, −17.7) |
| [KartaView 序列 1307493](https://api.kartaview.org/2.0/photo/329496697) 2018-11-18 | 16 张，1123–1138 | 2592 × 1936，平面视频帧，274.6°–278.7° | 16.4 米（5.2–19.7） | 1133，(−7.2, −13.6) |

两组 Panoramax 照片的拍摄者均为 Irvin Chen，时间相合，均从东向西行驶，无法提供两次相反方向的观察。最密的普通照片可用来尝试匹配国道沿线的固定物体，但[最近一张](https://panoramax.osm.tw/api/pictures/3388f838-074c-4558-8f21-9793a2ad0e6d/thumb.jpg)主要看向前方，右侧道口处于画面边缘。KartaView 也是向西行车，年代相差近七年。

**三张最有用的全景**均已查看标准清晰度原投影。由东向西依次为 [374](https://panoramax.osm.tw/api/pictures/f4ef241e-45dc-4d8c-88f9-1eb9d7fa636d/sd.jpg)（+27.6, −21.2）、[375](https://panoramax.osm.tw/api/pictures/98440a9c-133d-48a1-8adb-99c6aee8cb1f/sd.jpg)（−2.3, −17.7）、[376](https://panoramax.osm.tw/api/pictures/353e61b4-07ec-4528-ae01-288491e8aed1/sd.jpg)（−40.2, −11.2）。转向约 308°、7°、74°可分别朝道口看。374 可见东边白色住宅和石墙，375 可见铁路、坡脚岔道及下海台阶，376 可见西侧棕色公寓和挡墙。相邻机位分别相距 30.1 和 38.5 米，近处行人和车辆遮挡明显。仅 375 接近正对坡道，全景记录的水平精度为 4 米，方位角只宜作初值。

## 北侧日坂与支路

[Wikimedia Commons 附近查询](https://commons.wikimedia.org/w/api.php?action=query&list=geosearch&gscoord=35.3066013%7C139.5020923&gsradius=120&gsnamespace=6&gslimit=500&gsprimary=all&gsprop=type%7Cname%7Cdim&format=json)返回 40 个相机位置记录，合计 32 个不同坐标。用原点正北、东西各 12 米的窄带近似筛选[日坂主路](https://www.openstreetmap.org/way/165632713)，得到 13 个记录，含道口近景和公园照片。最北记录为北偏 65.6 米处的[长焦列车局部图](https://commons.wikimedia.org/?curid=144009868)，往北至圆周约 54 米未查到带坐标的拍摄点。此范围仅描述相机位置，不能据此排除远处拍到这段路的画面。

| 区域 | 已核对的照片 | 对建模的价值和限制 |
|---|---|---|
| 坡脚向北 | Dick Thomas Johnson，2023 年 [仰看主路](https://commons.wikimedia.org/?curid=143805422)、[相邻一秒的画面](https://commons.wikimedia.org/?curid=143805412)、[斜看岔路与挡墙](https://commons.wikimedia.org/?curid=143810760)，CC BY 2.0 | 前两张均为 24 毫米，画面有重叠，可核对路口形状、人行横道与墙体。未附机位坐标，车辆和人群占据近景，无法直接确定摄影基线。 |
| 坡中朝海 | Quercus acuta 的 [2020 年空道口](https://commons.wikimedia.org/wiki/File:Kamakura_koukou_mae_Fumikiri_-_02.jpg)，CC0，(+4.2, +51.1)，4000 × 3000 | 从拍摄点看向道口约 185°。适合校对下坡视线、海平线、轨道和电线的相对高度。另有 [2016 年同作者照片](https://commons.wikimedia.org/?curid=53733957)，CC BY-SA 4.0，记录机位仅相隔约 1.9 米，且跨年。 |
| 坡脚及公园 | 運転太郎，2016 年 [岔路](https://commons.wikimedia.org/?curid=60713478)、[公园名牌](https://commons.wikimedia.org/?curid=60713569)、[公园内景](https://commons.wikimedia.org/?curid=60713499)，CC BY 3.0 | 三张记录位置相隔 4.1 米、6.3 米，拍摄内容已经从道路转到公园，缺少持续的同向重叠。 |
| 坡中与上段 | 同作者 [西侧挡墙](https://commons.wikimedia.org/?curid=60713487)、[同点宽幅拼图](https://commons.wikimedia.org/?curid=60713510)、[上坡支路](https://commons.wikimedia.org/?curid=60713505)、[北侧夹道](https://commons.wikimedia.org/?curid=60713604)，CC BY 3.0 | 前两张坐标时刻相同，不能视作两个机位。最后一张在 (−1.3, +61.8)，可确认道路一侧为高墙，另一侧有岩壁和绿篱。 |
| 东侧住宅支路 | 同作者 [第一处弯道](https://commons.wikimedia.org/?curid=60713523)、[车库与台阶](https://commons.wikimedia.org/?curid=60713520)、[再往东](https://commons.wikimedia.org/?curid=60713579)、[回望海边](https://commons.wikimedia.org/?curid=60713626)，CC BY 3.0 | 前三张 35 毫米等效焦距均为 14 毫米，记录位置为 (+39.1, +31.0)、(+56.5, +31.0)、(+71.2, +44.2)。间距 17.4、19.8 米，前两张有局部共同立面。回望图在 (+44.9, +26.4)，可校对岔路朝海的视线。 |

另查了[日坂](https://commons.wikimedia.org/wiki/Category:Nissaka_%28Kamakura%29)、[道口](https://commons.wikimedia.org/wiki/Category:Kamakurak%C5%8Dk%C5%8Dmae_Crossing_No.1)及其视角、列车子分类，共 43 个文件，与附近查询部分重合。分类中缺坐标的照片没有计入圆内统计。上述 Commons 照片的视线方向依据画面和机位估算，未将摄影点至道口的方位当成相机实测朝向。

## 查询与许可

- [Panoramax 联合目录](https://docs.panoramax.fr/federated-catalog/overview/)的[小范围检索](https://api.panoramax.xyz/api/search?bbox=139.50077,35.30551,139.50342,35.30769&limit=250)返回 54 张，剔除距道口约 124.7 米的一张后为 53 张。两组逐图均标注 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans)。发布改编图片时应注明作者、来源、许可与改动，并遵循相同方式共享条款。
- [KartaView 矩形检索](https://api.kartaview.org/2.0/photo/?nwLat=35.30769&nwLng=139.50077&seLat=35.30551&seLng=139.50342&itemsPerPage=150)返回 16 张，无下一页。按[照片接口说明](https://kartaview.org/doc/photos)使用原始经纬度，非贴路坐标。按[第 4 条许可](https://kartaview.org/terms)照片采用 CC BY-SA 4.0，须标注 Grab 和 KartaView 贡献者。
- [Mapillary 开发者接口](https://www.mapillary.com/developer/api-documentation)未登录查询返回访问令牌错误，无法独立判断北坡覆盖情况。Panoramax 普通组 EXIF 记录 Mapillary 序列 5aVjCsMfAZzT4P03kyLc7i，最近一张对应 [Mapillary 图像 1452582715941593](https://www.mapillary.com/app/?pKey=1452582715941593)。这条来源线索未作为另一组相机轨迹重复计数。
- 相邻帧距离按各序列原始排序，用 WGS84 在道口附近的东西、南北尺度计算平面直线距离。坐标精度、不同年代的实景变化和拼接误差均会影响重建。道路位置参考 [© OpenStreetMap 贡献者](https://www.openstreetmap.org/copyright)。本次仅核对公开元数据和少量预览，没有批量获取原图、上传或发布影像。
