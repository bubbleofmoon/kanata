# B1c · 从空输出再建并定位空间误差

[全部工单](../README.md) · [GitHub #41](https://github.com/bubbleofmoon/kanata/issues/41) · 发布时标记为 `ready-for-agent`

**直接前置**　[B1b](../active/B1b.md) [#40](https://github.com/bubbleofmoon/kanata/issues/40)　·　[验收对照](../coverage.md#p16)

## Parent

B1 · 从镰仓地图生成可重开的白模，在网页走到道口 #16

## What to build

核对 2,001 点、187 条路面射线及缺失输入，形成可复跑基线。

在同一输入和环境中从空输出重建两次。读回最终网页使用的模型和路径，分别核对输入到输出的一致性与两次输出之间的差异。

## 可复用内容

- 复用[日坂路线检查的采样约定](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/audit.mjs)和[输入摘要清单](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/build.mjs)。让独立读取端从导出的模型、路线与图层说明重新取数。
- 原脚本的样片结果只作参照。分别列原快照、第一次和第二次输出的水平与垂直差值，保留最差里程及对应地物。

## Acceptance criteria

- [ ] 按源 ID 对照两次生成的图层、对象、几何、属性和材料类别，记录数量、缺值和差异。重排输入顺序不得错绑地物或改变道路顺序。
- [ ] 沿路线等距取 2,001 个位置，独立核对水平与标高差。列出两类最大值、里程与来源，首轮建议各不超过 1 厘米。比较对象是原快照的剖面，不能宣称实地厘米级精度。
- [ ] 每 0.5 米并在终点另查，共 187 处向下检查路面和地形。若采用原来的 1 厘米路面抬高，建议相对该偏移的残差不超过 2 毫米。其他偏移策略先声明对应判据。
- [ ] 分别以缺高、无效格网、断开道路、缺来源的副本验证错误可追溯。断口或悬空不能作为合格路线，恢复输入后可以重新构建。
- [ ] 换一份干净的工作副本复现白模和同机位图，报告环境、依赖、生成与加载耗时、已知局限。样片快照验证不替代 #7 的原始数据重建。

## 交付证据

输入与环境摘要、两次构建差异、2,001 点与 187 处路面检查表、异常样本和复现步骤。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 13、15、17、18、27。对应父工单 #16 的第 1、4、5、6 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
