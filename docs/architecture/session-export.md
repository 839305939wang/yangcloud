# 会话记录导出：只读、白名单与双格式快照

> 适用范围：v4.20.0。会话可被导出为 Markdown 文档或版本化 JSON，用于阅读、分享和归档记录；它不是工作区/卷/数据库备份，也不能导入恢复。决定与取舍见 [ADR-0044](../decisions/0044-session-export.md)，操作入口见[用户指南](../guide/user-guide.md)，真实验收见[证据图册](../verification/evidence-gallery.md)。

## 位置与边界

纯构造/渲染位于服务端 `server/src/session-export.ts`；认证路由是 `server/src/routes/console/sessions.ts` 的 `GET /sessions/:id/export`；共享控制台导出下载客户端在 `web/src/api.ts`，界面是 `web/src/features/session/SessionExportModal.tsx`。导出由会话页面标题区的“导出记录”打开，不增加表、列、后台队列、依赖、环境变量或 Webhook 事件类型。

| 范围 | 导出行为 |
| --- | --- |
| `user.message` 与 `agent.message` | 文本块合成一条消息；多文本块以换行连接。用户消息只附文件型图片的安全元数据，不附原图字节 |
| `agent.tool_use` | 服务端事件 id、工具名称与输入对象；无关权限或运行时字段不复制 |
| `agent.tool_result` | 对应工具调用事件 id、工具报告的错误标志与文本；未知非文本块用占位，不跟随 base64 |
| `session.error` | 错误类型、消息及可选上游状态码 |
| `session.status_idle` | 回合结束原因；多次结束各保留一项 |
| 其他事件 | 不导出，包括智能体思考、模型请求 span、用量/状态广播与未知类型 |
| 会话、Agent、模型 | 会话标题/状态/归档/时间、用量快照；Agent 快照只含 id/name/version；模型 id 与显示名称 |
| 工作区与私有元数据 | 不导出系统提示、工具配置、环境变量、内部 id 集合、原图/base64、思考内容或将来新增的数据库列 |

## 只读请求与上限

路由已由控制台认证中间件绑定到当前工作区。`findSession` 沿用隐藏/软删除过滤，其他租户与不存在的会话返回 404；归档会话可导出。查询仅使用 `SELECT`：先按会话与六类类型统计条数和 `LENGTH(CAST(payload AS BLOB))` 的字节和，再按 `seq ASC` 取 id、type、payload、created_at，逐项解析后白名单构造。不可导出事件不参与预算；没有状态修改、锁、模型调用、沙箱启动、事件或账本写入。导出成功不会推进会话的 `updated_at` 或消耗额度。

- `format`：缺省 `markdown`，显式 `json` 或 `markdown`；其他值（含空串和其他大小写/扩展名）400 `invalid_export_format`。
- 上限：六类事件合计不超过 **10,000 条**，原始 payload 的 UTF-8 总字节不超过 **16 MiB（16,777,216 字节）**；任一超出返回 413 `export_too_large`。上限用于边界拒绝而不是截断；没有分片/断点续传。
- 导出是单次同步响应，统计和序列化本身仍消耗进程内存与事件循环；它不是受后台限额或磁盘配额保护的批量归档系统。需要可恢复或完整保留现场时仍应使用数据库/工作区备份，不能替代。
- 会话标题、消息、工具输入/输出均按不可信文本处理。JSON 只输出上面的字段，省略未知块，不因源行新增内部属性自动泄露。错误、结束原因与可选数值采用白名单；坏 payload 不会跳过已准入的项或把内部异常对象写出。

## HTTP 响应与错误

成功 `200` 的正文是 UTF-8：JSON 使用 `application/json; charset=utf-8`；Markdown 使用 `text/markdown; charset=utf-8`。`Content-Disposition: attachment` 同时提供 ASCII 回退文件名 `yangcloud-session-<id>.<ext>` 和 RFC 5987 `filename*`。面向用户的文件名是 `YangCloud-<标题或 session>-<会话 id>.<md|json>`：去掉路径分隔符与危险控制字符，连续空白归为下划线，标题截断到 48 个 Unicode 码点；过长或全清洗的标题用会话 id。`X-YangCloud-Export-Items` 给出实际导出条数。`exported_at` 是本次请求时刻，不保证两次相同。

| 条件 | HTTP / 代码 | 副作用 |
| --- | --- | --- |
| Markdown/JSON 成功，包括空会话或仅含未导出事件 | 200，正文为有效文档/版本 | 无，空会话有明确空提示 |
| 未认证 | 401 `authentication_error` | 无 |
| 未知、软删除或跨工作区会话 | 404 `not_found_error`，不泄露跨租户标题 | 无 |
| 非法 `format` | 400 `invalid_request_error` / `invalid_export_format` | 无 |
| 条数或原始 payload 字节超上限 | 413 `invalid_request_error` / `export_too_large` | 无文件、无截断、无数据修改 |

导出的 JSON 顶层只有 `format`、`version`、`exported_at`、`session`、`items`；`format` 为 `yangcloud.session-export`，当前 `version` 为 `1`。`session` 为 `id`、`title`、`status`、`archived`、`created_at`、`updated_at`、`agent{id,name,version}`、`model{id,name}`、`usage{total_credits,input_tokens,output_tokens}`。每项共同带 `kind`、`event_id`、`created_at`，当项字段为：`user_message{text,images}`、`assistant_message{text}`、`tool_call{name,input}`、`tool_result{tool_use_id,is_error,output}`、`error{error_type,message,upstream_status_code?}`、`round_end{reason}`。`input` 保留 JSON 对象/字符串/null 形状；工具输出与工具报告错误状态分开。JSON 不含恢复协议、内部数据库字段或原图字节。

Markdown 的固定章首显示导出时刻（内联代码）、导出格式版本、会话 id/状态、Agent 名称·id·版本、模型名称·id、创建/更新时间、累计 credits 与 tokens。接着用引用块说明“这是记录快照，不是备份”、不包含哪些内容及敏感性；随后 `## 对话记录` 只有注明时间的中文小标题“用户消息、智能体回复、工具调用、工具结果、会话错误、回合结束”。空记录给出“此会话暂时没有可导出的消息或工具记录。”。图片写成文件名、媒体类型、可选尺寸与字节数以及内联代码文件 id，并说明仅元数据不含原图。

### 不让记录内容变成 Markdown 结构

- 标题先单行化并转义内联 Markdown 标点；章节标题是固定文本而非用户输入。
- 正文由 `fenced()` 生成：取正文最长连续反引号数量加一，至少三个；围栏 info 仅固定 `text` 或 `json`，内容尾部缺换行时补一个。工具输入经 `JSON.stringify(input,null,2)??null` 后放入 `json` 围栏。
- 工具调用、错误、结束原因等固定字段也转义或放进内联代码；图片文件名先清洗换行并转义。这样用户/模型文本里的标题、HTML、链接或围栏不能冒充导出器生成的结构。它不承诺任何 Markdown 阅读器都禁用原始 HTML，因此分享不可信记录仍应使用安全渲染器。

## 隔离实现与真实界面

服务端 `buildSessionExport` 是独立纯函数，`renderSessionMarkdown` 只读已验证文档；文件名/响应头工具也在此模块。路由负责认证后的查询、边界、响应类型；没有把新的渲染逻辑塞进 SSE、Runner 或账单模块。架构守卫现为 146 个 TS 模块、0 环、0 分层违规；控制器的 `exportOpen/openExport/closeExport` 持有模态状态，`SessionDetail` 仍是薄编排层。

界面在 `SessionHeader` 的会话操作区提供描边“导出记录”按钮（带下载图标），始终可用，包括忙碌、归档与终止的会话；导出不改变运行状态。模态沿用共享 `Modal` 的 dialog 语义、Escape、焦点循环与打开者返回。模态以两张真正的 `button` 卡片提供 Markdown（`.md`，适合阅读、归档、粘贴到文档）与 JSON（`.json`，适合程序处理）；intro 说明只读/不停回合/不计额度；底部边界块强调记录快照非备份、图片仅元数据、工具输出可能敏感。格式进行中用 `aria-disabled` 与 `inFlight` 同步 ref 防重入，下载完成后展示 `role=status` 的格式、文件名与条数；服务端失败展示 `role=alert` 的中文错误，保留选项与焦点，如超限不新增文件。关闭按钮留在页脚，Escape 或页脚“关闭”将焦点还给导出记录按钮。手机宽度 390px 下两张卡片改单列、文本可换行、模态在视口内、操作至少 44px 高。

浏览器通过同源 `fetch` 取回 Blob，`URL.createObjectURL` 创建临时 `a[download]` 点击并延迟撤销；`downloadConsoleFile` 解析响应头，解析不到时回退安全文件名。客户端不会把导出写成 JSON 到 DOM，也不会读取或上传本地其他文件。成功时记录的字节数和条数来自响应；遇到 401 清除现有客户端认证状态，出错携带 `request_id`。

### 真实 Chrome 发现并修复的焦点缺陷

最初两个格式按钮下载时使用原生 `disabled`。真实键盘 Tab 到 JSON 后按 Enter，下载成功状态出现但禁用按钮失去焦点，`document.activeElement` 退回 `body`；不是测试误报。最终版本改用 `aria-disabled="true"` 保留可聚焦性，并在 handler 开头用 `inFlight.current` 防反复下载；成功状态与焦点保留在 JSON 按钮，Tab 才移向 Markdown/关闭。验收还验证 Escape 与页脚关闭均回到标题区触发按钮，重新打开不显示上次成功/错误残留。相关样式用 `[aria-disabled="true"]` 维持 disabled 外观与禁止 hover/重复触发。

## 验证与限制

- `pnpm test:session-export` 6/6：包含恶意标题/HTML/围栏、文件名 RFC 5987、空会话、真实 HTTP 的 JSON 与 MD 顺序/白名单/不泄密、认证/租户/非法格式/归档与软删除、10,000/16 MiB 边界、超限 413 与不计内部 span。
- `pnpm verify` 最终 214 项自动测试、146 模块、Vite 1924 modules；`pnpm docs:check` 当前计数见验收报告。导出测试使用临时数据库、无效 provider key，不调用付费模型，不写生产。
- 隔离真实 Chrome 1440×900 / 390×844 的 32/32 checks 通过：真实指针/键盘、模态语义、Tab 到 JSON、Enter 后文件落盘并与再取 API 归一 `exported_at` 后完全一致、Markdown 下载与顺序、手机单列及 44px、超限错误和焦点回归、导出前后会话/事件/账本无修改。8 个 axe 状态无 violations；仍有 13 个 incomplete（不计通过）。
- 限制：非备份/恢复、非完整事件导出、非审计不可否认或加密文件、非异步大导出/工作区批量、非 PDF/CSV/压缩；没有导出配额、内容脱敏分类或保留清理。界面/验证只覆盖代表浏览器与两视口，其余浏览器下载命名与渲染器可能不同。
