# K8b · 连续走停、转身并反复返回

[全部工单](../README.md) · [GitHub #25](https://github.com/bubbleofmoon/kanata/issues/25) · 发布时标记为 `ready-for-agent`

**直接前置**　[K8a](../active/K8a.md) [#24](https://github.com/bubbleofmoon/kanata/issues/24)　·　[验收对照](../coverage.md#p8)

## Parent

从地球飞入日坂并沿路连续行走 #8

## What to build

在节点之间观察视差，失焦即停，反复进出不叠加输入与场景。

从进入后的坡顶走到任意非节点里程，停下、回望、重新朝海，再走到道口北侧。重复进出同一街区。

## Acceptance criteria

- [ ] 按住前后键或移动按钮时里程连续变化，能停在两个视点之间。比较近杆与远海的相对位移，不能以固定图切换替代行走。
- [ ] 在起点后退和终点前进均自然停住。道口不在通行范围内，不能穿入轨道。反向行走沿原道路返回。
- [ ] 转身一周、抬头低头、回正均不改变已停下的里程。回正后能辨认先前同一个地物及其遮挡关系。
- [ ] 按键松开、指针取消、窗口失焦或切换到后台后，恢复页面时不会继续移动。退出中还按住移动键时再次进入也应停住。
- [ ] 连续五轮进出后无多余画布、重复输入或持续增长的场景资源。记录各轮同一动作的距离与回收后的资源趋势。

## 交付证据

连续往返与回头画面、非节点停点和边界表、浏览器自动化日志、五轮资源记录及异常复现。

## 需求依据

[规格 #6](https://github.com/bubbleofmoon/kanata/issues/6) 的用户故事 4、5、7、12。对应父工单 #8 的第 2、3、4 项验收。

[正式实施计划](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/plan.md) · [原型验证范围](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/demo-validation.md)

[ADR 0002 实时三维几何](https://github.com/bubbleofmoon/kanata/blob/d12f887756408412e3ee1c4272290945a53ff550/docs/adr/0002-live-geometry.md)
