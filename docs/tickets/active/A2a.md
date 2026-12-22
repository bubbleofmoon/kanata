# A2a · 正确交付一次并重读对应回信

[全部工单](../README.md) · [GitHub #37](https://github.com/bubbleofmoon/kanata/issues/37) · 发布时标记为 `ready-for-agent`

**直接前置**　[#14](https://github.com/bubbleofmoon/kanata/issues/14)　·　[验收对照](../coverage.md#p15)

## Parent

A2 · 交花读回信，同页重玩另一条路线 #15

## What to build

两条路线各走一轮，认错人、错过列车或重播都不丢花且不重复交付。

用两次独立游玩分别到达长椅与站台。主动交出花束后，前者的信讲述给妹妹的惊喜，后者的信讲述离开故乡的第一份工作。文案可调整，内容应对应选择。

## 可复用内容

- 用 [game-narrative](https://github.com/mattstruble/skills/blob/1e9f5225a6d33039cc26e4646245f0e75fa013fb/game-narrative/SKILL.md) 的动机检查和[分支遍历方法](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/4a1a306d4edd3b7668012d3f5a2849246ed5be10/skills/disciplines/dialogue-systems/references/runner.md)校核两封回信。复用[现有列车时钟](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/sakura/src/train.js#L17-L36)，让交付只读当前持花、目标、范围和确认输入。
- 第一人称文字交付即可完成。重读信件和重播列车只改表现。后续接花动作可单独试，不借动作结束事件发第二封信。

## Acceptance criteria

- [ ] 交付前重新核对持花状态、选定对象与可交付范围。未选、错人、已离开或处于导览中时无法交出，正确返回后仍可操作。
- [ ] 按一次确认只发生一次交付。花束消失，正确收花人的回信出现。长按、双击、重复走近或重新进店不再发花和发信。
- [ ] 关闭信后可以继续漫游，任务入口可重读同一封信。去找另一人不会改变信件或重算结局。
- [ ] 错过完整一轮 42 秒的列车、暂停后手动交付、回到街口、跳转与重播都不导致超时、错发或状态丢失。隐藏界面期间不会靠快捷键盲交。
- [ ] 分别记录两条分支的键盘和屏幕操作。确认键不会在打开信件的同时将其关闭。失焦和触摸取消不残留移动。

## 交付证据

两封不同回信、交付前后画面、误交与重复操作记录，以及跨列车周期仍可完成的连续证据。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 6、7、8、9、11、12。对应父工单 #15 的第 1、2、3、4 项验收。

[送花计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/flower-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
