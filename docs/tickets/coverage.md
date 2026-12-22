# 需求与验收对照

[返回工单索引](README.md) · [术语表](../../GLOSSARY.md) · [日坂正式规格](../spec.md) · [双线试验规格](../pilot/spec.md)

本页把 4 份已采纳的架构决策、45 条用户故事和 13 张原工单的 65 项验收逐条对应到子任务。编号沿用发布工单时的顺序。列出负责验证的任务只表示已安排覆盖，结果须在实施后另附证据。候选单不计入覆盖。

| 规格 | 原工单 | 用户故事 | 原验收项 | 细分任务 |
|---|---|---|---|---|
| [#6](https://github.com/bubbleofmoon/kanata/issues/6) | [#7](#p7)、[#8](#p8)、[#9](#p9)、[#10](#p10)、[#11](#p11)、[#12](#p12) | [18 条](#s6) | 26 项 | 14 张 |
| [#13](https://github.com/bubbleofmoon/kanata/issues/13) | [#14](#p14)、[#15](#p15)、[#16](#p16)、[#17](#p17)、[#18](#p18)、[#19](#p19)、[#20](#p20) | [27 条](#s13) | 39 项 | 17 张 |

## 决策与实际检查

### [ADR 0002 · 沿同一三维场景行走](../adr/0002-live-geometry.md)

在两个视点之间停下，近处墙角先挡住后景。转头后同一地物仍在原位。用固定机位和连续走动同时核验。

- 日坂正式版　[K7b #22](active/K7b.md)、[K7c #23](active/K7c.md)、[K8a #24](active/K8a.md)、[K8b #25](active/K8b.md)、[K9a #26](active/K9a.md)、[K9b #27](active/K9b.md)、[K9c #28](active/K9c.md)、[K10a #29](active/K10a.md)、[K10b #30](active/K10b.md)、[K11a #31](active/K11a.md)、[K11b #32](active/K11b.md)、[K12b #34](active/K12b.md)
- 送花委托　[A1a #35](active/A1a.md)、[A1b #36](active/A1b.md)、[A2a #37](active/A2a.md)、[A2b #38](active/A2b.md)
- 双地图试验　[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md)、[B3a #45](active/B3a.md)、[B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B5a #50](active/B5a.md)、[B5b #51](active/B5b.md)

### [ADR 0003 · 以独立地理数据层承载街区](../adr/0003-data-boundaries.md)

道路、建筑、地形、材质和人工校正能分别查到来源、单位、推断与许可。用缺来源、坏楼高和删掉目标的副本核验。

- 日坂正式版　[K7a #21](active/K7a.md)、[K7b #22](active/K7b.md)、[K7c #23](active/K7c.md)、[K9a #26](active/K9a.md)、[K9b #27](active/K9b.md)、[K9c #28](active/K9c.md)、[K10a #29](active/K10a.md)、[K10b #30](active/K10b.md)、[K11a #31](active/K11a.md)、[K12a #33](active/K12a.md)、[K12b #34](active/K12b.md)
- 双地图试验　[B1a #39](active/B1a.md)、[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md)、[B3a #45](active/B3a.md)、[B3b #46](active/B3b.md)、[B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md)、[B5b #51](active/B5b.md)

### [ADR 0004 · 在制作阶段转换地图，独立套用风格模板](../adr/0004-map-and-style.md)

两份地图共用生成入口，改路口后重新生成才改变布局。原地换画风保持几何与植株位置，只有布景规则或季节改变当地表现。

- 双地图试验　[B1a #39](active/B1a.md)、[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md)、[B3a #45](active/B3a.md)、[B3b #46](active/B3b.md)、[B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md)、[B5a #50](active/B5a.md)、[B5b #51](active/B5b.md)

### [ADR 0005 · Unity 用于制作，Three.js 用于游玩](../adr/0005-unity-authoring-three-viewer.md)

制作端能重开和编辑。标准材质 GLB 与独立说明离开 Unity 仍能查建筑、走路线和切画风。比较方向、尺度、高程、材质与耗时。

- 双地图试验　[B1a #39](active/B1a.md)、[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B2c #44](active/B2c.md)、[B3a #45](active/B3a.md)、[B3b #46](active/B3b.md)、[B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md)、[B5a #50](active/B5a.md)、[B5b #51](active/B5b.md)

## 验收时容易混淆的边界

| 情形 | 证据如何使用 |
|---|---|
| 日坂真实来源与试验快照 | 正式版 [K7c #23](https://github.com/bubbleofmoon/kanata/issues/23) 回查被裁剪掉的节点、异常和许可。[B1c #41](https://github.com/bubbleofmoon/kanata/issues/41) 的 2,001 点和 187 处检查只衡量转换相对已有快照的误差。 |
| 白模、画风与当地布景 | [B4a #47](https://github.com/bubbleofmoon/kanata/issues/47) 验换画风不动几何。[B4b #48](https://github.com/bubbleofmoon/kanata/issues/48) 验地物依据、自由演绎和花期。[B4c #49](https://github.com/bubbleofmoon/kanata/issues/49) 要求可重复生成未手修的初稿。 |
| 自绘图与图像识别 | [B2a #42](https://github.com/bubbleofmoon/kanata/issues/42) 读取带尺度的对象图。纯像素截图、正射影像、卫星立体像对和授权街景分别在 [C08](candidates/C08.md) [#59](https://github.com/bubbleofmoon/kanata/issues/59)、[C09](candidates/C09.md) [#60](https://github.com/bubbleofmoon/kanata/issues/60)、[C10](candidates/C10.md) [#61](https://github.com/bubbleofmoon/kanata/issues/61)、[C11](candidates/C11.md) [#62](https://github.com/bubbleofmoon/kanata/issues/62) 评估。 |
| 分块边界与大地图 | [B2c #44](https://github.com/bubbleofmoon/kanata/issues/44) 允许预载两个相邻块。加载、卸载、多块往返和内存峰值留在 [C14 #65](https://github.com/bubbleofmoon/kanata/issues/65)。 |
| 送花任务与新人物 | [A1a #35](https://github.com/bubbleofmoon/kanata/issues/35) 复用原有乘客和碰撞，[A2b #38](https://github.com/bubbleofmoon/kanata/issues/38) 验同页重玩。原创人物、动作和存档单独评估，任务不得作为风格模板的一部分导入其他地点。 |
| 美术对照与正式发布 | [B5a #50](https://github.com/bubbleofmoon/kanata/issues/50) 缺独立评审时只交自检，[B5b #51](https://github.com/bubbleofmoon/kanata/issues/51) 允许初稿落后或报告未测项。[K11b #32](https://github.com/bubbleofmoon/kanata/issues/32) 缺真机或人工美术结论要保持开启。[K12b #34](https://github.com/bubbleofmoon/kanata/issues/34) 另需负责人发布确认。 |

<a id="s6"></a>

## 日坂正式版的用户故事

[本地规格](../spec.md) · [GitHub #6](https://github.com/bubbleofmoon/kanata/issues/6)

| 序号 | 用户故事 | 验证任务 |
|---|---|---|
| 1 | 作为访客，我想打开公开链接就看到地球与镰仓的标记，免去登录和输入密钥。 | [K8a #24](active/K8a.md)、[K12a #33](active/K12a.md)、[K12b #34](active/K12b.md) |
| 2 | 作为探索者，我想拖动、缩放并一键找回镰仓，避免迷失。 | [K8a #24](active/K8a.md) |
| 3 | 作为探索者，我想看见镜头从地球切到街区上空再落到路面，理解自己抵达的位置。 | [K8a #24](active/K8a.md) |
| 4 | 作为玩家，我想按住前进或后退在日坂的任意位置停下，观察近处电线杆与远处海面的相对移动。 | [K8b #25](active/K8b.md)、[K10a #29](active/K10a.md)、[K12b #34](active/K12b.md) |
| 5 | 作为玩家，我想水平转头一周、上下观察再回正，让同一栋建筑始终留在同一位置。 | [K7b #22](active/K7b.md)、[K8b #25](active/K8b.md)、[K9b #27](active/K9b.md)、[K12b #34](active/K12b.md) |
| 6 | 作为玩家，我想从路边标志、轨道、电车和海面辨认镰仓，看到晴天的通透感与阴影层次。 | [K9b #27](active/K9b.md)、[K9c #28](active/K9c.md)、[K11a #31](active/K11a.md) |
| 7 | 作为玩家，我希望抵达路线边界时自然停住，避免越过道口进入未建模区域。 | [K8b #25](active/K8b.md) |
| 8 | 作为玩家，我想在小地图确认当前位置、朝向和剩余路段，点选沿路视点后继续走。 | [K10a #29](active/K10a.md)、[K10b #30](active/K10b.md)、[K12b #34](active/K12b.md) |
| 9 | 作为玩家，我想在任意位置切换白模和动画风格，几何与相机保持一致。 | [K9a #26](active/K9a.md)、[K9c #28](active/K9c.md)、[K11a #31](active/K11a.md)、[K12b #34](active/K12b.md) |
| 10 | 作为手机用户，我希望一只手拖动环看、另一只手长按移动，松开后立即停下。 | [K10b #30](active/K10b.md)、[K11b #32](active/K11b.md) |
| 11 | 作为键盘用户，我希望无需鼠标也能进入、走动、回正和退出。 | [K10a #29](active/K10a.md)、[K10b #30](active/K10b.md)、[K12b #34](active/K12b.md) |
| 12 | 作为游客，我希望回到地球后可以再次出发，重复操作不会叠加场景。 | [K8a #24](active/K8a.md)、[K8b #25](active/K8b.md)、[K11a #31](active/K11a.md)、[K12b #34](active/K12b.md) |
| 13 | 作为硬件受限的用户，我希望在图形功能不可用时看到明确提示，在较低画质下仍能走动。 | [K11a #31](active/K11a.md)、[K11b #32](active/K11b.md) |
| 14 | 作为创作者，我希望看清哪些来自地图和官方建筑、哪些属于演绎，了解素材、代码和商业授权边界。 | [K7c #23](active/K7c.md)、[K9a #26](active/K9a.md)、[K9c #28](active/K9c.md)、[K10b #30](active/K10b.md)、[K12a #33](active/K12a.md)、[K12b #34](active/K12b.md) |
| 15 | 作为维护者，我希望能从指定公开快照重建局部场景，缺高度、缺面、异常建筑与许可不明时都有可核对的记录。 | [K7a #21](active/K7a.md)、[K7b #22](active/K7b.md)、[K7c #23](active/K7c.md)、[K12a #33](active/K12a.md) |
| 16 | 作为美术，我希望改一条屋顶或植被规则后重建场景，仍保留已校正的地标。 | [K9a #26](active/K9a.md)、[K9b #27](active/K9b.md)、[K9c #28](active/K9c.md) |
| 17 | 作为未来引擎开发者，我希望单独读取以米计的几何、路径、视点和材质类别，避免重做定位。 | [K7a #21](active/K7a.md)、[K7b #22](active/K7b.md)、[K7c #23](active/K7c.md)、[K9a #26](active/K9a.md)、[K9c #28](active/K9c.md) |
| 18 | 作为项目负责人，我希望逐项查到测试证据和提交，明确哪些已验证，哪些仍在试验。 | [K7c #23](active/K7c.md)、[K11b #32](active/K11b.md)、[K12a #33](active/K12a.md)、[K12b #34](active/K12b.md) |

<a id="s13"></a>

## 送花与双地图试验的用户故事

[本地规格](../pilot/spec.md) · [GitHub #13](https://github.com/bubbleofmoon/kanata/issues/13)

| 序号 | 用户故事 | 验证任务 |
|---|---|---|
| 1 | 作为初次到访的玩家，我想在街口知道可以去原田花店取花，以便有一个自然的探索目标。 | [A1a #35](active/A1a.md) |
| 2 | 作为玩家，我想在柜台前主动取花，以便路过、转头或观看导览时仍然可以自由浏览。 | [A1a #35](active/A1a.md) |
| 3 | 作为玩家，我想看到手上是否有花，以便反复进出花店时知道自己有没有漏掉步骤。 | [A1a #35](active/A1a.md)、[A1b #36](active/A1b.md) |
| 4 | 作为玩家，我想在选择前知道两位收花人的处境和位置，以便做出有意义的决定。 | [A1b #36](active/A1b.md) |
| 5 | 作为玩家，我想暂时收起选择框，之后继续选择，以便先看看周围。 | [A1b #36](active/A1b.md) |
| 6 | 作为玩家，我想沿既有道路走到长椅，或穿过站房到达站台，以便两种选择带来不同的行走体验。 | [A1b #36](active/A1b.md)、[A2a #37](active/A2a.md) |
| 7 | 作为玩家，我想在认错人时得到方向提示并保留花束，以便继续完成这次委托。 | [A1b #36](active/A1b.md)、[A2a #37](active/A2a.md) |
| 8 | 作为玩家，我想自己决定什么时候交花，以便错过一班车也能完成任务。 | [A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 9 | 作为玩家，我想读到与收花人有关的回信，并能重新阅读，以便明白这次选择的后果。 | [A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 10 | 作为玩家，我想在同一页面重新开始并选择另一人，以便比较两个结局。 | [A2b #38](active/A2b.md) |
| 11 | 作为键盘或触屏玩家，我想在移动、环视和阅读时都能可靠操作，以便不因按键重复或界面遮挡而误交付。 | [A1a #35](active/A1a.md)、[A1b #36](active/A1b.md)、[A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 12 | 作为喜欢漫游的玩家，我想保留原来的导览、跳转、重播、白模和环境音，以便随时换回看风景的节奏。 | [A1a #35](active/A1a.md)、[A1b #36](active/A1b.md)、[A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 13 | 作为地图制作者，我想用一份指定输入离线生成基础模型，以便不必等玩家进入场景时再开始建模。 | [B1a #39](active/B1a.md)、[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B4c #49](active/B4c.md) |
| 14 | 作为地图制作者，我想同时支持有地理锚点的街区和只有本地尺度的虚构场景，以便自绘地图也能使用同一套程序。 | [B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md)、[B4a #47](active/B4a.md) |
| 15 | 作为制作者，我想检查每个地物的标识、尺寸、高程、来源与缺失项，以便判断哪些地方需要补资料。 | [B1a #39](active/B1a.md)、[B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B2a #42](active/B2a.md)、[B3a #45](active/B3a.md) |
| 16 | 作为制作者，我想在 Unity 重开工程，修改一栋房并重新导出，以便确认模型可继续编辑。 | [B1a #39](active/B1a.md)、[B3a #45](active/B3a.md)、[B3b #46](active/B3b.md)、[B4a #47](active/B4a.md) |
| 17 | 作为网页玩家，我想从坡顶走到道口前并回望，以便辨认原有岔路、坡度和沿路建筑。 | [B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B5a #50](active/B5a.md) |
| 18 | 作为创作者，我想用带凹角、短边和坡地的真实建筑检验生成器，以便复用现成工具时能及时发现漏墙和错层。 | [B1b #40](active/B1b.md)、[B1c #41](active/B1c.md)、[B3a #45](active/B3a.md)、[B3b #46](active/B3b.md) |
| 19 | 作为地图作者，我想旋转自绘图、改动岔路或删除一栋楼后重新生成，以便验证程序确实读了这张图。 | [B2a #42](active/B2a.md)、[B2b #43](active/B2b.md) |
| 20 | 作为玩家，我想连续走过相邻两块的边界，以便确认脚下道路、视差和遮挡没有突变。 | [B2c #44](active/B2c.md) |
| 21 | 作为美术，我想在同一基础模型上套用或撤掉风格模板，以便独立检查画风与空间布局。 | [B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md) |
| 22 | 作为美术，我想选择还原模式或自由演绎模式，以便在来源可核对的景物和主题化布景之间切换。 | [B4b #48](active/B4b.md) |
| 23 | 作为玩家，我想同一种画风下的海边街区和内陆虚构场景仍然各有特点，以免每条街都出现同样的樱花、店招和电车。 | [B2b #43](active/B2b.md)、[B4a #47](active/B4a.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md) |
| 24 | 作为美术，我想把人工校正单独保存，以便重新生成后能复用有效修改、发现失效修改。 | [B3b #46](active/B3b.md)、[B4b #48](active/B4b.md)、[B4c #49](active/B4c.md) |
| 25 | 作为评审者，我想先看匿名对照，再揭晓哪一版是自动生成，以便指出实际画面差距。 | [B4c #49](active/B4c.md)、[B5a #50](active/B5a.md)、[B5b #51](active/B5b.md) |
| 26 | 作为负责人，我想分别知道转换、人工修正和网页运行的成本，以便决定下一步是改规则、换工具还是保留手工制作。 | [B3a #45](active/B3a.md)、[B4c #49](active/B4c.md)、[B5b #51](active/B5b.md) |
| 27 | 作为维护者，我想在另一台有显卡的机器上依据同一份清单重现结果，以便核对版本、设备差异和授权。 | [A2b #38](active/A2b.md)、[B1a #39](active/B1a.md)、[B1c #41](active/B1c.md)、[B4c #49](active/B4c.md)、[B5a #50](active/B5a.md)、[B5b #51](active/B5b.md) |

## 原工单逐项验收

每项按原工单中的勾选框顺序编号。多张子任务共同负责时，汇总各自证据再判断整项是否成立。下表只列直接前置，子任务内部的顺序见[工单索引](README.md)。

<a id="p7"></a>

### [#7](https://github.com/bubbleofmoon/kanata/issues/7) 可重建的日坂白模与开放数据来源

原工单前置　无

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 以可追溯快照离线构建，记录来源、版本、哈希、范围、坐标变换、各层许可和加工说明。提供拿到原始数据后重建快照的方法，运行时不向地图服务发请求。 | [K7a #21](active/K7a.md)、[K7c #23](active/K7c.md) |
| 2 | 以 35.3066013°N、139.5020923°E 为原点，东为 +X、上为 +Y、南为 +Z。独立读取米制几何、路线及视点。核对路线水平长约 92.5 m、起终点高程约 20.2 / 10.7 m 和道口北侧终点。 | [K7a #21](active/K7a.md)、[K7b #22](active/K7b.md) |
| 3 | 使用 PLATEAU LOD1 与神奈川县地形，分开保存 OSM 路线、轨道和地理数据的许可。对无效高度、缺面、断路、脚下悬空或错层提供诊断与拒收或明确降级路径。 | [K7b #22](active/K7b.md)、[K7c #23](active/K7c.md) |
| 4 | 白模支持坡顶、坡中、道口前及回看机位，固定输入重建结果稳定。给出净检出运行命令、数据校验结果和相同机位截图。 | [K7b #22](active/K7b.md)、[K7c #23](active/K7c.md) |
| 5 | 对许可不明或无法追溯来源的数据，记录源标识、缺失项和处置结果，默认排除在发布包外。用缺失许可的样本复测。实验快照没有完整的原始节点 ID 和被过滤的异常记录，须回查源数据。 | [K7c #23](active/K7c.md) |

<a id="p8"></a>

### [#8](https://github.com/bubbleofmoon/kanata/issues/8) 从地球飞入日坂并沿路连续行走

原工单前置　[#7](https://github.com/bubbleofmoon/kanata/issues/7)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 可旋转缩放地球，标记定位正确，拖丢后可找回。支持点击和持续放大进入，从空中到街道使用真实局部三维场景，切换时不露边或闪黑。 | [K8a #24](active/K8a.md) |
| 2 | 允许沿路线任意停留。按住前后控制连续移动，松开、失焦或取消指针立即停止。首尾不越界，视线转动与路程解耦。 | [K8b #25](active/K8b.md) |
| 3 | 可水平完整转身、上下观察、回正、返回地球。连续进入退出 5 次无多余画布、输入重复或明显内存增长。 | [K8b #25](active/K8b.md) |
| 4 | 验证缩放、取消过渡、弱动画偏好、停止和重复进入。附浏览器自动化结果及回头前后截图。 | [K8a #24](active/K8a.md)、[K8b #25](active/K8b.md) |

<a id="p9"></a>

### [#9](https://github.com/bubbleofmoon/kanata/issues/9) 镰仓夏日风格、道口地标与白模对照

原工单前置　[#7](https://github.com/bubbleofmoon/kanata/issues/7)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 窗格、屋檐、挡墙与植被生成可复现，保留人工覆盖和来源说明。楼高缺值、资产缺失时仍可定位问题。只使用可再分发素材。 | [K9a #26](active/K9a.md)、[K9b #27](active/K9b.md)、[K9c #28](active/K9c.md) |
| 2 | 道口、线缆、绿白电车、绣球花与海天层次在近景和回看时可辨。电车沿轨道移动，镜头不穿入车辆。修正样片中重复花丛、断续电线阴影与近景粗糙轮廓。 | [K9b #27](active/K9b.md)、[K9c #28](active/K9c.md) |
| 3 | 白模与夏日模式切换不改变相机位置、方向、路程或场景几何。固定时刻比较两种模式，检查遮挡、接缝、贴地和闪烁。 | [K9a #26](active/K9a.md)、[K9b #27](active/K9b.md)、[K9c #28](active/K9c.md) |
| 4 | 提供坡顶、坡中、道口前、反向的对照截图与美术评审记录。禁止用整幅插画替换街景。 | [K9b #27](active/K9b.md)、[K9c #28](active/K9c.md) |
| 5 | 无需启动渲染器即可从独立数据读取材质类别、来源与覆盖关系，以样例验证可移植性。轨道及其附属物使用同一空间基准，并记录艺术调整。 | [K9a #26](active/K9a.md)、[K9c #28](active/K9c.md) |

<a id="p10"></a>

### [#10](https://github.com/bubbleofmoon/kanata/issues/10) 路线小地图、触控与键盘漫游

原工单前置　[#8](https://github.com/bubbleofmoon/kanata/issues/8)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 小地图来自该条路线，展示当前位置、方向、进度、边界和至少 5 个可选视点。点选跳转后距离、朝向与视角一致，可在两个视点间继续移动。 | [K10a #29](active/K10a.md) |
| 2 | 触屏支持一手按住移动、另一手拖动环看。单指释放不重置另一指，取消和切后台不会造成持续移动。 | [K10b #30](active/K10b.md) |
| 3 | 键盘可完成定位、进入、前后、环看、回正、选择视点、退出。焦点可见，帮助说明准确，滑条与方向键不冲突。 | [K10a #29](active/K10a.md)、[K10b #30](active/K10b.md) |
| 4 | 在桌面和至少 390×844 触屏模拟验证，附跳转和双指证据。界面标示艺术演绎，保留来源和许可入口。 | [K10b #30](active/K10b.md) |

<a id="p11"></a>

### [#11](https://github.com/bubbleofmoon/kanata/issues/11) 画面、性能和真机验收

原工单前置　[#9](https://github.com/bubbleofmoon/kanata/issues/9)、[#10](https://github.com/bubbleofmoon/kanata/issues/10)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 固定机位在两种模式下复测。记录移动中视差、遮挡、回头与风格切换，检查地形开口、道路穿插和电车位置，给出人工复核结论。 | [K11a #31](active/K11a.md)、[K11b #32](active/K11b.md) |
| 2 | 桌面 1440×900 与至少一台真实手机分别记录浏览器、设备、分辨率、档位、首屏和包体。预热后连续移动并环看至少 30 秒，目标平均 ≥30 FPS、P95 帧间隔 ≤50 ms。记录未达标项并修复或提交待决取舍。 | [K11b #32](active/K11b.md) |
| 3 | 有可用的低画质方案，缺少 WebGL 2 时给出提示。重复进出、旋转屏幕和前后台切换行为稳定。 | [K11a #31](active/K11a.md)、[K11b #32](active/K11b.md) |
| 4 | 提交自动化结果、真机记录与问题清单。缺少真机或人工美术结论时保持工单开启，列出待确认内容，禁止用模拟结果代替。 | [K11a #31](active/K11a.md)、[K11b #32](active/K11b.md) |

<a id="p12"></a>

### [#12](https://github.com/bubbleofmoon/kanata/issues/12) 正式发布、本地复现与回滚

原工单前置　[#11](https://github.com/bubbleofmoon/kanata/issues/11)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 从净检出版本按文档构建并离线打开，核对依赖锁定、制品摘要、署名、开放数据获取链接与商业许可说明。 | [K12a #33](active/K12a.md) |
| 2 | 保留实验版本和最近可用发布版本，先在独立预览中核验。提供回滚步骤和预览恢复记录。获得项目负责人发布确认再替换线上样片。 | [K12a #33](active/K12a.md)、[K12b #34](active/K12b.md) |
| 3 | 验证 Pages 在 /kanata/ 子路径返回正确 HTML、制品哈希匹配，真实浏览器完成定位、行走、回看、跳转、切换和退出。无需登录或私人密钥。 | [K12b #34](active/K12b.md) |
| 4 | 记录发布 URL、版本、提交、实测证据和遗留限制。只有验收项全部成立才标记完成。 | [K12b #34](active/K12b.md) |

<a id="p14"></a>

### [#14](https://github.com/bubbleofmoon/kanata/issues/14) A1 · 进原田花店取花，选定并找到收花人

原工单前置　无

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 原离线网页可继续第一人称漫游。柜台与乘客沿用现有位置、碰撞和自动门。无须载入新角色或 Unity。 | [A1a #35](active/A1a.md) |
| 2 | 在花店柜台前可用键盘或屏幕按钮取花。路过、隔窗、导览、从菜单跳转和先去找乘客都不会自动领取。 | [A1a #35](active/A1a.md) |
| 3 | 取花后只持有一束。长按、双击、反复离开和回来都不重复取花。关闭选择仍可续选。 | [A1a #35](active/A1a.md)、[A1b #36](active/A1b.md) |
| 4 | 两个选项说明人物、地点和选择的后果。选定后本轮目标唯一，任务栏可辨认花束、目标和下一步。 | [A1b #36](active/A1b.md) |
| 5 | 各从街口实际走一遍。能到长椅前，也能经站房闸口抵达站台候车区。靠近选定的人出现交付提示，离开即撤下，认错人仍保留花和正确方向。 | [A1b #36](active/A1b.md) |
| 6 | 留下两条路径、提示与选择截图、离线错误及请求记录。确认操作不和移动、视角或视点快捷键冲突。 | [A1a #35](active/A1a.md)、[A1b #36](active/A1b.md) |

<a id="p15"></a>

### [#15](https://github.com/bubbleofmoon/kanata/issues/15) A2 · 交花读回信，同页重玩另一条路线

原工单前置　[#14](https://github.com/bubbleofmoon/kanata/issues/14)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 未取花、未选人、选错对象、已离开或处于导览中时不能交付。确认时重新检查位置和对象，旧提示不能隔空生效。 | [A2a #37](active/A2a.md) |
| 2 | 主动交付后花束消耗一次，显示唯一对应的回信。快速双击、按键连发、折返和重新对话均不能产生第二次交付。 | [A2a #37](active/A2a.md) |
| 3 | 两位收花人的回信内容有可辨区别。可关闭、重读和取消重玩。确认重玩后回到街口，清掉上一轮的进度、提示和信。 | [A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 4 | 不限时。等过一整个列车周期、暂停时间或重播列车仍能完成。跳转、回街口和导览接管不篡改任务状态。面板关闭、失焦和触摸取消后不发生持续移动或误触。 | [A2a #37](active/A2a.md)、[A2b #38](active/A2b.md) |
| 5 | 在断网桌面与双指模拟环境分别实走两轮，顺序相反。保留两封信、重开结果、错误与请求记录。模拟与真机分开报告。 | [A2b #38](active/A2b.md) |
| 6 | 原来的进店、到站、导览、换画质和声音操作仍可用。交付离线网页与可复查的操作记录，列出尚未验证的设备。 | [A2b #38](active/A2b.md) |

<a id="p16"></a>

### [#16](https://github.com/bubbleofmoon/kanata/issues/16) B1 · 从镰仓地图生成可重开的白模，在网页走到道口

原工单前置　无

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 固定输入版本、摘要、坐标系、轴序、单位、垂直基准和许可。精简快照缺失的原始字段保留未知，未获准的输入不得混入交付物。 | [B1a #39](active/B1a.md)、[B1c #41](active/B1c.md) |
| 2 | 在可重新打开的工程中查到 71 栋建筑的源标识、轮廓、底高与高度。坡顶支路、坡中斜岔路、坡脚路口、轨道与海岸的空间关系可复核。 | [B1a #39](active/B1a.md)、[B1b #40](active/B1b.md) |
| 3 | 生成独立 GLB、图层和地物说明，能追溯选中建筑。用独立读取端核对东、南和非零标高标记。导出回读时不镜像，不丢单位。 | [B1a #39](active/B1a.md)、[B1b #40](active/B1b.md) |
| 4 | 访客断网打开白模，经过五个原视点，能在其间停下回望，止于道口北侧。复核约 92.546 米全长及约 20.18 米至 10.73 米的地面高程变化。 | [B1b #40](active/B1b.md)、[B1c #41](active/B1c.md) |
| 5 | 对照基线等距检查 2,001 个位置及沿线 187 处路面，记录最大偏差、单位和位置。记录路面抬高策略，排除穿路、漏面和堵住路口的挡墙。 | [B1b #40](active/B1b.md)、[B1c #41](active/B1c.md) |
| 6 | 同一输入从空输出重建一次，按对象核对差异。记录采用的现成组件、版本、改动及理由。交付复现说明、四机位白模与失败样本。 | [B1a #39](active/B1a.md)、[B1c #41](active/B1c.md) |

<a id="p17"></a>

### [#17](https://github.com/bubbleofmoon/kanata/issues/17) B2 · 换自绘图，改动路口后双向穿过分块边界

原工单前置　[#16](https://github.com/bubbleofmoon/kanata/issues/16)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 独立绘制含回弯、相接支路、坡地、凹角楼与可走路径的对象图。记录比例、原点、方向、两处标高、预期连接和建筑数。保留无经纬度、无海岸和无铁路的条件。 | [B2a #42](active/B2a.md) |
| 2 | 同一套生成与导出流程得到可编辑基础模型及可离线行走网页。未根据地图名称、固定编号或坐标分派到既有场景。留下手调前的原图与初次输出。 | [B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md) |
| 3 | 在副本上旋转 90°，逆转后核对路段、左右关系、视点与开口。分别移动路口、删除建筑，确认旧开口闭合、附属物清除，未受影响对象的位置和标识稳定。 | [B2b #43](active/B2b.md) |
| 4 | 分成相邻两块，在跨弯路、坡面与建筑的边界双向走过、停下、回头。对照整包检查边缘和脚下高度，排除裂缝、重复物件、短暂消失与碰撞突变。 | [B2c #44](active/B2c.md) |
| 5 | 缺尺度和断路各有可定位的报告，未经校正不能认作有效的米制可走产物。附原图、变体、差异表及跨界录像。 | [B2a #42](active/B2a.md)、[B2b #43](active/B2b.md)、[B2c #44](active/B2c.md) |

<a id="p18"></a>

### [#18](https://github.com/bubbleofmoon/kanata/issues/18) B3 · 在日坂按地物修改立面，重建后保留校正

原工单前置　[#16](https://github.com/bubbleofmoon/kanata/issues/16)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 优先试用许可清楚的现成立面构件。记录直接可用部分、需要适配的地方和失败回退。实测外壳保留一份，外观不能替换真实轮廓或抹平底高差。 | [B3a #45](active/B3a.md) |
| 2 | 检查全部 71 栋的墙面闭合、屋顶范围、法线与高度。覆盖短于一米的边、凹角和复杂屋面。放不下构件的边保留素墙，不能因为不装窗而漏墙。 | [B3a #45](active/B3a.md) |
| 3 | 窗、入口或阳台有稳定对象与部位对应关系。按 ID 改一处外观，再导出回读。靠近、侧看、回望均能确认朝向、层次与贴地。 | [B3a #45](active/B3a.md)、[B3b #46](active/B3b.md) |
| 4 | 同一输入重复生成后人工校正仍有效，其余对象、地形与路线不变。撤销时能回到原稿，目标被删时报告失效，不自动移到邻栋。 | [B3b #46](active/B3b.md) |
| 5 | 提供原始与修改后的网页、导出差异和缺陷清单。带手改的副本不作为自动生成对照。 | [B3a #45](active/B3a.md)、[B3b #46](active/B3b.md) |

<a id="p19"></a>

### [#19](https://github.com/bubbleofmoon/kanata/issues/19) B4 · 两张地图套用同一画风，独立切换布景与季节

原工单前置　[#17](https://github.com/bubbleofmoon/kanata/issues/17)、[#18](https://github.com/bubbleofmoon/kanata/issues/18)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 在两张地图上复用同一生成入口和同版规则。两图均能复开编辑、导出标准材质 GLB，并断网在 Three.js 中游玩。核对颜色、贴图、透明材质和部位对应，导出警告有处置记录。 | [B4a #47](active/B4a.md)、[B4c #49](active/B4c.md) |
| 2 | 原地锁定时刻，逐项切换画风、布景模式及季节。地形、道路连接、建筑主体、通行边界、相机位置和朝向保持一致。只切画风不会新增地物。 | [B4a #47](active/B4a.md)、[B4b #48](active/B4b.md) |
| 3 | 还原模式能区分已知与未知。面积不能单独判定学校，春天不能把未知树种一律改成樱花。内陆图未指定的海、道口、电车、日式店招和送花任务不自动出现。 | [B4b #48](active/B4b.md) |
| 4 | 自由演绎可显式指定特色花木、陈设、招牌和天气。春樱、夏季绣球各有适用条件。非花期时开花、飘落和对应投影同步退出。撤销后能回到原布景。 | [B4b #48](active/B4b.md)、[B4c #49](active/B4c.md) |
| 5 | 冻结版本、种子、两图输入和模板后，从空输出生成并封存初稿。另做一次相同输入复建，核对位置及选择的稳定性。记录复用组件、失败回退、资源授权、首帧和切换表现。 | [B4a #47](active/B4a.md)、[B4c #49](active/B4c.md) |

<a id="p20"></a>

### [#20](https://github.com/bubbleofmoon/kanata/issues/20) B5 · 盲评自动初稿与 Astra 手调版，量出差距和修正成本

原工单前置　[#19](https://github.com/bubbleofmoon/kanata/issues/19)

| 项 | 原验收条件 | 负责子任务 |
|---|---|---|
| 1 | 参照物是已保存的新版镰仓手调样片。核对输入、生成器、模型、画风与设备记录。封存的自动初稿没有逐地点手改。自绘图只检验迁移能力，不与另一地点比较美术高低。 | [B5a #50](active/B5a.md) |
| 2 | 在同设备同画质下，按相同眼高、朝向、俯仰、视场角、时刻和分辨率重拍坡顶、58 米朝海与回望、道口前。另录 53–63 米连续往返和列车驶过。参数不一致先重拍。 | [B5a #50](active/B5a.md) |
| 3 | 主评用同一夏日题材，春景与还原模式另列。各对画面随机左右，隐藏版本名，评分提交后揭晓。每项按缺失、部分成立、成立分别记 0、1、2，附帧号或时间、理由和分歧。缺独立评审时只报自检。 | [B5a #50](active/B5a.md) |
| 4 | 在独立副本里只修一处有证据的差距，复拍同镜头。报告人工时间、影响对象、重烘次数及等待。通用规则若有修改，记录新版本并重跑两图，保留旧稿。 | [B5b #51](active/B5b.md) |
| 5 | 两版分别记录构建与加载成本、包体、三次预热后各 30 秒实走的平均 FPS 与 P95 帧间隔，注明 GPU、驱动和浏览器。不能用导出视频帧率替代实时结果。 | [B5b #51](active/B5b.md) |
| 6 | 交付原片、配对键、评分表、几何差异、性能表、手工成本和下一步建议。无论哪版胜出，证据完整即可报告。几何错误须单列，缺材料不得声称视觉等效。 | [B5a #50](active/B5a.md)、[B5b #51](active/B5b.md) |
