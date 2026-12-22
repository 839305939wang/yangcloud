# 只看问答：已加载会话的本地焦点阅读视图

> v4.57.0 · 2026-12-23 · 相关：[文档中心](../README.md) · [ADR-0081](../decisions/0081-conversation-focus.md) · [验收报告](../verification/acceptance-report.md) · [脱敏实测 JSON](../evidence/v4.57.0-conversation-focus-live.json)

## 目标与边界

「只看问答」是会话中纯前端的可逆阅读偏好：隐藏常规工具执行摘要、模型调用/用量/思考/状态与正常结束分隔，让提问和可读回答留在一张安静的时间线中。它不是摘要器、数据删除、对话导出滤镜或安全边界。规范化事件、存储、运行时、模型输入输出、预算和用量均保持原样。

```mermaid
flowchart LR
  E[已加载规范 events] --> T[控制器 timeline / groupSessionActivity]
  T --> F{filterTranscriptTimeline}
  P[浏览器 localStorage 偏好] --> H[useTranscriptView] --> F
  F -->|full| A[全部常规时间线条目]
  F -->|focused| K[规范问答 + 错误/中断/终止/重调度 + 异常停止]
  A --> R[ChatTimeline 真实 DOM]
  K --> R
  R --> S[流式草稿保持原有挂载，工具细节收起]
  B[工具栏原生只看问答 aria-pressed] --> H
```

## 纯投影规则

`web/src/features/session/transcriptView.ts` 是唯一规则来源。`FOCUS_VISIBLE_EVENTS` 保留规范 `user.message`、可读挂载到时间线的 `agent.message`、`session.error`、`user.interrupt`、`session.status_terminated`、`session.status_rescheduled`。`session.status_idle` 的 `stop_reason.type` 若属于 `NORMAL_IDLE_STOPS`（`end_turn`、`max_turns`、`max_tokens`）则隐藏；其余停止如 `cancelled`、`budget_reached`、`error`、`retries_exhausted`、缺失或未知值保留。输入 event 对象不被改写；`full` 返回原始数组。活动分组在 focused 中整体不挂载；原始事件仍留在控制器内存与数据库，关闭开关后直接由 canonical 数据重建。

隐藏的常规行包括运行/空闲以外的状态分隔、span 事件、`agent.thinking`、工具调用卡片分组、`session.usage`、普通 idle 等；这些不是被审查删除，只是不在 focused 时间线渲染。会改变会话理解的错误、用户中断、终止或异常停止仍可见。没有挂载的流式思考/正文由原有流式机制放进时间线，不由过滤函数制造问答；当前忙碌时工具栏保留原有实时进度。

## 状态与恢复

| 状态 | 位置 | 行为 |
|---|---|---|
| 偏好 `full` / `focused` | 浏览器 `localStorage`，键 `yangcloud.transcript-view.v1` | 初值由 `parseTranscriptView` 归一，缺省 `full`；`useEffect` 写回；读取或写入抛错时安全回退，不阻断会话 |
| `conversationOnly` | `useSessionController` 调 `useTranscriptView` | 传给工具栏与 `ChatTimeline`，不是 Agent 配置，不随事件写入服务端 |
| 空态 `.conversation-only-empty` | `role=status` | 仅在 focused、没有可见时间线条目、非忙碌且没有流式条目时说明可关闭该模式查看过程；不把加载中当空记录 |
| 偏好恢复 | 刷新、重新挂载或关闭 | 保留当前浏览器值；完整关闭立即恢复被隐藏条目，清除站点数据重置为 full |

## 原生控件与视觉

`SessionChatToolbar` 在已有查找、问答目录前加入原生 `button.outline-open.conversation-only-toggle`，带 `aria-pressed`。关闭时名称说明将隐藏执行摘要、沙箱生命周期与正常结束分隔；开启时名称说明关闭会恢复它们。开启态使用深绿底白字（悬停更深），关闭为浅底深字，`:focus-visible` 明确墨绿轮廓。桌面 32px 高，手机按既有 `@media (max-width:600px)` 至少 44px；图标只装饰（`aria-hidden`），并保留可见文字「只看问答」。没有新模态、覆盖层或圆角卡片墙。

## 集成与交互兼容

- `ChatTimeline` 在既有时间线/活动分组结果后做 `useMemo` 过滤；不改变 group 逻辑或 canonical 顺序。同条规范消息的 `data-event-id` 与 `tabIndex=-1` 仍可供查找/目录定位。隐藏节点不存在，跳转只操作可见回答或提问。
- 复制、引用、折叠、长表滚动仍使用原规范回答原文；引用模态与本地草稿不受隐藏过程影响。问答目录与会话内查找独立投影规范事件，在只看问答时保持打开、显示结果并定位，不因隐藏执行卡改变命中。
- 过滤只影响显示，不阻止或改变 SSE 处理、运行中取消、发送守卫、重试、用量记账与费用显示。侧栏和工具栏的用量、实时状态不是对话过程行，本功能不会篡改这些账务事实。

## 验证与边界

真实 Chrome159 加固生产自有隔离 QA 夹具：Agent `agent_d9fa20214f3bc0732794b335`／会话 `sess_b1a6e8a05e71c7aaface78ed`，代表 OpenCode Go Flash execute 完成一次真实回合（Write 已录制文件57字节→Read 确认→Bash wc 验字节；4 次模型调用、3 个工具、最终可读答复，`.08 credits`）。浏览器验收只读取这次回合，不新增对话 POST、模型调用、草稿或账本。

| 视口 | 关键事实 | Chrome QA |
|---|---|---|
| 桌面 1440×900 | 初始完整：活动分组1、结束1、指标1、分隔1、问1答1；开启后四类过程均0而问1答1仍在并停贴最新回答；刷新保持；目录1项、查找 `FOCUSREADY457` 2条（问题与回答各1，工具输出不计），点击回答结果并聚焦规范回答节点；关闭恢复全部且存回 `full`。切换原按钮 x802 w89 h32。 | **19/19** |
| 手机 390×844 | 真实触控切换后只保留已加载问答并贴底，偏好重载保持；关闭恢复工具摘要、结束与指标。按钮 x30 w93 h44；外层 overflowX=0。 | **13/13** |

两次验收 `requests=[]`，console/runtime/log/失败响应错误为空。axe 状态 violations 全为 `[]`，但仅剩 `color-contrast` incomplete：桌面20／9／9／2／20节点，手机15／4／4／15节点（依次初始完整、开启、刷新后、恢复完整；桌面另含查找结果打开）。**incomplete 绝不计作通过或 WCAG 认证**。产物自动验证数字以[验收报告](../verification/acceptance-report.md)为准；归档11张PNG与脱敏JSON在[证据图库](../verification/evidence-gallery.md)。