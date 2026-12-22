# B2a · 输入一张自绘的内陆弯路图

[全部工单](../README.md) · [GitHub #42](https://github.com/bubbleofmoon/kanata/issues/42) · 发布时标记为 `ready-for-agent`

**直接前置**　[#16](https://github.com/bubbleofmoon/kanata/issues/16)　·　[验收对照](../coverage.md#p17)

## Parent

B2 · 换自绘图，改动路口后双向穿过分块边界 #17

## What to build

同一生成程序读取比例与有序路网，输出可编辑模型和可走网页。

独立绘制一张有比例的内陆地图。先登记作者给出的路口、朝向、两处标高和建筑数，再用与日坂相同的生成入口读取。可用 Tiled 对象层或其他有明确属性的平面线面。

## 可复用内容

- 优先用 [Tiled 对象层](https://doc.mapeditor.org/en/stable/manual/objects/)绘制折线、多边形与视点，按[地图 JSON 说明](https://doc.mapeditor.org/en/stable/reference/json-map-format/)读取对象原点、局部顶点、旋转和比例。
- 保留图层与对象 ID。先用一条已知长度和一处回弯核对方向，再交给与日坂共用的生成流程。Tiled 仅供制作者使用。

## Acceptance criteria

- [ ] 输入具有局部原点、方向、单位或米与像素比例、已知距离、回弯和相接支路。至少有一处同 Z 不同 X、一栋带凹角楼和一处可挪动路口。不要求经纬度。
- [ ] 提供地面坡度或高程、建筑轮廓与高度、行走路径和可复访位置。刻意不给海岸、铁路、用途和树种，作为防止误配的对照。
- [ ] 读取器只解释输入格式。其后共用米制地物、路网连接、生成、导出和网页回读过程。禁止按地图名称、特定 ID 或绝对坐标调用预写场景。
- [ ] 在 Unity 复开并选择一个对象，可追溯原图。网页实际走过弯道并回看支路。核对事先登记的距离、连接、标高和房屋数量。
- [ ] 缺比例时只许保留相对布局，断路应标出两端，不能默认为已校准的连续路线。准备原图与修线的人工时间分别记账。

## 交付证据

独立对象图、标注与假设表、未手修的初次输出、两种输入共用入口的记录、断网过弯录像。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 13、14、15、19。对应父工单 #17 的第 1、2、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
