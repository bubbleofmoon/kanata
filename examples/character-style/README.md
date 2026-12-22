# 人物风格模板

[调研与源码对照](../../docs/research/character-shaders.md) · [人物与场景分离](../../docs/adr/0006-character-style.md) · [模板参数](presets/)

用 Three.js r180 的 WebGLRenderer 在已有角色上切换晴空、暮色、月白。风格模板只存颜色、明暗、高光、边缘光和线宽。部位映射标明这份模型哪里是脸、头发、布料、皮革、眼睛或金属。两者各自导入导出，都不包含角色资产、动作或地图。

## 新角色 · 汐

[带动作的 GLB](models/Kanata-Shio.glb) · [部位与骨架说明](models/README.md) · [生成源码](shio/) · [同表情多角度](../../docs/evidence/character-style/shio-angles.png) · [全身与背面](../../docs/evidence/character-style/shio-poses.png) · [导出校验](../../docs/evidence/character-style/shio.json)

![汐在三套画风下的实际面部表现](../../docs/evidence/character-style/shio-faces.png)

## 直接预览

直接双击 [Shio.html](Shio.html) 可断网试玩。[岚和汐的对照](../../docs/evidence/character-style/arashi-shio.png)使用同一晴空模板和主光角度，各按自身特写机位取景。要重新构建，进入本目录后运行以下命令。需要 Node 22.12 以上或 Node 24/26，首次还原依赖需可用的 npm 缓存或网络。网页成品可断网打开。

```powershell
npm ci --no-audit --no-fund
npm run build
Invoke-Item -LiteralPath .\dist\character-studio.html
```

1. 默认显示原创海岸测绘师「汐」。选择「特写」和表情，点击「切换到岚」查看初版。用「导出 GLB」保存汐的独立蒙皮模型和六段动作。拖动环视，滚轮缩放，双击恢复。用右上角的转身按钮固定主光转人，或用光影区的太阳按钮固定姿势转灯。空格暂停动作，R 回正。
2. 选择模板，再切到「对比」并拖动中线。两侧使用同一姿势和相机。截图只保存透明背景的角色和所选对比结果，不含控件。
3. 本地打开内嵌资源的 GLB 或 VRM。GLB 使用已有动作，VRM 还可以继续导入 VRMA。文件留在当前页面内存中。单文件上限 200 MiB，外链、Draco、Meshopt 和 BasisU 压缩需要先在制作端处理。
4. 如果自动识别不准，打开「材质分配」手动改正，先保存映射再应用。角色换版本后按材质列表检查匹配。移除覆盖可点「恢复自动分配」。
5. 保存画风时点「导出风格模板」。在其他角色上导入该 JSON 即可复用。手工改颜色时用六位 sRGB 十六进制。未知版本、非法颜色和越界参数会被拒绝，当前有效模板保留。

## 在已有 Three.js 工程套用

构建后可直接复制单文件 `dist/kanata-character-style.mjs`，它内含三套预设和脸影烘焙，唯一的外部导入为宿主的 `three`。把下方 import 路径换成这个文件即可。[便携版接入示例](PORTABLE.md)也随独立模板包提供。

把 `src/`、`presets/` 与 `vendor/toonlab/` 保持目录结构。绑定时使用模型的独立根节点与中性姿势。不要传入整个场景。如果是 VRM，先注册 pixiv 的 VRMLoaderPlugin，并在更新骨架后传入原始头骨。方向向量从角色指向主光，使用世界坐标。角色朝向默认为局部 +Z。

```js
import { bindCharacter, presets } from './src/index.js';

const look = bindCharacter(characterRoot, {
  preset: presets.daylight,
  head: vrm?.humanoid.getRawBoneNode('head'),
  slots: savedMap?.slots ?? {},
  faceBake: 128,
});

// 加到已有帧循环。先由宿主更新混合器、VRM 和相机。
function syncLook(direction, color, width, height) {
  look.update({ direction, color, width, height });
}

look.setPreset('sunset');
look.enable(false);  // 显示原材质
look.enable(true);
look.dispose();      // 换模型时释放模板资源，材质与几何恢复原引用
```

`width`、`height` 使用 CSS 视口像素，`strength` 默认 1。贴图和骨架仍由宿主管理。普通 GLB 可省略 `head`，也可以显式传自有头部节点。名称识别不清时给网格设 `userData.characterRole`，或按 `look.report.slots` 的结构键建立 `slots`。可选值为 `base / fabric / skin / face / hair / metal / leather / eyes / keep`。`keep` 保留原材质，适合虹膜、眉毛、透明叠片和专用着色。`forward: [0,0,-1]` 可校正反向导入的角色。`faceBake` 支持 128、256 或 0。`outlines:false` 关闭额外描边壳，VRM 原生描边按材质控制。

## 复用与限制

- 直接复用 [ToonLab 0.5.1 的脸影烘焙](vendor/toonlab/README.md)，对拷贝的脸部几何生成投影坐标和阈值图。当前 GLSL 按头部空间左右镜像采样，渲染时不需要 ToonLab 整套渲染器。鼻影依据面部体积估计。整张身体共用一个材质槽时应先分区。缺少有效面时回退普通受光，未绑定独立头部时随根节点转动。
- 使用 [pixiv three-vrm 3.6.1](https://github.com/pixiv/three-vrm/tree/v3.6.1) 加载 VRM。普通 VRM 材质保留 MToon 的贴图与遮罩，专用头发、有效脸影使用当前绘制程序，保留原生描边通道以避免双线。普通 GLB 使用材质槽、顶点色和标准贴图。特定引擎的专用着色器、复杂纹理动画与合批后的任意材质无法保证等价。
- 头发亮带用头部上轴和法线近似发流。刘海投影依赖宿主启用阴影、头发投影与面部接收阴影。没有烘焙外部游戏贴图或复刻 KKS 插件。折叠的双面薄片默认不加外壳，以免背面涂黑。实例网格需要先拆成可独立绑定的节点。
- 原创代码遵循[仓库许可](../../LICENSE)。Three.js、pixiv 运行库和 ToonLab 的 MIT 文本随 HTML 保存。[Orbit 与动作文件](samples/sources.json)各自遵循[Orbit MIT](samples/LICENSE-Orbit.txt)和[Ekza / Quaternius CC0](samples/LICENSE-Ekza.md)。本工程不提供商业游戏人物或音乐。

## 复测

```powershell
npm test
npm run export:shio
npm run portraits
# 下两项先按 lab/actors 的说明构建自制乘客
node tools/passenger.mjs
node tools/licensed-clips.mjs
```

`npm test` 覆盖共享几何、材质数组、脸影、原材质恢复、关节旋转与位移，再用离线 Chrome 检查同帧、主光左右、导入导出、拒收外链、VRM 原生轮廓和触控模拟。其余两项检查独立生成的 24 关节乘客及上游样例。短时帧间隔只是当前样件的抽样，不能替代整街或手机实测。
