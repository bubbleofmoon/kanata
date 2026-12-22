# B3a · 在不规则建筑上生成临街细节

[全部工单](../README.md) · [GitHub #45](https://github.com/bubbleofmoon/kanata/issues/45) · 发布时标记为 `ready-for-agent`

**直接前置**　[#16](https://github.com/bubbleofmoon/kanata/issues/16)　·　[验收对照](../coverage.md#p18)

## Parent

B3 · 在日坂按地物修改立面，重建后保留校正 #18

## What to build

保住短边、凹角和屋顶，按需复用门窗构件并保留素墙回退。

从日坂原始轮廓选一栋带短边和凹角的建筑试现成立面，再把同一套规则用于全部 71 栋。着重验证构件增加之后建筑主体仍然可信。

## 可复用内容

- 先拆用 [CityBuilderToolkit 的临街构件](https://github.com/asadal12/CityBuilderToolkit/blob/8c685acb472fa3a149aad736f3e705d89b9829bb/Assets/CityBuilderToolkit/Runtime/Buildings/FacadeGenerator.cs#L71-L171)，沿用源轮廓和底高。复杂屋面可在独立工程评估 [Procedural Toolkit](https://github.com/Syomus/ProceduralToolkit/blob/7817fc51e43917c4a66ced39d7c6b0208e9924e2/Runtime/Buildings/ProceduralRoofs.cs#L131-L192)，也可对照 [OSM Building Grammar](https://github.com/p-schulz/osm_building_grammar/blob/81f1b50eae048645b2e620056a7cb2c84709bcfa/README.md) 的构件输出。
- 短边保留素墙，凹角不留缺面，放不下开口时回退。PLATEAU Sandbox 与上游同名程序集不要混装。先验证一栋，再按原单检查 71 栋。

## Acceptance criteria

- [ ] 先核对构件源码和素材许可，试接一面足够宽的临街墙。比较复用、适配或回退的结果，记录版本与改造原因。
- [ ] 按 ID 全查 71 栋。覆盖 25 栋的 75 条不足一米的边、45 栋凹角和 24 栋不适合按顶点均值构造扇形屋顶的样本。各类可重叠，须报告样例 ID。
- [ ] 短边或窗位余量不足时保留连续素墙，复杂屋面不能越出底面范围或反向。不能在完整实墙上重复堆一套封闭墙体。
- [ ] 门窗、入口或阳台能追到稳定的墙段和部位。朝向与街道相符，入口没有被挡墙封住，路边查看窗洞与后景有合理深度。
- [ ] 在 Unity 和网页分别核对底高、总高、轮廓、法线、贴地与屋顶。列明推断部位，不能从建筑面积单独推断学校或商店用途。

## 交付证据

样楼前后对照、全量检查表、短边与屋面失败示例、网页侧移和回望画面、组件复用记录。

## 需求依据

[规格 #13](https://github.com/bubbleofmoon/kanata/issues/13) 的用户故事 15、16、18、26。对应父工单 #18 的第 1、2、3、5 项验收。

[地图生成与盲评计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/generation-plan.md) · [显卡机交接](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/pilot/handoff.md) · [生成器复用清单](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/research/unity-generators.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md) · [ADR 0003 数据与授权边界](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0003-data-boundaries.md) · [ADR 0004 分开地图转换与风格模板](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0004-map-and-style.md) · [ADR 0005 Unity 制作与 Three.js 游玩](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0005-unity-authoring-three-viewer.md)
