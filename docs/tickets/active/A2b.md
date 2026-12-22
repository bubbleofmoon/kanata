# A2b · 在同一页面重新送花，复测两种输入

[全部工单](../README.md) · [GitHub #38](https://github.com/bubbleofmoon/kanata/issues/38) · 发布时标记为 `ready-for-agent`

**直接前置**　[A2a](../active/A2a.md) [#37](https://github.com/bubbleofmoon/kanata/issues/37)　·　[验收对照](../coverage.md#p15)

## Parent

A2 · 交花读回信，同页重玩另一条路线 #15

## What to build

重玩清空任务，保留场景设置，断网键鼠和双指模拟可走完双结局。

在同一页完成一轮，重开后把下一束花送给另一个人。键鼠按长椅再站台的顺序，触屏模拟按反序，不借助调试接口推进任务。

## 可复用内容

- 扩展[已有离线浏览器检查](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/sakura/tools/verify.mjs)，参考 [web-game-playtest](https://github.com/gamedev-skills/awesome-gamedev-agent-skills/blob/4a1a306d4edd3b7668012d3f5a2849246ed5be10/skills/web-engines/web-game-playtest/SKILL.md) 的输入与证据清单。沿用工程现有的 Playwright Core 和本机 Chrome。
- 按相反顺序各玩两轮，记录实际按键、双指、页面错误和请求。刷新重置仍是本轮约定，长期存档另评。

## Acceptance criteria

- [ ] 从回信与任务入口均可请求重玩。取消时原信和进度保持。确认后回街口，清空收花人、花束、提示与输入，保留画质和音量设置。
- [ ] 回正、跳转、仅重播列车和导览接管均不能等同于重玩。刷新页面从未接取开始。第二轮选另一人，第一轮的信不再出现。
- [ ] 桌面键鼠与 390×844 双指模拟分别连续完成两个结局。视线拖动、移动、点选、滚动读信和取消互不干扰，窄屏无关键按钮遮挡。
- [ ] 同页重开后检查原有进店、站台边界、动作导览、白模、声音和画质控制。按键长按、中途切后台、触摸取消均可恢复。
- [ ] 将新网页单独离线打开，冷启动和两轮任务无页面异常、控制台错误或外部请求。标明真实手机是否实测，留存制品摘要和复现条件。

## 交付证据

可直接打开的离线成品、键鼠与双指各两轮的步骤和证据、两封回信、取消与确认重玩记录、实测与未测清单。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 8、9、10、11、12、27。对应父工单 #15 的第 3、4、5、6 项验收。

[送花计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/flower-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
