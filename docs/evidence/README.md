# 彼方 · 2026-12-22 本地试制记录

[快速开始](../../README.md) · [干净构建与补充验收](recheck.md) · [三个便携包的摘要与断网复测](portable.json) · [最初工单与依赖](../tickets/README.md) · [人物着色器调研](../research/character-shaders.md) · [角色模板用法](../../examples/character-style/README.md)

## 这轮实际跑了什么

DeepSeek Harness 分五条线处理了 31 个执行子任务和 18 个候选，又追加了日坂画面与原始资料两次复查。Codex 集成并复测了网页、导出、手势、角色模板与地图数据。两份规格和 13 张父工单仍作为上层验收依据。同一事项只在下表列一次。本表保留首轮试制的范围。[GitHub 验收复核](../tickets/verification.md)另列 20 张关闭和 44 张开放工单，原标签与依赖未动。线上站点仍为原版。

- **可以直接试**　离线角色着色室、桜沢駅送花双结局、日坂漫游、两张地图的网页初稿、同机位图像和短片、人物与剧情试验。Windows x64、Node 26.8.1、Chrome 159.0.8154.110、Intel UHD Graphics 770。触控来自 Chrome 模拟。
- **可以直接套用**　[晴空、暮色、月白](../../examples/character-style/presets/)和[部位绑定代码](../../examples/character-style/src/index.js)与地图解耦。自制角色、GLB、VRM、VRMA、换光与恢复原材质均有[检查记录](character-style/review.json)。[第三人称试验](../../lab/actors/src/thirdperson.js)也使用同一模块。当前效果是自有模型上的光影近似，未做 KKS 同角色复刻或同机位还原度评定。
- **仍须单独验收**　Unity 编辑器与 UnityGLTF（已单独测试 [C# 数据和几何](generation/csharp-probe.txt)）、目标显卡、手机实走、独立盲评和正式发布。候选中只有样本的项目保留原验收条件，表内标明缺口。

[汐的脸模与光影](character-style/shio-faces.png) · [GLB 回读及验证](character-style/shio.json) · [角色着色室桌面画面](character-style/desktop.png) · [手机视口](character-style/mobile.png) · [同帧对照](character-style/split.png) · [样例与许可](actors/provenance.md)

## 自动生成离手调还有多远

两版在相同机位能认出坡道和街道布局。自动版的树冠、花丛、路肩与道口细节明显较少。改一扇窗能检验局部校正，不足以拉近整条街的精细度。下表是本机各三轮、每轮 30 秒的中位数。短片按固定时刻取帧，帧率来自另外的[实走测量](generation/b5-perf.json)，不宜从几帧差别推断单窗修改让运行提速。

| 1440 × 900 | 平均 FPS 的中位数 | P95 帧间隔的中位数 | 58 米视点 |
|---|---:|---:|---|
| 手调参照 | 30.7 | 33.2 ms | [手调](generation/b5/stills/reference-middle-summer.webp) |
| 自动初稿 | 29.8 | 33.2 ms | [初稿](generation/b5/stills/auto-middle-summer.webp) |
| 单窗校正 | 31.8 | 31.8 ms | [校正](generation/b5/stills/repaired-middle-summer.webp) |

在[生成工程](../../generation/README.md)复查四个机位、两段镜头与校正记录。[独立评审说明](../../tools/preview/README.md)介绍匿名分发、逐帧打分和收齐后揭盲的操作。下表的编号打开对应的 GitHub Issue，代号打开本地工单全文，实测栏链接到代表性记录。部分 JSON 已将本机绝对目录改成项目相对路径。

## 日坂正式版的本地候选

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#21](https://github.com/bubbleofmoon/kanata/issues/21) [K7a](../tickets/active/K7a.md) | 原始 OSM 五节点连线长 92.545252 米。五节点格网高程与快照剖面最大差 5.67 厘米，沿路 186 点最大差约 17.5 厘米。 | [记录](sources/REPORT.md) |
| [#22](https://github.com/bubbleofmoon/kanata/issues/22) [K7b](../tickets/active/K7b.md) | 对照地形、轨道与 71 栋快照。百米圆内原始资料有 33 栋，缺有效属性高度的 1 栋单列。双轨及艺术化设施待核。 | [记录](production/k7b-data-check.json) |
| [#23](https://github.com/bubbleofmoon/kanata/issues/23) [K7c](../tickets/active/K7c.md) | 检查缺点、空格、断路与高度异常。两份干净目录及重复构建摘要一致。 | [记录](production/k7c-clean-rebuild.json) |
| [#24](https://github.com/bubbleofmoon/kanata/issues/24) [K8a](../tickets/active/K8a.md) | 断网检验地球定位、不同进入方式、取消、减少动态和失败恢复，落点一致。 | [记录](production/k8a-browser-run.json) |
| [#25](https://github.com/bubbleofmoon/kanata/issues/25) [K8b](../tickets/active/K8b.md) | 连续走停、转身、焦点丢失、首尾边界及反复进入已在浏览器检查。 | [记录](production/k8b-browser-run.json) |
| [#26](https://github.com/bubbleofmoon/kanata/issues/26) [K9a](../tickets/active/K9a.md) | 同一姿势切换白模与夏日。保留固定机位和相邻机位对照，素材语义见场景记录。 | [记录](production/k7-k9-browser-run.json) |
| [#27](https://github.com/bubbleofmoon/kanata/issues/27) [K9b](../tickets/active/K9b.md) | 已检查窗框、墙脚、花丛放置与异常规则。近景美术仍需人工查看。 | [记录](production/k9b-rule-and-model.json) |
| [#28](https://github.com/bubbleofmoon/kanata/issues/28) [K9c](../tickets/active/K9c.md) | 按道口时间线采集列车进出与遮挡帧。运动与海景观感待人工复核。 | [记录](production/k9c-crossing-timeline.json) |
| [#29](https://github.com/bubbleofmoon/kanata/issues/29) [K10a](../tickets/active/K10a.md) | 地图、沿线视点、键盘跳转与回到街景已跑通。 | [记录](production/k10a-browser-run.json) |
| [#30](https://github.com/bubbleofmoon/kanata/issues/30) [K10b](../tickets/active/K10b.md) | 模拟双指并行移动和转头、两种先后松手、旋屏和取消。待真机复测。 | [记录](production/k10b-browser-run.json) |
| [#31](https://github.com/bubbleofmoon/kanata/issues/31) [K11a](../tickets/active/K11a.md) | 低画质反复进入五次，离线访问和关闭 WebGL 后的提示与重试均有记录。 | [记录](production/k11a-browser-run.json) |
| [#32](https://github.com/bubbleofmoon/kanata/issues/32) [K11b](../tickets/active/K11b.md) | 核显高、低档均为 30.64 FPS，P95 分别 33.3 和 33.2 毫秒。缺少手机实走及人工画面结论。 | [记录](production/verification-status-matrix.json) |
| [#33](https://github.com/bubbleofmoon/kanata/issues/33) [K12a](../tickets/active/K12a.md) | 核对单页、干净复建、本机子路径与回滚演练。未改公开站点。 | [记录](production/k12a-rollback-preview.json) |
| [#34](https://github.com/bubbleofmoon/kanata/issues/34) [K12b](../tickets/active/K12b.md) | 停在发布检查。缺手机、人工评审、负责人确认与上线窗口，检查退出码为 3。 | [记录](production/k12b-release-gate.json) |

## 桜沢駅送花

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#35](https://github.com/bubbleofmoon/kanata/issues/35) [A1a](../tickets/active/A1a.md) | 柜台取花和唯一性已检查。隔窗、导览、界面隐藏与重复按键均不会误领。 | [记录](flower/state.json) |
| [#36](https://github.com/bubbleofmoon/kanata/issues/36) [A1b](../tickets/active/A1b.md) | 选长椅或站台，取消后可重新选，两条路线均可到达。 | [记录](flower/mobile-r1-pick-panel.png) |
| [#37](https://github.com/bubbleofmoon/kanata/issues/37) [A2a](../tickets/active/A2a.md) | 两封回信都可重读，找错人、连按和错过列车不会造成重复交付。 | [记录](flower/README.md) |
| [#38](https://github.com/bubbleofmoon/kanata/issues/38) [A2b](../tickets/active/A2b.md) | 键鼠和模拟触控各跑双结局及同页重玩。保留场景设置，真机另验。 | [记录](flower/browser.json) |

## 双地图与场景风格

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#39](https://github.com/bubbleofmoon/kanata/issues/39) [B1a](../tickets/active/B1a.md) | 日坂样楼已用 Node 导出、回读并核对方向和标高，Unity 待验。 | [记录](generation/b1-audit.json) |
| [#40](https://github.com/bubbleofmoon/kanata/issues/40) [B1b](../tickets/active/B1b.md) | 日坂 71 栋、地形和路线导出，白模沿坡步行与对象查询已回读。 | [记录](generation/browser-suite.json) |
| [#41](https://github.com/bubbleofmoon/kanata/issues/41) [B1c](../tickets/active/B1c.md) | 空输出重复构建，检查空间误差、失败输入与哈希。 | [记录](generation/b1-audit.json) |
| [#42](https://github.com/bubbleofmoon/kanata/issues/42) [B2a](../tickets/active/B2a.md) | 用相同比例规则转换内陆自绘对象图，含 6 栋楼和 4 个视点。 | [记录](generation/b2-audit.json) |
| [#43](https://github.com/bubbleofmoon/kanata/issues/43) [B2b](../tickets/active/B2b.md) | 旋转图纸、移动路口和删除建筑后，重算路线与对象归属。 | [记录](generation/b2-audit.json) |
| [#44](https://github.com/bubbleofmoon/kanata/issues/44) [B2c](../tickets/active/B2c.md) | 相邻两块双向穿越已检查。此处两块同时预载，按需卸载另见 C14。 | [记录](generation/browser-suite.json) |
| [#45](https://github.com/bubbleofmoon/kanata/issues/45) [B3a](../tickets/active/B3a.md) | 检查临街立面、短边、凹角和屋顶回退。45 栋未通过入口生成条件，仍需补坡地规则。 | [记录](generation/b3-audit.json) |
| [#46](https://github.com/bubbleofmoon/kanata/issues/46) [B3b](../tickets/active/B3b.md) | 独立改窗，正常重放、撤销、删楼或拆墙失效均有检查。Unity 重开待验。 | [记录](generation/b3-audit.json) |
| [#47](https://github.com/bubbleofmoon/kanata/issues/47) [B4a](../tickets/active/B4a.md) | 两张图共用模板。回读中性与套色 GLB，核对网格属性、变换和回退。 | [记录](generation/b4-audit.json) |
| [#48](https://github.com/bubbleofmoon/kanata/issues/48) [B4b](../tickets/active/B4b.md) | 切换地点、季节与还原或自由演绎。设计指定另存，缺依据不强加樱花。 | [记录](generation/browser-suite.json) |
| [#49](https://github.com/bubbleofmoon/kanata/issues/49) [B4c](../tickets/active/B4c.md) | 保留两张图的初稿及回退副本，检查初稿与校正版输出隔离。 | [记录](generation/verify-all.json) |
| [#50](https://github.com/bubbleofmoon/kanata/issues/50) [B5a](../tickets/active/B5a.md) | 四个固定视点、步行与过车已实拍，匿名图对与空表齐备。没有独立评分。 | [记录](generation/b5/capture-summary.json) |
| [#51](https://github.com/bubbleofmoon/kanata/issues/51) [B5b](../tickets/active/B5b.md) | 单窗调整仅影响目标，三版本分别做三次 30 秒实走。人工工时与画面分差未测。 | [记录](generation/b5-perf.json) |

## 候选 · 人物、动作和剧情

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#52](https://github.com/bubbleofmoon/kanata/issues/52) [C01](../tickets/candidates/C01.md) | 自制 24 关节乘客导出 GLB 与 VRM，回读骨架、表情和三套人物模板。角色为测试样件。 | [记录](character-style/passenger.json) |
| [#53](https://github.com/bubbleofmoon/kanata/issues/53) [C02](../tickets/candidates/C02.md) | 自制步态平地与坡道校正足滑。另测三个获准 VRMA，未把它们计入校正结果。 | [记录](actors/C02.json) |
| [#54](https://github.com/bubbleofmoon/kanata/issues/54) [C03](../tickets/candidates/C03.md) | 自制双人交花时序，检查中断、取消、重播。独立预演，车站仍沿用原乘客。 | [记录](actors/C03.json) |
| [#55](https://github.com/bubbleofmoon/kanata/issues/55) [C04](../tickets/candidates/C04.md) | 坡地、台阶、跟随镜头与触控已检查。独立第三人称页可导入着色室模板。 | [记录](actors/browser.json) |
| [#56](https://github.com/bubbleofmoon/kanata/issues/56) [C05](../tickets/candidates/C05.md) | 四套程序化路人配方和同屏样例。未运行 Unity UMA，设备预算待定。 | [记录](actors/C05.json) |
| [#57](https://github.com/bubbleofmoon/kanata/issues/57) [C06](../tickets/candidates/C06.md) | 自制剧情脚本、分支预检与离线预演。未运行 Ink 工具链。 | [记录](actors/C06.json) |
| [#58](https://github.com/bubbleofmoon/kanata/issues/58) [C07](../tickets/candidates/C07.md) | 独立存档实验检查重开、迁移、损坏和存储禁用。车站默认刷新仍重置。 | [记录](actors/story-browser.json) |

## 候选 · 影像、数据和植被

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#59](https://github.com/bubbleofmoon/kanata/issues/59) [C08](../tickets/candidates/C08.md) | 从自制栅格恢复路口，校正后检查拓扑和比例。未处理任意商业地图截图。 | [记录](geodata/C08.json) |
| [#60](https://github.com/bubbleofmoon/kanata/issues/60) [C09](../tickets/candidates/C09.md) | 自制图层测试外，另核对真实神奈川正射图与高程。缺独立控制点和地表模型。 | [记录](sources/data/ortho.json) |
| [#61](https://github.com/bubbleofmoon/kanata/issues/61) [C10](../tickets/candidates/C10.md) | 合成立体像对测试视差、空洞与误差。缺外部卫星像对与独立检核点。 | [记录](geodata/C10.json) |
| [#62](https://github.com/bubbleofmoon/kanata/issues/62) [C11](../tickets/candidates/C11.md) | 北坡合格视角组为零，按停止条件留存覆盖核查，无立面重建结果。 | [记录](geodata/C11.json) |
| [#63](https://github.com/bubbleofmoon/kanata/issues/63) [C12](../tickets/candidates/C12.md) | 解析原始 CityGML 单幅 662 栋，快照 71 个来源 ID 全部命中。另有语义样本，外部纹理未取得。 | [记录](sources/data/buildings.json) |
| [#64](https://github.com/bubbleofmoon/kanata/issues/64) [C13](../tickets/candidates/C13.md) | 用模拟样区试换图。缺第二个真实地区的可用输入，跨地区验收未完成。 | [记录](geodata/C13.json) |
| [#65](https://github.com/bubbleofmoon/kanata/issues/65) [C14](../tickets/candidates/C14.md) | 五块 240 米自制路线试加载、卸载和失败恢复。延迟模拟，未做整城与目标设备预算测试。 | [记录](geodata/C14.json) |
| [#66](https://github.com/bubbleofmoon/kanata/issues/66) [C15](../tickets/candidates/C15.md) | 自制两种树形、两树龄和近远层级。检查花期与落瓣联动。缺当地树种资料和 Unity MTree 实测。 | [记录](geodata/C15.json) |

## 候选 · 展示、动作筛选和预演

| 工单 | 试制结果与限制 | 实测 |
|---|---|---|
| [#67](https://github.com/bubbleofmoon/kanata/issues/67) [C16](../tickets/candidates/C16.md) | 离线复拍自制样件，另用真实 Orbit GLB 跑 Idle、Wave、Idle，逐段各取 60 帧。 | [记录](character-style/clip-review.json) |
| [#68](https://github.com/bubbleofmoon/kanata/issues/68) [C17](../tickets/candidates/C17.md) | 合成混合轨道样件已筛选和回读。未在 Blender 重导 DeepFish，未交付其资产。 | [记录](actors/C17.json) |
| [#69](https://github.com/bubbleofmoon/kanata/issues/69) [C18](../tickets/candidates/C18.md) | 本地机位和米制标尺已预演。没有获准的 MMD 角色和动作组合，未上传或使用在线工作室。 | [记录](actors/C18.json) |
