# 彼方 · KANATA

从地球飞到日本镰仓，沿日坂走向海边，在江之电道口前停下。也可以到虚构的桜沢駅，穿过商店街去站台等车。

## 试制版快速开始

[角色着色室单页](examples/character-style/Shio.html) · [汐的带动作 GLB](examples/character-style/models/Kanata-Shio.glb) · [新旧角色特写](docs/evidence/character-style/arashi-shio.png) · [正侧脸](docs/evidence/character-style/shio-angles.png) · [全身与背面](docs/evidence/character-style/shio-poses.png) · [20 张已验收及 44 张未结项](docs/tickets/verification.md)

![海岸测绘师汐的三种表情与光照](docs/evidence/character-style/shio-faces.png)

拉取仓库后双击 `examples/character-style/Shio.html` 即可看新角色，无需安装依赖。完整离线试玩包从 `开始.html` 进入。角色着色室默认展示原创角色「汐」，点「特写」或「切换到岚」进行比较。可将画风导出为 JSON，在「坡地第三人称」导入。送花关卡从桜沢駅进入，在右侧的原田花店柜台按 E 领取花束。

在新机器上用 PowerShell 7 运行。已有 main 检出时在干净仓库内运行 `git pull --ff-only origin main`，从下方第 3 行继续。实测 Windows x64、Node 26 和 Chrome。首次还原四份 npm 锁文件需要联网或已有缓存。

```powershell
git clone --branch main https://github.com/bubbleofmoon/kanata.git
Set-Location -LiteralPath .\kanata
pwsh -File tools/preview/prepare.ps1 -Check
Invoke-Item -LiteralPath .\dist\彼方-试制\开始.html
```

`-Offline` 只读 npm 缓存。依赖齐全时可用 `-SkipInstall`。`-Check` 逐页断网打开并校验文件清单。可选的 `-Raw` 需要 Python 3 和联网，会抓取并核对公开的日坂原始资料，更新来源报告并增加实测资料页。普通构建只使用随附快照。Unity 编辑器需要[独立验证](generation/unity/KanataGenerator/README.md)。

[离线包与匿名评审](tools/preview/README.md) · [人物模板用法](examples/character-style/README.md) · [单文件接入](examples/character-style/PORTABLE.md) · [开源着色器比较](docs/research/character-shaders.md) · [49 张工单的试制结果](docs/evidence/README.md) · [地图生成与评审](generation/README.md) · [日坂漫游](production/README.md)

## 两份原始离线参照

在本地检出 `main`，双击下表中的 HTML，用支持 WebGL 2 的浏览器打开。两份文件均可离线运行，无需安装 Unity、Node.js 或启动服务。按 G 看导览，拖动环视，按 H 隐藏操作界面。

| 样片 | 离线文件 | 源码和操作说明 |
|---|---|---|
| 桜沢駅 · 樱花车站 | [Sakurazawa.html](examples/baselines/Sakurazawa.html) | [WASD 自由步行，走进花店和和菓子店](examples/sakura/) |
| 镰仓 · 日坂手调版 | [Kanata-Kamakura.html](examples/baselines/Kanata-Kamakura.html) | [W / S 沿坡行走，J 换季，T 看电车](examples/kamakura/) |

两份样片是[显卡机双线试验](docs/pilot/README.md)的起点。[父规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 下七张工单已细分为 17 张子任务。送花双结局、网页双地图与图像对照可从试制版打开。Unity 场景重开及导出需在安装编辑器的机器上复测。转移到另一台机器前可查看[交接清单与文件摘要](docs/pilot/handoff.md)。

## 从工单开始

[31 张子任务](docs/tickets/README.md) · [18 张后续候选](docs/tickets/README.md#candidates) · [角色工具复用](docs/research/showcase-reuse.md) · [架构决策、用户故事与验收对照](docs/tickets/coverage.md)

| 目标 | 从这里开始 |
|---|---|
| [把真实地图和自绘图转换成三维场景](docs/tickets/README.md#maps) | [#39 在 Unity 生成一栋楼并由 Three.js 回读](https://github.com/bubbleofmoon/kanata/issues/39)，再扩到日坂全线和自绘图 |
| [在两张地图自动套用风格模板](docs/pilot/generation-plan.md) | [#47 按地物套画风](https://github.com/bubbleofmoon/kanata/issues/47) 与 [#48 按环境和季节布景](https://github.com/bubbleofmoon/kanata/issues/48)，前置为换图和立面验证 |
| [在桜沢駅送花](docs/tickets/README.md#flowers) | [#35 从街口去花店主动取花](https://github.com/bubbleofmoon/kanata/issues/35) |
| [重建日坂正式版](docs/tickets/README.md#production) | [#21 用真实道路和格网复建路线剖面](https://github.com/bubbleofmoon/kanata/issues/21) |

## 早期镰仓原型

**[在线体验 3D Demo](https://bubbleofmoon.github.io/kanata/)　·　[下载离线 HTML](https://raw.githubusercontent.com/bubbleofmoon/kanata/3cc1b7baab6c3187355528610e0cc270c67345c4/index.html)　·　[实验源码](https://github.com/bubbleofmoon/kanata/tree/prototype/kamakura-3d)**

![从日坂望向海边](docs/evidence/pc-58.webp)

使用支持 WebGL 2 的浏览器。点击「进入 3D 街景」，按住 W / S 或屏幕箭头移动，拖动画面转头。按 R 回正，B 切换白模，Esc 返回地球。离线版请将链接另存为 HTML 再打开。

## 目前做到哪里

样片验证了约 92.5 米的连续三维漫游。道路、建筑和地形有公开数据依据，细节为艺术演绎，不用于导航。地球和局部街区通过转场衔接，目前仅镰仓可进入。

- [技术路线](docs/research/approach.md) · [实地几何核查](docs/research/kamakura-geodata.md) · [街景覆盖核查](docs/research/imagery-audit.md)
- [制作工具候选索引](docs/research/README.md) · [地图转换与风格模板](docs/research/map-to-scene.md) · [Unity 生成器](docs/research/unity-generators.md) · [人物、动作、剧情与关卡](docs/research/game-candidates.md)
- [显卡机双线试验计划](docs/pilot/README.md) · [送花与双地图生成规格](docs/pilot/spec.md) · [交接清单和启动词](docs/pilot/handoff.md)
- [Demo 实测和限制](docs/demo-validation.md) · [术语](GLOSSARY.md) · [架构决策](docs/adr/)
- [正式规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) · [规格副本](docs/spec.md) · [六项实施计划](docs/plan.md) · [agy App 启动词](docs/agy.md)

`main` 保存当前试制源码、模型、两份原始参照、工单和实测证据。早期原型在 `prototype/kamakura-3d`，线上单文件由独立 `gh-pages` 分支发布。日坂白模及漫游操作已验收，近景美术、真机和正式上线仍待确认。

## 使用与授权

项目原创代码公开可读，采用 [PolyForm Noncommercial 1.0.0](LICENSE)。超出该许可的商业应用需另获相关权利人许可。可通过 [GitHub Issues](https://github.com/bubbleofmoon/kanata/issues) 联系维护者，请勿在公开工单披露商业机密。

[NOTICE](NOTICE) 列明独立条款。道路为 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，建筑基于[镰仓市 PLATEAU 2024](https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024) 加工，地形由[神奈川县 2021 年度格网](https://www.geospatial.jp/ckan/dataset/kanagawa-2021-pointcloud)采样、平滑。データ提供：（神奈川県環境農政局緑政部森林再生課）。地球底图来自 Natural Earth，三维渲染使用 Three.js。
