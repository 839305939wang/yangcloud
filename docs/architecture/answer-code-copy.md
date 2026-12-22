# 答复与代码复制：原文、渲染视图和剪贴板之间的单向流

> 适用版本：YangCloud **v4.41.0**。这是纯前端、按需派生的读取体验；没有新的服务端接口、持久事件、数据库列、后台任务或模型调用。决策见 [ADR-0065](../decisions/0065-precise-answer-copy.md)，验收见[报告](../verification/acceptance-report.md)。

## 1. 问题：看见的，不等于能带走的

助手正文是 Markdown。ReactMarkdown 把它渲染成标题、段落、行内代码、围栏代码块和表格；样式让阅读清楚，但渲染结果不是原稿：围栏和井号消失、文本被拆成多个元素、代码行可能横向滚动，长回答在手机上还有折叠操作。用户实际要复制的是原稿中的一个代码块，或整条可读回答。

设计边界是**忠实提取已经存在的内容**。不重排、不翻译、不加命令参数、不替用户执行代码，也不为复制再请求模型。复制只发生在本机浏览器；服务端已经保存的 Markdown 是唯一内容来源。

## 2. 两条来源路径

```text
已持久 agent.message.content(text/plain Markdown)
        │ textOf(event.content)
        ├────────────────────────────────► 可读助手气泡的「复制回答」
        │                                   text = 整条原始 Markdown
        │
        └─ ReactMarkdown ─ React 元素树 ─► MarkdownBody 的 pre 渲染器
                                            │ answerCodeBlock(children)
                                            ├─ language: language-* 类
                                            └─ code: 围栏正文纯文本
                                                     │
                                                     └─「复制语言 代码」
```

- **整段回答**：[`ChatEventItem.tsx`](../../web/src/features/session/ChatEventItem.tsx) 只在可读 `agent.message` 分支的元信息行放 `CopyButton`。它接收 `text`（该消息事件的 Markdown 源文），不用 `innerText`，也不从带格式的 DOM 反推 Markdown。旧版因协议泄漏命中可读性保护的那条分支没有复制控件；其他事件、工具显示、错误和恢复提示也不在范围内。
- **单个代码块**：[`MarkdownBody.tsx`](../../web/src/features/session/MarkdownBody.tsx) 接管自定义 `pre`。它不再沿用旧的普通 `<pre>` 外观，而是包在 `.markdown-code-block` 中：顶部 `.markdown-code-bar` 显示语言与复制按钮，下面是 `<pre role="group" aria-label="…">`，保留 ReactMarkdown 原有的代码子节点。未提供语言的围栏显示「代码」，有语言显示作者写的标签（如 `bash`）。

`answerCodeBlock` 位于纯模块 [`answerCopy.ts`](../../web/src/features/session/answerCopy.ts)，签名是 `answerCodeBlock(children: ReactNode): AnswerCodeBlock`，返回 `{ code: string; language: string | null }`。它递归串接字符串与数字子节点、展开数组、读取元素 `className` 中的 `language-*`。这避免手写正则去猜围栏，也不复制装饰元素、行号或不存在的格式。代码块中字面的 `<`、引号、反斜线或 Markdown 符号由渲染器作为文本子节点交回，不重新作为 HTML 解析；复制的是这些原始字符，而非高亮后的标签集合。语言只用于标签，不用于执行。

### 边界例子

| 原文 | 复制结果 | 原因 |
| --- | --- | --- |
| 一整条回答 | 以该消息事件 Markdown 原文为准，包含围栏、标题标记、空行和表格管道符 | 不反向生成 Markdown，也不去掉 Markdown 语法 |
| ` ```bash ` … ` ``` ` 中的一个命令块 | 围栏里面的原始代码；`bash` 仅在代码栏显示 | 不含围栏本身和语言名字 |
| 空围栏、未闭合/无效语法 | 不能解析成围栏代码块的部分按通用 Markdown 规则渲染，不猜测为可复制代码；空围栏只有代码栏，没有复制按钮 | 不用“看起来像代码”来替代真实解析结果 |
| 用户消息、状态、工具卡、隐藏的异常回答 | 没有本轮新增的复制控件 | 本轮仅处理可读助手正文；整会话的既有复制对话不是本功能 |

## 3. 控件状态和剪贴板

`CopyButton` 位于 [`web/src/ui/Copy.tsx`](../../web/src/ui/Copy.tsx)，原先已是共享控件。本轮把装饰图标标记为 `aria-hidden`，加入读屏用的成功播报；按钮本身同时有可见文字和独立的 `aria-label`。点击后等待 `copyText(text)`：成功才上下切换 `done`，1.5 秒后单按钮恢复，不修改服务端或会话数据。

```text
点击「复制代码」或「复制回答」
  → onClick await copyText(精确字符串)
      → navigator.clipboard.writeText；若不可用则既有 document.execCommand("copy") 回退
  → true：对勾 + 已复制 + aria-label=已复制 + sr-only 状态文字
  → 1500ms：恢复图标、原标签、aria-label 与原始辅助名称
```

`copyText` 在 [`web/src/util.ts`](../../web/src/util.ts) 中。它优先 Clipboard API，回退是既有实现；验收在授权剪贴板权限的正常 Chrome 上下文里执行并实际读回字符，不代表所有无权限、受限嵌入或其它浏览器一定成功，更没有验证任意目标软件的富文本粘贴。复制结果不是新增的持久数据，刷新后正文仍在是因为原事件没有变化，而不是因为拷贝另存。

焦点方面，整条答复按钮叫「复制这条回答」、可见标签「复制回答」；语言的按钮叫「复制 bash 代码」等。代码 `<pre>` 有 `tabIndex=0`、`role=group` 和 `aria-label`，因此长行可以被键盘用户聚焦后滚动；成功状态在同一按钮内播报，不向全局 toast 加噪声，也不在点击时卸载按钮。可见的「已复制」和读屏专用状态并存，不是只靠颜色或仅悬停出现。

## 4. 视觉和响应式

- 回答复制按钮位于气泡元信息行右侧，与作者名同一行；小号绿色文字图标，不遮挡正文。它是整条回答的次级动作，不替代顶部「复制对话」。
- 代码块整体深墨绿，与暖白回答区分；顶部较浅的工具栏显示语言与绿色文字的复制按钮。正文是等宽字体，保留换行；长行在代码块内部横向滚动，不把聊天页面撑宽。
- 手机仍保持同样顺序和来源。≤600px 时整条答复按钮最小高度 44px、代码按钮最小 44×44px；四个语言块及整条答复各可触发。已有长代码滚动是设计内行为，不是整页溢出。
- 样式都在已有 [`styles.css`](../../web/src/styles.css) 尾部、作用域为 `.chat-answer-copy` / `.markdown-code-block` 等；不引入新组件库、图标库、剪贴板依赖、渲染器或路由。

## 5. 与既有边界的关系

- **答复完整性保护**：[ADR-0061](../decisions/0061-answer-integrity.md) 拒绝的原始工具协议不可读消息保持为琥珀色解释卡，既不被渲染为富文本，也不获得复制按钮；成功重试后的干净回答正常获得两种复制。没有绕过保护去提供“复制原始错误”的后门。
- **活动分组**：[执行明细](../design/console-design.md)把工具调用收进低噪声组；本轮只给普通可读回答增加按钮，不把原始调用/参数/状态竖排展示复制进来。整会话导出与下载另有既有入口，此功能不改变它们。
- **继续与恢复提示**：`ContinuationOffer` / `AnswerRecovery` 是操作建议，不是助手正文；它们没有复制按钮。点击复制不会提交消息、开始回合、开启自动继续或计费。
- **权限/多租户**：没有新端点能读取消息，仍使用已认证的会话数据。复制在页面已获授权的内容之上发生；剪贴板一旦写入属于本机桌面环境，其他程序的读取/覆盖不受 YangCloud 管理。

## 6. 验证什么、没验证什么

最终 `pnpm verify`（本地执行日志 `.research/qa/v441-final-verify.log` 忽略、不随发布归档；可复跑）：退出 0，**314 项检查，176 个 TS/TSX 模块/176 图节点/0 环/0 分层违规，Vite 1940 modules**。新增 `tests/answer-copy.test.ts` 四项：提取嵌套的和转义的代码文本与语言、保留围栏内容及行内代码、空围栏不显示按钮、可读回答有一个整段按钮和一个每块按钮而隐藏协议回答与用户消息为零。其余既有后端/数据库/Runtime 测试继续通过；本轮不改它们的语义。

真实模型验收在 OpenCode Go 的 `deepseek-v4.1-flash` 完成：一条 385 字符答复含行内代码、bash / javascript / python / text 四围栏和 Markdown 表格，首次执行 `.08 credits`、零工具、`end_turn`。通过真实 Chrome159 两视口，5 个复制动作 × 两视口 = **10 次实际剪贴板读回，10/10 与原串相等**（整条回答、bash、JavaScript、Python、含 `<ready>`/`&` 的文本）；桌面 28/28、手机 30/30。未被可读性保护标记的答复共五个复制按钮：一整条加四块。真实指针与受信 Enter 都覆盖；每个按钮反馈与复位、刷新仍呈现、无整页横向溢出也检查了。

| 证据（在 [docs/evidence](../evidence/README.md)） | 内容 |
| --- | --- |
| [v4.41.0-precise-copy-live.json](../evidence/v4.41.0-precise-copy-live.json) | 脱敏原始模型答复、提取代码、每次复制读回结果、同视口反馈/复位/键盘/几何/axe 扫描 |
| [桌面初始答复](../evidence/v4.41.0-precise-copy-desktop-answer.png) | 1440×900 可读答复、代码语言栏和复制控件 |
| [桌面已复制反馈](../evidence/v4.41.0-precise-copy-desktop-copied.png) | 整段按钮落实成功状态 |
| [桌面旧异常回答](../evidence/v4.41.0-precise-copy-desktop-legacy.png) | 不可读旧输出只有解释，复制入口为零 |
| [手机答复](../evidence/v4.41.0-precise-copy-mobile-answer.png) / [手机复制后](../evidence/v4.41.0-precise-copy-mobile-copied.png) | 390×844、44px 按钮、代码块内滚动、反馈 |

五个 axe 状态都是 `violations=[]`，但颜色对比仍有 `incomplete`：桌面初始/已复制各 2 节点、旧版异常 7 节点，手机初始/已复制各 1 节点。它们未被计为通过，也不构成 WCAG 认证。没有实测真实读屏器、Safari/Firefox 或无权限回退、多标签剪贴板竞争、实时多人同会话或本地化外的语言别名；粘贴到其他应用的语义由那些应用决定。复制正文不是运行代码的安全沙箱，也不替代代码审阅。

因此这是一项有界阅读能力：**只要原文已经可读，用户就能准确带走一整个回答或其中一段代码；系统不改变它，也不因这次复制开始一次新的智能体工作。**
