# 彼方 B 线 · Unity 制作工程（KanataGenerator）

**状态说明（如实）：** 本机没有安装 Unity 编辑器，无法编译、运行、打开场景或调用 UnityGLTF 导出。本目录提供可移交显卡机的完整 C# 源码、依赖清单、输入/配置副本和编辑器入口，**以下 Unity 项均未实测**：重开场景、编辑、UnityGLTF 导出、GLB 材质回读、URP/内置管线兼容性。不得把 Node 侧 `dist/<map>/*.glb` 当作 Unity 生成物；Node GLB 根节点和 asset 已明确标注 `NOT a Unity export`。

## 目录与依赖

- 目标编辑器：Unity `6000.3.10f1`（`ProjectSettings/ProjectVersion.txt`）。首次用 Unity Hub 打开时，缺失的 ProjectSettings 由 Unity 生成。
- 导出包：Khronos `UnityGLTF` 2.25.1，固定提交 `83f59f16035fc4c45343b16ca65088573a12f671`，MIT；在 `Packages/manifest.json` 以 UPM git 依赖声明。首次解析需联网，解析后应记录 `Packages/packages-lock.json`、实际包版本和 `Library/PackageCache` 摘要。
- 渲染管线：默认内置管线 Standard 材质；若改用 URP/HDRP，需复核 `StyleTemplate.CreateMaterial` 与 UnityGLTF 材质兼容表。
- 未复制/未安装 PLATEAU SDK、CityBuilderToolkit、ProceduralToolkit、MTree、UMA、CityGen3D；本工程按公开规格独立实现适配层，未引入收费包。
- 输入与配置已由 Node `syncUnityInputs` 同步到 `Assets/StreamingAssets/inputs/`（含 `input-manifest.json` SHA-256 清单、`config/toon.json`、`config/rules.json`、`config/design/*.json`、`config/corrections/*.json`）。它们是原始输入与模板的只读副本；正式来源与许可见 `generation/config/inputs.json`。

## 入口

菜单（Unity 顶部）：

1. `KANATA/1. 生成日坂基础场景并导出`
2. `KANATA/2. 生成自绘内陆弯路并导出`
3. `KANATA/3. 应用 B3b 校正副本并导出`
4. `KANATA/4. 应用 B5b 单处手修副本并导出`
5. `KANATA/5. 重开场景并核对样楼`
6. `KANATA/6. 查询选中对象来源`

批处理（示例，路径按目标机器调整）：

```powershell
& "C:\Program Files\Unity\Hub\Editor\6000.3.10f1\Editor\Unity.exe" `
  -batchmode -nographics -quit `
  -projectPath "C:\path\to\kanata\generation\unity\KanataGenerator" `
  -executeMethod Kanata.Generator.EditorTools.KanataGeneratorMenu.BatchGenerateAll `
  -logFile "C:\path\to\kanata\generation\test-results\unity-batch.log"
```

`-nographics` 只用于纯生成/导出；若 UnityGLTF 或材质烘焙需要 GPU，请去掉 `-nographics` 并在显卡机记录 GPU/驱动。

## 生成物位置

- Unity 场景：`Assets/Scenes/kamakura.unity`、`drawn.unity`、`kamakura.b3b.unity`、`kamakura.b5b.unity`（分别重开后可用 `KanataSceneInfo`/`KanataObjectInfo` 查询 `MapId`、`BuildingCount`、`BuildingId`、`SourceId`、`BaseElevation`、`TotalHeight`、`GeometryHash`、`ModuleId`、`CorrectionId` 等）。
- 导出目录为 `generation/dist/unity/<runId>/`。四个版本分别使用 `kamakura`、`drawn`、`kamakura.b3b` 和 `kamakura.b5b`
  - `unity.scene.json`：独立场景说明（局部米制 X 东 Y 上 Z 南；对象几何摘要/部位/来源/路线/视点/校正/风格私有参数）。
  - `unity-styled.glb`：UnityGLTF 标准材质导出（套用风格模板配色）。
  - `unity-base.glb`：白模中性配色标准材质导出。
  - `unity-export-report.json`：成败、错误、警告、对象数与校正失效清单；缺来源/空导出会明确报错，不写成成功。
  - `unity-reopen-check.json`：重开场景后按组件查询样楼的结果。

## 坐标、材质与可编辑性约定

- 局部约定与 Node/glTF/Three.js 一致：`X 东、Y 上、Z 南`，单位米；地形高程为分米整数值转米，缺值保留清单并仅在渲染网格用 8 邻域填充。
- Unity 编辑坐标采用 `X = -东、Y = 上、Z = 南`；`KanataUnityGlbExporter` 依赖 UnityGLTF 导出时的 X 轴反向转换还原 glTF `X 东`，避免镜像或重复翻转。Unity 网格在反射 X 后同时交换三角形绕序以保持正面朝外。
- 每栋建筑只保留一套外壳；短边（<1m）、凹角、24 栋扇形不安全屋面回退平顶在 `FacadeBuilder` 中与 Node 规则对齐；稳定 `edgeId/moduleId` 用于校正重放。手工校正文件独立位于 `StreamingAssets/inputs/config/corrections/`，删楼/拆墙失效会写入 `unity.scene.json` 与导出报告，不迁移邻栋。
- 风格模板参数（配色、受光、私有 ink/fog）独立于几何；Unity 端材质只作标准 PBR 导出，网页私有描线/雾效由 Three.js 绑定。布景/季节不写入基础模型。

## 显卡机必做核对（当前均未测）

1. 首次打开记录 Unity 版本、管线、UPM 解析的实际包与许可证；确认 `org.khronos.unitygltf` 编译成功。
2. 运行菜单 1/2 生成两张图，再运行菜单 5 重开核对：`unity-export-report.json` 的 `ok=true`、样楼 `BaseElevation=29.33`、`TotalHeight=7.4`、`SourceId=bldg_87c8d734-3be0-438f-9969-1bf2e0bbadf8`。
3. 用独立 GLB 读取器/Three.js r180 GLTFLoader 断网读回 `unity-styled.glb` 与 `unity-base.glb`，核对原点、东/南 1m、已知高程点误差 ≤0.01m、法线、材质、透明玻璃与贴图；目前直接调用 `GLTFSceneExporter.SaveGLBToByteArray`，若与包签名不一致，按报错修正 `KanataUnityGlbExporter.cs` 并保留失败记录。
4. 在编辑器中选中一栋楼，确认 `KanataObjectInfo` 可查，改一处临街窗或入口后保存重开、重新导出并回读；再应用 B3b 校正副本，确认失效/撤销行为与 Node 自检一致。
5. 记录导出警告与失败回退（如组件冲突时单独烘焙或退回素墙），不要以未验证的 Unity 导出替代 `dist/<map>/` 的 Node 独立验证件。
