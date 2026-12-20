# 怎样把不同来源的地图做成能换画风的三维街区

2026-12-20 调研。返回[制作工具候选索引](README.md)。下文区分已核实的资料、样片观察和工程建议。尚未试建第二个真实街区，也没有测过整城的构建时间或设备预算。

**建议先验证两件独立的事。** 制作者用获准加工的数据生成可检查的米制白模。美术在已有街区上套用画风，按当地地物和季节选择装饰。这样换画风不用重新找地图，换街区也不用重写着色器。能自动做多少，取决于输入保留了哪些信息。

**已确认的边界。** [制作阶段转换地图](../adr/0004-map-and-style.md)，输入包括真实地图和作者绘制的虚构地图。保留可编辑的基础模型，支持导出和网页游玩，风格模板可独立应用。玩家不必在落地时等待现场建模。制作耗时和游玩时的加载、帧率要分开测。沿用[连续三维几何](../adr/0002-live-geometry.md)和[独立数据层](../adr/0003-data-boundaries.md)的约定。[原规格](../spec.md)仍描述日坂首版，本文讨论后续能力。

## 哪种输入值得先接

建议先做矢量道路、地形和现成建筑的组合，再用作者提供的虚构平面图验证复用。只剩像素的地图和多视角重建另行试验。表中第二列是资料能提供的证据，第三列是据此做出的工程判断。

| 输入 | 可核实的信息 | 候选做法与代价 |
|---|---|---|
| 优先用真实矢量道路和建筑 | [OSM 要素](https://wiki.openstreetmap.org/wiki/Elements)保留节点、有序路径、关系和标签。[建筑标签](https://wiki.openstreetmap.org/wiki/Simple_3D_Buildings)区分总高、架空高度、层数和屋顶。[GeoJSON](https://www.rfc-editor.org/rfc/rfc7946.html)能表达点、线、面与属性，未规定业务字段。 | 沿中心线铺路，处理交叉、桥隧和开口，按建筑轮廓挤出。路宽、层高缺失时保留未知或标成估算。用 [OSM2World](https://github.com/tordanik/OSM2World) 对照一个路口的自动生成结果，另查漫游路线、地物 ID 和许可是否保留。 |
| 有官方三维时优先复用 | [CityGML](https://www.ogc.org/standards/citygml/)关联地物、几何和语义。[镰仓市 PLATEAU](https://www.city.kamakura.kanagawa.jp/plan/plateau.html)全市有 LOD1，部分地区有含屋顶和墙面细节的 LOD2。[道口百米审计](kamakura-geodata.md)的 33 栋只查到 LOD1。 | 同一栋只选一份主几何，保留源 ID，避免叠加 OSM 体块。先对齐底高、坡道和地形。缺立面的地方用可替换的门窗规则。市级覆盖表不能代替选区检查。 |
| 虚构平面图的对象层 | [Tiled 对象层](https://doc.mapeditor.org/en/stable/manual/objects/)与[导出格式](https://doc.mapeditor.org/en/stable/reference/json-map-format/)能保存折线、多边形和属性。 | 由作者指定原点、方向、米与像素的比例、道路和建筑图层及高度规则。沿用相同的白模输出。没有地理锚点就保留为虚构场景，不虚构经纬度。 |
| 只有地图截图或绘制好的平面图 | [栅格图像与地理配准](https://gdal.org/en/stable/user/raster_data_model.html)描述像素如何对应空间位置，与矢量图里的对象关系不同。 | 获准加工后，先标比例和控制点，提取候选线面，再核对道路是否相连、文字遮挡和院落空洞。没比例只能做相对布局，没高度只能估算。反复修线时优先找原始矢量图层。 |
| 卫星或航拍正射图加高程 | [正射图](https://www.usgs.gov/faqs/what-a-digital-orthophoto-quadrangle-doq-or-orthoimage)可量平面位置。[数字高程模型（DEM）](https://www.usgs.gov/ngp-standards-and-specifications/lidar-base-specification-glossary)是泛称，需区分裸地格网与含树冠、屋顶的数字表面模型（DSM）。 | 用裸地格网做坡面。同期同基准对齐后，DSM 减裸地高程只给出离地高度候选，还需排查树冠。单张正射图缺背面、檐下和立面。粗格网留给远景。 |
| 有授权的立体卫星影像 | [NASA Ames Stereo Pipeline](https://stereopipeline.readthedocs.io/en/stable/introduction.html)支持从立体影像恢复地形，可使用[卫星相机模型 RPC](https://stereopipeline.readthedocs.io/en/stable/examples/rpc.html)。 | 要有不同视角、重叠区域和相机参数，才能做立体匹配和三角测量。先查配准误差、无纹理区和高楼遮挡。已有更细的当地激光格网时，先比较它能解决多少问题。 |
| 可再用的现成网格、glTF 或 3D Tiles | [glTF 2.0](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)以米为长度单位。[3D Tiles 规范源码](https://raw.githubusercontent.com/CesiumGS/3d-tiles/main/specification/README.adoc)允许 glTF 内容及可选地物元数据。 | 先查坐标变换、地物 ID 和材质分组。有分组可逐类换材质。整片烘焙纹理网格可先作远景，拆出屋顶、道路和碰撞面需额外工作。格式本身不授予加工权。 |
| 街景、全景与自采照片 | [OpenSfM](https://opensfm.org/docs/geometry.html)支持球面全景。[COLMAP](https://colmap.github.io/tutorial.html)要求移动机位并保持重叠，可从照片估算相机姿态、稠密点云和网格。 | 同点全景切成多张仍缺平移视差，只作获准的构图参考。多机位先试一段立面，剔除动态遮挡，留出未参与重建的照片核对。点云和网格还要配准、补洞与分类，适合局部补强。 |

**日坂的依据。** [既有地理审计](kamakura-geodata.md)在道口核对了 0.5 米地面格网和每像素 0.25 米的正射图。[影像审计](imagery-audit.md)在 120 米范围内找到的 11 张 Panoramax 全景集中在沿海国道，北坡缺少经验证的连续覆盖。这里优先用矢量、地形和官方建筑。换地点后重新检查覆盖，不能把这条结论推广到所有城市。

## 从白模到大地图

**两部分怎样交接。** 按[现有计划](../plan.md)，建议转换端交付可独立读取的道路、地形、建筑、漫游路线、视点及来源清单。每个地物保留稳定 ID、米制几何、地物类别、材质部位和缺失项。美术端按 ID 和类别绑定材质及装饰，把预设版本、随机种子、人工修正和采用理由另存。这样可以单独核对白模、追查一棵树为何出现，也能在换数据后找出失去对应地物的修正。

**先让不同来源对得上。** [RFC 7946 第 4 节](https://www.rfc-editor.org/rfc/rfc7946.html#section-4)规定 GeoJSON 用经度、纬度，可选第三项是相对 WGS84 椭球的米制高度。日坂的 [CityGML 样本](kamakura-geodata.md)按纬度、经度、标高排列，县地形以东京湾平均海面为基准。建议逐层保存坐标系、轴序、单位、垂直基准、采集时间和变换。按 [PROJ 的轴序说明](https://proj.org/en/stable/faq.html)校核，统一高程后在[局部坐标](https://proj.org/en/stable/operations/conversions/topocentric.html)里用 X 向东、Y 向上、Z 向南。保留局部原点对应的绝对高程。

**再判断哪些结果可靠。** 每个字段分别标出来源记录、计算结果、规则估算、人工演绎或未知，附源 ID 与版本。例如[原始楼高为 −9999 的建筑](input-checks.md)虽有 3 米体块高差，属性仍缺失。照片模型可按[已知相机中心](https://colmap.github.io/faq.html#geo-registration)恢复尺度和方向。建议另留分散的路口、墙角和高程点做独立检查，报告水平、垂直偏差和无数据范围。坐标往返通过只能说明转换一致。缺可靠尺度时仅预览，缺路段连通时不把断口自动接成漫游路线。

**把同一条路旋转 90° 会怎样？** 我们在内存中直接调用[日坂的单轴插值函数](../../examples/kamakura/src/geo.js#L41-L57)，输入原有的 10 点主路线和旋转后的副本。沿[漫游路线](../../examples/kamakura/src/geo.js#L26-L39)等距采样 2,001 点，将每个点和道路同时从 `(x,z)` 转为 `(−z,x)`，再用旋转后的 Z 反查 X。原朝向没有一处相差超过 1 米，旋转后有 624 处超过 1 米。部分路段在同一个 Z 上有两个 X，按轴排序会打乱经过路口的先后关系。

这个测试只衡量街心查询，未改动样片，也不表示原有的漫游路线偏离了地图。建议把这一例保留为换图测试。生成路沿、放树、沿路采样时先确定道路段和里程，再根据该段方向计算左右偏移。旋转后的结果应能逆变换回原处。

**最后扩大范围。** [样片坐标源码](../../examples/kamakura/src/geo.js#L16)写入了当地投影近似，还按固定道路 ID 和单轴插值求街心。换到有回头弯或立交的路段，建议改按道路拓扑、分层和沿线里程定位。先以两块相邻区域测试，再按实际包体、加载时间、显存和帧间隔选择块大小。

- **制作时**保留跨块地物 ID，先在带缓冲区的范围内生成再裁边。道路共用边界断点，地形共用边缘采样，跨块建筑和树各有唯一归属。路线、碰撞和视点独立于渲染精度。此为落实[独立数据层](../adr/0003-data-boundaries.md)的建议。
- **浏览时**可先用分块 GLB 和索引。需多层级流送时评估 [3D Tiles 1.1](https://www.ogc.org/standards/3DTiles/)，按[包围体、米制几何误差和屏幕像素误差](https://raw.githubusercontent.com/CesiumGS/3d-tiles/main/specification/README.adoc)选取远近网格。建议近块就绪再替换远块，沿路预取获准缓存的资源。来回过界时查裂缝、重复物件、突然掉高和丢失装饰。这里的细节层次控制显示成本，与 PLATEAU 的原始建模精细程度分开。

## 现有建筑能否独立导出

2026-12-20 做了两次内存回读。用[日坂建筑生成函数](../../examples/kamakura/src/houses.js#L116)和[样片的几何合批代码](../../examples/sakura/src/mesh.js#L82-L157)处理同一批 71 栋建筑，按墙体和玻璃分批。使用项目已安装的 Three.js r180，在 Node 中用 [GLTFExporter](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/exporters/GLTFExporter.js#L1571-L1576) 输出二进制，再用 [GLTFLoader](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/loaders/GLTFLoader.js) 读回。没有写入项目资产。

| 探针 | 回读结果 | 解释 |
|---|---|---|
| 两个空的 ShaderMaterial 模拟样片的材质类型，保留 `pigment` 与 `ink` 属性 | 93 个网格，0 个标准材质，24,736,428 字节。导出器报告不支持此类型。 | 自定义颜色成了 `_PIGMENT`，通用查看器缺少如何着色的约定。 |
| 墙体用标准顶点色材质，玻璃用标准半透明材质。把 `pigment` 映射到 `color`，去掉两项私有属性 | 93 个网格，2 个标准材质，20,537,636 字节。出现 `COLOR_0`，没有导出警告。 | 两次回读的场景包围盒都与各自导出前完全一致。一个建筑可有多个材质批次，网格数不同于楼栋数。 |

该探针只测了建筑几何和材质类型，未包含整张地图、贴图烘焙、角色、碰撞或网页特效。尺寸一致也不代表逐栋可编辑或画面等效。建议保留可编辑的源地物和参数，把交换用 GLB 与网页风格效果分开验收。20 MB 量级的局部建筑样本也提示，大范围制作值得比较分块、远景简化和实例复用。

## 画风可以固定，樱花按地点和时令选择

**样片已有的能力。** 镰仓在[初始化](../../examples/kamakura/src/app.js#L37)时建街区、烘焙阴影。[着色器](../../examples/kamakura/src/paint.js#L189)用同一套枝形和阴影切换春夏，另有白模开关。[种植位置](../../examples/kamakura/src/leaves.js#L231)仍依赖日坂坐标。[虚构的桜沢駅](../../examples/sakura/README.md)有独立设计的车站和花店。两份样片说明有可复用的绘制方法，尚未演示任意地图直接套模板。

**对当前快照的复算。** [建筑数据](../../examples/kamakura/data/plateau.json)的 71 栋仅有 ID、底面、底高和高度。按[立面规则](../../examples/kamakura/src/houses.js#L122)计算底面绝对面积，大于 304 平方米的 9 栋进入学校样式分支。这不能证明其用途。[道路数据](../../examples/kamakura/data/kamakura.json)的要素按类型统计为 51 条道路、4 条轨道、1 条海岸线，没有逐树树种。这个范围大于上述百米圆。

**建议对外提供一键预设，内部把三个选择分开。**

| 选择 | 依据信息与示例 | 没有证据时 |
|---|---|---|
| 画风 | 固定笔触、色阶、调色与雾。可参考 [glTF 材质变体](https://raw.githubusercontent.com/KhronosGroup/glTF/main/extensions/2.0/Khronos/KHR_materials_variants/README.md)，在同一几何上换材质。 | 使用默认材质，可随时回白模检查遮挡。 |
| 地域与场景 | 根据海岸、坡度、轨道、用地和建筑用途挑选素材。日坂可突出海面、挡墙和道口。内陆商街可侧重橱窗和遮阳棚。由作者给虚构地图指定场景。 | 局部证据优先。未知建筑用普通立面。没有海岸、铁路或商用证据就不自动补海、道口或店招。 |
| 生态与季节 | [逐树标签](https://wiki.openstreetmap.org/wiki/Tag:natural%3Dtree)可记录种、属和叶型。[ESA WorldCover](https://esa-worldcover.org/en) 的 10 米[地表分类](https://esa-worldcover.s3.eu-central-1.amazonaws.com/v200/2021/docs/WorldCover_PUM_V2.0.pdf)只适合作区域参考。先按植被证据选树形，再按当地花期与目标季节控制开花和落瓣。 | 仅有树木覆盖就用无花树冠。植被也未知就保留空白，允许明确标记的人工演绎。换成春天不触发全城樱花。 |

镰仓市记录了[森林公园山樱在三月下旬至四月上旬开花](https://www.city.kamakura.kanagawa.jp/kids/jh/yamazakura.html)和[明月院六月的绣球](https://www.city.kamakura.kanagawa.jp/kankou/2021onsei03.html)。两者可供美术选季节，都不能证明日坂某一株是什么。当前[种植函数](../../examples/kamakura/src/leaves.js#L197-L267)用同一份种子生成 32 棵树、162 株带花绣球，换季时绣球没有退出花期。建议还原模式保留未知树种，自由演绎模式可指定春樱。两种模式均可使用同一套三渲二画风。

**切换代价。** 只改颜色、光照参数时复用原网格。替换树形、立面构件或粒子时，建议只重建受影响的装饰及阴影，按稳定的地物 ID 固定位置和随机种子，保留人工校正。预先打包多套装饰能缩短切换等待，会增加下载量和内存。两种情况都保持道路、建筑主体、地形、碰撞、路线和相机一致，沿用[同机位检查](../plan.md)。

## 哪些内容可以随街区发布

建议导入前逐层记录获取、缓存、加工、再分发和商用条件。发布时列出作者、版本、来源、许可、加工说明和适用范围，分别保留[项目代码许可](../../LICENSE)与[第三方署名](../../NOTICE)。下表只覆盖列明的产品和用途。

| 来源 | 发布前要区分的条件 |
|---|---|
| [OpenStreetMap 数据](https://www.openstreetmap.org/copyright) | 公开展示产出须标明数据来源和许可。若公开使用了衍生数据库或由它生成的作品，还要按 [ODbL 第 4.3–4.6 条](https://opendatacommons.org/licenses/odbl/1-0/)处理衍生数据库的同许可共享和机器可读副本或差异。区分成图、衍生数据库和独立图层。[官方标准栅格瓦片](https://operations.osmfoundation.org/policies/tiles/)另有服务规则，禁止批量预取和离线包。 |
| [PLATEAU 开放模型](https://www.mlit.go.jp/plateau/site-policy/) | 模型权利归相应地方政府，未另标时适用 PDL 1.0，兼容 CC BY 4.0。保留出处与加工声明，逐包查例外。若使用 [WorldCover](https://esa-worldcover.org/en/data-access)，另按其 CC BY 4.0 和指定来源记录署名。 |
| 公开街景或自采照片 | [道口已查的 Panoramax 照片](imagery-audit.md)逐图标为 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/deed.zh-hans)。分发改编图片要署名、附许可与改动并按相同方式共享。对重建网格、纹理分别核对权利和适用条件，不能从单张照片推出整个服务的授权。 |
| Google 地图、街景、实景三维瓦片 | [Map Tiles API 规则](https://developers.google.com/maps/documentation/tile/policies)限定地图可视化，限制缓存，禁止提取地物或重建模型。[平台条款](https://cloud.google.com/maps-platform/terms)和[街景规则](https://www.google.com/permissions/geoguidelines/)另有限制。按当前公开条款排除这类建模输入。允许在服务内展示不代表允许离线加工和分发。 |

## 如何对比程序生成与 Astra 手调效果

建议把现有[镰仓手调版](../../examples/kamakura/README.md)作为画面参照。保存相同输入、规则版本、随机种子和初次生成结果。另存美术校正后的结果，分别计时。用统一的检查表盲看两版，记录缺失、穿插与手修量。

1. **同一张图换美术。** 在[日坂 58 米视点](../../examples/kamakura/README.md)固定镜头和时刻，先对照白模与夏日画风，再单独开关春樱，核对建筑轮廓、道口遮挡、路线高度和切换耗时。若只换画风就长出新树，说明画风仍和布景绑在一起。
2. **同一画风换地图。** 选一块获准使用的内陆街区或作者绘制的虚构平面图，去掉海岸、轨道和树种字段。核对缺失报告、人工修正时间及重建后校正是否保留。不能凭日坂模板自动生成海、道口、学校和樱花。
3. **同一路线跨块。** 固定设备、画质和视点，比较整包与相邻分块的初次可走时间、传输量、峰值内存、帧间隔和接缝。只有比较过这组成本，才适合决定离线整包、按需加载或两者并存。

**识别伪复用。** 桜沢駅的[道路、店铺与树位](../../examples/sakura/src/world.js)来自手写代码。直接重跑它不能验证新地图导入。第二张图应独立提供平面线面，改变朝向、挪动路口或删掉建筑后重建。观察窗户是否仍朝向街道、入口是否可走、旧物件是否消失。有地物 ID 的人工覆盖可以单列，自动生成规则里不应按样片名偷换整段布景。
