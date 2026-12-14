# 彼方 · KANATA

从地球飞到日本镰仓，沿日坂走向海边，在江之电道口前停下。

**[在线体验 3D Demo](https://bubbleofmoon.github.io/kanata/)　·　[下载离线 HTML](https://raw.githubusercontent.com/bubbleofmoon/kanata/3cc1b7baab6c3187355528610e0cc270c67345c4/index.html)　·　[实验源码](https://github.com/bubbleofmoon/kanata/tree/prototype/kamakura-3d)**

![从日坂望向海边](docs/evidence/pc-58.webp)

使用支持 WebGL 2 的浏览器。点击「进入 3D 街景」，按住 W / S 或屏幕箭头移动，拖动画面转头。按 R 回正，B 切换白模，Esc 返回地球。离线版请将链接另存为 HTML 再打开。

## 目前做到哪里

样片验证了约 92.5 米的连续三维漫游。道路、建筑和地形有公开数据依据，细节为艺术演绎，不用于导航。地球和局部街区通过转场衔接，目前仅镰仓可进入。

- [技术路线](docs/research/approach.md) · [实地几何核查](docs/research/kamakura-geodata.md) · [街景覆盖核查](docs/research/imagery-audit.md)
- [Demo 实测和限制](docs/demo-validation.md) · [术语](GLOSSARY.md) · [架构决策](docs/adr/)
- [正式规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) · [规格副本](docs/spec.md) · [六项实施计划](docs/plan.md) · [agy App 启动词](docs/agy.md)

`main` 保存正式规划和实测证据。实验代码留在 `prototype/kamakura-3d`，可按该分支的 README 从源码构建。`gh-pages` 发布单文件样片。正式工作从 [#7 可重建的日坂白模](https://github.com/bubbleofmoon/kanata/issues/7) 开始。请勿直接合并实验分支。

## 使用与授权

项目原创代码公开可读，采用 [PolyForm Noncommercial 1.0.0](LICENSE)。超出该许可的商业应用需另获相关权利人许可。可通过 [GitHub Issues](https://github.com/bubbleofmoon/kanata/issues) 联系维护者，请勿在公开工单披露商业机密。

[NOTICE](NOTICE) 列明独立条款。道路为 [© OpenStreetMap contributors](https://www.openstreetmap.org/copyright)，建筑基于[镰仓市 PLATEAU 2024](https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024) 加工，地形由[神奈川县 2021 年度格网](https://www.geospatial.jp/ckan/dataset/kanagawa-2021-pointcloud)采样、平滑。データ提供：（神奈川県環境農政局緑政部森林再生課）。地球底图来自 Natural Earth，三维渲染使用 Three.js。
