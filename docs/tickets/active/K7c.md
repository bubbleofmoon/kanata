# K7c · 拒收坏数据并在干净环境复建

[全部工单](../README.md) · [GitHub #23](https://github.com/bubbleofmoon/kanata/issues/23) · 发布时标记为 `ready-for-agent`

**直接前置**　[K7b](../active/K7b.md) [#22](https://github.com/bubbleofmoon/kanata/issues/22)　·　[验收对照](../coverage.md#p7)

## Parent

可重建的日坂白模与开放数据来源 #7

## What to build

分别注入断路、坏楼高、缺面、缺许可，能定位问题并重建可信白模。

在干净工作副本中用固定来源重建一次，再用同样输入重复一次。把异常分别加入副本，每次只改变一种条件。

## Acceptance criteria

- [ ] 记录锁定依赖、入口、原始资料取得方式、输入摘要、图层范围及输出验证办法。重建结果按地物标识比较，列出差异来源。
- [ ] 回查源资料中被裁剪快照丢弃的节点和异常。对高度为 −9999 的样例保留缺失状态，若采用几何高度作为回退，注明推断依据。
- [ ] 缺面、断路、未知来源、缺许可和异常高程可逐项定位到图层及标识。不可用路线不得冒充已连通。受影响对象有明确拒收或降级记录。
- [ ] 将一个无许可标记的对象放入副本，核验它未进入交付包，合法的相邻对象仍可追溯。恢复合法输入后可从空输出回到正常结果。
- [ ] 从净检出构建并断网打开，再走四机位。确认无需私人凭据、在线地理查询或外部素材请求，独立读取的数据与浏览器一致。

## 交付证据

两次重建的归一化差异、原始缺值依据、异常矩阵、四机位图、离线记录和可复现命令。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 14、15、17、18。对应父工单 #7 的第 1、3、4、5 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [原始输入核验](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/input-checks.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md)
