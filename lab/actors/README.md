# 人物、展示与预演实验目录（lab/actors）

全部资产由 `tools/` 下脚本程序生成，**不含第三方角色、贴图、动作或音频**。构建产物写入 `dist/`，测试输出写入仓库根 `test-results/actors/`；两者及 `.scratch/` 均已被 `.gitignore` 忽略。

## 快速构建与测试

先在仓库根目录用 `pwsh -File tools/preview/prepare.ps1` 构建，或分别在 `examples/sakura` 和 `examples/character-style` 中执行 `npm ci`。下列命令从 `lab/actors` 运行。

```powershell
node tools/build.mjs
node tools/verify-avatar.mjs
node tools/verify-locomotion.mjs
node tools/verify-flower.mjs
node tools/verify-thirdperson.mjs
node tools/verify-crowd.mjs
node tools/verify-showcase-core.mjs
node tools/verify-filter.mjs
node tools/verify-mmd.mjs
```

以上 Node 自动化在当前工作树全部退出码 0（详情见 `docs/evidence/actors/` 与 `test-results/actors/`）。

## 离线页面（单文件 HTML，可离线双击打开）

- `dist/avatar.html`：#52 自制 VRM 1.0 / 标准 GLB 回读、MToon 开关、弹簧骨近似、姿势与表情、固定机位。
- `dist/locomotion.html`：#53 平路/8°坡走停、步频同步、足滑自动往返测量。
- `dist/flower.html`：#54 双人交花表演、取消/中断/重播/文本回退。
- `dist/thirdperson.html`：#55 坡道/台阶/门框第三人称、键鼠与双指触摸、第一人称切换。
- `dist/crowd.html`：#56 4 套程序外观配方与同屏开销测量。
- `dist/showcase.html`：#67 离线 GLB 展示台（内置自制 9 关节 Idle/Wave 样件，可导入本地 GLB；非 Orbit 上游文件）。
- `dist/filter-viewer.html`：#68 白名单导出后的合成 GLB 回读。
- `dist/mmd.html`：#69 本地标尺、机位与近似三渲二核对（无在线 MMD 输入）。

## 真实浏览器验收

```powershell
node tools/verify-browser.mjs        # 覆盖上述 8 个页面
node tools/verify-showcase.mjs       # #67 更细同帧复拍/像素比较
```

[桌面 Chrome 与模拟触控](../../docs/evidence/actors/browser.json)已运行。第三人称页面接入[人物模板](../../examples/character-style/README.md)，可切换三种画风，或导入着色室保存的 JSON。更多 VRM、VRMA 和 Orbit 实物回读见[来源与测试说明](../../docs/evidence/actors/provenance.md)。

## 生成器与工具

- `tools/make-avatar.mjs`：自制 24 关节乘客 VRM/GLB/PNG；`tools/make-stage.mjs`：自制 9 关节展示样件；`tools/make-ruler-stage.mjs`：自制米制标尺舞台。
- `tools/make-mixed.mjs` + `tools/filter-glb.mjs`：#68 合成混合样本与白名单导出器（`--allow idle,nod,wave`、`--prune-morph-targets`、`--manifest`）。
- `tools/verify-orbit.mjs`：本地提供 Orbit 样例时核对其字节数/SHA-256/9 关节/Idle/Wave。上游样例已单独放在 `../../examples/character-style/samples/orbit.glb`。
- `tools/lib/glb.mjs`、`png.mjs`、`software-render.mjs`：纯代码 GLB/PNG 工具与 Node CPU 软件投影（明确标注非 WebGL，不冒充浏览器截图）。
- `src/common.js`：Three r180 加载器、MToon 近似开关与弹簧骨近似；后续可把 `createMToonRig` 替换为官方 `@pixiv/three-vrm` 入口，角色资产接口和机位保持不变。

来源、版本、许可与署名分列见[记录](../../docs/evidence/actors/provenance.md)。
