# 回答收藏控制台 API（v4.60.0）

> 所属：[Console API 参考](./console-api.md) · 导航：[API 门户](./api.md) · 决定：[ADR-0084](../decisions/0084-answer-bookmarks.md) · 架构：[工作区回答收藏](../architecture/answer-bookmarks.md) · 验证：[验收报告](../verification/acceptance-report.md)。本页只描述控制台 `/api/console` 回答书签端点，不是公开 Cloud `/api/v1/cloud` API，也不新增 SSE 事件或会话历史写入。

## 认证、作用域和不变条件

所有端点均要求既有控制台认证（同源会话 Cookie 或同权 API Key），写操作受同源 Origin 保护并经受日常规请求日志。作用域始终是当前认证身份的工作区；其他工作区、未知或不可见资源不能通过猜测 id 访问或写入。控制台不提供跨工作区书签复制。

书签是工作区级引用记录：`answer_bookmarks(id, workspace_id, session_id, event_id, created_at)`，唯一键 `(workspace_id, session_id, event_id)`。它不保存回答正文副本，也没有创建消息、重跑、改标题、归档、改预算、上传、删除会话或模型计费行为。回答正文只由既有规范事件的 `agent.message` 读取；不存在可任意收藏任意事件为书签的通用接口。

**可读回答判定**：规范事件类型必须是 `agent.message`；成功解析负载后拼接规范助手文字块（字符串、`{content:string}` 或数组中的 `type:'text'`），非空白，且不是前端与宿主同等使用的隐藏工具协议泄漏（DSML／XML `tool_calls`、`invoke`、`parameter` 等包围片段；使用 NFKC 规范化检查）。工具调用／结果、思考、用户消息、状态、空白回答及隐藏异常泄漏内容都不可收藏。这是对规范可读性的结构边界，不是事实核验，也不承诺恢复已被旧版保留的异常显示。

## 1. 会话已收藏集合

`GET /api/console/sessions/:id/answer-bookmarks`

- `:id` 为当前工作区的会话；未找到／跨租户按既有会话读取返回 404。
- 成功 `200`：`{ data: [{ id, event_id, created_at }], total }`，按收藏时间与插入次序升序；不返回摘要或全文。归档或终止会话仍可读取其元数据。

## 2. 工作区分页收藏目录

`GET /api/console/answer-bookmarks?page=1&page_size=10`

> **v4.70.0 扩展**：可选字面搜索参数 `q` 与响应 `search`／`matched_in` 见[收藏回答搜索 API](./api-bookmark-search.md)；无 `q` 时仍返回本节的普通最新分页目录。

- 分页采用控制台约定：`page` 从 1 开始；`page_size` 默认 10、最大 50；非法值 400。
- 最新收藏优先（`created_at DESC, rowid DESC`）。仅连接当前工作区、来源会话未删除、事件仍可读的条目；`pagination` 与既有控制台分页形状一致，`total`、`total_pages` 等按过滤后总数。
- 成功 `200`：`{ data: BookmarkSummary[], pagination }`。每条 `BookmarkSummary`：`id, session_id, session_title, session_status, session_archived, event_id, created_at, answer_created_at, answer_chars, excerpt`。
- `answer_chars` 为 Unicode 码点数；`excerpt` 是至多 200 个 Unicode 码点的有界纯文字摘要，去掉围栏／标题／强调标记并归并空白，过长以 `…` 结尾，**明确有损，不是原文**。列表永不返回 `answer_text`。

## 3. 独立全文读者所需原文

`GET /api/console/answer-bookmarks/:id`

- `:id` 为收藏引用 id（`abm_…`）。不在当前工作区、来源会话已删除、不存在、或事件已不可读统一 `404`，错误信封 `error.code = bookmark_not_found`，不泄露其他工作区存在性。
- 成功 `200` 返回该条目录摘要字段，另加未改写的规范回答 `answer_text` 原 Markdown 字符串。原文按请求从原规范事件投影，不存附件二进制，不执行或改写 Markdown；读屏与图片能力沿用既有回答渲染。
- 归档或 terminated 来源会话中的可读回答仍可读取；删除来源会话不是只读归档，会从目录与详情同时隐藏。

## 4. 幂等收藏

`PUT /api/console/sessions/:id/answer-bookmarks/:eventId`

- 路径同时必须匹配当前工作区会话与规范事件；未知事件或与路径不属同一会话 `404 answer_not_found`。
- 已存在则 `200`，首次添加 `201`；两者均返回 `{ id, session_id, event_id, created_at }`；重试使用同一唯一约束不重复计数。
- 存在但不是可读规范助手回答：`400 invalid_request_error`，`error.code = answer_not_bookmarkable`，不插入书签、不改历史。
- 不需要请求体；调用本身不调用模型、不写消息或事件、不扣费。

## 5. 幂等取消

`DELETE /api/console/sessions/:id/answer-bookmarks/:eventId`

- 会话不可见／跨租户沿用未知会话 404；否则即使当前无该书签也幂等成功。
- 成功 `200`：`{ removed: boolean, session_id, event_id }`；`removed:false` 表示当时没有行，不代表失败。
- 只删除当前工作区与匹配会话的那条引用，不修改／删除原回答、事件、归档、标题、预算、账本、附件或草稿。取消后重收藏得到新引用，不是恢复任何已删数据。
- 不提供批量取消或会话删除级联可见回执；来源会话删除后书签不再出现在目录与详情，历史中不可见的书签行不是可恢复备份。

## 6. 前端与验证边界

UI 回答旁星标用会话集合判断当前事件，目录用分页目录端点、读者用详情端点、取消前经共享危险确认。逐事件请求在途时忽略重复导致额外调用，失败不乐观声称保存；权限失败仍显示真实错误。验证、实机发现的手机命中框重叠及修复见[架构限制与验证](../architecture/answer-bookmarks.md)、[验收报告](../verification/acceptance-report.md)与[脱敏实测 JSON](../evidence/v4.60.0-answer-bookmarks-live.json)。未实现每用户私有收藏、标签／备注、全文搜索、共享链接、收藏导出、批量操作、跨设备同步或已删除会话恢复。
