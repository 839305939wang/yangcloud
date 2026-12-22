# 跟随最新与回到最新：会话阅读位置的本地闭环

> 当前版本：v4.50.0 · 相关：[ADR-0074](../decisions/0074-follow-latest-affordance.md)、[前端架构](./frontend-architecture.md)、[控制台设计](../design/console-design.md)、[验收报告](../verification/acceptance-report.md)、[证据图库](../verification/evidence-gallery.md)

## 要解决的问题

长会话可以持续在后台推进：模型调用、工具执行、规范消息和用量事件沿既有 SSE 追加，而用户正在向上读较早内容。这里有两个不同状态：**跟随**（读者靠底部，自动贴着新增内容）与**离开**（读者明确向上，阅读位置不被新输出强行拉走）。v4.50.0 给离开状态增加可点击的「回到最新」浮层按钮，有新规范会话消息时显示数量并礼貌播报，激活后立即回底、重贴并恢复键盘焦点。

这是一项纯浏览器阅读辅助，不把未读状态保存到服务器，也不把工具或流式草稿误称为未读消息。

## 系统位置与数据流

```mermaid
flowchart LR
  subgraph Browser["浏览器 · 既有会话页面"]
    E["canonical events（已加载／SSE 合并）"] --> P["followLatest 纯投影"]
    S["chat-scroll 真实滚动几何"] --> G["isNearBottom（距离 <90px）"]
    G --> C["useSessionController 阅读位置与基线"]
    P --> C
    C --> T["ChatTimeline · 原生 button + sr-only 状态"]
    C --> F["可聚焦 scroll region · 焦点交还"]
  end
  C -. "加载更早历史" .-> API["既有 GET events?before_id=…"]
  API --> C
```

规范事件只承载消息身份，不另建未读索引；滚动几何来自浏览器。分页是老历史输入而不是新到达消息。服务端继续按租户/会话提供规范事件和分页，不认识按钮、未读或焦点，也不记录用户读到哪一条。

## 状态与计数

| 观察 | 状态/动作 | 结果 |
|---|---|---|
| `scrollHeight - scrollTop - clientHeight < 90` | 附着／重贴 | 清空离开基线与未读数，隐藏返回按钮；`stickRef` 继续跟随追加 |
| 距离 ≥90px | 离开 | 仅在首次离开时以当前已加载规范用户/助手消息 id 为基线；只显示「回到最新」，不虚构未读数 |
| 离开中到达新规范消息 | 同页辅助 | 新 id 去重后计数，显示「N 条新消息」徽标并更新按钮名称和 polite 播报 |
| 离开中只到达工具／思考／用量／状态／流式草稿 | 保持离开 | 计数不变，流式内容仍可见但不提前成为规范“新消息” |
| 分页取到更早历史 | 保持当前状态 | 把较旧规范消息 id 先加入基线，不产生新到达计数 |
| 离开中滚回边界内 | 重贴 | 清空基线并隐藏按钮；若焦点是即将卸载的返回按钮，交给时间线滚动区 |
| 激活返回（指针、触控或 Enter/Space） | 立即回底 | `scrollBehavior='auto'` 同步置底并恢复原样式，重贴、清计数、把焦点交给会话区域 |
| 新发送消息、加载／重置会话 | 重置本地阅读 | 清除离开和基线状态；刷新按最新内容加载在底部，未见按钮 |

计数实现为 `unseenMessageCount(events, seenIds)`：只分流 `user.message` 与 `agent.message`，按规范事件 `id` 去重。用户自己发出的新消息也是可读会话内容；流式草稿还未提交则没有独立规范 ID，不能计为已确认新消息。没有未读总数上限截断，因为只处理当前页面已加载的有限事件数组；不会聚合其它会话或服务端全历史。

## 自动跟随与平滑滚动

时间线既有 `scroll-behavior:smooth` 用于读者主动导航；自动跟随不能复用动画，否则 DOM 高度先增长、滚动仍在中途时，浏览器会真实报告离底，短暂挂载一个本不该出现的按钮。控制器在 `useLayoutEffect` 中临时记录内联 `scrollBehavior`，设为 `auto`、同步置底并恢复原值，React 提交后的首个绘制前完成。这只是附着状态下的浏览器布局策略，不改变 CSS 的读者导航体验。

显式返回做同样的一次即时置底，然后卸载按钮、重新跟随。它不依赖可能被 reduced-motion 或浏览器偏好改变的长动画，因此返回和焦点结果是可观察的提交态，不是预扣“动画最终会到”。

## 键盘焦点交接

浮层按钮是真正的原生 `<button type="button">`，Tab 可达、Enter/Space 可激活，焦点轮廓使用共享墨绿色；徽标 `aria-hidden` 防止同一数量在按钮可访问名称里重复。按钮消失有两种路径：显式激活后的重贴，以及键盘滚动或后续布局使滚动区重新进入边界内。后一种可能自动卸载原本获得焦点的按钮，浏览器默认会把焦点退回 `body`。

仅在组件观察到“因靠近底部要卸载/返回”时设置待交还标志；提交后若 `detached` 已为 false 且当前焦点确实落在 `body`／文档根（或为空），才把焦点交给可聚焦会话滚动区。若读者已主动聚焦其它控件则绝不抢占。滚动区域保持原有 `role=region`、会话消息标签与原生键盘滚动；没有全局焦点陷阱或新热键。

## 无障碍与视觉

- 始终挂载一个直接位于 `.chat-stage` 下的 `role=status`、`aria-live=polite`、`aria-atomic=true` 读屏专用节点；只在离开且有新规范消息时填入完整中文提示，空时静默。它不是每帧变化的计时器。
- 按钮位于暖白墨绿体系：纸白底、墨绿字、薄描边、胶囊圆角、右下角阴影与轻淡入；不遮挡输入栏（输入区是独立的同级区域）。桌面最小高 38px，手机 ≤600px 最小高 44px，最宽不超过可用区域并保留边距。
- 徽标是视觉补充，按钮无障碍名称仍独立可读；`prefers-reduced-motion: reduce` 关闭淡入。自动化 axe 对已跑桌面/手机状态 `violations=[]`，但 `color-contrast` 仍有 incomplete，不能宣称完整 WCAG 合规。

```mermaid
stateDiagram-v2
  [*] --> Attached: 打开／刷新在底部
  Attached --> Attached: 追加时立即置底
  Attached --> DetachedIdle: 读者向上滚离 >90px
  DetachedIdle --> DetachedUnread: 新规范用户或助手消息
  DetachedUnread --> DetachedUnread: 新规范消息去重累加
  DetachedIdle --> Attached: 滚回边界内
  DetachedUnread --> Attached: 滚回／按钮／触控／Enter
  Attached --> Attached: 加载更早历史（不显示计数）
```

## 实现边界与限制

| 关心的事 | 本版覆盖 | 明确不覆盖 |
|---|---|---|
| 范围 | 当前浏览器同一个会话详情 | 跨设备已读、服务端未读表、全局未读红点、Push/邮件 |
| 消息身份 | 已加载规范 `user.message`／`agent.message` 的 event id | 工具、思考、span、瞬时草稿、被隐藏旧异常文本可读性治理 |
| 滚动 | 现有真实滚动元素与 90px 阈值 | 虚拟列表、全文搜索定位、锚点永久固定阅读位置 |
| 焦点 | 本组件按钮被卸载时将丢失焦点交还区域 | 所有辅助技术／浏览器手工认证、其它组件焦点行为重写 |
| 持久化 | 无新增，无模型调用与后台任务 | 离线未读、刷新后恢复离开位置、撤销撤回历史 |

改动仅位于 [followLatest.ts](../../web/src/features/session/followLatest.ts)、[useSessionController.ts](../../web/src/features/session/useSessionController.ts)、[ChatTimeline.tsx](../../web/src/features/session/ChatTimeline.tsx)、[SessionDetail.tsx](../../web/src/pages/SessionDetail.tsx) 与 [styles.css](../../web/src/styles.css)。没有新的 API、表、依赖、ENV、Runtime 镜像、计费或事件类型。

## 验证与证据

`tests/follow-latest.test.ts` 用纯函数和 React SSR 覆盖边界、事件过滤/去重、基线、旧历史、按钮/徽标/状态文案；自动门槛数值以[验收报告](../verification/acceptance-report.md)最终 `pnpm verify` 日志为准。真实 Chrome159 自有隔离 QA 会话与代表 OpenCode Go Flash 证明实际取水、指针/触控/键盘、焦点、自动跟随后刷新、手机几何与可访问性数字。最终保存的证据是 `docs/evidence/v4.50.0-follow-latest-*`：桌面 9 张、手机 7 张与一份仅含自有夹具的脱敏 JSON。

初版真实浏览器走查暴露两项问题，而非模拟器假设：平滑滚动下附着挂载一帧返回按钮，以及被聚焦按钮自动消失导致焦点回 `body`。均在上文设计中修正并全量重测；移动附着 84 次往返抽样零闪按钮，键盘 Tab 和显式 Enter 后活动焦点为会话滚动区。保留真实数值和 axe incomplete，见[ADR-0074](../decisions/0074-follow-latest-affordance.md)与[验收报告](../verification/acceptance-report.md)。