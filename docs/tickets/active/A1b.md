# A1b · 选一位乘客，沿不同路线找到对方

[全部工单](../README.md) · [GitHub #36](https://github.com/bubbleofmoon/kanata/issues/36) · 发布时标记为 `ready-for-agent`

**直接前置**　[A1a](../active/A1a.md) [#35](https://github.com/bubbleofmoon/kanata/issues/35)　·　[验收对照](../coverage.md#p14)

## Parent

A1 · 进原田花店取花，选定并找到收花人 #14

## What to build

取消可续选，选定后长椅、站台各能走到，走错有人物提示。

玩家拿花后选择送给等妹妹放学的长椅乘客，或第一次去外地工作的站台旅人。前者可在 (−15.74, 17.55) 米附近接近，后者可在 (−11.36, 2.93) 米附近接近。

## 可复用内容

- 复用[现有两位乘客](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/sakura/src/neighbors.js#L139-L145)，用 [level-design](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/4a1a306d4edd3b7668012d3f5a2849246ed5be10/skills/disciplines/level-design/SKILL.md) 的路线检查法标出入口、障碍和可回头的位置。按 [dialogue-systems](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/4a1a306d4edd3b7668012d3f5a2849246ed5be10/skills/disciplines/dialogue-systems/SKILL.md) 把两个选项绑定到稳定收花人标识。
- 以现有网页的碰撞与实际步行结果为准。面板和提示读取同一个选人结果，换外观或靠近另一人不改目标。

## Acceptance criteria

- [ ] 玩家能从选项区分两人的处境、位置和选择后果。收起面板保留花束，能从任务入口再次选择。本轮确认后锁定唯一目标。任务栏能看清花束、收花人和下一步。
- [ ] 从花店走到广场长椅正面，另一次经台阶与闸机到候车区。两条路线不用跳转，不穿过障碍，不进入轨道。任务不依赖新模型、列车到站或第三人称控制。
- [ ] 只有持花且选定本人时才出现明确的交付提示。先到现场、选错人、站在椅背后或面对站台另一位坐客都不能误触，错人可得到返回正确目标的提示。
- [ ] 离开范围立即撤下操作。目标被遮挡、导览经过、重播列车和切换视点不改变所选对象。回到正确位置后可再次得到提示。
- [ ] 分别用键盘和触屏操作选择与取消。面板打开时不会带动镜头，关闭后恢复可控焦点。本单到出现正确交付提示为止。

## 交付证据

两个目标的完整步行路线、收起与续选、错人恢复和交付提示截图，标明实测站位、碰撞与触摸结果。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 3、4、5、6、7、11、12。对应父工单 #14 的第 3、4、5、6 项验收。

[送花计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/flower-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
