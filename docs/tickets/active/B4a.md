# B4a · 两张图共用画风，独立回读标准材质

[全部工单](../README.md) · [GitHub #47](https://github.com/bubbleofmoon/kanata/issues/47) · 发布时标记为 `ready-for-agent`

**直接前置**　[#17](https://github.com/bubbleofmoon/kanata/issues/17)、[#18](https://github.com/bubbleofmoon/kanata/issues/18)　·　[验收对照](../coverage.md#p19)

## Parent

B4 · 两张地图套用同一画风，独立切换布景与季节 #19

## What to build

核对颜色与玻璃后同机位切白模，保持相机和已有地物。

让制作者选一次三渲二模板，用它分别处理两张已生成的基础模型。先在普通查看器确认标准材质，再由离线 Three.js 在原地启用、撤下并重新套用模板。整个过程无需重新导入地图。

## 可复用内容

- 用 [UnityGLTF 材质支持表](https://github.com/KhronosGroup/UnityGLTF/blob/83f59f16035fc4c45343b16ca65088573a12f671/README.md#L230-L248)和 [Three.js GLTFLoader](https://github.com/mrdoob/three.js/blob/r180/examples/jsm/loaders/GLTFLoader.js) 核对标准层。参考[样片的着色方式](https://github.com/bubbleofmoon/kanata/blob/0f2f66dd37e16652d63b1492263b23c3806c720c/examples/kamakura/src/paint.js)，在网页按地物部位绑定同一风格模板。
- 标准 GLB 保留颜色、UV、法线和透明度，私有描线等参数写入独立说明。自定义着色器不能当作通用材质直接交付。用两图同一时刻的原地切换验收。

## Acceptance criteria

- [ ] 两张图均可在 Unity 复开并再导出。标准材质 GLB 和地物说明能独立读取。按部位逐一核对法线、顶点色、UV、本地贴图、透明玻璃和材质类别，记录丢失项和导出警告。
- [ ] 由模板按地物类别和部位自动应用配色、受光分层、轮廓和雾效。两图使用同一版规则，不按地图名选择手写材质。私有着色参数单独保存和绑定，缺失时可退回标准材质并定位原因。
- [ ] 锁定相机、时刻、布景和季节，在白模与模板间往返。核对地形、路网、主体网格、植株位置、碰撞、相机和路径不变。只换画风不能新增物件或唤起送花任务。
- [ ] 在校正副本上复测已调整的窗或入口，同一部位在两种外观下仍可追溯。再撤销校正，核对未受影响的对象。副本不进入初稿。
- [ ] 两张图断网均可步行、原地切换和恢复。记录首帧、切换耗时、异常请求和渲染错误。用缺贴图或着色失败的副本检查能否保留可辨的标准外观。

## 交付证据

两图标准材质与模板回读表、同机位白模与着色对照、原地切换录像、校正和缺材质回退样例。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 14、16、21、23。对应父工单 #19 的第 1、2、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md) · [地图与布景规则](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/map-to-scene.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
