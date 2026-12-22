# B5b · 只修一处并核算制作和运行代价

[全部工单](../README.md) · [GitHub #51](https://github.com/bubbleofmoon/kanata/issues/51) · 发布时标记为 `ready-for-agent`

**直接前置**　[B5a](../active/B5a.md) [#50](https://github.com/bubbleofmoon/kanata/issues/50)　·　[验收对照](../coverage.md#p20)

## Parent

B5 · 盲评自动初稿与 Astra 手调版，量出差距和修正成本 #20

## What to build

复拍对照，报告规则改动与手修的差别、各版本三次性能和结论。

根据上一单的证据选择一处具体缺口，例如窗框没有遮住窗后层次。在初稿副本中手修一次，同机位复拍。把改规则、手工操作和机器等待分别核算。

## 可复用内容

- 复用[日坂性能采样口径](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/perf.mjs)与[镜头复拍方法](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/tools/film.mjs)。在独立副本记录一次校正前后的地物、人工时间和机器等待。
- 把实走采样与录制分开。每版同一设备三次实走，保留逐次原始记录和中位表现。不能用视频输出帧率替代网页测量。

## Acceptance criteria

- [ ] 保留初稿。只修改一处，记录目标标识、前后值、影响范围、人工分钟、机器等待与重烘次数。复拍原镜头，说明改善了什么、是否引入新的遮挡或穿插。
- [ ] 如另试通用规则，从独立初稿副本开始，记录新版本并重跑两张地图。未做规则试验时标未测。不得将手修结果冒作自动生成，也不外推整城人工成本。
- [ ] 分别记录导入、生成、导出、包体、冷启至首帧与可行走时间、切换耗时。每个参评版本在同机同画质跑三次，记录 GPU、驱动、浏览器和实际绘制分辨率。
- [ ] 每次预热 2.8 秒再实走转头 30 秒，报每次平均 FPS、P50 和 P95 帧间隔及三次的中位表现。录像帧率不可替代。保留原始采样、异常与缺测说明。
- [ ] 将两图几何差异和失败回退、日坂匿名画面分差、修复成本和运行指标分开报告。列出可复用、须修规则和仍需人工的具体部位。初稿落后也可据实交付，缺少材料不能推定等效。

## 交付证据

原片与修正版、成本账、逐次性能数据、几何缺陷表、复跑办法及按证据分列的取舍建议。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 25、26、27。对应父工单 #20 的第 4、5、6 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
