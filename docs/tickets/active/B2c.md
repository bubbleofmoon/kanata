# B2c · 双向走过相邻两块的交界

[全部工单](../README.md) · [GitHub #44](https://github.com/bubbleofmoon/kanata/issues/44) · 发布时标记为 `ready-for-agent`

**直接前置**　[B2a](../active/B2a.md) [#42](https://github.com/bubbleofmoon/kanata/issues/42)　·　[验收对照](../coverage.md#p17)

## Parent

B2 · 换自绘图，改动路口后双向穿过分块边界 #17

## What to build

同图整包与分块对照，验证地面、碰撞、地物归属和回望。

把自绘场景的弯道、斜坡和一栋建筑放到相邻分块的交界。对照整包运行的结果，允许两块预加载，考察连续行走而非网络流送速度。

## 可复用内容

- 按[标准 glTF](https://registry.khronos.org/glTF/specs/2.0/glTF-2.0.html)导出整包和两块对照，沿用同一米制场景说明、边界高程与地物标识，网页复用已有 Three.js 读取端。
- 同时预载两块即可验证接缝。把跨界物件的唯一归属与曝光、阴影造成的视觉跳变分开记录，本单不引入整城流送。

## Acceptance criteria

- [ ] 整包和两块版本共享原点、边界高程、道路断点及跨块稳定标识。跨界建筑和装饰只有一个完整归属，不能重复计算碰撞。
- [ ] 在两侧逐点核对边缘与脚下高度，并与整包同位置比较。差值建议不超过 1 厘米，报告最差点和视觉证据。
- [ ] 从两侧分别跨界、停下、侧看、转身和返回，不能出现裂缝、跌落、重复物件、遮挡突变或整栋消失。
- [ ] 在副本故意令一侧的相接高度或标识不一致，能报告具体边界与对象。恢复共同输入后通过复查。
- [ ] 列出两块与整包的大小和观察差异，明确哪些条件尚未验证。预载两块的结果不能视作整城流送验收。

## 交付证据

整包与分块输出、边界点和归属清单、双向越界录像、故障与恢复对照。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 14、20。对应父工单 #17 的第 2、4、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
