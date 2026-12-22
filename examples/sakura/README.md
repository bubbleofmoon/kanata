# 桜沢駅 · 春日下午四点

[离线样片 HTML](../baselines/Sakurazawa.html)　·　[实机画面](evidence/play.webp)　·　[创作提示词](../../docs/prompts/astra-sakura.md)

![樱花掩映下的商店街与车站](evidence/play.webp)

这座虚构小镇用来试验彼方的三维美术。沿缓坡可以走进右手的原田花店、对街的和菓子店，经过站前广场，穿过闸机来到站台。想看车，按 **T** 到道口，从预警开始等约七秒。到站后按 **4** 转到站台。树下还有一只打盹的猫。

## 怎么玩

拉取后双击 `examples/baselines/Sakurazawa.html`，用支持 WebGL 2 的浏览器打开。无需服务器、密钥或网络。按 G 看导览。这里保留了送花任务开始前的原始样片。

| 操作 | 方式 |
|---|---|
| 自动导览 | G 或右上角「导览」。随时拖动、移动或按 Esc 接管镜头 |
| 走动与环视 | WASD 移动，Shift 快走，拖动或方向键环视。手机可用左摇杆和另一只手指同时操作 |
| 选视点 | 按 1–5，依次是商店街、花店、站前、站台和道口。R 回街口 |
| 看列车 | T 重播道口预警。空格暂停或恢复时间，仍可手动走动 |
| 听环境音 | M 或扬声器按钮。初始静音 |
| 查看画面 | H 或双击画面隐藏和恢复界面，B 切换白模，在问号菜单切换流畅与高清画质 |
| 取花与交花 | 到原田花店柜台前按 E 或点「取花」，在面板选一位收花人，走近后按 E 或点交付；任务栏可收起续选、重读回信和重新送花 |

## 送花委托

本目录的 `dist/Sakurazawa.html` 已加入 A 线送花任务，原有商店、自动门、碰撞、乘客、导览、白模、画质、声音与列车时钟保持不变。街口任务栏给出去原田花店的指引；在柜台前主动取花后只持有一束，选择站前长椅上的乘客或站台的旅人，本轮锁定目标。走到错误的人附近会保留花束并提示正确方向；正确交付一次后显示对应回信，可在信末或任务栏「重新送花」，回到街口清空本轮任务并保留画质、音量与列车时钟。刷新页面恢复未接取状态。界面在导览、白模定格出片与 `clean`/`still` 参数下不叠加任务提示。

回信文案与两位收花人的位置沿用 [送花计划](../../docs/pilot/flower-plan.md)。任务与文案在 [flower.js](src/flower.js)，界面在 [index.html](src/index.html)，接线在 [main.js](src/main.js)。

## 实机画面

| [花店](evidence/florist.webp) | [店内回看](evidence/inside.webp) |
|---|---|
| ![花店与自行车](evidence/florist.webp) | ![花店内望向对街](evidence/inside.webp) |
| [和菓子店](evidence/sweets.webp) | [站前](evidence/plaza.webp) |
| ![茶桌与点心](evidence/sweets.webp) | ![站房和邮筒](evidence/plaza.webp) |
| [站台](evidence/platform.webp) | [道口](evidence/crossing.webp) |
| ![电车进站](evidence/platform.webp) | ![道口栏杆](evidence/crossing.webp) |

[街口彩色图](evidence/street.webp)和[白模](evidence/white.webp)用同一相机和模拟时刻。另看[转身上坡](evidence/reverse.webp)。导览由同一 WebGL 场景按固定时间步逐帧输出，包含切镜和同步合成的环境音。视频帧率与设备实时性能分开记录。

## 复现

在本目录运行。只构建网页需要 Node.js 与 npm，实机验证另用本机 Chrome。示例在 Windows、Node 26 下完成。项目根目录的 LICENSE 用于给 HTML 附加许可说明。

```powershell
npm ci
npm run build
```

打开本目录的 `dist/Sakurazawa.html` 查看重新构建的结果。以下为可选检查与视频导出，分别按需执行。

```powershell
npm test
npm run stills
npm run perf -- 30
npm run perf -- 30 low
npm run preview
npm run film
```

- `npm test` 验证 42 秒列车时序、五个视点、导览路径、商店往返、进站、线路边界、键鼠、触控模拟、浏览器错误和网络请求。
- `npm run test:flower:logic` 在 Node 中复核真实场景碰撞块、路线点、交互范围、进度状态机、双击/重开分支、构建产物与界面接线。
- `npm run test:flower` 另用本机 Chrome 和 `playwright-core` 断网实走桌面键鼠与 390×844 双指模拟各两轮、隔窗、导览、认错人、重复键、跨 42 秒列车周期、读信与同页重玩；输出到 `test-results/flower/`。
- `npm run stills` 重拍上面的固定视点。`npm run preview` 输出 11 段导览的首中尾画面至 `test-results/tour.jpg`。影片输出到 dist。
- 在文件名后添加 `?v=4&t=8.31&still&clean` 可定格列车进站。去掉 `still` 恢复实时运行。加 `white` 切换白模，`low` 使用流畅模式，`tour` 从头播放导览。

## A 线复核记录

逐单复核记录、可复跑命令、未测项与离线制品摘要见 [docs/evidence/flower/README.md](../../docs/evidence/flower/README.md)。真实手机尚未实测；移动端结果来自 390×844 浏览器触控模拟。

## 2026-12-20 本机验证

Chrome 159.0.8154.110，无头模式，Intel UHD Graphics 770，1440×900 视口，预热约 2.8 秒后连续走动与环视 30 秒。帧时间来自浏览器动画回调。两档在本机的差异很小。

| 画质 | 绘制分辨率 | 帧数 | 平均 FPS | P95 帧间隔 |
|---|---|---:|---:|---:|
| [高清](evidence/perf-high.json) | 1440×900 | 919 | 30.6 | 33.3 ms |
| [流畅](evidence/perf-low.json) | 1206×754 | 918 | 30.6 | 33.4 ms |

[交互检查](evidence/verified.json)包含视点、测试路线和网络结果。触控使用 390×844 浏览器模拟，尚未测试手机真机。人物采用固定姿态。仅花店与和菓子店可进入，轨道和列车内部不可进入。远景房屋与树冠经过简化。太阳阴影在街区生成后绘制一次，列车底部使用跟随车身的近似阴影，细枝的光影变化有限。日文字形取决于系统字体。

## 源码与素材

几何、招牌、云、花簇和环境音由代码生成。参考视频与原始提示词未打包。场景沿用仓库[许可](../../LICENSE)与[署名](../../NOTICE)，Three.js 的 MIT 许可随 HTML 提供。该实验没有接入镰仓地理数据或修改正式入口。

- 视点和输入在 [main.js](src/main.js)，导览在 [tour.js](src/tour.js)，行走碰撞在 [world.js](src/world.js)。
- [mesh.js](src/mesh.js) 按区域合并几何并复用图集。[paint.js](src/paint.js) 处理天光、阴影和色阶，[finish.js](src/finish.js) 处理近景接触暗部。
- [garden.js](src/garden.js) 生成树枝与花簇，[wind.js](src/wind.js) 驱动落瓣。[shops.js](src/shops.js) 和 [station.js](src/station.js) 负责商店和站房。
- [train.js](src/train.js) 的统一时间线驱动列车、[道口](src/rail.js)和[环境音](src/sound.js)。
