# 会话内查找：在已加载的提问与可读回答中定位（v4.54.0）

> 纯浏览器投影与展示；无后端、API、表、依赖、ENV 或 Runtime 变更。返回 [文档中心](../README.md) · [ADR-0078](../decisions/0078-conversation-find.md) · [验收报告](../verification/acceptance-report.md) · [脱敏实测 JSON](../evidence/v4.54.0-conversation-find-live.json)。

会话工具栏的「查找」入口打开共享模态，对当前浏览器已加载的规范文字消息按**字面文字**查找，显示有限上下文与高亮片段；选择结果后关闭对话框，滚动到准确规范消息并把焦点交给它。它补足长会话里“记得词、不记得在哪一段”的阅读缺口，不代替全局 Sessions 搜索、语义检索或服务端索引。

## 数据来源与投影

`web/src/features/session/conversationFind.ts` 是纯函数模块。`findableMessages(events)` 按已加载事件顺序与 id 去重，只保留：

| 来源 | 规则 | 角色标签 |
|---|---|---|
| 规范 `user.message` | `userMessageParts` 的可见文字非空；纯图片消息没有可查文字 | `提问 N`，只按可查文字提问编号 |
| 规范 `agent.message` | `textOf` 可读文字非空，且不命中已知泄漏工具协议 | `回答 N`，只按可读回答编号 |

`agent.thinking`、`agent.tool_use`、`agent.tool_result`、状态、用量、错误、用户流式草稿/瞬时撤回、隐藏异常回答及未知事件不进入。混合了图片的文字提问只搜索其文字，不在图片像素上做 OCR。提问与回答各自编号，不推算谁回答哪一问；可查消息总数显示在入口提示与空查询摘要。窗口只有当前已加载事件，未加载更早历史不在范围内。

## 匹配、计数与有界摘要

`findConversation(events, rawQuery)` 把输入裁到 `FIND_QUERY_MAX=80` 个 UTF-16 单元并去首尾空白；转义正则元字符后做不区分英文字母大小写的字面匹配。因此 `.*`、`(x+y)?` 与字符类按普通字符解释，不执行用户正则，也不做 Unicode 归一化、模糊拼写、分词或语义相似度。

- 对每条可查消息统计真实命中次数与其出现的消息数，保留原始大小写命中文段。
- 每条消息最多展示 `FIND_EXCERPTS_MAX=3` 个摘要；命中前后各最多 `CONTEXT_CHARS=42` 个 UTF-16 单元，切割不产生孤立代理项；上下文空白折叠为空格，边界用明确的省略标记。
- 结果最多列出 `FIND_RESULTS_MAX=40` 条命中消息；`messageCount` 与 `totalMatches` 仍反映全部可查消息计数，`limited=true` 时 UI 明确说明只列前 N 条并建议缩小查询。不是全库命中分页。
- 只含空白或空查询不给结果、不抛错；无命中显示“没有找到”，不猜测近似内容。

## 交互与焦点交接

```mermaid
flowchart LR
    A["已加载 canonical events"] --> B["findableMessages 去重与边界"]
    B --> C["findConversation 字面匹配"]
    C --> D["原生结果按钮 / 有界摘要"]
    C --> E["polite 摘要：计数 / 无匹配 / 截断"]
    D --> F["关闭共享 Modal"]
    F --> G["等归还焦点帧后再两帧"]
    G --> H["定位 data-event-id"]
    H --> I["即时滚动并 clamp，恢复样式"]
    I --> J["非 inert 时聚焦消息"]
```

`useSessionFind(events, scrollRef)` 持有文本投影、`open`、查询、计算结果与待定位 id；查询仅为本组件内存状态，关闭弹窗不清空，重开可继续查看同一条件。`SessionFindDialog.tsx` 使用既有 `Modal`，标题「查找对话」，搜索输入 `type="search"`、`maxLength=80` 与自动聚焦；作用域说明由 `aria-describedby` 关联，状态摘要为 `role="status" aria-live="polite"`。每个命中消息是原生按钮（提问/回答标签、至多3片段、原生 `mark` 高亮），点击或 Enter/Space 走同一 `onJump`。底部关闭按钮与 Escape 只关弹窗。

`jumpToMessage(id)` 先记下目标再关闭共享模态；等其清理与 opener 焦点归还后，用两帧检查滚动区仍在。目标必须是当前已渲染的 `[data-event-id]`，计算相对滚动区顶部内缩14px，短暂把内联 `scrollBehavior` 切到 `auto` 后恢复，clamp 到有效范围，并在目标不处于 `inert` 子树时 `focus({preventScroll:true})`。目标不存在、卸载或已 inert 时静默不做副作用，不猜其它控件。时间线滚动容器原为 `tabIndex=0` 的命名区域，消息根节点既有可聚焦目标；焦点归还和原生结果按钮不依赖鼠标。

## 接线与边界

- `useSessionController` 组合 `useSessionFind(events, scrollRef)` 并返回 `find`；`SessionDetail` 保持薄组合，只向 `SessionChatToolbar` 传已加载可查消息数与打开动作，并挂载 `SessionFindDialog`。工具栏原生 `查找` 按钮在零可查消息时禁用，可访问名称说明原因；其作用域 CSS 只新增查找模态、结果与手机44px触控目标。
- 本功能纯本地读取，不写事件、文件、账本、会话偏好或 draft；不发送消息、不调用模型、不产生费用。无新全局状态库、依赖、API、数据库、ENV、Runtime 预算或权限变化。
- 不是完整归档搜索、附件 OCR、未来未加载消息检索、工具输出/推理查看、语义问答、全文索引、增量后台任务、跨设备同步或可分享结果链接。浏览器原生页内 Ctrl+F 仍在，但本功能提供规范消息身份、诚实作用域及可访问的定位入口。
- 真实 Chrome159 QA 仅用自有隔离执行 Agent／会话、真实代表 OpenCode Go Flash 回合与 Bash 输出：同一词 `bash` 只命中提问与可读回答，不命中真实工具输出；桌面与手机共 **43/43**（23＋20），10 PNG＋1脱敏 JSON 归档于 [证据目录](../evidence/README.md)。全部已跑状态 axe `violations=[]`，但 `color-contrast` incomplete 仍不当通过或 WCAG。自动测试与最终产物数字以[验收报告](../verification/acceptance-report.md)为准。
