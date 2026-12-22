# 彼方 · 地图、影像、地物与规模试验

本目录对应候选工单 C08–C15（GitHub #59–#66），**只写 `lab/geodata/` 与 `docs/evidence/geodata/`**。
现有样片、数据、依赖均只读复用：`examples/sakura/node_modules` 内的 Three.js r180、esbuild、sharp、
playwright-core，本机 Chrome，以及 `examples/kamakura/data` 的公开来源快照。未安装软件、未联网抓取影像、
未登录或上传、未运行 Unity/MTree/Ames Stereo Pipeline。

## 边界与事实分类

- `real-readonly`：仓库中已有的公开来源快照（OSM/PLATEAU/神奈川地形），只读用于回归或对照。
- `synthetic-self-made`：本目录脚本按固定种子生成的像素、几何、相机和场景，**均明确标注为自制样例，
  不冒充实测**，不能作为真实地区、真实影像或实拍重建的验收证据。
- `blocked-real`：启动条件所需真实输入缺失，逐单记录缺失项、停止依据和最小补件。

## 快速复测

在仓库根目录运行（每个单也可单独运行）：

```powershell
node lab/geodata/c09/run.mjs
node lab/geodata/c11/run.mjs
node lab/geodata/c08/run.mjs
node lab/geodata/c10/run.mjs
node lab/geodata/c12/run.mjs
node lab/geodata/c13/run.mjs
node lab/geodata/c14/run.mjs
node lab/geodata/c15/run.mjs
```

产物在 `lab/geodata/dist/<单号>/`，自动化结果与浏览器证据在 `lab/geodata/test-results/<单号>/`，
逐项实测保存为 `docs/evidence/geodata/C08.json` 至 `C15.json`，详见[总表](../../docs/evidence/README.md)与另行使用实际资料的[原始数据复查](../../docs/evidence/sources/README.md)。

## 工具、版本与许可

| 工具 | 实际版本 | 许可/使用边界 | 来源 |
|---|---|---|---|
| Three.js | r180（0.180.0） | MIT，随离线 HTML 内联许可；只读复用 `examples/sakura/node_modules/three` | 本地既有依赖 |
| esbuild | 0.28.2 | MIT，仅本机构建 | 本地既有依赖 |
| sharp | 0.35.6 | Apache-2.0；随包原生依赖按各自许可，仅本机像素处理 | 本地既有依赖 |
| playwright-core | 1.66.1 | Apache-2.0，仅本机自动化；复用本机 Chrome | 本地既有依赖 |
| Chrome | 本机已装 | 只读运行，不登录、不下载、不收集凭据 | `C:\Program Files\Google\Chrome\Application\chrome.exe` |
| 既有地理快照 | 见各单 | OSM ODbL 1.0；PLATEAU PDL 1.0/CC BY 4.0；神奈川 CC BY 4.0 | `examples/kamakura/data`、`docs/research` |

所有自制样例与离线页面另记来源、版本、许可和加工说明，不混入既有地图图层。
