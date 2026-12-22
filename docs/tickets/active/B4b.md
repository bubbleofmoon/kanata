# B4b · 按地点与季节切换还原和自由演绎

[全部工单](../README.md) · [GitHub #48](https://github.com/bubbleofmoon/kanata/issues/48) · 发布时标记为 `ready-for-agent`

**直接前置**　[B4a](../active/B4a.md) [#47](https://github.com/bubbleofmoon/kanata/issues/47)　·　[验收对照](../coverage.md#p19)

## Parent

B4 · 两张地图套用同一画风，独立切换布景与季节 #19

## What to build

无依据不补学校、铁路或樱花，有指定花木时按花期联动。

同一模板分别读取海边日坂和内陆弯路的地物信息。让制作者选还原模式或自由演绎模式及季节，程序按场地条件自动匹配布景。保持画风不变，每次只切一项。

## 可复用内容

- 优先复用[现有枝叶构造方法](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/leaves.js)，需要树形变化时可选 [MTree 的独立烘焙网格](https://github.com/Warwlock/MTree/blob/625bdc413eb13fb576ed25783bbcc8852f2eb36a/Runtime/MtreeComponent.cs#L375-L436)或 [EZ-Tree](https://github.com/dgreenheck/ez-tree/blob/dcf309bd86bd521083d9c70f01f2de45fdc7c457/README.md)。只共享单株构件和表现规则，按当地证据或作者指定决定树种与落点。
- 用内陆图检查未知树种不默认开花。用明确指定的花木验证花期、落瓣与投影同步退出。种植决定不放进画风开关。

## Acceptance criteria

- [ ] 按地物、用途、地区依据和季节选择适用规则。逐项说明为什么出现或留空、来自哪条证据或设计指定。未知用途的楼不会因占地面积被判为学校，未知树种不会在春季自动开樱花。
- [ ] 还原模式下，有植被依据但树种未知时使用无花树冠，植被也未知时留空。内陆图不凭空出现海、道口、铁路、电车、日式店招或送花委托。海边图的已知轨道和岸线仍在。
- [ ] 自由演绎模式下用设计指定的春樱与夏季绣球作正例，核对生长位置、花期、飘落效果和对应阴影。换季后不适用的花、落瓣和投影一起退出。特色招牌、陈设或天气的指定可独立撤销。
- [ ] 只换模式或季节时地形、道路连接、主体建筑、通行边界、路径与相机保持不动。撤掉指定项并切回原组合后按地物对照原稿，布景无残留或重复。
- [ ] 更改单处输入证据，在同一地图重新应用模板。检查对应地物的变化和其他对象的稳定性，证明规则读取了内容。两图分别记录还原与自由演绎、春与夏的组合。

## 交付证据

两图各四组同机位画面、正反例与规则命中依据、单条件变更差异和撤销录像。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 21、22、23、24。对应父工单 #19 的第 2、3、4 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
