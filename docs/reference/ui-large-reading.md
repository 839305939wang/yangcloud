# 界面参考：大字阅读（浏览器本地）

> v4.68.0 · 2026-12-23 · 相关：[ADR-0092](../decisions/0092-browser-local-large-reading.md) · [架构](../architecture/large-reading.md) · [验收报告](../verification/acceptance-report.md)

## 控件

- 位置：会话详情工具条 `.stream-toolbar-right`，与「只看问答」「查找」「问答目录」并列，在页面上方；仅在会话页渲染，没有独立路由。
- DOM：原生 `button`，类 `outline-open large-reading-toggle`，附带 `aria-pressed`、`aria-label` 与 `title`。图标是 Lucide `Type`，文字「大字阅读」不随状态改变；读屏名称区分未开启与已开启。
- 未开启名称：「大字阅读，未开启；点击放大回答正文」。已开启名称：「大字阅读，已开启；点击恢复标准回答字号」。提示说明只影响当前浏览器显示，不改内容、复制或导出。
- 仅纯前端切换，不提交表单，不需要网络；保留未发送草稿和当前会话上下文。桌面实测高 32px，手机 44px。

## 状态与持久化

| 状态 | 正文容器属性 | 浏览器存储 | 展示 |
| --- | --- | --- | --- |
| 默认／恢复标准／非法存储 | `data-reading-size="standard"` | `standard` | 既有排版 |
| 开启／同一浏览器刷新 | `data-reading-size="large"` | `large` | 助手回答明显放大 |

存储键：`yangcloud.reading-size.v1`。只写当前浏览器 localStorage；服务端无 `reading_size` 或其他新字段。SSR 默认标准，水合后读取本地值。清站点数据或其他设备不会自动继承。

## 视觉范围

大字档只选择 `.chat-scroll[data-reading-size="large"] .chat-msg-agent .markdown-body`：正文／段落 15.5px、行高 1.86，标题 24／20.5／17.5／15.5px，块内代码与表格 13px，列表更宽松，折叠加宽预览为 14px 且保留原-fold 展开控件。用户提问气泡维持 13.2px，导航、用量卡、普通工具输出、表单、页脚与运行模式控件保持标准。

复制原始 Markdown、纯文本、引用选段与折叠仍是规范数据的独立操作。放大只改变视觉渲染，不会加长或截断原始内容，不改变 `usage`、回答字符数、上下文或 token。标准基线及大纲行为的其他说明见[控制台设计](../design/console-design.md)与[前端架构](../architecture/frontend-architecture.md)。

## 已验证与未提供

真实 Chrome159 桌面 1440×900 与手机 390×844 各 26/26 项通过：富文档真实直接模型回复一次，标准显示，点击／触控放大，测字号和行高及滚动容器，AXE 扫描，硬刷新保留，再切回标准并再刷新保留。两次 viewport 合计 52/52。按钮触控高度、没有横向溢出、用户用户气泡不变均有实测。

未提供：服务端同步、每个会话或每条答复独立字号、字号滑杆、字体家族切换、高对比配色、全文朗读、导出 DOC。Axe 所有执行态 violations 为零但仍有 `color-contrast` incomplete，绝不计为通过或 WCAG 认证。