# K8a · 从地球定位、飞入或取消

[全部工单](../README.md) · [GitHub #24](https://github.com/bubbleofmoon/kanata/issues/24) · 发布时标记为 `ready-for-agent`

**直接前置**　[#7](https://github.com/bubbleofmoon/kanata/issues/7)　·　[验收对照](../coverage.md#p8)

## Parent

从地球飞入日坂并沿路连续行走 #8

## What to build

点击和缩放都能抵达白模，取消后可重试，减少动态偏好生效。

从可公开访问的网页进入日坂白模。使用已有的地理锚点和街区，用独立预览验证入口，无需替换线上站点。

## Acceptance criteria

- [ ] 访客无需登录和密钥即可见地球及镰仓标记。拖动和缩放后标记仍指向正确地点，背面不会错贴到正面，移出视野后可重新定位。
- [ ] 点击入口、点击标记后的进入操作及连续放大都能抵达相同的坡顶位置。切换到局部街区后，从俯瞰到街面的镜头使用连续三维几何。
- [ ] 分别在地球放大时和局部降落时取消，可以回到可操作地球再次进入。不得产生双重过渡、黑帧、空场或残留移动。
- [ ] 开启减少动态后无需完整飞行动画即可抵达同一位置。载入失败时给出恢复或重试入口。
- [ ] 记录进入与退出的浏览器操作、实际视口和资源请求，验证在所支持的离线打开方式中也能完成主流程。

## 交付证据

两条进入路径和两个取消时机的可重放记录、同一落点对照、弱动画结果和失败恢复截图。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 1、2、3、12。对应父工单 #8 的第 1、4 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [原型验证范围](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/demo-validation.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
