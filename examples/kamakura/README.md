# 彼方 · 镰仓日坂

[离线街景 HTML](../baselines/Kanata-Kamakura.html)　·　[同机位实测图](evidence/middle.webp)　·　[显卡机交接](../../docs/pilot/handoff.md)

![夏日，从日坂望向江之电道口](evidence/enoden.webp)

这是一个独立的 Three.js 样片。打开后直接站在距坡顶 58 米的位置，朝向 175°。树荫外是道口、海岸公路与相模湾。想看完整下坡过程，点左下角的地球图标，再选「进入三维街景」。

## 去哪里看

| 视点 | 建议操作 |
|---|---|
| [坡顶](evidence/hill.webp) | 按 1，沿坡往下走，看东侧支路与高低挡墙。 |
| [朝海](evidence/middle.webp) | 原地按 J 看[春樱](evidence/middle-spring.webp)，按 B 对照[白模](evidence/white.webp)。 |
| [回望](evidence/reverse.webp) | 原地转身，找红色售货机和自行车。按 R 回到朝海方向。 |
| [道口](evidence/crossing.webp) | 按 T 听预警、看落杆。车从面向大海时的右手方向驶来，按空格可以暂停细看[车窗](evidence/train.webp)。 |
| [街区俯瞰](evidence/aerial.webp) | 从地球飞入，或在导览里看街区。点击[小地图](evidence/map.webp)，沿路线拖动切换里程。 |

![春日的电车](evidence/sakura.webp)

### 操控

- W / S 前后走，Shift 快走。A / D、方向键或拖动转头，滚轮调焦。手机可按住屏幕上的箭头，同时用另一根手指环视。
- G 开启或结束导览，移动或拖动可接管。1–5 是五个路线节点，底部滑杆可以停在其间的任意位置。漫游止于道口北侧，不能转入支路或轨道。
- J 换季，B 切换白模。双击或按 H 隐藏、恢复操作界面。M 开关环境音，初始静音。问号菜单可切换画质。Esc 返回地球。
- 对比页左右拖动分界线，或用方向键微调。四个视点都用 1440×900 视口、56° 垂直视场角、1.64 米眼高和相同朝向。两版独立运行，车和海浪的时刻不相同。

## 地形与布局保留了什么

三份地理数据与地球底图来自原样片[固定提交 b384281](https://github.com/bubbleofmoon/kanata/tree/b3842817a86fe96ac9e5d293edfab26955c8b3c5)，构建时逐一核对 SHA-256。道路、地形与建筑保留独立文件。道口锚点为 35.3066013°N、139.5020923°E，局部 X 向东、Y 向上、Z 向南。沿用原型从经纬度到局部米制坐标的近似投影。

| 层 | 数据和检查 | 表现上的取舍 |
|---|---|---|
| [道路](data/kamakura.json) | OpenStreetMap 道路 165632713，五个控制点，水平总长 92.545606 米。保留坡顶 670830281、斜岔路 436897489、下段 1340191882 与道口旁步道 390569674。 | 人沿原路线移动。路宽、边线、沟盖、路牌和杆件按场景布置。 |
| [地形](data/terrain.json) | 神奈川县 2021 年度 09MD5232 地面格网。旧版已从 0.5 米采样为 2 米，数值以分米保存。坡顶地面约 20.18 米，道口前约 10.73 米。 | 路面按旧版控制点线性平滑，渲染层抬高 1 厘米避免重叠闪烁。路缘、铁路路床、挡墙和岸边有局部接合。缺值与采样范围外的远景为近似补面。 |
| [建筑](data/plateau.json) | 镰仓市 PLATEAU 2024 LOD1，载入 71 个既有建筑 ID，沿原轮廓和层高数据建体块。 | 门窗、屋面细节、阳台与庭院为艺术演绎。原快照已经筛除无效楼高。 |
| 铁路和海岸 | 铁路线 1080901865、国道 379988026、海岸线 130990598 采用原数据中的折线。两节车厢分别按前后轮组在轨道上的位置取向。 | 轨道标高、道口设施与列车外形经过简化。列车循环为演示时序。海面、帆船、岛屿与远山为艺术演绎。 |

[直接对照旧版路线代码](evidence/old-route.json)时等距检查 2,001 个位置，水平坐标相同，高程差仅有浮点舍入。另用[几何检查](evidence/geography.json)核对 404 次分段插值、187 次垂直射线、岔路、建筑数量和车体范围。上述结果衡量新旧实现的一致性，不能当作实地测绘精度。

[道口参考照片](https://commons.wikimedia.org/wiki/File:Kamakura_koukou_mae_Fumikiri_-_02.jpg)用于观察路口构图，未打包为街景。绣球、樱花、树形和生活物件按参考风格设计。春夏切换保留相机与地形，花期仅作美术表达。凸面镜采用按季节绘制的静态反射，树影烘焙后保持固定，车辆使用简化的接地阴影。街区不可用于导航。

## 复现与验证

拉取后可直接双击 `examples/baselines/Kanata-Kamakura.html`。如需从源码复现，在本目录运行以下两条命令，结果位于 `dist/Kanata-Kamakura.html`。固定参照与重新构建的输出分开保存。

```powershell
npm ci
npm run build
```

下面是独立的可选检查。先阅读对应的依赖说明，按需执行。旧版对比和视频导出会写入本地文件。

```powershell
npm test
npm run baseline
npm run stills
npm run perf -- 30
npm run perf -- 30 low
npm run preview
npm run film
```

- 需要 Node.js、npm，浏览器检查和视频导出使用本机 Chrome。测试环境是 Windows 与 Node 26。构建复用[樱花车站](../sakura/src/)的几何批处理、绘图和音频等源码。无需启动本地服务器。没有改写旧版 HTML。
- `npm run baseline` 需要本地 Git 中的 b384281 历史对象。`npm run stills` 仅用于与更早的版本对比，需要先将[早期 HTML](https://raw.githubusercontent.com/bubbleofmoon/kanata/3cc1b7baab6c3187355528610e0cc270c67345c4/index.html)另存到仓库根目录 `Kanata-Demo.html`。该命令会重拍截图并生成 `dist/Kanata-Compare.html`，与重新构建的街景放在同一目录即可跳转。
- `npm run film` 将导览逐帧输出到 `dist/Kanata-Kamakura-tour.mp4`。导出帧率与实际网页性能分开记录。
- 直接在新版 HTML 文件名后加 `?earth` 从地球开始，加 `?tour` 自动播放。用 `?m=58&t=13.2&spring&still&clean` 复现无界面的春日定格。可用 `white` 查看白模，`low` 选择流畅模式。
- [断网交互检查](evidence/verified.json)覆盖移动、双指触控模拟、地图选点、切换画风、导览接管、地球飞入取消和重入。没有真机测试手机。在 Chrome 无头模式、Intel UHD 770、1440×900 视口下，预热 2.8 秒后各走动和转头 30 秒。结果来自浏览器动画回调。

| 画质 | 绘制分辨率 | 平均 FPS | P95 帧间隔 |
|---|---:|---:|---:|
| [高清](evidence/perf-high.json) | 1440×900 | 30.2 | 34.9 ms |
| [流畅](evidence/perf-low.json) | 1271×794 | 30.0 | 37.4 ms |

代码与开放数据分别遵循[项目许可](../../LICENSE)和[署名说明](../../NOTICE)。道路与轨道 © OpenStreetMap contributors，ODbL 1.0。出典：鎌倉市「3D都市モデル（Project PLATEAU）鎌倉市（2024年度）」を加工して作成。データ提供：（神奈川県環境農政局緑政部森林再生課）。Earth texture derived from Natural Earth I. Three.js 使用 MIT 许可，随 HTML 提供。
