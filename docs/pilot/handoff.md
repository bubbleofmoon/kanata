# 显卡机交接 · 先保留参照，再开两条线

本页保留最初的分工和启动词。已经有首轮试制结果。使用含 `tools/preview` 的源码包时，先按[仓库快速开始](../../README.md)构建，再看[每张工单的实测和待验项](../evidence/README.md)。下方 main 分支步骤用于取得原始参照。

## 拉取后直接打开

新机器上克隆 [bubbleofmoon/kanata](https://github.com/bubbleofmoon/kanata) 的 `main`。已有检出时，先确认当前是 `main`，保留本地改动，再用 `git pull --ff-only origin main` 更新。两份离线参照、两个样片的源码和锁文件都随仓库提供。无需另拷 `dist/` 或启动 Unity 就可以看手调版。

```powershell
git clone --branch main https://github.com/bubbleofmoon/kanata.git
Set-Location -LiteralPath .\kanata
Invoke-Item -LiteralPath .\examples\baselines\Sakurazawa.html
Invoke-Item -LiteralPath .\examples\baselines\Kanata-Kamakura.html
```

以上命令只用于首次检出并查看现有样片。下面两条线的实施需要另行启动。

两份样片的[冻结参照提交 3717fa6](https://github.com/bubbleofmoon/kanata/commit/3717fa6c1ab1903a361415bec66e561a85061068)已包含全部源码与离线文件。已在独立目录从 GitHub 检出，按两份锁文件离线还原构建依赖并重建，两个 HTML 与下表中的摘要分别一致。此检查只覆盖原样片的交接。

显卡机启动前核对[父规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 与[原工单表](README.md#工单与真正的前置)。A 线从 [#14](https://github.com/bubbleofmoon/kanata/issues/14) 下的 [A1a · #35](https://github.com/bubbleofmoon/kanata/issues/35) 进入，B 线从 [#16](https://github.com/bubbleofmoon/kanata/issues/16) 下的 [B1a · #39](https://github.com/bubbleofmoon/kanata/issues/39) 进入。两线都要保留参照提交中的原始样片。

| 仓库中的材料 | 有什么用 |
|---|---|
| 根目录的 `AGENTS.md`、`GLOSSARY.md`、`LICENSE`、`NOTICE` 和 `docs/` | 两线使用同一份规格、候选资料、署名和验收记录。根许可与声明也是既有构建输入。 |
| [樱花车站](../../examples/sakura/)的 `src/`、`tools/`、包清单、锁文件、说明和 `evidence/` | A 的起点。B 的手调网页源码也引用这里的网格、绘图、道具和环境音。 |
| [镰仓样片](../../examples/kamakura/)的上述文件及 `data/`、`assets/`、`.gitattributes` | B 的手调对照源码、三份地图输入、地球贴图与字节保留规则。 |
| [Sakurazawa.html](../../examples/baselines/Sakurazawa.html) 与 [Kanata-Kamakura.html](../../examples/baselines/Kanata-Kamakura.html) | 作为只读对照。源码重建输出在各自的 `dist/`，不得覆盖这两份参照。 |

无需迁移 `node_modules`、旧测试临时文件、录制中间文件或本机凭据。根目录 `Kanata-Demo.html` 是[更早的原型](https://raw.githubusercontent.com/bubbleofmoon/kanata/3cc1b7baab6c3187355528610e0cc270c67345c4/index.html)，仅在复跑旧版对比工具时才需要单独取得。旧 `npm run stills` 会写入样片证据且读取早期原型，B5 应单独输出本轮比较。旧 `npm run baseline` 还需本地有 `b384281` 历史对象，已有[路线对照记录](../../examples/kamakura/evidence/old-route.json)可帮助识别版本。

### 当前参考件指纹

下表记录写计划时读取的 SHA-256。三份地图和地球另有[既有校验清单](../../examples/kamakura/tools/build.mjs)。HTML 摘要用于认出原有实物，换系统重建后文件可能因换行等原因改变。出现差异时保留原件、记录环境并复核场景。

| 文件 | 字节 | SHA-256 |
|---|---:|---|
| Sakurazawa.html | 597642 | `93a8756e764fcb42ad5491f55ed74482509f25469cddd0270eaef9ad042acd45` |
| Kanata-Kamakura.html | 4444612 | `51f92b2a0353aeaa37ca6d9880cdef50b47dfc8a263dd07ecd93a1268c984a35` |
| kamakura.json | 16133 | `6a2a5f1d406dcd4a27b259d6d8c0a95a539c1b1dbecfb334ebba8f5b8165a193` |
| plateau.json | 16024 | `91bbe32faf5d790055e77e79f57ad74341798d1da8624302a09c3c09a36424b0` |
| terrain.json | 56518 | `69ec5886f061d29e0d555863c87142eef28c6fb4cacc34ec94fd90589a9970a3` |
| earth.webp | 2793046 | `d3fba2c77d2b8ea0bcd45d899e118f10e2de8e66acf2739ccdd3cd97394496ec` |

## 目标机器开工顺序

1. **先留一份只读参照。** 给两位执行者各一份从同一快照建立的、保留目录结构的工作副本。B 读取冻结的樱花车站依赖，不读 A 正在改的文件。新输出、日志和依赖缓存分开放。缺失原件先查快照，不能用旧原型替代手调参照。
2. **核实浏览器确实使用目标显卡。** 记录操作系统、显卡型号、驱动、浏览器、WebGL 2 渲染器、分辨率和缩放。若落到软件渲染，可继续查逻辑和数据，显卡性能项保持待测。两线可以同时开发，录屏和正式性能采样错开，避免互相抢占同一块 GPU。
3. **复现现有网页。** 使用各自锁文件，原环境为 Node 26、Three.js 0.180.0 与已安装的 Chrome。在各自的样片副本中先准备依赖，再用该样片已有的 `npm test` 构建、核对原行为。旧脚本通过只证明既有样片可用。网页断网验收和制作工具安装、授权激活分开记录。
4. **B 线单独准备 Unity。** 先在空工程记录编辑器、渲染管线、包锁及许可证。按[候选筛选](../research/unity-generators.md)选择一套兼容组合。先让一栋短边凹角楼、一个带标高的方向标记走完 Unity → GLB → Three.js，再扩大。可优先试 UnityGLTF 及允许复用的立面构件。仅导入精简快照时不强制安装 PLATEAU 全套。不要把同名程序集混装，也不要把保留人工修改的节点交给会清空子对象的生成器。
5. **分段交付。** 按[细分工单](../tickets/README.md)与 GitHub 原生前置逐张推进。A1a 与 B1a 各自留下第一个可看的结果。前置写整个阶段时，按[验收对照](../tickets/coverage.md#p14)汇总证据。B4c 冻结自动输出再评审。每轮交代做了什么、怎么复现、什么失败、什么没有测以及证据在哪。不要自动发布、购买资产或替原正式工单验收。

### 复用顺序

| 眼前的需要 | 先试的现成能力 | 判定和退路 |
|---|---|---|
| A 线交互 | [樱花车站的移动、自动门和既有乘客](flower-plan.md#从哪里接入) | 直接从玩家位置判断交互。无需先造新人物或加重型物理系统。 |
| B 线读回模型 | [UnityGLTF 与项目已有的 Three.js](../research/unity-generators.md#导出到-threejs-后怎样验收) | 从有方向标记和标准材质的最小 GLB 起步，先验轴向与颜色，再接风格模板。网页自定义着色器单独绑定。 |
| B 线建筑 | [CityBuilderToolkit 立面构件](../research/unity-generators.md#房屋生成器能直接覆盖日坂多少) | 试一栋带凹角和短边的楼。短边保留封闭外壳，门窗选足宽的临街边。需要复杂屋面再评估专用库。 |
| B 线植被 | [既有分枝逻辑](../../examples/kamakura/src/leaves.js)或 [MTree](../research/unity-generators.md#树形与人物) 的可用网格 | 种植位置由输入和规则决定。先用单株检查材质、尺度和阴影，编辑器生成组件与游戏资产分开，避免对原件操作。 |

每个候选都要记录实际处置、理由和许可。可选结果为直接复用、加适配、按许可改造、独立实现或未采用。核对实际使用版本，候选表中的环境尚未做联合编译验证。先看所领工单的「可复用内容」，只准备该项需要的组件。

### 后续单独验证角色时

下表供角色方向获准启动时选用。A、B 两线照原顺序开工，不需要等待下表任何一项。仓库保留[调研记录与样例摘要](../research/showcase-reuse.md)，第三方资产由执行者按各自授权准备。

| 要判断的问题 | 打开哪张单 | 在显卡机上先看什么 |
|---|---|---|
| 换骨架能走稳吗 | [#53 人形动作](../tickets/candidates/C02.md) | 用获准 VRM 与待机、行走 VRMA，分别测平路和坡地。角色建模可另做 |
| 普通 GLB 能否独立播放 | [#67 离线展示台](../tickets/candidates/C16.md) | Orbit 待机、挥手、再待机。复拍同帧并检查断网请求 |
| 哪些角色动作可以随包交付 | [#68 DeepFish 动作筛选](../tickets/candidates/C17.md) | 只导出所选基础动作，重新读取最终文件，核对未选轨道和外部媒体已排除 |
| 已有 MMD 素材能否加快排镜 | [#69 舞台预演](../tickets/candidates/C18.md) | 用已知长度校正 GLB 舞台，再到 Three.js 复拍。没有合适素材时跳过 |

试验记录请分开写明输入版本和授权、目标显卡和浏览器、复现步骤、原始证据、失败或缺测原因。仅在内存里读出动作不等于已验证实际画面。

## 两份独立启动词

### A · 樱花车站

> 你负责彼方显卡机试验 A 线。先读 AGENTS.md、GLOSSARY.md、docs/adr、docs/pilot/spec.md、docs/pilot/flower-plan.md 和 docs/tickets/active/A1a.md，核对 #13、#14、#35 和原生依赖。第一张只做 #35。保留原版参照，在独立樱花车站副本复现原漫游，走到柜台主动取花。用键鼠和双指模拟验证隔窗、导览、跳转、长按和双击。交付第一次持花的可见结果、操作步骤、网络与控制台记录、失败和缺测项。选择收花人、交付与重玩按后续子任务分别验收。勿等待 B 线，不接 Unity 客户端或第三人称角色。

### B · 地图转换与风格模板

> 你负责彼方显卡机试验 B 线。先读 AGENTS.md、GLOSSARY.md、docs/adr、docs/pilot/spec.md、docs/pilot/generation-plan.md 和 docs/tickets/active/B1a.md，核对 #13、#16、#39 和原生依赖。第一张只做 #39。先封存新版日坂手调参照、镜头和空评审表。原样片和樱花车站依赖只读，Unity 工程、查看器与证据用独立目录。核实可直接复用的组件，用日坂输入生成一栋有短边和凹角的楼。重开工程，再导出标准材质 GLB 与独立说明，由 Three.js 断网回读。交付源标识、坐标方向、标高、材质、误差、授权及复现记录。全线、换图、风格和盲评按后续子任务分别验收。不要改 A 线或把手调样片充作自动初稿。

### 统一分派

> 现在在显卡机启动彼方双线试验。先按 docs/pilot/handoff.md 核对快照，保留只读参照，再分别启动两个子智能体，向它们各发本页 A 或 B 的独立启动词。从 #35、#39 开始，每条线一次交付一张子任务。根据 docs/tickets/README.md 和 GitHub 的前置关系安排下一张，阶段验收仍以原工单为准。只共享输入快照和设备信息，不共享可写目录。协调 GPU 测量时段。在 #49 封存未手修初稿，#50 做同机位盲评，#51 分开记录手修成本和性能。缺独立评审时只报自检。最后分别交付可玩网页、可编辑模型与导出物、同条件对照及缺陷记录。无法验证的内容保持待测，一条线受阻时继续另一条线。候选单留待另行评估。

## 两线共用的结果页格式

| 到时填写 | A 线 | B 线 |
|---|---|---|
| 副本标识、输入摘要、运行环境 | 待填 | 待填 |
| 可直接打开的结果及重现步骤 | 两次送花与回信 | 两张图的工程、GLB、网页 |
| 可复查证据 | 两条路线、错误场景、键鼠和触控 | 匿名图对、连续片段、几何与接缝、回读和耗时 |
| 已验证、失败、未验证及各自原因 | 待填 | 待填 |
| 依赖许可、手工修改、下一步 | 待填 | 待填 |
