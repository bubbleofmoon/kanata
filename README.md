# 彼方 · 镰仓三维技术实验

[打开 Demo](https://bubbleofmoon.github.io/kanata/) · [正式规划](https://github.com/bubbleofmoon/kanata/tree/main)

**实验分支，勿合并到主分支。** 本样片验证沿同一几何场景前进、回头、切换白模和夏日渲染。全程约 92.5 米，终点在道口前。电车、屋顶、植被、围墙、海面和远岛均是程序化演绎。镜头沿路移动，不能任意进入街巷或屋内。

使用带 WebGL 2 的现代浏览器。点击「进入 3D 街景」或持续放大地球。按住 W/S 移动，A/D 或拖动环看，R 回正，B 切换白模，Esc 返回。屏幕箭头支持短按与长按，底部滑条用于跳转。

## 从检出版本构建

建议 Node.js 22 或更新版本。在此分支运行以下命令。

```sh
npm ci
npm run build
```

双击 `dist/index.html`。也可使用 `npm run dev`，访问 http://127.0.0.1:4173/ 。运行时无需在线数据 API，构建时由 esbuild 将依赖、数据和地球纹理打进单个 HTML。

## 实验数据

三个公开快照均已随分支提供，普通构建不需要重新获取原始资料。详见 [NOTICE](NOTICE)。

- `data/kamakura.json` 包含从 [OSM](https://www.openstreetmap.org/way/165632713) 提取的道路和轨道，按 ODbL 1.0 分发。实验脚本 `node tools/import-osm.js kamakura export.json` 读取 Overpass 的 `out geom` 导出。固定节点序号仅适合原快照，更新前必须检验道口节点 3937261506 和方向。
- `data/plateau.json` 包含[镰仓 2024 年度 CityGML](https://www.geospatial.jp/ckan/dataset/plateau-14204-kamakura-shi-2024) 的 LOD1 底环和实测高度字段，已排除无效值。演绎的窗格、屋顶和颜色不代表真实立面。
- `data/terrain.json` 来自[神奈川县地面格网](https://kanagawa-pointcloud.s3.ap-northeast-1.amazonaws.com/2021/01/LP/Grid/CSV/09/MD/52/09MD5232.zip)，采样间隔 2 米，数值单位为分米。再生后两份数据需 Python、pyproj 与相应原文件，运行 `python tools/terrain.py 52397460_bldg_6697_op.gml 09MD5232.zip`。
- 道口为局部原点，东、上、南分别为 X、Y、Z。建筑和格网使用日本第 IX 带，路线在街区尺度内用切平面近似。实验为演绎平滑了路面，并以局部切线简化轨道和海岸，不适用于导航或测量。

代码采用 [PolyForm Noncommercial 1.0.0](LICENSE)，超出范围的使用请先联系维护者。第三方数据与 Three.js 分别保留自己的条款。
