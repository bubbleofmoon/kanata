# 彼方 · 工单索引

保留原有的两份规格和 13 张工单，细分为 **31 张可单独验收的子任务**。另有 **18 张后续候选**。此处同步截至 2026-12-22 的工单正文、直接前置和标签。进度以 [GitHub Issues](https://github.com/bubbleofmoon/kanata/issues) 为准。[本地试制记录](../evidence/README.md)另列 49 张执行项的实际证据、替代输入和待验内容。

[本轮已验收与未结项](verification.md) · [地图转换与自动套用风格](#maps) · [送花委托](#flowers) · [日坂正式版](#production) · [后续候选](#candidates) · [ADR、用户故事与验收对照](coverage.md)

## 各条线的起始工单

| 工作 | 首张子任务 | 第一次能检查什么 |
|---|---|---|
| 双地图生成 | [B1a #39](https://github.com/bubbleofmoon/kanata/issues/39) | 在 Unity 重开一栋凹角楼，导出 GLB 和说明，再由 Three.js 断网回读。 |
| 樱花车站 | [A1a #35](https://github.com/bubbleofmoon/kanata/issues/35) | 从街口走到柜台取花，验证隔窗、导览和连按都不会误领。 |
| 日坂正式版 | [K7a #21](https://github.com/bubbleofmoon/kanata/issues/21) | 从原始道路与高程资料复建五点路线，检查可追溯性。 |

三条线可各自开始。字母编号打开仓库中的工单副本，数字编号打开 GitHub。前置写父工单时，要看该父工单的整体结果。仅完成其中一张子任务不能解除其他任务的依赖。

执行时核对当前单、父工单、评论和原生依赖。交付时按验收项附版本、复现步骤、实际结果和证据，失败或缺测要写明原因。父工单另按原范围验收。`ready-for-agent` 表示范围已明确，实际启动时间由负责人决定。

**怎么用复用建议**　送花、双地图和后续候选的正文均列出可复用的工具、素材或方法。按当前输入只试需要的部分，记录来源、实际版本、授权、适配和回退。参考实现不增加前置，验收仍看工单原有的可见结果。

<a id="maps"></a>

## 双地图生成与自动套用风格（13 张）

[试验规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) · [生成与盲评计划](../pilot/generation-plan.md) · [显卡机交接](../pilot/handoff.md)

**转换地图**　Unity 在制作阶段读取镰仓的道路、地形与建筑，或带比例的自绘对象图。用同一入口生成可编辑基础模型，导出标准材质 GLB 和独立说明。Three.js 离线加载后可以行走。首轮验证两块接缝。

**套用风格**　制作者选模板、布景模式和季节。程序按地物与部位套画风，按当地依据和创作指定选景。只换画风不重建地图、不增删树木。还原模式保留未知，自由演绎模式允许可撤销的补景。

**验证自动化**　改图重建须跟着输入变化，空输出复建须保持布局。两图使用同一版规则，封存未经手修的初稿。只有日坂与新版手调参照做同机位盲评。几何、画面、工时和网页性能分开报告。

| 子任务 | GitHub | 父工单 | 直接前置 | 可验收的结果 |
|---|---|---|---|---|
| [B1a 从日坂快照导出一栋带坐标的样楼](active/B1a.md) | [#39](https://github.com/bubbleofmoon/kanata/issues/39) | [#16](https://github.com/bubbleofmoon/kanata/issues/16) | 无 | 在 Unity 重开一个凹角建筑，导出 GLB 及来源说明，网页独立回读。 |
| [B1b 导出整条日坂并沿白模走到道口](active/B1b.md) | [#40](https://github.com/bubbleofmoon/kanata/issues/40) | [#16](https://github.com/bubbleofmoon/kanata/issues/16) | [B1a](active/B1a.md) [#39](https://github.com/bubbleofmoon/kanata/issues/39) | 保留 71 栋、坡道、支路、铁路和海岸，五视点可走可停。 |
| [B1c 从空输出再建并定位空间误差](active/B1c.md) | [#41](https://github.com/bubbleofmoon/kanata/issues/41) | [#16](https://github.com/bubbleofmoon/kanata/issues/16) | [B1b](active/B1b.md) [#40](https://github.com/bubbleofmoon/kanata/issues/40) | 核对 2,001 点、187 条路面射线及缺失输入，形成可复跑基线。 |
| [B2a 输入一张自绘的内陆弯路图](active/B2a.md) | [#42](https://github.com/bubbleofmoon/kanata/issues/42) | [#17](https://github.com/bubbleofmoon/kanata/issues/17) | [#16](https://github.com/bubbleofmoon/kanata/issues/16) | 同一生成程序读取比例与有序路网，输出可编辑模型和可走网页。 |
| [B2b 转图、挪路口、删楼再复查](active/B2b.md) | [#43](https://github.com/bubbleofmoon/kanata/issues/43) | [#17](https://github.com/bubbleofmoon/kanata/issues/17) | [B2a](active/B2a.md) [#42](https://github.com/bubbleofmoon/kanata/issues/42) | 逆变换对照街心和开口，删楼不留悬空附属物，缺比例或断路有诊断。 |
| [B2c 双向走过相邻两块的交界](active/B2c.md) | [#44](https://github.com/bubbleofmoon/kanata/issues/44) | [#17](https://github.com/bubbleofmoon/kanata/issues/17) | [B2a](active/B2a.md) [#42](https://github.com/bubbleofmoon/kanata/issues/42) | 同图整包与分块对照，验证地面、碰撞、地物归属和回望。 |
| [B3a 在不规则建筑上生成临街细节](active/B3a.md) | [#45](https://github.com/bubbleofmoon/kanata/issues/45) | [#18](https://github.com/bubbleofmoon/kanata/issues/18) | [#16](https://github.com/bubbleofmoon/kanata/issues/16) | 保住短边、凹角和屋顶，按需复用门窗构件并保留素墙回退。 |
| [B3b 改一扇窗，重开、撤销并处理失效校正](active/B3b.md) | [#46](https://github.com/bubbleofmoon/kanata/issues/46) | [#18](https://github.com/bubbleofmoon/kanata/issues/18) | [B3a](active/B3a.md) [#45](https://github.com/bubbleofmoon/kanata/issues/45) | 网页回读能找到同一部位，删掉目标能定位过期覆盖。 |
| [B4a 两张图共用画风，独立回读标准材质](active/B4a.md) | [#47](https://github.com/bubbleofmoon/kanata/issues/47) | [#19](https://github.com/bubbleofmoon/kanata/issues/19) | [#17](https://github.com/bubbleofmoon/kanata/issues/17)、[#18](https://github.com/bubbleofmoon/kanata/issues/18) | 核对颜色与玻璃后同机位切白模，保持相机和已有地物。 |
| [B4b 按地点与季节切换还原和自由演绎](active/B4b.md) | [#48](https://github.com/bubbleofmoon/kanata/issues/48) | [#19](https://github.com/bubbleofmoon/kanata/issues/19) | [B4a](active/B4a.md) [#47](https://github.com/bubbleofmoon/kanata/issues/47) | 无依据不补学校、铁路或樱花，有指定花木时按花期联动。 |
| [B4c 封存两图未经手修的可玩初稿](active/B4c.md) | [#49](https://github.com/bubbleofmoon/kanata/issues/49) | [#19](https://github.com/bubbleofmoon/kanata/issues/19) | [B4b](active/B4b.md) [#48](https://github.com/bubbleofmoon/kanata/issues/48) | 冻结种子与资产，两次从空输出重建，留下可核对的初稿和耗时。 |
| [B5a 盲评四个视点与两段连续镜头](active/B5a.md) | [#50](https://github.com/bubbleofmoon/kanata/issues/50) | [#20](https://github.com/bubbleofmoon/kanata/issues/20) | [#19](https://github.com/bubbleofmoon/kanata/issues/19) | 隐藏版本身份，在相同题材下逐项评分，区分自检与独立评审。 |
| [B5b 只修一处并核算制作和运行代价](active/B5b.md) | [#51](https://github.com/bubbleofmoon/kanata/issues/51) | [#20](https://github.com/bubbleofmoon/kanata/issues/20) | [B5a](active/B5a.md) [#50](https://github.com/bubbleofmoon/kanata/issues/50) | 复拍对照，报告规则改动与手修的差别、各版本三次性能和结论。 |

<a id="flowers"></a>

## 樱花车站送花委托（4 张）

[试验规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) · [任务设计](../pilot/flower-plan.md) · [显卡机交接](../pilot/handoff.md)

复用现有第一人称场景和乘客。取花、选人、交付都由玩家主动操作。长椅和站台各有一条路线与一封回信。允许同页重玩，刷新重置。角色建模、动作库和长期存档均可独立评估。

| 子任务 | GitHub | 父工单 | 直接前置 | 可验收的结果 |
|---|---|---|---|---|
| [A1a 进花店主动领取唯一花束](active/A1a.md) | [#35](https://github.com/bubbleofmoon/kanata/issues/35) | [#14](https://github.com/bubbleofmoon/kanata/issues/14) | 无 | 在柜台前用键鼠或触屏取花，防止隔窗、导览、连按误领。 |
| [A1b 选一位乘客，沿不同路线找到对方](active/A1b.md) | [#36](https://github.com/bubbleofmoon/kanata/issues/36) | [#14](https://github.com/bubbleofmoon/kanata/issues/14) | [A1a](active/A1a.md) [#35](https://github.com/bubbleofmoon/kanata/issues/35) | 取消可续选，选定后长椅、站台各能走到，走错有人物提示。 |
| [A2a 正确交付一次并重读对应回信](active/A2a.md) | [#37](https://github.com/bubbleofmoon/kanata/issues/37) | [#15](https://github.com/bubbleofmoon/kanata/issues/15) | [#14](https://github.com/bubbleofmoon/kanata/issues/14) | 两条路线各走一轮，认错人、错过列车或重播都不丢花且不重复交付。 |
| [A2b 在同一页面重新送花，复测两种输入](active/A2b.md) | [#38](https://github.com/bubbleofmoon/kanata/issues/38) | [#15](https://github.com/bubbleofmoon/kanata/issues/15) | [A2a](active/A2a.md) [#37](https://github.com/bubbleofmoon/kanata/issues/37) | 重玩清空任务，保留场景设置，断网键鼠和双指模拟可走完双结局。 |

<a id="production"></a>

## 日坂正式版（14 张）

[正式规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) · [实施计划](../plan.md) · [agy 交接](../agy.md)

按真实来源重建日坂。固定机位之外还要走动与回望。真机和人工美术结论均须留证，缺失时保持验收单开启。发布演练与替换线上版本分开，实际发布另需负责人确认。样片试验不抵扣正式验收。

| 子任务 | GitHub | 父工单 | 直接前置 | 可验收的结果 |
|---|---|---|---|---|
| [K7a 从来源重建路线与高程剖面](active/K7a.md) | [#21](https://github.com/bubbleofmoon/kanata/issues/21) | [#7](https://github.com/bubbleofmoon/kanata/issues/7) | 无 | 输入版本化道路和格网，得到可独立查看的五点路线、坡度和署名。 |
| [K7b 沿白模检查建筑、地形和铁路](active/K7b.md) | [#22](https://github.com/bubbleofmoon/kanata/issues/22) | [#7](https://github.com/bubbleofmoon/kanata/issues/7) | [K7a](active/K7a.md) [#21](https://github.com/bubbleofmoon/kanata/issues/21) | 独立读入建筑及轨道，在四个机位核对脚下高度、坡面与遮挡。 |
| [K7c 拒收坏数据并在干净环境复建](active/K7c.md) | [#23](https://github.com/bubbleofmoon/kanata/issues/23) | [#7](https://github.com/bubbleofmoon/kanata/issues/7) | [K7b](active/K7b.md) [#22](https://github.com/bubbleofmoon/kanata/issues/22) | 分别注入断路、坏楼高、缺面、缺许可，能定位问题并重建可信白模。 |
| [K8a 从地球定位、飞入或取消](active/K8a.md) | [#24](https://github.com/bubbleofmoon/kanata/issues/24) | [#8](https://github.com/bubbleofmoon/kanata/issues/8) | [#7](https://github.com/bubbleofmoon/kanata/issues/7) | 点击和缩放都能抵达白模，取消后可重试，减少动态偏好生效。 |
| [K8b 连续走停、转身并反复返回](active/K8b.md) | [#25](https://github.com/bubbleofmoon/kanata/issues/25) | [#8](https://github.com/bubbleofmoon/kanata/issues/8) | [K8a](active/K8a.md) [#24](https://github.com/bubbleofmoon/kanata/issues/24) | 在节点之间观察视差，失焦即停，反复进出不叠加输入与场景。 |
| [K9a 同机位切换白模与夏日并追溯材质](active/K9a.md) | [#26](https://github.com/bubbleofmoon/kanata/issues/26) | [#9](https://github.com/bubbleofmoon/kanata/issues/9) | [#7](https://github.com/bubbleofmoon/kanata/issues/7) | 同一地物可查来源和人工覆盖，换材质不改变相机和几何。 |
| [K9b 走近墙脚、窗框和花丛再回望](active/K9b.md) | [#27](https://github.com/bubbleofmoon/kanata/issues/27) | [#9](https://github.com/bubbleofmoon/kanata/issues/9) | [K9a](active/K9a.md) [#26](https://github.com/bubbleofmoon/kanata/issues/26) | 先检查 53–63 米近景，再把通过的规则用于全线，重建保留校正。 |
| [K9c 在道口看电车穿过海景](active/K9c.md) | [#28](https://github.com/bubbleofmoon/kanata/issues/28) | [#9](https://github.com/bubbleofmoon/kanata/issues/9) | [K9a](active/K9a.md) [#26](https://github.com/bubbleofmoon/kanata/issues/26) | 沿轨过车，检查杆件、车窗和海面的遮挡与四机位风格稳定。 |
| [K10a 在地图与沿线视点间连续切换](active/K10a.md) | [#29](https://github.com/bubbleofmoon/kanata/issues/29) | [#10](https://github.com/bubbleofmoon/kanata/issues/10) | [#8](https://github.com/bubbleofmoon/kanata/issues/8) | 五点跳转、里程、方向和边界一致，能从中途继续行走。 |
| [K10b 用双指或纯键盘完整漫游](active/K10b.md) | [#30](https://github.com/bubbleofmoon/kanata/issues/30) | [#10](https://github.com/bubbleofmoon/kanata/issues/10) | [K10a](active/K10a.md) [#29](https://github.com/bubbleofmoon/kanata/issues/29) | 两种输入都可进出、行走与跳转，帮助、焦点、来源入口清楚。 |
| [K11a 集成街景在弱设备上可用或明确提示](active/K11a.md) | [#31](https://github.com/bubbleofmoon/kanata/issues/31) | [#11](https://github.com/bubbleofmoon/kanata/issues/11) | [#9](https://github.com/bubbleofmoon/kanata/issues/9)、[#10](https://github.com/bubbleofmoon/kanata/issues/10) | 在同一候选版检查四机位、降档、无 WebGL 2 和中断恢复。 |
| [K11b 记录桌面与真机实走并取得美术结论](active/K11b.md) | [#32](https://github.com/bubbleofmoon/kanata/issues/32) | [#11](https://github.com/bubbleofmoon/kanata/issues/11) | [K11a](active/K11a.md) [#31](https://github.com/bubbleofmoon/kanata/issues/31) | 同场测帧间隔和包体，按真实证据给出通过、未达标或待测。 |
| [K12a 干净构建、离线预览并演练回滚](active/K12a.md) | [#33](https://github.com/bubbleofmoon/kanata/issues/33) | [#12](https://github.com/bubbleofmoon/kanata/issues/12) | [#11](https://github.com/bubbleofmoon/kanata/issues/11) | 核对署名与制品，预览恢复上一可用版，保留发布前证据。 |
| [K12b 获准后发布并验证线上线下一致](active/K12b.md) | [#34](https://github.com/bubbleofmoon/kanata/issues/34) | [#12](https://github.com/bubbleofmoon/kanata/issues/12) | [K12a](active/K12a.md) [#33](https://github.com/bubbleofmoon/kanata/issues/33) | 核验公开子路径、摘要和完整漫游，异常时恢复并回测。 |

<a id="candidates"></a>

## 后续候选（18 张）

全部使用 `needs-triage`，不挂父工单，不阻塞现有路线。每张写明启动条件、最小试验、验收证据和停止条件。优先顺序表示先评估哪些问题，不构成依赖。

优先用现有授权角色验证动作，再看原创角色。地图方向先核对正射图与高程，街景先查覆盖。点击编号查看候选的具体试验。

| 评估顺序 | 本地候选 | GitHub | 第一次要验证什么 |
|---|---|---|---|
| 优先 1 | [C02 让同一角色待机、行走与停步，核对足滑](candidates/C02.md) | [#53](https://github.com/bubbleofmoon/kanata/issues/53) | 先用授权角色回读 VRMA，量两脚着地期的滑动和坡面误差。 |
| 优先 2 | [C01 原创角色从设定到网页可验的蒙皮模型](candidates/C01.md) | [#52](https://github.com/bubbleofmoon/kanata/issues/52) | 一个原创角色的 VRM 和 GLB，核对关节、表情、穿插与制作工时。 |
| 优先 3 | [C09 用正射影像和高程栅格补齐地物信息](candidates/C09.md) | [#60](https://github.com/bubbleofmoon/kanata/issues/60) | 先验平面配准，再看表面与裸地高程之差是否补足楼高。 |
| 优先 4 | [C11 从授权街景或自采多视图重建一段立面](candidates/C11.md) | [#62](https://github.com/bubbleofmoon/kanata/issues/62) | 先核覆盖和视差，条件合适再做一面墙并以留出视角检验。 |
| 人物与动作 | [C03 制作一次交花与接花的双人表演](candidates/C03.md) | [#54](https://github.com/bubbleofmoon/kanata/issues/54) | 双人交接一束花，中断和重播不能重复交付。 |
| 人物与动作 | [C04 在坡道和台阶试第三人称操控与跟随镜头](candidates/C04.md) | [#55](https://github.com/bubbleofmoon/kanata/issues/55) | 验证坡面与台阶的通行、镜头避障、第一人称回退。 |
| 人物与动作 | [C05 复用少量路人外观并测同屏代价](candidates/C05.md) | [#56](https://github.com/bubbleofmoon/kanata/issues/56) | 复用少量外观配方，比较单人与多人开销。 |
| 剧情与进度 | [C06 让编剧独立预演两条有后果的分支](candidates/C06.md) | [#57](https://github.com/bubbleofmoon/kanata/issues/57) | 编剧改一句话和一个条件，比较两条结局及错误跳转。 |
| 剧情与进度 | [C07 跨会话续玩并验证旧存档迁移](candidates/C07.md) | [#58](https://github.com/bubbleofmoon/kanata/issues/58) | 恢复选人前后与交付后的进度，验证旧档、坏档和无法存储。 |
| 影像与地图 | [C08 从授权截图或手绘图片提取可编辑路口](candidates/C08.md) | [#59](https://github.com/bubbleofmoon/kanata/issues/59) | 和人工描图对比，核对比例、道路连接与修线时间。 |
| 影像与地图 | [C10 用立体卫星影像估计地表并独立核验](candidates/C10.md) | [#61](https://github.com/bubbleofmoon/kanata/issues/61) | 需要授权立体影像对、相机参数和独立高程检查点。 |
| 影像与地图 | [C12 直接接收既有城市模型并保留语义](candidates/C12.md) | [#63](https://github.com/bubbleofmoon/kanata/issues/63) | 在一栋楼上试源标识映射、重复去除、编辑与网页回读。 |
| 规模与地域 | [C13 在第二个真实地区复测转换和当地布景](candidates/C13.md) | [#64](https://github.com/bubbleofmoon/kanata/issues/64) | 共用生成器验证另一真实街区，记录缺资料和地域误配。 |
| 规模与地域 | [C14 按需加载并卸载多块场景，核对远近切换](candidates/C14.md) | [#65](https://github.com/bubbleofmoon/kanata/issues/65) | 比较整包、预载与按需加载，测往返、失败、内存及帧间隔。 |
| 规模与地域 | [C15 制作有树种与树龄差异的可复用植被库](candidates/C15.md) | [#66](https://github.com/bubbleofmoon/kanata/issues/66) | 两类树形配合树龄、近远切换和花期，核对位置和绘制代价。 |
| 展示与回读 | [C16 用 Orbit 在离线展示台回读带动作的 GLB 并复拍同一时刻](candidates/C16.md) | [#67](https://github.com/bubbleofmoon/kanata/issues/67) | 离线展示台回读带动画的 GLB，复拍同一时刻。 |
| 素材与动作 | [C17 从 DeepFish 混合素材中单独导出获准的角色和基础动作](candidates/C17.md) | [#68](https://github.com/bubbleofmoon/kanata/issues/68) | 按动作名筛选后重导，核对实际文件中没有借用舞蹈或音频。 |
| 镜头预演 | [C18 用自有 MMD 角色在 GLB 舞台预演镜头并复核尺度](candidates/C18.md) | [#69](https://github.com/bubbleofmoon/kanata/issues/69) | 有合适的 MMD 素材时，以 GLB 作舞台预演，检查机位和尺度。 |

[调研资料与上游候选](../research/README.md) · [GitHub 待评估列表](https://github.com/bubbleofmoon/kanata/issues?q=is%3Aissue%20is%3Aopen%20label%3Aneeds-triage)
