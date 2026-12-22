# 地图转换、场景模板与 Three.js 查看器

同一套流程读取[日坂快照和自绘图的登记表](config/inputs.json)，生成可编辑场景说明、中性和套色 GLB，以及各自的断网网页。网页试制版已在 Chrome 回读。Unity 制作工程仍需在编辑器内编译、导出和重开，当前包中的 GLB 全部由 Node 生成。

## 从两张地图开始

在仓库根目录执行。需要 Windows x64、PowerShell 7 和 Node，实测 Node 26。用 `tools/preview/prepare.ps1` 构建过的工作区可跳过安装和构建。

```powershell
npm --prefix generation ci --no-audit --no-fund
npm --prefix generation run build
npm --prefix generation run build:variants
Invoke-Item -LiteralPath .\generation\dist\kamakura\index.html
Invoke-Item -LiteralPath .\generation\dist\drawn\index.html
```

- 每张图在 `generation/dist/<地图名>/` 内得到 `base.glb`、`styled.glb`、`scene.json` 和 `index.html`。日坂有 71 栋建筑，自绘内陆图有 6 栋。自绘图使用 Tiled 对象层与本地比例。`drawn/chunks` 用于两个相邻块的穿越测试。
- 改画风用 [toon.json](templates/style/toon.json)。改地方性布景、树种和季节用 [rules.json](templates/dressing/rules.json)。还原模式在缺乏依据时留空。自由演绎额外读取 [design](design/) 中的设计指定。人物另有[独立模板](../examples/character-style/README.md)。
- 单窗校正放在 [corrections](corrections/)。`build:variants` 单独生成 `corrected-b3b`、`corrected-b5b` 和回退副本，保留初稿。对象被删除或墙段失效时检查失效清单。
- [Unity 工程](unity/KanataGenerator/README.md)使用同批输入，固定 UnityGLTF 提交。`check-data.ps1` 在 PowerShell 下加载简化数学类型，验证 C# 数据和几何流程。Unity 编辑器、资源序列化和真实 UnityGLTF 回读仍待验证。

## 复测与独立评审

[匿名评审工具](../tools/preview/README.md)可单独打包四组图对与两对短片，并在收齐评分后核对差异。以下命令会更新 `docs/evidence/generation` 下相应记录。请另存自己填写的评审表。评审人员只接收匿名图对与空表，配对键由保管人另存。试玩入口的拖动对照会显示版本，适合自查。

```powershell
npm --prefix generation test
pwsh -File generation/tools/check-data.ps1
npm --prefix generation run test:browser
npm --prefix generation run b5
npm --prefix generation run perf
node generation/tools/verify-b5.mjs
```

[四个视点与两段动态镜头](../docs/evidence/generation/b5/capture-summary.json)按相机和时钟冻结。动态样片按固定时刻采样，实际帧间隔见[三版本各三轮实走](../docs/evidence/generation/b5-perf.json)。自动版能复用道路、地形、建筑和部位校正，近景树冠、路肩、道口和花丛细节仍弱。只改一扇窗用于验证修改是否局部生效。人工评分、人工耗时与目标显卡复测留空。
