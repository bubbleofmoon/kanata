# B5a · 盲评四个视点与两段连续镜头

[全部工单](../README.md) · [GitHub #50](https://github.com/bubbleofmoon/kanata/issues/50) · 发布时标记为 `ready-for-agent`

**直接前置**　[#19](https://github.com/bubbleofmoon/kanata/issues/19)　·　[验收对照](../coverage.md#p20)

## Parent

B5 · 盲评自动初稿与 Astra 手调版，量出差距和修正成本 #20

## What to build

隐藏版本身份，在相同题材下逐项评分，区分自检与独立评审。

在相同设备、浏览器和画质上，将新版镰仓手调参照与封存的日坂自动初稿配对。先复核机位与时间，再交给不知道版本身份的评审者。自绘图仅用于复用验证。

## 可复用内容

- 从[新版样片机位](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/stills.mjs)取参数，结合[相机接口](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/app.js)记录实际位置、朝向、视场和模拟时刻。另存本轮匿名画面与配对键。
- 旧截图脚本还依赖早期原型，不能直接覆盖原有证据。先核相机和时钟再打乱左右次序，独立评审不足时只交自检。

## Acceptance criteria

- [ ] 核对参照与初稿标识。使用相同夏日演绎题材作主评，春景、白模和还原模式另列。镜头隐藏界面，1440×900、DPR 1、眼高 1.64 米、垂直视场角 56°、俯仰 −0.09 弧度、缩放 1。
- [ ] 模拟时间 4.6 秒拍坡顶 0 米朝 175°、58 米朝 175°、58 米回望 355°和路线终点朝 175°。逐张核对实际机位和时刻，不合先重拍。
- [ ] 按相同时间步各录 53–63 米走近、返回与回望，以及终点固定镜头 4.6–21 秒的过车过程。留逐帧机位和时间，不裁掉缺失景物或移用另一版画面。
- [ ] 保管人逐对随机左右并去掉版本标记。按布局与远景、近景视差、回望定位、过车遮挡四项分别评 0 缺失、1 部分成立、2 成立。每格附位置、帧号或时间与理由。未采集填未测。
- [ ] 先收齐独立评分再揭盲，给出逐项初稿减手调的分差、分歧和最明显的缺口。缺独立评审时仅报告自检，注明待验证。双方均缺失也应说明。

## 交付证据

匿名图对与两段配对原片、相机时钟记录、独立评分、配对键和揭盲后的差异表。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 17、25、27。对应父工单 #20 的第 1、2、3、6 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
