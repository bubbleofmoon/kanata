# 日坂原始资料复查

[核查结果](REPORT.md) · [原始资料登记](../../../production/source-audit/config/sources.json) · [脚本和方法](../../../production/source-audit/README.md) · [公开来源许可](../../../NOTICE)

在含依赖的仓库根目录执行 `python -X utf8 production/tools/fetch-area.py --ortho`，接着执行 `python -X utf8 production/source-audit/run_all.py`。前者取得四份限定资料并校验摘要，后者从本地缓存重建、核对和生成 `dist/source-audit/kamakura-source-audit.html`。来源变化时先复核新版本与授权。`production/.scratch/raw` 中的原始包未随源码分发。

实测资料页可以对照路线、格网、建筑与航片。格网重采样误差、建筑筛选和中庭缺失详见报告。未用独立地面控制点复核影像偏移，也没有从单张正射图推出建筑高度或立面。
