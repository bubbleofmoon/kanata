# 角色展示与动作 · 哪些能带进彼方

2026-12-22 核对。返回[制作工具候选索引](README.md)。**保留现有 Three.js 播放器，优先取用可单独验证的模型、动作和检查方法。** [送花委托](../pilot/flower-plan.md)首版继续用已有乘客。[双地图试验](../pilot/generation-plan.md)仍由 Unity 转换地图，Three.js 负责游玩与风格化。下面的角色工具不承担地形、路网或地域布景生成。

## 按要省的工时选

| 现在要验证什么 | 最省事的组合 | 这一步能交付什么 | 还缺什么 |
|---|---|---|---|
| [角色走停与足滑 #53](../tickets/candidates/C02.md) | VRoid 官方样例 A + 已核过来源的 Ekza 待机、走路 VRMA | 无需先做原创建模就能试换骨架 | 在目标角色上实测脚底漂移、坡面接触及停步 |
| [离线展示台 #67](../tickets/candidates/C16.md) | Orbit 的单个 MIT 样例 + 已有加载器 | 已在内存读回待机、挥手两段动作 | 断网浏览器目测、同帧复拍和设备成本 |
| [筛选基础动作 #68](../tickets/candidates/C17.md) | DeepFish 的基础动作先试点头、挥手 | 可评估已有动作和表情的表现 | [双人交花 #54](../tickets/candidates/C03.md) 仍要制作递出、接住、松手的双人对位 |
| [原创人物 #52](../tickets/candidates/C01.md) | 青龙工具配合 banipest 的多视图校形、Phoshco 的固定机位 | 先把形体对齐再试蒙皮和表情 | 角色设定、关节穿插与实际服装仍需校正 |
| [MMD 动作和镜头预演 #69](../tickets/candidates/C18.md) | B 站 MMD 在线动画工作室 | 用有权使用的本地素材排镜头，观察三渲二表现 | 角色格式、场景单位、碰撞和正式运行时另验 |

这些用法互相独立。Orbit 适合查加载器，VRoid 适合查标准人形动作，普通 GLB 的动画不能假定能直接套给另一角色。当前未给任何执行工单增加人物前置。

**换机时从哪里开始**　独立展示台的回读记录来自本地检查。仓库不附该工具、原始素材包或第三方游戏资源。在新检出上可从下文的 Orbit 上游项目取得最小查看器与样例，先核对文件摘要和许可，再在目标机器检查离线加载。只有需要验证 VRM 换骨架时才另备人形素材与 VRMA。个人可查看的文件与可随网页交付的文件分别列清单。

## 直接查了三个 GLB

按下表固定版本读取 GLB 头和 JSON 段，核对文件大小、骨架、片段名称、贴图引用与必需扩展。三份文件均未声明外部图像或二进制地址。只有 Orbit 另做了完整的内存回读。未安装新工具或把模型加入仓库。

| 上游文件 | 文件字节 | 首套蒙皮关节数 | 内置片段 | 离线加载的关键差异 |
|---|---:|---:|---|---|
| [Orbit](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/public/models/orbit.glb) | 112,728 | 9 | Idle、Wave | 无必需扩展，无贴图，适合排查动画接线 |
| [DeepFish](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/assets/dafeiyu.glb) | 18,278,392 | 25 | 6 段基础动作与 4 段另有限制的舞蹈同包 | 9 张内嵌图，使用无光照材质。要检查表情、材质和实际导出的动作清单 |
| [DeepSeek-chan](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/deepseek-locomotion.glb) | 3,252,440 | 16 | Idle、Walk、Run | 必需 Draco 和 WebP。现有独立展示台未配 Draco 解码器，原文件会被拒收 |

**Orbit 回读记录**　Node 26.8.1、Three.js r180。对照上游提交核验文件，SHA-256 为 `4b8e774c2a8d9c415b08be881a484f3fb62b9dd3109198a1e816807470434c55`。以本地单文件形式传给独立展示台的加载器，依次选待机、挥手、待机，各用 1/60 秒步长采样 60 次。9 个关节的世界矩阵均为有限值，三段中发生变化的关节数分别为 6、3、6。未渲染画面，不能据此判断美术质量、足滑或设备帧率。

复核时可在已有 Three.js 工程用 [GLTFLoader.parseAsync](https://threejs.org/docs/pages/GLTFLoader.html) 读取同一份字节，核对首套蒙皮和片段名，用 [AnimationMixer](https://threejs.org/docs/pages/AnimationMixer.html) 切换片段并逐步更新。对 Draco 样件另按 [Three.js 解码器说明](https://threejs.org/docs/pages/DRACOLoader.html)准备本地依赖，或由制作端输出未压缩副本。

## 首选人形动作试验

1. 从 [VRoid 官方样例说明](https://vroid.pixiv.help/hc/ja/articles/4402394424089-AvatarSample-A-Z)进入 [AvatarSample A](https://hub.vroid.com/characters/2843975675147313744/models/5644550979324015604)。A、B、C 有 Hub 下载入口，完整 A 至 Z 可在 Studio 选取。按条款用于角色试验，保留样例身份，禁止改标 CC0，不能用样例数据搭建捏人服务。正式角色仍用原创设定或逐件获准的模型。
2. 先配 [Ekza 的动作清单](https://github.com/ekza-space/ekza-studio/blob/0dc9309967654fc28bf8a351edc00450797f30cf/apps/web/public/library/animations/starter-pack.json)中的 `idle.vrma` 与 `walk.vrma`，有跑步需求再加 `run.vrma`。这 14 段转换自 Quaternius 的动作另有 [CC0 说明](https://github.com/ekza-space/ekza-studio/blob/0dc9309967654fc28bf8a351edc00450797f30cf/apps/web/public/library/animations/LICENSE.md)，许可范围不延伸到配套角色。
3. 可沿用 [pixiv 的 Three.js 绑定方式](https://github.com/pixiv/three-vrm/blob/v3.6.1/packages/three-vrm-animation/examples/loader-plugin.html)，由 VRM 人形骨架接收 VRMA。已有[轨道检查](game-candidates.md#动作从哪里来怎样在-threejs-上播放)只覆盖动作自带骨架。正式判断看平路走停、坡地转身和支撑脚漂移。若移动由控制器决定，要避免骨盆位移再带着整个人走一遍。

## 五个网页查看器能省哪些工作

### 先验收带动作的 GLB · Almighty Orbit

- **可取代码和样例。** [原作说明](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/README.md#L23-L29)列出 `public/models/orbit.glb`、九根骨骼、`Idle` 和 `Wave`。[许可说明](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/README.md#L79-L81)明确模型和脚本采用 [MIT](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/LICENSE)。同页的 [CC0](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/README.md#L103-L108) 指另库的 Orc Cook 和 War Boar。[Mixamo 合并工具](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/README.md#L45-L51)也是外链。
- **可省去编写第一版试播器。** 取用[包围盒取景和混合器初始化](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/src/main.js#L80-L98)、[按名切换片段](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/src/main.js#L40-L46)和 [GLB 结构检查](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/tools/verify-glb.mjs#L4-L20)。检查只要求有蒙皮、首套骨架有骨骼、两个片段名存在。切换会停掉上一动作，交花后还要安排挥手一次再回待机。上游用 [Three ^0.187.0 和 Vite](https://github.com/founden-bot/almighty-orbit-threejs/blob/5551c78635c0f3703109cfeb42fc88346da70e80/package.json#L13-L18)，把顶层 `await` 和绝对资源路径改成下文的离线加载。

### 让角色从站定过渡到走跑 · banipest/deepseek-chan-3d

[作者的中文制作记录](https://banipest.com/posts/deepseek-chan-3d/zh/)说明 DeepSeek 是示例角色名。作者用 GPT-6.3 Astra 编写 Blender Python，自己反复比较轮廓、补斜视图和筛选结果。对彼方的原创设定，建议先固定正、侧、背相机与比例，叠图看轮廓重合程度，再单独从两个斜角检查脸部体积，最后试表情和走跑。轮廓指标只能帮助找形体偏差，照明和动画仍需实看。

- **优先取步态代码。** [原地演示](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/README.zh-CN.md#L18-L25)使用带 16 根骨骼的 [`docs/deepseek-locomotion.glb`](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/app.js#L525-L529)。[转身与混合](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/app.js#L786-L817)把输入强度换成 `Idle / Walk / Run` 的权重，走和跑按各自时长同步步相。做[走停与足滑试验](../tickets/candidates/C02.md)时用碰撞后的实际移动速度驱动步频，实测平路和坡面。[眨眼、身体与尾巴](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/app.js#L691-L701)依赖专用骨名，换角色需另配。
- **生成资产也有许可。** [作者声明](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/README.zh-CN.md#L47-L49)把代码和生成的 3D 资产列为 [MIT](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/LICENSE)，Three.js 为 MIT，Draco 为 Apache-2.0。若用于正式人物，另核三视图与角色形象来源。原页带 [Three r187](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/vendor/three.core.js#L6)，[本地按相对路径请求模型，GitHub Pages 还会选用 CDN](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/app.js#L525-L544)，并[另载 Draco 解码器](https://github.com/banipest/deepseek-chan-3d/blob/37f99bf16377a1a25cc6bcf35662be366e030a56/docs/app.js#L598-L607)。只取步态逻辑并换用自有未压缩 GLB，可省去这部分依赖。

### 给收花人加反应 · DeepFish3D

先在原骨架核对单个动作。若只要点头或挥手，可按名称仅导出所需的获准动作。检查重新打开的产物包含哪些动画、形态键、图片和额外文件，另存待机回放和清单。未经单独许可的轨道不能留在交付物中。

- **按片段取用。** [原作者规约](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/CREDITS.txt#L3-L25)与[绑定模型说明](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/blender/README.md#L3-L25)标明模型、贴图和六段基础动作属 CC0，可按作者意愿署名「大肥鱼」by 不想待在银河系。[动作名对照](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/blender/tools/build_blend.py#L21-L26)中可选 `idle / wave / nod / tilt / spin / jump`，没有走路。[上游测试](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/tests/assets.test.js#L10-L25)要求 `assets/dafeiyu.glb` 也含四段非 CC0 舞蹈 `victory / newOutfit / summon / heroes`。与 `blender/dafeiyu_rigged.blend` 一样，交付前须挑选获准片段重导并回读，隐藏按钮仍会把动作一起发出去。
- **播放器与声音分查。** 原规约列出了原作的制作脚本，[网页仓库](https://github.com/Tianhang-Cheng/DeepFish3D/tree/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8)未见覆盖全部新增代码的统一许可。其[内置 Three.js](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/vendor/three/three.core.min.js#L6)也是 r180，[嵌入入口](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/src/index.js#L9-L29)可接收 `ArrayBuffer`，但[播放器](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/src/player.js#L12-L39)自建场景和渲染器，还依赖 `Expression` 贴图。[语音模块](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/src/voice.js#L1-L10)静态引入多份录音与歌曲数据。[网页版借物表](https://github.com/Tianhang-Cheng/DeepFish3D/blob/5dd8e5ed45e4f04ff10e04b7dbd48c36ef29d5d8/CREDITS.md#L5-L21)将哭声、演唱、舞蹈、配乐逐项列源，部分投稿注明禁止未经授权转载。静音不能解决分发授权。

### 制作角色对照图 · Phoshco/model-viewer

[MIT](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/LICENSE) 代码中，[筛选排序函数](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/src/sceneBuilder.utils.ts#L32-L61)可单独取用，[名称清洗](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/src/sceneBuilder.utils.ts#L10-L16)会删掉中日文。更有用的是[正侧背、面部和鞋部机位](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/src/scene/referenceSheet.ts#L38-L75)，可作为原创角色交付检查表。[截图实现](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/src/scene/referenceSheet.ts#L1-L9)依赖 Babylon.js，[角色从远端加载](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/src/scene/sceneBuilder.ts#L421-L431)，保留现有 Three.js 相机更省事。[曲目清单](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/docs/res/cam_motion/motion.json#L1-L18)分列音乐、镜头和动作。以 Specialist 为例，[动作说明](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/docs/res/cam_motion/Specialist%20%28Never%20End%20ver.%29/README.txt#L6-L21)禁商并列出署名，[镜头另有署名要求](https://github.com/Phoshco/model-viewer/blob/60a63ec47fdff0c9274ed45e7550942619868ed0/docs/res/cam_motion/Specialist%20%28Never%20End%20ver.%29/Rules.txt)。角色、舞台与音轨均不随代码一并取用。

### 复现机位与检查渲染 · Magi3Dviewer

**仅看做法。** [仓库](https://github.com/haojiezhe12345/Magi3Dviewer/tree/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d)、[主包](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/package.json)和[角色包](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/magia-exedra-character-three/package.json)未见明确的代码复用许可，按 [GitHub 许可说明](https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/customizing-your-repository/licensing-a-repository)保留为参考。可借鉴[预设记录的字段](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/src/viewer/controllers/presets.ts#L35-L53)，用自有角色 ID、动作时间、相机位置和目标复拍。其 Three ^0.182.0 流程读取[压缩 FBX 与 PNG](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/magia-exedra-character-three/loader.ts#L43-L73)，依赖[游戏特定的颜色、阴影与控制贴图](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/magia-exedra-character-three/loader.ts#L173-L198)。作者还记录了[缺失面部形态键与异常姿势](https://github.com/haojiezhe12345/Magi3Dviewer/blob/01ab4cfe3790f757b2cc4dacb19b6de9541dca2d/README.md#L27-L35)。不沿用游戏资源和着色器代码。

## B 站的页面可以直接拿来做什么

在桌面 Chrome 打开下列页面，检查可见菜单和文件格式。没有导入私人文件、实际导出视频或复用页面资源。

| 页面 | 本轮看到的功能 | 在彼方的用法 |
|---|---|---|
| [MMD 在线动画工作室 V4.1](https://www.bilibili.com/toy/MmdOnlineStudioV1/index.html) | 角色入口是 PMX、PMD，动作是 VMD，场景另收 PMX 或 GLB。提供三渲二、轮廓深浅、物理控制、截图和 MP4 导出入口 | 已有获准 MMD 素材时可直接试动作和机位。场景 GLB 默认按 10 倍适配，界面注明只作显示，不参与物理，不带入灯光或动画。不能据此校验米制地图、碰撞或 VRM 走停 |
| [米丝瑞尔](https://www.bilibili.com/toy/xzy-modelshow-Mithril/index.html) 与 [萨塔尼亚](https://www.bilibili.com/toy/xzy-modelshow-Satania/index.html) | 固定取景、透明 PNG、WebM 录制与时间轴。米丝瑞尔页还能在专属镜头和手动视角之间切换 | 参考收花前后的同机位对照、动作分类、拖动接管镜头和透明截图。未见允许随项目分发其人物或脚本的声明 |
| [Live2D 互动查看器](https://www.bilibili.com/toy/miku-live2d-rig/index.html) | 视线跟随、眨眼、物理、线框、图层分离和重置 | 借鉴表情调试面板。若另做二维对话立绘，再查 [Cubism 样例](https://www.live2d.com/zh-CHS/learn/sample/simple-model/)及[分类使用条件](https://www.live2d.com/learn/sample/model-terms/) |
| [假面骑士 3D 演示](https://www.bilibili.com/toy/kamenrider_3d/index.html) | 桌面页面明确提示仅限哔哩哔哩 App 内访问 | 未实测移动端。首轮无需依赖它 |

<a id="character-lighting"></a>

## 角色受光参考 · KKS Chara Studio

**已确认参考方向为 EndfieldKatsu 的人物光影。** [开源替代与网页实测](character-shaders.md)分开记录了直接复用部分和独立实现部分。对应的公开资料有塔罗斯菌的[前瞻演示](https://www.bilibili.com/video/BV11tat6zEfb/)与[后续测试](https://www.bilibili.com/video/BV1oxaB6QEt7/)。作者说明在 KKS Chara Studio 录制，项目不附游戏角色或贴图。[MuelDash 的英文演示说明](https://www.youtube.com/watch?v=K5HFi11HgLI)列出当时的 EndFieldStudio 0.9.43 和 EndField.Shader.CharacterNPR 0.71.0，描述了面部受光、头发高光、分材质表现和轮廓。这些是演示说明中的版本与效果，尚未核实两位发布者是否指同一发行包。

**可借鉴的部分**　把面部、头发、服装拆开观察。下表供 [#52 原创角色](../tickets/candidates/C01.md) 回读时选用，复拍可借用 [#67](../tickets/candidates/C16.md) 的机位记录。使用自己的模型和贴图，固定姿势、曝光与镜头，每次只改变一项。

| 对照 | 怎样观察 |
|---|---|
| 固定正脸，让主光从左侧转到右侧 | 鼻梁、眼窝和刘海投影是否突跳，明暗交界有没有遮住表情 |
| 固定光源，人物从正面转到侧面和背面 | 高光是否跟着头发体积，发梢、脸颊和耳边的轮廓有无断线或双线 |
| 保持同帧，轮换 VRM 与标准材质 GLB | 分别记录布料、金属或皮革的读感、缺失的材质通道和必要的网页补偿。没有对应材质时写明未测 |

**可直接复用的入口**　[pixiv 的 VRMLoaderPlugin](https://github.com/pixiv/three-vrm/blob/v3.6.1/packages/three-vrm/src/VRMLoaderPlugin.ts) 默认接入 [MToon 模块](https://github.com/pixiv/three-vrm/blob/v3.6.1/packages/three-vrm-materials-mtoon/package.json)，采用 [MIT](https://github.com/pixiv/three-vrm/blob/v3.6.1/LICENSE)。先用 [VRM 的 MToon 规范](https://github.com/vrm-c/vrm-specification/blob/94e82dd346fa6cf0337c4421728640e5252dd38e/specification/VRMC_materials_mtoon-1.0/README.md)中的明暗色、阴影过渡、边缘光和描边做对照。脸部专用阴影和发丝高光须看实测差距再决定是否额外制作。现有资料未确认 KKS 插件能导出 Three.js 材质，也未核实其源码和分发许可。本轮未安装、运行或移植该插件。

## 暂不纳入游戏工程

- **官方素材也要看软件分发条款。** [KAMATTE AI](https://kizunaai.com/download/kamatteaimodel/) 和 [Halloween 2026](https://kizunaai.com/download/kizuna-ai_halloween-2026-model/) 有官方下载，但[官方二创指南的三维模型条款](https://kizunaai.com/guideline/)明确禁止分发内置原版或改版模型的软件。公开网页和离线游戏包不随附这些模型。
- **按件采购或授权。** [VRoid Hub](https://hub.vroid.com/)、[BOOTH](https://booth.pm/ja/search/VRM)、[模之屋](https://www.aplaybox.com/)和 [Sketchfab](https://sketchfab.com/3d-models?features=downloadable&q=anime%20character)只作检索入口。对具体项目保存作者、原始页面、版本和条款，分开核验能否修改、用于游戏、随网页或离线包交付、商用，以及是否允许公开可提取的源文件。对角色、服装、纹理、动作、音轨分别记录。这里没有对某件商品作出授权判断。
- **本地资源查看和 Mod 管理。** [GameArkive](https://github.com/qiyuan-x/GameArkive)、[3DMigoto Mod Viewer](https://github.com/drelymk/mod_viewer)、[Nahida Desktop 的角色数据页](https://desktop.nahida.live/zh-CN/features/mod-manager/character-data)和 [AnimeStudio](https://github.com/Escartem/AnimeStudio)面向已有游戏文件或模组。提供的文档链接属于 Nahida Desktop。当前需要可编辑角色、可换骨架的动作和可随包交付的依据，暂不引入这些工具。

## 接入现有离线网页

遵循 [Unity 制作、Three.js 游玩](../adr/0005-unity-authoring-three-viewer.md)。Unity 交付标准材质 GLB 和独立地物说明。角色单独入场，送花委托仍按收花人 ID 推进。沿用[桜沢駅 Three 0.180.0](../../examples/sakura/package.json) 和 [esbuild 单文件构建](../../examples/sakura/tools/build.mjs)，在异步初始化函数中把内嵌 GLB 的有效字节交给 [parseAsync](https://github.com/mrdoob/three.js/blob/0af9729d0c143a86a1d725d6e2c3ad83301f3f34/examples/jsm/loaders/GLTFLoader.js#L546)，用 [clipAction](https://github.com/mrdoob/three.js/blob/0af9729d0c143a86a1d725d6e2c3ad83301f3f34/src/animation/AnimationMixer.js#L551) 创建动作，在现有主循环里设置[动作权重](https://github.com/mrdoob/three.js/blob/0af9729d0c143a86a1d725d6e2c3ad83301f3f34/src/animation/AnimationAction.js#L276)并调用 [mixer.update](https://github.com/mrdoob/three.js/blob/0af9729d0c143a86a1d725d6e2c3ad83301f3f34/src/animation/AnimationMixer.js#L670)。保留所用 MIT 版权与许可文本。断网重开后检查贴图、动作切换、脚底接触和文件增量，移植到日坂前复看[加载器路径与别名](game-candidates.md#接进现有街区时要复核什么)。
