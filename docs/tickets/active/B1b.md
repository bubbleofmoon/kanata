# B1b · 导出整条日坂并沿白模走到道口

[全部工单](../README.md) · [GitHub #40](https://github.com/bubbleofmoon/kanata/issues/40) · 发布时标记为 `ready-for-agent`

**直接前置**　[B1a](../active/B1a.md) [#39](https://github.com/bubbleofmoon/kanata/issues/39)　·　[验收对照](../coverage.md#p16)

## Parent

B1 · 从镰仓地图生成可重开的白模，在网页走到道口 #16

## What to build

保留 71 栋、坡道、支路、铁路和海岸，五视点可走可停。

把最小交接扩大到日坂全线，验证 Unity 基础模型能到达网页。在同一几何上从五个既有视点走到两个视点之间并回望。

## 可复用内容

- 沿用[日坂局部投影](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/geo.js)与[建筑底面处理](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/houses.js)作为对照。经纬度道路、分米格网、局部米制建筑分别读入，按地物标识关联。
- 每栋只保留一套主体。核对缺失底高和相交但分层的道路，不能套用按地图编号预写的全街摆位。

## Acceptance criteria

- [ ] 对照三份快照导入 71 栋既有建筑，保留唯一源标识、轮廓、底高和高度。地形格网按 2 米间距和分米数值读取，缺值保留位置与处理记录。
- [ ] 能分层核对道路、地形、建筑、轨道和海岸。保留坡顶支路、坡中斜岔路、坡脚路口和道口旁步道的连接。不同高度相交的线不能仅凭平面交叉自动接通。
- [ ] 导出 GLB 与地物、碰撞、路线和视点说明后，在不启动 Unity 的机器上离线走完约 92.546 米，从地面约 20.18 米降至 10.73 米，终点在道口北侧。
- [ ] 任取五个视点跳转再继续前后移动。中途停留时转身可辨来路，坡面和建筑有连续视差。支路开口可见，既定通行边界不改变。
- [ ] 检查楼体基底、路肩、挡墙、边沟、轨道路床和岸线的高差，保留最差截面。修补要说明作用范围，不允许为追求构图移动真实地物。

## 交付证据

日坂全线可复开工程、导出物、断网查看页、五节点数据、四机位白模、路口横断面和走停回望录像。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 13、15、17、18。对应父工单 #16 的第 2、3、4、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
