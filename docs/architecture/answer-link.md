# 回答定位链接：从任意可读回答复制、打开与聚焦

> 当前设计 · v4.75.0（v4.98.0 扩展至搜索定位与可读用户提问） · [ADR-0099](../decisions/0099-answer-link.md) · [ADR-0122](../decisions/0122-search-hit-jump.md) · [验收报告](../verification/acceptance-report.md)
>
> **v4.98.0 扩展**：同一只读定位器现在还支持从全局搜索命中摘录直达可读用户提问；角色化横幅分别显示「已定位到这条提问。」／「已定位到这条回答。」，用户问题根使用 `.chat-question-located`。从搜索进入时携带内存 `fromSessions`，定位后的返回链接为「返回筛选结果」；不改变地址参数格式或写入语义。见 [ADR-0122](../decisions/0122-search-hit-jump.md)。

## 一条链接怎样出现

可读规范助手回答在 `web/src/features/session/ChatEventItem.tsx` 的元数据动作区渲染一个原生 `CopyButton`。该操作只在已有回答动作的可读助手消息上出现，与「复制回答」「纯文本」「引用」「收起」「收藏」并列；用户消息与工具卡不渲染。按钮文本由 `answerLinkUrl(typeof window === 'undefined' ? undefined : window.location.origin, session.id, ev.id)` 生成，例如：

```text
https://yangcloud.example/sessions/sess_…?event=evt_…
```

`web/src/features/session/answerJump.ts` 的 `answerLinkUrl` 使用现有 `answerJumpHref` 做路径和查询参数编码；存在来源时以 `new URL(href, origin)` 解析，只接受 `http:` 或 `https:`。来源缺失、无效或异常时退回同源相对路径。复制通过共享处理，不调用 API、不添加书签、不改数据库或事件流。没有粘贴任意 URL 的入口。

## 打开之后的流程

1. `useAnswerJump` 只读 URL 中恰好一个 `event` 参数；重复或非法格式给出明确行内警示，不执行跳转。其他查询参数保持原样，「清除提示」也仅移除 `event`。
2. 在已加载规范事件中寻找具有规范消息根节点且可读的目标：用户消息要求非空文字或图片，助手回答要求非空且未泄漏工具协议的普通文本；真正显示后原生聚焦并按角色短暂高亮约3200ms（`.chat-question-located`／`.chat-answer-located`）。定位根节点原有折叠状态可被焦点展开。
3. 目标在较早页时静默补载，单个链接自动最多8页；出现状态说明及已查页数。找不到、历史耗尽、目标存在但不可读、参数非法与加载失败分别有可操作、如实的 status/alert，包括重试、继续查找或只清除提示。
4. 文案是通用的「这条回答」，不是「收藏的原回答」；从收藏回答详情的「回到原回答」入口仍使用同一个定位器和同一会话 URL。定位器不会发送消息、改变原文、清空草稿或自动取消收藏；v4.98.0 搜索摘录直达时仅通过导航 state 携带返回筛选上下文，不改变链接格式。

实现详见 [收藏回答回到原回答](./saved-answer-return.md)、[回答跳转实现常量](../../web/src/features/session/answerJump.ts) 与 [控制器](../../web/src/features/session/useSessionController.ts)。这个无状态纯前端协议不引入服务端锚点表。

## 手机浮动控件与无障碍修正

- ≤600px 时，未贴底才出现的 `.chat-jump-latest` 原先是右下宽药丸，真实触控中心命中会覆盖回答操作。v4.75.0 移到左侧头像栏，44×44 的向下箭头，只显示图标但仍保留原生按钮完整可访问名；未读数是小圆计数 `.chat-jump-latest-count`（`aria-hidden`），不靠颜色/位置唯一传达。span 隐藏不删除 DOM 文本，屏幕阅读器仍从按钮名称听到完整新消息数量。桌面外观不变，未读为0没有计数气泡。
- 临时高亮回答时，`.chat-msg.chat-answer-located .chat-meta` 使用更深的绿色 `#2e5641`，避免 axe 检出的浅色元数据对比度不足。
- 全部控件是原生按钮/链接；复制的已复制反馈保留既有可见文字与 polite 屏幕阅读器状态，不依赖仅颜色或动画。

## 验证与边界

`tests/answer-jump.test.ts`（6 项）覆盖 href 编码、来源验证与回退、通用文案、按钮与位置；v4.98.0 搜索直达另由 `tests/search-jump.test.ts`（4 项）覆盖，并在真实 Chrome159 桌面与手机各26/26（共52/52）验证可读用户提问与助手回答定位、硬刷新深链、返回筛选结果与手机完整可见，零写请求；axe 四态零违规、contrast incomplete 不当通过。`tests/follow-latest.test.ts`（4 项）断言未读气泡 DOM 和手机规则。真实 Chrome159 两视口各26/26、共52/52，桌面鼠标与手机触控均从 UI 复制并回读剪贴板，打开各自链接定位到不同回答、草稿保留、规范事件/会话/用量/收藏散列不变；只读请求，没有新的模型调用。axe 四态 violations 为零；contrast incomplete 不为零且不计通过/WCAG。

链接依赖现有可读历史与授权，并非公开分享、永久锚点或跨设备授权补丁。没有新后端、数据库列、后台任务、依赖或设置项；服务端范围、存储和恢复语义均未改变。
