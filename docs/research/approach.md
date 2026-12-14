# 怎样把镰仓做成可漫游的动画街景

**优先选择公开地理数据建模，再统一渲染。** 用道路和高程锁定下坡看海的关系，用建筑底面和高度约束天际线，用可替换的屋顶、窗格、挡墙、绿植和灯光建立画风。相机移动时多个角度共享同一几何。对这个地点，最值得投入的是道口前后几十米的轮廓、尺度和遮挡。

## 三种方案的取舍

| 方法 | 能解决什么 | 日坂上的限制 | 决定 |
|---|---|---|---|
| 单帧重绘与切换 | 低成本探索构图与配色 | 无法确认转身时物体背面，也没有连续近景视差 | 只做美术参考 |
| 道路、地形、建筑与程序化细节 | 有尺度、有遮挡、可交互，可按地物类型上色 | LOD1 缺精细立面，树种、材质、地标要补 | 首版主线 |
| 多视角摄影测量或高斯泼溅 | 在有密集视角时保留真实外观，可试三维风格迁移 | 北坡连续覆盖未证实，街边车辆和行人遮挡、训练计算量、再分发许可均需核查 | 有合法连续采集后再小范围对照 |

[几何与地形审计](kamakura-geodata.md)查到了县级激光、半米地形格网及 PLATEAU 建筑。[影像审计](imagery-audit.md)显示，道口 120 米内能确认的 11 张 Panoramax 全景集中在东西向的国道。相邻全景中位间距约 17.5 米，不能据此承诺北侧坡道多个视角的精确重建。Mapillary 覆盖未独立核实。没有进行照片重建训练，不能声称它在该地点一定失败。

## 社区里能复用什么

- [OSM2World](https://github.com/tordanik/OSM2World) 可以将 OSM 转为三维场景，适合比较道路、建筑和导出结果。[Streets GL](https://github.com/StrandedKitty/streets-gl) 可研究在线三维城市的组织与渲染。样片走了更小的专用数据路径，两者都没有作为运行依赖打包。
- [PLATEAU SDK for Unity](https://github.com/Project-PLATEAU/PLATEAU-SDK-for-Unity) 能导入日本城市模型。以后迁移时用同一原点和四个机位检查尺度，避免重做地理核验。[Unity Toon Shader](https://github.com/Unity-Technologies/com.unity.toonshader) 可评估分层着色。SDK 与地图内容的授权分别核查。
- [Three.js Toon 材质示例](https://threejs.org/examples/webgl_materials_toon.html) 展示色阶控制。实验使用它配合自定义海天着色、简化建筑和植被实例。三维风格的稳定性仍要看材质空间、远景雾、几何细节和移动时是否闪烁。
- [Nerfstudio 自采数据流程](https://docs.nerf.studio/quickstart/custom_dataset.html) 需要相机姿态，可用 COLMAP 处理照片或视频。[StyleGaussian](https://kunhao-liu.github.io/StyleGaussian/) 在已建好的三维高斯表示上尝试风格迁移。成果不是可直接编辑的道路、碰撞体和建筑分层。[原始高斯实现的许可](https://github.com/graphdeco-inria/gaussian-splatting/blob/main/LICENSE.md) 有研究和非商业限制，使用任何实现前逐项核查代码、权重与依赖。
- [Google 街景规则](https://www.google.com/permissions/geoguidelines/)限制截图、脱离服务下载与提取。不能将免费浏览等同于可用于建模或打包再分发。本次未采用 Google 图像。[CC0 道口实拍](https://commons.wikimedia.org/wiki/File:Kamakura_koukou_mae_Fumikiri_-_02.jpg)可核对道口构图。实验不带街景照片。

## 何时值得改用实拍重建

先在一小段有授权的路线采集双向重叠视角，留出若干机位作盲测。记录相机注册率、局部尺度漂移、遮挡缺口、显存和加载成本。对比同一镜头下的建筑边界、回头稳定性和可编辑程度。只有当它明显改善主线难以表现的细节，且权利和部署成本清楚时，再把重建结果作为局部资产引入。
