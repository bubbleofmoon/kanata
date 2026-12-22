# A1a · 进花店主动领取唯一花束

[全部工单](../README.md) · [GitHub #35](https://github.com/bubbleofmoon/kanata/issues/35) · 发布时标记为 `ready-for-agent`

**直接前置**　无　·　[验收对照](../coverage.md#p14)

## Parent

A1 · 进原田花店取花，选定并找到收花人 #14

## What to build

在柜台前用键鼠或触屏取花，防止隔窗、导览、连按误领。

从桜沢駅默认街口到原田花店。沿用第一人称、自动门和现有碰撞。原田柜台附近可先试 X/Z 为 (6.68, 25.80) 米的可站立位置，半径 0.65 米仅作调试起点。

## Acceptance criteria

- [ ] 街口给一条可忽略的去花店指引。进店到柜台前才出现取花操作。隔窗、路过花架、从店外伸向柜台和直接到站都不能取花。
- [ ] 用 E 或可见按钮明确取花，立刻看到本轮持有一束花及后续选人入口。按住按键、双击或反复进店都只有一束，第二次输入不穿透到下一步。
- [ ] 判定使用碰撞后的玩家位置，确认时复核室内范围和脚下高度。离开柜台后旧按钮不能远程操作。
- [ ] 导览经过、场景跳转、回到街口、切白模、隐藏界面均不触发领取。已拿花时保留本轮进度，刷新重开。
- [ ] 断网用键鼠与双指模拟各从街口走到柜台，松开按键或手指后不再移动。保留原网页的商店、导览与声音操作。

## 交付证据

柜台内外及首次领取截图，双击和长按记录，起点至柜台路线、实际交互范围及网络和控制台结果。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 1、2、3、11、12。对应父工单 #14 的第 1、2、3、6 项验收。

[送花计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/flower-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
