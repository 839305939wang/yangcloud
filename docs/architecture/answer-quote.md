# 引用回答选段到未发送草稿

v4.55.0 使当前会话中可读助手回答的任意非空文字可以成为追问的起点：选段只作为普通文字追加到浏览器本地草稿，不重发、不生成引用消息、不计费。实现位于 `web/src/features/session/`，[ADR-0079](../decisions/0079-answer-quote-to-draft.md) 说明取舍；相关复用见 [提问重新编辑](./question-reuse-and-draft-conflicts.md)。

## 从选区到输入框

```mermaid
flowchart LR
    A[已渲染规范回答 .agent-bubble] --> B[浏览器选区 selectionchange]
    B --> C[useAnswerQuoteSelection: 单范围、同一回答、非流式]
    C --> D[excerptForQuote: 折叠空白与 Unicode 有界]
    D --> E[浮动 引用所选文字 原生 button]
    E --> F[AnswerQuotePicker Modal 原始只读原文]
    F --> G[拖选或全选回答，excerptForQuote]
    G --> H[applyAnswerQuote: 本地容量守卫]
    H --> I[appendQuoteToDraft: 保留已有文字与待发送图片]
    I --> J[focusComposerSoon: 还焦并把光标放末尾，滚动显示追加段]
    J --> K[Composer 内联 polite 尚未发送]
    I -. 无发送/模型调用 POST .-> L[只保存在浏览器本地草稿]
```

## 投影与边界

`eligible` 仅在当前会话存在且未归档、未终止时启用。`ChatEventItem` 只在不带工具的规范可读 `agent.message` 的元信息行放「引用」；用户消息、工具卡、思考、失败或不完整回答没有此入口。`useAnswerQuoteSelection` 读取任一当前选区：必须非折叠、起止在同一 `.chat-msg-agent[data-event-id] .agent-bubble.markdown-body` 内、处于 `.chat-scroll` 且不是 `.chat-streaming`。它监听 `selectionchange`，选区为空或跨消息时短暂宽限；原生浮动按钮 `onMouseDown` 阻止夺取选区，并用 `aria-label` 报告已选字符和截断。它不建立服务端引用、不改变工具结果、不读取隐藏内容。

`excerptForQuote` 将首尾裁切、折叠行内空白，把三个以上换行压成交互所需的空行，再按 Unicode 码点计数；空或非法输入返回 `null`。超过 2000 字符取前 1999 个码点的 trimmed 文本加省略号并标记截断，避免拆坏代理对。追加函数 `appendQuoteToDraft` 对空稿直接写入；已有单行内容用空行分隔；已有空行或段尾不在原文中任意改写，只选明确分隔。草稿容量上限仍为 200000 个 UTF-16 单元。容量校验由 `applyAnswerQuote` 在 `setInput` 前执行，拒绝时不改草稿、不清待发送图片、不移除选择；超限错误可见。

## 选段确认与焦点交接

`AnswerQuotePicker` 用共享 `Modal`，打开后自动聚焦原始只读 `<textarea>`。初始未选中不能确认；拖选或原生全选后 `onSelect/onKeyUp/onMouseUp/onTouchEnd` 同步选区，有 prose 提示、Unicode 字符数、截断解释和禁用状态。确认只把选区传回 `applyAnswerQuote`；取消、Escape 与模态守卫走共享关闭行为，不改变草稿。

追加不覆盖本地稿，也不清理已上传但尚未发送的图片；只有发送成功才沿用既有路径清空草稿与附件。`setInput` 包装草稿 setter 并在每次编辑清掉旧 `actionError`，因此超限提示不会在用户删减草稿或恢复合法内容后滞留。成功时清选区、关闭弹窗，通过两层动画帧等共享 Modal 完成焦点归还，再聚焦 Composer、把选区折叠到末尾并把 `scrollTop` 放到 `scrollHeight`，让新追加段可见；同时把完整输入区滚入最近视野。内联 `role=status aria-live=polite` 位于 Composer 内部，明示未发送与下一步可以写追问，不调用全局短暂 toast。

## 无障碍、样式与验证

桌面元信息「引用」与浮动按钮高至少 38px，手机（≤600px）提高到 44px；离底时浮动引用与「回到最新」分开上下排布。焦点环沿用墨绿可见轮廓，颜色不传递唯一信息；片段、计数字符与状态均在 DOM 中。共享样式仅追加作用域 `.chat-answer-quote`、`.chat-quote-action`、`.answer-quote-picker` 等，未改既有 API。

真实 Chrome159 对自有隔离 QA 会话与代表 OpenCode Go Flash／Docker 既有回答完成桌面 34/34、手机 22/22 共 56/56；测试 [验收报告](../verification/acceptance-report.md)、[ADR-0079](../decisions/0079-answer-quote-to-draft.md) 与[脱敏实测 JSON](../evidence/v4.55.0-answer-quote-live.json)。手机选段候选由 DOM Selection API 生成，后续点击与确认是真实触控，不等价于实体触控拖选。axe 各状态 violations 空但含 color-contrast incomplete，不当通过或 WCAG。
