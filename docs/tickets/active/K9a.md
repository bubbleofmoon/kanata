# K9a · 同机位切换白模与夏日并追溯材质

[全部工单](../README.md) · [GitHub #26](https://github.com/bubbleofmoon/kanata/issues/26) · 发布时标记为 `ready-for-agent`

**直接前置**　[#7](https://github.com/bubbleofmoon/kanata/issues/7)　·　[验收对照](../coverage.md#p9)

## Parent

镰仓夏日风格、道口地标与白模对照 #9

## What to build

同一地物可查来源和人工覆盖，换材质不改变相机和几何。

直接使用白模和固定视点检查材质，不等待地球飞入。选一栋住宅、一段挡墙和一株植被分别核对来源、外观和人工校正。

## Acceptance criteria

- [ ] 独立于网页渲染器读出每个样本的稳定地物标识、材质类别、来源、生成规则、种子与覆盖关系。可辨认源几何和艺术演绎。
- [ ] 在同一模拟时刻切换白模与夏日，位置、方向、里程、视场角、几何和碰撞一致，透明裁剪处保留可核对的轮廓。
- [ ] 对一个部位单独改材质再重建，人工保留项不被覆盖。移除校正后可恢复原规则结果。
- [ ] 缺楼高、缺纹理或不明授权时能定位具体样本，有清晰回退。核对包中没有未获准再分发的素材。
- [ ] 在相邻且未做过美术调整的视点复测，物体不会因换模式漂移或只在一个角度出现。

## 交付证据

三类地物的独立读数、改动前后对照、同机位白模与夏日成对图以及丢失素材报告。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 9、14、16、17。对应父工单 #9 的第 1、3、5 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [美术复核](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/art-direction.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md)
