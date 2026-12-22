# 本地验收补测 · 2026-12-22

[全部试制记录](README.md) · [干净副本复测结果](clean-check.json) · [工单状态](https://github.com/bubbleofmoon/kanata/issues)

## 复现基线

从提交 [9c93985](https://github.com/bubbleofmoon/kanata/commit/9c9398540593f4f1fe43497ee4be76a236f39f6b) 解压到独立空目录，使用 npm 离线缓存还原。新机器首次安装可省略 `-Offline`。以下命令在 Windows x64、PowerShell 7、Node 26.8.1 和 Chrome 159 运行。使用单独检出目录复测，以免覆盖此前的证据。

```powershell
pwsh -File tools/preview/prepare.ps1 -Offline -Check
npm --prefix production run verify:browser
node generation/tools/browser-suite.mjs
```

- 日坂漫游、两图初稿和送花网页与原构建的 SHA-256 分别一致。四机位共八幅白模与夏日画面和首次归档逐文件一致。小地图、键盘、390 × 844 模拟触控、降画质与禁用 WebGL 也复测过。部分单项静态报告只描述该脚本的检查范围，浏览器结果以[同一制品的浏览器记录](clean-check.json)为准。
- [送花](flower/browser.json)桌面从长椅到站台，模拟触控反向完成。保存了[柜台操作](flower/desktop-r1-counter-before-pick.png)、[去长椅交付](flower/desktop-r1-bench-before-deliver.png)、[去站台交付](flower/mobile-r1-platform-before-deliver.png)、[认错人](flower/mobile-r1-wrong-bench.png)和[同页重玩](flower/mobile-r1-after-replay.png)。原操作日志列有其余临时截图的输出位置。
- 三个独立候选的补测运行 `node tools/preview/recheck.mjs`。单项可传 `save`、`orbit` 或 `handoff`。脚本使用默认 Chrome、测试专用空目录及仓库锁定的 ffmpeg，输出到 `docs/evidence/actors/recheck`。

## 三项候选的证据

| 实验 | 本机可复查结果 | 范围 |
|---|---|---|
| [双人交花](actors/recheck/handoff.json) | [侧面](actors/recheck/handoff-side.mp4)与[正面](actors/recheck/handoff-front.mp4)按每秒 15 帧留影。网页按每秒 60 次检查 241 个时刻。第 90 帧换持，1.4 到 1.6 秒两手与握点均在 1 毫米内。另核对[取消、中断、回退与重播](actors/C03.json)。 | 两个各自独立的骨架实例共用一种自制绑定，接收方缩放到 94%。尚未测试跨骨架重定向，车站采用原第一人称交互。 |
| [存档](actors/recheck/save-restart.json) | 每条分支使用独立测试目录，依次启动并完全关闭 Chrome 六次。对照领取、选择、交付、读信、取消和确认重开，恢复未重复回调。另测[迁移与坏档](actors/C07.json)、[存储不可用](actors/story-browser.json)。 | 仅支持此次核验的 Chrome 本地同文件路径和同一测试配置。未将存档写进站台任务。 |
| [Orbit](actors/recheck/orbit.json) | 实际导入 [Orbit 样例](../../examples/character-style/samples/sources.json)。[待机](actors/recheck/orbit-step-0.png)、[挥手](actors/recheck/orbit-step-1.png)、[恢复](actors/recheck/orbit-step-2.png)朝向一致。重开再导入，0.55 秒的[全身](actors/recheck/orbit-full-reopen.png)和[特写](actors/recheck/orbit-close-reopen.png)均与前一张同机位截图的字节一致。缺资源与缺解码器后再导入成功。 | Three.js r180，样例与对应截图适用 [Orbit 的 MIT 声明](../../examples/character-style/samples/LICENSE-Orbit.txt)。不含任何商业游戏角色。 |

## 白模从哪里复建

[数据快照清单](../../production/inputs/source-manifest.json)锁定了原始层的选择、来源和许可。[原始资料对照](sources/REPORT.md)和[三维白模](production/k7-k9-browser-run.json)来自不同步骤。公开缓存包含的范围有限，核验一项时不要将相邻图层的精度外推过来。

1. 在有网络的制作机执行 `pwsh -File tools/preview/prepare.ps1 -Raw -Check`。先按 [来源登记](../../production/source-audit/config/sources.json)核对各源版本、基准和摘要，再按节点顺序重建 OSM 主路 165632713 的五点路线。格网投影距离与测地线长度分列，保留道口原点在可走路线之外。
2. 保持[周边要素清单](../../production/inputs/snapshot/kamakura.json)中的源 ID 和快照时刻。重新从原始 OSM 数据提取周边 51 条道路、4 条铁路及 1 条海岸线时，按该时刻的 way 节点顺序还原经纬度，并按各要素锚点核对顺序和裁剪范围。下载脚本只取得主路原件，外围线仍采用已登记的精简快照，未对所有周边线重取历史原件。
3. 对照 EPSG:6677 局部原点，以 X 向东、Z 向南，在 2 米网格上从神奈川县半米格网查最近格心，保留空格，按分米记录。复查 13,467 个有效格和 852 个空格。地形平滑和高差单独列示。
4. 按原始 PLATEAU 单幅的建筑源 ID 和[选区记录](sources/data/buildings.json)恢复地物，保留底高、外环、缺失高度与降级依据。矩形快照保留 71 栋，原始百米圆相交 33 栋。快照缺失的中庭不能凭外环补齐。遇到无许可、断路、缺面或无效高程，先核对[异常样本](sources/data/anomalies.json)，在新副本中修正并重新生成，保留原件。
5. 原始数据对照页独立于三维制作。重现本次三维白模用锁定快照运行 `npm --prefix production run build` 和 `npm --prefix production test`。交付浏览器页无需连接地图服务。真实手机、人工美术、Unity 编辑器和上线仍需按各自工单验收。
