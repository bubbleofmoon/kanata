# B2b · 转图、挪路口、删楼再复查

[全部工单](../README.md) · [GitHub #43](https://github.com/bubbleofmoon/kanata/issues/43) · 发布时标记为 `ready-for-agent`

**直接前置**　[B2a](../active/B2a.md) [#42](https://github.com/bubbleofmoon/kanata/issues/42)　·　[验收对照](../coverage.md#p17)

## Parent

B2 · 换自绘图，改动路口后双向穿过分块边界 #17

## What to build

逆变换对照街心和开口，删楼不留悬空附属物，缺比例或断路有诊断。

分别从同一自绘原图建立三个副本，各改一个条件。预存每次预期差异，可让另一人保管。没有独立保管人时注明自检。

## 可复用内容

- 复用[对象层](https://doc.mapeditor.org/en/stable/manual/objects/)保存各份变体，并用[旧样片单轴采样](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/geo.js#L41-L57)作反例。按独立的路段顺序与里程检查，避免沿单一坐标轴排序。
- 将旋转逆变换、挪路口和删楼分别核对。旧样片偏差只用来暴露问题，不能把旧算法当作新地图的正确答案。

## Acceptance criteria

- [ ] 将平面点按 (x,z) → (−z,x) 旋转，地形、路网、视点及方向同步处理。重建后逆转，核对中心线、路缘、开口和左右关系，最大平面差建议不超过 1 厘米。
- [ ] 沿折线按路段与里程采样，回头弯不会跳到邻段。在现有日坂 10 点主路副本加跑旋转反例，报告 2,001 个位置中超过 1 米的个数和最差点。
- [ ] 只移动一处路口。新位置真实可走，旧位置不留开口或重复路标。没有移动的其他路段仍能按原标识检索。
- [ ] 只删除一栋楼。附属窗、门、阴影和碰撞一同消失，失效校正单列，其他对象与种子不变。
- [ ] 把三次变体与原图叠加或并列，用相同里程实走验证。扰动副本与补丁不得进入 B4 自动初稿。
- [ ] 另用缺比例与断路副本回归。分别给出无尺度预览和断点报告，不能冒充已经校准和连通的步行路线。

## 交付证据

原图和三份单变量变体、逆变换误差、逐对象增删改对照、旧口与新口正反向录像。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 14、19、23。对应父工单 #17 的第 2、3、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md)
