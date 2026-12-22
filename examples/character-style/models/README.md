# 汐 · SHIO

原创角色，24 岁，海岸测绘师。银紫发、海玻璃色眼睛、编发与罗盘发饰是人物识别点。肩饰和靴面重复罗盘造型，外套背面按海浪裁出错落的下摆。网格、服装、骨架、动作及虹膜图案均由本项目生成。外部游戏角色仅供观察通用比例和材质表现，未引入其网格、纹理、骨架或动画。

## 怎么看

在角色着色室选择「特写」，拖动转头，滚轮缩放。浅笑、平静、微笑、眨眼与闭目可和三套画风独立组合。点「切换到岚」保留初版角色作对照。画面右上角可以旋转和回到初始机位。

直接打开 `Kanata-Shio.glb` 时，宿主应支持 glTF 2.0、骨骼蒙皮、形态键和 `KHR_materials_unlit`。六个动画片段分别为海风、招手、望远、微笑、眨眼、闭目。局部 +Y 向上、+Z 向前，单位米。默认姿势约 1.77 米高，含头发。整套模型约 10.45 MB，适合近景展示，密集路人仍需单独评估。

- 共用一套 34 关节骨架，17 个网格部件，233,104 个三角形。127,834 个顶点中有 22,933 个顶点混合了多个关节的权重。眼睛使用内嵌 2048 × 1024 贴图，细节和配色另用顶点色。
- 面部形态键为 `Smile`、`BlinkLeft`、`BlinkRight` 和 `SoftBrow`。在外部编辑器调节时，同名键需在相关网格一起改变。闭眼会同步收起眼部曲面并显示合拢的眼睑。手动改表情时请暂停会写入同一组形态键的片段。
- GLB 保留基础材质与部位标记。要还原网页着色，使用包内 `kanata-character-style.mjs` 的 `bindCharacter`，把加载后的角色组和头骨 `Head` 传入，选择 `daylight`、`sunset` 或 `moon`。导出时画风和镜头不写入网格。文件不带 VRM 人形映射或弹簧骨，VRMA 请使用独立的乘客 VRM 样例。

## 制作与许可

在 [KANATA 仓库](https://github.com/bubbleofmoon/kanata/tree/main/examples/character-style) 的 `examples/character-style` 下运行 `npm ci` 和 `npm run export:shio` 可重建并检查导出物。`npm run portraits` 生成四角度、表情和全身实拍。源码在 `shio/`。glTF 格式校验与 WebGL 回读之外，尚未在 Unity 编辑器和手机真机上验收。

原创部分随项目采用 PolyForm Noncommercial 1.0.0。保留随附的 LICENSE 和 NOTICE。Required Notice: KANATA · 彼方 (https://github.com/bubbleofmoon/kanata)
