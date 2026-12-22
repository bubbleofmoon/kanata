# ToonLab 部分源码

保留 [ToonLab 0.5.1 固定版本](https://github.com/call-me-sensei-app/toonlab/tree/7b4aba2722e9c031d0480001142421b8bac030f0/src/toon) 中的 faceShadowBake.js、bakeAttribute.js、headBone.js、texturePixels.js 及 [MIT 许可](LICENSE)。四份源码按原件引入，不带上游人物、贴图、完整 TSL 运行时或场景。

[人物模板](../../src/index.js) 在独立网格副本中调用烘焙器，[网页绘制](../../src/lighting.js) 负责 Three.js r180 的 GLSL 采样。移植时保留上游完整许可，单独核对目标版本的着色块、法线、坐标和方向。
