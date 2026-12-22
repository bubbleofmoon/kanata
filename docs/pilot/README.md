# 显卡机试验计划 · 桜沢駅送花与双地图生成

**计划已执行首轮本地试制。** 本目录包含一份父规格、两份执行计划和七张原工单。A1–A2 细分为 [4 张送花子任务](../tickets/README.md#flowers)，B1–B5 细分为 [13 张生成与风格子任务](../tickets/README.md#maps)。Unity 用于制作，Three.js 用于网页，合适的现成组件优先复用。[实测记录](../evidence/README.md)覆盖断网浏览器与桌面核显，Unity 编辑器和真机另验。

[父规格 #13](https://github.com/bubbleofmoon/kanata/issues/13)　·　[规格副本](spec.md)　·　[A 线送花](flower-plan.md)　·　[B 线生成与盲评](generation-plan.md)　·　[显卡机交接清单及启动词](handoff.md)　·　[工具候选](../research/README.md)

## 这次要得到哪两个答案

| 试验 | 最先看的交付 | 评审时怎样判断 |
|---|---|---|
| A　一次有选择的送花任务能否成立 | 从街口走到花店、选人、交花、读信，再走另一条路线的离线网页 | 两条路线都能靠正常操作完成。选错方向有退路，错过列车不会卡关。两封信能让玩家理解自己的选择。 |
| B　程序能否接近手调，换地图还能否复用 | 两份可编辑基础模型、可独立回读的导出物、网页和匿名对照片段 | 先核布局，再分项看差距。用第二张自绘图验证迁移，用日坂与手调版比较画面，记录补一处差距的成本。 |

**三个容易混淆的样本。** A 使用已有的虚构樱花车站。B 的真实输入是镰仓日坂的三份地图快照，对照物是新版镰仓手调网页。B 的第二个输入是显卡机试验时另绘的内陆平面图，不能把樱花车站手写场景重新运行一遍当作换图成功。

## 工单与真正的前置

| GitHub | 工单正文 | 前置 | 这张完成后能演示什么 |
|---|---|---|---|
| [#14](https://github.com/bubbleofmoon/kanata/issues/14) | [A1　进店取花、选人并找到对方](tickets/A1-flower-pickup.md) | 无 | 从花店分别走到长椅与站台，正确目标前出现交付提示。 |
| [#15](https://github.com/bubbleofmoon/kanata/issues/15) | [A2　交花、读信与同页重玩](tickets/A2-delivery.md) | A1 | 两个结局能反复走通，错人、双击、导览或列车时钟都不会误交付。 |
| [#16](https://github.com/bubbleofmoon/kanata/issues/16) | [B1　从日坂快照到网页白模](tickets/B1-kamakura.md) | 无 | 重开 Unity 工程、导出、独立回读，在网页走完 92.546 米。 |
| [#17](https://github.com/bubbleofmoon/kanata/issues/17) | [B2　自绘图、改图与跨块](tickets/B2-drawn-map.md) | B1 | 同一程序处理回弯与岔路，转图、挪路口、删房、过界均可复查。 |
| [#18](https://github.com/bubbleofmoon/kanata/issues/18) | [B3　编辑立面并重建](tickets/B3-facade.md) | B1 | 保留建筑轮廓，开窗与素墙正确，人工修改可撤销、可追溯。 |
| [#19](https://github.com/bubbleofmoon/kanata/issues/19) | [B4　两张地图复用画风](tickets/B4-templates.md) | B2、B3 | 同一套规则处理两张图，切换还原与自由演绎、春夏和白模，封存初稿。 |
| [#20](https://github.com/bubbleofmoon/kanata/issues/20) | [B5　手调对比与修正成本](tickets/B5-comparison.md) | B4 | 看匿名同机位和运动对照，报告逐项分差、性能及试修成本。 |

```mermaid
flowchart LR
  subgraph Play["A · 樱花车站"]
    A1["A1 取花选人"] --> A2["A2 交付重玩"]
  end
  subgraph Build["B · 双地图"]
    B1["B1 日坂白模"] --> B2["B2 换图与跨块"]
    B1 --> B3["B3 立面与重建"]
    B2 --> B4["B4 风格模板"]
    B3 --> B4
    B4 --> B5["B5 同机位盲评"]
  end
```

显卡机开工时，两个执行者各自从 [A1a · #35](https://github.com/bubbleofmoon/kanata/issues/35) 和 [B1a · #39](https://github.com/bubbleofmoon/kanata/issues/39) 开始。B2 需要 B1 的导出和网页回读，B3 需要 B1 的地物对应关系。B4 复用两种地图和可编辑构件，B5 需要 B4 封存的初稿。B5 的参照物、镜头和评审表在 B1 开始时先保存。只有两位执行者时，B 线内部先做 B2 或 B3 都可以。按[验收对照](../tickets/coverage.md#p14)核对每张原工单需要的证据。

## 验收边界

1. **从玩家操作验 A。** 在断网网页上用实际键鼠和双指模拟走完两条分支。直接改任务状态或靠导览抵达终点只能辅助排查。重点看任务是否误推进、结局是否匹配、能否重新开始。
2. **从作者输入验 B。** 使用可复开的 Unity 工程、导出物与断网 Three.js 网页构成同一条验收路径。底稿与导出物能否追溯、玩家能否走通、自动初稿画面差多少，各自给结论。当前只验证两个相邻块，不能推算整城成本。

若 A 完成而 B 卡在 Unity 依赖，先交 A 的网页与记录。若 B 成功出图但出现错路、漏墙或穿插，保存失败证据，不能用美术评分抹掉几何问题。若两版画面差距明显，如实报告差距就是有用的实验结果。

## 与原计划的关系

这次沿用[同一三维几何](../adr/0002-live-geometry.md)、[独立地理数据层](../adr/0003-data-boundaries.md)和[地图与风格分离](../adr/0004-map-and-style.md)，补充[制作与游玩分工](../adr/0005-unity-authoring-three-viewer.md)。[原规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 描述日坂正式交付，原 #7–#12 维持原有依赖和状态。两条新线使用样片和裁剪数据做可行性试验，不能替代正式数据导入、真机验收或发布。另行建父规格可避免把虚构关卡误挂到日坂生产任务下。

以 [GitHub Issues](https://github.com/bubbleofmoon/kanata/issues) 跟踪工单状态和阻塞关系。仓库保留每张工单的初始正文。`ready-for-agent` 表示范围和验收条件已写清，实际开工时间由负责人另行指定。
