# 彼方 · 制作工具候选索引

2026-12-20 核对。按眼下要解决的问题选一行，再进相应笔记查版本、来源、授权与验证范围。这里只收录候选，未安装第三方技能、导入 Unity 包或购买资产。

2026-12-22 已将后续方向单列为 [18 张待评估工单](../tickets/README.md#candidates)。优先看[已有授权角色的动作](../tickets/candidates/C02.md)、[原创角色建模](../tickets/candidates/C01.md)、[正射影像与高程](../tickets/candidates/C09.md)、[街景覆盖](../tickets/candidates/C11.md)。首轮结果包含自制输入与覆盖不足的停止记录，详见[试制核对表](../evidence/README.md)。首轮双地图转换与套用风格已列在[执行工单](../tickets/README.md#maps)。

**当前分工**　[桜沢駅](../../examples/sakura/README.md)承载首次取物、选择和交付试验。[日坂](../../examples/kamakura/README.md)用来检查换地图后能否保留地形和街道。两者共用美术方法，地点、人物和任务各自指定。[决策记录](../adr/0004-map-and-style.md)解释为什么把地图转换和风格化分开。

## 先知道哪些部分已验证

- **独立人物风格。** [开源着色器调研](character-shaders.md)对照了 Three.js、Unity 与 Blender 路线。[角色着色室](../../examples/character-style/README.md)已复用 ToonLab 脸影与 pixiv MToon，风格参数和各模型的部位映射分开导入导出。

- **角色与展示工具。** [复用清单与三个 GLB 的结构检查](showcase-reuse.md)记录 Orbit 的实际动作回读、DeepFish 可分发的片段范围、VRoid 与 VRMA 试验路径，以及 B 站工作室的格式与尺度限制。尚未接入街区。
- **地图。** 把日坂主路旋转 90° 后，沿单一坐标轴求街心的算法有 624 / 2,001 个样点偏差超过一米。下次换地图先做[旋转对照](map-to-scene.md#从白模到大地图)。
- **建筑。** [Unity 源码对照](unity-generators.md#房屋生成器能直接覆盖日坂多少)显示日坂有 75 条短边会被候选生成器跳过。保留建筑外壳，按需加立面。尚未运行 Unity。
- **动画。** [14 段 VRMA](game-candidates.md#动作从哪里来怎样在-threejs-上播放)在项目现有 Three.js 上完成文件、轨道和源骨架检查。还没有青龙成品角色的换骨架实测。
- **玩法。** [花店与两个交付地点](game-candidates.md#先做一趟送花任务)都能按样片碰撞规则走到。[送花委托已拆为四张子任务](../tickets/README.md#flowers)，尚未实施。

## 从需求找候选

| 现在要做什么 | 先看谁 | 拿到什么才算有用 |
|---|---|---|
| 把实地路网、坡度和建筑连成一片 | [OSM、地形格网、PLATEAU、OSM2World](map-to-scene.md#哪种输入值得先接) | 带尺度、来源和缺值说明的基础模型。用原有路线复测，换场景不改程序中的道路编号。 |
| 把自己画的地图立起来 | [Tiled 对象层](https://doc.mapeditor.org/en/stable/manual/objects/)及[地图转换条件](map-to-scene.md) | 作者设比例与原点，路口、建筑和触发区能单独编辑。 |
| 只有图片或街景 | [正射、立体影像、OpenSfM、COLMAP](map-to-scene.md#哪种输入值得先接) | 先说明能测量什么。推测的背面、高度和树种不得标为实测。 |
| 从日本城市模型生成场景 | [PLATEAU SDK 与 Toolkits](unity-generators.md#plateau-可以省下哪些工作) | 从一幅 CityGML 导入道路、建筑，按指定点布置构件。检查导出后的尺度、原点和 ID。 |
| 为真实建筑补窗、阳台与屋顶 | [CityBuilderToolkit 与 Procedural Toolkit](unity-generators.md#房屋生成器能直接覆盖日坂多少) | 保留原轮廓，用日坂 25 栋带短边的建筑检查是否漏墙。 |
| 用一个 Unity 编辑器快速生成场景 | [CityGen3D](unity-generators.md#osm自绘地图和建筑细节) | 付费备选。先核坡地、离线构建、模型导出和再分发条件。 |
| 批量生成树木与路人外观 | [MTree、UMA](unity-generators.md#树形与人物) | 用不同种子生成少量样本。树种和坐标、角色外观和行为分别检查。 |
| 从 Unity 向网页交付 | [UnityGLTF](unity-generators.md#导出到-threejs-后怎样验收) | 先回读一个有方向标记的模型，再验证贴图、蒙皮与动画。 |
| 做一键画风和当地布景 | [风格模板与适用条件](map-to-scene.md#画风可以固定樱花按地点和时令选择) | 同一套色阶与光影能用于沿海和内陆。切到春天时只让允许开花的植物开花。 |
| 换地区、加载大地图 | [分块与接缝检查](map-to-scene.md#从白模到大地图) | 相邻两块连续可走，跨界时道路、坡度、碰撞与人工校正保持一致。 |
| 从设定图制作主角 | [青龙人物建模](game-candidates.md#青龙能交付怎样的人物) | 带骨架、蒙皮和表情的角色以及贴图。先验一个角色，量产路人另看 Unity 清单。 |
| 让角色走、跑、停 | [Ekza 动作、pixiv、Three.js、Blender、mov2rig](game-candidates.md#动作从哪里来怎样在-threejs-上播放) | 先用待机和走路片段试播，再核脚步、转向、坡地和衣服穿插。 |
| 设计一关、写对话、让选择生效 | [level-design、game-narrative、dialogue-systems、threejs-gameplay-systems](game-candidates.md#先做一趟送花任务) | 一张能走完的路线图、一份分支表、一个能交付并重玩的任务。 |
| 增加分支、存档，或做多端测试 | [Ink、inkjs、save-systems](game-candidates.md#需求扩大时再取用)与[网页验收](game-candidates.md#先做一趟送花任务) | 核查未接任务、选不同对象、交付后返回和重玩。保存与读取不能重复发奖励。 |

## 保留网页交付时的补充候选

下列项目有可复核的上游入口，均未在彼方做完整接入。版本号表示本轮核对的快照。美术资产与输入数据的许可须另外检查。

| 候选 | 适合拿来做什么 | 首次试用要排除什么 |
|---|---|---|
| [EZ-Tree](https://github.com/dgreenheck/ez-tree/blob/dcf309bd86bd521083d9c70f01f2de45fdc7c457/README.md) · [1.1.0，MIT](https://github.com/dgreenheck/ez-tree/blob/dcf309bd86bd521083d9c70f01f2de45fdc7c457/package.json) | Three.js 原生程序树。指定种子、枝叶参数和远近细节，网页工具能导出 GLB。 | 树种和位置由地图或设计者决定。先测普通阔叶树。导出多级模型时查是否把各级同时画出来。 |
| [OSM Building Grammar](https://github.com/p-schulz/osm_building_grammar/blob/81f1b50eae048645b2e620056a7cb2c84709bcfa/README.md) · [Blender 插件，Apache-2.0](https://github.com/p-schulz/osm_building_grammar/blob/81f1b50eae048645b2e620056a7cb2c84709bcfa/LICENSE) | 根据建筑轮廓与标签生成立面。可导出 GLB 构件、实例布置和材质 JSON，适合研究可编辑交接。 | 先拿日坂短边与凹角楼回读，检查基底、窗台和对象 ID，保留原测量信息。 |
| [glb-buildings](https://github.com/hec-ovi/glb-buildings-skill/blob/6e05c323017e13c6b993cec2d6b14bd26f5b1a7c/skills/glb-buildings/SKILL.md) · [0.4.0，MIT](https://github.com/hec-ovi/glb-buildings-skill/blob/6e05c323017e13c6b993cec2d6b14bd26f5b1a7c/package.json) | 按楼层和立面分格生成单栋 GLB，适合虚构街区中的现代楼。 | [上游预设](https://github.com/hec-ovi/glb-buildings-skill/blob/6e05c323017e13c6b993cec2d6b14bd26f5b1a7c/README.md)偏现代或赛博风。依赖 Node 24+、Three.js 0.185 系列，建议作为独立制作工具，单测导出物。 |
| [3DTilesRendererJS](https://github.com/NASA-AMMOS/3DTilesRendererJS/tree/11d084ce0038a0a79fc86db747dd36e4086ed5ae) · [0.5.5，Apache-2.0](https://github.com/NASA-AMMOS/3DTilesRendererJS/blob/11d084ce0038a0a79fc86db747dd36e4086ed5ae/package.json) | 大图有了分层瓦片以后，可试接 Three.js 的按需展示。 | 核对缓存、卸载、地物 ID、跨块碰撞与掉帧。这个库负责显示，仍需另做地图转换和切块。 |

**交接时先分清三份东西。** 可编辑工程保留地形、道路、对象、来源与规则。GLB 用于交换几何和标准材质。网页运行时负责交互、任务和特定画风。当前[样片着色器](../../examples/kamakura/src/paint.js)使用自定义材质，而 [Three.js r180 导出器](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/exporters/GLTFExporter.js#L1571-L1576)会跳过此类材质。[日坂 71 栋建筑的内存回读](map-to-scene.md#现有建筑能否独立导出)验证了这个限制。首次导出应转换颜色与贴图后回读，检查比例、轴向、遮挡和丢失材质。

## 下次怎样取用

告诉助手要处理的地点、目标和手头素材。下面这段可直接使用。

> 读 docs/research/README.md，按候选清单为这块地图选一个能保留非矩形轮廓的建筑生成器。先核对锁定版本的入口和许可，用一栋短边凹角楼做最小验证。交付原始轮廓与结果对照、可回读模型和仍需改动的地方。

优先复用允许使用且能通过小样检查的组件。接口差异小时只做适配，需要改源代码时记录原版本、许可、改动和升级成本。若核心假设不适用，依据功能需求和公开规范独立实现。改名或重排代码不会改变其来源。代码、素材、地图与服务条款分开记录，见[署名说明](../../NOTICE)。

## 日坂原始依据

[技术路线](approach.md) · [几何和地形](kamakura-geodata.md) · [街景覆盖](imagery-audit.md) · [输入核对表](input-checks.md) · [同机位美术参考](../art-direction.md)
