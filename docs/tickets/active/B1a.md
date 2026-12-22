# B1a · 从日坂快照导出一栋带坐标的样楼

[全部工单](../README.md) · [GitHub #39](https://github.com/bubbleofmoon/kanata/issues/39) · 发布时标记为 `ready-for-agent`

**直接前置**　无　·　[验收对照](../coverage.md#p16)

## Parent

B1 · 从镰仓地图生成可重开的白模，在网页走到道口 #16

## What to build

在 Unity 重开一个凹角建筑，导出 GLB 及来源说明，网页独立回读。

开始前封存新版镰仓手调参照、四机位参数和空评审表，记录浏览器与设备。用日坂三份精简快照，先取一栋有短边与凹角的楼及带非零标高的方向标记走通最短链路。

## 可复用内容

- 优先在隔离工程试 [UnityGLTF 2.25.1 的标准材质出口](https://github.com/KhronosGroup/UnityGLTF/blob/83f59f16035fc4c45343b16ca65088573a12f671/Runtime/Scripts/GLTFSceneExporter.cs#L819-L890)，由 [Three.js r180 的 GLTFLoader](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/loaders/GLTFLoader.js) 断网回读。样楼先取 `bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8`，沿用[样片的轮廓剖分方法](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/houses.js#L114-L159)。
- 记录 Unity、管线与导出器实装版本。不把已投影楼体再投影一次，不对已变换轴重复翻转。三份精简 JSON 可直接读取，无需安装整套 CityGML 工具。

## Acceptance criteria

- [ ] 清点道路、地形、建筑三份输入及地球参考件的版本、摘要、来源、单位、坐标基准和许可。区分地理经纬度、局部米坐标与分米高程，未知信息不得编成实测值。
- [ ] 在隔离的 Unity 工程从输入生成样楼。保存、关闭、重开后仍可选中同一栋并查询底面、底高、总高与来源标识。保留现有样片和对照资料只读。
- [ ] 生成标准材质 GLB 和独立的场景说明，标明局部原点、轴序、单位、网格与源对象的对应。Three.js 在断网网页读回，能辨认原点、东一米、南一米及已知非零高点。
- [ ] 比较导出前后方向、尺寸、标高与法线。建议水平和垂直误差各不超过 1 厘米。出现镜像或数量级错误时定位是哪一步的轴或单位转换。
- [ ] 先试许可明晰的现成导出器和已有可用构件。记录实际版本、复用、必要改造和失败情况。重新生成不得清空原始输入与人工校正。缺来源、丢材质和空导出必须可见。

## 交付证据

手调参照及机位记录、可复开样楼、GLB 和独立说明、断网回读截图、方向误差表与依赖清单。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 13、15、16、27。对应父工单 #16 的第 1、2、3、6 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md)

[ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
