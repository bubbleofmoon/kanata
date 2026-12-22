# 镰仓日坂 · 本地漫游候选

从地球定位进入街景，沿约 92.55 米的日坂走到道口北侧。W 和 S 行走，拖动环视，B 切换白模。看[逐单实测](../docs/evidence/README.md)和[当前制品核验表](../docs/evidence/production/verification-status-matrix.json)。原始手调样片保留在 [examples/baselines](../examples/baselines/)。

## 构建与核验

在仓库根目录运行。首次用锁文件还原依赖。`npm test` 检查模型、场景规则、操作状态、单页和本机回滚。额外的浏览器测试会更新 `docs/evidence/production` 的图片和测量。用独立目录保存希望保留的旧测量。

```powershell
npm --prefix production ci --no-audit --no-fund
npm --prefix production run build
Invoke-Item -LiteralPath .\production\dist\Kanata-Production.html
npm --prefix production test
npm --prefix production run verify:browser
npm --prefix production run perf -- high
pwsh -File production/tools/clean-rebuild.ps1
node production/tools/write-browser-status.mjs
```

Chrome 测试包括进入和取消、反复走停、双指模拟、低画质、禁用 WebGL、离线打开和本机子路径。`clean-rebuild.ps1` 使用已缓存的 npm 包，在新的临时目录构建两个副本并复建其中一个。`npm --prefix production run verify:gate` 只检查发布条件，未通过时返回 3。当前确实缺少手机实测、人工画面复核和上线批准，公开站点保持原样。

## 数据边界

可玩版本使用 `inputs/snapshot` 的公开数据快照。场景以 35.3066013°N、139.5020923°E 为局部原点，X 向东，Y 向上，Z 向南，单位米。地形缺值保留为空。列车造型、季节、树木、门窗、挡墙和细部陈设包含艺术设计。

[原始资料核查](source-audit/README.md)另行读取 OSM、神奈川县 0.5 米裸地格网、正射图及 PLATEAU CityGML。它用于对照原始路线和快照，保留各自的范围、过滤和误差。原始缓存不入库。首次获取和复测可在仓库根执行 `pwsh -File tools/preview/prepare.ps1 -Raw -Check`，详见[结果与限制](../docs/evidence/sources/REPORT.md)。
