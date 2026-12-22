# B3b · 改一扇窗，重开、撤销并处理失效校正

[全部工单](../README.md) · [GitHub #46](https://github.com/bubbleofmoon/kanata/issues/46) · 发布时标记为 `ready-for-agent`

**直接前置**　[B3a](../active/B3a.md) [#45](https://github.com/bubbleofmoon/kanata/issues/45)　·　[验收对照](../coverage.md#p18)

## Parent

B3 · 在日坂按地物修改立面，重建后保留校正 #18

## What to build

网页回读能找到同一部位，删掉目标能定位过期覆盖。

在独立副本中只改一个临街窗或入口。把人工校正独立保存，验证重建、改变通用规则、撤销和删除目标四种情况。

## 可复用内容

- 复用 [CityBuilderToolkit 的非零种子](https://github.com/asadal12/CityBuilderToolkit/blob/8c685acb472fa3a149aad736f3e705d89b9829bb/Assets/CityBuilderToolkit/Runtime/Buildings/BuildingGenerator.cs#L55-L69)，按楼栋与墙段派生。[生成器会清空挂载节点](https://github.com/asadal12/CityBuilderToolkit/blob/8c685acb472fa3a149aad736f3e705d89b9829bb/Assets/CityBuilderToolkit/Runtime/OSM/RealTownGenerator.cs#L93-L110)，把窗位校正保存在生成输出之外。
- 以稳定标识和部位重放修改，删除目标时只报失效。重开与撤销证据应区分生成产物和人工校正记录。

## Acceptance criteria

- [ ] 记录源对象、稳定部位、原值、新值和理由。只调整选中部位，网页回读取到同一对象，基础轮廓、底高、通行范围和无关地物不变。
- [ ] 重开并从空输出生成，改变输入排列或一个无关的外观参数后，能继续看到该部位的校正。无需依赖完整风格切换界面。
- [ ] 撤销校正可恢复同一规则和种子下的原外观。另在保留校正的副本删除目标或拆分对应墙段，输出可定位的失效记录，不转移到邻栋。
- [ ] 从正面、斜侧和回望复核构件边缘，检查多余网格、悬空和重复碰撞。带校正的版本留在副本。
- [ ] 标明用于 B4 的干净输入和手工记录之间的差异，单列编辑耗时。换画风后继续保持校正的联合复测由 B4a 完成。

## 交付证据

独立修改记录、初始与修改版网页、四种重建差异、失效清单和干净输入摘要。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 16、18、24。对应父工单 #18 的第 3、4、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md)

[ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
