# B4c · 封存两图未经手修的可玩初稿

[全部工单](../README.md) · [GitHub #49](https://github.com/bubbleofmoon/kanata/issues/49) · 发布时标记为 `ready-for-agent`

**直接前置**　[B4b](../active/B4b.md) [#48](https://github.com/bubbleofmoon/kanata/issues/48)　·　[验收对照](../coverage.md#p19)

## Parent

B4 · 两张地图套用同一画风，独立切换布景与季节 #19

## What to build

冻结种子与资产，两次从空输出重建，留下可核对的初稿和耗时。

在两份地图上各用一次相同的离线生成流程，再各从空输出复建一次。从地图输入到基础模型、套用模板、导出和可离线运行的网页，都能按记录复跑。

## 可复用内容

- 沿用[样片输入校验方式](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/build.mjs)与 [esbuild 的二进制内嵌方式](https://esbuild.github.io/content-types/#binary)。冻结各图输入、规则、模板、非零种子、获准单件资产和输出指纹。
- 从空输出复建后按稳定地物标识比较。检查单页无外部资源依赖，分列自动选择和手工准备。不得把另一条线的人物、任务或手调摆位带入初稿。

## Acceptance criteria

- [ ] 正式生成前冻结输入摘要、依赖、生成器、资产、模板、同一非零主种子、评审项目和误差判据。分开保存原图、自动初稿、人工校正和扰动副本，标明允许使用和分发的范围。
- [ ] 换图只换输入及声明过的参数。自动识别地物并决定位置、朝向和部位，不复制手调树位、售货机位置、整栋立面或按编号调用特制几何。记录复用构件、适配、失败和回退。
- [ ] 基础模型可独立取出编辑和导出，风格模板可独立套用和撤下。封存两份未经手修的模型、说明及可玩网页。原图标注、描线工时另计，不能把人工整理时间算入自动转换。
- [ ] 按稳定地物和部位派生随机选择。第二次从空输出复建，对照两次的几何、属性、装饰选择、位置与角度。给出差异和原因。若调整规则，保留本轮，再开新轮重跑两图。
- [ ] 用干净工作副本复核断网浏览、步行、换画风与季节。记录导入、生成、导出、冷启动和切换耗时、环境、包体、缺测和失败。漏栋、断路、错连或布局漂移须修正复验。

## 交付证据

两图初稿和复建清单、版本及来源摘要、逐对象差异与耗时、未手修原片、另一台机器可照做的步骤。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 13、21、23、24、25、26、27。对应父工单 #19 的第 1、4、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
