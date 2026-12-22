# 人物与动作的来源

- 着色室的[「汐」](../../../examples/character-style/models/README.md)与「岚」、乘客、交花样件和标尺由仓库代码生成。乘客的 [GLB 和 VRM 回读](../character-style/passenger.json)覆盖三份人物模板。自制素材随[项目许可](../../../LICENSE)。
- [Orbit GLB 与 Ekza 动作的文件记录](../../../examples/character-style/samples/sources.json)包含固定版本、摘要和字节数。对应[Orbit MIT 许可](../../../examples/character-style/samples/LICENSE-Orbit.txt)和[Ekza 动作说明](../../../examples/character-style/samples/LICENSE-Ekza.md)随附。`tools/licensed-clips.mjs` 从着色室目录执行，可复查样件和 [VRMA 驱动](../character-style/clip-review.json)。导入 VRMA 前先导入乘客 VRM，GLB 使用自带动画。
- [第三人称与展示浏览器记录](browser.json)、[复拍](C16.json)和[分支存档](story-browser.json)来自独立试验页。足滑测试使用自制步态。轨道筛选使用自制混合样件，未导入 DeepFish 或外部音视频。机位试验只用项目自有舞台和标尺。
- [着色器来源与取舍](../../research/character-shaders.md)和 [ToonLab 许可](../../../examples/character-style/vendor/toonlab/LICENSE)随源码保留。角色、材质槽映射、风格 JSON 和动作是四份独立输入。
