# K7b · 沿白模检查建筑、地形和铁路

[全部工单](../README.md) · [GitHub #22](https://github.com/bubbleofmoon/kanata/issues/22) · 发布时标记为 `ready-for-agent`

**直接前置**　[K7a](../active/K7a.md) [#21](https://github.com/bubbleofmoon/kanata/issues/21)　·　[验收对照](../coverage.md#p7)

## Parent

可重建的日坂白模与开放数据来源 #7

## What to build

独立读入建筑及轨道，在四个机位核对脚下高度、坡面与遮挡。

接收已定位的路线与地形，加入镰仓市 PLATEAU 2024 LOD1 建筑、轨道和海岸。在普通浏览器检查坡顶、坡中、道口前和坡中回望。

## Acceptance criteria

- [ ] 分开读取道路、格网和建筑。每栋保留源 ID、闭合底面、底高、有效高度或缺值状态。能由一处白模建筑追溯到源记录。
- [ ] 明确裁切范围和计数口径。百米圆相交的原始样本与较大矩形快照分别报告，不能用 33 栋或 71 栋替代另一个范围的验收。
- [ ] 在同一局部米制基准中接合坡道、挡墙、岔路、铁路与海岸。沿路抽查地表和路面，记录最差位置。不存在封路、漂浮或落穿地面的可走区。
- [ ] 断网打开本地白模，在四个固定视点查看连续空间。更换朝向后屋檐、轨道及挡墙仍位于同一位置，路口留下真实开口。
- [ ] 另在无图形上下文的读取端输出各层单位、几何范围与视点。用独立样本验证轴向及高程，不能只比较画面。

## 交付证据

建筑接收与排除清单、横断面、四个视点的白模截图、独立读取结果和运行时请求清单。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 5、15、17。对应父工单 #7 的第 2、3、4 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [原始输入核验](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/input-checks.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md)
