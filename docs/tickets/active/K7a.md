# K7a · 从来源重建路线与高程剖面

[全部工单](../README.md) · [GitHub #21](https://github.com/bubbleofmoon/kanata/issues/21) · 发布时标记为 `ready-for-agent`

**直接前置**　无　·　[验收对照](../coverage.md#p7)

## Parent

可重建的日坂白模与开放数据来源 #7

## What to build

输入版本化道路和格网，得到可独立查看的五点路线、坡度和署名。

选用 OpenStreetMap 日坂道路 165632713 与神奈川县地面格网。从有效输入开始，另做重排要素和打乱节点存储顺序的副本。路段自身的连接顺序保留。

## Acceptance criteria

- [ ] 按源节点标识与连接关系重建下坡方向，能从路线上的点查回道路、格网版本、原始来源与署名。重排存储顺序不改变路线。
- [ ] 从北到南核对 6282054869、6717865188、4347526780、4347526786、3937277730。道口 3937261506 是原点，在可走终点之外。
- [ ] 标明经纬度顺序、投影、水平单位与垂直基准。原点 35.3066013°N、139.5020923°E，东为 +X、上为 +Y、南为 +Z。用原点和偏移点检验往返变换。
- [ ] 独立读取路线、视点、累计里程与剖面。水平长度约 92.546 米，起终点地面约 20.18 米和 10.73 米。与参照的差值按平面和高程分别报告。
- [ ] 为各来源留版本、范围、摘要、获取方法、原始许可及加工过程。断开一个连接或置空一格后，报告位置与处理结果，不把缺值填成海拔零。

## 交付证据

原始输入清单、五点剖面表、重排前后对照、断路及格网缺值样例，附从合法原始输入重新构建的步骤。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 15、17。对应父工单 #7 的第 1、2 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [原始输入核验](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/input-checks.md)

[ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md)
