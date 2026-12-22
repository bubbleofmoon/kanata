# 送花委托剧情与存档实验目录（lab/story）

## 目录

- `content/flowers.story`：可编辑分支剧本（稳定节点 ID、条件选择、任务意图）；改台词/条件只需编辑此文件并重建，不改场景代码。
- `src/task-store.js`：送花任务的**唯一权威状态**（未接取/持花/已交付、收花人、回信与已读集合、幂等交付）。
- `src/runtime.js`、`src/expression.js`：离线分支运行时（只读任务状态，通过 intent 请求变更；支持返回、暂时收起、重复对话）。
- `src/save-core.js`、`src/versions.js`：存档 schema v2、内容版本 1.0.0、v1 迁移、损坏/丢失人物/存储不可用安全回退、诊断与重开备份。
- `tools/compiler.mjs`、`preflight.mjs`、`compile.mjs`、`preview.mjs`、`build.mjs`：编译/预检/预演/构建。
- `fixtures/`：旧版 v1、丢失人物、损坏存档小样本。

## 构建与测试

```powershell
node tools/preflight.mjs
node tools/build.mjs
node tools/preview.mjs --script bench
node tools/preview.mjs --script platform
node tools/verify-branches.mjs
node tools/verify-save.mjs
```

Node 自动化在当前工作树全部退出码 0；详情见 `docs/evidence/actors/C06-story-branches.md`、`C07-save.md`。

## 离线页面

- `dist/branches.html`：#57 分支预演（返回/收起/重开/新任务）。
- `dist/save.html`：#58 存档、旧档/丢失人物/损坏样本、重开确认、存储不可用单次游玩。
- `dist/story.json`：可被 CLI 预演与网页共用的编译产物。

在本目录运行 `node tools/verify-browser.mjs` 复查分支、读档、迁移和浏览器拒绝存储时的处理。查看[离线 Chrome 结果](../../docs/evidence/actors/story-browser.json)。

## 作者改稿流程

1. 编辑 `content/flowers.story`（台词、条件、跳转、选项）。
2. 运行 `node tools/preflight.mjs`，缺失跳转/死路/不可达/条件错误会给出源码行号与行文本。
3. 运行 `node tools/build.mjs` 重新生成 `dist/story.json` 与离线 HTML。
4. 用 `node tools/preview.mjs --script bench|platform` 预演，再在浏览器打开 `dist/branches.html` 逐项核对。

注：本会话环境未安装/未下载 Ink/inklecate/inkjs，采用自制同类分支工具；若后续引入 Ink，可保留 `task-store.js` 接口替换运行时，任务状态仍只有一处来源。
